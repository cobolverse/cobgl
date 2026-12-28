// Temporary: link SIGN as main's cobgl and this branch's write it, on Direct3D 11.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const src = fs.readFileSync(new URL('d3d/SIGN.cob', import.meta.url), 'utf8');
const shaders = {};
for (const [name, lib] of [['main', process.argv[2]], ['branch', '../src/cobgl.js']]) {
  const { compile } = await import(new URL(lib, import.meta.url));
  shaders[name] = compile(src).code;
}
for (const [name, code] of Object.entries(shaders)) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=d3d11-warp', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  const r = await page.evaluate(fs_ => {
    const gl = document.createElement('canvas').getContext('webgl2'), x = gl.getExtension('WEBGL_debug_renderer_info');
    const sh = (t, c) => { const s = gl.createShader(t); gl.shaderSource(s, c); gl.compileShader(s); return s; };
    const v = sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(float(gl_VertexID & 1) * 4.0 - 1.0, float(gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }');
    const f = sh(gl.FRAGMENT_SHADER, fs_), p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    return { renderer: gl.getParameter(x.UNMASKED_RENDERER_WEBGL), linked: gl.getProgramParameter(p, gl.LINK_STATUS), log: gl.getShaderInfoLog(f) + gl.getProgramInfoLog(p), lost: gl.isContextLost() };
  }, code).catch(e => ({ error: e.message }));
  console.log(`PROBE ${name}`, JSON.stringify(r));
  await browser.close();
}
