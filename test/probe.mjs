// Temporary: where Direct3D 11 and JavaScript differ in calls.cob's DRAW-IT.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { compile } from '../src/cobgl.js';
import { LIBRARY } from '../src/library.js';
const MYTEXT = LIBRARY['DRAW-TEXT'].replace('PROGRAM-ID. DRAW-TEXT.', 'PROGRAM-ID. MYTEXT.').replace(/           PERFORM DOT-NO TIMES\n               COMPUTE DOTS = FUNCTION INTEGER\(DOTS \/ 2\)\n           END-PERFORM\n/, '           COMPUTE DOTS = FUNCTION INTEGER(DOTS / 2 ** DOT-NO)\n');
if (!MYTEXT.includes('2 ** DOT-NO')) throw new Error('no MYTEXT');
const { chromium } = createRequire(import.meta.url)('playwright-core');
const root = new URL('..', import.meta.url);
const server = createServer((q, res) => { const js = q.url.startsWith('/src/'); res.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(js ? fs.readFileSync(new URL('.' + q.url, root)) : '<!doctype html><title>t</title>'); }).listen(0);
const card = s => s.split('\n').map(l => l && '       ' + l).join('\n');
const ink = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. INKS.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 TITLE-TEXT PIC X(9) VALUE "STORAGE 7".
LOCAL-STORAGE SECTION.
01 I PIC S9(9) COMP-5.
01 J PIC S9(9) COMP-5.
01 HERE.
   05 X COMP-1.
   05 Y COMP-1.
01 INK COMP-1.
LINKAGE SECTION.
01 PIXEL.
   05 PX COMP-1.
   05 PY COMP-1.
01 TINT.
   05 R COMP-1.
PROCEDURE DIVISION.
MAIN-LINE.
    COMPUTE I = PX - 0.5
    COMPUTE J = PY - 0.5
    COMPUTE X = (I + 0.5) / 8 - 0.5
    COMPUTE Y = (J - 0.5) / 8
    CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
    MOVE INK TO R
    GOBACK.`);
const mods = card(`IDENTIFICATION DIVISION.
PROGRAM-ID. MODS.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 T COMP-2.
LINKAGE SECTION.
01 PIXEL.
   05 PX COMP-1.
   05 PY COMP-1.
01 TINT.
   05 R COMP-1.
PROCEDURE DIVISION.
MAIN-LINE.
    COMPUTE T = (PY - 0.5) * 82 * 30 + PX - 0.5
    COMPUTE R = FUNCTION MOD(T * 3 + 1, 99991)
    GOBACK.`);
const rows = (body) => card(`IDENTIFICATION DIVISION.
PROGRAM-ID. ROWS.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 TITLE-TEXT PIC X(9) VALUE "STORAGE 7".
LOCAL-STORAGE SECTION.
01 I PIC S9(9) COMP-5.
01 J PIC S9(9) COMP-5.
01 K PIC S9(9) COMP-5.
01 HERE.
   05 X COMP-1.
   05 Y COMP-1.
01 INK COMP-1.
01 TOTAL COMP-2.
LINKAGE SECTION.
01 PIXEL.
   05 PX COMP-1.
   05 PY COMP-1.
01 TINT.
   05 R COMP-1.
PROCEDURE DIVISION.
MAIN-LINE.
    COMPUTE J = PY - 0.5
    COMPUTE K = PX - 0.5
    MOVE 0 TO TOTAL
${body}
    MOVE TOTAL TO R
    GOBACK.`);
const extra = {
  count: rows(`    PERFORM VARYING I FROM 0 BY 1 UNTIL I > K
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM`),
  chain: rows(`    PERFORM VARYING I FROM 0 BY 1 UNTIL I > K
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3 + INK + 1, 99991)
    END-PERFORM`),
  nested: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3 + INK + 1, 99991)
    END-PERFORM
    END-PERFORM`),
  nestedcount: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM
    END-PERFORM`),
  nestedmine: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "MYTEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM
    END-PERFORM`),
  nesteddyn: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > K + 80
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM
    END-PERFORM`),
  rowconst: rows(`    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM`),
  nestedouterdyn: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > K + 8
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE X = (I + 0.5) / 8 - 0.5
        COMPUTE Y = (J - 0.5) / 8
        CALL "DRAW-TEXT" USING TITLE-TEXT HERE INK
        ADD INK TO TOTAL
    END-PERFORM
    END-PERFORM`),
  nestedplain: rows(`    PERFORM VARYING J FROM 0 BY 1 UNTIL J > 9
    PERFORM VARYING I FROM 0 BY 1 UNTIL I > 81
        COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3 + 1, 99991)
    END-PERFORM
    END-PERFORM`),
  plain: rows(`    PERFORM VARYING I FROM 0 BY 1 UNTIL I > K
        COMPUTE TOTAL = FUNCTION MOD(TOTAL * 3 + 1, 99991)
    END-PERFORM`),
};
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=d3d11-warp', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(`http://localhost:${server.address().port}/`);
const got = await page.evaluate(async ([ink, mods, extra, mytext]) => {
  const { createStage } = await import('/src/stage.js');
  const out = {};
  for (const [n, src, w, h] of [['ink', ink, 82, 10], ['mods', mods, 82, 30], ...Object.entries(extra).map(([k, v]) => [k, v, k.startsWith('nested') ? 2 : 82, k.startsWith('nested') ? 1 : 10])]) {
    const s = createStage(document.createElement('canvas'), { size: [w, h], fullPrecision: true, programs: { MYTEXT: mytext } });
    const r = s.edit(src); if (!r.ok) { out[n] = r.error.message; continue; }
    s.frame({}); out[n] = Array.from(s.read()).filter((_, i) => i % 4 === 0);
  }
  return out;
}, [ink, mods, extra, MYTEXT]);
for (const [n, src, w, h] of [['ink', ink, 82, 10], ['mods', mods, 82, 30], ...Object.entries(extra).map(([k, v]) => [k, v, k.startsWith('nested') ? 2 : 82, k.startsWith('nested') ? 1 : 10])]) {
  if (typeof got[n] === 'string') { console.log(`PROBE ${n}: ${got[n]}`); continue; }
  const js = new Function(compile(src, { target: 'js', programs: { MYTEXT } }).code)(); let bad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { js.L.PX = x + 0.5; js.L.PY = y + 0.5; js.RUN(); const g = got[n][y * w + x]; if (g !== js.L.R) { if (bad++ < 12) console.log(`PROBE ${n} x=${x} y=${y} js=${js.L.R} gpu=${g}`); } }
  console.log(`PROBE ${n}: ${bad} differ`);
}
await browser.close(); server.close();
