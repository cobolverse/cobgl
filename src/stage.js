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
const CULLS = { none: null, back: 'BACK', front: 'FRONT' };

export function createStage(canvas, { books = {}, programs = {}, pixelRatio = Math.min(globalThis.devicePixelRatio ?? 1, 2), size = null, fullPrecision = false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) throw new Error('This browser has no WebGL 2, so there is no GPU to run COBOL on.');
  let passes = [], given = [], show, format, width = 0, height = 0, scale = 1, lost = false;
  let built, pictures, externals, tables, empty;
  const turned = new Map();           // dials set by hand
  const held = new WeakSet();         // tables the page promised not to change, sent to the GPU once
  const kept = {};                    // the last value of everything the page gave

  function start() {
    const float = gl.getExtension('EXT_color_buffer_float');
    const half = float || gl.getExtension('EXT_color_buffer_half_float');
    if (fullPrecision && !float) throw new Error('This GPU can\'t draw to 32-bit pictures.');
    gl.getExtension('EXT_float_blend');
    format = fullPrecision ? [gl.RGBA32F, gl.RGBA, gl.FLOAT] : half ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
    built = new Map(); pictures = new Map(); externals = new Map(); tables = new Map();
    empty = { float: texture([gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], 1, 1), int: texture([gl.RGBA32I, gl.RGBA_INTEGER, gl.INT], 1, 1) };
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.DITHER);
    show = program(compile(FULL_SCREEN), compile(SHOW_PICTURE));
    show.keep = true;
  }

  function texture([internal, layout, type], w, h, data = null) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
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
  // The same code is the same program, so turning a dial in the source costs nothing here.
  function program(vertex, pixel) {
    const key = vertex.code + '\0' + pixel.code;
    if (built.has(key)) return built.get(key);
    const p = gl.createProgram(), v = shader(gl.VERTEX_SHADER, vertex.code), f = shader(gl.FRAGMENT_SHADER, pixel.code);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    const log = ok || gl.isContextLost() ? '' : gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f) || gl.getProgramInfoLog(p) || 'The GPU turned the program down.';
    gl.deleteShader(v); gl.deleteShader(f);
    if (log) { gl.deleteProgram(p); throw new Error(log); }
    const at = new Map(), made = { p, at: id => { if (!at.has(id)) at.set(id, gl.getUniformLocation(p, id)); return at.get(id); } };
    built.set(key, made);
    return made;
  }

  /** Put new programs on the stage. `list` is the source of one pixel program, or passes:
   *  { name, pixel, vertex, count, instances, mode, blend, depth, cull, to, scale, file, vertexFile }. Passes to the same
   *  picture draw on top of each other. If one is wrong, all of them stay as they were. */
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
    for (const p of passes) if (p.buffer) gl.deleteFramebuffer(p.buffer);
    passes = next; given = list;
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
  function table(record, sampler, value) {
    const dims = record.fields[0].dims, k = record.fields.length, w = dims.at(-1), h = dims.slice(0, -1).reduce((a, b) => a * b, 1);
    let t = tables.get(record.name);
    if (t && (t.w !== w || t.h !== h || t.int !== sampler.int)) { gl.deleteTexture(t.texture); t = null; }
    if (!t) {
      if (Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error(`${record.name} is ${w} by ${h}, too big for this GPU.`);
      tables.set(record.name, t = { w, h, int: sampler.int, data: new (sampler.int ? Int32Array : Float32Array)(w * h * 4), from: null });
      t.texture = texture(sampler.int ? words() : [gl.RGBA32F, gl.RGBA, gl.FLOAT], w, h, t.data);
    }
    if (t.from === value && held.has(value)) return t.texture;
    t.from = value;
    const n = Math.min(w * h * k, value.length);
    t.data.fill(0);
    if (k === 4) for (let i = 0; i < n; i++) t.data[i] = value[i];
    else for (let i = 0; i < n; i++) t.data[Math.floor(i / k) * 4 + i % k] = value[i];
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, sampler.int ? gl.RGBA_INTEGER : gl.RGBA, sampler.int ? gl.INT : gl.FLOAT, t.data);
    return t.texture;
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
   *  a table. A name left out keeps the value it had; a name nobody uses is ignored. `only` is the names
   *  of the passes to draw, for a scene that changes; the others keep their pictures and their storage. */
  function frame(values = {}, { only = null } = {}) {
    if (lost || !passes.length) return;
    Object.assign(kept, values);
    fit(); frames++;
    for (const p of pictures.values()) p.drawn = p.deep = false;
    const uploaded = new Map();
    const now = only ? passes.filter(p => only.includes(p.name)) : passes;
    if (!now.length) return;
    for (const pass of now) {
      const s = pass.scale ?? 1, w = Math.max(1, Math.round(width * s)), h = Math.max(1, Math.round(height * s)), { made: { pixel, vertex }, program: prog } = pass;
      const target = picture(pass.target, w, h), first = !target.drawn;
      if (first) target.now ^= 1;
      const reads = [], attach = [target.sides[target.now][0]], turn = [];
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
        if (p && !(name in kept)) { reads.push([t.id, p.sides[p === target ? p.now ^ 1 : p.now][0]]); continue; }
        const record = made.linkage.find(r => r.name === t.name);
        const value = record && (kept[t.name] ?? (record.fields.length === 1 ? kept[record.fields[0].name] : undefined));
        if (value === undefined) { reads.push([t.id, t.int ? empty.int : empty.float]); continue; }
        if (!uploaded.has(t.name)) uploaded.set(t.name, table(record, t, value));
        reads.push([t.id, uploaded.get(t.name)]);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, pass.buffer ??= gl.createFramebuffer());
      for (let i = 0; i < Math.max(attach.length, pass.attached ?? 0); i++) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, attach[i] ?? null, 0);
      pass.attached = attach.length;
      const deep = !!pass.depth;
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep ? depthOf(target) : null);
      gl.drawBuffers(attach.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      gl.viewport(0, 0, w, h);
      if (first) gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
      if (deep && !target.deep) { gl.depthMask(true); gl.clearBufferfv(gl.DEPTH, 0, [1]); target.deep = true; }
      if (deep) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(pass.depth !== 'test'); } else gl.disable(gl.DEPTH_TEST);
      const cull = CULLS[pass.cull ?? 'none'];
      if (cull) { gl.enable(gl.CULL_FACE); gl.cullFace(gl[cull]); } else gl.disable(gl.CULL_FACE);
      gl.useProgram(prog.p);
      reads.forEach(([id, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prog.at(id), i); });
      gl.activeTexture(gl.TEXTURE0);
      const own = { ...kept, 'SCREEN-W': w, 'SCREEN-H': h };
      for (const made of [vertex, pixel]) {
        for (const u of made.uniforms) {
          if (u.type === 'bytes') {
            const buf = pack(made.linkage.find(r => r.name === u.name), own), whole = new Int32Array(Math.ceil(u.size / 16) * 4);
            whole.set(new Int32Array(buf.buffer)); gl.uniform4iv(prog.at(u.id), whole);
          } else if (u.type === 'int') gl.uniform1i(prog.at(u.id), scaled(own[u.name] ?? 0, u.scale ?? 0));
          else gl.uniform1f(prog.at(u.id), own[u.name] ?? 0);
        }
        for (const d of made.dials) { const v = turned.get(d.name) ?? d.value; d.type === 'int' ? gl.uniform1i(prog.at(d.id), scaled(v, d.scale ?? 0)) : gl.uniform1f(prog.at(d.id), v); }
      }
      if (pixel.state) { gl.uniform1i(prog.at(pixel.state.fresh), pass.memory.fresh ? 1 : 0); pass.memory.fresh = false; }
      if (pass.blend === 'none') gl.disable(gl.BLEND);
      else { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, pass.blend === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); }
      const mode = gl[MODES[pass.mode ?? 'triangles']], count = pass.count ?? 3;
      if (pass.instances) gl.drawArraysInstanced(mode, 0, count, pass.instances); else gl.drawArrays(mode, 0, count);
      for (const m of turn) m.now ^= 1;
      target.drawn = true;
    }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    const screen = pictures.get('SCREEN') ?? pictures.get(now.at(-1).target);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(show.p);
    gl.bindTexture(gl.TEXTURE_2D, screen.sides[screen.now][0]);
    gl.uniform1i(show.at('tex_PICTURE_IN'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; passes = []; start(); edit(given); });
  start();

  return {
    gl, edit, frame,
    /** Give the stage tables that won't change, such as a model or its textures: they go to the GPU once, and
     *  again only when the page holds a different array under that name. Until then, frame() needn't name them. */
    hold(values) { for (const v of Object.values(values)) if (v && typeof v === 'object') held.add(v); Object.assign(kept, values); },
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
    /** Draw fewer pixels, for a GPU that can't keep up: 1 is all of them. */
    get scale() { return scale; }, set scale(v) { scale = v; },
    /** The size of the picture in pixels, or null to follow the canvas's place on the page. */
    get size() { return size ?? [width, height]; }, set size(v) { size = v; },
    /** The numbers in a picture: red, green, blue and alpha for each pixel, from the bottom left. */
    read(name = 'SCREEN') {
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
