import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec, packStepError, parseBoolean } from '#tools/pack/config/Codec.js';
import { lookupParamValue } from '#tools/pack/config/Lookup.js';

const codec: ConfigCodec = {
    type: 'param',
    client: false,
    required: ['type'],

    parse(key, value) {
        if (key === 'autodisable') {
            return parseBoolean(value);
        } else if (key === 'type') {
            return ScriptVarType.getTypeChar(value);
        } else if (key === 'default') {
            return value;
        }

        return undefined;
    },

    encode(name, config, ctx, _client, server) {
        const type = config.find(({ key }) => key === 'type')!.value as number;

        for (const { key, value } of config) {
            if (key === 'type') {
                server.p1(1);
                server.p1(value as number);
            } else if (key === 'default') {
                const paramValue = lookupParamValue(ctx, type, value as string);
                if (paramValue === null) {
                    throw packStepError(name, `Invalid default value: ${value}`);
                }

                if (type === ScriptVarType.STRING) {
                    server.p1(5);
                    server.pjstr(paramValue as string);
                } else {
                    server.p1(2);
                    server.p4(paramValue as number);
                }
            } else if (key === 'autodisable') {
                if (value === false) {
                    server.p1(4);
                }
            }
        }
    },

    meta(_name, config) {
        const type = config.find(({ key }) => key === 'type');
        return type ? Uint8Array.of(type.value as number) : null;
    }
};

export default codec;
