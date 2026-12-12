import fs from 'fs';
import { basename } from 'path';

import Environment from '#/util/Environment.js';
import { printInfo } from '#/util/Logger.js';
import { CODECS } from '#tools/pack/config/codecs/index.js';
import { CONFIG_ORDER } from '#tools/pack/config/Configs.js';
import IdPack from '#tools/pack/core/IdPack.js';
import { listFilesExt, stripComments } from '#tools/pack/core/Text.js';

const src = Environment.build.srcDir;
const verify = Environment.build.verify;

function headers(ext: string, each: (file: string, name: string) => void): void {
    for (const file of listFilesExt(`${src}/scripts`, ext)) {
        if (file === `${src}/scripts/engine.rs2`) {
            continue;
        }

        for (const line of stripComments(fs.readFileSync(file, 'utf8'), file)) {
            if (line.startsWith('[')) {
                each(file, line.substring(0, line.indexOf(']') + 1));
            }
        }
    }
}

function configNames(type: string): Set<string> {
    const live = new Set<string>();
    headers(`.${type}`, (_file, name) => live.add(name.substring(1, name.length - 1)));
    if (type === 'obj') {
        for (const name of Array.from(live)) {
            live.add(`cert_${name}`);
        }
    }
    return live;
}

function fileNames(roots: string[], ext: string, map: boolean = false): Set<string> {
    const live = new Set<string>();
    for (const root of roots) {
        for (const file of listFilesExt(`${src}/${root}`, ext)) {
            const name = basename(file, ext);
            if (!map) {
                live.add(name);
            } else if (name.startsWith('m')) {
                live.add(name);
                live.add(`l${name.substring(1)}`);
            }
        }
    }
    return live;
}

const targets: [string, () => Set<string>, boolean, string?][] = [
    ...CONFIG_ORDER.map(type => [type, () => configNames(type), CODECS[type].client || type === 'inv'] as [string, () => Set<string>, boolean]),
    [
        'script',
        () => {
            const live = new Set<string>();
            headers('.rs2', (_file, name) => live.add(name));
            return live;
        },
        false
    ],
    ['model', () => fileNames(['models'], '.ob2'), true],
    ['animset', () => fileNames(['models'], '.anim'), true],
    ['midi', () => fileNames(['jingles', 'songs'], '.mid'), true],
    ['synth', () => fileNames(['synth'], '.synth'), true, 'synth.order'],
    ['map', () => fileNames(['maps'], '.jm2', true), true],
    [
        'interface',
        () => {
            const live = new Set<string>();
            for (const file of listFilesExt(`${src}/scripts`, '.if')) {
                const inter = basename(file, '.if');
                live.add(inter);
                for (const line of stripComments(fs.readFileSync(file, 'utf8'), file)) {
                    if (line.startsWith('[')) {
                        live.add(`${inter}:${line.substring(1, line.length - 1)}`);
                    }
                }
            }
            return live;
        },
        true,
        'interface.order'
    ]
];

const skipped: string[] = [];
for (const [type, live, client, orderFile] of targets) {
    if (client && verify) {
        skipped.push(type);
        continue;
    }

    const names = live();
    const pack = new IdPack(type, `${src}/pack`).load();
    const stale = Array.from(pack.byName.keys()).filter(name => !names.has(name));
    if (stale.length === 0) {
        continue;
    }

    const freed = new Set(stale.map(name => pack.getByName(name)));
    for (const name of stale) {
        pack.delete(name);
    }
    pack.save();

    if (orderFile && fs.existsSync(`${src}/pack/${orderFile}`)) {
        const order = fs
            .readFileSync(`${src}/pack/${orderFile}`, 'utf8')
            .split(/\r?\n/)
            .filter(x => x && !freed.has(parseInt(x)));
        fs.writeFileSync(`${src}/pack/${orderFile}`, order.join('\n') + '\n');
    }

    printInfo(`${type}: freed ${stale.length} ID${stale.length === 1 ? '' : 's'} (${stale.join(', ')})`);
}

if (skipped.length > 0) {
    printInfo(`Skipped client-visible and saved packs because build.verify is on: ${skipped.join(', ')}`);
}
