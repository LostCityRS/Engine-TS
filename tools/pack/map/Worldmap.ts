import FloType from '#/cache/config/FloType.js';
import LocType from '#/cache/config/LocType.js';
import NpcType from '#/cache/config/NpcType.js';
import { LocShape } from '#/engine/routefinder/flags.js';
import BlobStore from '#/io/BlobStore.js';
import Packet from '#/io/Packet.js';
import { printWarning } from '#/util/Logger.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import { Build } from '#tools/pack/core/Packer.js';
import { image, spriteJag } from '#tools/pack/sprite/Images.js';

const refColors = [
    [0x00000038, 0x00847776],
    [0x00000016, 0x00504746],
    [0x00000022, 0x00564d4d],
    [0x0000002d, 0x00766a69],
    [0x00000000, 0x003a1c0c],
    [0x00000000, 0x004f648d],
    [0x00000000, 0x001f6248],
    [0x0000001e, 0x00504746],
    [0x01500053, 0x00bbb9b2],
    [0x0000001a, 0x00463f3f],
    [0x0000000b, 0x00100f0f],
    [0x00000000, 0x003f3934],
    [0x0000a822, 0x0095342f],
    [0x0090ec0c, 0x00503911],
    [0x0090ec0c, 0x003b250c],
    [0x00715411, 0x00674204],
    [0x00715411, 0x004f3a03],
    [0x03815422, 0x0012068c],
    [0x00000000, 0x00e15f15],
    [0x00000000, 0x004d4d4f],
    [0x00915419, 0x00887006],
    [0x00a09419, 0x00544a24],
    [0x00a09419, 0x00605528],
    [0x00000000, 0x0038322d],
    [0x00b09435, 0x00c09757],
    [0x00c06821, 0x00786d42],
    [0x00000000, 0x00282011],
    [0x00000000, 0x00595650],
    [0x01611c14, 0x0036760f],
    [0x0150004f, 0x00aea5a4],
    [0x00a11012, 0x003b3507],
    [0x00000000, 0x00363029],
    [0x0150004a, 0x00b6babe],
    [0x0000001a, 0x003e3836],
    [0x00000000, 0x003a1c0c],
    [0x0080f013, 0x005b4d14],
    [0x00000000, 0x00060404],
    [0x03106027, 0x0058697c],
    [0x00000000, 0x00799ed7],
    [0x03808427, 0x00404995],
    [0x03107420, 0x00324a5b],
    [0xff21542a, 0x00503000],
    [0xff21542a, 0x00503000],
    [0x0000001a, 0x0046403f],
    [0x00000000, 0x003a1c0c],
    [0x00000000, 0x00282011],
    [0x00000000, 0x00595650],
    [0x01611c14, 0x00154301],
    [0x01011413, 0x002c3306],
    [0x00c11c15, 0x0064630c],
    [0x0141181f, 0x00569006],
    [0x0110ac21, 0x00747a26],
    [0x00d10c0f, 0x003f3407],
    [0x0250e011, 0x0014412b],
    [0x00000027, 0x00544b4a],
    [0x00000019, 0x00423b3b],
    [0x0000000f, 0x001b1717],
    [0x0150004f, 0x00aea4a4],
    [0x01500049, 0x009699a2],
    [0x01500049, 0x0097a498],
    [0x00c0742b, 0x00847349],
    [0x00b0a436, 0x00cdbe41],
    [0x0090ec0c, 0x004a3817],
    [0x0090b415, 0x003c351a],
    [0x00a11012, 0x0045310f],
    [0x00715411, 0x005b3303],
    [0x0080f013, 0x00382906],
    [0x00b09435, 0x00a39845],
    [0x0090b415, 0x005b431c],
    [0x00a11012, 0x004a3003],
    [0x00715411, 0x004f2d03],
    [0x00000001, 0x00060404],
    [0x03106027, 0x004b6387],
    [0xffd06027, 0x00745453],
    [0x03106027, 0x00416075],
    [0x00b0a82d, 0x00a47a33],
    [0x0080782f, 0x00816648],
    [0x0080283c, 0x00bfa054],
    [0x00b06826, 0x00817a38],
    [0x0080a41c, 0x00775032],
    [0x00909012, 0x00483c28],
    [0x0090301a, 0x003a3529],
    [0x00903014, 0x0028261c],
    [0x00000000, 0x007c693b],
    [0x01203c0f, 0x002c321c],
    [0x00015407, 0x000a0100],
    [0x0390601d, 0x00322d50],
    [0x00a04417, 0x00605435],
    [0x0090b814, 0x00362811],
    [0x00903c0d, 0x000f0e0b],
    [0x00909012, 0x002f271a],
    [0x0090301a, 0x00494133],
    [0x01906416, 0x00344e2b],
    [0x00903014, 0x002b251e],
    [0x03108c23, 0x00295163],
    [0x00a0c40f, 0x004e4818],
    [0x00a04419, 0x00443e30],
    [0x00a0440d, 0x001d1b15],
    [0x01c0a018, 0x00224f22],
    [0x0150dc13, 0x00466b17],
    [0x00a0c011, 0x0055431b],
    [0x01203c0f, 0x00303224],
    [0x02605c07, 0x00030704]
];

const SEGMENTS = ['underlay', 'overlay', 'loc', 'obj', 'npc', 'multi', 'free'] as const;
const CSV_FILES = ['maps/multiway.csv', 'maps/free2play.csv', 'maps/ignore.csv'];
const STATIC_FILES = [
    'maps/labels.txt',
    'fonts/b12_full.png',
    'fonts/meta/b12_full.opt',
    'sprites/mapscene.png',
    'sprites/mapfunction.png',
    'sprites/mapdots.png',
    'sprites/meta/mapscene.opt',
    'sprites/meta/mapfunction.opt',
    'sprites/meta/mapdots.opt'
];
const FONTS = ['f11', 'f12', 'f14', 'f17', 'f19', 'f22', 'f26', 'f30'];

type Segment = { parts: (Uint8Array | null)[]; locs: number[]; npcs: number[] };
type Area = Map<number, Uint8Array>;

function readArea(b: Build, file: string, name: string): Area {
    const area: Area = new Map();
    const tile = (level: number, x: number, z: number) => {
        const square = ((x >> 6) << 8) | (z >> 6);
        let bits = area.get(square);
        if (!bits) {
            bits = new Uint8Array(4 * 4096);
            area.set(square, bits);
        }
        return { bits, slot: (level << 12) | ((x & 63) << 6) | (z & 63) };
    };

    const lines = b.readText(file).split(/\r?\n/);
    for (const line of lines) {
        if (line.startsWith('//') || !line.length) {
            continue;
        }

        const parts = line.split(',');
        if (parts.length === 2) {
            const [fromLevel, fromMx, fromMz, fromLx, fromLz] = parts[0].split('_').map(x => parseInt(x));
            const [, toMx, toMz, toLx, toLz] = parts[1].split('_').map(x => parseInt(x));

            if (fromLx % 8 !== 0 || fromLz % 8 !== 0 || toLx % 8 !== 7 || toLz % 8 !== 7 || fromMx > toMx || fromMz > toMz || (fromMx <= toMx && fromMz <= toMz && (fromLx > toLx || fromLz > toLz))) {
                printWarning(`${name} map not aligned to a zone ${line}`);
            }

            const endX = (toMx << 6) + toLx;
            const endZ = (toMz << 6) + toLz;
            for (let x = (fromMx << 6) + fromLx; x <= endX; x++) {
                for (let z = (fromMz << 6) + fromLz; z <= endZ; z++) {
                    const { bits, slot } = tile(fromLevel, x, z);
                    if (bits[slot]) {
                        printWarning(`Overlapping ${name} map ${line}`);
                    }
                    bits[slot] = 1;
                }
            }
        } else {
            const [level, mx, mz, lx, lz] = line.split('_').map(x => parseInt(x));
            for (let i = 0; i < 8; i++) {
                for (let j = 0; j < 8; j++) {
                    const { bits, slot } = tile(level, (mx << 6) + lx + i, (mz << 6) + lz + j);
                    bits[slot] = 1;
                }
            }
        }
    }

    return area;
}

function grid(fill: number): Int32Array {
    return new Int32Array(4 * 4096).fill(fill);
}

function encodeSegment(maps: BlobStore, mx: number, mz: number, multi: Area, free: Area): Segment {
    const xz = `${mx}_${mz}`;
    const parts: (Uint8Array | null)[] = new Array(SEGMENTS.length).fill(null);
    const locs = new Set<number>();
    const npcs = new Set<number>();
    const at = (level: number, x: number, z: number) => (level << 12) | (x << 6) | z;

    const level = mx == 33 && mz >= 71 && mz <= 73 ? 1 : 0;

    const flags = grid(0);
    const overlayIds = grid(-1);
    const overlayShape = grid(0);
    const overlayRotation = grid(0);
    const underlayIds = grid(-1);

    const land = new Packet(maps.get(`m${xz}`)!);
    for (let l = 0; l < 4; l++) {
        for (let x = 0; x < 64; x++) {
            for (let z = 0; z < 64; z++) {
                const i = at(l, x, z);
                while (true) {
                    const opcode = land.g1();
                    if (opcode === 0) {
                        break;
                    } else if (opcode === 1) {
                        land.g1();
                        break;
                    }

                    if (opcode <= 49) {
                        overlayIds[i] = land.g1();
                        overlayShape[i] = (opcode - 2) / 4;
                        overlayRotation[i] = (opcode - 2) & 0x3;
                    } else if (opcode <= 81) {
                        flags[i] = opcode - 49;
                    } else {
                        underlayIds[i] = opcode - 81;
                    }
                }
            }
        }
    }

    const overlay = new Uint8Array(2 + 8192);
    const underlay = new Uint8Array(2 + 4096);
    overlay[0] = underlay[0] = mx;
    overlay[1] = underlay[1] = mz;
    let op = 2;
    let up = 2;
    for (let x = 0; x < 64; x++) {
        for (let z = 0; z < 64; z++) {
            const actual = at(((flags[at(1, x, z)] & 0x2) === 2 ? 1 : 0) + level, x, z);
            if (overlayIds[actual] !== -1) {
                overlay[op++] = overlayIds[actual];
                overlay[op++] = overlayRotation[actual] + (overlayShape[actual] << 2);
            } else {
                overlay[op++] = 0;
            }
            underlay[up++] = underlayIds[actual] !== -1 ? underlayIds[actual] : 0;
        }
    }
    parts[0] = underlay.subarray(0, up);
    parts[1] = overlay.subarray(0, op);

    const locData = maps.get(`l${xz}`);
    if (!locData) {
        return { parts, locs: [], npcs: [] };
    }

    const walls = grid(-1);
    const mapscenes = grid(-1);
    const mapfunctions = grid(-1);
    const locBuf = new Packet(locData);
    let locId = -1;
    let locIdOffset = locBuf.gsmarts();
    while (locIdOffset !== 0) {
        locId += locIdOffset;
        locs.add(locId);

        let coord = 0;
        let coordOffset = locBuf.gsmarts();
        while (coordOffset !== 0) {
            coord += coordOffset - 1;
            const z = coord & 0x3f;
            const x = (coord >> 6) & 0x3f;
            const l = (coord >> 12) & 0x3;

            const info = locBuf.g1();
            coordOffset = locBuf.gsmarts();

            const bridged = (l === 1 ? flags[at(l, x, z)] & 0x2 : flags[at(1, x, z)] & 0x2) === 2;
            const actualLevel = bridged ? l - 1 : l;
            if (actualLevel < 0) {
                continue;
            }

            const type = LocType.get(locId);
            const shape = info >> 2;
            const angle = info & 0x3;

            if (type.mapscene === 22) {
                continue;
            }

            const i = at(actualLevel, x, z);
            if (walls[i] === -1) {
                if (shape == LocShape.WALL_STRAIGHT) {
                    walls[i] = 1 + angle + (type.active ? 4 : 0);
                } else if (shape === LocShape.WALL_L) {
                    walls[i] = 9 + angle + (type.active ? 4 : 0);
                } else if (shape === LocShape.WALLDECOR_STRAIGHT_NOOFFSET) {
                    walls[i] = 17 + angle + (type.active ? 4 : 0);
                } else if (shape === LocShape.WALL_DIAGONAL) {
                    walls[i] = 25 + (angle % 2) + (type.active ? 2 : 0);
                }
            }

            if (type.mapscene !== -1) {
                mapscenes[i] = type.mapscene;
            }

            if (type.mapfunction !== -1) {
                mapfunctions[i] = type.mapfunction;
            }
        }
        locIdOffset = locBuf.gsmarts();
    }

    const loc = Packet.alloc(2);
    loc.p1(mx);
    loc.p1(mz);
    for (let x = 0; x < 64; x++) {
        for (let z = 0; z < 64; z++) {
            const i = at(level, x, z);
            if (walls[i] !== -1) {
                loc.p1(walls[i]);
            }
            if (mapscenes[i] !== -1) {
                loc.p1(29 + mapscenes[i]);
            }
            if (mapfunctions[i] !== -1) {
                loc.p1(160 + mapfunctions[i]);
            }
            loc.p1(0);
        }
    }
    parts[2] = loc.data.slice(0, loc.pos);
    loc.release();

    const presence = (data: Uint8Array | null, stride: number, keep: (id: number) => boolean): Uint8Array | null => {
        if (!data || data.length === 0) {
            return null;
        }

        const tiles = new Uint8Array(4 * 4096);
        const buf = new Packet(data);
        while (buf.available > 0) {
            const pos = buf.g2() & 0x3fff;
            const count = buf.g1();
            for (let j = 0; j < count; j++) {
                const id = buf.g2();
                buf.pos += stride;
                if (keep(id)) {
                    tiles[pos] = 1;
                }
            }
        }

        const out = new Uint8Array(2 + 4096);
        out[0] = mx;
        out[1] = mz;
        out.set(tiles.subarray(level << 12, (level << 12) + 4096), 2);
        return out;
    };

    parts[3] = presence(maps.get(`o${xz}`), 1, () => true);
    parts[4] = presence(maps.get(`n${xz}`), 0, id => {
        npcs.add(id);
        return NpcType.get(id).minimap;
    });

    const square = (mx << 8) | mz;
    for (const [index, area] of [
        [5, multi],
        [6, free]
    ] as [number, Area][]) {
        const bits = area.get(square);
        if (bits && bits.some(x => x !== 0)) {
            const out = new Uint8Array(2 + 4096);
            out[0] = mx;
            out[1] = mz;
            out.set(bits.subarray(0, 4096), 2);
            parts[index] = out;
        }
    }

    return { parts, locs: Array.from(locs), npcs: Array.from(npcs) };
}

function writeSegment(seg: Segment): Uint8Array {
    const out = new BinWriter(16384);
    for (const part of seg.parts) {
        out.bytes(part);
    }
    out.u32(seg.locs.length);
    for (const id of seg.locs) {
        out.u32(id);
    }
    out.u32(seg.npcs.length);
    for (const id of seg.npcs) {
        out.u32(id);
    }
    return out.done();
}

function readSegment(data: Uint8Array): Segment {
    const r = new BinReader(data);
    const parts: (Uint8Array | null)[] = [];
    for (let i = 0; i < SEGMENTS.length; i++) {
        parts.push(r.bytes());
    }
    const locs: number[] = new Array(r.u32());
    for (let i = 0; i < locs.length; i++) {
        locs[i] = r.u32();
    }
    const npcs: number[] = new Array(r.u32());
    for (let i = 0; i < npcs.length; i++) {
        npcs[i] = r.u32();
    }
    return { parts, locs, npcs };
}

function attrs(b: Build): { loc: Int32Array; npc: Uint8Array } {
    LocType.load(b.out);
    NpcType.load(b.out);

    const loc = new Int32Array(LocType.count);
    for (let id = 0; id < LocType.count; id++) {
        const type = LocType.get(id);
        loc[id] = ((type.mapscene & 0xffff) << 16) | ((type.mapfunction & 0x7fff) << 1) | (type.active ? 1 : 0);
    }

    const npc = new Uint8Array(NpcType.count);
    for (let id = 0; id < NpcType.count; id++) {
        npc[id] = NpcType.get(id).minimap ? 1 : 0;
    }

    return { loc, npc };
}

export async function packWorldmap(b: Build, maps: BlobStore, dirtyMaps: Set<string>): Promise<void> {
    const pack = b.pack('map');
    const all = b.isFull('maps') || b.fresh || b.isChanged('pack/map.pack') || CSV_FILES.some(file => b.isChanged(file));
    const typesChanged = b.outputs.has('loc') || b.outputs.has('npc') || !b.store.has('wmattr/loc');

    const dirty = new Set(dirtyMaps);
    let loaded = false;
    if (typesChanged) {
        const next = attrs(b);
        loaded = true;
        const prevLoc = b.store.get('wmattr/loc');
        const prevNpc = b.store.get('wmattr/npc');
        const changedLocs = new Set<number>();
        const changedNpcs = new Set<number>();
        const oldLoc = prevLoc ? new Int32Array(new Uint8Array(prevLoc).buffer) : new Int32Array(0);
        const oldNpc = prevNpc ?? new Uint8Array(0);
        for (let id = 0; id < Math.max(oldLoc.length, next.loc.length); id++) {
            if (oldLoc[id] !== next.loc[id]) {
                changedLocs.add(id);
            }
        }
        for (let id = 0; id < Math.max(oldNpc.length, next.npc.length); id++) {
            if (oldNpc[id] !== next.npc[id]) {
                changedNpcs.add(id);
            }
        }

        if (changedLocs.size || changedNpcs.size) {
            for (const key of b.store.keys('wm/')) {
                const seg = readSegment(b.store.get(key)!);
                if (seg.locs.some(id => changedLocs.has(id)) || seg.npcs.some(id => changedNpcs.has(id))) {
                    dirty.add(key.substring(3));
                }
            }
        }

        b.store.put('wmattr/loc', new Uint8Array(next.loc.buffer.slice(0)));
        b.store.put('wmattr/npc', next.npc);
    }

    const staticChanged = STATIC_FILES.some(file => b.isChanged(file)) || FONTS.some(font => b.isChanged(`fonts/${font}.fm`)) || b.outputs.has('flo');
    if (!all && dirty.size === 0 && !staticChanged && !b.outputMissing('mapview/worldmap.jag')) {
        return;
    }

    const multi = readArea(b, 'maps/multiway.csv', 'multiway');
    const free = readArea(b, 'maps/free2play.csv', 'free');
    const ignore = readArea(b, 'maps/ignore.csv', 'ignore');

    if (!loaded) {
        LocType.load(b.out);
        NpcType.load(b.out);
    }

    const streams = SEGMENTS.map(() => [] as Uint8Array[]);
    for (let mapId = 0; mapId < pack.max; mapId++) {
        const mapName = pack.getById(mapId);
        if (!mapName.startsWith('m') || !maps.has(mapName)) {
            continue;
        }

        const xz = mapName.substring(1);
        const [mx, mz] = xz.split('_').map(x => parseInt(x));
        const ignored = ignore.get((mx << 8) | mz);
        if (ignored && ignored[0]) {
            continue;
        }

        let seg: Segment;
        const cached = b.store.get(`wm/${xz}`);
        if (!all && cached && !dirty.has(xz)) {
            seg = readSegment(cached);
        } else {
            seg = encodeSegment(maps, mx, mz, multi, free);
            const data = writeSegment(seg);
            if (!sameBytes(cached, data)) {
                b.store.put(`wm/${xz}`, data);
            }
        }

        for (let i = 0; i < SEGMENTS.length; i++) {
            const part = seg.parts[i];
            if (part) {
                streams[i].push(part);
            }
        }
    }

    FloType.load(b.out);
    const floorcol = Buffer.allocUnsafe(2 + FloType.configs.length * 8);
    floorcol.writeUInt16BE(FloType.configs.length & 0xffff, 0);
    for (let i = 0; i < FloType.configs.length; i++) {
        floorcol.writeInt32BE(refColors[i][0] | 0, 2 + i * 8);
        floorcol.writeInt32BE(refColors[i][1] | 0, 6 + i * 8);
    }

    const labelsSrc = b
        .readText('maps/labels.txt')
        .split(/\r?\n/)
        .filter(x => x.startsWith('='))
        .map(x => x.substring(1).split(','));
    const labels = Packet.alloc(3);
    labels.p2(labelsSrc.length);
    for (const [text, x, z, type] of labelsSrc) {
        labels.pjstr(text);
        labels.p2(parseInt(x));
        labels.p2(parseInt(z));
        labels.p1(parseInt(type));
    }

    const entries: [string, Uint8Array | Awaited<ReturnType<typeof image>>][] = [];
    for (let i = 0; i < SEGMENTS.length; i++) {
        entries.push([`${SEGMENTS[i]}.dat`, Buffer.concat(streams[i])]);
    }
    entries.push(['floorcol.dat', floorcol]);
    entries.push(['mapscene.dat', await image(b, 'sprites', 'mapscene')]);
    entries.push(['mapfunction.dat', await image(b, 'sprites', 'mapfunction')]);
    entries.push(['b12_full.dat', await image(b, 'fonts', 'b12_full')]);
    for (const font of FONTS) {
        entries.push([`${font}.dat`, b.readBytes(`fonts/${font}.fm`)]);
    }
    entries.push(['mapdots.dat', await image(b, 'sprites', 'mapdots')]);

    const jag = spriteJag(entries, false, b, 'worldmap', [{ name: 'labels.dat', data: labels.data.slice(0, labels.pos) }]);
    labels.release();
    b.writeOutput('mapview/worldmap.jag', jag, 'worldmap');
}
