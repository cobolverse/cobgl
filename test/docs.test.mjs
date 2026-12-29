// The documentation keeps up with the code: AGENTS.md names every module and no file that is gone, and
// README.md every public function that makes or loads something.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const at = path => new URL(`../${path}`, import.meta.url), read = path => fs.readFileSync(at(path), 'utf8');
const agents = read('AGENTS.md'), readme = read('README.md');

test('AGENTS.md has every module in src/, and every path it names is there', () => {
  for (const f of fs.readdirSync(at('src'))) assert.ok(agents.includes(`\`src/${f}\``), `AGENTS.md has no row for src/${f}`);
  const table = agents.split('## Where things live')[1].split('\n## ')[0];
  for (const [, path] of table.matchAll(/`((?:src|test|site|cobol|demo|bench|vendor)\/[^`]*)`/g)) assert.ok(fs.existsSync(at(path)), `AGENTS.md names ${path}, which isn't there`);
});

test('README.md has every public function that makes or loads something', async () => {
  for (const file of Object.values(JSON.parse(read('package.json')).exports)) {
    const names = Object.keys(await import(at(file))).filter(n => /^(create|load)[A-Z]/.test(n));
    for (const n of names) assert.match(readme, new RegExp(`\\b${n}\\b`), `README.md doesn't say what ${n} (${file}) is`);
  }
});
