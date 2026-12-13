import { basename, dirname } from 'path';

import Packet from '#/io/Packet.js';
import { printDebug, printError, printWarning } from '#/util/Logger.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import { buildJag, JagEntry } from '#tools/pack/core/Jag.js';
import { Build, hashBytes } from '#tools/pack/core/Packer.js';
import { stripComments } from '#tools/pack/core/Text.js';
import { UnitContext } from '#tools/pack/core/Unit.js';
import { ConfigCodec, ConfigContext, ConfigLine, DbTableMeta, parseStepError } from '#tools/pack/config/Codec.js';
import { CODECS } from '#tools/pack/config/codecs/index.js';

export const CONFIG_ORDER = ['param', 'dbtable', 'dbrow', 'enum', 'inv', 'mesanim', 'struct', 'seq', 'loc', 'flo', 'spotanim', 'npc', 'obj', 'idk', 'varp', 'varbit', 'hunt', 'varn', 'vars'];
const CLIENT_ORDER = ['seq', 'loc', 'flo', 'spotanim', 'npc', 'obj', 'idk', 'varp', 'varbit'];
const CATEGORY_EXTS = ['.loc', '.npc', '.obj'];

type Entry = { name: string; client: Uint8Array | null; server: Uint8Array; meta: Uint8Array | null };

function unitKey(type: string, file: string) {
    return `u/cfg/${type}/${file}`;
}

function encodeEntries(entries: Entry[]): Uint8Array {
    const out = new BinWriter(1024);
    out.u32(entries.length);
    for (const e of entries) {
        out.str(e.name);
        out.bytes(e.client);
        out.bytes(e.server);
        out.bytes(e.meta);
    }
    return out.done();
}

function decodeEntries(body: Uint8Array): Entry[] {
    const r = new BinReader(body);
    const entries: Entry[] = new Array(r.u32());
    for (let i = 0; i < entries.length; i++) {
        entries[i] = { name: r.str(), client: r.bytes(), server: r.bytes()!, meta: r.bytes() };
    }
    return entries;
}

export function encodeDbTableMeta(meta: DbTableMeta): Uint8Array {
    return Buffer.from(JSON.stringify(meta), 'utf8');
}

class Context implements ConfigContext {
    readonly b: Build;
    readonly unit: UnitContext;
    readonly state: ConfigState;

    constructor(b: Build, state: ConfigState, unit: UnitContext) {
        this.b = b;
        this.state = state;
        this.unit = unit;
    }

    id(type: string, name: string): number {
        const id = this.b.pack(type).getByName(name);
        if (id === -1) {
            this.unit.dep(`neg:${type}:${name}`);
        }
        return id;
    }

    param(name: string): { id: number; type: number } | null {
        this.unit.dep(`param:${name}`);
        return this.state.param(name);
    }

    dbtable(id: number): DbTableMeta | null {
        const name = this.b.pack('dbtable').getById(id);
        this.unit.dep(`dbtable:${name}`);
        return this.state.dbtable(name);
    }

    flag(model: number, bits: number): void {
        this.unit.flag(model, bits);
    }

    warn(msg: string): void {
        this.state.warn(msg);
    }
}

class ConfigState {
    readonly b: Build;
    constants: Map<string, string> = new Map();
    readonly metas = new Set<string>();
    private params = new Map<string, { id: number; type: number } | null>();
    private tables = new Map<string, DbTableMeta | null>();
    private warned = new Set<string>();

    constructor(b: Build) {
        this.b = b;
    }

    param(name: string): { id: number; type: number } | null {
        let p = this.params.get(name);
        if (p === undefined) {
            const meta = this.b.store.get(`m/param/${name}`);
            p = meta ? { id: this.b.pack('param').getByName(name), type: meta[0] } : null;
            if (p && p.id === -1) {
                p = null;
            }
            this.params.set(name, p);
        }
        return p;
    }

    dbtable(name: string): DbTableMeta | null {
        let t = this.tables.get(name);
        if (t === undefined) {
            const meta = this.b.store.getText(`m/dbtable/${name}`);
            t = meta ? (JSON.parse(meta) as DbTableMeta) : null;
            this.tables.set(name, t);
        }
        return t;
    }

    invalidate(type: string, name: string): void {
        if (type === 'param') {
            this.params.delete(name);
        } else if (type === 'dbtable') {
            this.tables.delete(name);
        }
    }

    warn(msg: string): void {
        if (!this.warned.has(msg)) {
            this.warned.add(msg);
            printWarning(msg);
        }
    }
}

function substituteConstants(value: string, constants: Map<string, string>, unit: UnitContext): string {
    for (let i = 0; i < value.length; i++) {
        if (value[i] === '^') {
            const start = i;
            let end = i + 1;

            while (end < value.length) {
                if (value[end] === '\r' || value[end] === '\n' || value[end] === ',' || value[end] === ' ') {
                    break;
                }
                end++;
            }

            const constant = value.substring(start + 1, end);
            unit.dep(`^${constant}`);
            const replacement = constants.get(constant);
            if (replacement !== undefined) {
                value = value.substring(0, start) + replacement + value.substring(end);
            }

            i = end;
        }
    }

    return value;
}

function readConfigFile(file: string, text: string, codec: ConfigCodec, ctx: Context, constants: Map<string, string>): [string, ConfigLine[]][] {
    const configs: [string, ConfigLine[]][] = [];
    const seen = new Set<string>();
    const required = codec.required ?? [];
    const lines = text.split(/\r?\n/);
    if (lines.length > 0 && lines[lines.length - 1] === '') {
        lines.pop();
    }

    let debugname: string | null = null;
    let config: ConfigLine[] = [];

    const finish = () => {
        if (debugname === null) {
            return;
        }

        for (const prop of required) {
            if (!config.some(value => value.key === prop)) {
                throw parseStepError(file, -1, `Missing required property: ${prop}`);
            }
        }

        configs.push([debugname, config]);
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNumber = i;

        if (line.length === 0 || line.startsWith('//')) {
            continue;
        }

        if (line.startsWith('[')) {
            if (!line.endsWith(']')) {
                throw parseStepError(file, lineNumber, `Missing closing bracket: ${line}`);
            }

            finish();

            debugname = line.substring(1, line.length - 1);
            if (!debugname.length) {
                throw parseStepError(file, lineNumber, 'No config name');
            }

            if (seen.has(debugname)) {
                throw parseStepError(file, lineNumber, `Duplicate config found: ${debugname}`);
            }
            seen.add(debugname);

            config = [];
            continue;
        }

        const separator = line.indexOf('=');
        if (separator === -1) {
            throw parseStepError(file, lineNumber, `Missing property separator: ${line}`);
        }

        const key = line.substring(0, separator);
        const value = substituteConstants(line.substring(separator + 1), constants, ctx.unit);

        const parsed = codec.parse(key, value, ctx);
        if (parsed === null) {
            throw parseStepError(file, lineNumber, `Invalid property value: ${line}`);
        } else if (typeof parsed === 'undefined') {
            throw parseStepError(file, lineNumber, `Invalid property key: ${line}`);
        }

        config.push({ key, value: parsed });
    }

    finish();
    return configs;
}

function crawlNames(b: Build, file: string, ext: string, includeBrackets: boolean): string[] {
    const names: string[] = [];
    const lines = stripComments(b.readText(file), `${b.src}/${file}`);

    for (const line of lines) {
        if (!line.startsWith('[')) {
            continue;
        }

        let name = line.substring(0, line.indexOf(']') + 1);
        if (!includeBrackets) {
            name = name.substring(1, name.length - 1);
        }

        if (b.opts.verifyFolder) {
            const full = `${b.src}/${file}`;
            const parentParent = basename(dirname(dirname(dirname(full))));
            const parent = basename(dirname(dirname(full)));
            const dir = basename(dirname(full));
            if (dir !== '_unpack' && parent !== '_unpack' && parentParent !== '_unpack' && ext !== '.flo') {
                if (ext === '.rs2' && dir !== 'scripts' && parent !== 'scripts') {
                    throw new Error(`Script file ${full} must be located inside a "scripts" directory.`);
                } else if (ext !== '.rs2' && dir !== 'configs' && parent !== 'configs') {
                    throw new Error(`Config file ${full} must be located inside a "configs" directory.`);
                }
            }
        }

        names.push(name);
    }

    return names;
}

function declareCategories(b: Build): void {
    const files: string[] = [];
    for (const ext of CATEGORY_EXTS) {
        files.push(...b.files('scripts', ext));
    }

    const removed = CATEGORY_EXTS.some(ext => b.anyRemoved('scripts', ext));
    const pack = b.pack('category');
    if (!b.fresh && !b.anyChanged(files) && !removed && !b.isFull('ids')) {
        return;
    }

    for (const file of b.removed) {
        if (CATEGORY_EXTS.some(ext => file.endsWith(ext))) {
            b.store.delete(`cat/${file}`);
        }
    }

    const names: string[] = [];
    const seen = new Set<string>();
    for (const file of files) {
        let list: string[];
        if (b.fresh || b.isChanged(file) || !b.store.has(`cat/${file}`)) {
            list = [];
            for (const line of stripComments(b.readText(file), `${b.src}/${file}`)) {
                if (line.startsWith('category=')) {
                    list.push(line.substring('category='.length));
                }
            }
            b.store.putText(`cat/${file}`, list.join('\n'));
        } else {
            const text = b.store.getText(`cat/${file}`)!;
            list = text.length ? text.split('\n') : [];
        }

        for (const name of list) {
            if (!seen.has(name)) {
                seen.add(name);
                names.push(name);
            }
        }
    }

    const prev: string[] = [];
    for (let i = 0; i < pack.size; i++) {
        prev.push(pack.getById(i));
    }

    let prefix = prev.length <= names.length && pack.size === pack.max;
    for (let i = 0; prefix && i < prev.length; i++) {
        if (prev[i] !== names[i]) {
            prefix = false;
        }
    }

    if (!prefix) {
        b.full.add('ids');
    }

    pack.byId = new Map();
    pack.byName = new Map();
    pack.max = 0;
    for (let i = 0; i < names.length; i++) {
        pack.register(i, names[i]);
        if (i >= prev.length || !prefix) {
            b.keys.add(`neg:category:${names[i]}`);
        }
    }
}

function declareConfigs(b: Build): void {
    for (const type of CONFIG_ORDER) {
        const codec = CODECS[type];
        const ext = `.${type}`;
        const pack = b.pack(type);
        const files = b.files('scripts', ext);
        const all = b.isFull('ids');
        const assign = !codec.client || !b.opts.verify;
        const missing: string[] = [];

        for (const file of b.removed) {
            if (file.endsWith(ext)) {
                b.store.delete(`nm/${file}`);
            }
        }

        const lists = new Map<string, string[]>();
        for (const file of files) {
            if (all || b.isChanged(file) || !b.store.has(`nm/${file}`)) {
                lists.set(file, crawlNames(b, file, ext, false));
            }
        }

        let live: Set<string> | null = null;
        for (const [file, names] of lists) {
            const prevText = b.store.getText(`nm/${file}`);
            const prev = prevText ? prevText.split('\n') : [];
            const next = new Set(names);
            const added = names.filter(name => !pack.has(name));

            if (!b.opts.verify && added.length > 0 && prev.some(name => !next.has(name))) {
                if (!live) {
                    live = new Set();
                    for (const other of files) {
                        const list = lists.get(other) ?? b.store.getText(`nm/${other}`)?.split('\n') ?? [];
                        if (other !== file) {
                            for (const name of list) {
                                live.add(name);
                            }
                        }
                    }
                }

                const renamed = prev.filter(name => !next.has(name) && !live!.has(name) && pack.has(name));
                for (let i = 0; i < renamed.length && i < added.length; i++) {
                    pack.rename(renamed[i], added[i]);
                    b.keys.add(`neg:${type}:${added[i]}`);
                    if (type === 'obj' && pack.has(`cert_${renamed[i]}`) && !pack.has(`cert_${added[i]}`)) {
                        pack.rename(`cert_${renamed[i]}`, `cert_${added[i]}`);
                        b.keys.add(`neg:obj:cert_${added[i]}`);
                    }
                    b.full.add('ids');
                }
                added.splice(0, Math.min(renamed.length, added.length));
            }

            for (const name of added) {
                if (assign) {
                    pack.add(name);
                    b.keys.add(`neg:${type}:${name}`);
                } else if (!name.startsWith('cert_')) {
                    missing.push(name);
                }
            }

            const text = names.join('\n');
            if (prevText !== text) {
                b.store.putText(`nm/${file}`, text);
            }
        }

        if (b.opts.verify && missing.length > 0) {
            printError(missing.length > 1 ? `Missing ${type} pack IDs for:` : `Missing ${type} pack ID for:`);
            for (const name of missing) {
                printDebug(`[${name}]`);
            }
            throw new Error(`You may need to edit ${b.src}/pack/${type}.pack`);
        }
    }

    const scripts = b.pack('script');
    for (const file of b.files('scripts', '.rs2')) {
        if (file === 'scripts/engine.rs2' || (!b.isChanged(file) && !b.isFull('ids'))) {
            continue;
        }

        for (const name of crawlNames(b, file, '.rs2', true)) {
            if (!scripts.has(name)) {
                scripts.add(name);
            }
        }
    }

    const vars = new Set<string>();
    for (const type of ['varp', 'varbit', 'varn', 'vars']) {
        for (const name of b.pack(type).byName.keys()) {
            if (vars.has(name)) {
                throw new Error(`Non-unique var name found: ${name}`);
            }
            vars.add(name);
        }
    }
}

function loadConstants(b: Build, state: ConfigState): void {
    const files = b.files('scripts', '.constant');
    const prevText = b.store.getText('constants');
    const prev = new Map<string, string>(prevText ? JSON.parse(prevText) : []);

    if (!b.fresh && prevText && !b.anyChanged(files) && !b.anyRemoved('scripts', '.constant')) {
        state.constants = prev;
        return;
    }

    for (const file of b.removed) {
        if (file.endsWith('.constant')) {
            b.store.delete(`const/${file}`);
        }
    }

    const next = new Map<string, string>();
    for (const file of files) {
        let pairs: [string, string][];
        if (b.fresh || b.isChanged(file) || !b.store.has(`const/${file}`)) {
            pairs = [];
            const lines = b
                .readText(file)
                .split(/\r?\n/)
                .filter(x => x);
            for (const line of lines) {
                if (line.startsWith('//')) {
                    continue;
                }

                const parts = line.split('=');
                if (parts.length !== 2) {
                    throw new Error(`Bad constant declaration on line: ${line}`);
                }

                let name = parts[0].trim();
                if (name.startsWith('^')) {
                    name = name.substring(1);
                }
                pairs.push([name, parts[1].trim()]);
            }
            b.store.putText(`const/${file}`, JSON.stringify(pairs));
        } else {
            pairs = JSON.parse(b.store.getText(`const/${file}`)!);
        }

        for (const [name, value] of pairs) {
            if (next.has(name)) {
                throw new Error(`Duplicate constant found: ${name}`);
            }
            next.set(name, value);
        }
    }

    for (const [name, value] of next) {
        if (prev.get(name) !== value) {
            b.keys.add(`^${name}`);
        }
    }
    for (const name of prev.keys()) {
        if (!next.has(name)) {
            b.keys.add(`^${name}`);
        }
    }

    b.store.putText('constants', JSON.stringify(Array.from(next)));
    state.constants = next;
}

function encodeFile(b: Build, state: ConfigState, codec: ConfigCodec, file: string, scratchClient: Packet, scratchServer: Packet): void {
    const key = unitKey(codec.type, file);
    const prev = b.packer.getUnit(key);
    const prevEntries = prev ? decodeEntries(prev.body) : [];

    const unit = new UnitContext();
    const ctx = new Context(b, state, unit);
    const configs = readConfigFile(`${b.src}/${file}`, b.readText(file), codec, ctx, state.constants);

    const entries: Entry[] = [];
    for (const [name, config] of configs) {
        scratchClient.pos = 0;
        scratchServer.pos = 0;
        codec.encode(name, config, ctx, scratchClient, scratchServer);
        entries.push({
            name,
            client: codec.client ? scratchClient.data.slice(0, scratchClient.pos) : null,
            server: scratchServer.data.slice(0, scratchServer.pos),
            meta: codec.meta ? codec.meta(name, config, ctx) : null
        });
    }

    updateMetas(b, state, codec.type, prevEntries, entries);
    b.packer.putUnit(key, unit.unit(encodeEntries(entries)), b);
}

function updateMetas(b: Build, state: ConfigState, type: string, prev: Entry[], next: Entry[]): void {
    const names = new Set<string>();
    for (const e of next) {
        if (!e.meta) {
            continue;
        }

        names.add(e.name);
        const key = `m/${type}/${e.name}`;
        state.metas.add(key);
        if (!sameBytes(b.store.get(key), e.meta)) {
            b.store.put(key, e.meta);
            b.keys.add(`${type}:${e.name}`);
            state.invalidate(type, e.name);
        }
    }

    for (const e of prev) {
        if (!names.has(e.name) && e.meta && !state.metas.has(`m/${type}/${e.name}`)) {
            b.store.delete(`m/${type}/${e.name}`);
            b.keys.add(`${type}:${e.name}`);
            state.invalidate(type, e.name);
        }
    }
}

function assemble(b: Build, state: ConfigState, codec: ConfigCodec, scratchClient: Packet, scratchServer: Packet): { client: Uint8Array; clientIdx: Uint8Array; server: Uint8Array; serverIdx: Uint8Array } {
    const pack = b.pack(codec.type);
    const entries = new Map<string, Entry>();
    const owner = new Map<string, string>();
    const prefix = `u/cfg/${codec.type}/`;
    for (const key of b.store.keys(prefix)) {
        const unit = b.packer.getUnit(key)!;
        const file = key.substring(prefix.length);
        for (const e of decodeEntries(unit.body)) {
            const other = owner.get(e.name);
            if (other !== undefined) {
                const line = b.readText(file).split(/\r?\n/).indexOf(`[${e.name}]`);
                throw parseStepError(`${b.src}/${file}`, line, `Duplicate config found: ${e.name} (also in ${b.src}/${other})`);
            }
            owner.set(e.name, file);
            entries.set(e.name, e);
        }
    }

    if (codec.client && b.opts.verify) {
        for (const name of pack.byName.keys()) {
            if (!entries.has(name) && !name.startsWith('cert_')) {
                throw new Error(`${codec.type}: ${name} was not found in any .${codec.type} files, you may need to edit ${b.src}/pack/${codec.type}.pack`);
            }
        }
    }

    const max = pack.max;
    const named = codec.debugname !== false;
    const parts: { client: Uint8Array | null; server: Uint8Array | null; name: string }[] = new Array(max);
    let serverSize = 2;
    let clientSize = 2;
    for (let id = 0; id < max; id++) {
        const name = pack.getById(id);
        let client: Uint8Array | null = null;
        let server: Uint8Array | null = null;

        const synth = codec.synth && name.length ? codec.synth(name, new Context(b, state, new UnitContext())) : null;
        if (synth) {
            scratchClient.pos = 0;
            scratchServer.pos = 0;
            codec.encode(name, synth, new Context(b, state, new UnitContext()), scratchClient, scratchServer);
            client = scratchClient.data.slice(0, scratchClient.pos);
            server = scratchServer.data.slice(0, scratchServer.pos);
        } else {
            const e = entries.get(name);
            if (e) {
                client = e.client;
                server = e.server;
            }
        }

        parts[id] = { client, server, name };
        clientSize += (client ? client.length : 0) + 1;
        serverSize += (server ? server.length : 0) + 1 + (named && name.length ? name.length + 2 : 0);
    }

    const write = (forServer: boolean, size: number) => {
        const dat = Buffer.allocUnsafe(size);
        const idx = Buffer.allocUnsafe(2 + max * 2);
        dat.writeUInt16BE(max & 0xffff, 0);
        idx.writeUInt16BE(max & 0xffff, 0);
        let pos = 2;
        for (let id = 0; id < max; id++) {
            const start = pos;
            const part = parts[id];
            const data = forServer ? part.server : part.client;
            if (data) {
                dat.set(data, pos);
                pos += data.length;
            }
            if (forServer && named && part.name.length) {
                dat[pos++] = 250;
                for (let i = 0; i < part.name.length; i++) {
                    dat[pos++] = part.name.charCodeAt(i) & 0xff;
                }
                dat[pos++] = 10;
            }
            dat[pos++] = 0;
            idx.writeUInt16BE((pos - start) & 0xffff, 2 + id * 2);
        }
        return { dat, idx };
    };

    const server = write(true, serverSize);
    const client = write(false, clientSize);
    return { client: client.dat, clientIdx: client.idx, server: server.dat, serverIdx: server.idx };
}

export function buildCategoryDat(b: Build): void {
    const pack = b.pack('category');
    let size = 2;
    for (let i = 0; i < pack.size; i++) {
        size += pack.getById(i).length + 3;
    }

    const dat = Buffer.allocUnsafe(size);
    dat.writeUInt16BE(pack.size & 0xffff, 0);
    let pos = 2;
    for (let i = 0; i < pack.size; i++) {
        const name = pack.getById(i);
        dat[pos++] = 1;
        for (let j = 0; j < name.length; j++) {
            dat[pos++] = name.charCodeAt(j) & 0xff;
        }
        dat[pos++] = 10;
        dat[pos++] = 0;
    }

    b.writeOutput('server/category.dat', dat, 'category');
}

export function declareIds(b: Build): void {
    declareCategories(b);
    declareConfigs(b);
}

export async function packConfigs(b: Build): Promise<void> {
    const state = new ConfigState(b);
    loadConstants(b, state);
    buildCategoryDat(b);

    const scratchClient = Packet.alloc(5);
    const scratchServer = Packet.alloc(5);
    const jagEntries: Map<string, Uint8Array> = new Map();
    let jagDirty = b.outputMissing('client/config');

    try {
        for (const type of CONFIG_ORDER) {
            const codec = CODECS[type];
            const files = b.files('scripts', `.${type}`);
            const prefix = `u/cfg/${type}/`;
            const all = b.isFull('ids') || b.isFull('cfg');

            const dirty = new Set<string>();
            for (const file of files) {
                if (all || b.isChanged(file) || !b.store.has(prefix + file)) {
                    dirty.add(file);
                }
            }
            if (!all) {
                for (const dep of b.keys) {
                    for (const key of b.packer.dependents(dep)) {
                        if (key.startsWith(prefix)) {
                            dirty.add(key.substring(prefix.length));
                        }
                    }
                }
            }

            let changed = false;
            for (const file of b.removed) {
                if (file.endsWith(`.${type}`) && b.store.has(prefix + file)) {
                    const prev = b.packer.getUnit(prefix + file)!;
                    updateMetas(b, state, type, decodeEntries(prev.body), []);
                    b.packer.putUnit(prefix + file, null, b);
                    changed = true;
                }
            }

            for (const file of files) {
                if (!dirty.has(file)) {
                    continue;
                }

                const before = b.store.get(prefix + file);
                encodeFile(b, state, codec, file, scratchClient, scratchServer);
                if (!sameBytes(before, b.store.get(prefix + file))) {
                    changed = true;
                }
            }

            const fingerprint = hashBytes(b.pack(type).serialize() + (type === 'obj' ? `|${b.pack('obj').getByName('template_for_cert')}` : ''));
            const fpKey = `fp/cfg/${type}`;
            const missing = b.outputMissing(`server/${type}.dat`) || (codec.client && !b.store.has(`out/cfg/${type}`));
            if (!changed && !missing && b.store.getText(fpKey) === fingerprint) {
                if (codec.client) {
                    const stored = b.store.get(`out/cfg/${type}`)!;
                    const r = new BinReader(stored);
                    jagEntries.set(`${type}.dat`, r.bytes()!);
                    jagEntries.set(`${type}.idx`, r.bytes()!);
                }
                continue;
            }

            const out = assemble(b, state, codec, scratchClient, scratchServer);
            if (codec.client && codec.crc !== undefined && b.opts.verify && !Packet.checkcrc(out.client, 0, out.client.length, codec.crc)) {
                throw new Error(`.${type} checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json`);
            }

            b.writeOutput(`server/${type}.dat`, out.server, type);
            b.writeOutput(`server/${type}.idx`, out.serverIdx, type);
            b.store.putText(fpKey, fingerprint);

            if (codec.client) {
                const rec = new BinWriter(out.client.length + out.clientIdx.length + 8);
                rec.bytes(out.client);
                rec.bytes(out.clientIdx);
                const stored = rec.done();
                if (!sameBytes(b.store.get(`out/cfg/${type}`), stored)) {
                    b.store.put(`out/cfg/${type}`, Buffer.from(stored));
                    jagDirty = true;
                    b.outputs.add(type);
                }
                jagEntries.set(`${type}.dat`, out.client);
                jagEntries.set(`${type}.idx`, out.clientIdx);
            }
        }
    } finally {
        scratchClient.release();
        scratchServer.release();
    }

    if (jagDirty || !b.cache.has(0, 2)) {
        const entries: JagEntry[] = [];
        for (const type of CLIENT_ORDER) {
            entries.push({ name: `${type}.dat`, data: jagEntries.get(`${type}.dat`)! });
            entries.push({ name: `${type}.idx`, data: jagEntries.get(`${type}.idx`)! });
        }

        const jag = buildJag(entries, false, b.store, 'config');
        b.writeOutput('client/config', jag, 'client');
        b.writeCache(0, 2, jag, 0, 'client');
    }
}
