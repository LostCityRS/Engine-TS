import fs from 'fs';
import path from 'path';

import BZip2 from '#/io/BZip2.js';
import Environment from '#/util/Environment.js';
import { listFilesExt } from '#tools/pack/Parse.js';
import { shouldBuild } from '#tools/pack/PackFile.js';

export function packClientMidi() {
    for (const dir of ['jingles', 'songs']) {
        if (!shouldBuild(`${Environment.build.srcDir}/${dir}`, '.mid', `data/pack/client/${dir}`)) {
            continue;
        }

        fs.mkdirSync(`data/pack/client/${dir}`, { recursive: true });
        for (const file of listFilesExt(`${Environment.build.srcDir}/${dir}`, '.mid')) {
            fs.writeFileSync(`data/pack/client/${dir}/${path.basename(file)}`, BZip2.compress(fs.readFileSync(file), true));
        }
    }
}
