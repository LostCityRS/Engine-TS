import fs from 'fs';

import BlobStore from '#/io/BlobStore.js';
import { compressGz } from '#/io/GZip.js';
import Packet from '#/io/Packet.js';
import { printDebug, printError, printWarning } from '#/util/Logger.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import { Build, MapPart } from '#tools/pack/core/Packer.js';
import { saveCrcs, loadCrcs } from '#tools/pack/media/Ondemand.js';

type Tile = { h: number; overlayId: number; overlayShape: number; overlayRot: number; flags: number; underlay: number };
type Loc = { id: number; shape: number; angle: number };

function readMap(text: string) {
    const lines = text
        .replace(/\r/g, '')
        .split('\n')
        .filter(x => x.length);

    const land = new Map<number, Tile>();
    const loc = new Map<number, Loc[]>();
    const npc = new Map<number, number[]>();
    const obj = new Map<number, { id: number; count: number }[]>();

    let section: string | null = null;
    for (const line of lines) {
        if (line.charCodeAt(0) === 61) {
            section = line.slice(4, -4).slice(1, 4);
            continue;
        }

        const colon = line.indexOf(':');
        const sp1 = line.indexOf(' ');
        const sp2 = line.indexOf(' ', sp1 + 1);
        const level = line.charCodeAt(0) - 48;
        const x = parseInt(line.slice(sp1 + 1, sp2));
        const z = parseInt(line.slice(sp2 + 1, colon));
        const key = (level << 12) | (x << 6) | z;
        const data = line.slice(colon + 2);

        if (section === 'MAP') {
            const tile: Tile = { h: 0, overlayId: -1, overlayShape: -1, overlayRot: -1, flags: -1, underlay: -1 };
            let start = 0;
            while (start < data.length) {
                const end = data.indexOf(' ', start);
                const token = end === -1 ? data.slice(start) : data.slice(start, end);
                const type = token.charCodeAt(0);
                const info = token.slice(1);

                if (type === 104) {
                    tile.h = parseInt(info);
                } else if (type === 111) {
                    const sc1 = info.indexOf(';');
                    const sc2 = sc1 === -1 ? -1 : info.indexOf(';', sc1 + 1);
                    tile.overlayId = sc1 === -1 ? parseInt(info) : parseInt(info.slice(0, sc1));
                    tile.overlayShape = sc1 === -1 ? -1 : parseInt(info.slice(sc1 + 1, sc2 === -1 ? undefined : sc2));
                    tile.overlayRot = sc2 === -1 ? -1 : parseInt(info.slice(sc2 + 1));
                } else if (type === 102) {
                    tile.flags = parseInt(info);
                } else if (type === 117) {
                    tile.underlay = parseInt(info);
                }

                if (end === -1) {
                    break;
                }
                start = end + 1;
            }
            land.set(key, tile);
        } else if (section === 'LOC') {
            const parts = data.split(' ');
            const entry = { id: parseInt(parts[0]), shape: parts.length > 1 ? parseInt(parts[1]) : 10, angle: parts.length > 2 ? parseInt(parts[2]) : 0 };
            const list = loc.get(key);
            if (list) {
                list.push(entry);
            } else {
                loc.set(key, [entry]);
            }
        } else if (section === 'NPC') {
            const list = npc.get(key);
            if (list) {
                list.push(parseInt(data));
            } else {
                npc.set(key, [parseInt(data)]);
            }
        } else if (section === 'OBJ') {
            const sp = data.indexOf(' ');
            const entry = { id: parseInt(data.slice(0, sp)), count: parseInt(data.slice(sp + 1)) };
            const list = obj.get(key);
            if (list) {
                list.push(entry);
            } else {
                obj.set(key, [entry]);
            }
        }
    }

    return { land, loc, npc, obj };
}

function encodeLand(land: Map<number, Tile>, out: Packet): void {
    const STRIDE = 4 * 64 * 64;
    for (let i = 0; i < STRIDE; i++) {
        const tile = land.get(i);
        const height = tile ? tile.h : 0;
        const overlay = tile ? tile.overlayId : -1;
        const shape = tile ? tile.overlayShape : -1;
        const rotation = tile ? tile.overlayRot : -1;
        const flags = tile ? tile.flags : -1;
        const underlay = tile ? tile.underlay : -1;

        if (height === 0 && overlay === -1 && flags === -1 && underlay === -1) {
            out.p1(0);
            continue;
        }

        if (overlay !== -1) {
            let opcode = 2;
            if (shape !== -1) {
                opcode += shape << 2;
            }
            if (rotation !== -1) {
                opcode += rotation;
            }
            out.p1(opcode);
            out.p1(overlay);
        }

        if (flags !== -1) {
            out.p1(flags + 49);
        }

        if (underlay !== -1) {
            out.p1(underlay + 81);
        }

        if (height !== 0) {
            out.p1(1);
            out.p1(height);
        } else {
            out.p1(0);
        }
    }
}

function encodeLocs(loc: Map<number, Loc[]>, out: Packet): void {
    const list: { id: number; key: number; shape: number; angle: number }[] = [];
    for (const [key, entries] of loc) {
        for (const { id, shape, angle } of entries) {
            list.push({ id, key, shape, angle });
        }
    }
    list.sort((a, b) => (a.id !== b.id ? a.id - b.id : a.key - b.key));

    let lastLocId = -1;
    let i = 0;
    while (i < list.length) {
        const id = list[i].id;
        out.psmart(id - lastLocId);
        lastLocId = id;

        let lastLocData = 0;
        while (i < list.length && list[i].id === id) {
            const { key, shape, angle } = list[i++];
            out.psmart(key - lastLocData + 1);
            lastLocData = key;
            out.p1((shape << 2) | angle);
        }
        out.psmart(0);
    }
    out.psmart(0);
}

const PARTS: MapPart[] = ['m', 'l', 'n', 'o'];

export function openMapStore(out: string): BlobStore {
    const file = `${out}/server/maps`;
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
        fs.rmSync(file, { recursive: true });
    }
    return new BlobStore(file);
}

export function packMaps(b: Build, maps: BlobStore): Set<string> {
    const dirtyMaps = new Set<string>();
    const pack = b.pack('map');
    const crcs = loadCrcs(b, 4);
    const removed = b.anyRemoved('maps', '.jm2');
    const all = b.isFull('maps') || removed || b.isChanged('pack/map.pack') || b.cache.count(4) === 0 || !maps.has('ready');

    const written = new Set<string>();
    const record = (part: MapPart, xz: string, data: Uint8Array | null) => {
        const key = `${part}${xz}`;
        const prev = maps.get(key);
        if (data) {
            written.add(key);
        }
        if (data ? sameBytes(prev, data) : !prev) {
            return;
        }

        let change = b.mapChanges.get(xz);
        if (!change) {
            change = {};
            b.mapChanges.set(xz, change);
        }
        change[part] = [prev, data];

        if (data) {
            maps.put(key, data);
        } else {
            maps.delete(key);
        }
    };

    if (all) {
        for (const key of Array.from(b.store.keys('u/map/'))) {
            b.packer.putUnit(key, null, b);
        }
        crcs.clear();
        if (removed || b.isChanged('pack/map.pack') || b.isFull('maps')) {
            b.cache.clearArchive(4);
            b.outputs.add('ondemand');
        }
    }

    for (const file of b.removed) {
        if (file.startsWith('maps/') && file.endsWith('.jm2')) {
            const xz = file.substring('maps/m'.length, file.length - '.jm2'.length);
            b.packer.putUnit(`u/map/${xz}`, null, b);
            for (const part of PARTS) {
                record(part, xz, null);
            }
            dirtyMaps.add(xz);
        }
    }

    let expected: Map<string, number> | null = null;
    if (b.opts.verify) {
        expected = new Map();
        for (const line of fs.readFileSync('data/raw/maps.crc', 'ascii').split(/\r?\n/)) {
            const eq = line.indexOf('=');
            if (eq > 0) {
                expected.set(line.substring(0, eq), parseInt(line.substring(eq + 1)));
            }
        }
    }
    const mismatched: string[] = [];

    const scratch = Packet.alloc(5);
    try {
        for (let id = 0; id < pack.max; id++) {
            const name = pack.getById(id);
            if (!name.startsWith('m')) {
                continue;
            }

            const xz = name.slice(1);
            const file = `maps/m${xz}.jm2`;
            if (!b.exists(file)) {
                printWarning(`missing map m${xz}`);
                continue;
            }

            if (!all && !b.isChanged(file)) {
                continue;
            }

            const map = readMap(b.readText(file));
            for (const [type, ids] of [
                ['loc', Array.from(map.loc.values(), list => list.map(loc => loc.id))],
                ['npc', Array.from(map.npc.values())],
                ['obj', Array.from(map.obj.values(), list => list.map(obj => obj.id))]
            ] as [string, number[][]][]) {
                const invalid = ids.flat().find(id => !(id >= 0 && id < b.pack(type).max));
                if (invalid !== undefined) {
                    throw new Error(`Invalid ${type} id ${invalid} in ${b.src}/${file}`);
                }
            }

            const mapId = pack.getByName(`m${xz}`);
            const locMapId = pack.getByName(`l${xz}`);

            scratch.pos = 0;
            encodeLand(map.land, scratch);
            const land = scratch.data.slice(0, scratch.pos);
            const landGz = compressGz(land)!;
            const landCrc = Packet.getcrc(landGz, 0, landGz.length);

            scratch.pos = 0;
            encodeLocs(map.loc, scratch);
            const locs = scratch.data.slice(0, scratch.pos);
            const locsGz = compressGz(locs)!;
            const locsCrc = Packet.getcrc(locsGz, 0, locsGz.length);

            if (expected) {
                const bad = [`m${xz}`, `l${xz}`].filter((key, i) => expected.has(key) && expected.get(key) !== (i === 0 ? landCrc : locsCrc));
                if (bad.length > 0) {
                    mismatched.push(...bad);
                    continue;
                }
            }

            record('m', xz, land);
            b.writeCache(4, mapId, landGz, 1, 'ondemand');
            crcs.set(mapId, landCrc);

            record('l', xz, locs);
            b.writeCache(4, locMapId, locsGz, 1, 'ondemand');
            crcs.set(locMapId, locsCrc);

            scratch.pos = 0;
            const npcIds = new Set<number>();
            for (const [key, ids] of map.npc) {
                scratch.p2(key);
                scratch.p1(ids.length);
                for (const npcId of ids) {
                    scratch.p2(npcId);
                    npcIds.add(npcId);
                }
            }
            record('n', xz, scratch.data.slice(0, scratch.pos));

            scratch.pos = 0;
            for (const [key, objs] of map.obj) {
                scratch.p2(key);
                scratch.p1(objs.length);
                for (const { id: objId, count } of objs) {
                    scratch.p2(objId);
                    scratch.p1(count);
                }
            }
            record('o', xz, scratch.data.slice(0, scratch.pos));

            const locIds = new Set<number>();
            for (const list of map.loc.values()) {
                for (const loc of list) {
                    locIds.add(loc.id);
                }
            }

            const entities = new BinWriter((npcIds.size + locIds.size) * 4 + 8);
            for (const ids of [npcIds, locIds]) {
                entities.u32(ids.size);
                for (const id of ids) {
                    entities.u32(id);
                }
            }
            b.packer.putUnit(`u/map/${xz}`, { deps: [], flags: [], body: entities.done() }, b);
            dirtyMaps.add(xz);
        }
    } finally {
        scratch.release();
    }

    if (all) {
        for (const key of Array.from(maps.keys())) {
            if (key !== 'ready' && !written.has(key)) {
                record(key[0] as MapPart, key.substring(1), null);
            }
        }
    }

    if (expected) {
        for (const [name, id] of pack.byName) {
            if (!name.startsWith('m') && !name.startsWith('l')) {
                continue;
            }
            const crc = crcs.get(id);
            if (crc !== undefined && expected.has(name) && crc !== expected.get(name) && !mismatched.includes(name)) {
                mismatched.push(name);
            }
        }

        if (mismatched.length > 0) {
            printError(mismatched.length > 1 ? 'Maps do not match the original cache:' : 'Map does not match the original cache:');
            for (const name of mismatched) {
                printDebug(name);
            }
            throw new Error('maps checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json');
        }
    }

    for (const [xz, change] of b.mapChanges) {
        if (change.m && !change.l) {
            const locs = maps.get(`l${xz}`);
            change.l = [locs, locs];
        } else if (change.l && !change.m) {
            const land = maps.get(`m${xz}`);
            change.m = [land, land];
        }
    }

    if (!maps.has('ready')) {
        maps.put('ready', Uint8Array.of(1));
    }
    saveCrcs(b, 4, crcs);
    return dirtyMaps;
}

export function mapEntities(b: Build): { xz: string; npcs: number[]; locs: number[] }[] {
    const maps: { xz: string; npcs: number[]; locs: number[] }[] = [];
    for (const key of b.store.keys('u/map/')) {
        const r = new BinReader(b.packer.getUnit(key)!.body);
        const npcs = Array.from({ length: r.u32() }, () => r.u32());
        const locs = Array.from({ length: r.u32() }, () => r.u32());
        maps.push({ xz: key.substring('u/map/'.length), npcs, locs });
    }
    return maps;
}
