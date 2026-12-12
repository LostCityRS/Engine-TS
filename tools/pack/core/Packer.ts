import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { setTimeout as sleep } from 'timers/promises';

import BlobStore from '#/io/BlobStore.js';
import FileStream from '#/io/FileStream.js';
import { BinReader, BinWriter, sameBytes } from '#tools/pack/core/Bin.js';
import IdPack from '#tools/pack/core/IdPack.js';
import { decodeUnit, encodeUnit, Unit } from '#tools/pack/core/Unit.js';

export type PackerOptions = {
    src: string;
    out: string;
    verify: boolean;
    verifyFolder: boolean;
    verifyPack: boolean;
    log?: (msg: string) => void;
};

type Stamp = { size: number; mtime: number; hash: string };

export type MapPart = 'm' | 'l' | 'n' | 'o';
export type MapChange = Partial<Record<MapPart, [Uint8Array | null, Uint8Array | null]>>;
export type BuildResult = { changed: Set<string>; maps: Map<string, MapChange> };

export const SOURCE_ROOTS = ['scripts', 'maps', 'models', 'songs', 'jingles', 'synth', 'sprites', 'textures', 'fonts', 'title', 'binary', 'pack'];

const STATE_VERSION = '1';

const TOOLCHAIN_FILES = [
    'src/io/Packet.ts',
    'src/io/Jagfile.ts',
    'src/io/BZip2.ts',
    'src/io/GZip.ts',
    'src/io/FileStream.ts',
    'src/io/BlobStore.ts',
    'src/cache/config/ScriptVarType.ts',
    'src/cache/config/ConfigType.ts',
    'src/cache/config/ParamHelper.ts',
    'src/cache/config/EnumType.ts',
    'src/cache/config/FloType.ts',
    'src/cache/config/LocType.ts',
    'src/cache/config/NpcType.ts',
    'src/cache/config/ObjType.ts',
    'src/cache/config/ParamType.ts',
    'src/cache/config/StructType.ts',
    'src/engine/entity/BlockWalk.ts',
    'src/engine/entity/MoveRestrict.ts',
    'src/engine/entity/NpcMode.ts',
    'src/engine/entity/NpcStat.ts',
    'src/engine/entity/PlayerStat.ts',
    'src/engine/entity/hunt/HuntCheckNotTooStrong.ts',
    'src/engine/entity/hunt/HuntModeType.ts',
    'src/engine/entity/hunt/HuntNobodyNear.ts',
    'src/engine/entity/hunt/HuntVis.ts',
    'src/engine/routefinder/flags.ts',
    'src/util/ColorConversion.ts',
    'node_modules/jimp/package.json'
];

export function hashBytes(data: Uint8Array | string): string {
    return crypto.hash('sha1', data, 'base64url');
}

function toolchainHash(): string {
    const files: string[] = [...TOOLCHAIN_FILES];
    const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = `${dir}/${entry.name}`;
            if (entry.isDirectory()) {
                walk(full);
            } else if (/\.(ts|js)$/.test(entry.name)) {
                files.push(full);
            }
        }
    };
    walk('tools/pack');

    const h = crypto.createHash('sha1');
    h.update(STATE_VERSION);
    for (const file of files) {
        h.update(file);
        if (fs.existsSync(file)) {
            h.update(fs.readFileSync(file));
        }
    }
    return h.digest('base64url');
}

export default class Packer {
    readonly opts: PackerOptions;
    readonly src: string;
    readonly out: string;
    store!: BlobStore;
    stamps = new Map<string, Stamp>();
    packs = new Map<string, IdPack>();
    flagCounts: Uint32Array = new Uint32Array(0);
    private cacheStream: FileStream | null = null;
    private loaded = false;
    private failed = false;

    constructor(opts: PackerOptions) {
        this.opts = opts;
        this.src = opts.src;
        this.out = opts.out;
    }

    log(msg: string): void {
        this.opts.log?.(msg);
    }

    get cache(): FileStream {
        if (!this.cacheStream) {
            this.cacheStream = new FileStream(this.out);
        }
        return this.cacheStream;
    }

    closeCache(): void {
        this.cacheStream?.close();
        this.cacheStream = null;
    }

    private get lockFile(): string {
        return `${this.out}/.build/lock`;
    }

    private async lock(): Promise<boolean> {
        fs.mkdirSync(path.dirname(this.lockFile), { recursive: true });

        let crashed = false;
        let invalid = 0;
        for (let tries = 0; tries < 1200; tries++) {
            try {
                fs.writeFileSync(this.lockFile, process.pid.toString(), { flag: 'wx' });
                return crashed;
            } catch (err) {
                if ((err as NodeJS.ErrnoException).code !== 'EEXIST') {
                    throw err;
                }
            }

            let pid: number;
            try {
                pid = parseInt(fs.readFileSync(this.lockFile, 'utf8'));
            } catch {
                continue;
            }

            let alive = Number.isNaN(pid) && invalid++ < 5;
            if (!Number.isNaN(pid) && pid !== process.pid) {
                try {
                    process.kill(pid, 0);
                    alive = true;
                } catch (err) {
                    alive = (err as NodeJS.ErrnoException).code === 'EPERM';
                }
            }

            if (!alive) {
                fs.rmSync(this.lockFile, { force: true });
                crashed = true;
                continue;
            }

            if (tries === 0) {
                this.log('Waiting for another build to finish');
            }
            await sleep(100);
        }

        throw new Error(`Another build is still running, delete ${this.lockFile} if it is not`);
    }

    load(rebuild: boolean = false): boolean {
        if (this.loaded && (rebuild || this.store.stale)) {
            this.reset();
        }
        if (this.loaded) {
            return false;
        }

        const stateFile = `${this.out}/.build/state`;
        const tools = toolchainHash();
        let fresh = rebuild || !fs.existsSync(stateFile);

        this.store = new BlobStore(stateFile);
        if (!fresh && this.store.getText('toolchain') !== tools) {
            fresh = true;
        }

        if (fresh) {
            this.store.close();
            for (const ext of ['', '.idx']) {
                fs.rmSync(`${stateFile}${ext}`, { force: true });
            }
            this.store = new BlobStore(stateFile);
            this.store.putText('toolchain', tools);
        }

        this.stamps = new Map();
        const stamps = this.store.get('stamps');
        if (stamps) {
            const r = new BinReader(stamps);
            const count = r.u32();
            for (let i = 0; i < count; i++) {
                const file = r.str();
                this.stamps.set(file, { size: r.f64(), mtime: r.f64(), hash: r.str() });
            }
        }

        const flags = this.store.get('flags');
        this.flagCounts = flags ? new Uint32Array(new Uint8Array(flags).buffer) : new Uint32Array(0);
        this.packs = new Map();
        this.loaded = true;
        return fresh;
    }

    reset(): void {
        this.packs = new Map();
        this.store?.discard();
        this.store?.close();
        this.closeCache();
        this.loaded = false;
    }

    pack(type: string): IdPack {
        let pack = this.packs.get(type);
        if (!pack) {
            pack = new IdPack(type, `${this.src}/pack`).load();
            this.packs.set(type, pack);
        }
        return pack;
    }

    saveStamps(next: Map<string, Stamp>): void {
        const out = new BinWriter(next.size * 64);
        out.u32(next.size);
        for (const [file, s] of next) {
            out.str(file);
            out.f64(s.size);
            out.f64(s.mtime);
            out.str(s.hash);
        }
        const data = out.done();
        if (!sameBytes(this.store.get('stamps'), data)) {
            this.store.put('stamps', data);
        }
        this.stamps = next;
    }

    adjustFlags(flags: number[], sign: number): boolean {
        let changed = false;
        for (let i = 0; i < flags.length; i += 2) {
            const model = flags[i];
            const bits = flags[i + 1];
            if ((model + 1) * 8 > this.flagCounts.length) {
                const next = new Uint32Array(Math.max((model + 1) * 8, this.flagCounts.length * 2));
                next.set(this.flagCounts);
                this.flagCounts = next;
            }

            for (let bit = 0; bit < 8; bit++) {
                if ((bits & (1 << bit)) === 0) {
                    continue;
                }

                const slot = model * 8 + bit;
                const before = this.flagCounts[slot];
                this.flagCounts[slot] = Math.max(0, before + sign);
                if ((before === 0) !== (this.flagCounts[slot] === 0)) {
                    changed = true;
                }
            }
        }
        return changed;
    }

    modelFlags(model: number): number {
        let bits = 0;
        const base = model * 8;
        if (base + 8 > this.flagCounts.length) {
            return 0;
        }
        for (let bit = 0; bit < 8; bit++) {
            if (this.flagCounts[base + bit] > 0) {
                bits |= 1 << bit;
            }
        }
        return bits;
    }

    getUnit(key: string): Unit | null {
        const data = this.store.get(key);
        return data ? decodeUnit(data) : null;
    }

    putUnit(key: string, unit: Unit | null, b: Build): void {
        const prevData = this.store.get(key);
        const prev = prevData ? decodeUnit(prevData) : null;
        const next = unit ? encodeUnit(unit) : null;

        if (prevData && next && sameBytes(prevData, next)) {
            return;
        }

        if (prev) {
            if (this.adjustFlags(prev.flags, -1)) {
                b.flagsChanged = true;
            }
        }

        if (unit) {
            if (this.adjustFlags(unit.flags, 1)) {
                b.flagsChanged = true;
            }
        }

        const before = new Set(prev?.deps ?? []);
        const after = new Set(unit?.deps ?? []);
        for (const dep of before) {
            if (!after.has(dep)) {
                this.editReverse(dep, key, false);
            }
        }
        for (const dep of after) {
            if (!before.has(dep)) {
                this.editReverse(dep, key, true);
            }
        }

        if (next) {
            this.store.put(key, next);
        } else {
            this.store.delete(key);
        }
    }

    private editReverse(dep: string, key: string, add: boolean): void {
        const rkey = `r/${dep}`;
        const text = this.store.getText(rkey);
        const set = new Set(text ? text.split('\n') : []);
        if (add) {
            set.add(key);
        } else {
            set.delete(key);
        }

        if (set.size === 0) {
            this.store.delete(rkey);
        } else {
            this.store.putText(rkey, Array.from(set).join('\n'));
        }
    }

    dependents(dep: string): string[] {
        const text = this.store.getText(`r/${dep}`);
        return text ? text.split('\n') : [];
    }

    async build(hints: Set<string> | null = null): Promise<BuildResult> {
        const crashed = await this.lock();
        let b: Build | null = null;

        try {
            const fresh = this.load(crashed);
            b = new Build(this, fresh || this.failed ? null : hints, fresh);
            b.backupCache();

            const { runPipeline } = await import('#tools/pack/Pipeline.js');
            await runPipeline(b);

            const flags = new Uint8Array(this.flagCounts.buffer, this.flagCounts.byteOffset, this.flagCounts.byteLength);
            if (!sameBytes(this.store.get('flags'), flags)) {
                this.store.put('flags', flags.slice());
            }
            this.saveStamps(b.nextStamps);
            this.store.commit();
            this.closeCache();
            this.failed = false;
            fs.rmSync(this.lockFile, { force: true });
            return { changed: b.outputs, maps: b.mapChanges };
        } catch (err) {
            this.failed = true;
            this.reset();
            b?.rollback();
            fs.rmSync(this.lockFile, { force: true });
            throw err;
        }
    }
}

export class Build {
    readonly packer: Packer;
    readonly src: string;
    readonly out: string;
    readonly fresh: boolean;
    private readonly hints: Set<string> | null;
    private trees = new Map<string, string[]>();
    readonly changed = new Set<string>();
    readonly removed = new Set<string>();
    nextStamps: Map<string, Stamp>;
    readonly keys = new Set<string>();
    readonly outputs = new Set<string>();
    readonly full = new Set<string>();
    readonly mapChanges = new Map<string, MapChange>();
    readonly pending = new Map<string, string>();
    private readonly backups = new Map<string, Buffer | null>();
    flagsChanged = false;

    constructor(packer: Packer, hints: Set<string> | null, fresh: boolean) {
        this.packer = packer;
        this.src = packer.src;
        this.out = packer.out;
        this.hints = hints;
        this.fresh = fresh;
        this.nextStamps = new Map(packer.stamps);
    }

    get store(): BlobStore {
        return this.packer.store;
    }

    get opts(): PackerOptions {
        return this.packer.opts;
    }

    get cache(): FileStream {
        return this.packer.cache;
    }

    pack(type: string): IdPack {
        return this.packer.pack(type);
    }

    log(msg: string): void {
        this.packer.log(msg);
    }

    private suspect(rel: string): boolean {
        if (!this.hints) {
            return true;
        }

        let p = rel;
        while (p.length > 0) {
            if (this.hints.has(p)) {
                return true;
            }
            const slash = p.lastIndexOf('/');
            if (slash === -1) {
                break;
            }
            p = p.substring(0, slash);
        }
        return false;
    }

    tree(root: string): string[] {
        let files = this.trees.get(root);
        if (files) {
            return files;
        }

        files = [];
        const walk = (dir: string) => {
            let entries: fs.Dirent[];
            try {
                entries = fs.readdirSync(`${this.src}/${dir}`, { withFileTypes: true });
            } catch {
                return;
            }

            for (const entry of entries) {
                const rel = `${dir}/${entry.name}`;
                if (entry.isDirectory()) {
                    walk(rel);
                } else {
                    files!.push(rel);
                }
            }
        };
        walk(root);
        this.trees.set(root, files);

        const seen = new Set(files);
        for (const file of files) {
            const prev = this.packer.stamps.get(file);
            if (prev && !this.suspect(file)) {
                continue;
            }

            const stat = fs.statSync(`${this.src}/${file}`);
            const mtime = Math.trunc(stat.mtimeMs);
            if (prev && !this.fresh && prev.size === stat.size && prev.mtime === mtime) {
                continue;
            }

            const hash = hashBytes(fs.readFileSync(`${this.src}/${file}`));
            this.nextStamps.set(file, { size: stat.size, mtime, hash });
            if (this.fresh || !prev || prev.hash !== hash) {
                this.changed.add(file);
            }
        }

        const prefix = `${root}/`;
        for (const file of this.packer.stamps.keys()) {
            if (file.startsWith(prefix) && !seen.has(file)) {
                this.removed.add(file);
                this.nextStamps.delete(file);
            }
        }

        return files;
    }

    files(root: string, ext: string): string[] {
        return this.tree(root).filter(file => file.endsWith(ext));
    }

    refreshStamp(rel: string): void {
        const full = `${this.src}/${rel}`;
        if (!fs.existsSync(full)) {
            return;
        }
        const stat = fs.statSync(full);
        this.nextStamps.set(rel, { size: stat.size, mtime: Math.trunc(stat.mtimeMs), hash: hashBytes(fs.readFileSync(full)) });
    }

    isChanged(rel: string): boolean {
        return this.changed.has(rel);
    }

    anyChanged(files: string[]): boolean {
        for (const file of files) {
            if (this.changed.has(file)) {
                return true;
            }
        }
        return false;
    }

    anyRemoved(root: string, ext: string = ''): boolean {
        for (const file of this.removed) {
            if (file.startsWith(`${root}/`) && file.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    readText(rel: string): string {
        return this.pending.get(rel) ?? fs.readFileSync(`${this.src}/${rel}`, 'utf8');
    }

    readBytes(rel: string): Buffer {
        return fs.readFileSync(`${this.src}/${rel}`);
    }

    exists(rel: string): boolean {
        return this.pending.has(rel) || fs.existsSync(`${this.src}/${rel}`);
    }

    isFull(domain: string): boolean {
        return this.fresh || this.full.has(domain) || this.full.has('*');
    }

    backup(file: string): Buffer | null {
        let data = this.backups.get(file);
        if (data === undefined) {
            data = fs.existsSync(file) ? fs.readFileSync(file) : null;
            this.backups.set(file, data);
        }
        return data;
    }

    // cache sectors are only appended so restoring the index undoes every write
    backupCache(): void {
        for (let archive = 0; archive < this.cache.idx.length; archive++) {
            this.backup(`${this.out}/main_file_cache.idx${archive}`);
        }
    }

    rollback(): void {
        for (const [file, data] of this.backups) {
            if (data === null) {
                fs.rmSync(file, { force: true });
            } else if (!sameBytes(fs.existsSync(file) ? fs.readFileSync(file) : null, data)) {
                fs.writeFileSync(file, data);
            }
        }
    }

    writeOutput(rel: string, data: Uint8Array, tag: string): boolean {
        const file = `${this.out}/${rel}`;
        const existing = fs.existsSync(file) ? fs.readFileSync(file) : null;
        if (sameBytes(existing, data)) {
            return false;
        }
        if (!this.backups.has(file)) {
            this.backups.set(file, existing);
        }

        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, data);
        this.outputs.add(tag);
        return true;
    }

    outputMissing(rel: string): boolean {
        return !fs.existsSync(`${this.out}/${rel}`);
    }

    writeCache(archive: number, file: number, data: Uint8Array, version: number, tag: string): void {
        const existing = this.cache.read(archive, file);
        const expected = version === 0 ? data : null;
        if (existing) {
            if (expected && sameBytes(existing, expected)) {
                return;
            }
            if (!expected && existing.length === data.length + 2 && sameBytes(existing.subarray(0, data.length), data) && existing[data.length] === version >> 8 && existing[data.length + 1] === (version & 0xff)) {
                return;
            }
        }

        this.cache.write(archive, file, data, version);
        this.outputs.add(tag);
    }
}
