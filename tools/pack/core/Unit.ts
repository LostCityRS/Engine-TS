import { BinReader, BinWriter } from '#tools/pack/core/Bin.js';

export type Unit = {
    deps: string[];
    body: Uint8Array;
};

export function encodeUnit(unit: Unit): Uint8Array {
    const out = new BinWriter(unit.body.length + 64);
    out.u32(unit.deps.length);
    for (const dep of unit.deps) {
        out.str(dep);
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
    return { deps, body: r.bytes()! };
}

export class UnitContext {
    deps = new Set<string>();

    dep(key: string): void {
        this.deps.add(key);
    }

    unit(body: Uint8Array): Unit {
        return { deps: Array.from(this.deps), body };
    }
}
