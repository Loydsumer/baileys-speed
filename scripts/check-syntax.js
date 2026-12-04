'use strict';
const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');
let count = 0;
function check(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) check(path);
        else if (entry.name.endsWith('.js')) {
            execFileSync(process.execPath, ['--check', path], { stdio: 'inherit' });
            count++;
        }
    }
}
for (const dir of ['lib', 'WAProto', 'scripts', 'test']) check(dir);
console.log(`Syntax checked ${count} JavaScript files`);
