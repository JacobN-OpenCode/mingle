// Checks that Mingle still fits a Signal build: node scripts/check-signal.mjs [app.asar] [electron binary]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findAsar } = require('../src/signal.cjs');
const { patches } = require('../src/patches.cjs');
const { openThemes } = require('../src/themes.cjs');

const asarPath = process.argv[2] ?? findAsar();
const asar = fs.readFileSync(asarPath);
const header = JSON.parse(asar.toString('utf8', 16, 16 + asar.readUInt32LE(12)));
const read = (file) => {
  const entry = file.split('/').reduce((node, name) => node?.files?.[name], header);
  if (!entry) return '';
  const from = 8 + asar.readUInt32LE(4) + Number(entry.offset);
  return asar.toString('utf8', from, from + entry.size);
};

const problems = [];
for (const { id, file, find } of patches) {
  const hits = read(file).match(find)?.length ?? 0;
  if (hits !== 1) problems.push(`patch "${id}" matched ${hits} times in ${file}`);
}

const css = read('stylesheets/manifest.css') + read('stylesheets/tailwind.css');
for (const { id, vars } of openThemes('').list()) {
  for (const name of Object.keys(vars)) if (!css.includes(`${name}:`)) problems.push(`theme "${id}" uses missing ${name}`);
}

const binary = process.argv[3] ?? (process.platform === 'win32' ? path.join(path.dirname(asarPath), '../Signal.exe') : undefined);
const ours = require('../package.json').devDependencies.electron;
const theirs = binary && fs.readFileSync(binary).toString('latin1').match(/Electron\/(\d+\.\d+\.\d+)/)?.[1];
if (binary && !theirs) problems.push('could not find which Electron version Signal uses');
if (theirs && theirs !== ours) problems.push(`Signal uses Electron ${theirs}, Mingle uses ${ours}`);

const { version } = JSON.parse(read('package.json'));
console.log(`Signal ${version}, Electron ${theirs ?? 'not checked'}`);
for (const problem of problems) console.error(`- ${problem}`);
console.log(problems.length ? 'Mingle needs an update' : 'Mingle fits this version');
process.exit(problems.length ? 1 : 0);
