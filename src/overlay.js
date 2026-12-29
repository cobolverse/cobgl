// The overlay: lines, boxes, circles, polygons, text and sprites on top of whatever
// else the stage draws, on the same canvas and in one draw.
//
//   const ink = createOverlay({ fonts: { BODY: createFont({ family: 'system-ui' }) } });
//   stage.hold(ink.held());
//   stage.edit([...passes, ink.pass()]);
//   each frame:  ink.clear(w, h); ink.box(...); ink.text(...); stage.frame({ ...ink.values() });
//
// JavaScript fills a table with a row for each mark. The COBOL below draws it: MARK is
// CALLed for each corner of each mark and puts it on the screen, and PEN for each pixel,
// and works out how much of the pixel the mark covers, so that edges are smooth at any size.

import { LIBRARY } from './library.js';

const ROW = 1024, SPREAD = 8;
const card = lines => lines.map(l => (l.startsWith('*') ? '      ' : '       ') + l).join('\n') + '\n';

/** What each row can be: MARK-KIND. */
export const MARK = { BOX: 1, ROUND: 2, TRIANGLE: 3, LETTER: 4, SPRITE: 5 };

/** MARKS: the table of marks, `rows` of a thousand and twenty-four, and the sheets of letters and pictures. */
export function marksBook(rows, letters, pictures) {
  const table = (record, prefix, fields) => [`01 ${record}.`, `   05 ${prefix}-ROW OCCURS ${rows} TIMES.`, `      10 ${prefix}-MARK OCCURS ${ROW} TIMES.`, ...fields.map(f => `         15 ${f.padEnd(18)} COMP-1.`)];
  const sheet = (record, prefix, s, fields) => [`01 ${record}.`, `   05 ${prefix}-ROW OCCURS ${s.h} TIMES.`, `      10 ${prefix}-DOT OCCURS ${s.w} TIMES.`, ...fields.map(f => `         15 ${f.padEnd(18)} COMP-1.`)];
  return card([
    '* MARKS: written by cobgl\'s overlay. A row for each mark: where',
    '* its middle is and which way its two sides run, half its size,',
    '* its colour, what it is, and its place on a sheet.',
    ...table('MARK-PLACES', 'PLACES', ['MP-X', 'MP-Y', 'MP-AX', 'MP-AY']),
    ...table('MARK-SIZES', 'SIZES', ['MS-BX', 'MS-BY', 'MS-HALF-W', 'MS-HALF-H']),
    ...table('MARK-INKS', 'INKS', ['MI-R', 'MI-G', 'MI-B', 'MI-A']),
    ...table('MARK-KINDS', 'KINDS', ['MK-KIND', 'MK-ROUND', 'MK-LINE', 'MK-OWN']),
    ...table('MARK-PARTS', 'PARTS', ['MU-LEFT', 'MU-TOP', 'MU-RIGHT', 'MU-BOTTOM']),
    ...sheet('LETTER-SHEET', 'LETTER', letters, ['LETTER-NEAR']),
    ...sheet('SPRITE-SHEET', 'SPRITE', pictures, ['SPRITE-R', 'SPRITE-G', 'SPRITE-B', 'SPRITE-A']),
  ]);
}

/** What MARK hands PEN, in both their LINKAGE SECTIONs. */
export const HANDED = card([
  '* INKED: what MARK hands PEN for every pixel of a mark.',
  '01 MARK-SPOT.', '   05 SPOT-X               COMP-1.', '   05 SPOT-Y               COMP-1.', '   05 SPOT-DOTS            COMP-1.', '   05 SPOT-KIND            COMP-1.',
  '01 MARK-SHAPE.', '   05 SHAPE-W              COMP-1.', '   05 SHAPE-H              COMP-1.', '   05 SHAPE-ROUND          COMP-1.', '   05 SHAPE-LINE           COMP-1.',
  '01 MARK-INK.', '   05 INK-R                COMP-1.', '   05 INK-G                COMP-1.', '   05 INK-B                COMP-1.', '   05 INK-A                COMP-1.',
  '01 MARK-SHEET.', '   05 SHEET-U              COMP-1.', '   05 SHEET-V              COMP-1.',
]);

export const MARK_PROGRAM = `       IDENTIFICATION DIVISION.
       PROGRAM-ID. MARK.
      *----------------------------------------------------------------
      * The overlay's vertex program: CALLed six times for each mark,
      * a corner each time. A mark is a square of two triangles, a
      * pixel bigger all round than what it holds, so that its edge
      * has room to fade. Places are in CSS pixels from the top left.
      * A triangle uses three of the six, and its three places are its
      * corners. A row whose kind is 0 folds to nothing.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 MARK-NO              PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 COL-NO               PIC S9(9) COMP-5.
       01 CORNER-NO            PIC S9(9) COMP-5.
       01 PLACE-IN.
          05 AT-X              COMP-1.
          05 AT-Y              COMP-1.
          05 AX                COMP-1.
          05 AY                COMP-1.
       01 SIZE-IN.
          05 BX                COMP-1.
          05 BY-Y              COMP-1.
          05 HALF-W            COMP-1.
          05 HALF-H            COMP-1.
       01 KIND-IN.
          05 KI-KIND           COMP-1.
          05 KI-ROUND          COMP-1.
          05 KI-LINE           COMP-1.
          05 KI-OWN            COMP-1.
       01 PART-IN.
          05 PA-LEFT           COMP-1.
          05 PA-TOP            COMP-1.
          05 PA-RIGHT          COMP-1.
          05 PA-BOTTOM         COMP-1.
       01 U                    COMP-1.
       01 V                    COMP-1.
       01 PAD                  COMP-1.
       01 DOTS                 COMP-1.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 AREA-2               COMP-1.
       01 EDGES                PIC S9(9) COMP-5.
       LINKAGE SECTION.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
          05 INSTANCE-NO       PIC S9(9) COMP-5.
       COPY MARKS.
       01 OVERLAY-SIZE.
          05 OVERLAY-W         COMP-1.
          05 OVERLAY-H         COMP-1.
       01 FRAME.
          05 SCREEN-W          COMP-1.
       01 PLACE.
          05 CLIP-X            COMP-1.
          05 CLIP-Y            COMP-1.
          05 CLIP-Z            COMP-1.
          05 CLIP-W            COMP-1.
       COPY INKED.
       PROCEDURE DIVISION USING VERTEX PLACE MARK-SPOT MARK-SHAPE
                                MARK-INK MARK-SHEET.
       MAKE-THE-MARK.
           MOVE INSTANCE-NO TO MARK-NO
           COMPUTE ROW-NO = MARK-NO / 1024 + 1
           COMPUTE COL-NO = FUNCTION MOD(MARK-NO, 1024) + 1
           COMPUTE CORNER-NO = FUNCTION MOD(VERTEX-NO, 6)
           MOVE KINDS-MARK(ROW-NO, COL-NO) TO KIND-IN
           MOVE 0 TO CLIP-Z
           MOVE 1 TO CLIP-W
           IF KI-KIND < 0.5
               MOVE 2 TO CLIP-X CLIP-Y CLIP-Z
               GOBACK
           END-IF
           MOVE PLACES-MARK(ROW-NO, COL-NO) TO PLACE-IN
           MOVE SIZES-MARK(ROW-NO, COL-NO) TO SIZE-IN
           MOVE INKS-MARK(ROW-NO, COL-NO) TO MARK-INK
           MOVE PARTS-MARK(ROW-NO, COL-NO) TO PART-IN
           MOVE KI-KIND TO SPOT-KIND
           MOVE KI-ROUND TO SHAPE-ROUND
           MOVE KI-LINE TO SHAPE-LINE
           MOVE 0 TO SPOT-X SPOT-Y SHEET-U SHEET-V
           MOVE SCREEN-W TO DOTS
           COMPUTE DOTS = DOTS / OVERLAY-W
           IF KI-KIND > 2.5 AND KI-KIND < 3.5
               PERFORM PLACE-A-TRIANGLE
           ELSE
               PERFORM PLACE-A-SQUARE
           END-IF
           COMPUTE CLIP-X = X / OVERLAY-W * 2 - 1
           COMPUTE CLIP-Y = 1 - Y / OVERLAY-H * 2
           GOBACK.

      * SPOT-DOTS is how many pixels of the picture a unit of the mark
      * covers, for the edge to fade over one of them.
       PLACE-A-SQUARE.
           EVALUATE CORNER-NO
               WHEN 0 MOVE -1 TO U MOVE -1 TO V
               WHEN 1 MOVE 1 TO U MOVE -1 TO V
               WHEN 2 MOVE 1 TO U MOVE 1 TO V
               WHEN 3 MOVE -1 TO U MOVE -1 TO V
               WHEN 4 MOVE 1 TO U MOVE 1 TO V
               WHEN OTHER MOVE -1 TO U MOVE 1 TO V
           END-EVALUATE
           COMPUTE DOTS = DOTS * FUNCTION SQRT(FUNCTION ABS(
                          AX * BY-Y - AY * BX))
           COMPUTE SPOT-DOTS = FUNCTION MAX(DOTS, 0.0001)
           MOVE HALF-W TO SHAPE-W
           MOVE HALF-H TO SHAPE-H
           IF KI-KIND < 2.5
               COMPUTE PAD = 1 / SPOT-DOTS
               COMPUTE SPOT-X = U * (HALF-W + PAD)
               COMPUTE SPOT-Y = V * (HALF-H + PAD)
           ELSE
               COMPUTE SPOT-X = U * HALF-W
               COMPUTE SPOT-Y = V * HALF-H
               COMPUTE SHEET-U = PA-LEFT
                       + (PA-RIGHT - PA-LEFT) * (U * 0.5 + 0.5)
               COMPUTE SHEET-V = PA-TOP
                       + (PA-BOTTOM - PA-TOP) * (V * 0.5 + 0.5)
           END-IF
           COMPUTE X = AT-X + AX * SPOT-X + BX * SPOT-Y
           COMPUTE Y = AT-Y + AY * SPOT-X + BY-Y * SPOT-Y.

      * A triangle hands on how far, in pixels, each corner is from
      * the side across from it: the GPU blends the three, and that is
      * how far each pixel is from each side. A side shared with the
      * next triangle of a polygon is no edge, and is far from all.
       PLACE-A-TRIANGLE.
           COMPUTE AREA-2 = FUNCTION ABS((AX - AT-X) * (BY-Y - AT-Y)
                          - (AY - AT-Y) * (BX - AT-X))
           MOVE 1 TO SPOT-DOTS
           MOVE 9999 TO SHAPE-W SHAPE-H SPOT-X
           MOVE AT-X TO X
           MOVE AT-Y TO Y
           COMPUTE EDGES = KI-ROUND + 0.5
           IF FUNCTION MOD(EDGES, 2) = 1
               MOVE 0 TO SPOT-X
               IF CORNER-NO = 0
                   COMPUTE SPOT-X = AREA-2 * DOTS / FUNCTION SQRT(
                       (BX - AX) ** 2 + (BY-Y - AY) ** 2 + 0.000001)
               END-IF
           END-IF
           IF EDGES = 2 OR EDGES = 3 OR EDGES = 6 OR EDGES = 7
               MOVE 0 TO SHAPE-W
               IF CORNER-NO = 1
                   COMPUTE SHAPE-W = AREA-2 * DOTS / FUNCTION SQRT(
                    (BX - AT-X) ** 2 + (BY-Y - AT-Y) ** 2 + 0.000001)
               END-IF
           END-IF
           IF EDGES > 3
               MOVE 0 TO SHAPE-H
               IF CORNER-NO = 2
                   COMPUTE SHAPE-H = AREA-2 * DOTS / FUNCTION SQRT(
                    (AX - AT-X) ** 2 + (AY - AT-Y) ** 2 + 0.000001)
               END-IF
           END-IF
           IF CORNER-NO = 1
               MOVE AX TO X
               MOVE AY TO Y
           END-IF
           IF CORNER-NO = 2
               MOVE BX TO X
               MOVE BY-Y TO Y
           END-IF.
`;

export const PEN_PROGRAM = `       IDENTIFICATION DIVISION.
       PROGRAM-ID. PEN.
      *----------------------------------------------------------------
      * The overlay's pixel program: how much of this pixel the mark
      * covers. DISTANCE is how far outside its edge the pixel is, in
      * pixels, and less than 0 inside.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 KIND-NO              PIC S9(9) COMP-5.
       01 DISTANCE             COMP-1.
       01 COVER                COMP-1.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 K-0                  COMP-1.
       01 K-1                  COMP-1.
       01 COL-NO               PIC S9(9) COMP-5.
       01 ROW-NO               PIC S9(9) COMP-5.
       01 FU                   COMP-1.
       01 FV                   COMP-1.
       01 NEAR-1               COMP-1.
       01 NEAR-2               COMP-1.
       01 NEAR-3               COMP-1.
       01 NEAR-4               COMP-1.
       01 DOT-1.
          05 D1-R              COMP-1.
          05 D1-G              COMP-1.
          05 D1-B              COMP-1.
          05 D1-A              COMP-1.
       01 DOT-2.
          05 D2-R              COMP-1.
          05 D2-G              COMP-1.
          05 D2-B              COMP-1.
          05 D2-A              COMP-1.
       01 DOT-3.
          05 D3-R              COMP-1.
          05 D3-G              COMP-1.
          05 D3-B              COMP-1.
          05 D3-A              COMP-1.
       01 DOT-4.
          05 D4-R              COMP-1.
          05 D4-G              COMP-1.
          05 D4-B              COMP-1.
          05 D4-A              COMP-1.
       LINKAGE SECTION.
       COPY MARKS.
       COPY INKED.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING MARK-SPOT MARK-SHAPE MARK-INK
                                MARK-SHEET COLOR-OUT.
       INK-THE-PIXEL.
           MOVE MARK-INK TO COLOR-OUT
           MOVE 0 TO COVER
           COMPUTE KIND-NO = SPOT-KIND + 0.5
           EVALUATE KIND-NO
               WHEN 1 PERFORM INK-A-BOX
               WHEN 2 PERFORM INK-A-ROUND
               WHEN 3 PERFORM INK-A-TRIANGLE
               WHEN 4 PERFORM INK-A-LETTER
               WHEN 5 PERFORM INK-A-SPRITE
               WHEN OTHER CONTINUE
           END-EVALUATE
           COMPUTE OUT-A = OUT-A * COVER
           GOBACK.

      * A box, its corners rounded by SHAPE-ROUND. A line is one too.
       INK-A-BOX.
           COMPUTE X = FUNCTION ABS(SPOT-X) - SHAPE-W + SHAPE-ROUND
           COMPUTE Y = FUNCTION ABS(SPOT-Y) - SHAPE-H + SHAPE-ROUND
           COMPUTE DISTANCE = FUNCTION SQRT(FUNCTION MAX(X, 0) ** 2
                            + FUNCTION MAX(Y, 0) ** 2)
                            + FUNCTION MIN(FUNCTION MAX(X, Y), 0)
                            - SHAPE-ROUND
           PERFORM COVER-THE-EDGE.

      * A circle, or an ellipse, whose distance is a close guess.
       INK-A-ROUND.
           COMPUTE X = SPOT-X / SHAPE-W
           COMPUTE Y = SPOT-Y / SHAPE-H
           COMPUTE K-0 = FUNCTION SQRT(X * X + Y * Y)
           COMPUTE X = X / SHAPE-W
           COMPUTE Y = Y / SHAPE-H
           COMPUTE K-1 = FUNCTION SQRT(X * X + Y * Y)
           IF K-1 < 0.000001
               COMPUTE DISTANCE = 0 - FUNCTION MIN(SHAPE-W, SHAPE-H)
           ELSE
               COMPUTE DISTANCE = K-0 * (K-0 - 1) / K-1
           END-IF
           PERFORM COVER-THE-EDGE.

      * With SHAPE-LINE, only that much inside the edge is inked.
       COVER-THE-EDGE.
           IF SHAPE-LINE > 0
               COMPUTE DISTANCE = FUNCTION ABS(DISTANCE
                                + SHAPE-LINE / 2) - SHAPE-LINE / 2
           END-IF
           COMPUTE COVER = FUNCTION MAX(0, FUNCTION MIN(1,
                           0.5 - DISTANCE * SPOT-DOTS)).

       INK-A-TRIANGLE.
           COMPUTE COVER = FUNCTION MAX(0, FUNCTION MIN(1, 0.5
              + FUNCTION MIN(SPOT-X, FUNCTION MIN(SHAPE-W, SHAPE-H)))).

      * Where SHEET-U and SHEET-V fall between four dots of a sheet.
       FIND-THE-DOTS.
           COMPUTE X = SHEET-U - 0.5
           COMPUTE Y = SHEET-V - 0.5
           COMPUTE COL-NO = FUNCTION INTEGER(X)
           COMPUTE ROW-NO = FUNCTION INTEGER(Y)
           COMPUTE FU = X - COL-NO
           COMPUTE FV = Y - ROW-NO
           COMPUTE COL-NO = FUNCTION MAX(COL-NO + 1, 1)
           COMPUTE ROW-NO = FUNCTION MAX(ROW-NO + 1, 1).

      * The sheet of letters says how near each dot is to the letter's
      * edge: a half on it, more inside. SHAPE-ROUND is how many units
      * of the mark a dot of the sheet covers.
       INK-A-LETTER.
           PERFORM FIND-THE-DOTS
           MOVE LETTER-NEAR(ROW-NO, COL-NO) TO NEAR-1
           MOVE LETTER-NEAR(ROW-NO, COL-NO + 1) TO NEAR-2
           MOVE LETTER-NEAR(ROW-NO + 1, COL-NO) TO NEAR-3
           MOVE LETTER-NEAR(ROW-NO + 1, COL-NO + 1) TO NEAR-4
           COMPUTE NEAR-1 = (NEAR-1 * (1 - FU) + NEAR-2 * FU) * (1 - FV)
                          + (NEAR-3 * (1 - FU) + NEAR-4 * FU) * FV
           COMPUTE COVER = FUNCTION MAX(0, FUNCTION MIN(1, 0.5
                  + (NEAR-1 - 0.5) * ${2 * SPREAD} * SHAPE-ROUND * SPOT-DOTS)).

      * A sprite: its picture's colours times the ink. SHAPE-ROUND is 1
      * for the nearest dot as it is, 0 to blend four.
       INK-A-SPRITE.
           MOVE 1 TO COVER
           IF SHAPE-ROUND > 0.5
               COMPUTE COL-NO = FUNCTION INTEGER(SHEET-U) + 1
               COMPUTE ROW-NO = FUNCTION INTEGER(SHEET-V) + 1
               MOVE SPRITE-DOT(ROW-NO, COL-NO) TO DOT-1
           ELSE
               PERFORM FIND-THE-DOTS
               MOVE SPRITE-DOT(ROW-NO, COL-NO) TO DOT-1
               MOVE SPRITE-DOT(ROW-NO, COL-NO + 1) TO DOT-2
               MOVE SPRITE-DOT(ROW-NO + 1, COL-NO) TO DOT-3
               MOVE SPRITE-DOT(ROW-NO + 1, COL-NO + 1) TO DOT-4
               PERFORM BLEND-THE-DOTS
           END-IF
           COMPUTE OUT-R = OUT-R * D1-R
           COMPUTE OUT-G = OUT-G * D1-G
           COMPUTE OUT-B = OUT-B * D1-B
           COMPUTE OUT-A = OUT-A * D1-A.

      * Each dot counts for its alpha, so a clear one lends no colour.
       BLEND-THE-DOTS.
           COMPUTE NEAR-1 = (1 - FU) * (1 - FV) * D1-A
           COMPUTE NEAR-2 = FU * (1 - FV) * D2-A
           COMPUTE NEAR-3 = (1 - FU) * FV * D3-A
           COMPUTE NEAR-4 = FU * FV * D4-A
           COMPUTE D1-A = NEAR-1 + NEAR-2 + NEAR-3 + NEAR-4
           COMPUTE K-0 = FUNCTION MAX(D1-A, 0.000001)
           COMPUTE D1-R = (D1-R * NEAR-1 + D2-R * NEAR-2
                        + D3-R * NEAR-3 + D4-R * NEAR-4) / K-0
           COMPUTE D1-G = (D1-G * NEAR-1 + D2-G * NEAR-2
                        + D3-G * NEAR-3 + D4-G * NEAR-4) / K-0
           COMPUTE D1-B = (D1-B * NEAR-1 + D2-B * NEAR-2
                        + D3-B * NEAR-3 + D4-B * NEAR-4) / K-0.
`;

/* ------------------------------------------------------------------ letters */

// How far each dot is from the nearest one that is `on`, squared: Felzenszwalb and Huttenlocher's transform.
function far(on, w, h) {
  const FAR = 1e20, d = Float64Array.from(on, v => (v ? 0 : FAR)), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const line = (offset, stride, len) => {
    for (let q = 0; q < len; q++) f[q] = d[offset + q * stride];
    let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
    for (let q = 1; q < len; q++) {
      let s;
      do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
      k++; v[k] = q; z[k] = s; z[k + 1] = FAR;
    }
    for (let q = 0, i = 0; q < len; q++) { while (z[i + 1] < q) i++; const r = v[i]; d[offset + q * stride] = f[r] + (q - r) * (q - r); }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
  return d;
}
/** How near each dot is to the edge of the ink, from ink (0 to 1): a half on the edge, 1 or 0 at SPREAD dots from it. In 255ths. */
function nearness(ink, w, h) {
  const out = far(Array.from(ink, a => a >= 0.5), w, h), inn = far(Array.from(ink, a => a < 0.5), w, h), near = new Float32Array(w * h);
  for (let i = 0; i < near.length; i++) {
    // A dot part inked is on the edge, and says itself how far in it is.
    const a = ink[i], d = a > 0.02 && a < 0.98 ? a - 0.5 : a >= 0.5 ? Math.sqrt(inn[i]) - 0.5 : 0.5 - Math.sqrt(out[i]);
    near[i] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + d / (2 * SPREAD)))) / 255;
  }
  return near;
}

// Cells of letters on a sheet, left to right and top to bottom.
function layOut(cells, width) {
  let x = 0, y = 0, tall = 0;
  const wide = Math.max(width, ...cells.map(c => c.w));
  for (const c of cells) { if (x + c.w > wide) { x = 0; y += tall; tall = 0; } c.x = x; c.y = y; x += c.w; tall = Math.max(tall, c.h); }
  const w = wide, h = Math.max(1, y + tall), data = new Float32Array(w * h);
  for (const c of cells) for (let r = 0; r < c.h; r++) data.set(c.near.subarray(r * c.w, (r + 1) * c.w), (c.y + r) * w + c.x);
  return { w, h, data };
}

/** The eight by eight letters DRAW-TEXT draws, for any size, with no browser. */
export function dotFont() {
  const rows = [...LIBRARY['DRAW-TEXT'].matchAll(/VALUE X"([0-9A-F]{16})"/g)].map(m => m[1].match(/../g).map(b => parseInt(b, 16)));
  const Z = 4, side = 8 * Z + 2 * SPREAD, glyphs = new Map(), cells = rows.map((dots, i) => {
    const ink = new Float32Array(side * side);
    for (let y = 0; y < 8 * Z; y++) for (let x = 0; x < 8 * Z; x++) if (dots[Math.floor(y / Z)] >> Math.floor(x / Z) & 1) ink[(y + SPREAD) * side + x + SPREAD] = 1;
    const cell = { w: side, h: side, near: nearness(ink, side, side), left: -SPREAD, top: 7 * Z + SPREAD, advance: 8 * Z };
    glyphs.set(String.fromCharCode(32 + i), cell);
    return cell;
  });
  return { em: 8 * Z, up: 7 * Z, below: Z, glyphs, ...layOut(cells, side * 16) };
}

const LETTERS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '°·×±–—…•←→↑↓▲▼◆';

/** Letters of any font the browser has, for any size. A web font has to have loaded: `await document.fonts.load('16px Name')`.
 *  `letters` is every character that will be drawn; one that isn't there is drawn as a question mark. */
export function createFont({ family = 'system-ui, sans-serif', weight = 400, style = 'normal', letters = LETTERS, em = 48 } = {}) {
  const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(1, 1) : Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
  canvas.width = canvas.height = em * 3;
  const c = canvas.getContext('2d', { willReadFrequently: true }), glyphs = new Map(), cells = [];
  c.font = `${style} ${weight} ${em}px ${family}`; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
  const line = c.measureText('Hg');
  for (const ch of new Set([...letters, '?', ' '])) {
    const m = c.measureText(ch), left = Math.floor(-m.actualBoundingBoxLeft) - SPREAD, top = Math.ceil(m.actualBoundingBoxAscent) + SPREAD;
    const w = Math.min(canvas.width, Math.max(1, Math.ceil(m.actualBoundingBoxRight) + SPREAD - left)), h = Math.min(canvas.height, Math.max(1, Math.ceil(m.actualBoundingBoxDescent) + SPREAD + top));
    c.clearRect(0, 0, canvas.width, canvas.height); c.fillText(ch, -left, top);
    const px = c.getImageData(0, 0, w, h).data, ink = new Float32Array(w * h);
    for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4 + 3] / 255;
    const cell = { w, h, near: nearness(ink, w, h), left, top, advance: m.width };
    glyphs.set(ch, cell); cells.push(cell);
  }
  return { em, up: line.fontBoundingBoxAscent ?? em * 0.8, below: line.fontBoundingBoxDescent ?? em * 0.2, glyphs, ...layOut(cells, 1024) };
}

/* ------------------------------------------------------------------ pictures */

/** A picture from a URL (or a Blob), decoded while the page goes on: { w, h, data }, its colours from 0 to 1, top row first. */
export async function loadPicture(from) {
  let blob = from;
  if (!(from instanceof Blob)) { const r = await fetch(from); if (!r.ok) throw new Error(`${from}: ${r.status}`); blob = await r.blob(); }
  const image = await createImageBitmap(blob, { premultiplyAlpha: 'none' }), { width: w, height: h } = image;
  const canvas = globalThis.OffscreenCanvas ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(image, 0, 0); image.close?.();
  return { w, h, data: Float32Array.from(c.getImageData(0, 0, w, h).data, v => v / 255) };
}

// Sheets on top of each other, as one. Each is given its `down`, the row it starts at. A clear column and row
// go on the end, for PEN to read when it blends the last dot with the one after it.
function stack(list, k) {
  const w = Math.max(0, ...list.map(s => s.w)) + 1, h = list.reduce((n, s) => n + s.h, 0) + 1, data = new Float32Array(w * h * k);
  let down = 0;
  for (const s of list) { s.down = down; for (let y = 0; y < s.h; y++) data.set(s.data.subarray(y * s.w * k, (y + 1) * s.w * k), (down + y) * w * k); down += s.h; }
  return { w, h, data };
}

/* ------------------------------------------------------------------ polygons */

/** A polygon as triangles, by cutting off its ears: [a, b, c, edges], corner numbers, and which sides are the polygon's own
 *  (1 for the side across from a, 2 from b, 4 from c). It may be hollowed, but may not cross itself. */
export function ears(points) {
  const n = points.length, left = points.map((_, i) => i), out = [];
  const turn = (a, b, c) => (points[b][0] - points[a][0]) * (points[c][1] - points[a][1]) - (points[b][1] - points[a][1]) * (points[c][0] - points[a][0]);
  let area = 0; for (let i = 0; i < n; i++) { const [a, b] = [points[i], points[(i + 1) % n]]; area += a[0] * b[1] - b[0] * a[1]; }
  const way = area < 0 ? -1 : 1, side = (a, b) => (Math.abs(a - b) === 1 || Math.abs(a - b) === n - 1 ? 1 : 0);
  const add = (a, b, c) => out.push([a, b, c, side(b, c) + 2 * side(a, c) + 4 * side(a, b)]);
  while (left.length > 3) {
    const m = left.length;
    let cut = -1;
    for (let i = 0; i < m && cut < 0; i++) {
      const [a, b, c] = [left[(i + m - 1) % m], left[i], left[(i + 1) % m]];
      if (turn(a, b, c) * way <= 0) continue;
      if (!left.some(p => p !== a && p !== b && p !== c && turn(a, b, p) * way >= 0 && turn(b, c, p) * way >= 0 && turn(c, a, p) * way >= 0)) cut = i;
    }
    if (cut < 0) cut = left.findIndex((b, i) => turn(left[(i + m - 1) % m], b, left[(i + 1) % m]) === 0);     // three in a line
    if (cut < 0) cut = 0;                                                       // it crosses itself: draw something
    const [a, b, c] = [left[(cut + m - 1) % m], left[cut], left[(cut + 1) % m]];
    if (turn(a, b, c)) add(a, b, c);
    left.splice(cut, 1);
  }
  if (left.length === 3 && turn(...left)) add(...left);
  return out;
}

/* ------------------------------------------------------------------ the overlay */

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i, inks = new Map();
/** A colour: '#fc6', '#ffcc66', '#ffcc6680', or [r, g, b] or [r, g, b, a] from 0 to 1. */
export function inkOf(c) {
  if (typeof c !== 'string') return c.length > 3 ? c : [c[0], c[1], c[2], 1];
  if (!inks.has(c)) {
    if (!HEX.test(c)) throw new Error(`${c} is not a colour the overlay reads. Use '#ffcc66', '#ffcc6680' or [r, g, b, a].`);
    const s = c.length === 4 ? [...c.slice(1)].map(d => d + d).join('') : c.slice(1);
    inks.set(c, [0, 2, 4, 6].map(i => (i < s.length ? parseInt(s.slice(i, i + 2), 16) / 255 : 1)));
  }
  return inks.get(c);
}

/** An overlay with room for `room` marks: a line, a box, a circle and a sprite are one, a letter is one, and a polygon is one
 *  for each corner less two. `fonts` is { NAME: createFont(...) }, the first the one used if none is said; without any, it is DRAW-TEXT's
 *  letters. `sprites` is { NAME: picture } or { NAME: { picture, columns, rows, crisp } } for a sheet of frames.
 *  Places are in CSS pixels, from the top left, and later marks go over earlier ones. */
export function createOverlay({ room = 2048, fonts = { DOTS: dotFont() }, sprites = {} } = {}) {
  const rows = Math.max(1, Math.ceil(room / ROW)), n4 = rows * ROW * 4;
  room = rows * ROW;
  const places = new Float32Array(n4), sizes = new Float32Array(n4), colours = new Float32Array(n4), kinds = new Float32Array(n4), parts = new Float32Array(n4);
  const faces = Object.fromEntries(Object.entries(fonts).map(([k, f]) => [k, { ...f }])), first = Object.keys(faces)[0];
  const looks = Object.fromEntries(Object.entries(sprites).map(([k, s]) => { const p = s.picture ?? s; return [k, { columns: 1, rows: 1, crisp: false, ...(s.picture ? s : {}), w: p.w, h: p.h, data: p.data }]; }));
  const letters = stack(Object.values(faces), 1), pictures = stack(Object.values(looks), 4);
  const books = { MARKS: marksBook(rows, letters, pictures), INKED: HANDED };
  let n = 0, left = 0, w = 1, h = 1, m = [1, 0, 0, 1, 0, 0], saved = [], regions = [], alpha = 1;

  function row(kind, a, b, c, d, e, f, hw, hh, ink, round = 0, line = 0) {
    if (n >= room) { left++; return -1; }
    const i = n++ * 4, col = inkOf(ink);
    places[i] = a; places[i + 1] = b; places[i + 2] = c; places[i + 3] = d;
    sizes[i] = e; sizes[i + 1] = f; sizes[i + 2] = hw; sizes[i + 3] = hh;
    colours[i] = col[0]; colours[i + 1] = col[1]; colours[i + 2] = col[2]; colours[i + 3] = col[3] * alpha;
    kinds[i] = kind; kinds[i + 1] = round; kinds[i + 2] = line; kinds[i + 3] = 0;
    return i;
  }
  const px = (x, y) => m[0] * x + m[2] * y + m[4], py = (x, y) => m[1] * x + m[3] * y + m[5];
  const square = (kind, x, y, hw, hh, ink, round, line) => row(kind, px(x, y), py(x, y), m[0], m[1], m[2], m[3], hw, hh, ink, round, line);
  const face = name => faces[name ?? first] ?? (() => { throw new Error(`The overlay has no font called ${name}. It has ${Object.keys(faces).join(', ')}.`); })();
  const glyph = (f, ch) => f.glyphs.get(ch) ?? f.glyphs.get('?');

  const ink = {
    room, books,
    get count() { return n; },
    /** Marks there was no room for this frame. */
    get left() { return left; },
    get width() { return w; }, get height() { return h; },
    /** Wipe it, at the start of a frame, for a canvas `width` by `height` CSS pixels. */
    clear(width, height) { kinds.fill(0, 0, n * 4); n = left = 0; w = width; h = height; m = [1, 0, 0, 1, 0, 0]; saved = []; regions = []; alpha = 1; return ink; },

    /* The transform, as a canvas has it: what is drawn after goes through it. */
    push() { saved.push([m, alpha]); return ink; },
    pop() { if (!saved.length) throw new Error('The overlay has more pop() than push().'); [m, alpha] = saved.pop(); return ink; },
    move(x, y) { m = [m[0], m[1], m[2], m[3], px(x, y), py(x, y)]; return ink; },
    turn(radians) { const c = Math.cos(radians), s = Math.sin(radians); m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; return ink; },
    scale(x, y = x) { m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; return ink; },
    /** Everything after is this much fainter, until pop(). */
    fade(a) { alpha *= a; return ink; },

    /** A box from its top left. `round` rounds its corners, and with `line` only that much inside its edge is drawn. */
    box(x, y, wide, tall, colour, { round = 0, line = 0 } = {}) { if (wide > 0 && tall > 0) square(MARK.BOX, x + wide / 2, y + tall / 2, wide / 2, tall / 2, colour, Math.min(round, wide / 2, tall / 2), line); return ink; },
    /** A circle round x, y. */
    circle(x, y, r, colour, { line = 0 } = {}) { return ink.ellipse(x, y, r, r, colour, { line }); },
    ellipse(x, y, rx, ry, colour, { line = 0 } = {}) { if (rx > 0 && ry > 0) square(MARK.ROUND, x, y, rx, ry, colour, 0, line); return ink; },
    /** A line, `thick` across, with round ends if `round`. */
    line(x1, y1, x2, y2, colour, thick = 1, { round = false } = {}) {
      const long = Math.hypot(x2 - x1, y2 - y1), end = round ? thick / 2 : 0;
      if (!(long + end > 0)) return ink;
      const c = long ? (x2 - x1) / long : 1, s = long ? (y2 - y1) / long : 0, x = (x1 + x2) / 2, y = (y1 + y2) / 2;
      row(MARK.BOX, px(x, y), py(x, y), m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, long / 2 + end, thick / 2, colour, end, 0);
      return ink;
    },
    /** Lines from point to point, [[x, y], ...], and back to the first if `close`. */
    path(points, colour, thick = 1, { close = false } = {}) {
      for (let i = 0; i + 1 < points.length + (close ? 1 : 0); i++) { const a = points[i], b = points[(i + 1) % points.length]; ink.line(a[0], a[1], b[0], b[1], colour, thick, { round: true }); }
      return ink;
    },
    /** A filled polygon, [[x, y], ...], hollowed if you like. */
    polygon(points, colour) {
      if (points.length < 3) return ink;
      const p = points.map(([x, y]) => [px(x, y), py(x, y)]);
      for (const [a, b, c, edges] of ears(p)) row(MARK.TRIANGLE, p[a][0], p[a][1], p[b][0], p[b][1], p[c][0], p[c][1], 0, 0, colour, edges);
      return ink;
    },
    /** How wide a line of text is. */
    measure(text, { size = 16, font, spacing = 0 } = {}) { const f = face(font), s = size / f.em, all = [...String(text)]; return all.reduce((sum, ch) => sum + glyph(f, ch).advance * s + spacing, 0) - (all.length ? spacing : 0); },
    /** Text at x, y. A newline starts another line. `align` is left, centre or right of x, and `base` is what y is: the
     *  line's 'top', its 'middle' or its 'baseline'. */
    text(text, x, y, colour, { size = 16, font, align = 'left', base = 'baseline', spacing = 0, leading = 1.3 } = {}) {
      if (!['left', 'centre', 'center', 'right'].includes(align)) throw new Error(`align is left, centre or right, not ${align}.`);
      if (!['top', 'middle', 'baseline'].includes(base)) throw new Error(`base is top, middle or baseline, not ${base}.`);
      const f = face(font), s = size / f.em;
      let at = y + (base === 'top' ? f.up * s : base === 'middle' ? (f.up - f.below) * s / 2 : 0);
      for (const line of String(text).split('\n')) {
        const wide = align === 'left' ? 0 : ink.measure(line, { size, font, spacing });
        let across = x - (align === 'right' ? wide : align === 'left' ? 0 : wide / 2);
        for (const ch of line) {
          const g = glyph(f, ch), gw = g.w * s, gh = g.h * s;
          if (ch !== ' ') {
            const i = square(MARK.LETTER, across + g.left * s + gw / 2, at - g.top * s + gh / 2, gw / 2, gh / 2, colour, s);
            if (i >= 0) { parts[i] = g.x; parts[i + 1] = f.down + g.y; parts[i + 2] = g.x + g.w; parts[i + 3] = f.down + g.y + g.h; }
          }
          across += g.advance * s + spacing;
        }
        at += size * leading;
      }
      return ink;
    },
    /** A sprite from its top left, or `frame` of its sheet, from 0, left to right and top to bottom. `tint` multiplies it. */
    sprite(name, x, y, wide, tall, { frame = 0, tint = [1, 1, 1, 1] } = {}) {
      const s = looks[name];
      if (!s) throw new Error(`The overlay has no sprite called ${name}. It has ${Object.keys(looks).join(', ') || 'none'}.`);
      const fw = s.w / s.columns, fh = s.h / s.rows, k = ((Math.floor(frame) % (s.columns * s.rows)) + s.columns * s.rows) % (s.columns * s.rows);
      const u = (k % s.columns) * fw, v = s.down + Math.floor(k / s.columns) * fh, in_ = s.crisp ? 0.001 : 0.5;    // so that no neighbour shows
      const i = square(MARK.SPRITE, x + wide / 2, y + tall / 2, wide / 2, tall / 2, tint, s.crisp ? 1 : 0);
      if (i >= 0) { parts[i] = u + in_; parts[i + 1] = v + in_; parts[i + 2] = u + fw - in_; parts[i + 3] = v + fh - in_; }
      return ink;
    },

    /** Say that a box is something to point at. at(x, y) then gives its `id`, the last one laid there first, so a page knows that a
     *  click was for a panel and not for what is behind it. It goes through the transform, and lasts until clear(). */
    region(id, x, y, wide, tall) { regions.push({ id, m, x, y, wide, tall }); return ink; },
    at(x, y) {
      for (let i = regions.length - 1; i >= 0; i--) {
        const r = regions[i], [a, b, c, d, e, f] = r.m, det = a * d - b * c;
        if (!det) continue;
        const u = ((x - e) * d - (y - f) * c) / det, v = ((y - f) * a - (x - e) * b) / det;
        if (u >= r.x && u < r.x + r.wide && v >= r.y && v < r.y + r.tall) return r.id;
      }
      return null;
    },

    /** The sheets of letters and pictures, for stage.hold: they never change. */
    held() { return { 'LETTER-SHEET': letters.data, 'SPRITE-SHEET': pictures.data }; },
    /** The tables, for the frame's values. */
    values() { return { 'MARK-PLACES': places, 'MARK-SIZES': sizes, 'MARK-INKS': colours, 'MARK-KINDS': kinds, 'MARK-PARTS': parts, 'OVERLAY-W': w, 'OVERLAY-H': h }; },
    /** The pass that draws it. Put it last. `after` is for cob3d: after the film, not under it. */
    pass({ name = 'OVERLAY', after = true } = {}) { return { name, vertex: MARK_PROGRAM, vertexFile: 'MARK.cob', pixel: PEN_PROGRAM, file: 'PEN.cob', books, count: 6, instances: room, blend: 'over', after }; },
  };
  return ink;
}
