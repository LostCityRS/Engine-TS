import fs from 'fs';
import path from 'path';

const PUT = 1;
const DEL = 2;
const HEADER = 7;
const SNAPSHOT_MAGIC = 0x424c5332;
const COMPACT_MIN = 4 * 1024 * 1024;

type Entry = { off: number; len: number };

export default class BlobStore {
    readonly file: string;
    private readonly readOnly: boolean;
    private fd: number;
    private size = 0;
    private dead = 0;
    private index = new Map<string, Entry>();
    private pending = new Map<string, Uint8Array | null>();

    constructor(file: string, readOnly: boolean = false) {
        this.file = file;
        this.readOnly = readOnly;

        if (!readOnly) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            if (!fs.existsSync(file)) {
                fs.writeFileSync(file, '');
            }
        }

        this.fd = fs.openSync(file, readOnly ? 'r' : 'r+');
        this.size = fs.fstatSync(this.fd).size;
        this.load();
    }

    static exists(file: string): boolean {
        return fs.existsSync(file);
    }

    private load(): void {
        let from = 0;

        try {
            const snap = fs.readFileSync(`${this.file}.idx`);
            const view = new DataView(snap.buffer, snap.byteOffset, snap.byteLength);
            if (view.getUint32(0) === SNAPSHOT_MAGIC) {
                const logSize = view.getFloat64(4);
                if (logSize <= this.size) {
                    this.dead = view.getFloat64(12);
                    const count = view.getUint32(20);
                    let pos = 24;
                    for (let i = 0; i < count; i++) {
                        const keyLen = view.getUint16(pos);
                        const key = snap.toString('utf8', pos + 2, pos + 2 + keyLen);
                        pos += 2 + keyLen;
                        this.index.set(key, { off: view.getFloat64(pos), len: view.getUint32(pos + 8) });
                        pos += 12;
                    }
                    from = logSize;
                }
            }
        } catch {
            this.index.clear();
            this.dead = 0;
            from = 0;
        }

        if (from < this.size) {
            this.scan(from);
        }
    }

    private scan(from: number): void {
        const header = Buffer.alloc(HEADER);
        let pos = from;

        while (pos + HEADER <= this.size) {
            fs.readSync(this.fd, header, 0, HEADER, pos);
            const kind = header[0];
            const keyLen = header.readUInt16BE(1);
            const valLen = header.readUInt32BE(3);
            if ((kind !== PUT && kind !== DEL) || pos + HEADER + keyLen + valLen > this.size) {
                break;
            }

            const keyBuf = Buffer.alloc(keyLen);
            fs.readSync(this.fd, keyBuf, 0, keyLen, pos + HEADER);
            const key = keyBuf.toString('utf8');
            const prev = this.index.get(key);
            if (prev) {
                this.dead += prev.len;
            }

            if (kind === PUT) {
                this.index.set(key, { off: pos + HEADER + keyLen, len: valLen });
            } else {
                this.index.delete(key);
            }

            pos += HEADER + keyLen + valLen;
        }

        if (pos < this.size && !this.readOnly) {
            fs.ftruncateSync(this.fd, pos);
            this.size = pos;
        }
    }

    has(key: string): boolean {
        const p = this.pending.get(key);
        if (p !== undefined) {
            return p !== null;
        }

        return this.index.has(key);
    }

    get(key: string): Uint8Array | null {
        const p = this.pending.get(key);
        if (p !== undefined) {
            return p;
        }

        const entry = this.index.get(key);
        if (!entry) {
            return null;
        }

        const out = Buffer.allocUnsafe(entry.len);
        fs.readSync(this.fd, out, 0, entry.len, entry.off);
        return out;
    }

    getText(key: string): string | null {
        const data = this.get(key);
        return data ? Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8') : null;
    }

    put(key: string, value: Uint8Array): void {
        this.pending.set(key, value);
    }

    putText(key: string, value: string): void {
        this.pending.set(key, Buffer.from(value, 'utf8'));
    }

    delete(key: string): void {
        if (this.has(key)) {
            this.pending.set(key, null);
        }
    }

    *keys(prefix: string = ''): IterableIterator<string> {
        for (const key of this.index.keys()) {
            if (key.startsWith(prefix) && this.pending.get(key) !== null) {
                yield key;
            }
        }

        for (const [key, value] of this.pending) {
            if (value !== null && !this.index.has(key) && key.startsWith(prefix)) {
                yield key;
            }
        }
    }

    get stale(): boolean {
        const stat = fs.statSync(this.file, { throwIfNoEntry: false });
        return !stat || stat.size !== this.size || stat.ino !== fs.fstatSync(this.fd).ino;
    }

    get dirty(): boolean {
        return this.pending.size > 0;
    }

    discard(): void {
        this.pending.clear();
    }

    commit(): boolean {
        if (this.readOnly || this.pending.size === 0) {
            return false;
        }

        let total = 0;
        const records: [Buffer, Uint8Array | null][] = [];
        for (const [key, value] of this.pending) {
            if (value === null && !this.index.has(key)) {
                continue;
            }

            const keyBuf = Buffer.from(key, 'utf8');
            records.push([keyBuf, value]);
            total += HEADER + keyBuf.length + (value ? value.length : 0);
        }

        const out = Buffer.allocUnsafe(total);
        let pos = 0;
        for (const [keyBuf, value] of records) {
            const key = keyBuf.toString('utf8');
            out[pos] = value ? PUT : DEL;
            out.writeUInt16BE(keyBuf.length, pos + 1);
            out.writeUInt32BE(value ? value.length : 0, pos + 3);
            keyBuf.copy(out, pos + HEADER);
            pos += HEADER + keyBuf.length;

            const prev = this.index.get(key);
            if (prev) {
                this.dead += prev.len;
            }

            if (value) {
                out.set(value, pos);
                this.index.set(key, { off: this.size + pos, len: value.length });
                pos += value.length;
            } else {
                this.index.delete(key);
            }
        }

        fs.writeSync(this.fd, out, 0, out.length, this.size);
        this.size += out.length;
        this.pending.clear();

        if (this.dead > COMPACT_MIN && this.dead > this.size - this.dead) {
            this.compact();
        } else {
            this.writeSnapshot();
        }

        return true;
    }

    private compact(): void {
        const tmp = `${this.file}.tmp`;
        const fd = fs.openSync(tmp, 'w');
        const next = new Map<string, Entry>();
        let pos = 0;

        for (const [key, entry] of this.index) {
            const keyBuf = Buffer.from(key, 'utf8');
            const rec = Buffer.allocUnsafe(HEADER + keyBuf.length + entry.len);
            rec[0] = PUT;
            rec.writeUInt16BE(keyBuf.length, 1);
            rec.writeUInt32BE(entry.len, 3);
            keyBuf.copy(rec, HEADER);
            fs.readSync(this.fd, rec, HEADER + keyBuf.length, entry.len, entry.off);
            fs.writeSync(fd, rec, 0, rec.length, pos);
            next.set(key, { off: pos + HEADER + keyBuf.length, len: entry.len });
            pos += rec.length;
        }

        fs.closeSync(fd);
        fs.closeSync(this.fd);
        fs.renameSync(tmp, this.file);
        this.fd = fs.openSync(this.file, 'r+');
        this.index = next;
        this.size = pos;
        this.dead = 0;
        this.writeSnapshot();
    }

    private writeSnapshot(): void {
        let total = 24;
        const keys: Buffer[] = [];
        for (const key of this.index.keys()) {
            const keyBuf = Buffer.from(key, 'utf8');
            keys.push(keyBuf);
            total += 14 + keyBuf.length;
        }

        const out = Buffer.allocUnsafe(total);
        out.writeUInt32BE(SNAPSHOT_MAGIC, 0);
        out.writeDoubleBE(this.size, 4);
        out.writeDoubleBE(this.dead, 12);
        out.writeUInt32BE(keys.length, 20);

        let pos = 24;
        let i = 0;
        for (const entry of this.index.values()) {
            const keyBuf = keys[i++];
            out.writeUInt16BE(keyBuf.length, pos);
            keyBuf.copy(out, pos + 2);
            pos += 2 + keyBuf.length;
            out.writeDoubleBE(entry.off, pos);
            out.writeUInt32BE(entry.len, pos + 8);
            pos += 12;
        }

        fs.writeFileSync(`${this.file}.idx.tmp`, out);
        fs.renameSync(`${this.file}.idx.tmp`, `${this.file}.idx`);
    }

    close(): void {
        fs.closeSync(this.fd);
    }
}
