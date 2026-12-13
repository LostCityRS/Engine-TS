import Packet from '#/io/Packet.js';

export type ParamValue = { id: number; type: number; value: string | number | boolean };
export type ConfigValue = string | number | boolean | number[] | ParamValue | object;
export type ConfigLine = { key: string; value: ConfigValue };

export type DbTableMeta = {
    id: number;
    columnNames: string[];
    types: number[][];
    props: number[];
};

export interface ConfigContext {
    id(type: string, name: string): number;
    param(name: string): { id: number; type: number } | null;
    dbtable(id: number): DbTableMeta | null;
    flag(model: number, bits: number): void;
    warn(msg: string): void;
}

export interface ConfigCodec {
    type: string;
    client: boolean;
    crc?: number;
    debugname?: boolean;
    required?: string[];
    parse(key: string, value: string, ctx: ConfigContext): ConfigValue | null | undefined;
    encode(name: string, config: ConfigLine[], ctx: ConfigContext, client: Packet, server: Packet): void;
    meta?(name: string, config: ConfigLine[], ctx: ConfigContext): Uint8Array | null;
    synth?(name: string, ctx: ConfigContext): ConfigLine[] | null;
}

export function isConfigBoolean(input: string): boolean {
    return input === 'yes' || input === 'no' || input === 'true' || input === 'false' || input === '1' || input === '0';
}

export function getConfigBoolean(input: string): boolean {
    return input === 'yes' || input === 'true' || input === '1';
}

export function parseString(value: string): string | null {
    return value.length > 1000 ? null : value;
}

export function parseNumber(value: string): number | null {
    let number;
    if (value.startsWith('0x')) {
        if (!/^-?[0-9a-fA-F]+$/.test(value.slice(2))) {
            return null;
        }
        number = parseInt(value, 16);
    } else {
        if (!/^-?[0-9]+$/.test(value)) {
            return null;
        }
        number = parseInt(value);
    }

    return Number.isNaN(number) ? null : number;
}

export function parseBoolean(value: string): boolean | null {
    return isConfigBoolean(value) ? getConfigBoolean(value) : null;
}

export function parseStepError(file: string, lineNumber: number, message: string) {
    return new Error(`\nError during parsing - see ${file}:${lineNumber + 1}\n${message}`);
}

export function packStepError(debugname: string, message: string) {
    return new Error(`\nError during packing - [${debugname}]\n${message}`);
}
