import EnumType from '#/cache/config/EnumType.js';
import LocType from '#/cache/config/LocType.js';
import NpcType from '#/cache/config/NpcType.js';
import ParamType from '#/cache/config/ParamType.js';
import ScriptVarType from '#/cache/config/ScriptVarType.js';
import StructType from '#/cache/config/StructType.js';
import { Build } from '#tools/pack/core/Packer.js';
import { mapEntities } from '#tools/pack/map/Maps.js';

const TUTORIAL_MAPS = ['47_48', '48_48', '49_48', '48_148'];

export function collectModelFlags(b: Build): Uint8Array {
    const flags = new Uint8Array(b.pack('model').max);
    for (let id = 0; id < flags.length; id++) {
        flags[id] = b.packer.modelFlags(id);
    }

    ParamType.load(b.out);
    NpcType.load(b.out);
    LocType.load(b.out);
    EnumType.load(b.out);
    StructType.load(b.out);

    const flagNpc = (id: number, bits: number) => {
        const type = NpcType.get(id);
        for (const model of [...(type?.models ?? []), ...(type?.heads ?? [])]) {
            flags[model] |= bits;
        }
    };

    const flagLoc = (id: number, bits: number) => {
        for (const model of LocType.get(id)?.models ?? []) {
            flags[model] |= bits;
        }
    };

    const flagReference = (type: number, value: number | string | null) => {
        if (type === ScriptVarType.NPC) {
            flagNpc(value as number, 0x2);
        } else if (type === ScriptVarType.LOC) {
            flagLoc(value as number, 0x2);
        }
    };

    for (const { xz, npcs, locs } of mapEntities(b)) {
        const bits = TUTORIAL_MAPS.includes(xz) ? 0x5 : 0x4;
        for (const npc of npcs) {
            flagNpc(npc, bits);
        }
        for (const loc of locs) {
            flagLoc(loc, bits);
        }
    }

    for (const { type, id } of JSON.parse(b.store.getText('references')!)) {
        flagReference(ScriptVarType.getTypeChar(type)!, id);
    }

    for (let id = 0; id < EnumType.count; id++) {
        const type = EnumType.get(id);
        for (const value of type.values.values()) {
            flagReference(type.outputtype, value);
        }
    }

    for (let id = 0; id < ParamType.count; id++) {
        const type = ParamType.get(id);
        flagReference(type.type, type.default);
    }

    for (const holder of [NpcType, LocType, StructType]) {
        for (let id = 0; id < holder.count; id++) {
            for (const [param, value] of holder.get(id).params ?? []) {
                flagReference(ParamType.get(param).type, value);
            }
        }
    }

    return flags;
}
