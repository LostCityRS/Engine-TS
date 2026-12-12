import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigContext, isConfigBoolean, getConfigBoolean, ParamValue } from '#tools/pack/config/Codec.js';

const STATS = [
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'ranged',
    'prayer',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecraft'
];

const NPC_STATS = ['hitpoints', 'attack', 'strength', 'defence', 'magic', 'ranged'];

export function lookupParamValue(ctx: ConfigContext, type: number, value: string): string | number | null {
    if (value === 'null' && type !== ScriptVarType.STRING) {
        return -1;
    } else if (value === 'null') {
        return '';
    }

    let index = -1;
    switch (type) {
        case ScriptVarType.INT: {
            let number;
            if (value.startsWith('0x')) {
                if (!/^-?[0-9a-fA-F]+$/.test(value.slice(2))) {
                    return null;
                }
                number = parseInt(value, 16);
            } else {
                if (!/^-?[0-9]+$/.test(value)) {
                    return null;
                }
                number = parseInt(value);
            }

            return Number.isNaN(number) ? null : number;
        }
        case ScriptVarType.STRING:
            return value.length > 1000 ? null : value;
        case ScriptVarType.BOOLEAN:
            if (!isConfigBoolean(value)) {
                return null;
            }
            return getConfigBoolean(value) ? 1 : 0;
        case ScriptVarType.COORD: {
            const parts = value.split('_');
            if (parts.length !== 5) {
                return null;
            }

            const level = parseInt(parts[0]);
            const mX = parseInt(parts[1]);
            const mZ = parseInt(parts[2]);
            const lX = parseInt(parts[3]);
            const lZ = parseInt(parts[4]);

            if (isNaN(level) || isNaN(mX) || isNaN(mZ) || isNaN(lX) || isNaN(lZ)) {
                return null;
            }

            if (lZ < 0 || lX < 0 || mZ < 0 || mX < 0 || level < 0) {
                return null;
            }

            if (lZ > 63 || lX > 63 || mZ > 255 || mX > 255 || level > 3) {
                return null;
            }

            const x = (mX << 6) + lX;
            const z = (mZ << 6) + lZ;
            return z | (x << 14) | (level << 28);
        }
        case ScriptVarType.ENUM:
            index = ctx.id('enum', value);
            break;
        case ScriptVarType.NAMEDOBJ:
        case ScriptVarType.OBJ:
            index = ctx.id('obj', value);
            break;
        case ScriptVarType.LOC:
            index = ctx.id('loc', value);
            break;
        case ScriptVarType.COMPONENT:
            index = ctx.id('interface', value);
            break;
        case ScriptVarType.STRUCT:
            index = ctx.id('struct', value);
            break;
        case ScriptVarType.CATEGORY:
            index = ctx.id('category', value);
            break;
        case ScriptVarType.SPOTANIM:
            index = ctx.id('spotanim', value);
            break;
        case ScriptVarType.NPC:
            index = ctx.id('npc', value);
            break;
        case ScriptVarType.INV:
            index = ctx.id('inv', value);
            break;
        case ScriptVarType.SYNTH:
            index = ctx.id('synth', value);
            break;
        case ScriptVarType.SEQ:
            index = ctx.id('seq', value);
            break;
        case ScriptVarType.STAT:
            index = STATS.indexOf(value);
            break;
        case ScriptVarType.NPC_STAT:
            index = NPC_STATS.indexOf(value);
            break;
        case ScriptVarType.VARP:
            index = ctx.id('varp', value);
            break;
        case ScriptVarType.INTERFACE:
            index = value.indexOf(':') !== -1 ? -1 : ctx.id('interface', value);
            break;
        case ScriptVarType.DBROW:
            index = ctx.id('dbrow', value);
            break;
        case ScriptVarType.MIDI:
            index = ctx.id('midi', value);
            break;
    }

    return index !== -1 ? index : null;
}

export function parseParamLine(ctx: ConfigContext, value: string): ParamValue | null {
    const paramKey = value.substring(0, value.indexOf(','));
    const param = ctx.param(paramKey);
    if (!param) {
        return null;
    }

    const paramValue = lookupParamValue(ctx, param.type, value.substring(value.indexOf(',') + 1));
    if (paramValue === null) {
        return null;
    }

    return { id: param.id, type: param.type, value: paramValue };
}
