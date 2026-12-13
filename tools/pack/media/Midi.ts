import path from 'path';

import BZip2 from '#/io/BZip2.js';
import { Build } from '#tools/pack/core/Packer.js';

export function packMidi(b: Build): void {
    for (const root of ['jingles', 'songs']) {
        for (const file of b.files(root, '.mid')) {
            const out = `client/${root}/${path.basename(file)}`;
            if (b.isChanged(file) || b.outputMissing(out)) {
                b.writeOutput(out, BZip2.compress(b.readBytes(file), true), 'preload');
            }
        }

        for (const file of b.removed) {
            if (file.startsWith(`${root}/`) && file.endsWith('.mid') && !b.files(root, '.mid').some(other => path.basename(other) === path.basename(file))) {
                b.deleteOutput(`client/${root}/${path.basename(file)}`, 'preload');
            }
        }
    }
}
