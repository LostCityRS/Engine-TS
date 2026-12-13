import fs from 'fs';
import { basename } from 'path';

import { declareIds, packConfigs } from '#tools/pack/config/Configs.js';
import IdPack from '#tools/pack/core/IdPack.js';
import { Build, SOURCE_ROOTS } from '#tools/pack/core/Packer.js';
import { declareInterfaces, packInterfaces } from '#tools/pack/interface/Interfaces.js';
import { openMapStore, packMaps } from '#tools/pack/map/Maps.js';
import { packWorldmap } from '#tools/pack/map/Worldmap.js';
import { packSounds, packWordenc } from '#tools/pack/media/Client.js';
import { packOndemand } from '#tools/pack/media/Ondemand.js';
import { packVersionList } from '#tools/pack/media/VersionList.js';
import { compileScripts } from '#tools/pack/script/Compiler.js';
import { packMedia, packTextures, packTitle } from '#tools/pack/sprite/Images.js';

function trackPackEdits(b: Build): void {
    for (const key of Array.from(b.store.keys('pk/'))) {
        const type = key.substring('pk/'.length);
        if (!b.exists(`pack/${type}.pack`)) {
            b.store.delete(key);
            b.packer.packs.delete(type);
            b.full.add('ids');
        }
    }

    for (const file of b.files('pack', '.pack')) {
        const type = file.substring('pack/'.length, file.length - '.pack'.length);
        const key = `pk/${type}`;
        const snapshot = b.store.getText(key);
        if (!b.isChanged(file) && snapshot !== null) {
            continue;
        }

        b.packer.packs.delete(type);
        const pack = b.pack(type);
        if (snapshot === null || b.fresh) {
            continue;
        }

        const old = new Map<number, string>();
        for (const line of snapshot.split('\n')) {
            const eq = line.indexOf('=');
            if (eq > 0) {
                old.set(parseInt(line.substring(0, eq)), line.substring(eq + 1).split('=')[0]);
            }
        }

        for (const [id, name] of old) {
            if (pack.getById(id) !== name) {
                b.full.add('ids');
                break;
            }
        }

        const known = new Set(old.values());
        for (const name of pack.byName.keys()) {
            if (!known.has(name)) {
                b.keys.add(`neg:${type}:${name}`);
            }
        }
    }
}

const FILE_PACKS = [
    { type: 'model', roots: ['models'], ext: '.ob2' },
    { type: 'animset', roots: ['models'], ext: '.anim' },
    { type: 'midi', roots: ['jingles', 'songs'], ext: '.mid' },
    { type: 'synth', roots: ['synth'], ext: '.synth' },
    { type: 'map', roots: ['maps'], ext: '.jm2' }
];

function declareFileIds(b: Build): void {
    for (const { type, roots, ext } of FILE_PACKS) {
        const inRoots = (file: string) => file.endsWith(ext) && roots.some(root => file.startsWith(`${root}/`));
        const names = (file: string) => {
            const name = basename(file, ext);
            return type === 'map' ? (name.startsWith('m') ? [name, `l${name.substring(1)}`] : []) : [name];
        };

        const pack = b.pack(type);
        const added: string[][] = [];
        const candidates = b.fresh || b.isFull('ids') ? roots.flatMap(root => b.files(root, ext)) : Array.from(b.changed).filter(inRoots);
        for (const file of candidates) {
            const list = names(file);
            if (list.length > 0 && list.some(name => !pack.has(name))) {
                added.push(list.filter(name => !pack.has(name)));
            }
        }
        if (added.length === 0) {
            continue;
        }

        if (b.opts.verify) {
            throw new Error(`Missing ${type} IDs in ${b.src}/pack/${type}.pack: ${added.flat().join(', ')}`);
        }

        const gone = Array.from(b.removed).filter(inRoots);
        if (gone.length > 0) {
            const live = new Set(roots.flatMap(root => b.files(root, ext)).flatMap(names));
            const renamed = gone.map(names).filter(list => list.length > 0 && list.every(name => !live.has(name) && pack.has(name)));
            while (renamed.length > 0 && added.length > 0 && renamed[0].length === added[0].length) {
                const from = renamed.shift()!;
                const to = added.shift()!;
                for (let i = 0; i < from.length; i++) {
                    pack.rename(from[i], to[i]);
                    b.keys.add(`neg:${type}:${to[i]}`);
                }
                b.full.add('ids');
            }
        }

        for (const list of added) {
            for (const name of list) {
                const id = pack.add(name);
                b.keys.add(`neg:${type}:${name}`);
                if (type === 'synth') {
                    const order = b.exists('pack/synth.order') ? b.readText('pack/synth.order') : '';
                    b.pending.set('pack/synth.order', `${order}${order.length && !order.endsWith('\n') ? '\n' : ''}${id}\n`);
                    b.changed.add('pack/synth.order');
                }
            }
        }
    }
}

function logPackChanges(b: Build, pack: IdPack, oldText: string): void {
    const old = new IdPack(pack.type, '');
    old.parse(oldText);

    const added: string[] = [];
    const renamed: string[] = [];
    for (const [id, name] of pack.byId) {
        const prev = old.getById(id);
        if (!prev) {
            added.push(name);
        } else if (prev !== name) {
            renamed.push(`${prev} to ${name}`);
        }
    }

    for (const [verb, list] of [
        ['Added', added],
        ['Renamed', renamed]
    ] as const) {
        if (list.length > 0) {
            b.log(`${verb} ${list.length} ${pack.type} ID${list.length === 1 ? '' : 's'}: ${list.slice(0, 10).join(', ')}${list.length > 10 ? ', ...' : ''}`);
        }
    }
}

function savePacks(b: Build): void {
    for (const [rel, text] of b.pending) {
        fs.writeFileSync(`${b.src}/${rel}`, text);
        b.refreshStamp(rel);
    }

    for (const [type, pack] of b.packer.packs) {
        const oldText = pack.text;
        if (pack.save()) {
            b.refreshStamp(`pack/${type}.pack`);
            // category and script IDs are only used by the server
            if (!b.opts.verify && type !== 'category' && type !== 'script') {
                logPackChanges(b, pack, oldText);
            }
        }

        if (b.store.getText(`pk/${type}`) !== pack.text) {
            b.store.putText(`pk/${type}`, pack.text);
        }
    }
}

export async function runPipeline(b: Build): Promise<void> {
    for (const root of SOURCE_ROOTS) {
        b.tree(root);
    }

    trackPackEdits(b);
    declareIds(b);
    declareFileIds(b);
    declareInterfaces(b);
    await packConfigs(b);
    packInterfaces(b);

    const compiling = compileScripts(b);
    compiling.catch(() => {});
    const maps = openMapStore(b.out);
    try {
        await packTitle(b);
        await packMedia(b);
        await packTextures(b);
        packWordenc(b);
        packSounds(b);
        packOndemand(b);
        const dirty = packMaps(b, maps);
        await packWorldmap(b, maps, dirty);
        await compiling;
        packVersionList(b, dirty.size > 0);
        savePacks(b);
        maps.commit();
    } finally {
        maps.close();
        await compiling.catch(() => {});
    }
}
