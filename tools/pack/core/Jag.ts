import BZip2 from '#/io/BZip2.js';
import { genHash } from '#/io/Jagfile.js';
import BlobStore from '#/io/BlobStore.js';
import { hashBytes } from '#tools/pack/core/Packer.js';

export type JagEntry = { name: string; data: Uint8Array };

function compressCached(store: BlobStore, key: string, data: Uint8Array): Uint8Array {
    const hash = hashBytes(data);
    const cached = store.get(key);
    if (cached && cached.length > 28 && Buffer.from(cached.subarray(0, 27)).toString('latin1') === hash) {
        return cached.subarray(27);
    }

    const packed = BZip2.compress(data, false, true);
    const rec = new Uint8Array(27 + packed.length);
    rec.set(Buffer.from(hash, 'latin1'), 0);
    rec.set(packed, 27);
    store.put(key, rec);
    return packed;
}

export function buildJag(entries: JagEntry[], compressWhole: boolean, store: BlobStore, cacheKey: string): Uint8Array {
    const files: { hash: number; unpacked: number; packed: Uint8Array }[] = [];
    for (const entry of entries) {
        const packed = compressWhole ? entry.data : compressCached(store, `bz/${cacheKey}/${entry.name}`, entry.data);
        files.push({ hash: genHash(entry.name), unpacked: entry.data.length, packed });
    }

    let size = 2 + files.length * 10;
    for (const file of files) {
        size += file.packed.length;
    }

    const body = Buffer.allocUnsafe(size);
    let pos = 0;
    body.writeUInt16BE(files.length, pos);
    pos += 2;
    for (const file of files) {
        body.writeInt32BE(file.hash, pos);
        body.writeUIntBE(file.unpacked, pos + 4, 3);
        body.writeUIntBE(file.packed.length, pos + 7, 3);
        pos += 10;
    }
    for (const file of files) {
        body.set(file.packed, pos);
        pos += file.packed.length;
    }

    const payload = compressWhole ? compressCached(store, `bz/${cacheKey}/*`, body) : body;
    const out = Buffer.allocUnsafe(6 + payload.length);
    out.writeUIntBE(body.length, 0, 3);
    out.writeUIntBE(payload.length, 3, 3);
    out.set(payload, 6);
    return out;
}
