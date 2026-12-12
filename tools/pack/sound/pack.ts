import fs from 'fs';
import path from 'path';

import Packet from '#/io/Packet.js';
import Jagfile from '#/io/Jagfile.js';
import { listFilesExt } from '#tools/pack/Parse.js';
import Environment from '#/util/Environment.js';
import { loadOrder } from '#tools/pack/NameMap.js';
import { SynthPack, shouldBuildFile, shouldBuildFileAny } from '#tools/pack/PackFile.js';

export function packClientSound() {
    const rebuild =
        shouldBuildFileAny(`${Environment.build.srcDir}/synth`, 'data/pack/client/sounds') ||
        shouldBuildFile(`${Environment.build.srcDir}/pack/synth.order`, 'data/pack/client/sounds') ||
        shouldBuildFile(`${Environment.build.srcDir}/pack/synth.pack`, 'data/pack/client/sounds') ||
        shouldBuildFileAny('tools/pack/sound', 'data/pack/client/sounds');

    if (!rebuild && fs.existsSync('data/pack/client/sounds')) {
        return;
    }

    if (rebuild) {
        const order = loadOrder(`${Environment.build.srcDir}/pack/synth.order`);
        const files = listFilesExt(`${Environment.build.srcDir}/synth`, '.synth');

        const nameToFile = new Map();
        for (const file of files) {
            const name = path.basename(file, path.extname(file));
            const id = SynthPack.getByName(name);
            if (id === -1) {
                continue;
            }

            nameToFile.set(name, file);
        }

        const jag = Jagfile.new();

        const out = Packet.alloc(5);
        for (const id of order) {
            const name = SynthPack.getById(id);
            if (!name) {
                continue;
            }

            const file = nameToFile.get(name);
            if (!file) {
                continue;
            }

            out.p2(id);
            const data = fs.readFileSync(file);
            out.pdata(data, 0, data.length);
        }
        out.p2(-1);

        jag.write('sounds.dat', out);
        jag.save('data/pack/client/sounds');
        out.release();
    }

    const packed = fs.readFileSync('data/pack/client/sounds');
    if (Environment.build.verify && !Packet.checkcrc(packed, 0, packed.length, -1532605973)) {
        throw new Error('sounds checksum mismatch!\nYou can disable this safety check by setting BUILD_VERIFY=false');
    }
}
