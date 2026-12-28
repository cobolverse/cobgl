// The GLSL, run by a real WebGL 2 in Chrome: the answers GnuCOBOL and the
// JavaScript back end agree on, out of a shader, and everything the stage promises.
// Skipped where there is no Playwright, unless GPU=1 says there must be one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { compile } from '../src/cobgl.js';
import { INPUTS, called } from './programs.mjs';

const root = new URL('..', import.meta.url), require = createRequire(import.meta.url);
const file = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const card = s => s.split('\n').map(l => l && '       ' + l).join('\n');
let chromium, options = {}, browser, server, page;
try { ({ chromium } = require('playwright')); } catch { try { ({ chromium } = require('playwright-core')); options = { channel: 'chrome' }; } catch { if (process.env.GPU) throw new Error('GPU=1 needs playwright or playwright-core.'); } }
const skip = !chromium && 'no playwright here';

before(async () => {
  if (skip) return;
  server = createServer((q, res) => {
    const js = q.url.startsWith('/src/');
    res.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? fs.readFileSync(new URL('.' + q.url, root)) : '<!doctype html><title>t</title>');
  }).listen(0);
  // ANGLE=d3d11-warp draws through Direct3D 11, as most Windows machines do (WARP is Windows' own
  // software one), whose shader compiler refuses things SwiftShader takes.
  const angle = process.env.ANGLE ?? 'swiftshader';
  browser = await chromium.launch({ ...options, args: ['--use-gl=angle', `--use-angle=${angle}`, '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  page = await browser.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl ? (x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : 'no WebGL 2';
  });
  console.log(`# drawing with ${renderer}`);
  if (/d3d11/.test(angle) && !/Direct3D11|D3D11/i.test(renderer)) throw new Error(`ANGLE=${angle}, and Chrome drew with ${renderer}`);
  await page.evaluate(async () => {
    const { createStage } = await import('/src/stage.js');
    window.stage = (w, h, o) => createStage(document.createElement('canvas'), { size: [w, h], fullPrecision: true, ...o });
    window.red = (s, name) => Array.from(s.read(name)).filter((_, i) => i % 4 === 0);
    window.must = r => { if (!r.ok) throw new Error(`${r.error.file}:${r.error.line}: ${r.error.message}`); return r; };
  });
});
after(async () => { await browser?.close(); server?.close(); });

const pixel = ({ id = 'T', ws = '', local = '', link = '', body, more = '' }) => card(`IDENTIFICATION DIVISION.
PROGRAM-ID. ${id}.
DATA DIVISION.
WORKING-STORAGE SECTION.
${ws}
LOCAL-STORAGE SECTION.
01 I PIC S9(9) COMP-5.
01 J PIC S9(9) COMP-5.
${local}
LINKAGE SECTION.
01 PIXEL.
   05 PX COMP-1.
   05 PY COMP-1.
${link}
01 TINT.
   05 R COMP-1.
PROCEDURE DIVISION.
MAIN-LINE.
${body}
    GOBACK.
${more}`);
const PICTURE = name => `01 ${name}.
   05 ${name}-ROW OCCURS 64 TIMES.
      10 ${name}-DOT OCCURS 64 TIMES.
         15 ${name}-R COMP-1.
         15 ${name}-G COMP-1.
         15 ${name}-B COMP-1.`;

// A GPU's SIN may be off by 1 in 2048, and Chrome's software one takes some of that.
for (const [f, programs, slack] of [['language.cob', {}, 5e-4], ['bytes.cob', {}, 1e-6], ['calls.cob', called, 1e-6], ['decimals.cob', {}, 1e-6]]) {
  test(`${f} gives the same answers on a GPU`, { skip }, async () => {
    const source = file(f), js = compile(source, { target: 'js', programs });
    const wrapper = pixel({ local: '01 ANSWERS.\n   05 ANS COMP-2 OCCURS 60 TIMES.', link: '01 INPUTS.\n   05 A COMP-2.\n   05 B COMP-2.',
      body: `    CALL "${js.program}" USING INPUTS ANSWERS\n    COMPUTE I = PX + 0.5\n    MOVE ANS(I) TO R` });
    const got = await page.evaluate(([w, p, inputs]) => {
      const s = stage(60, 1, { programs: p });
      must(s.edit(w));
      return inputs.map(([A, B]) => { s.reset(); s.frame({ A, B }); return red(s); });
    }, [wrapper, { ...programs, [js.program]: source }, INPUTS]);
    // Chrome on Direct3D 11 (WARP, at least) counts DRAW-TEXT's ink wrong when the CALL is inside two
    // loops: 176 dots where there are 209, with DRAW-TEXT's own loop or without it. One loop, or one
    // CALL a pixel, comes out right. Until that is found, these two answers aren't held to it there.
    const loose = /d3d11/.test(process.env.ANGLE ?? '') && f === 'calls.cob' ? [15, 17] : [];
    INPUTS.forEach(([a, b], k) => {
      const p = new Function(js.code)(); p.L.A = a; p.L.B = b; p.RUN();
      p.L.ANS.forEach((w, i) => loose.includes(i + 1) || assert.ok(Math.abs(w - got[k][i]) <= slack * Math.max(1, Math.abs(w)), `A=${a} B=${b} ANS(${i + 1}): JavaScript ${w}, GPU ${got[k][i]}`));
    });
  });
}

test('WORKING-STORAGE is still there next frame, pixel by pixel, and reset() puts it back', { skip }, async () => {
  const source = pixel({ ws: '01 TICKS COMP-1 VALUE 10.\n01 MEMO.\n   05 MEMO-N PIC 9(4) VALUE 7.\n   05 MEMO-T PIC X(3) VALUE "ABC".\n01 MARKS.\n   05 MARK PIC S9(9) COMP-5 OCCURS 5 TIMES.',
    body: '    ADD PX TO TICKS\n    ADD 1 TO MEMO-N MARK(5)\n    IF MEMO-T = "ABC"\n        MOVE "XYZ" TO MEMO-T\n        ADD 1000 TO TICKS\n    END-IF\n    COMPUTE R = TICKS + MEMO-N * 10000 + MARK(5) * 100000' });
  const got = await page.evaluate(src => {
    const s = stage(3, 1), out = [];
    must(s.edit(src));
    s.frame(); out.push(red(s)); s.frame(); s.frame(); out.push(red(s));
    must(s.edit(src.replace('VALUE 10', 'VALUE 20').replace('* 10000 ', '* 10000 + 0 '))); s.frame(); out.push(red(s));      // an edit keeps it
    s.reset(); s.frame(); out.push(red(s));
    s.size = [2, 1]; s.frame(); out.push(red(s));
    return out;
  }, source);
  const at = (n, start, w = 3) => [0.5, 1.5, 2.5].slice(0, w).map(x => start + 1000 + n * x + (7 + n) * 10000 + n * 100000);
  assert.deepEqual(got, [at(1, 10), at(3, 10), at(4, 10), at(1, 20), at(1, 20, 2)]);
});

test('a program that IS INITIAL starts from its VALUEs every time', { skip }, async () => {
  const got = await page.evaluate(src => { const s = stage(1, 1); must(s.edit(src)); s.frame(); s.frame(); s.frame(); return red(s); },
    pixel({ id: 'T IS INITIAL', ws: '01 TICKS COMP-1 VALUE 5.', body: '    ADD 1 TO TICKS\n    MOVE TICKS TO R' }));
  assert.deepEqual(got, [6]);
});

test('an EXTERNAL record is the same one in every program', { skip }, async () => {
  const share = '01 SHARED IS EXTERNAL.\n   05 SHARED-N COMP-1.\n   05 SHARED-I PIC S9(9) COMP-5.';
  const got = await page.evaluate(([a, b]) => {
    const s = stage(2, 1); must(s.edit([{ pixel: a, to: 'ONE' }, { pixel: b }]));
    s.frame(); const first = red(s); s.frame(); return [first, red(s)];
  }, [pixel({ id: 'WRITER', ws: share, body: '    ADD PX TO SHARED-N\n    ADD 1 TO SHARED-I\n    MOVE 0 TO R' }), pixel({ id: 'READER', ws: share, body: '    COMPUTE R = SHARED-N + SHARED-I * 100' })]);
  assert.deepEqual(got, [[100.5, 101.5], [201, 203]]);
});

test('a pass can draw a picture that another reads, and LAST-FRAME is its own last one', { skip }, async () => {
  const got = await page.evaluate(([a, b]) => {
    const s = stage(4, 4); must(s.edit([{ pixel: a, to: 'GLOW', scale: 0.5 }, { pixel: b }]));
    s.frame(); const first = red(s); s.frame(); return [first, red(s), red(s, 'GLOW')];
  }, [pixel({ id: 'DIM', link: PICTURE('LAST-FRAME'), body: '    COMPUTE R = LAST-FRAME-R(1, 2) + PX + PY * 10' }),
    pixel({ id: 'LOOK', link: PICTURE('GLOW'), body: '    COMPUTE I = PX / 2 + 0.75\n    COMPUTE J = PY / 2 + 0.75\n    MOVE GLOW-R(J, I) TO R' })]);
  assert.deepEqual(got[2], [5.5 + 6.5, 6.5 + 6.5, 15.5 + 6.5, 16.5 + 6.5]);
  assert.deepEqual(got[0].slice(0, 4), [5.5, 5.5, 6.5, 6.5]);
  assert.deepEqual(got[1].slice(0, 4), [12, 12, 13, 13]);
});

test('a vertex program hands records to the pixel program', { skip }, async () => {
  const vertex = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. DOTS.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 LETTERS-4 PIC X(4) VALUE "ABCD".
LINKAGE SECTION.
01 VERTEX.
   05 VERTEX-NO PIC S9(9) COMP-5.
01 SPOT.
   05 SPOT-X COMP-1.
   05 SPOT-Y COMP-1.
01 POINT-SIZE COMP-1.
01 LETTER.
   05 LETTER-C PIC X.
   05 LETTER-N PIC 9(3).
01 SHADE.
   05 SHADE-A COMP-1.
   05 SHADE-N PIC S9(9) COMP-5.
PROCEDURE DIVISION USING VERTEX SPOT POINT-SIZE LETTER SHADE.
MAIN-LINE.
    COMPUTE SPOT-X = (VERTEX-NO + 0.5) / 2 - 1
    MOVE 0 TO SPOT-Y
    MOVE 1 TO POINT-SIZE
    MOVE LETTERS-4(VERTEX-NO + 1:1) TO LETTER-C
    COMPUTE LETTER-N = VERTEX-NO * 10
    COMPUTE SHADE-A = VERTEX-NO * 0.25
    MOVE VERTEX-NO TO SHADE-N
    GOBACK.`);
  const dots = pixel({ link: '01 LETTER.\n   05 LETTER-C PIC X.\n   05 LETTER-N PIC 9(3).\n01 SHADE.\n   05 SHADE-A COMP-1.\n   05 SHADE-N PIC S9(9) COMP-5.\n01 POINT-AT.\n   05 AT-X COMP-1.\n   05 AT-Y COMP-1.',
    body: '    COMPUTE R = FUNCTION ORD(LETTER-C) * 1000 + LETTER-N\n              + SHADE-A + SHADE-N * 100000 + AT-X + AT-Y' });
  const got = await page.evaluate(([v, p, base]) => {
    const s = stage(4, 1); must(s.edit([{ pixel: base }, { vertex: v, pixel: p, mode: 'points', count: 4, blend: 'add' }])); s.frame(); return red(s);
  }, [vertex, dots, pixel({ body: '    MOVE 0.5 TO R' })]);
  assert.deepEqual(got, [0, 1, 2, 3].map(i => 0.5 + (66 + i) * 1000 + i * 10 + i * 0.25 + i * 100000 + 1));
  const wrong = await page.evaluate(([v, p]) => stage(1, 1).edit([{ vertex: v, pixel: p }]), [vertex, dots.replace('SHADE-A COMP-1', 'SHADE-A PIC S9(9) COMP-5')]);
  assert.match(wrong.error.message, /SHADE is laid out differently/);
});

test('the page fills LINKAGE: numbers, text and tables', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1); must(s.edit(src));
    s.frame({ LYRIC: 'B', COUNTED: 42, HOW: 3, LEVELS: Float32Array.of(1, 2, 4), NOBODY: 1 }); const a = red(s)[0];
    s.frame({ 'LINE-TEXT': ['A', 'C'] }); return [a, red(s)[0]];
  }, pixel({ link: '01 LYRIC PIC X(4).\n01 LINES-IN.\n   05 LINE-IN OCCURS 2 TIMES.\n      10 LINE-TEXT PIC X(3).\n   05 COUNTED PIC S9(5) COMP-3.\n01 HOW PIC S9(9) COMP-5.\n01 LEVELS.\n   05 LEVEL COMP-1 OCCURS 3 TIMES.',
    body: '    COMPUTE R = FUNCTION ORD(LYRIC(1:1)) + COUNTED * 100\n              + LEVEL(HOW) * 10000\n    IF LYRIC = "B" AND LINE-TEXT(2) = "C"\n        ADD 0.5 TO R\n    END-IF' }));
  assert.deepEqual(got, [67 + 4200 + 40000, 67 + 4200 + 40000 + 0.5]);
});

test('the page gives decimals as numbers, and a dial of decimals turns', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1), made = must(s.edit(src));
    s.frame({ PRICE: 2.25, 'PRICE-SHOWN': -1.5 }); const a = red(s)[0];
    s.turn('RATE', 0.75); s.frame(); return [a, red(s)[0], made.dials[0].scale];
  }, pixel({ ws: '01 RATE PIC SV99 COMP-5 VALUE .25.', link: '01 PRICE PIC S9(3)V99 COMP-5.\n01 PRICES-IN.\n   05 PRICE-NAME PIC X(2).\n   05 PRICE-SHOWN PIC S9(3)V99.',
    body: '    COMPUTE R = PRICE + PRICE-SHOWN * 100 + RATE' }));
  assert.deepEqual(got, [2.25 - 150 + 0.25, 2.25 - 150 + 0.75, 2]);
});

test('a VALUE is a dial: changing it compiles nothing, and a mistake keeps the last picture', { skip }, async () => {
  const source = pixel({ ws: '01 SPEED COMP-1 VALUE 1.5.\n   88 SPEED-RANGE VALUE 0 THRU 4.\n01 STEPS PIC S9(9) COMP-5 VALUE 3.', body: '    COMPUTE R = SPEED + STEPS * 100' });
  const got = await page.evaluate(async src => {
    const { withDial } = await import('/src/cobgl.js');
    const s = stage(1, 1), first = must(s.edit(src)); s.frame(); const out = [red(s)[0]], dial = first.dials.find(d => d.name === 'SPEED');
    const turned = must(s.edit(withDial(src, dial, 2.25))); s.frame(); out.push(turned.compiled, red(s)[0]);
    s.turn('STEPS', 9); s.frame(); out.push(red(s)[0]); s.turn('STEPS'); s.frame(); out.push(red(s)[0]);
    const bad = s.edit(src.replace('MAIN-LINE.', 'MAIN-LINE.\n           MOVE NOTHING TO R')); s.frame();
    return { out, dial, error: bad.error, still: red(s)[0] };
  }, source);
  assert.deepEqual(got.out, [301.5, 0, 302.25, 902.25, 302.25]);
  assert.equal(got.still, 302.25);
  assert.deepEqual([got.dial.min, got.dial.max, got.dial.value, got.dial.type], [0, 4, 1.5, 'float']);
  assert.match(got.error.message, /NOTHING is not defined/); assert.ok(got.error.line > 0);
});

test('passes have names: a scene can change without compiling, and a mistake names its pass', { skip }, async () => {
  const got = await page.evaluate(([a, b, c]) => {
    const s = stage(1, 1), list = [{ name: 'ONE', pixel: a, to: 'PLATE' }, { name: 'TWO', pixel: b, to: 'PLATE' }, { name: 'PRESS', pixel: c }];
    must(s.edit(list));
    const out = [['ONE', 'PRESS'], ['TWO', 'PRESS'], ['PRESS'], ['ONE', 'PRESS']].map(only => { s.frame({}, { only }); return red(s)[0]; });
    list[1] = { ...list[1], pixel: b.replace('GOBACK', 'GO TO X') };
    return [out, s.edit(list).error.name];
  }, [pixel({ id: 'ONE', ws: '01 TICKS COMP-1 VALUE 0.', body: '    ADD 1 TO TICKS\n    MOVE TICKS TO R' }), pixel({ id: 'TWO', body: '    MOVE 50 TO R' }), pixel({ id: 'PRESS', link: PICTURE('PLATE'), body: '    MOVE PLATE-R(1, 1) TO R' })]);
  assert.deepEqual(got, [[1, 50, 50, 2], 'TWO']);
});

// Two triangles that cover the screen, the far one at depth 0.5 and the near one at -0.5. ORDER says which comes first.
const LAYERS = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. LAYERS.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 NEAR-FIRST COMP-1 VALUE 0.
01 BACKWARDS COMP-1 VALUE 0.
LOCAL-STORAGE SECTION.
01 CORNER PIC S9(9) COMP-5.
01 WHICH PIC S9(9) COMP-5.
LINKAGE SECTION.
01 VERTEX.
   05 VERTEX-NO PIC S9(9) COMP-5.
01 PLACE.
   05 PLACE-X COMP-1.
   05 PLACE-Y COMP-1.
   05 PLACE-Z COMP-1.
01 LAYER.
   05 LAYER-NO COMP-1.
PROCEDURE DIVISION USING VERTEX PLACE LAYER.
MAIN-LINE.
    COMPUTE CORNER = FUNCTION MOD(VERTEX-NO, 3)
    COMPUTE WHICH = VERTEX-NO / 3
    IF NEAR-FIRST = 1
        COMPUTE WHICH = 1 - WHICH
    END-IF
    IF BACKWARDS = 1 AND CORNER > 0
        COMPUTE CORNER = 3 - CORNER
    END-IF
    EVALUATE CORNER
        WHEN 0 MOVE -1 TO PLACE-X MOVE -1 TO PLACE-Y
        WHEN 1 MOVE 3 TO PLACE-X MOVE -1 TO PLACE-Y
        WHEN OTHER MOVE -1 TO PLACE-X MOVE 3 TO PLACE-Y
    END-EVALUATE
    IF WHICH = 0
        MOVE 0.5 TO PLACE-Z
        MOVE 1 TO LAYER-NO
    ELSE
        MOVE -0.5 TO PLACE-Z
        MOVE 2 TO LAYER-NO
    END-IF
    GOBACK.`);

test('a pass with depth keeps the nearest triangle, whatever the order, and cull drops the ones that face away', { skip }, async () => {
  const got = await page.evaluate(([v, p]) => {
    const s = stage(2, 2), out = [];
    for (const depth of [false, true]) for (const near of [0, 1]) {
      must(s.edit([{ vertex: v, pixel: p, count: 6, depth }])); s.turn('NEAR-FIRST', near); s.frame(); out.push(red(s)[0]);
    }
    s.turn('NEAR-FIRST', 0);
    for (const cull of ['none', 'back', 'front']) for (const back of [0, 1]) {
      must(s.edit([{ vertex: v, pixel: p, count: 6, depth: true, cull }])); s.turn('BACKWARDS', back); s.frame(); out.push(red(s)[0]);
    }
    return [out, s.edit([{ vertex: v, pixel: p, cull: 'sideways' }]).error.message];
  }, [LAYERS, pixel({ link: '01 LAYER.\n   05 LAYER-NO COMP-1.', body: '    MOVE LAYER-NO TO R' })]);
  // Without depth the last triangle drawn wins; with it the near one does. A triangle that faces away is culled.
  assert.deepEqual(got[0], [2, 1, 2, 2, 2, 2, 2, 0, 0, 2]);
  assert.match(got[1], /no cull called sideways/);
});

test('hold() sends a table to the GPU once, and again only when it is a new array', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1); must(s.edit(src));
    const levels = Float32Array.of(5, 6), out = [];
    s.hold({ LEVELS: levels }); s.frame(); out.push(red(s)[0]);
    levels[0] = 7; s.frame(); out.push(red(s)[0]);
    s.hold({ LEVELS: Float32Array.of(8, 9) }); s.frame(); out.push(red(s)[0]);
    s.frame({ LEVELS: [3, 4] }); out.push(red(s)[0]);
    return out;
  }, pixel({ link: '01 LEVELS.\n   05 LEVEL COMP-1 OCCURS 2 TIMES.', body: '    MOVE LEVEL(1) TO R' }));
  assert.deepEqual(got, [5, 5, 8, 3]);
});

test('a MOVE of a whole texel gives the same numbers as its fields one at a time', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1); must(s.edit(src));
    s.frame({ LEVELS: [1, 2, 3, 4, 5, 6, 7, 8] }); return red(s)[0];
  }, pixel({ local: '01 TEXEL-IN.\n   05 T-A COMP-1.\n   05 T-B COMP-1.\n   05 T-C COMP-1.\n   05 T-D COMP-1.',
    link: '01 LEVELS.\n   05 LEVEL OCCURS 2 TIMES.\n      10 L-A COMP-1.\n      10 L-B COMP-1.\n      10 L-C COMP-1.\n      10 L-D COMP-1.',
    body: '    MOVE LEVEL(2) TO TEXEL-IN\n    COMPUTE R = T-A * 1000 + T-B * 100 + T-C * 10 + T-D' }));
  assert.equal(got, 5678);
});

test('a held table of bytes over 255 is kept as bytes, and reads back the same numbers', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1), out = []; must(s.edit(src));
    for (const v of [[0, 37 / 255], [0, 1], [0, 0.3]]) { s.hold({ LEVELS: Float32Array.from(v) }); s.frame(); out.push(red(s)[0]); }
    return out;
  }, pixel({ link: '01 LEVELS.\n   05 LEVEL COMP-1 OCCURS 2 TIMES.', body: '    COMPUTE R = LEVEL(2) * 1000' }));
  assert.deepEqual(got, [Math.fround(Math.fround(37 / 255) * 1000), 1000, Math.fround(Math.fround(0.3) * 1000)]);
});

test('indices: VERTEX-NO is each number in the list, from first, for count', { skip }, async () => {
  const got = await page.evaluate(([v, p]) => {
    const s = stage(2, 2), out = [];
    // Corners 0, 1, 2 make the far triangle (layer 1) and 3, 4, 5 the near one (layer 2), as LAYERS has them.
    must(s.edit([{ vertex: v, pixel: p, indices: Uint32Array.of(3, 4, 5, 0, 1, 2) }])); s.frame(); out.push(red(s)[0]);
    must(s.edit([{ vertex: v, pixel: p, indices: Uint32Array.of(3, 4, 5, 0, 1, 2), depth: true }])); s.frame(); out.push(red(s)[0]);
    must(s.edit([{ vertex: v, pixel: p, indices: [0, 1, 2, 3, 4, 5, 0, 1, 2], first: 3, count: 3 }])); s.frame(); out.push(red(s)[0]);
    return [out, s.edit([{ pixel: p, indices: [0, 1, 2] }]).error.message];
  }, [LAYERS, pixel({ link: '01 LAYER.\n   05 LAYER-NO COMP-1.', body: '    MOVE LAYER-NO TO R' })]);
  assert.deepEqual(got[0], [1, 2, 2]);
  assert.match(got[1], /needs a vertex program/);
});

test('a pass reads its own values before the frame\'s: tables and numbers', { skip }, async () => {
  const got = await page.evaluate(src => {
    const s = stage(1, 1);
    const a = Float32Array.of(2), b = Float32Array.of(30);
    must(s.edit([{ name: 'A', pixel: src, values: { LEVELS: a, BOOST: 100 } }, { name: 'B', pixel: src, blend: 'add', values: { LEVELS: b } }]));
    s.hold({ LEVELS: Float32Array.of(5) });
    s.frame({ BOOST: 1000 }); return red(s)[0];
  }, pixel({ link: '01 LEVELS.\n   05 LEVEL COMP-1 OCCURS 1 TIMES.\n01 BOOST COMP-1.', body: '    COMPUTE R = LEVEL(1) + BOOST' }));
  assert.equal(got, 2 + 100 + 30 + 1000);
});

test('direct: the screen\'s passes draw straight on the canvas, unless something reads the screen', { skip }, async () => {
  const got = await page.evaluate(([plain, echo]) => {
    const s = stage(2, 2, { direct: true }), out = [];
    must(s.edit([{ pixel: plain }, { pixel: plain, blend: 'add' }])); s.frame({ LEVEL: 0.2 }); out.push(s.direct, red(s)[0]);
    must(s.edit(echo)); s.frame(); s.frame(); out.push(s.direct);
    return out;
  }, [pixel({ link: '01 LEVEL COMP-1.', body: '    MOVE LEVEL TO R' }), pixel({ link: '01 LAST-FRAME.\n   05 LAST-ROW OCCURS 2 TIMES.\n      10 LAST-DOT OCCURS 2 TIMES.\n         15 LAST-R COMP-1.', body: '    COMPUTE R = LAST-R(1, 1) + 1' })]);
  assert.equal(got[0], true);
  assert.equal(got[1], Math.fround(Math.round(0.4 * 255) / 255));
  assert.equal(got[2], false);
});

// Night Shift's sign, which Chrome's GPU process crashed building on Direct3D 11 while DRAW-TEXT
// tested the bounds that the IF round its CALL had tested already. The letters come out as they do
// in JavaScript.
test('a test that the IFs round it settle is made once, and the sign on the wall draws', { skip }, async () => {
  const source = file('d3d/SIGN.cob'), [w, h] = [128, 96], values = { 'HALL-D': 1, 'LIGHTS-ON': 2, EXPOSURE: 1, 'SKY-B': 0.5, 'GROUND-B': 0.1 };
  assert.doesNotMatch(compile(source).code, /LETTER_X >= 0\.0/);
  const got = await page.evaluate(([src, w, h, values]) => { const s = stage(w, h); must(s.edit(src)); s.frame(values); return red(s); }, [source, w, h, values]);
  const js = new Function(compile(source, { target: 'js' }).code)(), want = [];
  Object.assign(js.L, Object.fromEntries(Object.entries(values).map(([k, v]) => [k.replace(/-/g, '_'), v])));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { js.L.PIXEL_X = x + 0.5; js.L.PIXEL_Y = y + 0.5; js.RUN(); want.push(js.L.OUT_R); }
  const lit = want.filter(v => v > 1).length;
  assert.ok(lit > 50 && lit < w * h / 4, `${lit} pixels of ink`);
  // A float on the GPU may land a pixel the other side of a letter's edge.
  assert.ok(got.filter((v, i) => (v > 1) !== (want[i] > 1)).length <= w * h / 200, 'the letters are where JavaScript puts them');
});
