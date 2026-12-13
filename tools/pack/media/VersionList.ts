import { printWarning } from '#/util/Logger.js';
import { buildJag } from '#tools/pack/core/Jag.js';
import { Build } from '#tools/pack/core/Packer.js';
import { collectModelFlags } from '#tools/pack/media/ModelFlags.js';
import { animFrames, loadCrcs } from '#tools/pack/media/Ondemand.js';

export function packVersionList(b: Build, mapsChanged: boolean): void {
    const inputs = ['client', 'ondemand', 'npc', 'idk', 'loc', 'obj', 'spotanim', 'interface', 'enum', 'param', 'struct'];
    const rebuild =
        b.fresh ||
        mapsChanged ||
        b.flagsChanged ||
        inputs.some(tag => b.outputs.has(tag)) ||
        b.isChanged('maps/free2play.csv') ||
        ['model', 'anim', 'animset', 'map', 'midi'].some(type => b.isChanged(`pack/${type}.pack`)) ||
        b.outputMissing('client/versionlist');
    if (!rebuild && b.cache.has(0, 5)) {
        return;
    }

    const models = b.pack('model');
    const modelCrcs = loadCrcs(b, 1);
    const flags = collectModelFlags(b);
    const referenced = flags.some(bits => bits > 0);

    const modelVersion = Buffer.alloc(models.max * 2);
    const modelCrc = Buffer.alloc(models.max * 4);
    const modelIndex = Buffer.alloc(models.max);
    for (let id = 0; id < models.max; id++) {
        const crc = modelCrcs.get(id);
        if (crc === undefined) {
            if (referenced && flags[id] > 0) {
                printWarning(`missing model ${models.getById(id)} (${id})`);
            }
            continue;
        }
        modelVersion.writeUInt16BE(1, id * 2);
        modelCrc.writeInt32BE(crc, id * 4);
        modelIndex[id] = flags[id];
    }

    const animsets = b.pack('animset');
    const animCrcs = loadCrcs(b, 2);
    const anims = b.pack('anim');
    const animVersion = Buffer.alloc(animsets.max * 2);
    const animCrc = Buffer.alloc(animsets.max * 4);
    const frameBase = new Uint16Array(anims.max);
    for (let id = 0; id < animsets.max; id++) {
        const crc = animCrcs.get(id);
        if (crc === undefined) {
            continue;
        }
        animVersion.writeUInt16BE(1, id * 2);
        animCrc.writeInt32BE(crc, id * 4);
        for (const frame of animFrames(b, animsets.getById(id))) {
            frameBase[frame] = id + 1;
        }
    }
    const animIndex = Buffer.alloc(anims.max * 2);
    for (let id = 0; id < anims.max; id++) {
        animIndex.writeUInt16BE(frameBase[id], id * 2);
    }

    const midis = b.pack('midi');
    const midiCrcs = loadCrcs(b, 3);
    const midiVersion = Buffer.alloc(midis.max * 2);
    const midiCrc = Buffer.alloc(midis.max * 4);
    const midiIndex = Buffer.alloc(midis.max);
    for (let id = 0; id < midis.max; id++) {
        const crc = midiCrcs.get(id);
        if (crc === undefined) {
            continue;
        }
        midiVersion.writeUInt16BE(1, id * 2);
        midiCrc.writeInt32BE(crc, id * 4);
        midiIndex[id] = b.exists(`jingles/${midis.getById(id)}.mid`) ? 1 : 0;
    }

    const maps = b.pack('map');
    const mapCrcs = loadCrcs(b, 4);
    const mapVersion = Buffer.alloc(maps.max * 2);
    const mapCrc = Buffer.alloc(maps.max * 4);
    for (let id = 0; id < maps.max; id++) {
        const crc = mapCrcs.get(id);
        if (crc === undefined) {
            continue;
        }
        mapVersion.writeUInt16BE(1, id * 2);
        mapCrc.writeInt32BE(crc, id * 4);
    }

    const prefetch = new Set<number>();
    for (const line of b.readText('maps/free2play.csv').split(/\r?\n/)) {
        if (line.startsWith('//') || !line.length) {
            continue;
        }
        const [, mx, mz] = line.split('_').map(Number);
        prefetch.add((mx << 8) | mz);
    }

    const regions: number[] = [];
    for (let mapX = 0; mapX < 100; mapX++) {
        for (let mapZ = 0; mapZ < 255; mapZ++) {
            if (maps.getByName(`m${mapX}_${mapZ}`) !== -1) {
                regions.push((mapX << 8) | mapZ);
            }
        }
    }
    const mapIndex = Buffer.alloc(regions.length * 7);
    for (let i = 0; i < regions.length; i++) {
        const region = regions[i];
        const xz = `${region >> 8}_${region & 0xff}`;
        mapIndex.writeUInt16BE(region, i * 7);
        mapIndex.writeUInt16BE(maps.getByName(`m${xz}`) & 0xffff, i * 7 + 2);
        mapIndex.writeUInt16BE(maps.getByName(`l${xz}`) & 0xffff, i * 7 + 4);
        mapIndex[i * 7 + 6] = prefetch.has(region) ? 1 : 0;
    }

    const jag = buildJag(
        [
            { name: 'model_version', data: modelVersion },
            { name: 'model_crc', data: modelCrc },
            { name: 'model_index', data: modelIndex },
            { name: 'anim_version', data: animVersion },
            { name: 'anim_crc', data: animCrc },
            { name: 'anim_index', data: animIndex },
            { name: 'midi_version', data: midiVersion },
            { name: 'midi_crc', data: midiCrc },
            { name: 'midi_index', data: midiIndex },
            { name: 'map_version', data: mapVersion },
            { name: 'map_crc', data: mapCrc },
            { name: 'map_index', data: mapIndex }
        ],
        true,
        b.store,
        'versionlist'
    );

    b.writeOutput('client/versionlist', jag, 'client');
    b.writeCache(0, 5, jag, 0, 'client');
}
