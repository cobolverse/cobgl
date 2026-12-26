// The same source through cobgl and through GnuCOBOL has to give the same
// answers. Skipped if there is no cobc, unless CI says there must be one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile } from '../src/cobgl.js';
import { LIBRARY } from '../src/library.js';
import { INPUTS, called } from './programs.mjs';

const here = f => new URL(f, import.meta.url).pathname;
const none = spawnSync('cobc', ['--version']).error && !process.env.CI;

for (const [file, programs] of [['language.cob', {}], ['bytes.cob', {}], ['calls.cob', called], ['decimals.cob', {}]]) {
  test(`${file}: cobgl agrees with GnuCOBOL`, { skip: none && 'no cobc here' }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobgl-')), exe = path.join(dir, 'driver');
    const source = fs.readFileSync(here(file), 'utf8'), { code, program } = compile(source, { target: 'js', file, programs });
    // The driver CALLs LANGUAGE-TEST. Here it CALLs this one.
    const parts = { 'driver.cob': fs.readFileSync(here('driver.cob'), 'utf8').replace('LANGUAGE-TEST', program), ...Object.fromEntries(Object.entries({ ...programs, ...LIBRARY }).map(([n, s]) => [`${n}.cob`, s])) };
    for (const [n, s] of Object.entries(parts)) fs.writeFileSync(path.join(dir, n), s);
    execFileSync('cobc', ['-x', '-o', exe, path.join(dir, 'driver.cob'), here(file), ...Object.keys(parts).slice(1).map(n => path.join(dir, n))], { stdio: 'pipe' });
    for (const [a, b] of INPUTS) {
      const want = execFileSync(exe, [String(a), String(b)], { encoding: 'utf8' }).trim().split('\n').map(Number);
      const p = new Function(code)();
      p.L.A = a; p.L.B = b; p.RUN();
      want.forEach((w, i) => assert.ok(Math.abs(w - p.L.ANS[i]) < 2e-6 * Math.max(1, Math.abs(w) / 10), `A=${a} B=${b} ANS(${i + 1}): GnuCOBOL ${w}, cobgl ${p.L.ANS[i]}`));
    }
    fs.rmSync(dir, { recursive: true });
  });
}
