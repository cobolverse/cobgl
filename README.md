# cobgl

A COBOL compiler whose object computer is your GPU. Fixed-format COBOL in, GLSL ES 3.00 out, with a
JavaScript back end for anything that isn't a picture, and a C back end for programs that live on a CPU.
It runs in the browser or in Node, and has no dependencies and no build step.

**See it work: [iladin.github.io](https://iladin.github.io/)**, where every pixel is computed by COBOL that
cobgl compiles as the page loads.

**Try it yourself: [cobolverse.github.io/cobgl](https://cobolverse.github.io/cobgl/)**, where you edit a program and the picture
behind it changes, and drag a slider and the COBOL changes.

```cobol
       LINKAGE SECTION.
       01 FRAME.
          05 CLOCK             COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
       PROCEDURE DIVISION USING FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE OUT-R = 0.5 + 0.5
                   * FUNCTION SIN(PIXEL-X * 0.05 + CLOCK)
           GOBACK.
```

## Use it

```js
import { compile, CobolError } from './cobgl/src/cobgl.js';

const { code, uniforms, samplers } = compile(source, { books: { SPACE: copybookText } });
```

| Option | |
|---|---|
| `books` | copybooks, name to text, for `COPY` |
| `target` | `'glsl'` (the default), `'js'` or `'c'` |
| `file` | the name to use in errors |
| `programs` | the programs this one may `CALL`, PROGRAM-ID to text |
| `memory` | GLSL: `true` if the page keeps `WORKING-STORAGE` and `EXTERNAL` records between frames. [The stage](#the-stage) does |
| `dials` | GLSL: `true` makes a uniform of every `WORKING-STORAGE` number that has a `VALUE` and that nothing writes to |
| `from` | GLSL: what `compile` returned for the vertex program whose records this pixel program reads |

You get back `code`, `program` (the PROGRAM-ID), `linkage`, `copied`, `lines`, `paragraphs` and `ms`. `linkage`
is every 01 in the LINKAGE SECTION, `{ name, fields: [{ name, id, type, dims }] }`, which is what you need to size a
texture or to pass one program's records to another. For GLSL there are
also `uniforms` (`{ name, id, type }`, and `scale` for a decimal) and `samplers` (`{ name, id, int }`): `name` is the COBOL name, `id` is
the one to look up in the shader. There are `dials`, `{ name, id, type, value, min, max, line, col, file, program }`,
and what a page needs to keep a program's storage: `state`, `externals` and, for a vertex program, `passes`. A mistake in the COBOL throws a `CobolError` with a `line` and a `file`.

With `target: 'js'`, `new Function(code)()` gives you `{ L, RUN }`. Put values in `L`, the LINKAGE SECTION
(hyphens become underscores), then call `RUN()`. `WORKING-STORAGE` can be written there, and it persists.

With `target: 'c'` you get one C file for any C compiler. See [The C target](#the-c-target).

From a terminal:

```sh
npx github:cobolverse/cobgl -I copybooks world.cob > world.frag
npx github:cobolverse/cobgl --check *.cob
npx github:cobolverse/cobgl -t c server.cob > server.c && cc -O2 server.c -o server -lm
```

[`examples/`](examples/) is a whole page in 30 lines. Serve this directory and open `/examples/`.

## The stage

`src/stage.js` runs COBOL on a canvas, so that you don't have to write any WebGL:

```js
import { createStage } from './cobgl/src/stage.js';

const stage = createStage(canvas);
const { ok, error, dials } = stage.edit(source);     // a mistake is reported, and the last picture stays
stage.frame({ CLOCK: seconds, LYRIC: 'HELLO', SPECTRUM: levels });
```

`createStage(canvas, options)` takes `size`, `pixelRatio`, `fullPrecision` (32-bit pictures), `compact: false` (keep
every table as 32-bit floats), and `direct: true`: the passes to the screen draw straight on the canvas, with no
picture to copy at the end, unless one keeps `WORKING-STORAGE` or an `EXTERNAL` record, has another `scale`, or
anything reads the screen. `stage.read()` then reads the canvas, so it has to come in the same task as the frame.
With `direct`, `antialias: true` asks the browser for a multisampled canvas, so the edges of what the passes draw
on the screen are smooth; a picture drawn to and then shown is never multisampled.

A pass changes only the GL state that differs from the pass before it: the program, the textures, the uniforms, the
depth test, culling and blending.

`frame` draws once. It takes values by COBOL name: a number, text for a `PIC X`, an array for a table. It remembers them,
and sets `SCREEN-W` and `SCREEN-H` itself. `edit` also takes a list of passes:

```js
stage.edit([
  { name: 'SKY', pixel: sky, to: 'PLATE', scale: 0.5 },                             // draws a picture called PLATE
  { name: 'DUST', vertex: dust, pixel: speck, to: 'PLATE', mode: 'points', count: 5000, blend: 'over' },
  { name: 'PRINT', pixel: print },                                                  // reads 01 PLATE, draws the screen
]);
stage.frame(values, { only: ['SKY', 'PRINT'] });
```

| | |
|---|---|
| `to`, `scale` | the picture to draw, and its size next to the canvas. A `LINKAGE` table of that name (rows, columns, up to four `COMP-1` fields) reads it at any pixel. The first pass to a picture clears it |
| `mode`, `count`, `instances` | `triangles`, `strip`, `points` or `lines`, how many vertices and how many times. `count` and `instances` may be functions, asked each frame: `instances: () => rows.length`, and 0 draws nothing |
| `blend` | `none`, `add` or `over`. The fourth field of the colour is its alpha |
| `depth`, `cull` | `depth: true` gives the picture a depth buffer that every pass with `depth` shares, so the nearest triangle wins whatever the order; `'test'` reads it without writing. The third field of the position is its depth and the fourth its `w`. `cull` is `none`, `back` or `front` (a triangle is front when its corners go anticlockwise) |
| `indices`, `first` | a list of vertex numbers to draw, from `first`, for `count`: `VERTEX-NO` is each number in turn, and the GPU reuses a corner it has just worked out, so a mesh's shared corners are worked out once |
| `values` | the pass's own values, read before the frame's: a table or a number under the same COBOL name as another pass's. Two passes whose programs differ only in what they read share one GPU program |
| `stage.hold(values)` | tables that won't change, such as a model and its textures: they go to the GPU once, and again only when a different array is held under that name. A held table whose every number is a byte over 255, as decoded picture colours are, is kept as bytes: a quarter of the memory to read, and the same numbers |
| `{ data, version }` | in place of an array, a table that the page changes in place: it goes to the GPU when its `version` is another than the last time, and otherwise stays there. Each has a texture of its own, so passes can read different ones under one name. A `Float32Array` as long as its table, four numbers to a row, goes there without being copied first |
| `stage.turn(name, value)` | set a dial without touching the source |
| `withDial(source, dial, value)` | from `cobgl.js`: the source with that `VALUE` changed. `edit` then has no shader to compile |
| `stage.reset()` | every `VALUE` back where it was, as `CANCEL` does |
| `stage.size`, `stage.scale`, `stage.read(name)` | a fixed size in pixels, fewer pixels for a slow GPU, and the numbers in a picture |

An 88 with `THRU` under an item gives its dial a range, for a slider:

```cobol
       01 SPEED                COMP-1 VALUE 1.2.
          88 SPEED-RANGE       VALUE 0 THRU 8.
```

`src/sound.js` turns a Web Audio node into the values of `BASS`, `MID`, `TREBLE`, `LOUDNESS`, `BEAT` and the tables `SPECTRUM` and `WAVE`:
`const ear = listen(node)`, then `stage.frame({ CLOCK, ...ear.read() })`.

## Input, time and an overlay

Three small modules for a page that people touch. [cob3d](https://github.com/cobolverse/cob3d) uses the same three, so a 3D
scene and what is drawn over it share one canvas, one frame and one pointer:

```js
import { createStage } from './cobgl/src/stage.js';
import { createInput } from './cobgl/src/input.js';
import { createLoop } from './cobgl/src/clock.js';
import { createOverlay, createFont, loadPicture } from './cobgl/src/overlay.js';

const stage = createStage(canvas, { direct: true }), input = createInput(canvas);
const ink = createOverlay({ fonts: { BODY: createFont({ family: 'system-ui' }) }, sprites: { SHIP: await loadPicture('ship.png') } });
stage.hold(ink.held());
stage.edit([{ pixel: sky }, ink.pass()]);                    // the overlay goes last
createLoop(({ seconds, step }) => {
  const now = input.poll();                                  // everything since the last frame
  ink.clear(canvas.clientWidth, canvas.clientHeight);
  ink.box(20, 20, 180, 44, '#0b1020cc', { round: 8 }).text('Launch', 110, 42, '#ffffff', { size: 18, align: 'center', base: 'middle' });
  ink.region('LAUNCH', 20, 20, 180, 44);
  if (now.clicked && ink.at(now.x, now.y) === 'LAUNCH') launch();
  stage.frame({ CLOCK: seconds, ...input.values(), ...ink.values() });
}).start();
```

| | |
|---|---|
| `createInput(canvas, { grab, wheel })` | mouse, pen, touch and keys as one pointer. `poll()`, once a frame, gives `x`, `y` (CSS pixels from the top left), `down`, `pressed`, `released`, `clicked` (a press that didn't move), `dragging`, `dx`, `dy`, `wheel`, `pinch`, `fingers`, and `key(code)`, `hit(code)` and `axis(less, more)`. `values()` is the same for COBOL: `POINTER-X` and `POINTER-Y` in pixels as `01 PIXEL` has them, `POINTER-ON`, `POINTER-DOWN`, `POINTER-CLICKED`, `POINTER-MOVED-X`, `POINTER-MOVED-Y` and `WHEEL-TURNED` |
| `createLoop(draw, { longest, every, tick })` | calls `draw({ seconds, step, frame })` for each frame. `step` is the time since the last one, at most `longest`, so nothing leaps when a tab comes back. `tick(every)` is called at a fixed step, for a simulation |
| `createOverlay({ room, fonts, sprites })` | `box`, `circle`, `ellipse`, `line`, `path`, `polygon`, `text`, `measure` and `sprite`, in CSS pixels from the top left, with `push`, `pop`, `move`, `turn`, `scale` and `fade`. A mark is a row of a COBOL table, and all of them are one draw. The COBOL, `MARK` and `PEN`, works out how much of each pixel a mark covers, so edges are smooth at any size. When it is full it draws no more, and `left` says how many it left out |
| `region(id, ...)`, `at(x, y)` | what a click was for: the panel, or what is behind it |
| `createFont({ family, weight })` | letters of any font the browser has, that stay sharp at any size. Without one, the overlay uses `DRAW-TEXT`'s. It draws a character at a time: no kerning, and no scripts that join their letters |
| `loadPicture(url)` | a picture for `sprites`, decoded while the page goes on. `{ picture, columns, rows, crisp }` makes a sheet of frames of it |
| `stage.close()` | gives the GPU its memory back |

A frame begins and ends inside `stage.frame()`, which also clears the pictures and follows the canvas's size, so there is nothing
to call for those.

## What COBOL means on a GPU

| COBOL | GPU |
|---|---|
| `LOCAL-STORAGE` | a pixel's own variables, fresh on every CALL |
| `WORKING-STORAGE` | each pixel's own, and still there on the next CALL, a frame later: up to 28 four-byte items. If nothing writes to an item, it's a constant or a dial. Without `memory`, writing to it is an error |
| `PROGRAM-ID. X IS INITIAL` | `WORKING-STORAGE` starts from its `VALUE`s every time |
| `01 X IS EXTERNAL` | one record for each pixel that every program in the frame shares |
| `LINKAGE`, an 01 with `OCCURS` | a texture: the last subscript is x, the others make y, and up to four fields are the channels |
| `LINKAGE`, `01 LAST-FRAME` with `OCCURS` | the picture before this one, on the stage |
| `LINKAGE`, an 01 with `PIC X` | text and numbers from the page, up to 2,048 bytes |
| `LINKAGE`, `01 PIXEL` | the fragment coordinate |
| `LINKAGE`, `01 VERTEX` | the vertex number, and the instance number after it, which makes it a vertex program |
| `LINKAGE`, an 01 the program writes to | the output colour, or the position |
| More 01s that a vertex program writes to | go on to the pixel program, which reads an 01 of the same name. `01 POINT-SIZE` is the size of a point, and in the pixel program `01 POINT-AT` is the place in it |
| `LINKAGE`, everything else | uniforms |
| `PERFORM` | a function call. Paragraphs nobody performs are dropped |
| `CALL "NAME" USING` | another COBOL program, linked into the shader. `BY REFERENCE` works on the caller's own storage |

It reads `COMP-1`, `COMP-2` (both are single precision on a GPU), `PIC S9(n)`, groups, `OCCURS`, levels 78
and 88, `COPY ... REPLACING`, `COMPUTE`, `MOVE`, `ADD`, `SUBTRACT`, `MULTIPLY`, `DIVIDE`, `CORRESPONDING`,
`IF` with abbreviated conditions, `EVALUATE`, `PERFORM` in all its forms except `THRU`, `SET`, `INITIALIZE`
and most numeric intrinsic functions.

It also reads `PIC X`, `REDEFINES`, `NAME(start:length)`, `FUNCTION ORD` and `LENGTH`, and `DISPLAY`, `COMP`, `COMP-3` and `COMP-5` numbers of up
to nine digits, with or without decimals (`PIC S9(5)V99`, see [Decimals](#decimals)). A number MOVEd or COMPUTEd into an edited picture,
such as `PIC ZZ,ZZ9.99-`, `$$$,$$9.99`, `***9.99`, `9(3)CR` or `99/99/99`, is written for showing: `Z` and `*`
for leading zeros, `, B 0 /` put in, signs and `$` fixed or floating, `CR`, `DB`, and `V`. The picture is
text from then on, so `DRAW-TEXT` can draw it. A float is cut as it is cut into a decimal (see [Decimals](#decimals)), and keeps its sign when what is kept of it is zero, as `0.00-`. GnuCOBOL's own MOVE of a float into an edited picture doesn't always do that: 0.1 can come out as 0.09, and a float with more digits than the picture can come out otherwise too. Where the two have to agree, MOVE the float to a decimal first. That is on the GPU and in JavaScript; the C target doesn't do it yet. A record that has text or a `REDEFINES` in it is laid out byte for byte as GnuCOBOL lays it out.

`DRAW-TEXT` comes with cobgl. `CALL "DRAW-TEXT" USING text SPOT INK` says whether there is ink at a place in a line of text:
`SPOT` is two `COMP-1` items, how many characters from the left and how far up the line from 0 to 1, and `INK` comes back 1 or 0.
Text in `PIC X ANY LENGTH` is as long as what the caller passes.

On a GPU it doesn't do files, `GO TO` or recursion. Anything outside the
subset is an error with a line number, never silently wrong code.

## Decimals

`PIC S9(5)V99` is exact, on a GPU too. A decimal item holds its digits as a whole number, 12.34 as 1234, in
the bytes GnuCOBOL would give it, and arithmetic on decimals is whole-number arithmetic, so a sum of money comes
out to the cent and matches GnuCOBOL's.

| | |
|---|---|
| `COMPUTE`, `ADD`, `SUBTRACT`, `MULTIPLY`, `DIVIDE`, `GIVING`, `CORRESPONDING` | exact. What doesn't fit the answer's decimals is cut, as COBOL cuts it |
| `ROUNDED` | half away from zero: -2.525 is -2.53 |
| `DIVIDE`, and `COMPUTE X = A / B` | exact to the answer's decimals. Dividing by zero leaves the answer as it was, as GnuCOBOL does |
| `IF`, `EVALUATE`, level 88s, `PERFORM VARYING` | compare exactly, at the same number of decimals |
| `MOVE` between decimals, whole numbers and `COMP-1` | a float is cut as GnuCOBOL cuts it: 2.9 is 2.8999... in binary, so it is 2.89 in `PIC 9V99`. A GPU's floats are single precision, and its 2.9 is 2.9000001, so there it is 2.90 |
| `ABS`, `MIN`, `MAX`, a whole power such as `** 2` | exact. Other functions work in floats |
| `VALUE 12.34`, `VALUE .5`, `78 RATE VALUE 0.0875` | the digits as written |

A GPU's whole numbers have 32 bits, so an item holds up to nine digits on the GPU and in JavaScript, which keeps
to the same limits so that it is the same program. Numbers along the way go to 18 digits: where cobgl works out
from the PICs that one might pass 2,147,483,647, as in a sum of three nine-digit items or a product of two, it
keeps that number as two whole numbers, and JavaScript runs the same arithmetic. An answer that doesn't fit its
item loses the digits on the left, as COBOL's do. The C target has 18 digits throughout. A division goes a digit
at a time, so a divisor of up to eight digits can divide a number of eighteen, and a division inside a bigger
expression, as in `A / B + C`, is an error, because GnuCOBOL works that out to more decimals than eighteen digits
hold: divide first, then add. A literal's zeros on the end don't count, so `0.0006000` is `0.0006`.

A decimal can't be moved to or from text, which GnuCOBOL refuses too, or be a texture or the colour, which are
`COMP-1`. From the page it is a number: the stage scales a `LINKAGE` decimal, a dial and a record of bytes for
you, and with `target: 'js'`, `L.PRICE = 2.35` is 2.35. `uniforms` and `dials` say how many decimals with `scale`,
and `scaled(2.35, 2)` from `cobgl.js` is the 235 that the item holds.

## The C target

`-t c` turns the same COBOL into C, and on a CPU the GPU's limits go away. Storage is bytes, laid out as
GnuCOBOL lays them out, so a group, a `REDEFINES` or a table can be handed to the C library by reference.
On top of the GPU subset it reads:

| COBOL | C |
|---|---|
| `PIC X(n)`, `VALUE "..."`, `X"0D0A"`, `SPACE`, `LOW-VALUE`, `HIGH-VALUE`, `QUOTE` | bytes, padded with spaces as COBOL pads them |
| `BINARY-CHAR`, `-SHORT`, `-LONG`, `-DOUBLE`, `SIGNED` or `UNSIGNED`; `PIC S9(n) COMP-5` | native integers, 1 to 8 bytes |
| `REDEFINES`, `FILLER`, groups, `OCCURS` | the same bytes, packed, with no padding |
| `NAME(start:length)` | the bytes it names, also as a `CALL` argument |
| `MOVE`, `=`, `<`, `EVALUATE` on text | COBOL's rules: the shorter side is padded with spaces |
| `CALL "name" USING BY REFERENCE / VALUE / CONTENT ... RETURNING` | a direct call of the C function, as GnuCOBOL's `-fstatic-call` makes it |
| `INSPECT ... CONVERTING`, `DISPLAY`, `STOP RUN` | what they say |
| `PROCEDURE DIVISION USING` | a subprogram with GnuCOBOL's calling convention, so GnuCOBOL can `CALL` it |

A scan that steps a subscript one byte at a time until it finds one byte, `PERFORM UNTIL T(I:1) = C` with
`ADD 1 TO I` and nothing else, becomes one call of the C library's byte search (`rawmemchr` with glibc),
which looks at many bytes at a time. So does a scan for any of up to four bytes (`T(I:1) = A OR T(I:1) = B`),
or past them (`T(I:1) NOT = A AND T(I:1) NOT = B`), with or without a limit (`I > N OR ...`, `I >= N OR ...`):
it becomes `cob_span`, which looks at 16 bytes at a time with SSE2 past the first two. Either is left a plain
loop when `I` shares a record with `T` or with anything else the condition reads.

Paragraphs run one after another, as COBOL's do, and `WORKING-STORAGE` is ordinary storage. [Decimals](#decimals)
work in `COMP-5`. It doesn't yet do numbers in `DISPLAY` form, big-endian `COMP`, `DISPLAY` of a number, `STRING`, `GO TO` or files; those are
errors with a line number. It is the compiler behind an HTCPCP coffee pot written in COBOL, an HTTP server
whose answers match GnuCOBOL's byte for byte.

Changing the code? [`AGENTS.md`](AGENTS.md) says where things are, what to run and what to keep to, for people and for AI agents.

## How do we know it's right?

GnuCOBOL says so. [`test/language.cob`](test/language.cob), [`test/bytes.cob`](test/bytes.cob), [`test/calls.cob`](test/calls.cob)
and [`test/decimals.cob`](test/decimals.cob) use what is listed above, and the answers have to match GnuCOBOL's. That compares the JavaScript back end, which shares everything
but the last step with the GLSL one. Then Chrome's WebGL 2 runs the same four programs as shaders, and the answers have to match
again. The GLSL also goes through Khronos's validator.

The C target is held to GnuCOBOL twice: [`test/text.cob`](test/text.cob) has to print what GnuCOBOL prints,
and `language.cob`, compiled to C, is called from GnuCOBOL's own driver and has to give GnuCOBOL's answers.

The pictures are checked too, over at [iladin.github.io](https://github.com/iladin/iladin.github.io#how-do-we-know-its-right):
GnuCOBOL draws the same frames on a CPU, one CALL per pixel, and the page compares them with your GPU's.

```sh
npm test        # wants gnucobol3, a C compiler, glslang-tools and playwright; skips what it can't find
```
