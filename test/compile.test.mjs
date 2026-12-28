import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { compile, withDial, pack, scaled, readFixed, CobolError } from '../src/cobgl.js';
import { LIBRARY } from '../src/library.js';
import { measure } from '../src/sound.js';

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

test('a MOVE of one whole texel reads it once', () => {
  const r = compile(pixel({ link: TABLE, local: '01 TWO.\n   05 T-R COMP-1.\n   05 T-G COMP-1.', body: '    MOVE SPOT-X(I + 1, 2) TO TWO\n    COMPUTE R = T-R + T-G' }));
  assert.equal(r.code.match(/texelFetch/g).length, 1);
  assert.match(r.code, /vec4 texel_1 = texelFetch\(tex_PICTURE_IN, ivec2\(2 - 1, \(I \+ 1\) - 1\), 0\); T_R = texel_1\.r; T_G = texel_1\.g;/); valid(r.code);
  // A texel to a group laid out another way is still an error.
  assert.throws(() => compile(pixel({ link: TABLE, local: '01 TWO.\n   05 T-R COMP-1.', body: '    MOVE SPOT-X(1, 2) TO TWO\n    MOVE T-R TO R' })), /laid out differently/);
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

test('a - in column 7 continues a literal or a word', () => {
  const lines = readFixed([
    '       01 T PIC X(80) VALUE "AB'.padEnd(72, ' ') + 'SEQUENCE',
    '      -    "CD"".',
    '       PERFORM VARY',
    '      -          ING I FROM 1 BY 1',
  ].join('\n'), 'T');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, '01 T PIC X(80) VALUE "AB' + ' '.repeat(41) + 'CD"".');
  assert.equal(lines[1].text, 'PERFORM VARYING I FROM 1 BY 1');
  assert.throws(() => readFixed('       DISPLAY "AB\n      -    CD"', 'T'), /has to go on with "/);
});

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

refused('decimals that need more than eighteen digits on a GPU', { local: '01 D PIC S9(7)V99 COMP-5.\n01 E PIC S9(7)V99 COMP-5.', body: '    COMPUTE D = D * E * D + 1\n    MOVE 1 TO R' }, /27 digits along the way, and cobgl works to 18 on a GPU/, 20);
refused('a wide answer in an item a GPU can\'t hold', { local: '01 D PIC S9(7)V99 COMP-5.\n01 F PIC S9(10)V99 COMP-5.', body: '    COMPUTE F = D * D\n    MOVE 1 TO R' }, /F has 12 digits, and a GPU's items hold nine/, 20);

test('decimals past nine digits along the way are two whole numbers on a GPU, and JavaScript does the same', () => {
  const local = '01 D PIC S9(7)V99 COMP-5 VALUE 9000000.01.\n01 E PIC S9(7)V99 COMP-5 VALUE 8000000.25.\n01 F PIC S9(7)V99 COMP-5 VALUE -6999999.5.\n01 G PIC S9(7)V99 COMP-5.';
  const body = '    COMPUTE G = D + E + F - 9999999.99\n    IF D * E > 72000000000000\n        COMPUTE G ROUNDED = (D + E) / -3\n    END-IF\n    COMPUTE R = G';
  const { code } = compile(pixel({ local, body }));
  assert.match(code, /ivec2 w_add\(ivec2 a, ivec2 b\)/); assert.match(code, /w_cmp\(w_mul\(/); valid(code);
  const js = new Function(compile(pixel({ local, body }).replace('PROCEDURE DIVISION USING PIXEL TINT.', 'PROCEDURE DIVISION USING TINT.').replace(/01 PIXEL\.\n.*\n.*\n/, ''), { target: 'js' }).code)();
  js.RUN();
  // 17000000.26 / -3 is -5666666.7533..., rounded away from zero. The rounding digit is the tenth,
  // which a nine-digit item had no room for before.
  assert.equal(js.L.R, -5666666.75);
});
test('a product of a price and a rate written with zeros on the end', () => {
  const js = new Function(compile(card(`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
LINKAGE SECTION.
01 PRICE PIC S9(7)V99 COMP-5.
01 TOTAL PIC S9(7)V99 COMP-5.
PROCEDURE DIVISION USING PRICE TOTAL.
MAIN-LINE.
    COMPUTE TOTAL = PRICE * 0.0006000
    GOBACK.`), { target: 'js' }).code)();
  js.L.PRICE = 1234567.89; js.RUN();
  assert.equal(js.L.TOTAL, 740.74);
});
refused('a division inside a bigger expression with decimals', { local: '01 D PIC S9(3)V99 COMP-5.', body: '    COMPUTE D = D / 3 + 1\n    MOVE 1 TO R' }, /Divide on its own first/, 19);
refused('decimals moved to text', { local: '01 G.\n   05 S PIC X(4).\n   05 D PIC 9(2)V99.', body: '    MOVE D TO S\n    MOVE 1 TO R' }, /D has decimals \(V\)/);
refused('decimals in a texture', { link: '01 PICTURE-IN.\n   05 SPOT OCCURS 8 TIMES.\n      10 LEVEL PIC S9V99 COMP-5.', body: '    MOVE LEVEL(1) TO R' }, /LEVEL has decimals \(V\), and a texture/);
refused('decimals as the colour', { link: '01 SHADE.\n   05 S PIC S9V99 COMP-5.', body: '    MOVE 1 TO R\n    MOVE 1 TO S' }, /S has decimals \(V\), so it can't be the colour/);

test('decimals: the digits are a whole number, and the GLSL is valid', () => {
  const src = pixel({ local: '01 P PIC S9(3)V99 COMP-5 VALUE 12.34.\n01 Q PIC S9(3)V9(3) COMP-5.', ws: '01 RATE PIC SV9(4) VALUE .0875.',
    body: '    COMPUTE Q ROUNDED = P * RATE\n    DIVIDE P BY 3 GIVING Q\n    IF Q > 4.1 AND P = 12.345 OR P = 12.340\n        COMPUTE R = Q\n    END-IF' });
  const { code } = compile(src);
  assert.match(code, /int P = 1234;/); assert.match(code, /RATE\[1\] = int\[1\]\(875\)|875/);
  // 12.345 has three decimals, and 12.340 two: a zero on the end changes nothing.
  assert.match(code, /\(P \* 10\) == 12345/); assert.match(code, /P == 1234\b/);
  valid(code);
});

test('a decimal from the page: a uniform the stage scales, and a number in L', () => {
  const src = pixel({ link: '01 PRICE PIC S9(3)V99 COMP-5.', body: '    COMPUTE R = PRICE * 2' });
  assert.deepEqual(compile(src).uniforms.find(u => u.name === 'PRICE'), { name: 'PRICE', id: 'PRICE', type: 'int', scale: 2 });
  const js = compile(card(`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
LINKAGE SECTION.
01 PRICE PIC S9(3)V99 COMP-5.
01 TOTAL PIC S9(3)V99 COMP-5.
01 RATES.
   05 RATE PIC SV999 COMP-5 OCCURS 2 TIMES.
PROCEDURE DIVISION USING PRICE TOTAL RATES.
MAIN-LINE.
    COMPUTE TOTAL ROUNDED = PRICE * 1.5
    ADD RATE(1) RATE(2) TO TOTAL
    GOBACK.`), { target: 'js' });
  const p = new Function(js.code)();
  p.L.PRICE = 2.35; p.L.RATE.set([0.1, -0.025]); p.RUN();
  // 3.525 rounds to 3.53, and 3.53 + 0.075 is cut to 3.60.
  assert.equal(p.L.TOTAL, 3.6);
  assert.equal(p.L.PRICE, 2.35);
});

test('a decimal VALUE is a dial, and withDial writes its decimals', () => {
  const src = pixel({ ws: '01 GAIN PIC S9V99 COMP-5 VALUE 1.25.', body: '    COMPUTE R = GAIN' }), [dial] = compile(src).dials;
  assert.equal(dial.value, 1.25); assert.equal(dial.scale, 2);
  assert.match(withDial(src, dial, 2.5), /VALUE 2\.50\./);
  assert.match(withDial(src, dial, -0.129), /VALUE -0\.12\./);
});

test('scaled is what a decimal item holds: cut, not rounded, unless asked', () => {
  assert.equal(scaled(12.34, 2), 1234); assert.equal(scaled(-2.999, 2), -299); assert.equal(scaled(2.995, 2, true), 300);
  assert.equal(scaled(7, 3), 7000); assert.equal(scaled(1e-7, 2), 0); assert.equal(scaled(2.9, 0), 2);
});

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

test('every letter of DRAW-TEXT has its eight rows', () => {
  const glyphs = LIBRARY['DRAW-TEXT'].match(/VALUE X"[0-9A-F]*"/g);
  assert.equal(glyphs.length, 95);
  for (const [i, g] of glyphs.entries()) assert.equal(g.length, 'VALUE X""'.length + 16, `letter ${String.fromCharCode(32 + i)}`);
  assert.equal(glyphs[101 - 32], 'VALUE X"00001E333F031E00"');         // e
});

const sub = (linkage, using, body) => card(`IDENTIFICATION DIVISION.\nPROGRAM-ID. SUBPROGRAM.\nDATA DIVISION.\nLINKAGE SECTION.\n${linkage}\nPROCEDURE DIVISION USING ${using}.\nMAIN-LINE.\n${body}\n    GOBACK.`);
const N = '01 N PIC S9(9) COMP-5.', X4 = '01 S PIC X(4).';
for (const [what, source, body, message] of [
  ['too few arguments', sub(N, 'N', '    ADD 1 TO N'), '    CALL "SUBPROGRAM"', /takes 1 argument, not 0/],
  ['a float for a whole number', sub(N, 'N', '    ADD 1 TO N'), '    CALL "SUBPROGRAM" USING A', /N and A are laid out differently/],
  ['numbers for text', sub(X4, 'S', '    MOVE SPACE TO S'), '    CALL "SUBPROGRAM" USING A', /S is text, and A is numbers/],
  ['text that is too short', sub(X4, 'S', '    MOVE SPACE TO S'), '    CALL "SUBPROGRAM" USING "AB"', /S is 4 bytes, and this CALL passes 2/],
  ['writing to a literal', sub(X4, 'S', '    MOVE SPACE TO S'), '    CALL "SUBPROGRAM" USING "ABCD"', /can't be written to/],
  ['BY VALUE', sub(N, 'N', '    ADD 1 TO N'), '    CALL "SUBPROGRAM" USING BY VALUE I', /BY VALUE is for the C library/],
  ['a program that CALLs itself', sub(N, 'N', '    CALL "SUBPROGRAM" USING N'), '    CALL "SUBPROGRAM" USING I', /calling itself/],
]) test(`CALL refuses ${what}`, () => assert.throws(() => compile(pixel({ body: '    MOVE 1 TO R\n' + body }), { programs: { SUBPROGRAM: source } }), e => e instanceof CobolError && message.test(e.message) && e.line > 0));

refused('a float of eight bytes among text', { local: '01 G.\n   05 S PIC X.\n   05 D COMP-2.', body: '    MOVE D TO R' }, /use COMP-1/);
refused('writing to text the page sets', { link: '01 LYRIC PIC X(4).', body: '    MOVE 1 TO R\n    MOVE "A" TO LYRIC' }, /LYRIC holds text, so it can't be the colour/);
refused('EXTERNAL without a page that keeps it', { ws: '01 G IS EXTERNAL.\n   05 H COMP-1.', body: '    MOVE H TO R' }, /memory: true/);

test('withDial changes one VALUE and stays inside column 72', () => {
  const src = pixel({ ws: '01 SPEED COMP-1 VALUE -1.5.', body: '    MOVE SPEED TO R' }), [dial] = compile(src).dials;
  assert.equal(dial.value, -1.5);
  assert.match(withDial(src, dial, 0.123456), /VALUE 0\.1235\./);
  assert.match(withDial(src, dial, 3), /VALUE 3\./);
  const tight = src.replace('01 SPEED COMP-1 VALUE -1.5.', '01 SPEED COMP-1 VALUE'.padEnd(59) + '-1.5.'), far = compile(tight).dials[0];
  const turned = withDial(tight, far, 12.34567);
  assert.ok(turned.split('\n')[far.line - 1].length <= 72); assert.ok(Math.abs(compile(turned).dials[0].value - 12.3) < 0.06);
});

test('pack fills a record as COBOL lays it out', () => {
  const [record] = compile(pixel({ link: '01 G.\n   05 S PIC X(3).\n   05 N PIC S9(3) COMP-3.\n   05 T PIC X(2) OCCURS 2 TIMES.', body: '    COMPUTE R = N + FUNCTION ORD(S(1:1))\n              + FUNCTION ORD(T(1)(1:1))' })).linkage.filter(r => r.name === 'G');
  assert.deepEqual([...pack(record, { S: 'A', N: -42, T: ['B', 'CD'] })], [65, 32, 32, 0x04, 0x2d, 66, 32, 67, 68, 0, 0, 0]);
});

test('pack writes a decimal\'s digits as GnuCOBOL does', () => {
  const [record] = compile(pixel({ link: '01 G.\n   05 S PIC X.\n   05 D PIC S9(2)V99.\n   05 P PIC 9V9 COMP-3.', body: '    COMPUTE R = D + P + FUNCTION ORD(S)' })).linkage.filter(r => r.name === 'G');
  assert.deepEqual([...pack(record, { S: 'A', D: -12.34, P: 0.75 })], [65, 0x31, 0x32, 0x33, 0x34 | 64, 0x00, 0x7f, 0]);
});

test('measure hears bass, and a beat only when it jumps', () => {
  const bins = new Uint8Array(1024), memory = {}, at = (s, bass) => { bins.fill(bass, 0, 8); return measure(bins, 48000, s, memory); };
  assert.equal(at(0, 20).BEAT, 0); assert.equal(at(0.02, 20).BEAT, 0);
  const hit = at(0.04, 240);
  assert.equal(hit.BEAT, 1); assert.ok(hit.BASS > 0.9 && hit.TREBLE === 0); assert.ok(hit.SPECTRUM[0] > hit.SPECTRUM[63]);
  assert.ok(at(0.2, 240).BEAT < 0.5);
});

test('the command line', () => {
  const cli = new URL('../bin/cobgl.mjs', import.meta.url).pathname, eg = f => new URL('../examples/' + f, import.meta.url).pathname;
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8' });
  assert.match(run(eg('PLASMA.cob')).stdout, /^#version 300 es/);
  const ok = run('--check', eg('PLASMA.cob'), eg('TRIANGLE.cob'));
  assert.equal(ok.status, 0); assert.equal(ok.stdout, ''); assert.match(ok.stderr, /TRIANGLE, \d+ lines/);
  const lib = ['-I', new URL('programs', import.meta.url).pathname], calls = new URL('calls.cob', import.meta.url).pathname;
  assert.equal(run('-t', 'js', ...lib, calls).status, 0); assert.equal(run('-t', 'js', calls).status, 1);
  const bad = run(new URL('driver.cob', import.meta.url).pathname);
  assert.equal(bad.status, 1); assert.match(bad.stderr, /driver\.cob:\d+: /);
  assert.equal(run().status, 2); assert.equal(run('nowhere.cob').status, 2);
});

test('a number MOVEd to an edited picture is written for showing, and the picture is text', () => {
  const pics = ['ZZ,ZZ9.99-', '$$$,$$9.99', '9(3)CR', '-(5)9', 'ZZZ.ZZ', '***,**9.99', '99/99/99', '+++9', '$ZZ9V99'];
  const js = new Function(compile(card(`IDENTIFICATION DIVISION.
PROGRAM-ID. T.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 SHOWN.
${pics.map((p, i) => `   05 E${i} PIC ${p}.`).join('\n')}
LINKAGE SECTION.
01 V PIC S9(7)V99 COMP-5.
01 OUT PIC X(80).
PROCEDURE DIVISION USING V OUT.
MAIN-LINE.
${pics.map((_, i) => `    MOVE V TO E${i}`).join('\n')}
    MOVE SHOWN TO OUT
    GOBACK.`), { target: 'js' }).code)();
  const show = v => { js.L.V = v; js.RUN(); return new TextDecoder().decode(js.L.OUT).trimEnd(); };
  assert.equal(show(-1234.5), ' 1,234.50- $1,234.50234CR -1234234.50**1,234.5000/12/34-234$23450');
  assert.equal(show(0.05), '     0.05      $0.05000       0   .05******0.0500/00/00  +0$  005');
  assert.equal(show(0), '     0.00      $0.00000       0      ******0.0000/00/00  +0$  000');
  const glsl = compile(pixel({ local: `01 SHOWN.\n${pics.map((p, i) => `   05 E${i} PIC ${p}.`).join('\n')}`, body: `${pics.map((_, i) => `    COMPUTE E${i} = PX * 100.25 - 7`).join('\n')}\n    COMPUTE R = FUNCTION ORD(E0(3:1))` })).code;
  assert.doesNotMatch(glsl, /__/); valid(glsl);
});
