export class BinWriter {
    buf: Buffer;
    pos = 0;

    constructor(size: number = 256) {
        this.buf = Buffer.allocUnsafe(size);
    }

    private ensure(n: number): void {
        if (this.pos + n <= this.buf.length) {
            return;
        }

        let size = this.buf.length * 2;
        while (size < this.pos + n) {
            size *= 2;
        }

        const next = Buffer.allocUnsafe(size);
        this.buf.copy(next, 0, 0, this.pos);
        this.buf = next;
    }

    u8(v: number): void {
        this.ensure(1);
        this.buf[this.pos++] = v;
    }

    u32(v: number): void {
        this.ensure(4);
        this.buf.writeUInt32BE(v >>> 0, this.pos);
        this.pos += 4;
    }

    i32(v: number): void {
        this.ensure(4);
        this.buf.writeInt32BE(v | 0, this.pos);
        this.pos += 4;
    }

    f64(v: number): void {
        this.ensure(8);
        this.buf.writeDoubleBE(v, this.pos);
        this.pos += 8;
    }

    str(v: string): void {
        const len = Buffer.byteLength(v, 'utf8');
        this.u32(len);
        this.ensure(len);
        this.buf.write(v, this.pos, 'utf8');
        this.pos += len;
    }

    bytes(v: Uint8Array | null): void {
        if (v === null) {
            this.u32(0xffffffff);
            return;
        }

        this.u32(v.length);
        this.ensure(v.length);
        this.buf.set(v, this.pos);
        this.pos += v.length;
    }

    done(): Buffer {
        return this.buf.subarray(0, this.pos);
    }
}

export class BinReader {
    buf: Buffer;
    pos = 0;

    constructor(data: Uint8Array) {
        this.buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    }

    get remaining(): number {
        return this.buf.length - this.pos;
    }

    u8(): number {
        return this.buf[this.pos++];
    }

    u32(): number {
        const v = this.buf.readUInt32BE(this.pos);
        this.pos += 4;
        return v;
    }

    i32(): number {
        const v = this.buf.readInt32BE(this.pos);
        this.pos += 4;
        return v;
    }

    f64(): number {
        const v = this.buf.readDoubleBE(this.pos);
        this.pos += 8;
        return v;
    }

    str(): string {
        const len = this.u32();
        const v = this.buf.toString('utf8', this.pos, this.pos + len);
        this.pos += len;
        return v;
    }

    bytes(): Uint8Array | null {
        const len = this.u32();
        if (len === 0xffffffff) {
            return null;
        }

        const v = this.buf.subarray(this.pos, this.pos + len);
        this.pos += len;
        return v;
    }
}

export function sameBytes(a: Uint8Array | null, b: Uint8Array | null): boolean {
    if (a === b) {
        return true;
    }

    if (!a || !b || a.length !== b.length) {
        return false;
    }

    return Buffer.compare(a, b) === 0;
}
