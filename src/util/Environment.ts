import { loadWorldConfig } from '#/util/WorldConfig.js';

const config = loadWorldConfig();

export default {
    runtime: {
        maxNpcs: 8191
    },
    ...config
};
