import { spawn } from 'child_process';
import { stripVTControlCharacters } from 'util';

import FastifyView from '@fastify/view';
import ejs from 'ejs';
import Fastify from 'fastify';
import kleur from 'kleur';

import { setupRoutes } from '#/server/setup/SetupRoutes.js';
import { printFatalError, printInfo } from '#/util/Logger.js';
import { loadWorldConfig } from '#/util/WorldConfig.js';

function tryOpenBrowser(url: string): void {
    const command = process.platform === 'win32' ? `cmd /c start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;

    spawn(command, { detached: true, shell: true, stdio: 'ignore' })
        .on('error', () => {})
        .unref();
}

function startWorld(): void {
    const child = spawn(process.execPath, [...process.execArgv, 'src/app.ts'], {
        env: process.stdout.isTTY ? { ...process.env, FORCE_COLOR: '1' } : process.env,
        stdio: ['inherit', 'pipe', 'pipe', 'ipc']
    });

    let ready = false;
    let output = '';

    child.stdout!.on('data', data => {
        process.stdout.write(data);
        output = (output + data).slice(-4000);
    });
    child.stderr!.on('data', data => {
        process.stderr.write(data);
        output = (output + data).slice(-4000);
    });
    child.on('message', () => {
        ready = true;
    });

    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    process.on('SIGTERM', forward);
    // Ctrl+C already reaches the world, so only keep this process alive for it
    const ignore = () => {};
    process.on('SIGINT', ignore);

    child.on('close', (code, signal) => {
        process.off('SIGTERM', forward);
        process.off('SIGINT', ignore);

        if (ready || signal || code === 0) {
            process.exit(code ?? 0);
        }

        openSetup(stripVTControlCharacters(output).trim());
    });
}

async function openSetup(startError?: string): Promise<void> {
    const fastify = Fastify({ forceCloseConnections: true });
    fastify.register(FastifyView, { engine: { ejs }, root: 'view' });
    fastify.register(setupRoutes, {
        running: false,
        startError,
        onStart: async () => {
            await fastify.close();
            startWorld();
        }
    });

    const port = loadWorldConfig().web.managementPort;
    const url = `http://localhost:${port}/setup`;

    try {
        await fastify.listen({ port, host: '0.0.0.0' });
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
            printFatalError(`Port ${port} is already in use. If your world is running, change its settings at ${url}`);
        }

        throw err;
    }

    if (startError) {
        printInfo(`The world did not start. Check your settings at ${url}`);
    } else {
        tryOpenBrowser(url);
        console.log(kleur.green().bold('Continue setup') + kleur.white().bold(`: Visit ${url}`));
    }
}

await openSetup();
