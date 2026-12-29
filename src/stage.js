// The stage: a canvas, and the COBOL programs that draw on it.
//
//   const stage = createStage(canvas);
//   const { ok, error } = stage.edit(source);          // or a list of passes
//   stage.frame({ CLOCK: seconds, LYRIC: 'text', SPECTRUM: levels });
//
// It gives a program what COBOL promises it and a GPU doesn't have. WORKING-STORAGE
// is still there on the next CALL, EXTERNAL records are the same in every program,
// and a VALUE can be changed while the program runs. A program that doesn't compile
// is reported, and the last one that did stays on the screen.

import { compile, pack, scaled } from './cobgl.js';
import { FULL_SCREEN, SHOW_PICTURE } from './library.js';

const MODES = { triangles: 'TRIANGLES', strip: 'TRIANGLE_STRIP', points: 'POINTS', lines: 'LINES' };
const times = n => (typeof n === 'function' ? n() : n);     // count and instances may be asked for each frame
const CULLS = { none: null, back: 'BACK', front: 'FRONT' };

/** A table the page changes in place: { data, version }. */
const versioned = v => typeof v?.version === 'number' && v.data?.length >= 0;

/** A table's numbers as bytes, if every one of them is a byte over 255, as a picture's colours are: then the
 *  GPU can keep it in a quarter of the room and read back exactly the same numbers. Otherwise null. */
export function bytesOf(value, fields = 4, texels = Math.ceil(value.length / fields)) {
  const n = Math.min(value.length, texels * fields), out = new Uint8Array(texels * 4);
  for (let i = 0; i < n; i++) {
    const v = value[i], b = Math.round(v * 255);
    if (!(b >= 0 && b <= 255) || Math.fround(b / 255) !== Math.fround(v)) return null;
    out[fields === 4 ? i : Math.floor(i / fields) * 4 + i % fields] = b;
  }
  return out;
}

export function createStage(canvas, { books = {}, programs = {}, pixelRatio = Math.min(globalThis.devicePixelRatio ?? 1, 2), size = null, fullPrecision = false, compact = true, direct = false, antialias = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias, alpha: false });
  if (!gl) throw new Error('This browser has no WebGL 2, so there is no GPU to run COBOL on.');
  // A canvas keeps the context it was first asked for. If the page asked first, with antialiasing on, every frame
  // drawn straight on it is multisampled: say so, as it can cost more than all the COBOL.
  if (!antialias && gl.getContextAttributes?.()?.antialias) console.warn('cobgl: this canvas already had a WebGL context with antialias on, so the stage draws on it antialiased. Call getContext on another canvas to test for WebGL 2.');
  let passes = [], given = [], show, format, width = 0, height = 0, scale = 1, lost = false;
  let built, pictures, externals, tables, empty, elements, state, straight = false, wentStraight = false;
  const turned = new Map();           // dials set by hand
  const held = new WeakSet();         // tables the page promised not to change, sent to the GPU once
  const kept = {};                    // the last value of everything the page gave

  function start() {
    const float = gl.getExtension('EXT_color_buffer_float');
    const half = float || gl.getExtension('EXT_color_buffer_half_float');
    if (fullPrecision && !float) throw new Error('This GPU can\'t draw to 32-bit pictures.');
    gl.getExtension('EXT_float_blend');
    format = fullPrecision ? [gl.RGBA32F, gl.RGBA, gl.FLOAT] : half ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    built = new Map(); pictures = new Map(); externals = new Map(); tables = new Map(); elements = new WeakMap(); state = fresh();
    empty = { float: texture([gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], 1, 1), int: texture([gl.RGBA32I, gl.RGBA_INTEGER, gl.INT], 1, 1) };
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.DITHER);
    show = program(compile(FULL_SCREEN), compile(SHOW_PICTURE));
    show.keep = true;
  }

  // What the stage last set, so that a pass changes only what differs from the pass before it.
  const fresh = () => ({ fbo: undefined, program: null, units: [], active: -1, depth: undefined, cull: undefined, blend: undefined, viewport: '', elements: null });
  const serial = new WeakMap(); let serials = 0;
  const idOf = o => { if (!serial.has(o)) serial.set(o, ++serials); return serial.get(o); };
  function unit(i, t) {
    if (state.units[i] === t) return;
    if (state.active !== i) { gl.activeTexture(gl.TEXTURE0 + i); state.active = i; }
    gl.bindTexture(gl.TEXTURE_2D, t); state.units[i] = t;
  }
  function uniform(prog, id, v, int = false) {
    const last = prog.last ??= new Map();
    if (last.get(id) === v) return;
    if (int) gl.uniform1i(prog.at(id), v); else gl.uniform1f(prog.at(id), v);
    last.set(id, v);
  }

  function texture([internal, layout, type], w, h, data = null) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    if (state) { state.active = 0; state.units[0] = t; }
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, layout, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  const words = () => [gl.RGBA32I, gl.RGBA_INTEGER, gl.INT];

  /* ---- compiling */
  function shader(type, code) {
    const s = gl.createShader(type);
    gl.shaderSource(s, code); gl.compileShader(s);
    return s;
  }
  // Why the GPU would not take a program: every log the driver kept, which stage it
  // was, and the GPU, since what one driver refuses another takes.
  function refusal(p, v, f) {
    // With nothing in any log and the GPU's name gone, the browser's GPU process quit
    // while building the program: a bug in the browser or its driver, not in the COBOL.
    const x = gl.getExtension('WEBGL_debug_renderer_info'), gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (!gpu && !gl.getShaderInfoLog(v) && !gl.getShaderInfoLog(f) && !gl.getProgramInfoLog(p))
      return "The browser's GPU process stopped while it was building this program, so the GPU gave no reason. That is a bug in the browser or the graphics driver; a simpler program may get past it.";
    const said = [];
    if (!gl.getShaderParameter(v, gl.COMPILE_STATUS)) said.push(`The vertex program did not compile: ${(gl.getShaderInfoLog(v) || 'no reason given').trim()}`);
    if (!gl.getShaderParameter(f, gl.COMPILE_STATUS)) said.push(`The pixel program did not compile: ${(gl.getShaderInfoLog(f) || 'no reason given').trim()}`);
    const linked = (gl.getProgramInfoLog(p) || '').trim();
    if (!said.length) said.push(`The GPU would not link the program: ${linked || 'no reason given'}`);
    else if (linked) said.push(linked);
    said.push(`(GPU: ${gpu})`);
    return said.join(' ');
  }
  // The same code is the same program, so turning a dial in the source costs nothing here.
  function program(vertex, pixel) {
    const key = vertex.code + '\0' + pixel.code;
    if (built.has(key)) return built.get(key);
    const p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, vertex.code), f = shader(gl.FRAGMENT_SHADER, pixel.code);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    const log = ok || gl.isContextLost() ? '' : refusal(p, v, f);
    gl.deleteShader(v); gl.deleteShader(f);
    if (log) { gl.deleteProgram(p); throw new Error(log); }
    const at = new Map(), made = { p, at: id => { if (!at.has(id)) at.set(id, gl.getUniformLocation(p, id)); return at.get(id); } };
    built.set(key, made);
    return made;
  }

  /** Put new programs on the stage. `list` is the source of one pixel program, or passes:
   *  { name, pixel, vertex, count, instances, mode, blend, depth, cull, to, scale, file, vertexFile, indices, first, values }. Passes to the same
   *  picture draw on top of each other. `count` and `instances` may be functions, asked each frame. If one is wrong, all of them stay as they were. */
  function edit(list) {
    list = (Array.isArray(list) ? list : [list]).map(p => typeof p === 'string' ? { pixel: p } : p);
    const next = [], before = built.size;
    let i = 0;
    try {
      for (; i < list.length; i++) {
        const pass = list[i], options = { books: { ...books, ...pass.books }, programs: { ...programs, ...pass.programs }, memory: true, dials: true };
        const asked = JSON.stringify([pass.vertex, pass.pixel, pass.books, pass.programs, pass.file, pass.vertexFile]), old = passes.find(p => p.asked === asked);
        const vertex = old?.made.vertex ?? compile(pass.vertex ?? FULL_SCREEN, { ...options, file: pass.vertexFile ?? 'VERTEX' });
        const pixel = old?.made.pixel ?? compile(pass.pixel, { ...options, file: pass.file ?? 'PROGRAM', from: vertex });
        if (!vertex.passes) throw new Error(`${vertex.program} has no 01 VERTEX in its LINKAGE SECTION, so it isn't a vertex program.`);
        if (pass.mode && !(pass.mode in MODES)) throw new Error(`There is no mode called ${pass.mode}. Use ${Object.keys(MODES).join(', ')}.`);
        if (pass.cull && !(pass.cull in CULLS)) throw new Error(`There is no cull called ${pass.cull}. Use ${Object.keys(CULLS).join(', ')}.`);
        if (pass.depth !== undefined && ![true, false, 'test'].includes(pass.depth)) throw new Error(`depth is true, false or 'test', not ${pass.depth}.`);
        if (pass.indices !== undefined && !(pass.indices?.length >= 0)) throw new Error('indices is a list of vertex numbers.');
        if (pass.indices && !pass.vertex) throw new Error('A pass with indices needs a vertex program.');
        if (pixel.state && pass.vertex) throw new Error(`${pixel.program} keeps WORKING-STORAGE for every pixel, so it has to draw them all. Give that pass no vertex program.`);
        const outs = 1 + (pixel.state?.locations.length ?? 0) + pixel.externals.reduce((n, e) => n + e.locations.length, 0);
        if (outs > Math.min(gl.getParameter(gl.MAX_DRAW_BUFFERS), gl.getParameter(gl.MAX_COLOR_ATTACHMENTS))) throw new Error(`${pixel.program} keeps ${(outs - 1) * 4} words for each pixel, more than this GPU has room for.`);
        const target = (pass.to ?? 'SCREEN').toUpperCase(), key = pass.name ?? `${pixel.program} ${i}`, layout = pixel.state?.fields.join();
        const same = passes.find(p => p.key === key && p.layout === layout && p.target === target && (p.scale ?? 1) === (pass.scale ?? 1));
        next.push({ ...pass, buffer: null, attached: 0, target, key, layout, asked, made: { vertex, pixel }, blend: pass.blend ?? 'none', program: program(vertex, pixel), memory: same?.memory ?? null });
      }
    } catch (e) {
      return { ok: false, error: { message: e.message, line: e.line ?? 0, file: e.file ?? list[i]?.file ?? '', pass: i, name: list[i]?.name ?? null } };
    }
    for (const p of passes) if (p.memory && !next.some(n => n.memory === p.memory)) drop(p.memory);
    for (const p of passes) for (const f of p.fbos?.values() ?? []) gl.deleteFramebuffer(f);
    passes = next; given = list;
    // With `direct`, the passes to the screen draw straight on the canvas, unless one keeps WORKING-STORAGE or an
    // EXTERNAL record, is drawn at another scale, or anything reads the screen's picture.
    straight = direct && passes.every(p => p.target !== 'SCREEN' || (!p.made.pixel.state && !p.made.pixel.externals.length && (p.scale ?? 1) === 1))
      && !passes.some(p => [p.made.vertex, p.made.pixel].some(m => m.samplers.some(t => t.name === 'SCREEN' || (t.name === 'LAST-FRAME' && p.target === 'SCREEN'))));
    state = fresh();
    sweep();
    const used = new Set([show, ...passes.map(p => p.program)]);
    const compiled = built.size - before;
    if (built.size > 24) for (const [k, b] of built) if (!used.has(b)) { gl.deleteProgram(b.p); built.delete(k); }
    return { ok: true, error: null, compiled, dials: dials(), passes: passes.map(({ name, made, target }) => ({ name, ...made, to: target })) };
  }
  const dials = () => passes.flatMap((p, pass) => [...p.made.vertex.dials.map(d => ({ ...d, pass, vertex: true })), ...p.made.pixel.dials.map(d => ({ ...d, pass }))]);

  /* ---- storage that outlives a frame: two of everything, one to read and one to write */
  const drop = pair => { pair.sides.flat().forEach(t => gl.deleteTexture(t)); if (pair.depth) gl.deleteRenderbuffer(pair.depth); };
  function pair(n, w, h, kind) {
    return { w, h, n, now: 0, sides: [0, 1].map(() => Array.from({ length: n }, () => texture(kind, w, h, null))) };
  }
  function picture(name, w, h) {
    let p = pictures.get(name);
    if (p && (p.w !== w || p.h !== h)) { drop(p); p = null; }
    if (!p) pictures.set(name, p = { ...pair(1, w, h, format), drawn: false, depth: null, deep: false });
    return p;
  }
  // One depth buffer for each picture, made the first time a pass asks for it, and shared by every pass to that picture.
  function depthOf(p) {
    if (!p.depth) {
      p.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, p.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, p.w, p.h);
    }
    return p.depth;
  }
  function external(e, w, h) {
    let p = externals.get(e.name);
    if (p && p.kind !== e.kind) throw new Error(`${e.name} is EXTERNAL, and it is laid out differently in another program.`);
    if (p && (p.w !== w || p.h !== h)) { if (p.frame === frames) throw new Error(`${e.name} is EXTERNAL, and passes of different sizes use it.`); drop(p); p = null; }
    if (!p) externals.set(e.name, p = Object.assign(pair(e.ids.length, w, h, words()), { kind: e.kind }));
    p.frame = frames;
    return p;
  }

  /* ---- what the page gives */
  // A held array has a texture of its own, so that passes can each read a different one under the same name.
  // A held table of bytes over 255, such as a picture's colours, is kept as bytes: a quarter of the memory
  // for the GPU to read, and the same numbers when it reads them.
  // A { data, version } has a texture of its own too, and goes to the GPU again only when its version is another.
  function table(record, sampler, given) {
    const own = versioned(given), value = own ? given.data : given;
    const dims = record.fields[0].dims, k = record.fields.length, w = dims.at(-1), h = dims.slice(0, -1).reduce((a, b) => a * b, 1);
    const keep = own || held.has(value), key = own ? given : keep ? value : record.name;
    let t = tables.get(key);
    if (t && t.from === value && keep && t.version === given.version) return t.texture;
    const small = keep && !own && compact && !sampler.int ? bytesOf(value, k, w * h) : null;
    if (t && (t.w !== w || t.h !== h || t.int !== sampler.int || t.small !== !!small)) { gl.deleteTexture(t.texture); tables.delete(key); t = null; }
    if (!t) {
      if (Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error(`${record.name} is ${w} by ${h}, too big for this GPU.`);
      const kind = sampler.int ? words() : small ? [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE] : [gl.RGBA32F, gl.RGBA, gl.FLOAT];
      tables.set(key, t = { w, h, int: sampler.int, small: !!small, data: small ? null : new (sampler.int ? Int32Array : Float32Array)(w * h * 4), from: null });
      t.texture = texture(kind, w, h, small ? null : t.data);
    }
    t.from = value; t.version = given.version;
    unit(0, t.texture);
    if (small) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, small); return t.texture; }
    // Laid out as the GPU has it already: nothing to copy.
    if (own && k === 4 && value.length === w * h * 4 && value.constructor === t.data.constructor) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, sampler.int ? gl.RGBA_INTEGER : gl.RGBA, sampler.int ? gl.INT : gl.FLOAT, value);
      return t.texture;
    }
    const n = Math.min(w * h * k, value.length);
    t.data.fill(0);
    if (k === 4) for (let i = 0; i < n; i++) t.data[i] = value[i];
    else for (let i = 0; i < n; i++) t.data[Math.floor(i / k) * 4 + i % k] = value[i];
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, sampler.int ? gl.RGBA_INTEGER : gl.RGBA, sampler.int ? gl.INT : gl.FLOAT, t.data);
    return t.texture;
  }
  // Textures of held arrays that nothing reads any more.
  function sweep() {
    const live = new Set([...Object.values(kept), ...passes.flatMap(p => Object.values(p.values ?? {}))]);
    for (const [k, t] of tables) if (typeof k === 'object' && !live.has(k)) { gl.deleteTexture(t.texture); tables.delete(k); }
  }
  // A list of vertex numbers, in a buffer the GPU keeps, made once for each array.
  function elementsOf(list) {
    let b = elements.get(list);
    if (!b) {
      b = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); state.elements = b;
      const words = list instanceof Uint32Array ? list : list instanceof Int32Array ? new Uint32Array(list.buffer, list.byteOffset, list.length) : Uint32Array.from(list);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, words, gl.STATIC_DRAW);
      elements.set(list, b);
    }
    return b;
  }

  let frames = 0;
  function fit() {
    let [w, h] = size ?? [canvas.clientWidth * pixelRatio, canvas.clientHeight * pixelRatio];
    w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    width = w; height = h;
  }

  /** Draw one frame. `values` maps COBOL names in the LINKAGE SECTIONs to a number, text, or an array for
   *  a table. A table that the page changes in place is { data, version }: it goes to the GPU again only when
   *  its version is another. A name left out keeps the value it had; a name nobody uses is ignored. `only` is the names
   *  of the passes to draw, for a scene that changes; the others keep their pictures and their storage. */
  function frame(values = {}, { only = null } = {}) {
    if (lost || !passes.length) return;
    Object.assign(kept, values);
    fit(); frames++;
    for (const p of pictures.values()) p.drawn = p.deep = false;
    const uploaded = new Map();
    const now = only ? passes.filter(p => only.includes(p.name)) : passes;
    if (!now.length) return;
    state = fresh();
    const onScreen = straight && !only && scale === 1, canvasPicture = { drawn: false, deep: false };
    for (const pass of now) {
      const s = pass.scale ?? 1, w = Math.max(1, Math.round(width * s)), h = Math.max(1, Math.round(height * s)), { made: { pixel, vertex }, program: prog } = pass;
      const there = onScreen && pass.target === 'SCREEN';
      const target = there ? canvasPicture : picture(pass.target, w, h), first = !target.drawn, local = pass.values;
      if (first && !there) target.now ^= 1;
      const reads = [], attach = there ? [] : [target.sides[target.now][0]], turn = [];
      if (pixel.state) {
        let m = pass.memory;
        if (m && (m.w !== w || m.h !== h)) { drop(m); m = null; }
        if (!m) m = pass.memory = Object.assign(pair(pixel.state.ids.length, w, h, words()), { fresh: true });
        pixel.state.ids.forEach((id, i) => reads.push([id, m.sides[m.now][i]]));
        attach.push(...m.sides[m.now ^ 1]); turn.push(m);
      }
      for (const e of pixel.externals) {
        const x = external(e, w, h);
        e.ids.forEach((id, i) => reads.push([id, x.sides[x.now][i]]));
        if (e.written) { attach.push(...x.sides[x.now ^ 1]); turn.push(x); }
      }
      for (const made of [vertex, pixel]) for (const t of made.samplers) {
        const name = t.name === 'LAST-FRAME' ? pass.target : t.name, p = pictures.get(name);
        // A pass sees its own picture as it was last frame.
        if (p && !(name in kept) && !(local && name in local)) { reads.push([t.id, p.sides[p === target ? p.now ^ 1 : p.now][0]]); continue; }
        const record = made.linkage.find(r => r.name === t.name), one = record?.fields.length === 1 ? record.fields[0].name : null;
        const value = record && (local?.[t.name] ?? (one && local?.[one]) ?? kept[t.name] ?? (one ? kept[one] : undefined));
        if (value === undefined) { reads.push([t.id, t.int ? empty.int : empty.float]); continue; }
        if (!uploaded.has(value)) uploaded.set(value, table(record, t, value));
        reads.push([t.id, uploaded.get(value)]);
      }
      const deep = !!pass.depth;
      // One framebuffer for each set of pictures a pass draws to, kept, so a frame binds it and attaches nothing.
      let fbo = null;
      if (!there) {
        const key = `${attach.map(idOf).join()}|${deep ? idOf(depthOf(target)) : ''}`, fbos = pass.fbos ??= new Map();
        fbo = fbos.get(key);
        if (!fbo) {
          if (fbos.size >= 4) { for (const f of fbos.values()) gl.deleteFramebuffer(f); fbos.clear(); }
          fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          attach.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
          if (deep) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthOf(target));
          gl.drawBuffers(attach.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
          fbos.set(key, fbo); state.fbo = fbo;
        }
      }
      if (state.fbo !== fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); state.fbo = fbo; }
      if (state.viewport !== `${w} ${h}`) { gl.viewport(0, 0, w, h); state.viewport = `${w} ${h}`; }
      if (first) gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
      if (deep && !target.deep) { gl.depthMask(true); state.depth = undefined; gl.clearBufferfv(gl.DEPTH, 0, [1]); target.deep = true; }
      if (state.depth !== pass.depth) {
        if (deep) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(pass.depth !== 'test'); } else gl.disable(gl.DEPTH_TEST);
        state.depth = pass.depth;
      }
      if (state.cull !== (pass.cull ?? 'none')) {
        const cull = CULLS[pass.cull ?? 'none'];
        if (cull) { gl.enable(gl.CULL_FACE); gl.cullFace(gl[cull]); } else gl.disable(gl.CULL_FACE);
        state.cull = pass.cull ?? 'none';
      }
      if (state.program !== prog) { gl.useProgram(prog.p); state.program = prog; }
      reads.forEach(([id, t], i) => { unit(i, t); uniform(prog, id, i, true); });
      const own = n => (n === 'SCREEN-W' ? w : n === 'SCREEN-H' ? h : local && n in local ? local[n] : kept[n]);
      for (const made of [vertex, pixel]) {
        for (const u of made.uniforms) {
          if (u.type === 'bytes') {
            const buf = pack(made.linkage.find(r => r.name === u.name), { ...kept, ...local, 'SCREEN-W': w, 'SCREEN-H': h }), whole = new Int32Array(Math.ceil(u.size / 16) * 4);
            whole.set(new Int32Array(buf.buffer)); gl.uniform4iv(prog.at(u.id), whole);
          } else if (u.type === 'int') uniform(prog, u.id, scaled(own(u.name) ?? 0, u.scale ?? 0), true);
          else uniform(prog, u.id, own(u.name) ?? 0);
        }
        for (const d of made.dials) { const v = turned.get(d.name) ?? d.value; d.type === 'int' ? uniform(prog, d.id, scaled(v, d.scale ?? 0), true) : uniform(prog, d.id, v); }
      }
      if (pixel.state) { uniform(prog, pixel.state.fresh, pass.memory.fresh ? 1 : 0, true); pass.memory.fresh = false; }
      if (state.blend !== pass.blend) {
        if (pass.blend === 'none') gl.disable(gl.BLEND);
        else { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, pass.blend === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); }
        state.blend = pass.blend;
      }
      const mode = gl[MODES[pass.mode ?? 'triangles']], many = times(pass.instances);
      if (many === 0) {
        // Nobody to draw this frame.
      } else if (pass.indices) {
        // The vertex program's VERTEX-NO is then each number in the list, and the GPU reuses a corner it has just worked out.
        const from = pass.first ?? 0, count = times(pass.count) ?? pass.indices.length - from, list = elementsOf(pass.indices);
        if (state.elements !== list) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, list); state.elements = list; }
        if (many) gl.drawElementsInstanced(mode, count, gl.UNSIGNED_INT, from * 4, many); else gl.drawElements(mode, count, gl.UNSIGNED_INT, from * 4);
      } else {
        const count = times(pass.count) ?? 3;
        if (many) gl.drawArraysInstanced(mode, 0, count, many); else gl.drawArrays(mode, 0, count);
      }
      for (const m of turn) m.now ^= 1;
      target.drawn = true;
    }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    state = fresh();
    wentStraight = onScreen && canvasPicture.drawn;
    if (wentStraight) return;
    const screen = pictures.get('SCREEN') ?? pictures.get(now.at(-1).target);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(show.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, screen.sides[screen.now][0]);
    gl.uniform1i(show.at('tex_PICTURE_IN'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const losing = e => { e.preventDefault(); lost = true; };
  const restored = () => { lost = false; passes = []; start(); edit(given); };
  canvas.addEventListener('webglcontextlost', losing);
  canvas.addEventListener('webglcontextrestored', restored);
  start();

  return {
    gl, edit, frame,
    /** Give the stage tables that won't change, such as a model or its textures: they go to the GPU once, and
     *  again only when the page holds a different array under that name. Until then, frame() needn't name them.
     *  A pass's own `values` can be held too: each array gets a texture of its own. */
    hold(values) { for (const v of Object.values(values)) if (v && typeof v === 'object') held.add(v); Object.assign(kept, values); sweep(); },
    /** Every dial of the programs on the stage, as compile() describes them, with the number of their pass. */
    get dials() { return dials(); },
    /** Set a dial without touching the source. Without a value, it goes back to its VALUE clause. */
    turn(name, value) { if (value === undefined) turned.delete(name); else turned.set(name, value); },
    /** Put WORKING-STORAGE back to its VALUEs, EXTERNAL records to zero and the pictures to black, as if nothing had run. */
    reset() {
      for (const p of passes) if (p.memory) p.memory.fresh = true;
      for (const x of externals.values()) drop(x);
      for (const p of pictures.values()) drop(p);
      externals.clear(); pictures.clear();
    },
    /** Take the stage down and give the GPU its memory back. The canvas can't have another stage after it. */
    close() {
      canvas.removeEventListener('webglcontextlost', losing);
      canvas.removeEventListener('webglcontextrestored', restored);
      lost = true; passes = []; given = [];
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
    /** Whether the last frame was drawn straight on the canvas (`direct`), with no picture in between. */
    get direct() { return wentStraight; },
    /** Draw fewer pixels, for a GPU that can't keep up: 1 is all of them. */
    get scale() { return scale; }, set scale(v) { scale = v; },
    /** The size of the picture in pixels, or null to follow the canvas's place on the page. */
    get size() { return size ?? [width, height]; }, set size(v) { size = v; },
    /** The numbers in a picture: red, green, blue and alpha for each pixel, from the bottom left. */
    read(name = 'SCREEN') {
      if (name.toUpperCase() === 'SCREEN' && wentStraight) {
        // Drawn straight on the canvas: its bytes, which the browser keeps until the page next shows them.
        const b = new Uint8Array(width * height * 4), out = new Float32Array(b.length);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, b);
        b.forEach((v, i) => { out[i] = v / 255; });
        return out;
      }
      const p = pictures.get(name.toUpperCase()), out = new Float32Array(p.w * p.h * 4), f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p.sides[p.now][0], 0);
      if (format[2] === gl.UNSIGNED_BYTE) { const b = new Uint8Array(out.length); gl.readPixels(0, 0, p.w, p.h, gl.RGBA, gl.UNSIGNED_BYTE, b); b.forEach((v, i) => { out[i] = v / 255; }); }
      else gl.readPixels(0, 0, p.w, p.h, gl.RGBA, gl.FLOAT, out);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f);
      return out;
    },
  };
}
