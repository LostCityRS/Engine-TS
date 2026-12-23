import ScriptVarType from '#/cache/config/ScriptVarType.js';
import ColorConversion from '#/util/ColorConversion.js';
import { ConfigCodec, packStepError, ParamValue, parseBoolean, parseNumber, parseString } from '#tools/pack/config/Codec.js';
import { parseParamLine } from '#tools/pack/config/Lookup.js';

const STRING_KEYS = ['name', 'desc', 'op1', 'op2', 'op3', 'op4', 'op5', 'model', 'model2', 'model3', 'model4', 'model5', 'multivar', 'multiloc'];
const NUMBER_KEYS = ['width', 'length', 'wallwidth', 'ambient', 'contrast', 'mapfunction', 'resizex', 'resizey', 'resizez', 'mapscene', 'offsetx', 'offsety', 'offsetz'];
const BOOLEAN_KEYS = ['blockwalk', 'blockrange', 'active', 'hillskew', 'sharelight', 'occlude', 'mirror', 'shadow', 'forcedecor', 'breakroutefinding', 'raiseobject'];
const SHAPE_SUFFIXES = ['_1', '_2', '_3', '_4', '_q', '_w', '_r', '_e', '_t', '_5', '_8', '_9', '_a', '_s', '_d', '_f', '_g', '_h', '_z', '_x', '_c', '_v', '_0'];
const CENTREPIECE_STRAIGHT = 10;

const codec: ConfigCodec = {
    type: 'loc',
    client: true,
    crc: -2138603040,

    parse(key, value, ctx) {
        if (STRING_KEYS.includes(key)) {
            return parseString(value);
        } else if (NUMBER_KEYS.includes(key)) {
            return parseNumber(value);
        } else if (BOOLEAN_KEYS.includes(key)) {
            return parseBoolean(value);
        } else if (key.startsWith('recol')) {
            const index = parseInt(key[5]);
            if (index > 9) {
                return null;
            }
            return ColorConversion.rgb15toHsl16(parseInt(value));
        } else if (key.startsWith('retex')) {
            const index = parseInt(key[5]);
            if (index > 9) {
                return null;
            }
            const texture = ctx.id('texture', value);
            return texture === -1 ? null : texture;
        } else if (key === 'category') {
            const index = ctx.id('category', value);
            return index === -1 ? null : index;
        } else if (key === 'anim') {
            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        } else if (key === 'param') {
            return parseParamLine(ctx, value);
        } else if (key === 'forceapproach') {
            let flags = 0b1111;
            switch (value) {
                case 'north':
                    flags &= ~0b0001;
                    break;
                case 'east':
                    flags &= ~0b0010;
                    break;
                case 'south':
                    flags &= ~0b0100;
                    break;
                case 'west':
                    flags &= ~0b1000;
                    break;
            }
            return flags;
        }

        return undefined;
    },

    encode(debugname, config, ctx, client, server) {
        const recol_s: number[] = [];
        const recol_d: number[] = [];
        const srcModels: string[] = [];
        let name: string | null = null;
        let active = -1;
        let desc: string | null = null;
        const params: ParamValue[] = [];
        let multivarbit = -1;
        let multivarp = -1;
        const multiloc: number[] = [];

        for (const { key, value } of config) {
            if (key === 'name') {
                name = value as string;
            } else if (key === 'desc') {
                desc = value as string;
            } else if (key.startsWith('model')) {
                srcModels.push(value as string);
            } else if (key.startsWith('recol') || key.startsWith('retex')) {
                const index = parseInt(key[5]) - 1;
                if (key.endsWith('s')) {
                    recol_s[index] = value as number;
                } else {
                    recol_d[index] = value as number;
                }
            } else if (key === 'param') {
                params.push(value as ParamValue);
            } else if (key === 'width') {
                client.p1(14);
                client.p1(value as number);
            } else if (key === 'length') {
                client.p1(15);
                client.p1(value as number);
            } else if (key === 'blockwalk') {
                if (value === false) {
                    client.p1(17);
                }
            } else if (key === 'blockrange') {
                if (value === false) {
                    client.p1(18);
                }
            } else if (key === 'active') {
                client.p1(19);
                client.pbool(value as boolean);
                active = value ? 1 : 0;
            } else if (key === 'hillskew') {
                if (value === true) {
                    client.p1(21);
                }
            } else if (key === 'sharelight') {
                if (value === true) {
                    client.p1(22);
                }
            } else if (key === 'occlude') {
                if (value === true) {
                    client.p1(23);
                }
            } else if (key === 'anim') {
                client.p1(24);
                client.p2(value as number);
            } else if (key === 'wallwidth') {
                client.p1(28);
                client.p1(value as number);
            } else if (key === 'ambient') {
                client.p1(29);
                client.p1(value as number);
            } else if (key === 'contrast') {
                client.p1(39);
                client.p1(value as number);
            } else if (key.startsWith('op')) {
                const index = parseInt(key.substring('op'.length)) - 1;
                client.p1(30 + index);
                client.pjstr(value as string);
            } else if (key === 'mapfunction') {
                client.p1(60);
                client.p2(value as number);
            } else if (key === 'category') {
                server.p1(61);
                server.p2(value as number);
            } else if (key === 'mirror') {
                if (value === true) {
                    client.p1(62);
                }
            } else if (key === 'shadow') {
                if (value === false) {
                    client.p1(64);
                }
            } else if (key === 'resizex') {
                client.p1(65);
                client.p2(value as number);
            } else if (key === 'resizey') {
                client.p1(66);
                client.p2(value as number);
            } else if (key === 'resizez') {
                client.p1(67);
                client.p2(value as number);
            } else if (key === 'mapscene') {
                client.p1(68);
                client.p2(value as number);
            } else if (key === 'forceapproach') {
                client.p1(69);
                client.p1(value as number);
            } else if (key === 'offsetx') {
                client.p1(70);
                client.p2(value as number);
            } else if (key === 'offsety') {
                client.p1(71);
                client.p2(value as number);
            } else if (key === 'offsetz') {
                client.p1(72);
                client.p2(value as number);
            } else if (key === 'forcedecor') {
                if (value === true) {
                    client.p1(73);
                }
            } else if (key === 'breakroutefinding') {
                if (value === true) {
                    client.p1(74);
                }
            } else if (key === 'raiseobject') {
                client.p1(75);
                client.pbool(value as boolean);
            } else if (key === 'multivar') {
                multivarbit = ctx.id('varbit', value as string);
                multivarp = ctx.id('varp', value as string);
                if (multivarbit === -1 && multivarp === -1) {
                    throw packStepError(debugname, `Unknown multivar: ${value}`);
                }
            } else if (key === 'multiloc') {
                const [index, loc] = (value as string).split(',');
                const locId = ctx.id('loc', loc);
                if (locId === -1) {
                    throw packStepError(debugname, `Unknown multiloc: ${loc}`);
                }
                multiloc[parseInt(index)] = locId;
            }
        }

        if (recol_s.length > 0) {
            client.p1(40);
            client.p1(recol_s.length);
            for (let k = 0; k < recol_s.length; k++) {
                client.p2(recol_s[k]);
                client.p2(recol_d[k]);
            }
        }

        const models: { model: number; shape: number }[] = [];
        for (const src of srcModels) {
            const modelId = ctx.id('model', src);
            if (modelId !== -1) {
                models.push({ model: modelId, shape: CENTREPIECE_STRAIGHT });
            }

            for (let shape = 0; shape <= 22; shape++) {
                if (shape === CENTREPIECE_STRAIGHT) {
                    continue;
                }

                const shapeModelId = ctx.id('model', `${src}${SHAPE_SUFFIXES[shape]}`);
                if (shapeModelId !== -1) {
                    models.push({ model: shapeModelId, shape });
                }
            }
        }

        if (srcModels.length > 0 && models.length === 0) {
            throw packStepError(debugname, 'Failed to find suitable loc models');
        }

        models.sort((a, b) => {
            if (a.shape === b.shape) {
                return 0;
            }
            return a.shape === CENTREPIECE_STRAIGHT ? -1 : b.shape === CENTREPIECE_STRAIGHT ? 1 : a.shape - b.shape;
        });

        if (models.length > 0) {
            if (models.every(m => m.shape === CENTREPIECE_STRAIGHT)) {
                client.p1(5);
                client.p1(models.length);
                for (const m of models) {
                    client.p2(m.model);
                }
            } else {
                client.p1(1);
                client.p1(models.length);
                for (const m of models) {
                    client.p2(m.model);
                    client.p1(m.shape);
                }
            }
        }

        if (name === null && active !== 0 && multiloc.length === 0) {
            const shouldTransmit = active === 1 || (active === -1 && models.some(m => m.shape === CENTREPIECE_STRAIGHT));
            if (shouldTransmit) {
                name = debugname;
            }
        }

        if (name !== null) {
            client.p1(2);
            client.pjstr(name);
        }

        if (desc !== null) {
            client.p1(3);
            client.pjstr(desc);
        }

        if (multiloc.length > 0) {
            client.p1(77);
            client.p2(multivarbit);
            client.p2(multivarp);
            client.p1(multiloc.length - 1);
            for (let k = 0; k < multiloc.length; k++) {
                client.p2(typeof multiloc[k] !== 'undefined' ? multiloc[k] : 65535);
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
