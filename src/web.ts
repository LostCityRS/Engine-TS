import fs from 'fs';
import path from 'path';

import ejs from 'ejs';
import Fastify from 'fastify';
import FastifyStatic from '@fastify/static';
import FastifyView from '@fastify/view';
import FastifyWebsocket from '@fastify/websocket';
import { register } from 'prom-client';

import { CrcBuffer, CrcTable } from '#/cache/CrcTable.js';

import World from '#/engine/World.js';

import NullClientSocket from '#/server/NullClientSocket.js';

import { LoggerEventType } from '#/server/logger/LoggerEventType.js';

import { setupRoutes } from '#/server/setup/SetupRoutes.js';

import WSClientSocket from '#/server/ws/WSClientSocket.js';

import Environment from '#/util/Environment.js';
import { tryParseInt } from '#/util/TryParse.js';
import Packet from '#/io/Packet.js';

function fileExists(filePath: string): boolean {
    try {
        return fs.statSync(filePath).isFile();
    } catch {
        return false;
    }
}

// empty = ignore forwarded headers, 'true' = trust any proxy, a number = trusted hop count, otherwise a comma-separated list of proxy IPs/CIDRs
function resolveTrustProxy(value: string): boolean | number | string {
    const trimmed = value.trim();
    if (trimmed.length === 0 || trimmed === 'false') {
        return false;
    } else if (trimmed === 'true') {
        return true;
    } else if (/^\d+$/.test(trimmed)) {
        return parseInt(trimmed, 10);
    }

    return trimmed;
}

const fastify = Fastify({
    trustProxy: resolveTrustProxy(Environment.web.trustProxy)
    // logger: true
});

fastify.register(FastifyView, {
    engine: {
        ejs
    },
    root: 'view'
});

await fastify.register(FastifyWebsocket, {
    options: {
        maxPayload: 1600,
        perMessageDeflate: false,
        verifyClient: function (info, next) {
            if (Environment.web.allowedOrigin && info.req.headers.origin !== Environment.web.allowedOrigin) {
                next(false);
                return;
            }

            next(true);
        }
    }
});

// general routes

fastify.route({
    method: 'GET',
    url: '/',
    handler: (_req, reply) => {
        return reply.redirect('/rs2.cgi', 302);
    },
    wsHandler: (socket, req) => {
        const client = new WSClientSocket(
            {
                send(data: Uint8Array) {
                    socket.send(data);
                },
                close() {
                    socket.close();
                },
                terminate() {
                    socket.terminate();
                }
            },
            req.ip ?? 'unknown'
        );

        socket.on('message', (message: Buffer<ArrayBufferLike>) => {
            try {
                if (client.state === -1 || client.remaining <= 0) {
                    client.terminate();
                    return;
                }

                client.buffer(message);

                if (client.state === 0) {
                    World.onClientData(client);
                }
            } catch {
                socket.terminate();
            }
        });

        socket.on('close', () => {
            client.state = -1;

            if (client.player) {
                client.player.addSessionLog(LoggerEventType.ENGINE, 'WS socket closed');
                client.player.client = new NullClientSocket();
            }
        });

        socket.on('error', () => {
            socket.terminate();
        });

        const seed = new Packet(new Uint8Array(8));
        seed.p4(Math.floor(Math.random() * 0x00ffffff));
        seed.p4(Math.floor(Math.random() * 0xffffffff));
        socket.send(seed.data);
    }
});

fastify.get<{ Querystring: { plugin?: string; lowmem?: string } }>('/rs2.cgi', async (req, reply) => {
    const plugin = tryParseInt(req.query.plugin, 0);
    const lowmem = tryParseInt(req.query.lowmem, 0);

    if (Environment.node.debug && plugin === 1) {
        return reply.viewAsync('java.ejs', {
            portoff: Environment.node.port - 43594,
            nodeid: Environment.node.id,
            members: Environment.node.members,
            lowmem
        });
    } else {
        return reply.viewAsync('client.ejs', {
            nodeid: Environment.node.id,
            members: Environment.node.members,
            lowmem
        });
    }
});

// cache routes

fastify.get('/crc:cachebust', async (_req, reply) => {
    reply.send(CrcBuffer.data);
});

const archives = ['title', 'config', 'interface', 'media', 'models', 'textures', 'wordenc', 'sounds'];
for (let i = 0; i < archives.length; i++) {
    const name = archives[i];

    fastify.get<{ Params: { crc: string } }>(`/${name}:crc`, async (req, reply) => {
        const { crc } = req.params;

        if (tryParseInt(crc, -1) !== CrcTable[i]) {
            reply.status(404);
            return;
        }

        reply.send(fs.readFileSync(`data/pack/client/${name}`));
    });
}

fastify.get<{ Params: { file: string } }>('/:file', async (req, reply) => {
    const { file } = req.params;

    if (!file.endsWith('.mid')) {
        return reply.sendFile(file);
    }

    let name = file.substring(0, file.lastIndexOf('_'));
    if (file.substring(file.lastIndexOf('_') + 1) === '12345678.mid') {
        name = name.replaceAll('_', ' ');
    }

    const filename = name + '.mid';
    if (filename.includes('/') || filename.includes('..') || !fileExists(`data/pack/client/songs/${filename}`)) {
        reply.status(404);
        return;
    }

    reply.send(fs.readFileSync(`data/pack/client/songs/${filename}`));
});

fastify.register(FastifyStatic, {
    root: path.join(process.cwd(), 'public')
});

export async function startWeb() {
    await fastify.listen({ port: Environment.web.port, host: '0.0.0.0' });
}

// management routes

const management = Fastify();

management.register(FastifyView, {
    engine: {
        ejs
    },
    root: 'view'
});

management.get('/prometheus', async (_req, reply) => {
    reply.header('Content-Type', register.contentType);
    return register.metrics();
});

management.register(setupRoutes, { running: true });

export async function startManagementWeb() {
    await management.listen({ port: Environment.web.managementPort, host: '0.0.0.0' });
}
