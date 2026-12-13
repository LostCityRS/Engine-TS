import path from 'path';

import Packet from '#/io/Packet.js';
import { printWarning } from '#/util/Logger.js';
import { buildJag } from '#tools/pack/core/Jag.js';
import { Build } from '#tools/pack/core/Packer.js';

const TYPES = ['base', 'anim', 'model'];
const STREAMS = [
    'base_label',
    'ob_point1',
    'ob_point2',
    'ob_point3',
    'ob_point4',
    'ob_point5',
    'ob_head',
    'base_head',
    'frame_head',
    'frame_tran1',
    'frame_tran2',
    'ob_vertex1',
    'ob_vertex2',
    'frame_del',
    'base_type',
    'ob_face1',
    'ob_face2',
    'ob_face3',
    'ob_face4',
    'ob_face5',
    'ob_axis'
];

export function packModels(b: Build): void {
    const files = b.tree('models');
    const rebuild = b.anyChanged(files) || b.anyRemoved('models') || TYPES.some(type => b.isChanged(`pack/${type}.pack`) || b.isChanged(`pack/${type}.order`)) || b.outputMissing('client/models') || b.outputMissing('server/frame_del.dat');
    if (!rebuild) {
        return;
    }

    const sources = new Map(files.map(file => [path.basename(file), file]));
    const streams = new Map(STREAMS.map(name => [name, [] as Uint8Array[]]));
    const head = new Packet(new Uint8Array(6));
    const write = (name: string, data: Uint8Array) => streams.get(name)!.push(data);

    const each = (type: string, ext: string, header: string, encode: (id: number, data: Buffer) => void) => {
        const order = b
            .readText(`pack/${type}.order`)
            .split(/\r?\n/)
            .filter(x => x)
            .map(x => parseInt(x));
        const present = order.filter(id => {
            const name = b.pack(type).getById(id);
            if (!sources.has(`${name}${ext}`)) {
                printWarning(`missing ${type} ${name} (${id})`);
                return false;
            }
            return true;
        });

        head.pos = 0;
        head.p2(present.length);
        if (type !== 'model') {
            head.p2(Math.max(0, ...present));
        }
        write(header, head.data.slice(0, head.pos));

        for (const id of present) {
            encode(id, b.readBytes(sources.get(`${b.pack(type).getById(id)}${ext}`)!));
        }
    };

    each('base', '.base', 'base_head', (id, data) => {
        const types = data.readUInt16BE(data.length - 4);
        const labels = data.readUInt16BE(data.length - 2);

        head.pos = 0;
        head.p2(id);
        head.p1(types);
        write('base_head', head.data.slice(0, head.pos));
        write('base_type', data.subarray(0, types));
        write('base_label', data.subarray(types, types + labels));
    });

    const delays = new Uint8Array(b.pack('anim').max);
    each('anim', '.frame', 'frame_head', (id, data) => {
        let pos = 0;
        for (const [i, name] of ['frame_head', 'frame_tran1', 'frame_tran2', 'frame_del'].entries()) {
            const length = data.readUInt16BE(data.length - 8 + i * 2);
            if (name === 'frame_del') {
                delays[id] = data[pos];
            }
            write(name, data.subarray(pos, pos + length));
            pos += length;
        }
    });

    each('model', '.ob2', 'ob_head', (id, data) => {
        const footer = data.subarray(data.length - 18);
        const vertices = footer.readUInt16BE(0);
        const faces = footer.readUInt16BE(2);
        const [textured, info, priorities, alpha, faceLabels, vertexLabels] = footer.subarray(4, 10);

        const header = Buffer.alloc(12);
        header.writeUInt16BE(id, 0);
        header.set(footer.subarray(0, 10), 2);
        write('ob_head', header);

        let pos = 0;
        for (const [name, length] of [
            ['ob_point1', vertices],
            ['ob_vertex2', faces],
            ['ob_face3', priorities === 255 ? faces : 0],
            ['ob_face5', faceLabels === 1 ? faces : 0],
            ['ob_face2', info === 1 ? faces : 0],
            ['ob_point5', vertexLabels === 1 ? vertices : 0],
            ['ob_face4', alpha === 1 ? faces : 0],
            ['ob_vertex1', footer.readUInt16BE(16)],
            ['ob_face1', faces * 2],
            ['ob_axis', textured * 6],
            ['ob_point2', footer.readUInt16BE(10)],
            ['ob_point3', footer.readUInt16BE(12)],
            ['ob_point4', footer.readUInt16BE(14)]
        ] as [string, number][]) {
            write(name, data.subarray(pos, pos + length));
            pos += length;
        }
    });

    const jag = buildJag(
        STREAMS.map(name => ({ name: `${name}.dat`, data: Buffer.concat(streams.get(name)!) })),
        false,
        b.store,
        'models'
    );
    if (b.opts.verify && !Packet.checkcrc(jag, 0, jag.length, -2000991154)) {
        throw new Error('models checksum mismatch!\nYou can disable this safety check by setting build.verify to false in data/config/world.json');
    }

    b.writeOutput('client/models', jag, 'client');
    b.writeOutput('server/frame_del.dat', delays, 'frame');
}
