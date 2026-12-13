import ColorConversion from '#/util/ColorConversion.js';
import { ConfigCodec, parseBoolean, parseNumber } from '#tools/pack/config/Codec.js';

const NUMBER_KEYS = ['resizeh', 'resizev', 'angle', 'ambient', 'contrast'];

const codec: ConfigCodec = {
    type: 'spotanim',
    client: true,
    crc: 117013845,

    parse(key, value, ctx) {
        if (NUMBER_KEYS.includes(key)) {
            const number = parseNumber(value);
            if (number === null) {
                return null;
            }

            if ((key === 'resizeh' || key === 'resizev') && (number < 0 || number > 512)) {
                return null;
            }

            if (key === 'angle' && (number < 0 || number > 360)) {
                return null;
            }

            if ((key === 'ambient' || key === 'contrast') && (number < -128 || number > 127)) {
                return null;
            }

            return number;
        } else if (key === 'hasalpha') {
            return parseBoolean(value);
        } else if (key === 'model') {
            const index = ctx.id('model', value);
            return index === -1 ? null : index;
        } else if (key === 'anim') {
            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        } else if (key.startsWith('recol')) {
            const index = parseInt(key[5]);
            if (index > 9) {
                return null;
            }
            return ColorConversion.rgb15toHsl16(parseInt(value));
        }

        return undefined;
    },

    encode(_debugname, config, ctx, client) {
        for (const { key, value } of config) {
            if (key === 'model') {
                client.p1(1);
                client.p2(value as number);
                ctx.flag(value as number, 0x2);
            } else if (key === 'anim') {
                client.p1(2);
                client.p2(value as number);
            } else if (key === 'hasalpha') {
                if (value === true) {
                    client.p1(3);
                }
            } else if (key === 'resizeh') {
                client.p1(4);
                client.p2(value as number);
            } else if (key === 'resizev') {
                client.p1(5);
                client.p2(value as number);
            } else if (key === 'angle') {
                client.p1(6);
                client.p2(value as number);
            } else if (key === 'ambient') {
                client.p1(7);
                client.p1(value as number);
            } else if (key === 'contrast') {
                client.p1(8);
                client.p1(value as number);
            } else if (key.startsWith('recol')) {
                const index = parseInt(key.substring('recol'.length, key.length - 1)) - 1;
                if (key.endsWith('s')) {
                    client.p1(40 + index);
                } else {
                    client.p1(50 + index);
                }
                client.p2(value as number);
            }
        }
    }
};

export default codec;
