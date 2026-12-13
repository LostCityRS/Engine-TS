import InvType from '#/cache/config/InvType.js';
import { ConfigCodec, packStepError, parseBoolean, parseNumber } from '#tools/pack/config/Codec.js';

const BOOLEAN_KEYS = ['stackall', 'restock', 'allstock', 'protect', 'runweight', 'dummyinv'];

const codec: ConfigCodec = {
    type: 'inv',
    client: false,

    parse(key, value, ctx) {
        if (key === 'size') {
            const number = parseNumber(value);
            if (number === null || number < 0 || number > 65535) {
                return null;
            }
            return number;
        } else if (BOOLEAN_KEYS.includes(key)) {
            return parseBoolean(value);
        } else if (key === 'scope') {
            if (value === 'shared') {
                return InvType.SCOPE_SHARED;
            } else if (value === 'perm') {
                return InvType.SCOPE_PERM;
            } else if (value === 'temp') {
                return InvType.SCOPE_TEMP;
            }
            return null;
        } else if (key.startsWith('stock')) {
            const parts = value.split(',');
            const obj = ctx.id('obj', parts[0]);
            if (obj === -1) {
                return null;
            }

            const count = parseInt(parts[1]);
            if (isNaN(count)) {
                return null;
            }

            if (parts.length === 2) {
                return [obj, count];
            }

            const respawn = parseInt(parts[2]);
            if (isNaN(respawn)) {
                return null;
            }

            return [obj, count, respawn];
        }

        return undefined;
    },

    encode(name, config, _ctx, _client, server) {
        const stock: number[][] = [];

        let size = 0;
        for (const { key, value } of config) {
            if (key === 'size') {
                size = value as number;
            }
        }

        for (const { key, value } of config) {
            if (key === 'scope') {
                server.p1(1);
                server.p1(value as number);
            } else if (key === 'size') {
                server.p1(2);
                server.p2(value as number);
            } else if (key.startsWith('stock')) {
                const index = parseInt(key.substring('stock'.length)) - 1;
                if (typeof stock[index] !== 'undefined') {
                    throw packStepError(name, `Duplicate stock${index + 1} lines, one will overwrite the other.`);
                }

                if (index >= size) {
                    throw packStepError(name, `stock${index + 1} is larger than size=${size}`);
                }

                stock[index] = value as number[];
            } else if (key === 'stackall') {
                if (value === true) {
                    server.p1(3);
                }
            } else if (key === 'restock') {
                if (value === true) {
                    server.p1(5);
                }
            } else if (key === 'allstock') {
                if (value === true) {
                    server.p1(6);
                }
            } else if (key === 'protect') {
                if (value === false) {
                    server.p1(7);
                }
            } else if (key === 'runweight') {
                if (value === true) {
                    server.p1(8);
                }
            } else if (key === 'dummyinv') {
                if (value === true) {
                    server.p1(9);
                }
            }
        }

        if (stock.length > 0) {
            server.p1(4);
            server.p1(stock.length);

            for (let i = 0; i < stock.length; i++) {
                if (stock[i] === undefined) {
                    server.p2(-1);
                    server.p2(0);
                    server.p4(0);
                    continue;
                }

                const [id, count, rate] = stock[i];
                server.p2(id);
                server.p2(count);
                server.p4(typeof rate !== 'undefined' ? rate : 0);
            }
        }
    }
};

export default codec;
