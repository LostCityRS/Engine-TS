import { ConfigCodec, parseBoolean, parseNumber } from '#tools/pack/config/Codec.js';

const NUMBER_KEYS = ['loops', 'priority', 'maxloops'];

const codec: ConfigCodec = {
    type: 'seq',
    client: true,
    crc: -2029399626,

    parse(key, value, ctx) {
        if (NUMBER_KEYS.includes(key)) {
            const number = parseNumber(value);
            if (number === null) {
                return null;
            }

            if (key === 'loops' && (number < 0 || number > 1000)) {
                return null;
            }

            if (key === 'priority' && (number < 0 || number > 10)) {
                return null;
            }

            if (key === 'maxloops' && (number < 0 || number > 1000)) {
                return null;
            }

            return number;
        } else if (key === 'reachforward') {
            return parseBoolean(value);
        } else if (key.startsWith('frame') || key.startsWith('iframe')) {
            const index = ctx.id('anim', value);
            return index === -1 ? null : index;
        } else if (key.startsWith('delay')) {
            const parsed = parseInt(value);
            return isNaN(parsed) ? null : parsed;
        } else if (key === 'walkmerge') {
            return value.split(',').map(part => parseInt(part.substring(part.indexOf('_') + 1)));
        } else if (key === 'replaceheldleft' || key === 'replaceheldright') {
            if (value === 'hide') {
                return 0;
            }

            const index = ctx.id('obj', value);
            return index === -1 ? null : index + 512;
        } else if (key === 'preanim_move') {
            const index = ['delaymove', 'delayanim', 'merge'].indexOf(value);
            return index === -1 ? null : index;
        } else if (key === 'postanim_move') {
            const index = ['delaymove', 'abortanim', 'merge'].indexOf(value);
            return index === -1 ? null : index;
        } else if (key === 'duplicatebehaviour') {
            const index = ['0', 'reset', 'reset_loop'].indexOf(value);
            return index === -1 ? null : index;
        }

        return undefined;
    },

    encode(_debugname, config, _ctx, client) {
        const frames: number[] = [];
        const iframes: number[] = [];
        const delays: number[] = [];

        for (const { key, value } of config) {
            if (key.startsWith('frame')) {
                const index = parseInt(key.substring('frame'.length)) - 1;
                frames[index] = value as number;
            } else if (key.startsWith('iframe')) {
                const index = parseInt(key.substring('iframe'.length)) - 1;
                iframes[index] = value as number;
            } else if (key.startsWith('delay')) {
                const index = parseInt(key.substring('delay'.length)) - 1;
                delays[index] = value as number;
            } else if (key === 'loops') {
                client.p1(2);
                client.p2(value as number);
            } else if (key === 'walkmerge') {
                const labels = value as number[];
                client.p1(3);
                client.p1(labels.length);
                for (let i = 0; i < labels.length; i++) {
                    client.p1(labels[i]);
                }
            } else if (key === 'reachforward') {
                if (value === true) {
                    client.p1(4);
                }
            } else if (key === 'priority') {
                client.p1(5);
                client.p1(value as number);
            } else if (key === 'replaceheldleft') {
                client.p1(6);
                client.p2(value as number);
            } else if (key === 'replaceheldright') {
                client.p1(7);
                client.p2(value as number);
            } else if (key === 'maxloops') {
                client.p1(8);
                client.p1(value as number);
            } else if (key === 'preanim_move') {
                client.p1(9);
                client.p1(value as number);
            } else if (key === 'postanim_move') {
                client.p1(10);
                client.p1(value as number);
            } else if (key === 'duplicatebehaviour') {
                client.p1(11);
                client.p1(value as number);
            }
        }

        if (frames.length > 0) {
            client.p1(1);
            client.p1(frames.length);
            for (let i = 0; i < frames.length; i++) {
                client.p2(frames[i]);
                client.p2(typeof iframes[i] !== 'undefined' ? iframes[i] : -1);
                client.p2(typeof delays[i] !== 'undefined' ? delays[i] : 0);
            }
        }
    }
};

export default codec;
