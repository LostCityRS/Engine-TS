import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fork } from 'child_process';
import { fileURLToPath } from 'url';

import { CompileServerScript, type CompilerTypeInfo } from '@lostcityrs/runescript';

import Component from '#/cache/config/Component.js';
import DbTableType from '#/cache/config/DbTableType.js';
import InvType from '#/cache/config/InvType.js';
import ParamType from '#/cache/config/ParamType.js';
import ScriptVarType from '#/cache/config/ScriptVarType.js';
import VarBitType from '#/cache/config/VarBitType.js';
import VarNpcType from '#/cache/config/VarNpcType.js';
import VarPlayerType from '#/cache/config/VarPlayerType.js';
import VarSharedType from '#/cache/config/VarSharedType.js';
import { NpcModeMap } from '#/engine/entity/NpcMode.js';
import { NpcStatMap } from '#/engine/entity/NpcStat.js';
import { PlayerStatMap } from '#/engine/entity/PlayerStat.js';
import { ScriptOpcodeMap } from '#/engine/script/ScriptOpcode.js';
import ScriptOpcodePointers from '#/engine/script/ScriptOpcodePointers.js';
import { printWarning } from '#/util/Logger.js';
import { Build } from '#tools/pack/core/Packer.js';
import { stripComments } from '#tools/pack/core/Text.js';

const PACKS = ['npc', 'obj', 'inv', 'seq', 'idk', 'spotanim', 'loc', 'interface', 'varp', 'varbit', 'varn', 'vars', 'param', 'struct', 'enum', 'hunt', 'mesanim', 'synth', 'category', 'script', 'dbtable', 'dbrow', 'midi'];

const ENGINE_FILES = [
    'src/cache/config/Component.ts',
    'src/cache/config/DbTableType.ts',
    'src/cache/config/InvType.ts',
    'src/cache/config/ParamType.ts',
    'src/cache/config/ScriptVarType.ts',
    'src/cache/config/VarBitType.ts',
    'src/cache/config/VarNpcType.ts',
    'src/cache/config/VarPlayerType.ts',
    'src/cache/config/VarSharedType.ts',
    'src/engine/entity/NpcMode.ts',
    'src/engine/entity/NpcStat.ts',
    'src/engine/entity/PlayerStat.ts',
    'src/engine/script/ScriptOpcode.ts',
    'src/engine/script/ScriptOpcodePointers.ts',
    'node_modules/@lostcityrs/runescript/dist/runescript.js'
];

const SERVER_INPUTS = ['interface.dat', 'inv.dat', 'inv.idx', 'param.dat', 'param.idx', 'varp.dat', 'varp.idx', 'varbit.dat', 'varbit.idx', 'varn.dat', 'varn.idx', 'vars.dat', 'vars.idx', 'dbtable.dat', 'dbtable.idx'];

const LOC_SHAPES = [
    'wall_straight',
    'wall_diagonalcorner',
    'wall_l',
    'wall_squarecorner',
    'walldecor_straight_nooffset',
    'walldecor_straight_offset',
    'walldecor_diagonal_offset',
    'walldecor_diagonal_nooffset',
    'walldecor_diagonal_both',
    'wall_diagonal',
    'centrepiece_straight',
    'centrepiece_diagonal',
    'roof_straight',
    'roof_diagonal_with_roofedge',
    'roof_diagonal',
    'roof_l_concave',
    'roof_l_convex',
    'roof_flat',
    'roofedge_straight',
    'roofedge_diagonalcorner',
    'roofedge_l',
    'roofedge_squarecorner',
    'grounddecor'
];

type CompileTask = { src: string; out: string; constants: [string, string][]; packs: Record<string, string> };

function info(): CompilerTypeInfo {
    return { max: -1, map: {}, vartype: {}, protect: {}, require: {}, require2: {}, conditional: {}, set: {}, set2: {}, corrupt: {}, corrupt2: {} };
}

function add(t: CompilerTypeInfo, id: number, name: string, updateMax: boolean = true): void {
    t.map[id] = name;
    if (updateMax && t.max < id) {
        t.max = id + 1;
    }
}

function loadPack(text: string): CompilerTypeInfo {
    const t = info();
    for (const line of text.split(/\r?\n/)) {
        if (!line.length || line.indexOf('=') === -1) {
            continue;
        }
        const [id, name] = line.split('=');
        add(t, parseInt(id), name);
    }
    return t;
}

function fromArray(input: string[]): CompilerTypeInfo {
    const t = info();
    for (let i = 0; i < input.length; i++) {
        add(t, i, input[i].toLowerCase());
    }
    return t;
}

function fromMap(input: Map<string, number>): CompilerTypeInfo {
    const t = info();
    for (const [key, value] of input) {
        t.map[value.toString()] = key.toLowerCase();
    }
    return t;
}

function compile({ src, out, constants, packs }: CompileTask) {
    const command = info();
    for (const [name, opcode] of Array.from(ScriptOpcodeMap.entries()).sort((a, b) => a[1] - b[1])) {
        const pointers = ScriptOpcodePointers[opcode];
        add(command, opcode, name.toLowerCase());
        if (!pointers) {
            continue;
        }

        if (pointers.require) {
            command.require[opcode] = pointers.require.join(',');
            if (pointers.require2) {
                command.require2[opcode] = pointers.require2.join(',');
            }
        }

        if (pointers.set) {
            if (pointers.conditional) {
                command.conditional[opcode] = true;
            }
            command.set[opcode] = pointers.set.join(',');
            if (pointers.set2) {
                command.set2[opcode] = pointers.set2.join(',');
            }
        }

        if (pointers.corrupt) {
            command.corrupt[opcode] = pointers.corrupt.join(',');
            if (pointers.corrupt2) {
                command.corrupt2[opcode] = pointers.corrupt2.join(',');
            }
        }
    }

    const constant = info();
    for (const [name, value] of constants) {
        constant.map[name] = value;
    }

    const symbols: Record<string, CompilerTypeInfo> = {};
    for (const type of PACKS) {
        symbols[type] = loadPack(packs[type]);
    }

    const component = symbols.interface;
    const interfaces = info();
    const overlays = info();
    const writeinv = loadPack(packs.inv);
    const dbcolumn = info();

    InvType.load(out);
    for (let id = 0; id <= writeinv.max; id++) {
        if (typeof writeinv.map[id] !== 'undefined') {
            writeinv.protect[id] = InvType.get(id).protect;
        }
    }

    Component.load(out);
    for (let id = 0; id <= component.max; id++) {
        if (typeof component.map[id] === 'undefined') {
            continue;
        }
        const com = Component.get(id);
        const name = com.comName || component.map[id];
        add(interfaces, id, name);
        if (com.overlay) {
            add(overlays, id, name);
        }
    }

    const varp = symbols.varp;
    VarPlayerType.load(out);
    for (let id = 0; id <= varp.max; id++) {
        if (typeof varp.map[id] !== 'undefined') {
            const type = VarPlayerType.get(id);
            varp.vartype[id] = ScriptVarType.getType(type.type);
            varp.protect[id] = type.protect;
        }
    }

    const varbit = symbols.varbit;
    VarBitType.load(out);
    for (let id = 0; id <= varbit.max; id++) {
        if (typeof varbit.map[id] !== 'undefined') {
            const base = VarPlayerType.get(VarBitType.get(id).basevar);
            varbit.vartype[id] = ScriptVarType.getType(base.type);
            varbit.protect[id] = base.protect;
        }
    }

    const varn = symbols.varn;
    VarNpcType.load(out);
    for (let id = 0; id <= varn.max; id++) {
        if (typeof varn.map[id] !== 'undefined') {
            varn.vartype[id] = ScriptVarType.getType(VarNpcType.get(id).type);
        }
    }

    const vars = symbols.vars;
    VarSharedType.load(out);
    for (let id = 0; id <= vars.max; id++) {
        if (typeof vars.map[id] !== 'undefined') {
            vars.vartype[id] = ScriptVarType.getType(VarSharedType.get(id).type);
        }
    }

    const param = symbols.param;
    ParamType.load(out);
    for (let id = 0; id <= param.max; id++) {
        if (typeof param.map[id] !== 'undefined') {
            param.vartype[id] = ParamType.get(id).getType();
        }
    }

    const dbtable = symbols.dbtable;
    DbTableType.load(out);
    for (let id = 0; id <= dbtable.max; id++) {
        if (typeof dbtable.map[id] === 'undefined') {
            continue;
        }

        const table = DbTableType.get(id);
        for (let column = 0; column < table.columnNames.length; column++) {
            const types = table.types[column].map((t: number) => ScriptVarType.getType(t));
            const columnIndex = ((table.id & 0xffff) << 12) | ((column & 0x7f) << 4);
            add(dbcolumn, columnIndex, `${table.debugname}:${table.columnNames[column]}`, false);
            dbcolumn.vartype[columnIndex] = types.join(',');

            if (types.length > 1) {
                for (let tuple = 0; tuple < types.length; tuple++) {
                    const tupleIndex = columnIndex | ((tuple + 1) & 0xf);
                    add(dbcolumn, tupleIndex, `${table.debugname}:${table.columnNames[column]}:${tuple}`, false);
                    dbcolumn.vartype[tupleIndex] = types[tuple];
                }
            }
        }
    }

    return CompileServerScript({
        sourcePaths: [`${src}/scripts`],
        writer: { jag: { output: `${out}/server` } },
        cache: `${out}/.build/script.cache`,
        symbols: {
            command,
            constant,
            npc: symbols.npc,
            obj: symbols.obj,
            inv: symbols.inv,
            writeinv,
            seq: symbols.seq,
            idk: symbols.idk,
            spotanim: symbols.spotanim,
            loc: symbols.loc,
            component,
            interface: interfaces,
            overlayinterface: overlays,
            varp,
            varbit,
            varn,
            vars,
            param,
            struct: symbols.struct,
            enum: symbols.enum,
            hunt: symbols.hunt,
            mesanim: symbols.mesanim,
            synth: symbols.synth,
            category: symbols.category,
            runescript: symbols.script,
            dbtable,
            dbcolumn,
            dbrow: symbols.dbrow,
            midi: symbols.midi,
            stat: fromMap(PlayerStatMap),
            npc_stat: fromMap(NpcStatMap),
            npc_mode: fromMap(NpcModeMap),
            fontmetrics: fromArray(['p11_full', 'p12_full', 'b12_full', 'q8_full']),
            locshape: fromArray(LOC_SHAPES)
        }
    });
}

if (process.env.PACK_COMPILER === '1' && process.send) {
    process.on('message', task => {
        // close does not fire in the parent if the parent disconnects
        process.send!(compile(task as CompileTask), undefined, undefined, () => process.disconnect());
    });
}

export async function compileScripts(b: Build): Promise<void> {
    const sources = [...b.files('scripts', '.rs2'), ...b.files('scripts', '.constant')].sort();
    const h = crypto.createHash('sha1');
    for (const file of sources) {
        h.update(file);
        h.update(b.nextStamps.get(file)!.hash);
    }
    for (const type of PACKS) {
        h.update(b.pack(type).serialize());
    }
    for (const file of ENGINE_FILES) {
        if (fs.existsSync(file)) {
            h.update(fs.readFileSync(file));
        }
    }
    for (const file of SERVER_INPUTS) {
        const input = `${b.out}/server/${file}`;
        if (fs.existsSync(input)) {
            h.update(fs.readFileSync(input));
        }
    }
    h.update(b.store.get('out/cfg/varbit')!);
    const fingerprint = h.digest('base64url');

    if (b.store.getText('fp/script') === fingerprint && !b.outputMissing('server/script.dat') && !b.outputMissing('server/script.idx')) {
        return;
    }

    const constants: [string, string][] = [];
    for (const file of b.files('scripts', '.constant')) {
        for (const line of stripComments(b.readText(file), file)) {
            if (!line || line.startsWith('//')) {
                continue;
            }

            const parts = line.split('=');
            let name = parts[0].trim();
            if (name.startsWith('^')) {
                name = name.substring(1);
            }

            let value = parts[1].trim();
            if (value.startsWith('"') && value.endsWith('"')) {
                value = value.substring(1, value.length - 1);
            }
            constants.push([name, value]);
        }
    }

    const before = ['script.dat', 'script.idx'].map(file => b.backup(`${b.out}/server/${file}`));
    const task: CompileTask = { src: b.src, out: b.out, constants, packs: Object.fromEntries(PACKS.map(type => [type, b.pack(type).serialize()])) };
    const { references, output } = await new Promise<{ references: string | null; output: string }>((resolve, reject) => {
        let references: string | null = null;
        let output = '';
        const child = fork(fileURLToPath(import.meta.url), [], { silent: true, execArgv: process.execArgv, env: { ...process.env, PACK_COMPILER: '1' } });
        child.once('error', reject);
        child.once('close', () => resolve({ references, output }));
        child.once('message', message => {
            references = JSON.stringify(message);
        });
        for (const stream of [child.stdout!, child.stderr!]) {
            stream.setEncoding('utf8');
            stream.on('data', data => (output += data));
        }
        child.channel!.ref();
        child.send(task);
    });

    const errors: string[] = [];
    const other: string[] = [];
    for (const line of output.split(/\r?\n/)) {
        const diagnostic = line.match(/^(.+:\d+:\d+): ([A-Z_]+): (.*)$/);
        if (diagnostic) {
            const text = `${diagnostic[1].replace(path.resolve(b.src), b.src)}: ${diagnostic[3]}`;
            if (diagnostic[2] === 'WARNING') {
                printWarning(text);
            } else {
                errors.push(text);
            }
        } else if (line.trim() && !line.startsWith('    >')) {
            other.push(line);
        }
    }

    if (references === null) {
        throw new Error(errors.length > 0 ? errors.join('\n') : ['Script compiler failed', ...other].join('\n'));
    }
    if (other.length > 0) {
        printWarning(other.join('\n'));
    }

    const after = ['script.dat', 'script.idx'].map(file => fs.readFileSync(`${b.out}/server/${file}`));
    if (after.some((data, i) => !before[i] || !data.equals(before[i]!))) {
        b.outputs.add('script');
    }
    if (b.store.getText('references') !== references) {
        b.store.putText('references', references);
        b.flagsChanged = true;
    }
    b.store.putText('fp/script', fingerprint);
}
