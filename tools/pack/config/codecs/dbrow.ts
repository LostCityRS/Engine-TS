import DbTableType from '#/cache/config/DbTableType.js';
import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec, packStepError } from '#tools/pack/config/Codec.js';
import { lookupParamValue } from '#tools/pack/config/Lookup.js';
import { parseCsv } from '#tools/pack/core/Text.js';

const codec: ConfigCodec = {
    type: 'dbrow',
    client: false,

    parse(key, value, ctx) {
        if (key === 'table') {
            const index = ctx.id('dbtable', value);
            return index === -1 ? null : index;
        } else if (key === 'data') {
            return value;
        }

        return undefined;
    },

    encode(name, config, ctx, _client, server) {
        const tableLine = config.findLast(({ key }) => key === 'table');
        const table = tableLine ? ctx.dbtable(tableLine.value as number) : null;
        if (!table) {
            throw packStepError(name, 'No table defined for dbrow');
        }

        const data: { column: string; values: string[] }[] = [];
        for (const { key, value } of config) {
            if (key !== 'data') {
                continue;
            }

            const parts = parseCsv(value as string);
            const column = parts.shift();

            if (typeof column === 'undefined' || table.columnNames.indexOf(column) === -1) {
                throw packStepError(name, `Data invalid in row, double-check the column exists: data=${value}`);
            }

            data.push({ column, values: parts });
        }

        if (data.length) {
            server.p1(3);

            server.p1(table.types.length);
            for (let i = 0; i < table.types.length; i++) {
                server.p1(i);

                const types = table.types[i];
                server.p1(types.length);
                for (const type of types) {
                    server.p1(type);
                }

                const columnName = table.columnNames[i];
                const fields = data.filter(d => d.column === columnName);
                const props = table.props[i];

                if ((props & DbTableType.REQUIRED) !== 0 && !fields.length) {
                    throw packStepError(name, `${columnName} column is marked REQUIRED, please add data for it`);
                }

                if ((props & DbTableType.LIST) === 0 && fields.length > 1) {
                    throw packStepError(name, `${columnName} column has multiple data values but is not marked as LIST`);
                }

                server.p1(fields.length);
                for (const field of fields) {
                    for (let k = 0; k < field.values.length; k++) {
                        const type = types[k];
                        const value = lookupParamValue(ctx, type, field.values[k]);
                        if (value === null) {
                            throw packStepError(name, `Data invalid in row, double-check the reference exists: data=${field.column},${field.values.join(',')}`);
                        }

                        if (type === ScriptVarType.STRING) {
                            server.pjstr(value as string);
                        } else {
                            server.p4(value as number);
                        }
                    }
                }
            }
            server.p1(255);
        }

        server.p1(4);
        server.p2(table.id);
    }
};

export default codec;
