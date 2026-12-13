import fs from 'fs';

export function splitLines(text: string): string[] {
    return text.split(/\r?\n/);
}

export function stripComments(text: string, file: string): string[] {
    const src = splitLines(text);
    const lines: string[] = [];

    let multiCommentStart = 0;
    let depth = 0;
    for (let i = 0; i < src.length; i++) {
        let line = src[i].trim();

        if (depth > 0) {
            let start = line.indexOf('/*');
            while (start !== -1) {
                line = line.substring(start + 2).trimStart();
                depth++;
                start = line.indexOf('/*');
            }

            let end = line.indexOf('*/');
            while (end !== -1 && depth > 0) {
                line = line.substring(end + 2).trimStart();
                depth--;
                end = line.indexOf('*/');
            }

            if (depth > 0) {
                continue;
            }
        }

        if (line.length === 0) {
            continue;
        }

        const comment = line.indexOf('//');
        if (comment !== -1) {
            line = line.substring(0, comment).trimEnd();
            if (line.length === 0) {
                continue;
            }
        }

        const start = line.indexOf('/*');
        const end = line.indexOf('*/');
        if (start !== -1) {
            if (end !== -1) {
                line = line.substring(0, start) + line.substring(end + 2);
            } else {
                line = line.substring(0, start);
                depth++;

                if (multiCommentStart === 0) {
                    multiCommentStart = i + 1;
                }
            }

            if (line.length === 0) {
                continue;
            }
        }

        lines.push(line);
    }

    if (depth > 0) {
        throw new Error(`${file} has an unclosed multi-line comment! Line: ${multiCommentStart}`);
    }

    return lines;
}

export function parseCsv(str: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < str.length; i++) {
        const char = str.charAt(i);
        if (char === ',' && !inQuotes) {
            result.push(current);
            current = '';
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else {
            current += char;
        }
    }
    result.push(current);
    return result;
}

export function listFilesExt(dir: string, ext: string): string[] {
    const out: string[] = [];
    const walk = (path: string) => {
        if (!fs.existsSync(path)) {
            return;
        }

        for (const entry of fs.readdirSync(path, { withFileTypes: true })) {
            const full = `${path}/${entry.name}`;
            if (entry.isDirectory()) {
                walk(full);
            } else if (full.endsWith(ext)) {
                out.push(full);
            }
        }
    };
    walk(dir.endsWith('/') ? dir.substring(0, dir.length - 1) : dir);
    return out;
}
