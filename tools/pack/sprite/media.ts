import fs from 'fs';
import path from 'path';

import { Jimp } from 'jimp';

import { listFilesExt } from '#tools/pack/Parse.js';
import Environment from '#/util/Environment.js';
import Jagfile from '#/io/Jagfile.js';
import Packet from '#/io/Packet.js';
import { convertImage, generatePalette } from '#tools/pack/PixPack.js';
import { shouldBuildFile, shouldBuildFileAny } from '#tools/pack/PackFile.js';

export const BACK_PIECES = [
    ['backbase1', 0, 471, 501, 61],
    ['backbase2', 501, 492, 288, 40],
    ['backhmid1', 520, 165, 269, 66],
    ['backhmid2', 0, 345, 562, 30],
    ['backleft1', 0, 11, 8, 334],
    ['backleft2', 0, 375, 22, 96],
    ['backright1', 729, 5, 60, 166],
    ['backright2', 752, 231, 37, 261],
    ['backtop1', 0, 0, 561, 11],
    ['backtop2', 561, 0, 228, 5],
    ['backvmid1', 520, 11, 41, 154],
    ['backvmid2', 520, 231, 42, 114],
    ['backvmid3', 501, 375, 61, 117]
] as const;

const MEDIA_ORDER = [
    ...BACK_PIECES.map(([name]) => name),
    'mapback',
    'chatback',
    'invback',
    'magicon',
    'magicoff',
    'prayeron',
    'prayeroff',
    'prayerglow',
    'wornicons',
    'sideicons',
    'compass',
    'miscgraphics',
    'miscgraphics2',
    'miscgraphics3',
    'staticons',
    'staticons2',
    'combaticons',
    'combaticons2',
    'combaticons3',
    'combatboxes',
    'tradebacking',
    'headicons',
    'hitmarks',
    'cross',
    'mapdots',
    'sworddecor',
    'redstone1',
    'redstone2',
    'redstone3',
    'leftarrow',
    'rightarrow',
    'steelborder',
    'steelborder2',
    'scrollbar',
    'mapscene',
    'mapfunction',
    'magicon2',
    'magicoff2',
    'gnomeball_buttons',
    'mapflag'
];

const JAG_ORDER = [
    'combatboxes',
    'staticons',
    'gnomeball_buttons',
    'miscgraphics2',
    'miscgraphics3',
    'backleft1',
    'backleft2',
    'tradebacking',
    'steelborder',
    'prayeron',
    'mapflag',
    'compass',
    'mapback',
    'headicons',
    'mapscene',
    'staticons2',
    'cross',
    'magicoff',
    'magicon2',
    'miscgraphics',
    'index',
    'magicon',
    'combaticons',
    'mapdots',
    'backtop1',
    'backtop2',
    'chatback',
    'backbase1',
    'backbase2',
    'hitmarks',
    'sideicons',
    'scrollbar',
    'prayerglow',
    'redstone1',
    'redstone2',
    'redstone3',
    'backhmid1',
    'backhmid2',
    'combaticons2',
    'combaticons3',
    'backvmid1',
    'backvmid2',
    'backvmid3',
    'wornicons',
    'sworddecor',
    'invback',
    'leftarrow',
    'magicoff2',
    'mapfunction',
    'prayeroff',
    'steelborder2',
    'rightarrow',
    'backright1',
    'backright2'
];

export async function packClientMedia() {
    const rebuild = shouldBuildFileAny(`${Environment.build.srcDir}/sprites`, 'data/pack/client/media') || shouldBuildFileAny('tools/pack/sprite', 'data/pack/client/media') || shouldBuildFile('tools/pack/PixPack.ts', 'data/pack/client/media');

    if (!rebuild && fs.existsSync('data/pack/client/media')) {
        return;
    }

    if (rebuild) {
        const index = Packet.alloc(3);

        const sprites = new Map(
            listFilesExt(`${Environment.build.srcDir}/sprites`, '.png')
                .filter(file => path.basename(file) !== 'back.png')
                .map(file => [path.basename(file, path.extname(file)), file])
        );

        const all = new Map();
        const back = await Jimp.read(`${Environment.build.srcDir}/sprites/back.png`);
        let backColors = generatePalette(back);
        if (backColors.length > 255) {
            back.quantize({ colors: 255 });
            backColors = generatePalette(back);
        }
        for (const name of MEDIA_ORDER) {
            const piece = BACK_PIECES.find(([pieceName]) => pieceName === name);
            if (piece) {
                const [, x, y, w, h] = piece;
                const image = back.clone();
                image.crop({ x, y, w, h });
                all.set(name, await convertImage(index, `${Environment.build.srcDir}/sprites`, name, image, backColors));
            } else if (sprites.has(name)) {
                all.set(name, await convertImage(index, `${Environment.build.srcDir}/sprites`, name));
                sprites.delete(name);
            }
        }
        for (const [name] of sprites) {
            all.set(name, await convertImage(index, `${Environment.build.srcDir}/sprites`, name));
        }

        const media = Jagfile.new();
        for (const name of JAG_ORDER) {
            media.write(`${name}.dat`, name === 'index' ? index : all.get(name));
        }
        media.save('data/pack/client/media');
    }

    const packed = fs.readFileSync('data/pack/client/media');
    if (Environment.build.verify && !Packet.checkcrc(packed, 0, packed.length, -343404987)) {
        throw new Error('media checksum mismatch!\nYou can disable this safety check by setting BUILD_VERIFY=false');
    }
}
