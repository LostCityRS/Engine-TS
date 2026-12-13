import ScriptVarType from '#/cache/config/ScriptVarType.js';
import VarPlayerType from '#/cache/config/VarPlayerType.js';
import { ConfigCodec, packStepError, parseBoolean, parseNumber } from '#tools/pack/config/Codec.js';

const PERSISTABLE = ['int', 'coord', 'boolean', 'obj', 'namedobj'];

const codec: ConfigCodec = {
    type: 'varp',
    client: true,
    crc: -1961744050,

    parse(key, value) {
        if (key === 'clientcode') {
            return parseNumber(value);
        } else if (key === 'protect' || key === 'transmit') {
            return parseBoolean(value);
        } else if (key === 'scope') {
            if (value === 'perm') {
                return VarPlayerType.SCOPE_PERM;
            } else if (value === 'temp') {
                return VarPlayerType.SCOPE_TEMP;
            }
            return null;
        } else if (key === 'type') {
            return ScriptVarType.getTypeChar(value);
        }

        return undefined;
    },

    encode(name, config, _ctx, client, server) {
        let scope = VarPlayerType.SCOPE_TEMP;
        let type = ScriptVarType.INT;

        for (const { key, value } of config) {
            if (key === 'scope') {
                scope = value as number;
                server.p1(1);
                server.p1(scope);
            } else if (key === 'type') {
                type = value as number;
                server.p1(2);
                server.p1(type);
            } else if (key === 'protect') {
                if (value === false) {
                    server.p1(4);
                }
            } else if (key === 'clientcode') {
                client.p1(5);
                client.p2(value as number);
            } else if (key === 'transmit') {
                if (value === true) {
                    server.p1(6);
                }
            }
        }

        const typeName = ScriptVarType.getType(type);
        if (scope === VarPlayerType.SCOPE_PERM && !PERSISTABLE.includes(typeName)) {
            throw packStepError(name, `scope=perm varps cannot be type=${typeName}`);
        }
    }
};

export default codec;
