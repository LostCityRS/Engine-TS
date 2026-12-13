import { BinReader, BinWriter } from '#tools/pack/core/Bin.js';

export type Unit = {
    deps: string[];
    flags: number[];
    body: Uint8Array;
};

export function encodeUnit(unit: Unit): Uint8Array {
    const out = new BinWriter(unit.body.length + 64);
    out.u32(unit.deps.length);
    for (const dep of unit.deps) {
        out.str(dep);
    }
    out.u32(unit.flags.length);
    for (const v of unit.flags) {
        out.u32(v);
    }
    out.bytes(unit.body);
    return out.done();
}

export function decodeUnit(data: Uint8Array): Unit {
    const r = new BinReader(data);
    const deps: string[] = new Array(r.u32());
    for (let i = 0; i < deps.length; i++) {
        deps[i] = r.str();
    }
    const flags: number[] = new Array(r.u32());
    for (let i = 0; i < flags.length; i++) {
        flags[i] = r.u32();
    }
    return { deps, flags, body: r.bytes()! };
}

export class UnitContext {
    deps = new Set<string>();
    flags = new Map<number, number>();

    dep(key: string): void {
        this.deps.add(key);
    }

    flag(model: number, bits: number): void {
        if (model < 0) {
            return;
        }

        this.flags.set(model, (this.flags.get(model) ?? 0) | bits);
    }

    unit(body: Uint8Array): Unit {
        const flags: number[] = [];
        for (const [model, bits] of this.flags) {
            flags.push(model, bits);
        }
        return { deps: Array.from(this.deps), flags, body };
    }
}
