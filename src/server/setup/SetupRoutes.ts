import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

import type { FastifyInstance } from 'fastify';
import { createConnection } from 'mysql2/promise';

import { printInfo } from '#/util/Logger.js';
import { createDefaultWorldConfig, getDatabaseUrl, loadWorldConfig, normalizeWorldConfig, saveWorldConfig, validateWorldConfig, type WorldConfig } from '#/util/WorldConfig.js';

export interface SetupOptions {
    running: boolean;
    startError?: string;
    onStart?: () => void;
}

function getLanAddresses(): string[] {
    return Object.values(os.networkInterfaces())
        .flatMap(entries => entries ?? [])
        .filter(entry => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'))
        .map(entry => entry.address);
}

async function migrateDatabase(config: WorldConfig): Promise<void> {
    const schema = config.db.backend === 'sqlite' ? 'prisma/singleworld/schema.prisma' : 'prisma/multiworld/schema.prisma';
    const prismaCli = path.resolve('node_modules/prisma/build/index.js');

    if (!fs.existsSync(prismaCli)) {
        throw new Error('The database tool is missing. Run npm install, then try again.');
    }

    printInfo('Preparing the database...');

    const { code, output } = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
        const child = spawn(process.execPath, [prismaCli, 'migrate', 'deploy', '--schema', schema], {
            env: config.db.backend === 'sqlite' ? process.env : { ...process.env, DATABASE_URL: getDatabaseUrl(config) },
            stdio: ['ignore', 'pipe', 'pipe']
        });

        let output = '';
        child.stdout.on('data', data => (output += data));
        child.stderr.on('data', data => (output += data));
        child.on('error', reject);
        child.on('close', code => resolve({ code, output }));
    });

    if (code !== 0) {
        throw new Error(`The database could not be prepared.\n${output.trim().split(/\r?\n/).slice(-20).join('\n')}`);
    }

    printInfo('Database ready!');
}

async function testDatabase(db: WorldConfig['db']): Promise<{ ok: boolean; message: string }> {
    try {
        const connection = await createConnection({
            host: db.host,
            port: db.port,
            user: db.user,
            password: db.pass,
            database: db.name,
            connectTimeout: 5000
        });
        await connection.end();

        return { ok: true, message: 'Connected.' };
    } catch (err) {
        const { code, message } = err as NodeJS.ErrnoException;

        if (code === 'ER_BAD_DB_ERROR') {
            return { ok: true, message: `Connected. The database "${db.name}" will be created when you save.` };
        } else if (code === 'ER_ACCESS_DENIED_ERROR' || code === 'ER_DBACCESS_DENIED_ERROR') {
            return { ok: false, message: 'The database refused this username and password.' };
        } else if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENOTFOUND') {
            return { ok: false, message: `No database answered at ${db.host}:${db.port}. Check that it is running and the address is right.` };
        }

        return { ok: false, message };
    }
}

export async function setupRoutes(fastify: FastifyInstance, options: SetupOptions) {
    fastify.get('/setup', async (_req, reply) => {
        return reply.viewAsync('setup.ejs');
    });

    fastify.get('/setup/status', async () => {
        return { running: options.running };
    });

    fastify.get('/setup/config', async () => {
        return {
            config: loadWorldConfig(),
            defaults: createDefaultWorldConfig(),
            addresses: getLanAddresses(),
            running: options.running,
            startError: options.startError
        };
    });

    fastify.put('/setup/config', async (req, reply) => {
        const config = normalizeWorldConfig(req.body);
        const errors = validateWorldConfig(config);

        if (Object.keys(errors).length > 0) {
            return reply.status(400).send({ errors });
        }

        const usesServices = config.login.enabled || config.friend.enabled || config.logger.enabled;
        const isLocalDatabase = config.db.backend === 'sqlite' || config.db.host.trim().toLowerCase() === 'localhost';

        if (config.easyStartup || (usesServices && isLocalDatabase)) {
            try {
                await migrateDatabase(config);
            } catch (err) {
                return reply.status(500).send({ error: err instanceof Error ? err.message : String(err) });
            }
        }

        saveWorldConfig(config);
        return { config };
    });

    fastify.post('/setup/test-database', async req => {
        return testDatabase(normalizeWorldConfig({ db: req.body }).db);
    });

    fastify.post('/setup/start', async (_req, reply) => {
        if (!options.onStart) {
            return reply.status(409).send({ error: 'The world is already running.' });
        }

        reply.raw.on('close', options.onStart);
        return { starting: true };
    });
}
