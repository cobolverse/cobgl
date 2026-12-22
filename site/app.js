import { $, $$, editor, json } from "./kit.js";
import { compile, CobolError } from "./src/cobgl.js";

const site = await json("data/site.json");
$("[data-commit]").textContent = site.commit.slice(0, 7);
$("[data-commit]").href = `https://github.com/cobolverse/cobgl/commit/${site.commit}`;

const canvas = $("#screen"), said = $("#said"), made = $("#made");
const gl = canvas.getContext("webgl2", { antialias: false });
const pointer = { x: 0, y: 0 };
let shown = null;               // { program, uniforms: [[location, name]] }

function shader(type, code) {
  const s = gl.createShader(type);
  gl.shaderSource(s, code);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

const vertex = gl && shader(gl.VERTEX_SHADER, compile(site.triangle).code);

function build(source) {
  const made = compile(source);
  if (gl) {
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, made.code));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    if (shown) gl.deleteProgram(shown.program);
    shown = { program, uniforms: made.uniforms.map((u) => [gl.getUniformLocation(program, u.id), u.name]) };
  }
  return made;
}

const src = editor($("#src"), {
  label: "COBOL source",
  wait: 250,
  onChange(text) {
    try {
      const start = performance.now(), result = build(text);
      made.textContent = result.code;
      said.className = "";
      said.textContent = gl ? `${text.trimEnd().split("\n").length} lines of COBOL compiled in ${Math.max(1, Math.round(performance.now() - start))} ms.`
        : "This browser has no WebGL 2, so there is no picture. The compiler still works.";
      src.mark();
      draw();
    } catch (e) {
      said.className = "bad";
      said.textContent = e instanceof CobolError ? `Line ${e.line}: ${e.message}` : e.message;
      src.mark((n) => (n === e.line ? "hit" : ""));
    }
  },
});

$("#pick").innerHTML = site.programs.map((p) => `<button class="btn s" type="button">${p.name}</button>`).join("");
const open = (name) => {
  $$("#pick button").forEach((b) => b.setAttribute("aria-pressed", b.textContent === name));
  $("#file").textContent = `${name}.cob`;
  src.set(site.programs.find((p) => p.name === name).source);
};
$("#pick").addEventListener("click", (e) => e.target.matches("button") && open(e.target.textContent));
$("#show").onclick = () => {
  const on = made.hidden;
  made.hidden = !on;
  $("#src").hidden = on;
  $("#show").setAttribute("aria-pressed", on);
};

addEventListener("pointermove", (e) => {
  pointer.x = (2 * e.clientX) / innerWidth - 1;
  pointer.y = 1 - (2 * e.clientY) / innerHeight;
}, { passive: true });

// One frame. Programs that need too long for a frame get fewer pixels.
let scale = 1, clock = 0, before = 0, slow = 0;
function draw() {
  if (!shown) return;
  const size = Math.min(devicePixelRatio, 1.5) * scale;
  const w = Math.max(1, Math.round(canvas.clientWidth * size)), h = Math.max(1, Math.round(canvas.clientHeight * size));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  gl.useProgram(shown.program);
  const values = { "SCREEN-W": w, "SCREEN-H": h, CLOCK: clock, "POINTER-X": pointer.x, "POINTER-Y": pointer.y };
  for (const [at, name] of shown.uniforms) gl.uniform1f(at, values[name] ?? 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
const still = matchMedia("(prefers-reduced-motion: reduce)");
let visible = true;
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
function frame(ms) {
  requestAnimationFrame(frame);
  const took = ms - before;
  before = ms;
  if (!visible || still.matches) return;
  clock += Math.min(took, 100) / 1000;
  slow = took > 40 && took < 1000 ? slow + 1 : 0;
  if (slow > 12 && scale > 0.25) { scale *= 0.7; slow = 0; }
  draw();
}

open(site.programs[0].name);
if (gl) requestAnimationFrame(frame);
