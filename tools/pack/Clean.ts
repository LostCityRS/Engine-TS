import fs from 'fs';

import Environment from '#/util/Environment.js';

function rmIfExists(path: string) {
    if (fs.existsSync(path)) {
        fs.rmSync(path, { recursive: true });
    }
}

rmIfExists('data/pack/');

rmIfExists(`${Environment.build.srcDir}/pack/category.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/enum.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/param.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/script.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/struct.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/mesanim.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/dbrow.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/dbtable.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/hunt.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/varn.pack`);
rmIfExists(`${Environment.build.srcDir}/pack/vars.pack`);

rmIfExists('data/symbols/');
