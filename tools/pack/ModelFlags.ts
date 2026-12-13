import fs from 'fs';

import EnumType from '#/cache/config/EnumType.js';
import LocType from '#/cache/config/LocType.js';
import NpcType from '#/cache/config/NpcType.js';
import ParamType from '#/cache/config/ParamType.js';
import ScriptVarType from '#/cache/config/ScriptVarType.js';
import StructType from '#/cache/config/StructType.js';
import Environment from '#/util/Environment.js';
import { printWarning } from '#/util/Logger.js';
import Packet from '#/io/Packet.js';
import { packInterface } from '#tools/pack/interface/PackShared.js';
import { packIdkConfigs, parseIdkConfig } from '#tools/pack/config/IdkConfig.js';
import { packObjConfigs, parseObjConfig } from '#tools/pack/config/ObjConfig.js';
import { loadConstants, readConfigs, readDirTree, shouldBuildConfigOutput } from '#tools/pack/config/PackShared.js';
import { packSpotAnimConfigs, parseSpotAnimConfig } from '#tools/pack/config/SpotAnimConfig.js';
import { MapPack, ModelPack, shouldBuild, shouldBuildFileAny, shouldBuildFileList } from '#tools/pack/PackFile.js';
import { writeFileIfChanged } from '#tools/pack/FsCache.js';

const MODEL_FLAG_CACHE_DIR = 'data/pack/.cache/model_flags';
const MODEL_FLAG_GROUPS = ['idk', 'obj', 'spotanim', 'interface', 'map', 'script'] as const;
const SCRIPT_REFERENCES_PATH = 'data/pack/.cache/script_references.json';
const TUTORIAL_MAPS = ['m47_48', 'm48_48', 'm49_48', 'm48_148'];

type ModelFlagGroup = (typeof MODEL_FLAG_GROUPS)[number];

function releasePacket(packet: Packet) {
    packet.release();
}

function discardPackedData(dat: Packet, idx: Packet) {
    dat.release();
    idx.release();
}

function getModelFlagCachePath(group: ModelFlagGroup) {
    return `${MODEL_FLAG_CACHE_DIR}/${group}.bin`;
}

function clearModelFlags(modelFlags: number[]) {
    for (let i = 0; i < ModelPack.max; i++) {
        modelFlags[i] = 0;
    }
}

function allocModelFlags() {
    return new Uint8Array(ModelPack.max);
}

function loadModelFlagContribution(group: ModelFlagGroup): Uint8Array | null {
    const path = getModelFlagCachePath(group);
    if (!fs.existsSync(path)) {
        return null;
    }

    const data = fs.readFileSync(path);
    if (data.length !== ModelPack.max) {
        return null;
    }

    return new Uint8Array(data);
}

function saveModelFlagContribution(group: ModelFlagGroup, contribution: Uint8Array) {
    writeFileIfChanged(getModelFlagCachePath(group), contribution);
}

function applyModelFlagContribution(modelFlags: number[], contribution: Uint8Array) {
    for (let i = 0; i < contribution.length; i++) {
        modelFlags[i] |= contribution[i];
    }
}

async function buildConfigModelFlags(dirTree: Set<string>, extension: string, parse: typeof parseIdkConfig | typeof parseObjConfig | typeof parseSpotAnimConfig, pack: typeof packIdkConfigs | typeof packObjConfigs | typeof packSpotAnimConfigs) {
    const contribution = allocModelFlags();
    await readConfigs(dirTree, extension, [], contribution as unknown as number[], parse, pack, discardPackedData, discardPackedData);
    return contribution;
}

async function buildInterfaceModelFlags() {
    const contribution = allocModelFlags();
    const { client, server } = packInterface(contribution as unknown as number[]);
    releasePacket(client);
    releasePacket(server);
    return contribution;
}

function flagNpcModels(contribution: Uint8Array, id: number, flag: number) {
    const type = NpcType.get(id);
    for (const model of [...(type?.models ?? []), ...(type?.heads ?? [])]) {
        contribution[model] |= flag;
    }
}

function flagLocModels(contribution: Uint8Array, id: number, flag: number) {
    for (const model of LocType.get(id)?.models ?? []) {
        contribution[model] |= flag;
    }
}

async function buildMapModelFlags() {
    const contribution = allocModelFlags();

    for (let id = 0; id < MapPack.max; id++) {
        const name = MapPack.getById(id);
        const file = `${Environment.build.srcDir}/maps/${name}.jm2`;
        if (!name.startsWith('m') || !fs.existsSync(file)) {
            continue;
        }

        const flag = TUTORIAL_MAPS.includes(name) ? 0x5 : 0x4;
        const npcs = new Set<number>();
        const locs = new Set<number>();
        let section: Set<number> | null = null;

        for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
            if (line.startsWith('====')) {
                section = line.includes('NPC') ? npcs : line.includes('LOC') ? locs : null;
            } else if (section && line.length > 1) {
                section.add(parseInt(line.slice(line.indexOf(':') + 1)));
            }
        }

        for (const npc of npcs) {
            flagNpcModels(contribution, npc, flag);
        }

        for (const loc of locs) {
            flagLocModels(contribution, loc, flag);
        }
    }

    return contribution;
}

async function buildScriptModelFlags() {
    const contribution = allocModelFlags();

    const flagReference = (type: number, value: number | string | null) => {
        if (type === ScriptVarType.NPC) {
            flagNpcModels(contribution, value as number, 0x2);
        } else if (type === ScriptVarType.LOC) {
            flagLocModels(contribution, value as number, 0x2);
        }
    };

    if (fs.existsSync(SCRIPT_REFERENCES_PATH)) {
        for (const { type, id } of JSON.parse(fs.readFileSync(SCRIPT_REFERENCES_PATH, 'utf8'))) {
            flagReference(ScriptVarType.getTypeChar(type)!, id);
        }
    } else {
        printWarning('missing script references, npc and loc model flags will be incomplete');
    }

    EnumType.load('data/pack');
    for (let id = 0; id < EnumType.count; id++) {
        const type = EnumType.get(id);
        for (const value of type.values.values()) {
            flagReference(type.outputtype, value);
        }
    }

    for (let id = 0; id < ParamType.count; id++) {
        const type = ParamType.get(id);
        flagReference(type.type, type.default);
    }

    StructType.load('data/pack');
    for (const holder of [NpcType, LocType, StructType]) {
        for (let id = 0; id < holder.count; id++) {
            for (const [param, value] of holder.get(id).params ?? []) {
                flagReference(ParamType.get(param).type, value);
            }
        }
    }

    return contribution;
}

function shouldRefreshModelFlagGroup(group: ModelFlagGroup) {
    const out = getModelFlagCachePath(group);

    switch (group) {
        case 'idk':
        case 'obj':
        case 'spotanim':
            return shouldBuildConfigOutput(`.${group}`, out);
        case 'interface':
            return (
                shouldBuild(`${Environment.build.srcDir}/scripts`, '.if', out) ||
                shouldBuildFileList([`${Environment.build.srcDir}/pack/interface.pack`, `${Environment.build.srcDir}/pack/model.pack`], out) ||
                shouldBuildFileAny('tools/pack/interface', out)
            );
        case 'map':
            return (
                shouldBuildConfigOutput('.npc', out) ||
                shouldBuildConfigOutput('.loc', out) ||
                shouldBuildFileList([`${Environment.build.srcDir}/pack/map.pack`, 'tools/pack/ModelFlags.ts'], out) ||
                shouldBuildFileAny(`${Environment.build.srcDir}/maps`, out)
            );
        case 'script':
            return true;
    }
}

export async function rebuildModelFlags(modelFlags: number[]) {
    clearModelFlags(modelFlags);
    ParamType.load('data/pack');
    NpcType.load('data/pack');
    LocType.load('data/pack');
    loadConstants();

    const dirTree = new Set<string>();
    readDirTree(dirTree, `${Environment.build.srcDir}/scripts`);

    const builders: Record<ModelFlagGroup, () => Promise<Uint8Array>> = {
        idk: () => buildConfigModelFlags(dirTree, '.idk', parseIdkConfig, packIdkConfigs),
        obj: () => buildConfigModelFlags(dirTree, '.obj', parseObjConfig, packObjConfigs),
        spotanim: () => buildConfigModelFlags(dirTree, '.spotanim', parseSpotAnimConfig, packSpotAnimConfigs),
        interface: buildInterfaceModelFlags,
        map: buildMapModelFlags,
        script: buildScriptModelFlags
    };

    for (const group of MODEL_FLAG_GROUPS) {
        let contribution = !shouldRefreshModelFlagGroup(group) ? loadModelFlagContribution(group) : null;
        if (!contribution) {
            contribution = await builders[group]();
            saveModelFlagContribution(group, contribution);
        }

        applyModelFlagContribution(modelFlags, contribution);
    }
}
