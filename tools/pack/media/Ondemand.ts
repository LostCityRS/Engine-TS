import path from 'path';

import { compressGz } from '#/io/GZip.js';
import Packet from '#/io/Packet.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import { Build } from '#tools/pack/core/Packer.js';

type Source = { archive: number; pack: string; roots: string[]; ext: string };

const SOURCES: Source[] = [
    { archive: 1, pack: 'model', roots: ['models'], ext: '.ob2' },
    { archive: 2, pack: 'animset', roots: ['models'], ext: '.anim' },
    { archive: 3, pack: 'midi', roots: ['jingles', 'songs'], ext: '.mid' }
];

export function loadCrcs(b: Build, archive: number): Map<number, number> {
    const crcs = new Map<number, number>();
    const data = b.store.get(`crc/${archive}`);
    if (data) {
        const r = new BinReader(data);
        const count = r.u32();
        for (let i = 0; i < count; i++) {
            crcs.set(r.u32(), r.i32());
        }
    }
    return crcs;
}

export function saveCrcs(b: Build, archive: number, crcs: Map<number, number>): void {
    const out = new BinWriter(crcs.size * 8 + 4);
    out.u32(crcs.size);
    for (const [id, crc] of crcs) {
        out.u32(id);
        out.i32(crc);
    }
    const data = out.done();
    if (!sameBytes(b.store.get(`crc/${archive}`), data)) {
        b.store.put(`crc/${archive}`, data);
    }
}

export function animFrames(b: Build, name: string): number[] {
    const data = b.store.get(`af/${name}`);
    if (!data) {
        return [];
    }
    const r = new BinReader(data);
    const frames: number[] = new Array(r.u32());
    for (let i = 0; i < frames.length; i++) {
        frames[i] = r.u32();
    }
    return frames;
}

export function packOndemand(b: Build): void {
    for (const src of SOURCES) {
        const pack = b.pack(src.pack);
        const files: string[] = [];
        for (const root of src.roots) {
            files.push(...b.files(root, src.ext));
        }

        const removed = src.roots.some(root => b.anyRemoved(root, src.ext));
        const all = b.isChanged(`pack/${src.pack}.pack`) || removed || b.cache.count(src.archive) === 0 || !b.store.has(`crc/${src.archive}`);
        const crcs = all ? new Map<number, number>() : loadCrcs(b, src.archive);
        if (all && (b.isChanged(`pack/${src.pack}.pack`) || removed)) {
            b.cache.clearArchive(src.archive);
        }

        let dirty = all;
        for (const file of files) {
            if (!all && !b.isChanged(file)) {
                continue;
            }

            const name = path.basename(file, src.ext);
            const id = pack.getByName(name);
            if (id === -1) {
                throw new Error(`${src.pack}: ${name} is missing an ID line, you may need to edit ${b.src}/pack/${src.pack}.pack`);
            }

            const data = b.readBytes(file);
            const packed = data.length ? compressGz(data)! : new Uint8Array();
            b.writeCache(src.archive, id, packed, 1, 'ondemand');
            crcs.set(id, Packet.getcrc(packed, 0, packed.length));
            dirty = true;

            if (src.archive === 2) {
                const anim = new Packet(data);
                const count = anim.g2();
                const frames = new BinWriter(count * 4 + 4);
                frames.u32(count);
                for (let frame = 0; frame < count; frame++) {
                    frames.u32(anim.g2());
                    anim.pos++;
                }
                b.store.put(`af/${name}`, frames.done());
            }
        }

        if (dirty) {
            saveCrcs(b, src.archive, crcs);
        }
    }
}
