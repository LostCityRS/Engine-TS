import fs from 'fs';
import { Worker } from 'worker_threads';

import kleur from 'kleur';
import { collectDefaultMetrics, register } from 'prom-client';

import World from '#/engine/World.js';
import TcpServer from '#/server/tcp/TcpServer.js';
import Environment from '#/util/Environment.js';
import { printError, printException, printFatalError, printInfo } from '#/util/Logger.js';
import { startManagementWeb, startWeb } from '#/web.js';
import OnDemand from '#/engine/OnDemand.js';

if (OnDemand.cache.count(0) !== 9 || OnDemand.cache.count(2) === 0 || !fs.existsSync('data/pack/server/script.dat') || !fs.statSync('data/pack/server/maps', { throwIfNoEntry: false })?.isFile()) {
    printInfo('Packing cache, please wait until you see the world is ready.');

    try {
        const { default: Packer } = await import('#tools/pack/core/Packer.js');
        const packer = new Packer({
            src: Environment.build.srcDir,
            out: 'data/pack',
            verify: Environment.build.verify,
            verifyFolder: Environment.build.verifyFolder,
            verifyPack: Environment.build.verifyPack,
            log: printInfo
        });
        await packer.build();
        packer.reset();
    } catch (err) {
        if (err instanceof Error) {
            printError(err);
        }

        process.exit(1);
    }
}

if (Environment.easyStartup) {
    new Worker(new URL('./login.ts', import.meta.url));
    new Worker(new URL('./friend.ts', import.meta.url));
    new Worker(new URL('./logger.ts', import.meta.url));
}

await World.start();

try {
    const tcpServer = new TcpServer();
    await tcpServer.start();

    await startWeb();
    await startManagementWeb();
} catch (err) {
    const { code, port, message } = err as NodeJS.ErrnoException & { port?: number };
    printFatalError(code === 'EADDRINUSE' ? `Port ${port} is already used by another program. Close it or choose a different port.` : `Could not open a server port: ${message}`);
}

printInfo(kleur.green().bold('World ready') + kleur.white().bold(`: Visit http://localhost${Environment.web.port === 80 ? '' : `:${Environment.web.port}`}/rs2.cgi`));
process.send?.({ type: 'ready' });

register.setDefaultLabels({ nodeId: Environment.node.id });
collectDefaultMetrics({ register });

let exiting = false;
function safeExit() {
    if (exiting) {
        return;
    }

    exiting = true;
    World.rebootTimer(0);
}

process.on('SIGINT', safeExit);
process.on('SIGTERM', safeExit);

process.on('uncaughtException', function (err) {
    printException('Uncaught exception', err);
});

process.on('unhandledRejection', reason => {
    printException('Unhandled rejection', reason);
});
