// The C target, held to GnuCOBOL: the same source through both has to give the
// same answers. Skipped if there is no cobc or no cc, unless CI says there must be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile, CobolError } from '../src/cobgl.js';

const here = f => new URL(f, import.meta.url).pathname;
const has = cmd => !spawnSync(cmd, ['--version']).error;
const none = (!has('cobc') || !has('cc')) && !process.env.CI;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cobgl-c-'));
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opt });

test('text.cob: the C target prints what GnuCOBOL prints', { skip: none && 'no cobc or cc here' }, () => {
  const dir = tmp(), src = here('text.cob');
  run('cobc', ['-x', '-fstatic-call', '-o', path.join(dir, 'ref'), src]);
  fs.writeFileSync(path.join(dir, 'text.c'), compile(fs.readFileSync(src, 'utf8'), { target: 'c', file: 'text.cob' }).code);
  run('cc', ['-O2', '-Wall', '-Wextra', '-Werror', '-o', path.join(dir, 'mine'), path.join(dir, 'text.c')]);
  const want = run(path.join(dir, 'ref'), []), got = run(path.join(dir, 'mine'), []);
  assert.equal(got, want);
  assert.match(got, /the end\.\n$/);
  fs.rmSync(dir, { recursive: true });
});

test('language.cob as a C subprogram, called by GnuCOBOL, agrees with GnuCOBOL', { skip: none && 'no cobc or cc here' }, () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'language.c'), compile(fs.readFileSync(here('language.cob'), 'utf8'), { target: 'c', file: 'language.cob' }).code);
  run('cc', ['-fsyntax-only', '-Wall', '-Wextra', '-Werror', path.join(dir, 'language.c')]);
  run('cobc', ['-x', '-fstatic-call', '-o', path.join(dir, 'mine'), here('driver.cob'), path.join(dir, 'language.c'), '-lm']);
  run('cobc', ['-x', '-o', path.join(dir, 'ref'), here('driver.cob'), here('language.cob')]);
  for (const [a, b] of [[1, 2], [-2.5, 0.75], [3, -1], [0, 0], [2.9, 2.9], [-1, 7], [4, 5], [2, 0.125]]) {
    const want = run(path.join(dir, 'ref'), [String(a), String(b)]).trim().split('\n').map(Number);
    const got = run(path.join(dir, 'mine'), [String(a), String(b)]).trim().split('\n').map(Number);
    want.forEach((w, i) => assert.ok(Math.abs(w - got[i]) < 2e-6, `A=${a} B=${b} ANS(${i + 1}): GnuCOBOL ${w}, C ${got[i]}`));
  }
  fs.rmSync(dir, { recursive: true });
});

const card = s => s.split('\n').map(l => l && '       ' + l).join('\n');
const prog = (data, body) => card(`IDENTIFICATION DIVISION.\nPROGRAM-ID. T.\nDATA DIVISION.\nWORKING-STORAGE SECTION.\n${data}\nPROCEDURE DIVISION.\nMAIN-LINE.\n${body}\n    STOP RUN.`);
const refusedC = (what, data, body, message) => test(`the C target refuses ${what}`, () =>
  assert.throws(() => compile(prog(data, body), { target: 'c' }), e => e instanceof CobolError && message.test(e.message) && e.line > 0));
refusedC('DISPLAY of a number', '01 N BINARY-LONG.', '    DISPLAY N', /DISPLAY of a number/);
refusedC('COMP, which GnuCOBOL keeps big-endian', '01 N PIC S9(4) COMP.', '    MOVE 1 TO N', /big-endian/);
refusedC('numbers in DISPLAY form', '01 N PIC 9(4).', '    MOVE 1 TO N', /DISPLAY form/);
refusedC('text moved to a number', '01 N BINARY-LONG.', '    MOVE "1" TO N', /MOVE of text/);
refusedC('a REDEFINES of the wrong item', '01 A PIC X(4).\n01 B PIC X(4).\n01 C REDEFINES A PIC X(4).', '    MOVE "x" TO C', /isn't the item before it/);
refusedC('a linkage item outside USING', '01 A PIC X.\nLINKAGE SECTION.\n01 L PIC X.', '    MOVE "x" TO A', /no PROCEDURE DIVISION USING/);

test('the C target is plain C that a compiler takes without a warning', { skip: !has('cc') && !process.env.CI && 'no cc here' }, () => {
  const dir = tmp();
  for (const f of ['text.cob', 'language.cob']) {
    fs.writeFileSync(path.join(dir, 'x.c'), compile(fs.readFileSync(here(f), 'utf8'), { target: 'c', file: f }).code);
    run('cc', ['-std=gnu11', '-fsyntax-only', '-Wall', '-Wextra', '-Werror', path.join(dir, 'x.c')]);
  }
  fs.rmSync(dir, { recursive: true });
});

test('a scan for one byte is a call of the C library, unless its subscript shares a record with what it reads', () => {
  const code = compile(fs.readFileSync(here('text.cob'), 'utf8'), { target: 'c', file: 'text.cob' }).code;
  assert.equal(code.match(/cob_scan\(cob_p\d+, /g).length, 5);
  // a scan for one of a few bytes, or past them, or up to a limit, is cob_span
  assert.equal(code.match(/cob_span\(cob_p\d+, /g).length, 8);
  // SR-AT is in SCAN-REC with SR-TEXT, so stepping it is left as a loop.
  const scans = compile(`       IDENTIFICATION DIVISION.
       PROGRAM-ID. S.
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 R.
          05 AT-X BINARY-LONG VALUE 1.
          05 T    PIC X(8) VALUE "ab!".
       01 V BINARY-LONG VALUE 1.
       PROCEDURE DIVISION.
       MAIN-PARA.
           PERFORM UNTIL T(AT-X:1) = "!"
               ADD 1 TO AT-X
           END-PERFORM
           PERFORM UNTIL T(V:1) = "!" OR V > 8
               ADD 1 TO V
           END-PERFORM
           PERFORM UNTIL T(V:1) = "!"
               ADD 2 TO V
           END-PERFORM
           STOP RUN.
`, { target: 'c', file: 's.cob' }).code;
  assert.doesNotMatch(scans, /cob_scan\(cob_p/);
  // only the second loop, whose V is a record of its own, is a scan: one up to a limit
  assert.equal(scans.match(/cob_span\(cob_p\d+, /g).length, 1);
  assert.match(scans, /cob_span\(cob_p\d+, \(8 \+ 1\) - /);
});
