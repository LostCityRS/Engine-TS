import ColorConversion from '#/util/ColorConversion.js';
import { ConfigCodec, parseBoolean } from '#tools/pack/config/Codec.js';

const BODYPARTS = ['man_hair', 'man_jaw', 'man_torso', 'man_arms', 'man_hands', 'man_legs', 'man_feet', 'woman_hair', 'woman_jaw', 'woman_torso', 'woman_arms', 'woman_hands', 'woman_legs', 'woman_feet'];

const codec: ConfigCodec = {
    type: 'idk',
    client: true,
    crc: -359342366,

    parse(key, value, ctx) {
        if (key === 'disable') {
            return parseBoolean(value);
        } else if (key === 'type') {
            const bodypart = BODYPARTS.indexOf(value);
            return bodypart === -1 ? null : bodypart;
        } else if (key.startsWith('model') || key.startsWith('head')) {
            const index = ctx.id('model', value);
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
        const recol_s: number[] = [];
        const recol_d: number[] = [];
        const models: number[] = [];
        const heads: number[] = [];

        for (const { key, value } of config) {
            if (key.startsWith('model')) {
                const index = parseInt(key.substring('model'.length)) - 1;
                models[index] = value as number;
                ctx.flag(value as number, 0x1);
            } else if (key.startsWith('head')) {
                const index = parseInt(key.substring('head'.length)) - 1;
                heads[index] = value as number;
                ctx.flag(value as number, 0x1);
            } else if (key.startsWith('recol') && key.endsWith('s')) {
                const index = parseInt(key.substring('recol'.length, key.length - 1)) - 1;
                recol_s[index] = value as number;
            } else if (key.startsWith('recol') && key.endsWith('d')) {
                const index = parseInt(key.substring('recol'.length, key.length - 1)) - 1;
                recol_d[index] = value as number;
            } else if (key === 'type') {
                client.p1(1);
                client.p1(value as number);
            } else if (key === 'disable') {
                if (value === true) {
                    client.p1(3);
                }
            }
        }

        for (let i = 0; i < recol_s.length; i++) {
            client.p1(40 + i);
            client.p2(recol_s[i]);
        }

        for (let i = 0; i < recol_d.length; i++) {
            client.p1(50 + i);
            client.p2(recol_d[i]);
        }

        for (let i = 0; i < heads.length; i++) {
            client.p1(60 + i);
            client.p2(heads[i]);
        }

        if (models.length) {
            client.p1(2);
            client.p1(models.length);
            for (let i = 0; i < models.length; i++) {
                client.p2(models[i]);
            }
        }
    }
};

export default codec;
