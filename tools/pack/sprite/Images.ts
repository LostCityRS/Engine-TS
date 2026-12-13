import path from 'path';

import { Jimp } from 'jimp';
import type { Bitmap, JimpInstance } from 'jimp';

import Packet from '#/io/Packet.js';
import { BinReader, BinWriter } from '#tools/pack/core/Bin.js';
import { buildJag, JagEntry } from '#tools/pack/core/Jag.js';
import { Build } from '#tools/pack/core/Packer.js';

type Image = { bitmap: Bitmap };
export type Converted = { index: Uint8Array; data: Uint8Array };

export const BACK_PIECES = [
    ['backbase1', 0, 453, 496, 50],
    ['backbase2', 496, 466, 269, 37],
    ['backhmid1', 516, 160, 249, 45],
    ['backhmid2', 0, 338, 553, 19],
    ['backleft1', 0, 4, 4, 334],
    ['backleft2', 0, 357, 17, 96],
    ['backright1', 722, 4, 43, 156],
    ['backright2', 743, 205, 22, 261],
    ['backtop1', 0, 0, 765, 4],
    ['backvmid1', 516, 4, 34, 156],
    ['backvmid2', 516, 205, 37, 133],
    ['backvmid3', 496, 357, 57, 109]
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
    'mapmarker',
    'mod_icons',
    'mapedge'
];

const MEDIA_JAG_ORDER = [
    'combatboxes.dat',
    'staticons.dat',
    'gnomeball_buttons.dat',
    'miscgraphics2.dat',
    'miscgraphics3.dat',
    'backleft1.dat',
    'backleft2.dat',
    'tradebacking.dat',
    'steelborder.dat',
    'prayeron.dat',
    'compass.dat',
    'mapback.dat',
    'headicons.dat',
    'mapscene.dat',
    'staticons2.dat',
    'cross.dat',
    'mapedge.dat',
    'magicoff.dat',
    'mod_icons.dat',
    'magicon2.dat',
    'miscgraphics.dat',
    'index.dat',
    'magicon.dat',
    'combaticons.dat',
    'mapdots.dat',
    'backtop1.dat',
    'chatback.dat',
    'backbase1.dat',
    'backbase2.dat',
    'hitmarks.dat',
    'sideicons.dat',
    'scrollbar.dat',
    'prayerglow.dat',
    'redstone1.dat',
    'redstone2.dat',
    'redstone3.dat',
    'backhmid1.dat',
    'backhmid2.dat',
    'combaticons2.dat',
    'combaticons3.dat',
    'backvmid1.dat',
    'backvmid2.dat',
    'backvmid3.dat',
    'wornicons.dat',
    'sworddecor.dat',
    'invback.dat',
    'leftarrow.dat',
    'magicoff2.dat',
    'mapfunction.dat',
    'mapmarker.dat',
    'prayeroff.dat',
    'steelborder2.dat',
    'rightarrow.dat',
    'backright1.dat',
    'backright2.dat'
];

const TITLE_JAG_ORDER = ['p11.dat', 'p12.dat', 'titlebox.dat', 'title.dat', 'runes.dat', 'q8.dat', 'index.dat', 'titlebutton.dat', 'logo.dat', 'b12.dat'];

function pixelOrder(img: Image, left: number, top: number, width: number, height: number): number {
    let rowTransitions = 0;
    let columnTransitions = 0;
    let previousRow = -1;
    let previousColumn = -1;
    const data = img.bitmap.data;

    for (let i = 0; i < width * height; i++) {
        const rowPos = (left + (i % width) + (top + Math.floor(i / width)) * img.bitmap.width) * 4;
        const columnPos = (left + Math.floor(i / height) + (top + (i % height)) * img.bitmap.width) * 4;
        const row = (data[rowPos] << 16) | (data[rowPos + 1] << 8) | data[rowPos + 2];
        const column = (data[columnPos] << 16) | (data[columnPos + 1] << 8) | data[columnPos + 2];

        if (i > 0) {
            rowTransitions += row !== previousRow ? 1 : 0;
            columnTransitions += column !== previousColumn ? 1 : 0;
        }
        previousRow = row;
        previousColumn = column;
    }

    return columnTransitions < rowTransitions ? 1 : 0;
}

function pixelBounds(img: Image) {
    let left = img.bitmap.width;
    let top = img.bitmap.height;
    let right = -1;
    let bottom = -1;
    const data = img.bitmap.data;

    for (let y = 0; y < img.bitmap.height; y++) {
        for (let x = 0; x < img.bitmap.width; x++) {
            const pos = (x + y * img.bitmap.width) * 4;
            if (data[pos] === 0xff && data[pos + 1] === 0 && data[pos + 2] === 0xff) {
                continue;
            }

            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = Math.max(bottom, y);
        }
    }

    return right === -1 ? { left: 0, top: 0, width: img.bitmap.width, height: img.bitmap.height } : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function writeImage(img: Image, data: Packet, index: Packet, colors: Map<number, number>): void {
    const { left, top, width, height } = pixelBounds(img);
    const order = pixelOrder(img, left, top, width, height);
    const pixels = img.bitmap.data;

    index.p1(left);
    index.p1(top);
    index.p2(width);
    index.p2(height);
    index.p1(order);

    const outer = order === 1 ? width : height;
    const inner = order === 1 ? height : width;
    for (let a = 0; a < outer; a++) {
        for (let b = 0; b < inner; b++) {
            const x = order === 1 ? a : b;
            const y = order === 1 ? b : a;
            const pos = (x + left + (y + top) * img.bitmap.width) * 4;
            const rgb = ((pixels[pos] << 16) | (pixels[pos + 1] << 8) | pixels[pos + 2]) >>> 0;
            data.p1(colors.get(rgb) ?? -1);
        }
    }
}

export function generatePalette(img: Image): number[] {
    const colors = [0xff00ff];
    const seen = new Set(colors);
    const data = img.bitmap.data;

    for (let j = 0; j < img.bitmap.width * img.bitmap.height; j++) {
        const pos = j * 4;
        const rgb = ((data[pos] << 16) | (data[pos + 1] << 8) | data[pos + 2]) >>> 0;
        if (!seen.has(rgb)) {
            seen.add(rgb);
            colors.push(rgb);
        }
    }

    return colors;
}

async function convert(b: Build, dir: string, name: string, source?: Image, palette?: number[]): Promise<Converted> {
    const data = Packet.alloc(4);
    const index = Packet.alloc(3);

    try {
        const img = source ?? (await Jimp.read(`${b.src}/${dir}/${name}.png`));
        let tileX = img.bitmap.width;
        let tileY = img.bitmap.height;

        const metadata = `${dir}/meta/${name}.opt`;
        if (b.exists(metadata)) {
            [tileX, tileY] = b.readText(metadata).split(/\r?\n/, 1)[0].trim().split('x').map(Number);
        }

        if (!Number.isInteger(tileX) || !Number.isInteger(tileY) || img.bitmap.width % tileX !== 0 || img.bitmap.height % tileY !== 0) {
            throw new Error(`Invalid image metadata: ${b.src}/${metadata}`);
        }

        index.p2(tileX);
        index.p2(tileY);

        let colors = palette ?? generatePalette(img);
        if (!palette && colors.length > 255) {
            (img as JimpInstance).quantize({ colors: 255 });
            colors = generatePalette(img);
        }

        index.p1(colors.length);
        for (let j = 1; j < colors.length; j++) {
            index.p3(colors[j]);
        }

        const lookup = new Map<number, number>();
        for (let j = colors.length - 1; j >= 0; j--) {
            lookup.set(colors[j], j);
        }

        if (tileX !== img.bitmap.width || tileY !== img.bitmap.height) {
            for (let y = 0; y < img.bitmap.height / tileY; y++) {
                for (let x = 0; x < img.bitmap.width / tileX; x++) {
                    const tile = (img as JimpInstance).clone().crop({ x: x * tileX, y: y * tileY, w: tileX, h: tileY });
                    writeImage(tile, data, index, lookup);
                }
            }
        } else {
            writeImage(img, data, index, lookup);
        }

        return { index: index.data.slice(0, index.pos), data: data.data.slice(0, data.pos) };
    } finally {
        data.release();
        index.release();
    }
}

function stale(b: Build, files: string[]): boolean {
    for (const file of files) {
        if (b.isChanged(file) || b.removed.has(file)) {
            return true;
        }
    }
    return false;
}

function encodeConverted(c: Converted): Uint8Array {
    const out = new BinWriter(c.index.length + c.data.length + 8);
    out.bytes(c.index);
    out.bytes(c.data);
    return out.done();
}

export async function image(b: Build, dir: string, name: string): Promise<Converted> {
    const key = `img/${dir}/${name}`;
    const cached = b.store.get(key);
    if (cached && !stale(b, [`${dir}/${name}.png`, `${dir}/meta/${name}.opt`])) {
        const r = new BinReader(cached);
        return { index: r.bytes()!, data: r.bytes()! };
    }

    const converted = await convert(b, dir, name);
    b.store.put(key, encodeConverted(converted));
    return converted;
}

async function backPieces(b: Build): Promise<Map<string, Converted>> {
    const pieces = new Map<string, Converted>();
    const backStale = stale(b, ['sprites/back.png']);
    let back: JimpInstance | null = null;
    let backColors: number[] = [];

    for (const [name, x, y, w, h] of BACK_PIECES) {
        const key = `img/back/${name}`;
        const cached = b.store.get(key);
        if (cached && !backStale && !stale(b, [`sprites/meta/${name}.opt`])) {
            const r = new BinReader(cached);
            pieces.set(name, { index: r.bytes()!, data: r.bytes()! });
            continue;
        }

        if (!back) {
            back = (await Jimp.read(`${b.src}/sprites/back.png`)) as JimpInstance;
            backColors = generatePalette(back);
            if (backColors.length > 255) {
                back.quantize({ colors: 255 });
                backColors = generatePalette(back);
            }
        }

        const piece = back.clone();
        piece.crop({ x, y, w, h });
        const converted = await convert(b, 'sprites', name, piece, backColors);
        b.store.put(key, encodeConverted(converted));
        pieces.set(name, converted);
    }

    return pieces;
}

export function spriteJag(entries: [string, Converted | Uint8Array][], compressWhole: boolean, b: Build, cacheKey: string, trailing: JagEntry[] = [], jagOrder: string[] | null = null): Uint8Array {
    let indexSize = 0;
    for (const [, c] of entries) {
        if (!(c instanceof Uint8Array)) {
            indexSize += c.index.length;
        }
    }

    const index = Buffer.allocUnsafe(indexSize);
    let indexPos = 0;
    const files: JagEntry[] = [];
    for (const [name, c] of entries) {
        if (c instanceof Uint8Array) {
            files.push({ name, data: c });
            continue;
        }

        const data = Buffer.allocUnsafe(2 + c.data.length);
        data.writeUInt16BE(indexPos, 0);
        data.set(c.data, 2);
        index.set(c.index, indexPos);
        indexPos += c.index.length;
        files.push({ name, data });
    }

    files.push({ name: 'index.dat', data: index }, ...trailing);
    if (jagOrder) {
        files.sort((a, b) => jagOrder.indexOf(a.name) - jagOrder.indexOf(b.name));
    }
    return buildJag(files, compressWhole, b.store, cacheKey);
}

function writeClient(b: Build, archive: number, file: string, jag: Uint8Array, crc: number): void {
    if (b.opts.verify && !Packet.checkcrc(jag, 0, jag.length, crc)) {
        throw new Error(`${file} checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json`);
    }

    b.writeOutput(`client/${file}`, jag, 'client');
    b.writeCache(0, archive, jag, 0, 'client');
}

export async function packTitle(b: Build): Promise<void> {
    const sources = [...b.tree('title'), ...b.tree('fonts'), 'binary/title.jpg'];
    if (!stale(b, sources) && !b.anyRemoved('title') && !b.anyRemoved('fonts') && !b.outputMissing('client/title') && b.cache.has(0, 1)) {
        return;
    }

    const entries: [string, Converted | Uint8Array][] = [];
    for (const name of ['p11', 'p12', 'b12', 'q8']) {
        entries.push([`${name}.dat`, await image(b, 'fonts', name)]);
    }
    entries.push(['logo.dat', await image(b, 'title', 'logo')]);
    entries.push(['title.dat', b.readBytes('binary/title.jpg')]);
    for (const name of ['titlebox', 'titlebutton', 'runes']) {
        entries.push([`${name}.dat`, await image(b, 'title', name)]);
    }

    writeClient(b, 1, 'title', spriteJag(entries, false, b, 'title', [], TITLE_JAG_ORDER), 126707642);
}

export async function packMedia(b: Build): Promise<void> {
    const sprites = b.files('sprites', '.png').filter(file => path.basename(file) !== 'back.png');
    if (!stale(b, b.tree('sprites')) && !b.anyRemoved('sprites') && !b.outputMissing('client/media') && b.cache.has(0, 4)) {
        return;
    }

    const remaining = new Map(sprites.map(file => [path.basename(file, path.extname(file)), file]));
    const pieces = await backPieces(b);
    const entries: [string, Converted | Uint8Array][] = [];

    for (const name of MEDIA_ORDER) {
        const piece = pieces.get(name);
        if (piece) {
            entries.push([`${name}.dat`, piece]);
        } else if (remaining.has(name)) {
            entries.push([`${name}.dat`, await image(b, 'sprites', name)]);
            remaining.delete(name);
        }
    }
    for (const name of remaining.keys()) {
        entries.push([`${name}.dat`, await image(b, 'sprites', name)]);
    }

    writeClient(b, 4, 'media', spriteJag(entries, false, b, 'media', [], MEDIA_JAG_ORDER), 353992155);
}

export async function packTextures(b: Build): Promise<void> {
    if (!stale(b, [...b.tree('textures'), 'pack/texture.pack']) && !b.anyRemoved('textures') && !b.outputMissing('client/textures') && b.cache.has(0, 6)) {
        return;
    }

    const pack = b.pack('texture');
    for (const file of b.files('textures', '.png')) {
        if (path.basename(path.dirname(file)) === 'meta') {
            continue;
        }

        const name = path.basename(file, '.png');
        if (!pack.has(name)) {
            throw new Error(`texture: ${name} is missing an ID line, you may need to edit ${b.src}/pack/texture.pack`);
        }
    }

    if (b.opts.verifyPack) {
        for (const name of pack.byName.keys()) {
            if (!b.exists(`textures/${name}.png`)) {
                throw new Error(`texture: ${name} was not found on your disk, you may need to edit ${b.src}/pack/texture.pack`);
            }
        }
    }

    const entries: [string, Converted | Uint8Array][] = [];
    for (let id = 0; id < 50; id++) {
        entries.push([`${id}.dat`, await image(b, 'textures', pack.getById(id))]);
    }

    writeClient(b, 6, 'textures', spriteJag(entries, false, b, 'textures', [], [...Array.from({ length: 10 }, (_, id) => `${id}.dat`), 'index.dat', ...Array.from({ length: 40 }, (_, id) => `${id + 10}.dat`)]), -1885459577);
}
