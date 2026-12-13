import { basename, dirname } from 'path';

import Packet from '#/io/Packet.js';
import { printError } from '#/util/Logger.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import { buildJag } from '#tools/pack/core/Jag.js';
import { Build, hashBytes } from '#tools/pack/core/Packer.js';
import { stripComments } from '#tools/pack/core/Text.js';
import { UnitContext } from '#tools/pack/core/Unit.js';

type Src = Record<string, string | number>;
type Component = { root: string | null; children: number[]; src: Src };
type Entry = { id: number; root: string; overlay: boolean; body: Uint8Array };

const TYPES: Record<string, number> = { layer: 0, overlay: 0, inv: 2, rect: 3, text: 4, graphic: 5, model: 6, invtext: 7 };
const BUTTONS: Record<string, number> = { normal: 1, target: 2, close: 3, toggle: 4, select: 5, pause: 6 };
const COMPARATORS: Record<string, number> = { eq: 1, lt: 2, gt: 3, neq: 4 };
const SCRIPTS: Record<string, number> = {
    stat_level: 1,
    stat_base_level: 2,
    stat_xp: 3,
    inv_count: 4,
    pushvar: 5,
    stat_xp_remaining: 6,
    op7: 7,
    op8: 8,
    op9: 9,
    inv_contains: 10,
    runenergy: 11,
    runweight: 12,
    testbit: 13,
    push_varbit: 14,
    subtract: 15,
    divide: 16,
    multiply: 17,
    coordx: 18,
    coordz: 19,
    push_constant: 20
};
const STATS: Record<string, number> = {
    attack: 0,
    defence: 1,
    strength: 2,
    hitpoints: 3,
    ranged: 4,
    prayer: 5,
    magic: 6,
    cooking: 7,
    woodcutting: 8,
    fletching: 9,
    fishing: 10,
    firemaking: 11,
    crafting: 12,
    smithing: 13,
    mining: 14,
    herblore: 15,
    agility: 16,
    thieving: 17,
    runecraft: 20
};
const FONTS: Record<string, number> = { p11_full: 0, p12_full: 1, b12_full: 2, q8_full: 3 };
const EXTRA_OPERANDS: Record<string, number> = {
    stat_level: 1,
    stat_base_level: 1,
    stat_xp: 1,
    inv_count: 2,
    pushvar: 1,
    stat_xp_remaining: 1,
    inv_contains: 2,
    testbit: 2,
    push_varbit: 1,
    push_constant: 1
};

function lookup<T>(table: Record<string, T>, key: string | number | undefined, fallback: T): T {
    return typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : fallback;
}

function encodeComponent(b: Build, ctx: UnitContext, com: Component, children: Component[], out: Packet): void {
    const src = com.src;
    const id = (type: string, name: string) => {
        const value = b.pack(type).getByName(name);
        if (value === -1) {
            ctx.dep(`neg:${type}:${name}`);
        }
        return value;
    };

    const comType = lookup(TYPES, src.type, -1);
    out.p1(comType);

    const buttonType = lookup(BUTTONS, src.buttontype, 0);
    out.p1(buttonType);

    out.p2(parseInt(src.clientcode as string));
    out.p2(parseInt(src.width as string));
    out.p2(parseInt(src.height as string));
    out.p1(src.trans ? parseInt(src.trans as string) : 0);

    if (src.overlayer) {
        out.p2(id('interface', `${com.root}:${src.overlayer}`) + 0x100);
    } else {
        out.p1(0);
    }

    let comparatorCount = 0;
    for (let j = 1; j <= 5; j++) {
        if (typeof src[`script${j}`] !== 'undefined') {
            comparatorCount++;
        }
    }

    out.p1(comparatorCount);
    for (let j = 1; j <= comparatorCount; j++) {
        const parts = (src[`script${j}`] as string).split(',');
        out.p1(lookup(COMPARATORS, parts[0], 0));
        out.p2(parseInt(parts[1]));
    }

    let scriptCount = 0;
    for (let j = 1; j <= 5; j++) {
        if (typeof src[`script${j}op1`] !== 'undefined') {
            scriptCount++;
        }
    }

    out.p1(scriptCount);
    for (let j = 1; j <= scriptCount; j++) {
        let opCount = 0;
        for (let k = 1; k <= 20; k++) {
            const op = src[`script${j}op${k}`];
            if (typeof op !== 'undefined') {
                opCount++;
                opCount += lookup(EXTRA_OPERANDS, (op as string).split(',')[0], 0);
            }
        }

        out.p2(src[`script${j}op1`] === '' ? opCount : opCount + 1);

        for (let k = 1; k <= opCount; k++) {
            const op = src[`script${j}op${k}`];
            if (!op) {
                continue;
            }

            const parts = (op as string).split(',');
            out.p2(lookup(SCRIPTS, parts[0], 0));

            switch (parts[0]) {
                case 'stat_level':
                case 'stat_base_level':
                case 'stat_xp':
                case 'stat_xp_remaining':
                    out.p2(lookup(STATS, parts[1], -1));
                    break;
                case 'inv_count':
                case 'inv_contains': {
                    const comLink = id('interface', parts[1]);
                    if (comLink === -1) {
                        printError(`${com.root} invalid lookup ${parts[1]}`);
                    }

                    const objLink = id('obj', parts[2]);
                    if (objLink === -1) {
                        printError(`${com.root} invalid lookup ${parts[2]}`);
                    }

                    out.p2(comLink);
                    out.p2(objLink);
                    break;
                }
                case 'pushvar': {
                    const varpLink = id('varp', parts[1]);
                    if (varpLink === -1) {
                        printError(`${com.root} invalid lookup ${parts[1]}`);
                    }
                    out.p2(varpLink);
                    break;
                }
                case 'testbit': {
                    const varpLink = id('varp', parts[1]);
                    if (varpLink === -1) {
                        printError(`${com.root} invalid lookup ${parts[1]}`);
                    }
                    out.p2(varpLink);
                    out.p2(parseInt(parts[2]));
                    break;
                }
                case 'push_varbit': {
                    const varbitLink = id('varbit', parts[1]);
                    if (varbitLink === -1) {
                        printError(`${com.root} invalid lookup ${parts[1]}`);
                    }
                    out.p2(varbitLink);
                    break;
                }
                case 'push_constant':
                    out.p2(parseInt(parts[1]));
                    break;
            }
        }

        if (opCount) {
            out.p2(0);
        }
    }

    if (comType === 0) {
        out.p2(parseInt(src.scroll as string));
        out.pbool(src.hide === 'yes');

        out.p2(com.children.length);
        for (let j = 0; j < com.children.length; j++) {
            out.p2(com.children[j]);
            out.p2(parseInt(children[j].src.x as string));
            out.p2(parseInt(children[j].src.y as string));
        }
    }

    if (comType === 2) {
        out.pbool(src.draggable === 'yes');
        out.pbool(src.interactable === 'yes');
        out.pbool(src.usable === 'yes');
        out.pbool(src.swappable === 'yes');

        if (src.margin) {
            out.p1(parseInt((src.margin as string).split(',')[0]));
            out.p1(parseInt((src.margin as string).split(',')[1]));
        } else {
            out.p1(0);
            out.p1(0);
        }

        for (let j = 1; j <= 20; j++) {
            if (typeof src[`slot${j}`] !== 'undefined') {
                out.pbool(true);

                const parts = (src[`slot${j}`] as string).split(':');
                let x = '0';
                let y = '0';
                if (parts[1]) {
                    const offset = parts[1].split(',');
                    x = offset[0];
                    y = offset[1];
                }

                out.p2(parseInt(x));
                out.p2(parseInt(y));
                out.pjstr(parts[0] ?? '');
            } else {
                out.pbool(false);
            }
        }

        for (let j = 1; j <= 5; j++) {
            out.pjstr((src[`option${j}`] as string) ?? '');
        }
    }

    if (comType === 3) {
        out.pbool(src.fill === 'yes');
    }

    if (comType === 4) {
        out.pbool(src.center === 'yes');
        out.p1(lookup(FONTS, src.font, -1));
        out.pbool(src.shadowed === 'yes');
        out.pjstr((src.text as string) ?? '');
        out.pjstr((src.activetext as string) ?? '');
    }

    if (comType === 3 || comType === 4) {
        out.p4(parseInt(src.colour as string));
        out.p4(parseInt(src.activecolour as string));
        out.p4(parseInt(src.overcolour as string));
        out.p4(parseInt(src.activeovercolour as string));
    }

    if (comType === 5) {
        out.pjstr((src.graphic as string) ?? '');
        out.pjstr((src.activegraphic as string) ?? '');
    }

    if (comType === 6) {
        for (const key of ['model', 'activemodel']) {
            if (src[key]) {
                const modelId = id('model', src[key] as string);
                if (modelId === -1) {
                    throw new Error(`\nError packing interfaces\n${com.root} Invalid ${key}: ${src[key]}`);
                }
                out.p2(modelId + 0x100);
                ctx.flag(modelId, 0x2);
            } else {
                out.p1(0);
            }
        }

        for (const key of ['anim', 'activeanim']) {
            if (src[key]) {
                const seqId = id('seq', src[key] as string);
                if (seqId === -1) {
                    throw new Error(`\nError packing interfaces\n${com.root} Invalid ${key}: ${src[key]}`);
                }
                out.p2(seqId + 0x100);
            } else {
                out.p1(0);
            }
        }

        out.p2(parseInt(src.zoom as string));
        out.p2(parseInt(src.xan as string));
        out.p2(parseInt(src.yan as string));
    }

    if (comType === 7) {
        out.pbool(src.center === 'yes');
        out.p1(lookup(FONTS, src.font, -1));
        out.pbool(src.shadowed === 'yes');
        out.p4(parseInt(src.colour as string));

        if (src.margin) {
            out.p2(parseInt((src.margin as string).split(',')[0]));
            out.p2(parseInt((src.margin as string).split(',')[1]));
        } else {
            out.p2(0);
            out.p2(0);
        }

        out.pbool(src.interactable === 'yes');

        for (let j = 1; j <= 5; j++) {
            out.pjstr((src[`option${j}`] as string) ?? '');
        }
    }

    if (buttonType === 2 || comType === 2) {
        out.pjstr((src.actionverb as string) ?? '');
        out.pjstr((src.action as string) ?? '');

        let flags = 0;
        if (src.actiontarget) {
            const target = (src.actiontarget as string).split(',');
            if (target.indexOf('obj') !== -1) {
                flags |= 0x1;
            }
            if (target.indexOf('npc') !== -1) {
                flags |= 0x2;
            }
            if (target.indexOf('loc') !== -1) {
                flags |= 0x4;
            }
            if (target.indexOf('player') !== -1) {
                flags |= 0x8;
            }
            if (target.indexOf('heldobj') !== -1) {
                flags |= 0x10;
            }
        }
        out.p2(flags);
    }

    if (buttonType === 1 || buttonType === 4 || buttonType === 5 || buttonType === 6) {
        out.pjstr((src.option as string) ?? '');
    }
}

export function declareInterfaces(b: Build): void {
    const files = b.files('scripts', '.if');
    const removed = Array.from(b.removed).filter(file => file.endsWith('.if'));
    const candidates = b.fresh || b.isFull('ids') ? files : files.filter(file => b.isChanged(file));
    if (candidates.length === 0 && removed.length === 0) {
        return;
    }

    const pack = b.pack('interface');
    const present = new Set(files.map(file => basename(file, '.if')));
    const gone = removed.filter(file => !present.has(basename(file, '.if')) && pack.has(basename(file, '.if')));
    let order: number[] | null = null;
    const getOrder = (): number[] => {
        if (!order) {
            const text = b.exists('pack/interface.order') ? b.readText('pack/interface.order') : '';
            order = text
                .split(/\r?\n/)
                .filter(x => x)
                .map(x => parseInt(x));
        }
        return order;
    };
    const place = (inter: string, id: number) => {
        const list = getOrder();
        for (let i = list.length - 1; i >= 0; i--) {
            const name = pack.getById(list[i]);
            if (name === inter || name.startsWith(`${inter}:`)) {
                list.splice(i + 1, 0, id);
                return;
            }
        }
        list.push(id);
    };

    for (const file of candidates) {
        const inter = basename(file, '.if');
        const coms: string[] = [];
        for (const line of stripComments(b.readText(file), `${b.src}/${file}`)) {
            if (line.startsWith('[')) {
                coms.push(line.substring(1, line.length - 1));
            }
        }

        let prevText = b.store.getText(`nm/${file}`);
        if (!b.opts.verify) {
            if (!pack.has(inter)) {
                const from = gone.shift();
                if (from) {
                    const old = basename(from, '.if');
                    for (const name of Array.from(pack.byName.keys())) {
                        if (name === old || name.startsWith(`${old}:`)) {
                            const next = inter + name.substring(old.length);
                            pack.rename(name, next);
                            b.keys.add(`neg:interface:${next}`);
                        }
                    }
                    prevText = b.store.getText(`nm/${from}`);
                    b.full.add('ids');
                } else {
                    place(inter, pack.add(inter));
                    b.keys.add(`neg:interface:${inter}`);
                }
            }

            const next = new Set(coms);
            const added = coms.filter(com => !pack.has(`${inter}:${com}`));
            const renamed = (prevText ? prevText.split('\n') : []).filter(com => !next.has(com) && pack.has(`${inter}:${com}`));
            for (let i = 0; i < added.length; i++) {
                const name = `${inter}:${added[i]}`;
                if (i < renamed.length) {
                    pack.rename(`${inter}:${renamed[i]}`, name);
                    b.full.add('ids');
                } else {
                    place(inter, pack.add(name));
                }
                b.keys.add(`neg:interface:${name}`);
            }
        }

        const text = coms.join('\n');
        if (b.store.getText(`nm/${file}`) !== text) {
            b.store.putText(`nm/${file}`, text);
        }
    }

    for (const file of removed) {
        b.store.delete(`nm/${file}`);
    }

    if (order) {
        b.pending.set('pack/interface.order', (order as number[]).join('\n') + '\n');
        b.changed.add('pack/interface.order');
    }
}

function validateFile(b: Build, file: string): void {
    const full = `${b.src}/${file}`;
    if (b.opts.verifyFolder) {
        const parent = basename(dirname(dirname(full)));
        const dir = basename(dirname(full));
        if (dir !== 'interfaces' && parent !== 'interfaces') {
            throw new Error(`Interface file ${full} must be located inside an "interfaces" directory.`);
        }
    }

    const pack = b.pack('interface');
    const inter = basename(file, '.if');
    if (!pack.has(inter)) {
        throw new Error(`${b.src}/pack/interface.pack is missing ID for interface ${inter} from ${full}`);
    }

    for (const line of stripComments(b.readText(file), full)) {
        if (line.startsWith('[')) {
            const name = `${inter}:${line.substring(1, line.length - 1)}`;
            if (!pack.has(name)) {
                throw new Error(`${b.src}/pack/interface.pack is missing ID for component ${name} from ${full}`);
            }
        }
    }
}

function encodeFile(b: Build, file: string, order: Set<number>, scratch: Packet): Uint8Array {
    const pack = b.pack('interface');
    const ifName = file.substring(file.lastIndexOf('/') + 1).replace('.if', '');
    const ifId = pack.getByName(ifName);
    if (!order.has(ifId)) {
        throw new Error(`Could not find name <-> ID for interface file, perhaps misnamed? ${ifName} ${ifId}`);
    }

    const components = new Map<number, Component>();
    const get = (id: number) => {
        let com = components.get(id);
        if (!com) {
            com = { root: null, children: [], src: {} };
            components.set(id, com);
        }
        return com;
    };

    const root = get(ifId);
    root.src['type'] = 'layer';
    root.src['width'] = 512;
    root.src['height'] = 334;

    const lines = b
        .readText(file)
        .split(/\r?\n/)
        .filter(x => x);

    let comName = '';
    let comId = -1;
    for (const line of lines) {
        if (line.startsWith('[')) {
            comName = line.substring(1, line.length - 1);
            comId = pack.getByName(`${ifName}:${comName}`);
            if (comId === -1 || !order.has(comId)) {
                throw new Error(`Missing component ID ${ifName}:${comName} in ${b.src}/pack/interface.order`);
            }

            get(comId).root = ifName;
            root.children.push(comId);
            continue;
        }

        const key = line.substring(0, line.indexOf('='));
        const value = line.substring(line.indexOf('=') + 1);

        if (key === 'layer') {
            const layerId = pack.getByName(`${ifName}:${value}`);
            if (layerId === -1 || !order.has(layerId)) {
                throw new Error(`ERROR: Layer ${ifName}:${value} does not exist`);
            }

            const layer = get(layerId);
            if (layer.children.indexOf(comId) !== -1) {
                throw new Error(`ERROR: Layer ${ifName}:${value} already has ${comName} as a child`);
            }

            layer.children.push(comId);
            root.children.splice(root.children.indexOf(comId), 1);
        }

        get(comId !== -1 ? comId : ifId).src[key] = value;
    }

    const ctx = new UnitContext();
    const out = new BinWriter(4096);
    out.u32(components.size);
    for (const [id, com] of components) {
        scratch.pos = 0;
        encodeComponent(
            b,
            ctx,
            com,
            com.children.map(child => get(child)),
            scratch
        );
        out.i32(id);
        out.str(com.root ?? '');
        out.u8(com.src.type === 'overlay' ? 1 : 0);
        out.bytes(scratch.data.subarray(0, scratch.pos));
    }

    b.packer.putUnit(`u/if/${file}`, ctx.unit(out.done()), b);
    return b.store.get(`u/if/${file}`)!;
}

function decodeEntries(body: Uint8Array): Entry[] {
    const r = new BinReader(body);
    const entries: Entry[] = new Array(r.u32());
    for (let i = 0; i < entries.length; i++) {
        entries[i] = { id: r.i32(), root: r.str(), overlay: r.u8() === 1, body: r.bytes()! };
    }
    return entries;
}

export function packInterfaces(b: Build): void {
    const files = b.files('scripts', '.if');
    const pack = b.pack('interface');
    const orderText = b.exists('pack/interface.order') ? b.readText('pack/interface.order') : '';
    const order = orderText
        .split(/\r?\n/)
        .filter(x => x)
        .map(x => parseInt(x));
    const orderSet = new Set(order);
    const all = b.isFull('ids') || b.isChanged('pack/interface.order') || b.isChanged('pack/interface.pack');

    const dirty = new Set<string>();
    for (const file of files) {
        if (all || b.isChanged(file) || !b.store.has(`u/if/${file}`)) {
            dirty.add(file);
        }
    }
    if (!all) {
        for (const dep of b.keys) {
            for (const key of b.packer.dependents(dep)) {
                if (key.startsWith('u/if/')) {
                    dirty.add(key.substring('u/if/'.length));
                }
            }
        }
    }

    let changed = false;
    for (const file of b.removed) {
        if (file.endsWith('.if') && b.store.has(`u/if/${file}`)) {
            b.packer.putUnit(`u/if/${file}`, null, b);
            changed = true;
        }
    }

    const scratch = Packet.alloc(5);
    try {
        for (const file of files) {
            if (!dirty.has(file)) {
                continue;
            }

            if (b.isChanged(file) || all) {
                validateFile(b, file);
            }

            const before = b.store.get(`u/if/${file}`);
            if (!sameBytes(before, encodeFile(b, file, orderSet, scratch))) {
                changed = true;
            }
        }

        const fingerprint = hashBytes(`${orderText}|${pack.serialize()}`);
        if (!changed && b.store.getText('fp/if') === fingerprint && !b.outputMissing('client/interface') && !b.outputMissing('server/interface.dat') && b.cache.has(0, 3)) {
            return;
        }

        const entries = new Map<number, Entry>();
        for (const key of b.store.keys('u/if/')) {
            for (const e of decodeEntries(b.packer.getUnit(key)!.body)) {
                entries.set(e.id, e);
            }
        }

        const ctx = new UnitContext();
        const bodies: Uint8Array[] = new Array(order.length);
        for (let i = 0; i < order.length; i++) {
            const id = order[i];
            let entry = entries.get(id);
            if (!entry) {
                scratch.pos = 0;
                encodeComponent(b, ctx, { root: null, children: [], src: {} }, [], scratch);
                entry = { id, root: '', overlay: false, body: scratch.data.slice(0, scratch.pos) };
            }
            bodies[i] = entry.body;
            entries.set(id, entry);
        }

        const client = Packet.alloc(5);
        const server = Packet.alloc(5);
        try {
            client.p2(pack.max);
            server.p2(pack.max);

            let lastRoot: string | null = null;
            for (let i = 0; i < order.length; i++) {
                const id = order[i];
                const entry = entries.get(id)!;
                const root = entry.root.length ? entry.root : null;

                if (root === null || lastRoot !== root) {
                    client.p2(-1);
                    if (root) {
                        client.p2(pack.getByName(root));
                        lastRoot = root;
                    } else {
                        client.p2(id);
                        lastRoot = pack.getById(id);
                    }
                }

                client.p2(id);
                client.pdata(bodies[i], 0, bodies[i].length);

                server.p2(id);
                server.pjstr(pack.getById(id));
                server.pbool(entry.overlay);
            }

            const jag = buildJag([{ name: 'data', data: client.data.subarray(0, client.pos) }], true, b.store, 'interface');
            if (b.opts.verify && !Packet.checkcrc(jag, 0, jag.length, 2135735991)) {
                throw new Error('interface checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json');
            }

            if (b.writeOutput('client/interface', jag, 'client')) {
                b.outputs.add('interface');
            }
            b.writeOutput('server/interface.dat', server.data.subarray(0, server.pos), 'interface');
            b.writeCache(0, 3, jag, 0, 'client');
            b.store.putText('fp/if', fingerprint);
        } finally {
            client.release();
            server.release();
        }
    } finally {
        scratch.release();
    }
}
