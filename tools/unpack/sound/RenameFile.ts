import fs from 'fs';

import Environment from '#/util/Environment.js';
import IdPack from '#tools/pack/core/IdPack.js';

const SynthPack = new IdPack('synth', `${Environment.build.srcDir}/pack`).load();

const args = process.argv.slice(2);
if (args.length < 2) {
    process.exit(1);
}

const id = parseInt(args[0]);
const dst = args[1];

const src = SynthPack.getById(id);
if (src.length === 0) {
    process.exit(1);
}

if (fs.existsSync(`${Environment.build.srcDir}/synth/${dst}.synth`)) {
    process.exit(1);
}

fs.renameSync(`${Environment.build.srcDir}/synth/${src}.synth`, `${Environment.build.srcDir}/synth/${dst}.synth`);

SynthPack.register(id, dst);
SynthPack.save();
