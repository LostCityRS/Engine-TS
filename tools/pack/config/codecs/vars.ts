import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec } from '#tools/pack/config/Codec.js';

const codec: ConfigCodec = {
    type: 'vars',
    client: false,

    parse(key, value) {
        if (key === 'type') {
            return ScriptVarType.getTypeChar(value);
        }

        return undefined;
    },

    encode(_name, config, _ctx, _client, server) {
        for (const { key, value } of config) {
            if (key === 'type') {
                server.p1(1);
                server.p1(value as number);
            }
        }
    }
};

export default codec;
