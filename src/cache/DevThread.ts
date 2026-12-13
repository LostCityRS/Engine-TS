import fs from 'fs';
import path from 'path';
import { parentPort } from 'worker_threads';

import Environment from '#/util/Environment.js';
import Packer from '#tools/pack/core/Packer.js';

const src = Environment.build.srcDir;

const packer = new Packer({
    src,
    out: 'data/pack',
    verify: Environment.build.verify,
    verifyFolder: Environment.build.verifyFolder,
    verifyPack: Environment.build.verifyPack
});

let pending = new Set<string>();
let fullCheck = false;
let timer: NodeJS.Timeout | null = null;
let active = false;

function schedule(delay: number): void {
    if (active) {
        return;
    }

    if (timer) {
        clearTimeout(timer);
    }
    timer = setTimeout(run, delay);
}

async function run(): Promise<void> {
    timer = null;
    active = true;

    const hints = pending;
    const full = fullCheck;
    pending = new Set();
    fullCheck = false;

    const announce = full || Array.from(hints).some(file => !file.startsWith('pack/'));
    if (announce) {
        parentPort?.postMessage({ type: 'dev_progress', broadcast: 'Packing changes' });
    }

    try {
        const start = performance.now();
        const { changed, maps } = await packer.build(full ? null : hints);
        const time = `${(performance.now() - start).toFixed(0)}ms`;
        if (changed.size > 0 || maps.size > 0) {
            const text = `Packed in ${time} (${[...changed, ...(maps.size ? [`${maps.size} maps`] : [])].join(', ')})`;
            parentPort?.postMessage({ type: 'dev_progress', ...(announce ? { broadcast: text } : { text }) });
            parentPort?.postMessage({ type: 'dev_reload', changed: Array.from(changed), maps: Array.from(maps) });
        } else if (announce) {
            parentPort?.postMessage({ type: 'dev_progress', broadcast: `No changes found in ${time}` });
        }
    } catch (err) {
        parentPort?.postMessage({ type: 'dev_failure', error: err instanceof Error ? err.message : String(err) });
    }

    active = false;
    if (pending.size > 0 || fullCheck) {
        schedule(100);
    }
}

fs.watch(src, { recursive: true }, (_event, filename) => {
    if (!filename) {
        fullCheck = true;
        schedule(100);
        return;
    }

    const rel = filename.toString().split(path.sep).join('/');
    if (rel.startsWith('.') || rel.includes('/.')) {
        return;
    }

    pending.add(rel);
    schedule(100);
});

parentPort?.on('message', msg => {
    if (msg.type === 'world_rebuild') {
        fullCheck = true;
        schedule(0);
    }
});
