# cobgl

A COBOL compiler whose object computer is your GPU. Fixed-format COBOL in, GLSL ES 3.00 out, with a
JavaScript back end for anything that isn't a picture, and a C back end for programs that live on a CPU.
It runs in the browser or in Node, and has no dependencies and no build step.

**See it work: [iladin.github.io](https://iladin.github.io/)**, where every pixel is computed by COBOL that
cobgl compiles as the page loads.

**Try it yourself: [cobolverse.github.io/cobgl](https://cobolverse.github.io/cobgl/)**, where you edit a program and the picture
behind it changes.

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

You get back `code`, `program` (the PROGRAM-ID), `linkage`, `copied`, `lines`, `paragraphs` and `ms`. `linkage`
is every 01 in the LINKAGE SECTION, `{ name, fields: [{ name, id, type, dims }] }`, which is what you need to size a
texture or to pass one program's records to another. For GLSL there are
also `uniforms` (`{ name, id, type }`) and `samplers` (`{ name, id, int }`): `name` is the COBOL name, `id` is
the one to look up in the shader. A mistake in the COBOL throws a `CobolError` with a `line` and a `file`.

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

## What COBOL means on a GPU

| COBOL | GPU |
|---|---|
| `LOCAL-STORAGE` | a pixel's own variables, fresh on every CALL |
| `WORKING-STORAGE` | constants. It outlives a CALL, and a pixel has no previous CALL, so writing to it is an error |
| `LINKAGE`, an 01 with `OCCURS` | a texture: the last subscript is x, the others make y, and up to four fields are the channels |
| `LINKAGE`, `01 PIXEL` | the fragment coordinate |
| `LINKAGE`, `01 VERTEX` | the vertex number, which makes it a vertex program |
| `LINKAGE`, an 01 the program writes to | the output colour, or the position |
| `LINKAGE`, everything else | uniforms |
| `PERFORM` | a function call. Paragraphs nobody performs are dropped |

It reads `COMP-1`, `COMP-2` (both are single precision on a GPU), `PIC S9(n)`, groups, `OCCURS`, levels 78
and 88, `COPY ... REPLACING`, `COMPUTE`, `MOVE`, `ADD`, `SUBTRACT`, `MULTIPLY`, `DIVIDE`, `CORRESPONDING`,
`IF` with abbreviated conditions, `EVALUATE`, `PERFORM` in all its forms except `THRU`, `SET`, `INITIALIZE`
and most numeric intrinsic functions.

On a GPU it doesn't do text, fixed-point decimals, files, `REDEFINES`, `GO TO` or recursion. Anything outside the
subset is an error with a line number, never silently wrong code.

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

Paragraphs run one after another, as COBOL's do, and `WORKING-STORAGE` is ordinary storage. It doesn't yet do
numbers in `DISPLAY` form, big-endian `COMP`, `DISPLAY` of a number, `STRING`, `GO TO` or files; those are
errors with a line number. It is the compiler behind an HTCPCP coffee pot written in COBOL, an HTTP server
whose answers match GnuCOBOL's byte for byte.

## How do we know it's right?

GnuCOBOL says so. [`test/language.cob`](test/language.cob) uses everything in the list above, and the answers
have to match GnuCOBOL's. That compares the JavaScript back end, which shares everything but the last step
with the GLSL one. The GLSL goes through Khronos's validator.

The C target is held to GnuCOBOL twice: [`test/text.cob`](test/text.cob) has to print what GnuCOBOL prints,
and `language.cob`, compiled to C, is called from GnuCOBOL's own driver and has to give GnuCOBOL's answers.

The pictures are checked too, over at [iladin.github.io](https://github.com/iladin/iladin.github.io#how-do-we-know-its-right):
GnuCOBOL draws the same frames on a CPU, one CALL per pixel, and the page compares them with your GPU's.

```sh
npm test        # wants gnucobol3, a C compiler and glslang-tools; skips what it can't find
```
