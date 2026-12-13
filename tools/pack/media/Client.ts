import fs from 'fs';
import path from 'path';

import Packet from '#/io/Packet.js';
import { buildJag } from '#tools/pack/core/Jag.js';
import { Build } from '#tools/pack/core/Packer.js';

export function packWordenc(b: Build): void {
    const packed = fs.readFileSync('data/raw/wordenc');
    if (b.opts.verify && !Packet.checkcrc(packed, 0, packed.length, 1386621111)) {
        throw new Error('wordenc checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json');
    }

    b.writeCache(0, 7, packed, 0, 'client');
}

export function packSounds(b: Build): void {
    const files = b.files('synth', '.synth');
    const rebuild = b.anyChanged(files) || b.anyRemoved('synth') || b.isChanged('pack/synth.order') || b.isChanged('pack/synth.pack') || b.outputMissing('client/sounds');
    if (!rebuild && b.cache.has(0, 8)) {
        return;
    }

    const pack = b.pack('synth');
    const nameToFile = new Map<string, string>();
    let size = 2;
    for (const file of files) {
        const name = path.basename(file, path.extname(file));
        if (pack.getByName(name) !== -1) {
            nameToFile.set(name, file);
        }
    }

    const orderText = b.exists('pack/synth.order') ? b.readText('pack/synth.order') : '';
    const order = orderText
        .split(/\r?\n/)
        .filter(x => x)
        .map(x => parseInt(x));

    const parts: [number, Buffer][] = [];
    for (const id of order) {
        const name = pack.getById(id);
        const file = name ? nameToFile.get(name) : undefined;
        if (!file) {
            continue;
        }

        const data = b.readBytes(file);
        parts.push([id, data]);
        size += 2 + data.length;
    }

    const out = Buffer.allocUnsafe(size);
    let pos = 0;
    for (const [id, data] of parts) {
        out.writeUInt16BE(id & 0xffff, pos);
        out.set(data, pos + 2);
        pos += 2 + data.length;
    }
    out.writeUInt16BE(0xffff, pos);

    const jag = buildJag([{ name: 'sounds.dat', data: out }], false, b.store, 'sounds');
    if (b.opts.verify && !Packet.checkcrc(jag, 0, jag.length, -759577225)) {
        throw new Error('sounds checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json');
    }

    b.writeOutput('client/sounds', jag, 'client');
    b.writeCache(0, 8, jag, 0, 'client');
}
