import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec, ParamValue } from '#tools/pack/config/Codec.js';
import { parseParamLine } from '#tools/pack/config/Lookup.js';

const codec: ConfigCodec = {
    type: 'struct',
    client: false,

    parse(key, value, ctx) {
        if (key === 'param') {
            return parseParamLine(ctx, value);
        }

        return undefined;
    },

    encode(_name, config, _ctx, _client, server) {
        const params: ParamValue[] = [];
        for (const { key, value } of config) {
            if (key === 'param') {
                params.push(value as ParamValue);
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
