import { HuntCheckNotTooStrong } from '#/engine/entity/hunt/HuntCheckNotTooStrong.js';
import { HuntModeType } from '#/engine/entity/hunt/HuntModeType.js';
import { HuntNobodyNear } from '#/engine/entity/hunt/HuntNobodyNear.js';
import { HuntVis } from '#/engine/entity/hunt/HuntVis.js';
import { NpcMode, NpcModeMap } from '#/engine/entity/NpcMode.js';
import { ConfigCodec, packStepError, parseNumber } from '#tools/pack/config/Codec.js';

type CheckInv = { inv: number; ref: number; condition: string; val: number };
type CheckVar = { varp: number; condition: string; val: number };

const CHECK_KEYS = ['check_category', 'check_npc', 'check_obj', 'check_loc', 'check_inv', 'check_invparam', 'check_invcat'];

const CHECK_OPCODES: Record<string, number> = {
    check_category: 12,
    check_npc: 13,
    check_obj: 14,
    check_loc: 15,
    check_inv: 16,
    check_invparam: 17,
    check_invcat: 18
};

const CHECK_TYPES: Record<string, number[]> = {
    check_category: [HuntModeType.NPC, HuntModeType.OBJ, HuntModeType.SCENERY],
    check_npc: [HuntModeType.NPC],
    check_obj: [HuntModeType.OBJ],
    check_loc: [HuntModeType.SCENERY],
    check_inv: [HuntModeType.PLAYER],
    check_invparam: [HuntModeType.PLAYER],
    check_invcat: [HuntModeType.PLAYER]
};

const CHECK_LOOKUPS: Record<string, string> = {
    check_category: 'category',
    check_npc: 'npc',
    check_obj: 'obj',
    check_loc: 'loc',
    check_inv: 'obj',
    check_invparam: 'param',
    check_invcat: 'category'
};

function parseCondition(value: string, conditions: string[]): { condition: string; val: number } | null {
    const condition = value.charAt(0);
    if (!conditions.includes(condition)) {
        return null;
    }

    const val = parseInt(value.slice(1));
    if (isNaN(val)) {
        return null;
    }

    return { condition, val };
}

const codec: ConfigCodec = {
    type: 'hunt',
    client: false,

    parse(key, value, ctx) {
        if (key === 'rate') {
            const number = parseNumber(value);
            if (number === null || number < 1 || number > 255) {
                return null;
            }
            return number;
        } else if (key === 'type') {
            switch (value) {
                case 'off':
                    return HuntModeType.OFF;
                case 'player':
                    return HuntModeType.PLAYER;
                case 'npc':
                    return HuntModeType.NPC;
                case 'obj':
                    return HuntModeType.OBJ;
                case 'scenery':
                    return HuntModeType.SCENERY;
                default:
                    return null;
            }
        } else if (key === 'check_vis') {
            switch (value) {
                case 'off':
                    return HuntVis.OFF;
                case 'lineofsight':
                    return HuntVis.LINEOFSIGHT;
                case 'lineofwalk':
                    return HuntVis.LINEOFWALK;
                default:
                    return null;
            }
        } else if (key === 'check_nottoostrong') {
            switch (value) {
                case 'off':
                    return HuntCheckNotTooStrong.OFF;
                case 'outside_wilderness':
                    return HuntCheckNotTooStrong.OUTSIDE_WILDERNESS;
                default:
                    return null;
            }
        } else if (key === 'check_notcombat' || key === 'check_notcombat_self') {
            if (!value.startsWith('%')) {
                return null;
            }

            const index = ctx.id(key === 'check_notcombat' ? 'varp' : 'varn', value.slice(1));
            return index === -1 ? null : index;
        } else if (key === 'check_notbusy' || key === 'find_keephunting' || key === 'check_afk') {
            return value === 'on' ? true : value === 'off' ? false : null;
        } else if (key === 'find_newmode') {
            if (value === 'opobj2') {
                return NpcMode.OPOBJ1;
            } else if (/^queue([1-9]|1[0-9]|20)$/.test(value)) {
                return NpcMode.QUEUE1 + parseInt(value.slice(5)) - 1;
            } else if (!/^(op|ap)(player|obj|npc|loc)[1-5]$/.test(value)) {
                return null;
            }
            return NpcModeMap.get(value.toUpperCase()) ?? null;
        } else if (key === 'nobodynear') {
            switch (value) {
                case 'keephunting':
                    return HuntNobodyNear.KEEPHUNTING;
                case 'pausehunt':
                    return HuntNobodyNear.PAUSEHUNT;
                default:
                    return null;
            }
        } else if (key === 'check_category' || key === 'check_npc' || key === 'check_obj' || key === 'check_loc') {
            const index = ctx.id(CHECK_LOOKUPS[key], value);
            return index === -1 ? null : index;
        } else if (key === 'check_inv' || key === 'check_invparam' || key === 'check_invcat') {
            const parts = value.split(',');
            if (parts.length !== 3) {
                return null;
            }

            const inv = ctx.id('inv', parts[0]);
            if (inv === -1) {
                return null;
            }

            const ref = ctx.id(CHECK_LOOKUPS[key], parts[1]);
            if (ref === -1) {
                return null;
            }

            const cond = parseCondition(parts[2], ['=', '>', '<', '!']);
            return cond ? { inv, ref, ...cond } : null;
        } else if (key === 'extracheck_var') {
            const parts = value.split(',');
            if (parts.length !== 2 || !parts[0].startsWith('%')) {
                return null;
            }

            const cond = parseCondition(parts[1], ['=', '>', '<', '!', '&']);
            if (!cond) {
                return null;
            }

            const varp = ctx.id('varp', parts[0].slice(1));
            return varp === -1 ? null : { varp, ...cond };
        }

        return undefined;
    },

    encode(name, config, _ctx, _client, server) {
        const types = config.filter(({ key }) => key === 'type').map(({ value }) => value as number);
        let extracheckVarsCount = 0;

        for (const { key, value } of config) {
            if (key === 'type') {
                if (value !== HuntModeType.OFF) {
                    server.p1(1);
                    server.p1(value as number);
                }
            } else if (key === 'check_vis') {
                if (value !== HuntVis.OFF) {
                    server.p1(2);
                    server.p1(value as number);
                }
            } else if (key === 'check_nottoostrong') {
                if (value !== HuntCheckNotTooStrong.OFF) {
                    server.p1(3);
                    server.p1(value as number);
                }
            } else if (key === 'check_notbusy') {
                if (value !== false) {
                    server.p1(4);
                }
            } else if (key === 'find_keephunting') {
                if (value !== false) {
                    server.p1(5);
                }
            } else if (key === 'find_newmode') {
                if (value !== NpcMode.NONE) {
                    server.p1(6);
                    server.p1(value as number);
                }
            } else if (key === 'nobodynear') {
                if (value !== HuntNobodyNear.PAUSEHUNT) {
                    server.p1(7);
                    server.p1(value as number);
                }
            } else if (key === 'check_notcombat') {
                server.p1(8);
                server.p2(value as number);
            } else if (key === 'check_notcombat_self') {
                server.p1(9);
                server.p2(value as number);
            } else if (key === 'check_afk') {
                if (value !== true) {
                    server.p1(10);
                }
            } else if (key === 'rate') {
                if (value !== 1) {
                    server.p1(11);
                    server.p2(value as number);
                }
            } else if (CHECK_KEYS.includes(key)) {
                if (config.some(x => x.key !== key && CHECK_KEYS.includes(x.key)) || !types.some(t => CHECK_TYPES[key].includes(t))) {
                    throw packStepError(name, `Invalid property value: ${key}=${value}`);
                }

                server.p1(CHECK_OPCODES[key]);
                if (typeof value === 'number') {
                    server.p2(value);
                } else {
                    const check = value as CheckInv;
                    server.p2(check.inv);
                    server.p2(check.ref);
                    server.pjstr(check.condition);
                    server.p4(check.val);
                }
            } else if (key === 'extracheck_var') {
                if (extracheckVarsCount > 2) {
                    throw packStepError(name, 'Limit of 3 extracheck_var properties exceeded.');
                } else if (!types.includes(HuntModeType.PLAYER)) {
                    throw packStepError(name, `Invalid property value: ${key}=${value}`);
                }

                const check = value as CheckVar;
                server.p1(19 + extracheckVarsCount);
                server.p2(check.varp);
                server.pjstr(check.condition);
                server.p4(check.val);
                extracheckVarsCount += 1;
            }
        }
    }
};

export default codec;
