import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { compile, CobolError } from '../src/cobgl.js';

const file = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const card = s => s.split('\n').map(l => l && (l[0] === '*' ? '      ' + l : '       ' + l)).join('\n');
// A small pixel program: local storage, extra linkage, statements, more paragraphs.
const pixel = ({ ws = '', local = '', link = '', body = '    MOVE 1 TO R', more = '' }) => card(
`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
WORKING-STORAGE SECTION.
${ws}
LOCAL-STORAGE SECTION.
01 A COMP-1.
01 I PIC S9(9) COMP-5.
${local}
LINKAGE SECTION.
01 PIXEL.
   05 PX COMP-1.
   05 PY COMP-1.
${link}
01 TINT.
   05 R COMP-1.
PROCEDURE DIVISION USING PIXEL TINT.
MAIN-LINE.
${body}
    GOBACK.
${more}`);
const TABLE = `01 PICTURE-IN.
   05 SPOT-Y OCCURS 8 TIMES.
      10 SPOT-X OCCURS 8 TIMES.
         15 RED COMP-1.
         15 GREEN COMP-1.`;

// Khronos's own checker, when it is installed.
const validator = ['glslangValidator', 'glslang'].find(v => !spawnSync(v, ['--version']).error);
function valid(code, stage = 'frag') {
  if (!validator) { assert.ok(!process.env.CI, 'CI needs glslangValidator'); return; }
  const r = spawnSync(validator, ['--stdin', '-S', stage], { input: code, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr + code);
}

test('the examples are valid GLSL ES 3.00', () => {
  valid(compile(file('../examples/PLASMA.cob')).code);
  const v = compile(file('../examples/TRIANGLE.cob'));
  assert.match(v.code, /gl_Position/); valid(v.code, 'vert');
});

test('linkage becomes uniforms, the fragment coordinate and the colour', () => {
  const r = compile(file('../examples/PLASMA.cob'));
  assert.equal(r.program, 'PLASMA');
  assert.deepEqual(r.uniforms.map(u => u.name), ['SCREEN-W', 'SCREEN-H', 'CLOCK']);
  assert.deepEqual(r.samplers, []);
});

test('a table in LINKAGE is a texture, and its fields are channels', () => {
  const r = compile(pixel({ link: TABLE, body: '    COMPUTE R = RED(2, 3) + GREEN(I + 1, 1)' }));
  assert.deepEqual(r.samplers.map(s => s.name), ['PICTURE-IN']);
  assert.match(r.code, /texelFetch\(tex_PICTURE_IN, ivec2\(3 - 1, 2 - 1\), 0\)\.r/); valid(r.code);
});

test('loops of every shape are valid GLSL', () => valid(compile(pixel({ body: `    PERFORM VARYING I FROM 1 BY 1 UNTIL I > 3
        IF I = 2
            EXIT PERFORM CYCLE
        END-IF
        ADD 1 TO R
    END-PERFORM
    PERFORM WITH TEST AFTER VARYING A FROM 1 BY 0.5 UNTIL A > 3
        ADD 1 TO R
    END-PERFORM
    PERFORM WITH TEST AFTER UNTIL R > 3
        ADD 1 TO R
    END-PERFORM
    PERFORM 3 TIMES
        ADD 1 TO R
    END-PERFORM
    PERFORM UNTIL R > 90
        ADD A TO R
    END-PERFORM
    COMPUTE R = R ** 5 + A ** 2.5 + FUNCTION MOD(I, 3)` })).code));

test('names cannot collide with GLSL, with helpers or with each other', () =>
  valid(compile(pixel({ local: '01 POW5 COMP-1.\n01 DO-IT COMP-1.\n01 VEC4 COMP-1.\n01 2ND COMP-1.',
    body: '    MOVE 2 TO VEC4 POW5 DO-IT 2ND\n    PERFORM IT\n    COMPUTE R = VEC4 ** 5 + POW5 + DO-IT + 2ND', more: 'IT.\n    ADD 1 TO A.' })).code));

test('paragraphs nobody performs are dropped', () =>
  assert.doesNotMatch(compile(pixel({ more: 'SPARE.\n    ADD 1 TO A.' })).code, /SPARE/));

test('COPY REPLACING', () => {
  const r = compile(pixel({ local: 'COPY SPOT REPLACING ==TAG-X== BY ==SUN-X==.', body: '    MOVE SUN-X TO R' }), { books: { SPOT: card('01 TAG-X COMP-1 VALUE 0.25.') } });
  assert.deepEqual(r.copied, ['SPOT']); assert.match(r.code, /SUN_X = 0\.25/);
});

const refused = (what, options, message, line) => test(`refuses ${what}`, () =>
  assert.throws(() => compile(pixel(options)), e => e instanceof CobolError && message.test(e.message) && e.line > 0 && (!line || e.line === line)));
refused('a missing paragraph', { body: '    PERFORM NOWHERE' }, /no paragraph called NOWHERE/, 19);
refused('an undefined name', { body: '    MOVE NOPE TO R' }, /NOPE is not defined/, 19);
refused('recursion', { body: '    PERFORM LOOP-A', more: 'LOOP-A.\n    PERFORM LOOP-A.' }, /performs itself/);
refused('writing to WORKING-STORAGE', { ws: '01 W COMP-1.', body: '    MOVE 1 TO R W' }, /WORKING-STORAGE/);
refused('writing to a texture', { link: TABLE, body: '    MOVE 1 TO R RED(1, 1)' }, /texture/);
refused('text moved to a number', { local: '01 S PIC X(4).', body: '    MOVE S TO R' }, /R is a number, and this moves text to it/, 19);
refused('reserved words as names', { local: '01 DAY COMP-1.' }, /reserved word/);
refused('a verb it does not know', { body: '    ACCEPT A' }, /found ACCEPT/);
refused('DISPLAY, which needs the C target', { body: '    MOVE 1 TO R\n    DISPLAY "hi"' }, /DISPLAY needs the C target/, 20);
refused('CALL, which needs the C target', { body: '    MOVE 1 TO R\n    CALL "abs" USING BY VALUE I' }, /CALL needs the C target/, 20);
refused('PIC N', { local: '01 S PIC N(4).' }, /PIC N\(4\) isn't supported/);
refused('a wrong number of subscripts', { link: TABLE, body: '    MOVE RED(1) TO R' }, /needs 2 subscripts/);

test('text past column 72 does not exist', () => {
  const long = '           MOVE 1 TO A'.padEnd(72) + 'GARBAGE';
  compile(pixel({}).replace('           MOVE 1 TO R', long + '\n           MOVE A TO R'));
});

test('linkage says how to fill the LINKAGE SECTION, on both back ends', () => {
  const src = pixel({ link: TABLE, body: '    MOVE RED(2, 1) TO R' });
  for (const target of ['glsl', 'js']) {
    const { linkage } = compile(src, { target });
    const red = linkage.flatMap(r => r.fields).find(f => f.name === 'RED');
    assert.equal(red.dims.length, 2); assert.ok(red.id); assert.match(red.type, /^(int|float)$/);
    assert.ok(linkage.some(r => r.name === 'PIXEL'));
  }
});

test('the command line', () => {
  const cli = new URL('../bin/cobgl.mjs', import.meta.url).pathname, eg = f => new URL('../examples/' + f, import.meta.url).pathname;
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8' });
  assert.match(run(eg('PLASMA.cob')).stdout, /^#version 300 es/);
  const ok = run('--check', eg('PLASMA.cob'), eg('TRIANGLE.cob'));
  assert.equal(ok.status, 0); assert.equal(ok.stdout, ''); assert.match(ok.stderr, /TRIANGLE, \d+ lines/);
  const bad = run(new URL('driver.cob', import.meta.url).pathname);
  assert.equal(bad.status, 1); assert.match(bad.stderr, /driver\.cob:\d+: /);
  assert.equal(run().status, 2); assert.equal(run('nowhere.cob').status, 2);
});
