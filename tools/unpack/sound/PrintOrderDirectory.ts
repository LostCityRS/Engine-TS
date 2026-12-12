import Environment from '#/util/Environment.js';
import fs from 'fs';

type Synth = {
    id: number;
    name: string;
};

type SynthDirectory = {
    name: string;
    parentDirectory: string | null;
    synths: Synth[];
    childDirectories: SynthDirectory[];
};

const lookup = new Map<string, string>();
function scanDirectory(dir: SynthDirectory, fullPath: string = '') {
    const current = `${fullPath}/${dir.name}`;

    for (const child of dir.childDirectories) {
        scanDirectory(child, current);
    }

    for (const synth of dir.synths) {
        lookup.set(synth.name, current);
    }
}

const tree = JSON.parse(fs.readFileSync('data/pack/synths.json', 'utf-8')) as SynthDirectory;
scanDirectory(tree);

const orderPath = `${Environment.build.srcDir}/pack/synth.order`;
const orderLines = fs.existsSync(orderPath) ? fs.readFileSync(orderPath, 'ascii').split(/\r?\n/) : [];
const order = orderLines.filter(x => x).map(x => parseInt(x));

const packPath = `${Environment.build.srcDir}/pack/synth.pack`;
const packLines = fs.existsSync(packPath) ? fs.readFileSync(packPath, 'ascii').split(/\r?\n/) : [];
const pack: string[] = [];
for (const x of packLines.filter(x => x)) {
    const [id, name] = x.split('=');
    pack[id as unknown as number] = name;
}

fs.writeFileSync('data/pack/dir2.txt', '');
for (const id of order) {
    const name = pack[id];
    if (lookup.has(name)) {
        fs.appendFileSync('data/pack/dir2.txt', `${id}=${lookup.get(name)!.substring(7)}/${name}.synth\n`);
    } else {
        fs.appendFileSync('data/pack/dir2.txt', `${id}=${name}.synth\n`);
    }
}
