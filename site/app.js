import { $, $$, editor, json, esc } from "./kit.js";
import { compile, withDial } from "./src/cobgl.js";
import { createStage } from "./src/stage.js";

const site = await json("data/site.json");
$("[data-commit]").textContent = site.commit.slice(0, 7);
$("[data-commit]").href = `https://github.com/cobolverse/cobgl/commit/${site.commit}`;

const canvas = $("#screen"), said = $("#said"), made = $("#made");
const pointer = { x: 0, y: 0 };
let opening = false, stage = null, noStage = "", show = null, part = 0, dials = [];
try { stage = createStage(canvas, { pixelRatio: Math.min(devicePixelRatio, 1.5) }); } catch (e) { noStage = e.message; }

// The programs of the picture that's open, as the stage takes them.
const pass = () => {
  const by = (role) => show.files.find((f) => f.role === role);
  const vertex = by("vertex"), pixel = by("pixel");
  return { pixel: pixel.text, file: pixel.name, ...(vertex && { vertex: vertex.text, vertexFile: vertex.name }), mode: show.mode, count: show.count, blend: show.blend };
};
function build() {
  if (stage) return stage.edit([pass()]);
  try {
    const p = pass(), options = { memory: true, dials: true }, vertex = p.vertex && compile(p.vertex, { ...options, file: p.vertexFile });
    const pixel = compile(p.pixel, { ...options, file: p.file, from: vertex });
    return { ok: true, compiled: 0, passes: [{ vertex, pixel }], dials: [...(vertex?.dials ?? []), ...pixel.dials] };
  } catch (e) { return { ok: false, error: { message: e.message, line: e.line ?? 0, file: e.file } }; }
}

const src = editor($("#src"), {
  label: "COBOL source",
  wait: 250,
  onChange(text) {
    const file = show.files[part], start = performance.now();
    file.text = text;
    const r = build();
    if (r.ok) {
      const ms = Math.max(1, Math.round(performance.now() - start)), lines = text.trimEnd().split("\n").length;
      made.textContent = r.passes[0][file.role].code;
      said.className = "";
      said.textContent = noStage ? `${noStage} The compiler still works: ${lines} lines of COBOL compiled in ${ms} ms.`
        : r.compiled || opening ? `${lines} lines of COBOL compiled in ${ms} ms.` : "Only a VALUE changed, so the shader stays as it is.";
      src.mark();
      setDials(r.dials);
      draw();
    } else {
      said.className = "bad";
      const here = r.error.file === file.name;
      said.textContent = r.error.line ? `${here ? "" : `${r.error.file}, `}Line ${r.error.line}: ${r.error.message}`.replace(/^(.*), Line/, "$1, line") : r.error.message;
      src.mark((n) => (here && n === r.error.line ? "hit" : ""));
    }
  },
});

/* A slider for every VALUE with an 88 that gives its range. It edits the COBOL. */
const box = $("#dials");
function setDials(list) {
  dials = list.filter((d) => d.min !== null && d.file === show.files[part].name);
  const names = dials.map((d) => d.name).join();
  if (box.dataset.names !== names) {
    box.dataset.names = names;
    box.innerHTML = dials.map((d) => `<label><span>${esc(d.name)}</span><input type="range" data-name="${esc(d.name)}"><output></output></label>`).join("");
  }
  box.hidden = !dials.length;
  dials.forEach((d, i) => {
    const row = box.children[i], input = $("input", row);
    Object.assign(input, { min: d.min, max: d.max, step: d.type === "int" ? 1 : Number(((d.max - d.min) / 400).toPrecision(2)) });
    if (document.activeElement !== input) input.value = d.value;
    $("output", row).textContent = d.value;
  });
}
box.addEventListener("input", (e) => {
  const d = dials.find((x) => x.name === e.target.dataset.name);
  if (!d || said.classList.contains("bad")) return;
  src.replace(withDial(src.text, d, Number(e.target.value)));
  src.mark((n) => (n === d.line ? "turned" : ""));
});

$("#pick").innerHTML = site.programs.map((p) => `<button class="btn s" type="button">${p.name}</button>`).join("");
const look = (i) => {
  part = i;
  $("#file").innerHTML = show.files.length === 1 ? `<span>${show.files[0].name}</span>`
    : show.files.map((f, k) => `<button class="tab" type="button" aria-pressed="${k === i}">${f.name}</button>`).join("");
  opening = true;
  src.set(show.files[i].text);
  opening = false;
};
const open = (name) => {
  $$("#pick button").forEach((b) => b.setAttribute("aria-pressed", b.textContent === name));
  const p = site.programs.find((x) => x.name === name);
  show = { ...p, files: p.files.map((f) => ({ ...f, text: f.source })) };
  $("#what").textContent = p.what;
  stage?.reset();
  look(0);
};
$("#pick").addEventListener("click", (e) => e.target.matches("button") && open(e.target.textContent));
$("#file").addEventListener("click", (e) => e.target.matches("button") && look($$("#file button").indexOf(e.target)));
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

let clock = 0, before = 0;
function draw() {
  stage?.frame({ CLOCK: clock, "POINTER-X": pointer.x, "POINTER-Y": pointer.y });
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
  draw();
  watch();
}

// A GPU that can't keep up is still busy 40 ms after a CALL, or it holds up the page so that the timer
// here comes late. After more than half a second of that, it gets fewer pixels. The time between frames
// can't tell: a browser also holds back the frames of a window it thinks nobody looks at.
let late = [], watching = false;
function watch() {
  const { gl } = stage, done = !watching && gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), start = performance.now();
  if (!done) return;
  gl.flush();
  watching = true;
  setTimeout(() => {
    const took = performance.now() - start, busy = gl.getSyncParameter(done, gl.SYNC_STATUS) === gl.UNSIGNALED;
    watching = false;
    gl.deleteSync(done);
    late = busy || took > 120 ? [...late, took] : [];
    if (late.length > 3 && late.reduce((a, b) => a + b) > 500 && stage.scale > 0.25) { stage.scale *= 0.7; late = []; }
  }, 40);
}

const asked = decodeURIComponent(location.hash.slice(1)).toUpperCase();
open(site.programs.some((p) => p.name === asked) ? asked : site.programs[0].name);
if (stage) requestAnimationFrame(frame);
