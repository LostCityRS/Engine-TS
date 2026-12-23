import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { BlockWalk } from '#/engine/entity/BlockWalk.js';
import { MoveRestrict } from '#/engine/entity/MoveRestrict.js';
import { NpcMode } from '#/engine/entity/NpcMode.js';
import ColorConversion from '#/util/ColorConversion.js';
import { ConfigCodec, packStepError, ParamValue, parseBoolean, parseNumber, parseString } from '#tools/pack/config/Codec.js';
import { parseParamLine } from '#tools/pack/config/Lookup.js';

const STRING_KEYS = ['name', 'desc', 'op1', 'op2', 'op3', 'op4', 'op5', 'multivar', 'multinpc'];
const NUMBER_KEYS = [
    'size',
    'resizex',
    'resizey',
    'resizez',
    'resizeh',
    'resizev',
    'wanderrange',
    'maxrange',
    'huntrange',
    'attackrange',
    'hitpoints',
    'attack',
    'strength',
    'defence',
    'magic',
    'ranged',
    'timer',
    'respawnrate',
    'ambient',
    'contrast',
    'headicon',
    'turnspeed',
    'regenrate'
];
const BOOLEAN_KEYS = ['minimap', 'members', 'givechase', 'alwaysontop'];
const STAT_KEYS = ['hitpoints', 'attack', 'strength', 'defence', 'magic', 'ranged'];

const codec: ConfigCodec = {
    type: 'npc',
    client: true,
    crc: 840076973,

    parse(key, value, ctx) {
        if (STRING_KEYS.includes(key)) {
            return parseString(value);
        } else if (NUMBER_KEYS.includes(key)) {
            const number = parseNumber(value);
            if (number === null) {
                return null;
            }

            if (key === 'size' && (number < 0 || number > 5)) {
                return null;
            }

            if ((key === 'resizex' || key === 'resizey' || key === 'resizez' || key === 'resizeh' || key === 'resizev') && (number < 0 || number > 512)) {
                return null;
            }

            if ((key === 'wanderrange' || key === 'maxrange' || key === 'huntrange' || key === 'attackrange') && (number < 0 || number > 32767)) {
                return null;
            }

            if (STAT_KEYS.includes(key) && (number < 0 || number > 5000)) {
                return null;
            }

            if ((key === 'timer' || key === 'respawnrate' || key === 'regenrate') && (number < 0 || number > 12000)) {
                return null;
            }

            return number;
        } else if (BOOLEAN_KEYS.includes(key)) {
            return parseBoolean(value);
        } else if (key.startsWith('model') || key.startsWith('head')) {
            const index = ctx.id('model', value);
            return index === -1 ? null : index;
        } else if (key.startsWith('recol')) {
            const index = parseInt(key[5]);
            if (index > 9) {
                return null;
            }
            return parseInt(value);
        } else if (key === 'readyanim') {
            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        } else if (key === 'walkanim') {
            if (value.includes(',')) {
                const indices: number[] = [];
                for (const anim of value.split(',')) {
                    const index = ctx.id('seq', anim);
                    if (index === -1) {
                        return null;
                    }
                    indices.push(index);
                }
                return indices.length === 4 ? indices : null;
            }

            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        } else if (key === 'vislevel') {
            if (value === 'hide') {
                return 0;
            }
            const number = parseInt(value);
            return isNaN(number) ? null : number;
        } else if (key === 'category') {
            const index = ctx.id('category', value);
            return index === -1 ? null : index;
        } else if (key === 'param') {
            return parseParamLine(ctx, value);
        } else if (key === 'moverestrict') {
            switch (value) {
                case 'normal':
                    return MoveRestrict.NORMAL;
                case 'blocked':
                    return MoveRestrict.BLOCKED;
                case 'blocked+normal':
                    return MoveRestrict.BLOCKED_NORMAL;
                case 'indoors':
                    return MoveRestrict.INDOORS;
                case 'outdoors':
                    return MoveRestrict.OUTDOORS;
                case 'nomove':
                    return MoveRestrict.NOMOVE;
                case 'passthru':
                    return MoveRestrict.PASSTHRU;
                default:
                    return null;
            }
        } else if (key === 'blockwalk') {
            switch (value) {
                case 'none':
                    return BlockWalk.NONE;
                case 'all':
                    return BlockWalk.ALL;
                case 'NPC':
                    return BlockWalk.NPC;
                default:
                    return null;
            }
        } else if (key === 'huntmode') {
            const index = ctx.id('hunt', value);
            return index === -1 ? null : index;
        } else if (key === 'defaultmode') {
            switch (value) {
                case 'none':
                    return NpcMode.NONE;
                case 'wander':
                    return NpcMode.WANDER;
                case 'patrol':
                    return NpcMode.PATROL;
                default:
                    return null;
            }
        } else if (key.startsWith('patrol')) {
            const parts = value.split(',');
            const coordParts = parts[0].split('_');
            const delay = parseInt(parts[1]);

            const level = parseInt(coordParts[0]);
            const mX = parseInt(coordParts[1]);
            const mZ = parseInt(coordParts[2]);
            const lX = parseInt(coordParts[3]);
            const lZ = parseInt(coordParts[4]);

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
            const coord = (z & 0x3fff) | ((x & 0x3fff) << 14) | ((level & 0x3) << 28);
            return [coord, isNaN(delay) ? 0 : delay];
        }

        return undefined;
    },

    encode(debugname, config, ctx, client, server) {
        const recol_s: number[] = [];
        const recol_d: number[] = [];
        let name: string | null = null;
        const models: number[] = [];
        const heads: number[] = [];
        const params: ParamValue[] = [];
        const patrol: number[][] = [];
        let vislevel = false;
        let multivarbit = -1;
        let multivarp = -1;
        const multinpc: number[] = [];

        for (const { key, value } of config) {
            if (key === 'name') {
                name = value as string;
            } else if (key.startsWith('model')) {
                const index = parseInt(key.substring('model'.length)) - 1;
                models[index] = value as number;
            } else if (key.match(/head\d+/)) {
                const index = parseInt(key.substring('head'.length)) - 1;
                heads[index] = value as number;
            } else if (key.startsWith('recol')) {
                const index = parseInt(key.substring('recol'.length, key.length - 1)) - 1;
                if (key.endsWith('s')) {
                    recol_s[index] = value as number;
                } else {
                    recol_d[index] = value as number;
                }
            } else if (key === 'param') {
                params.push(value as ParamValue);
            } else if (key === 'desc') {
                client.p1(3);
                client.pjstr(value as string);
            } else if (key === 'size') {
                client.p1(12);
                client.p1(value as number);
            } else if (key === 'readyanim') {
                client.p1(13);
                client.p2(value as number);
            } else if (key === 'walkanim') {
                if (Array.isArray(value)) {
                    client.p1(17);
                    client.p2(value[0] as number);
                    client.p2(value[1] as number);
                    client.p2(value[2] as number);
                    client.p2(value[3] as number);
                } else {
                    client.p1(14);
                    client.p2(value as number);
                }
            } else if (key === 'category') {
                server.p1(18);
                server.p2(value as number);
            } else if (key === 'wanderrange') {
                server.p1(26);
                server.p2(value as number);
            } else if (key === 'maxrange') {
                server.p1(27);
                server.p2(value as number);
            } else if (key.startsWith('op')) {
                const index = parseInt(key.substring('op'.length)) - 1;
                client.p1(30 + index);
                client.pjstr(value as string);
            } else if (key === 'attack') {
                server.p1(74);
                server.p2(value as number);
            } else if (key === 'defence') {
                server.p1(75);
                server.p2(value as number);
            } else if (key === 'strength') {
                server.p1(76);
                server.p2(value as number);
            } else if (key === 'hitpoints') {
                server.p1(77);
                server.p2(value as number);
            } else if (key === 'ranged') {
                server.p1(78);
                server.p2(value as number);
            } else if (key === 'magic') {
                server.p1(79);
                server.p2(value as number);
            } else if (key === 'resizex') {
                client.p1(90);
                client.p2(value as number);
            } else if (key === 'resizey') {
                client.p1(91);
                client.p2(value as number);
            } else if (key === 'resizez') {
                client.p1(92);
                client.p2(value as number);
            } else if (key === 'minimap') {
                if (value === false) {
                    client.p1(93);
                }
            } else if (key === 'vislevel') {
                client.p1(95);
                client.p2(value as number);
                vislevel = true;
            } else if (key === 'resizeh') {
                client.p1(97);
                client.p2(value as number);
            } else if (key === 'resizev') {
                client.p1(98);
                client.p2(value as number);
            } else if (key === 'alwaysontop') {
                client.p1(99);
            } else if (key === 'ambient') {
                client.p1(100);
                client.p1(value as number);
            } else if (key === 'contrast') {
                client.p1(101);
                client.p1(value as number);
            } else if (key === 'headicon') {
                client.p1(102);
                client.p2(value as number);
            } else if (key === 'turnspeed') {
                client.p1(103);
                client.p2(value as number);
            } else if (key === 'huntrange') {
                server.p1(202);
                server.p1(value as number);
            } else if (key === 'timer') {
                server.p1(203);
                server.p2(value as number);
            } else if (key === 'respawnrate') {
                server.p1(204);
                server.p2(value as number);
            } else if (key === 'moverestrict') {
                server.p1(206);
                server.p1(value as number);
            } else if (key === 'attackrange') {
                server.p1(207);
                server.p2(value as number);
            } else if (key === 'blockwalk') {
                server.p1(208);
                server.p1(value as number);
            } else if (key === 'huntmode') {
                server.p1(209);
                server.p1(value as number);
            } else if (key === 'defaultmode') {
                server.p1(210);
                server.p1(value as number);
            } else if (key === 'members') {
                if (value === true) {
                    server.p1(211);
                }
            } else if (key.startsWith('patrol')) {
                patrol.push(value as number[]);
            } else if (key === 'givechase') {
                if (value === false) {
                    server.p1(213);
                }
            } else if (key === 'regenrate') {
                server.p1(214);
                server.p2(value as number);
            } else if (key === 'multivar') {
                multivarbit = ctx.id('varbit', value as string);
                multivarp = ctx.id('varp', value as string);
                if (multivarbit === -1 && multivarp === -1) {
                    throw packStepError(debugname, `Unknown multivar: ${value}`);
                }
            } else if (key === 'multinpc') {
                const [index, npc] = (value as string).split(',');
                const npcId = ctx.id('npc', npc);
                if (npcId === -1) {
                    throw packStepError(debugname, `Unknown multinpc: ${npc}`);
                }
                multinpc[parseInt(index)] = npcId;
            }
        }

        if (recol_s.length > 0) {
            client.p1(40);
            client.p1(recol_s.length);
            for (let k = 0; k < recol_s.length; k++) {
                if (recol_s[k] >= 100 || recol_d[k] >= 100) {
                    client.p2(ColorConversion.rgb15toHsl16(recol_s[k]));
                    client.p2(ColorConversion.rgb15toHsl16(recol_d[k]));
                } else {
                    client.p2(recol_s[k]);
                    client.p2(recol_d[k]);
                }
            }
        }

        client.p1(2);
        client.pjstr(name ?? debugname);

        if (models.length > 0) {
            client.p1(1);
            client.p1(models.length);
            for (let k = 0; k < models.length; k++) {
                client.p2(models[k]);
            }
        }

        if (heads.length > 0) {
            client.p1(60);
            client.p1(heads.length);
            for (let k = 0; k < heads.length; k++) {
                client.p2(heads[k]);
            }
        }

        if (!vislevel) {
            client.p1(95);
            client.p2(1);
        }

        if (multinpc.length > 0) {
            client.p1(106);
            client.p2(multivarbit);
            client.p2(multivarp);
            client.p1(multinpc.length - 1);
            for (let k = 0; k < multinpc.length; k++) {
                if (typeof multinpc[k] !== 'undefined') {
                    client.p2(multinpc[k]);
                } else {
                    client.p2(65535);
                }
            }
        }

        if (patrol.length > 0) {
            server.p1(212);
            server.p1(patrol.length);
            for (const [packedCoord, delay] of patrol) {
                server.p4(packedCoord);
                server.p1(delay);
            }
        }

        if (params.length > 0) {
            server.p1(249);
            server.p1(params.length);
            for (const param of params) {
                server.p3(param.id);
                server.pbool(param.type === ScriptVarType.STRING);
                if (param.type === ScriptVarType.STRING) {
                    server.pjstr(param.value as string);
                } else {
                    server.p4(param.value as number);
                }
            }
        }
    }
};

export default codec;
