import { ConfigCodec, parseNumber } from '#tools/pack/config/Codec.js';

const codec: ConfigCodec = {
    type: 'varbit',
    client: true,
    crc: -1387031023,
    required: ['basevar', 'startbit', 'endbit'],

    parse(key, value, ctx) {
        if (key === 'startbit' || key === 'endbit') {
            return parseNumber(value);
        } else if (key === 'basevar') {
            const index = ctx.id('varp', value);
            return index === -1 ? null : index;
        }

        return undefined;
    },

    encode(_name, config, _ctx, client) {
        let basevar: number | null = null;
        let startbit: number | null = null;
        let endbit: number | null = null;

        for (const { key, value } of config) {
            if (key === 'basevar') {
                basevar = value as number;
            } else if (key === 'startbit') {
                startbit = value as number;
            } else if (key === 'endbit') {
                endbit = value as number;
            }
        }

        if (basevar !== null && startbit !== null && endbit !== null) {
            client.p1(1);
            client.p2(basevar);
            client.p1(startbit);
            client.p1(endbit);
        }
    }
};

export default codec;
