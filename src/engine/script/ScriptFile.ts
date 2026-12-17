import path from 'path';

import { ScriptOpcode } from '#/engine/script/ScriptOpcode.js';
import Packet from '#/io/Packet.js';

export interface ScriptInfo {
    scriptName: string;
    sourceFilePath: string;
    lookupKey: number;
    parameterTypes: number[];
    pcs: Int32Array;
    lines: Int32Array;
}

export type SwitchTable = {
    [key: number]: number | undefined;
};

function isLargeOperand(opcode: number): boolean {
    if (opcode > 100) {
        return false;
    }

    switch (opcode) {
        case ScriptOpcode.RETURN:
        case ScriptOpcode.POP_INT_DISCARD:
        case ScriptOpcode.POP_STRING_DISCARD:
        case ScriptOpcode.GOSUB:
        case ScriptOpcode.JUMP:
            return false;
    }

    return true;
}

// compiled bytecode representation
export default class ScriptFile {
    info: ScriptInfo = {
        scriptName: '<unknown>',
        sourceFilePath: '<unknown>',
        lookupKey: -1,
        parameterTypes: [],
        pcs: new Int32Array(0),
        lines: new Int32Array(0)
    };

    readonly id: number;
    intLocalCount = 0;
    stringLocalCount = 0;
    intArgCount = 0;
    stringArgCount = 0;
    switchTables: SwitchTable[] = [];
    opcodes: Uint16Array = new Uint16Array(0);
    intOperands: Int32Array = new Int32Array(0);
    stringOperands: string[] = [];

    // decodes the same binary format as clientscript2
    static decode(id: number, stream: Packet): ScriptFile {
        const length: number = stream.data.length;
        if (length < 16) {
            throw new Error('Invalid script file (minimum length)');
        }

        stream.pos = length - 2;

        const trailerLen = stream.g2();
        const trailerPos = length - trailerLen - 12 - 2;

        if (trailerPos < 0 || trailerPos >= length) {
            throw new Error('Invalid script file (bad trailer pos)');
        }

        stream.pos = trailerPos;

        const script = new ScriptFile(id);
        const instructions = stream.g4s();
        script.opcodes = new Uint16Array(instructions);
        script.intOperands = new Int32Array(instructions);
        script.intLocalCount = stream.g2();
        script.stringLocalCount = stream.g2();
        script.intArgCount = stream.g2();
        script.stringArgCount = stream.g2();

        const switches = stream.g1();
        for (let i = 0; i < switches; i++) {
            const count = stream.g2();
            const table: SwitchTable = [];

            for (let j = 0; j < count; j++) {
                const key = stream.g4s();
                const offset = stream.g4s();
                table[key] = offset;
            }

            script.switchTables[i] = table;
        }

        stream.pos = 0;
        script.info.scriptName = stream.gstr(0);
        script.info.sourceFilePath = stream.gstr(0);
        script.info.lookupKey = stream.g4s();
        const parameterTypeCount = stream.g1();
        for (let i = 0; i < parameterTypeCount; i++) {
            script.info.parameterTypes.push(stream.g1());
        }

        const lineNumberTableLength = stream.g2();
        script.info.pcs = new Int32Array(lineNumberTableLength);
        script.info.lines = new Int32Array(lineNumberTableLength);
        for (let i = 0; i < lineNumberTableLength; i++) {
            script.info.pcs[i] = stream.g4s();
            script.info.lines[i] = stream.g4s();
        }

        let instr = 0;
        while (trailerPos > stream.pos) {
            const opcode = stream.g2();

            if (opcode === ScriptOpcode.PUSH_CONSTANT_STRING) {
                // deviates from cs2 runtime so scriptOperands is densely packed
                script.intOperands[instr] = script.stringOperands.length;
                script.stringOperands.push(stream.gstr(0));
            } else if (isLargeOperand(opcode)) {
                script.intOperands[instr] = stream.g4s();
            } else {
                script.intOperands[instr] = stream.g1();
            }

            script.opcodes[instr++] = opcode;
        }

        if (instr !== instructions) {
            throw new Error('Invalid script file (instruction count)');
        }

        return script;
    }

    constructor(id: number) {
        this.id = id;
    }

    get name() {
        return this.info.scriptName;
    }

    get fileName() {
        return path.basename(this.info.sourceFilePath);
    }

    lineNumber(pc: number) {
        for (let i = 0; i < this.info.pcs.length; i++) {
            if (this.info.pcs[i] > pc) {
                return this.info.lines[i - 1];
            }
        }

        return this.info.lines[this.info.lines.length - 1];
    }
}
