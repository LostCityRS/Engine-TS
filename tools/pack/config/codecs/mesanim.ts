import { ConfigCodec } from '#tools/pack/config/Codec.js';

const codec: ConfigCodec = {
    type: 'mesanim',
    client: false,

    parse(key, value, ctx) {
        if (key.startsWith('len')) {
            const index = ctx.id('seq', value);
            return index === -1 ? null : index;
        }

        return undefined;
    },

    encode(_name, config, _ctx, _client, server) {
        for (const { key, value } of config) {
            if (key.startsWith('len')) {
                const len = Number(key.substring('len'.length));
                if (isNaN(len)) {
                    continue;
                }

                server.p1(Math.max(0, len - 1) + 1);
                server.p2(value as number);
            }
        }
    }
};

export default codec;
