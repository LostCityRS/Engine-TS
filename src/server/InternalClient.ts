import { WebSocket } from 'ws';

import WsSyncReq from '#3rdparty/ws-sync/ws-sync.js';
import { printException, printInfo, printWarning } from '#/util/Logger.js';

export default class InternalClient {
    protected ws: WebSocket | null = null;
    protected wsr: WsSyncReq | null = null;

    private name: string;
    private host: string;
    private port: number;
    private online: boolean | null = null;

    constructor(name: string, host: string, port: number) {
        this.name = name;
        this.host = host;
        this.port = port;
    }

    private setOnline(online: boolean): void {
        if (this.online === online) {
            return;
        }

        if (online) {
            printInfo(`Connected to ${this.name} server`);
        } else if (this.online === null) {
            printWarning(`Could not reach ${this.name} server at ${this.host}:${this.port}`);
        } else {
            printWarning(`Lost connection to ${this.name} server`);
        }
        this.online = online;
    }

    async connect(): Promise<void> {
        if (this.wsr && this.wsr.checkIfWsLive()) {
            return;
        }

        return new Promise(res => {
            this.ws = new WebSocket(`ws://${this.host}:${this.port}`, {
                timeout: 5000
            });

            const timeout = setTimeout(() => {
                if (this.ws) {
                    this.ws.terminate();
                }

                this.ws = null;
                this.wsr = null;
                this.setOnline(false);
                res();
            }, 10000);

            this.ws.once('close', () => {
                clearTimeout(timeout);

                this.ws = null;
                this.wsr = null;
                this.setOnline(false);
                res();
            });

            this.ws.once('error', () => {
                clearTimeout(timeout);

                this.ws = null;
                this.wsr = null;
                this.setOnline(false);
                res();
            });

            this.ws.once('open', () => {
                clearTimeout(timeout);

                this.wsr = new WsSyncReq(this.ws);
                this.setOnline(true);
                res();
            });

            this.ws.on('message', (buf: Buffer) => {
                try {
                    const message = JSON.parse(buf.toString());

                    this.messageHandlers.forEach(fn => fn(message.type, message));
                } catch (err) {
                    printException(`Failed to handle message from ${this.name} server`, err);
                }
            });
        });
    }

    private messageHandlers: ((opcode: number, data: unknown) => void)[] = [];

    public async onMessage(fn: (opcode: number, data: unknown) => void) {
        this.messageHandlers.push(fn);
    }
}
