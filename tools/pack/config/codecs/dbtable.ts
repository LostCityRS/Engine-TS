import ScriptVarType from '#/cache/config/ScriptVarType.js';
import { ConfigCodec, ConfigLine, packStepError } from '#tools/pack/config/Codec.js';
import { encodeDbTableMeta } from '#tools/pack/config/Configs.js';
import { lookupParamValue } from '#tools/pack/config/Lookup.js';
import { parseCsv } from '#tools/pack/core/Text.js';

const PROPS: Record<string, number> = {
    INDEXED: 0x1,
    REQUIRED: 0x2,
    LIST: 0x4,
    CLIENTSIDE: 0x8
};

function readColumns(debugname: string, config: ConfigLine[]) {
    const columns: { name: string; types: number[]; properties: string[] }[] = [];

    for (const { key, value } of config) {
        if (key !== 'column') {
            continue;
        }

        const column = parseCsv(value as string);
        const name = column.shift()!;
        const types: number[] = [];
        const properties: string[] = [];

        for (const part of column) {
            if (part.toUpperCase() === part) {
                properties.push(part);
            } else {
                const typeChar = ScriptVarType.getTypeChar(part);
                if (typeChar === null) {
                    throw packStepError(debugname, `Invalid column type "${part}"`);
                }

                types.push(typeChar);
            }
        }

        if (properties.includes('INDEXED') && !properties.includes('REQUIRED')) {
            throw packStepError(debugname, 'INDEXED columns must be marked REQUIRED as well');
        }

        columns.push({ name, types, properties });
    }

    return columns;
}

const codec: ConfigCodec = {
    type: 'dbtable',
    client: false,

    parse(key, value) {
        if (key === 'column' || key === 'default') {
            return value;
        }

        return undefined;
    },

    encode(name, config, ctx, _client, server) {
        const columns = readColumns(name, config);
        const defaults: string[][] = [];

        for (const { key, value } of config) {
            if (key !== 'default') {
                continue;
            }

            const parts = parseCsv(value as string);
            const column = parts.shift();
            const columnIndex = columns.findIndex(col => col.name === column);

            if (columnIndex === -1) {
                throw packStepError(name, `Could not assign default to column "${column}" - column does not exist`);
            }

            if (columns[columnIndex].properties.includes('REQUIRED')) {
                throw packStepError(name, `Could not assign default to column "${column}" - no default value is allowed because the column is marked REQUIRED`);
            }

            defaults[columnIndex] = parts;
        }

        if (!columns.length) {
            return;
        }

        server.p1(1);
        server.p1(columns.length);
        for (let i = 0; i < columns.length; i++) {
            const column = columns[i];

            let flags = i;
            if (defaults[i]) {
                flags |= 0x80;
            }
            server.p1(flags);

            server.p1(column.types.length);
            for (const type of column.types) {
                server.p1(type);
            }

            if (flags & 0x80) {
                server.p1(1);

                for (let j = 0; j < column.types.length; j++) {
                    const type = column.types[j];
                    const value = lookupParamValue(ctx, type, defaults[i][j]);
                    if (value === null) {
                        throw packStepError(name, `Data invalid in column, double-check the reference exists: default=${column.name},${defaults[i].join(',')}`);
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

        server.p1(251);
        server.p1(columns.length);
        for (const column of columns) {
            server.pjstr(column.name);
        }

        server.p1(252);
        server.p1(columns.length);
        for (const column of columns) {
            server.p1(column.properties.reduce((props, prop) => props | (PROPS[prop] ?? 0), 0));
        }
    },

    meta(name, config, ctx) {
        const columns = readColumns(name, config);
        return encodeDbTableMeta({
            id: ctx.id('dbtable', name),
            columnNames: columns.map(column => column.name),
            types: columns.map(column => column.types),
            props: columns.map(column => column.properties.reduce((props, prop) => props | (PROPS[prop] ?? 0), 0))
        });
    }
};

export default codec;
