import Environment from '#/util/Environment.js';
import { printError, printInfo } from '#/util/Logger.js';
import Packer from '#tools/pack/core/Packer.js';

const outArg = process.argv.indexOf('--out');
const out = outArg !== -1 ? process.argv[outArg + 1] : 'data/pack';
if (!out) {
    printError('--out is missing a directory');
    process.exit(1);
}

const packer = new Packer({
    src: Environment.build.srcDir,
    out,
    verify: Environment.build.verify,
    verifyFolder: Environment.build.verifyFolder,
    verifyPack: Environment.build.verifyPack,
    log: printInfo
});

try {
    const start = performance.now();
    const { changed } = await packer.build();
    printInfo(`Packed in ${(performance.now() - start).toFixed(0)}ms${changed.size ? ` (${Array.from(changed).join(', ')})` : ''}`);
} catch (err) {
    if (err instanceof Error) {
        printError(err);
    }
    process.exit(1);
}
