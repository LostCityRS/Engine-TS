import fs from 'fs';
import path from 'path';

export default class IdPack {
    readonly type: string;
    readonly file: string;
    byId: Map<number, string> = new Map();
    byName: Map<string, number> = new Map();
    max = 0;
    text = '';
    private free = 0;

    constructor(type: string, dir: string) {
        this.type = type;
        this.file = path.join(dir, `${type}.pack`);
    }

    get size(): number {
        return this.byId.size;
    }

    load(): this {
        this.text = fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf8') : '';
        this.parse(this.text);
        return this;
    }

    parse(text: string): void {
        this.byId = new Map();
        this.byName = new Map();
        this.max = 0;
        this.free = 0;

        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.length === 0 || !/^\d+=/.test(line)) {
                continue;
            }

            const parts = line.split('=');
            if (parts[1].length === 0) {
                throw new Error(`Pack file has an empty name ${this.file}:${i + 1}`);
            }

            this.register(parseInt(parts[0]), parts[1]);
        }
    }

    register(id: number, name: string): void {
        this.byId.set(id, name);
        this.byName.set(name, id);
        if (id + 1 > this.max) {
            this.max = id + 1;
        }
    }

    clear(): void {
        this.byId.clear();
        this.byName.clear();
        this.max = 0;
        this.free = 0;
    }

    add(name: string): number {
        while (this.byId.has(this.free)) {
            this.free++;
        }
        this.register(this.free, name);
        return this.free;
    }

    rename(from: string, to: string): number {
        const id = this.byName.get(from)!;
        this.byName.delete(from);
        this.register(id, to);
        return id;
    }

    delete(name: string): void {
        const id = this.byName.get(name);
        if (id === undefined) {
            return;
        }
        this.byName.delete(name);
        this.byId.delete(id);
        this.free = Math.min(this.free, id);
    }

    getById(id: number): string {
        return this.byId.get(id) ?? '';
    }

    getByName(name: string): number {
        return this.byName.get(name) ?? -1;
    }

    has(name: string): boolean {
        return this.byName.has(name);
    }

    serialize(): string {
        return (
            Array.from(this.byId.entries())
                .sort((a, b) => a[0] - b[0])
                .map(([id, name]) => `${id}=${name}`)
                .join('\n') + '\n'
        );
    }

    save(): boolean {
        const text = this.serialize();
        if (text === this.text) {
            return false;
        }

        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        fs.writeFileSync(this.file, text);
        this.text = text;
        return true;
    }
}
