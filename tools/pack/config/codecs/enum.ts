import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec, packStepError } from '#tools/pack/config/Codec.js';
import { lookupParamValue } from '#tools/pack/config/Lookup.js';

const codec: ConfigCodec = {
    type: 'enum',
    client: false,

    parse(key, value) {
        if (key === 'inputtype' || key === 'outputtype') {
            return ScriptVarType.getTypeChar(value);
        } else if (key === 'default' || key === 'val') {
            return value;
        }

        return undefined;
    },

    encode(name, config, ctx, _client, server) {
        const val: string[] = [];

        const inputtype = config.find(({ key }) => key === 'inputtype')!.value as number;
        const outputtype = config.find(({ key }) => key === 'outputtype')!.value as number;

        for (const { key, value } of config) {
            if (key === 'val') {
                val.push(value as string);
            } else if (key === 'inputtype') {
                server.p1(1);
                if ((value as number) === ScriptVarType.AUTOINT) {
                    server.p1(ScriptVarType.INT);
                } else {
                    server.p1(value as number);
                }
            } else if (key === 'outputtype') {
                server.p1(2);
                server.p1(value as number);
            } else if (key === 'default') {
                if (outputtype === ScriptVarType.STRING) {
                    server.p1(3);
                    server.pjstr(lookupParamValue(ctx, outputtype, value as string) as string);
                } else {
                    server.p1(4);
                    server.p4(lookupParamValue(ctx, outputtype, value as string) as number);
                }
            }
        }

        if (outputtype === ScriptVarType.STRING) {
            server.p1(5);
        } else {
            server.p1(6);
        }

        server.p2(val.length);
        for (let i = 0; i < val.length; i++) {
            if (inputtype === ScriptVarType.AUTOINT) {
                server.p4(i);
            } else {
                const key = lookupParamValue(ctx, inputtype, val[i].substring(0, val[i].indexOf(',')));
                if (key === null) {
                    throw packStepError(name, `Invalid value-key: ${val[i]}`);
                }

                server.p4(key as number);
            }

            if (outputtype === ScriptVarType.AUTOINT) {
                const value = lookupParamValue(ctx, outputtype, val[i]);
                if (value === null) {
                    throw packStepError(name, `Invalid value: ${val[i]}`);
                }

                server.p4(value as number);
            } else {
                const value = lookupParamValue(ctx, outputtype, val[i].substring(val[i].indexOf(',') + 1));
                if (value === null) {
                    throw packStepError(name, `Invalid value: ${val[i]}`);
                }

                if (outputtype === ScriptVarType.STRING) {
                    server.pjstr(value as string);
                } else {
                    server.p4(value as number);
                }
            }
        }
    }
};

export default codec;
