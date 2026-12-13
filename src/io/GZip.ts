import zlib from 'zlib';

import { printException } from '#/util/Logger.js';

function compressGz(src: Uint8Array, off: number = 0, len: number = src.length): Uint8Array | null {
    try {
        const data = new Uint8Array(zlib.gzipSync(src.subarray(off, off + len)));
        data[9] = 0;
        return data;
    } catch (err) {
        printException('Failed to compress gzip data', err);
        return null;
    }
}

function decompressGz(src: Uint8Array, off: number = 0, len: number = src.length): Uint8Array | null {
    try {
        return new Uint8Array(zlib.gunzipSync(src.subarray(off, off + len)));
    } catch (err) {
        printException('Failed to decompress gzip data', err);
        return null;
    }
}

export { compressGz, decompressGz };
