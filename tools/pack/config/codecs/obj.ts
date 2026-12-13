import ObjType from '#/cache/config/ObjType.js';
import ScriptVarType from '#/cache/config/ScriptVarType.js';
import ColorConversion from '#/util/ColorConversion.js';
import { ConfigCodec, ConfigLine, packStepError, ParamValue, parseBoolean, parseNumber, parseString } from '#tools/pack/config/Codec.js';
import { parseParamLine } from '#tools/pack/config/Lookup.js';

const STRING_KEYS = ['name', 'desc', 'op1', 'op2', 'op3', 'op4', 'op5', 'iop1', 'iop2', 'iop3', 'iop4', 'iop5'];
const NUMBER_KEYS = ['2dzoom', '2dxan', '2dyan', '2dxof', '2dyof', '2dzan', 'cost', 'respawnrate', 'resizex', 'resizey', 'resizez', 'ambient', 'contrast'];
const BOOLEAN_KEYS = ['code9', 'stackable', 'members', 'tradeable'];
const MODEL_KEYS = ['model', 'manwear2', 'womanwear2', 'manwear3', 'womanwear3', 'manhead', 'womanhead', 'manhead2', 'womanhead2'];

const codec: ConfigCodec = {
    type: 'obj',
    client: true,
    crc: 1589810970,

    parse(key, value, ctx) {
        if (STRING_KEYS.includes(key)) {
            return parseString(value);
        } else if (NUMBER_KEYS.includes(key)) {
            return parseNumber(value);
        } else if (BOOLEAN_KEYS.includes(key)) {
            return parseBoolean(value);
        } else if (MODEL_KEYS.includes(key)) {
            const index = ctx.id('model', value);
            return index === -1 ? null : index;
        } else if (key.startsWith('recol')) {
            const index = parseInt(key[5]);
            if (index > 9) {
                return null;
            }
            return parseInt(value);
        } else if (key === 'code10') {
            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        } else if (key === 'wearpos' || key === 'wearpos2' || key === 'wearpos3') {
            const wearPos = ObjType.getWearPosId(value);
            return wearPos === -1 ? null : wearPos;
        } else if (key === 'manwear' || key === 'womanwear') {
            const parts = value.split(',');
            if (parts.length < 2) {
                return null;
            }

            const model = ctx.id('model', parts[0]);
            if (model === -1) {
                return null;
            }

            const offset = parseInt(parts[1]);
            if (isNaN(offset)) {
                return null;
            }

            return [model, offset];
        } else if (key === 'weight') {
            let grams = 0;
            if (value.indexOf('kg') !== -1) {
                grams = Number(value.substring(0, value.indexOf('kg'))) * 1000;
            } else if (value.indexOf('oz') !== -1) {
                grams = Number(value.substring(0, value.indexOf('oz'))) * 28.3495;
            } else if (value.indexOf('lb') !== -1) {
                grams = Number(value.substring(0, value.indexOf('lb'))) * 453.592;
            } else if (value.indexOf('g') !== -1) {
                grams = Number(value.substring(0, value.indexOf('g')));
            } else {
                return null;
            }

            if (grams < -32768 || grams > 32767) {
                return null;
            }

            return grams;
        } else if (key === 'dummyitem') {
            if (value === 'graphic_only') {
                return 1;
            } else if (value === 'inv_only') {
                return 2;
            }
            return null;
        } else if (key.startsWith('count')) {
            const parts = value.split(',');
            if (parts.length < 2) {
                return null;
            }

            const obj = ctx.id('obj', parts[0]);
            if (obj === -1) {
                return null;
            }

            const count = parseInt(parts[1]);
            if (isNaN(count) || count < 1 || count > 65535) {
                return null;
            }

            return [obj, count];
        } else if (key === 'category') {
            const index = ctx.id('category', value);
            return index === -1 ? null : index;
        } else if (key === 'param') {
            return parseParamLine(ctx, value);
        } else if (key === 'certlink' || key === 'certtemplate') {
            const index = ctx.id('obj', value);
            return index === -1 ? null : index;
        }

        return undefined;
    },

    synth(name, ctx) {
        if (!name.startsWith('cert_')) {
            return null;
        }

        const template = ctx.id('obj', 'template_for_cert');
        if (template === -1) {
            ctx.warn('necessary template_for_cert does not exist');
        }

        const uncert = ctx.id('obj', name.substring('cert_'.length));
        if (uncert === -1) {
            throw packStepError(name, 'Cert does not link to anything based on its name.');
        }

        return [
            { key: 'certlink', value: uncert },
            { key: 'certtemplate', value: template }
        ];
    },

    encode(debugname, source, ctx, client, server) {
        const config: ConfigLine[] = source.slice();

        if (!debugname.startsWith('cert_')) {
            let hasName = false;
            let hasModel = false;
            for (const { key } of config) {
                if (key === 'name') {
                    hasName = true;
                } else if (key === 'model') {
                    hasModel = true;
                }
            }

            if (!hasName && hasModel) {
                config.push({ key: 'name', value: debugname.charAt(0).toUpperCase() + debugname.slice(1).replace(/_/g, ' ') });
            }
        }

        const recol_s: number[] = [];
        const recol_d: number[] = [];
        let name: string | null = null;
        const params: ParamValue[] = [];
        let model = -1;
        const worn: number[] = [];
        let members = false;
        let tradeable = true;

        for (const { key, value } of config) {
            if (key === 'name') {
                name = value as string;
            } else if (key.startsWith('recol')) {
                const index = parseInt(key.substring('recol'.length, key.length - 1)) - 1;
                if (key.endsWith('s')) {
                    recol_s[index] = value as number;
                } else {
                    recol_d[index] = value as number;
                }
            } else if (key === 'param') {
                params.push(value as ParamValue);
            } else if (key === 'model') {
                client.p1(1);
                client.p2(value as number);
                model = value as number;
            } else if (key === 'desc') {
                client.p1(3);
                client.pjstr(value as string);
            } else if (key === '2dzoom') {
                client.p1(4);
                client.p2(value as number);
            } else if (key === '2dxan') {
                client.p1(5);
                client.p2(value as number);
            } else if (key === '2dyan') {
                client.p1(6);
                client.p2(value as number);
            } else if (key === '2dxof') {
                client.p1(7);
                client.p2(value as number);
            } else if (key === '2dyof') {
                client.p1(8);
                client.p2(value as number);
            } else if (key === 'code9') {
                if (value === true) {
                    client.p1(9);
                }
            } else if (key === 'code10') {
                client.p1(10);
                client.p2(value as number);
            } else if (key === 'stackable') {
                if (value === true) {
                    client.p1(11);
                }
            } else if (key === 'cost') {
                client.p1(12);
                client.p4(value as number);
            } else if (key === 'wearpos') {
                server.p1(13);
                server.p1(value as number);
            } else if (key === 'wearpos2') {
                server.p1(14);
                server.p1(value as number);
            } else if (key === 'tradeable') {
                if (value === false) {
                    server.p1(15);
                    tradeable = false;
                }
            } else if (key === 'members') {
                if (value === true) {
                    client.p1(16);
                    members = true;
                }
            } else if (key === 'manwear') {
                const values = value as number[];
                client.p1(23);
                client.p2(values[0]);
                client.p1(values[1]);
                worn.push(values[0]);
            } else if (key === 'manwear2') {
                client.p1(24);
                client.p2(value as number);
                worn.push(value as number);
            } else if (key === 'womanwear') {
                const values = value as number[];
                client.p1(25);
                client.p2(values[0]);
                client.p1(values[1]);
                worn.push(values[0]);
            } else if (key === 'womanwear2') {
                client.p1(26);
                client.p2(value as number);
                worn.push(value as number);
            } else if (key === 'wearpos3') {
                server.p1(27);
                server.p1(value as number);
            } else if (key.startsWith('op')) {
                const index = parseInt(key.substring('op'.length)) - 1;
                client.p1(30 + index);
                client.pjstr(value as string);
            } else if (key.startsWith('iop')) {
                const index = parseInt(key.substring('iop'.length)) - 1;
                client.p1(35 + index);
                client.pjstr(value as string);
            } else if (key === 'weight') {
                server.p1(75);
                server.p2(value as number);
            } else if (key === 'manwear3') {
                client.p1(78);
                client.p2(value as number);
                worn.push(value as number);
            } else if (key === 'womanwear3') {
                client.p1(79);
                client.p2(value as number);
                worn.push(value as number);
            } else if (key === 'manhead') {
                client.p1(90);
                client.p2(value as number);
                ctx.flag(value as number, 0x80);
            } else if (key === 'womanhead') {
                client.p1(91);
                client.p2(value as number);
                ctx.flag(value as number, 0x80);
            } else if (key === 'manhead2') {
                client.p1(92);
                client.p2(value as number);
                ctx.flag(value as number, 0x80);
            } else if (key === 'womanhead2') {
                client.p1(93);
                client.p2(value as number);
                ctx.flag(value as number, 0x80);
            } else if (key === 'category') {
                server.p1(94);
                server.p2(value as number);
            } else if (key === '2dzan') {
                client.p1(95);
                client.p2(value as number);
            } else if (key === 'dummyitem') {
                server.p1(96);
                server.p1(value as number);
            } else if (key === 'certlink') {
                client.p1(97);
                client.p2(value as number);
            } else if (key === 'certtemplate') {
                client.p1(98);
                client.p2(value as number);
            } else if (key.startsWith('count')) {
                const index = parseInt(key.substring('count'.length)) - 1;
                const values = value as number[];
                client.p1(100 + index);
                client.p2(values[0]);
                client.p2(values[1]);
            } else if (key === 'resizex') {
                client.p1(110);
                client.p2(value as number);
            } else if (key === 'resizey') {
                client.p1(111);
                client.p2(value as number);
            } else if (key === 'resizez') {
                client.p1(112);
                client.p2(value as number);
            } else if (key === 'ambient') {
                client.p1(113);
                client.p1(value as number);
            } else if (key === 'contrast') {
                client.p1(114);
                client.p1(value as number);
            } else if (key === 'respawnrate') {
                server.p1(201);
                server.p2(value as number);
            }
        }

        ctx.flag(model, members || !tradeable ? 0x40 : 0x20);
        for (const m of worn) {
            ctx.flag(m, members ? 0x10 : 0x08);
        }

        const cert = ctx.id('obj', 'cert_' + debugname);
        if (cert !== -1) {
            server.p1(97);
            server.p2(cert);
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

        if (name !== null) {
            client.p1(2);
            client.pjstr(name);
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
