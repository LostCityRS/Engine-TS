import { ConfigCodec, parseBoolean, parseNumber } from '#tools/pack/config/Codec.js';

const codec: ConfigCodec = {
    type: 'flo',
    client: true,
    debugname: false,
    crc: -1566957964,

    parse(key, value, ctx) {
        if (key === 'colour') {
            return parseNumber(value);
        } else if (key === 'overlay' || key === 'occlude') {
            return parseBoolean(value);
        } else if (key === 'texture') {
            const index = ctx.id('texture', value);
            return index === -1 ? null : index;
        }

        return undefined;
    },

    encode(debugname, config, _ctx, client) {
        for (const { key, value } of config) {
            if (key === 'colour') {
                client.p1(1);
                client.p3(value as number);
            } else if (key === 'texture') {
                client.p1(2);
                client.p1(value as number);
            } else if (key === 'overlay') {
                if (value === true) {
                    client.p1(3);
                }
            } else if (key === 'occlude') {
                if (value === false) {
                    client.p1(5);
                }
            }
        }

        if (debugname.length && !debugname.startsWith('flo_')) {
            client.p1(6);
            client.pjstr(debugname);
        }
    }
};

export default codec;
