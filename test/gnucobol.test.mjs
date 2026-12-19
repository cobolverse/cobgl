// The same source through cobgl and through GnuCOBOL has to give the same
// answers. Skipped if there is no cobc, unless CI says there must be one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile } from '../src/cobgl.js';

const here = f => new URL(f, import.meta.url).pathname;
const none = spawnSync('cobc', ['--version']).error && !process.env.CI;

test('language.cob: cobgl agrees with GnuCOBOL', { skip: none && 'no cobc here' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobgl-')), exe = path.join(dir, 'driver');
  execFileSync('cobc', ['-x', '-o', exe, here('driver.cob'), here('language.cob')], { stdio: 'pipe' });
  const { code } = compile(fs.readFileSync(here('language.cob'), 'utf8'), { target: 'js', file: 'language.cob' });
  for (const [a, b] of [[1, 2], [-2.5, 0.75], [3, -1], [0, 0], [2.9, 2.9], [-1, 7], [4, 5], [2, 0.125]]) {
    const want = execFileSync(exe, [String(a), String(b)], { encoding: 'utf8' }).trim().split('\n').map(Number);
    const p = new Function(code)();
    p.L.A = a; p.L.B = b; p.RUN();
    want.forEach((w, i) => assert.ok(Math.abs(w - p.L.ANS[i]) < 2e-6, `A=${a} B=${b} ANS(${i + 1}): GnuCOBOL ${w}, cobgl ${p.L.ANS[i]}`));
  }
  fs.rmSync(dir, { recursive: true });
});
