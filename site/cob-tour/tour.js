// cob-tour: a guided flight through the cobolverse.
//
// The COBOL in cob/ does the work. On the graphics card, SKY, FAR, DUST, ARCS, STARS, HALO and
// PRINT draw every frame (with DOT, ROPE and GLINT for the points and ribbons they put down).
// In JavaScript, compiled by the same cobgl, GALAXY says where every project is, FLIGHT flies
// the eye from stop to stop, and LOOK, the program the graphics card CALLs to place each star,
// places the names on the page. This file reads the keyboard and the mouse and hands numbers
// over; it doesn't draw anything or work out where anything is.
import { compile } from '../src/cobgl.js';
import { createStage } from '../src/stage.js';
import { GROUPS, PROJECTS, LANES, ORG, HOME } from './atlas.js';

const $ = (s) => document.querySelector(s);
const FILES = ['EYE.cpy', 'LOOK.cob', 'SKY.cob', 'FAR.cob', 'DUST.cob', 'DOT.cob', 'ARCS.cob', 'ROPE.cob', 'STARS.cob', 'GLINT.cob',
  'HALO.cob', 'PRINT.cob', 'GALAXY.cob', 'FLIGHT.cob'];
const ON_PAGES = location.hostname === 'cobolverse.github.io';
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const BASE_LENS = 1.75, DUST_COUNT = 16000, FAR_COUNT = 2200, SEGMENTS = 28;

const text = Object.fromEntries(await Promise.all(FILES.map(async (f) => {
  const r = await fetch(`cob/${f}`);
  if (!r.ok) throw new Error(`cob/${f}: ${r.status}`);
  return [f, await r.text()];
})));
const books = { EYE: text['EYE.cpy'] }, programs = { LOOK: text['LOOK.cob'] };
const cpu = (file) => new Function(compile(text[file], { target: 'js', file, books, programs }).code)();
const galaxy = cpu('GALAXY.cob'), flight = cpu('FLIGHT.cob'), look = cpu('LOOK.cob');

/* ---- the stops: an opening, then each group and its projects, then home */
const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
function place(k, m, hub) {
  Object.assign(galaxy.L, { GROUP_K: k, MEMBER_M: m, WITH_HUB: hub ? 1 : 0 });
  galaxy.RUN();
  const L = galaxy.L;
  return { x: L.AT_X, y: L.AT_Y, z: L.AT_Z, yaw: L.VIEW_YAW, pitch: L.VIEW_PITCH, dist: L.VIEW_DIST };
}
const stars = [];                 // index + 1 is the star's number in STAR-AT
const stops = [{ kind: 'open', view: { x: 0, y: 0, z: 0, yaw: 0.35, pitch: -0.98, dist: 205 }, group: -1, key: '' }];
GROUPS.forEach((g, k) => {
  const members = PROJECTS.filter((p) => p.group === k);
  const at = place(k + 1, -1, g.hub);
  g.at = at;
  stops.push({ kind: 'group', group: k, view: at, key: g.key, g });
  members.forEach((p, m) => {
    const v = place(k + 1, m, g.hub);
    const star = { p, x: v.x, y: v.y, z: v.z, size: g.hub && m === 0 ? 1.35 : 1, hue: g.hue, group: k + 1, soon: !!p.soon };
    stars.push(star);
    p.star = stars.length;
    stops.push({ kind: 'project', group: k, view: v, key: p.repo, p, star: stars.length });
  });
});
const homeAt = place(0, 0, false);
stars.push({ p: { repo: 'cobolverse.github.io', name: 'cobolverse.github.io' }, x: homeAt.x, y: homeAt.y, z: homeAt.z, size: 1.7, hue: [1, 0.92, 0.78], group: 0, soon: false, home: true });
stops.push({ kind: 'home', group: -1, view: homeAt, key: 'home', star: stars.length });
const byRepo = Object.fromEntries(stars.map((s, i) => [s.p.repo, i + 1]));
$('[data-count]').textContent = `${PROJECTS.length}`;

/* ---- what the graphics card reads: the stars and the lanes, as tables */
const STAR_AT = new Float32Array(64 * 4), STAR_INK = new Float32Array(64 * 4);
function paintStars() {
  stars.forEach((s, i) => {
    STAR_AT.set([s.x, s.y, s.z, s.size], i * 4);
    STAR_INK.set([...s.hue, s.group + (s.soon ? 0.5 : 0)], i * 4);
  });
}
paintStars();
const LANE_FROM = new Float32Array(64 * 4), LANE_TO = new Float32Array(64 * 4), LANE_INK = new Float32Array(64 * 4);
const lanes = LANES.map(([a, b]) => [byRepo[a], byRepo[b]]).filter(([a, b]) => a && b).slice(0, 64);
function paintLanes(focus, group) {
  lanes.forEach(([a, b], i) => {
    const A = stars[a - 1], B = stars[b - 1];
    const touches = a === focus || b === focus, near = A.group === group + 1 || B.group === group + 1;
    const heat = touches ? 1.5 : group < 0 ? 0.4 : near ? 0.38 : 0.1;
    LANE_FROM.set([A.x, A.y, A.z, (i * 0.618) % 1], i * 4);
    LANE_TO.set([B.x, B.y, B.z, 1], i * 4);
    const hue = touches ? (a === focus ? B.hue : A.hue) : A.hue;
    LANE_INK.set([...hue, heat], i * 4);
  });
}

/* ---- the stage */
const canvas = $('#sky');
let stage = null, built = null, dials = [];
function sorry(message) { const p = $('#sorry'); p.hidden = false; p.textContent = message; }
try { stage = createStage(canvas, { books, programs, pixelRatio: Math.min(devicePixelRatio || 1, Number(params.get('dpr')) || 1.5) }); }
catch (e) { sorry(`${e.message} The tour still works, with words instead of stars.`); }
const passes = () => [
  { name: 'SKY', pixel: text['SKY.cob'], file: 'SKY.cob', to: 'SKY', scale: 0.5 },
  { name: 'FAR', vertex: text['FAR.cob'], vertexFile: 'FAR.cob', pixel: text['DOT.cob'], file: 'DOT.cob', to: 'PLATE', mode: 'points', count: FAR_COUNT, blend: 'add' },
  { name: 'DUST', vertex: text['DUST.cob'], vertexFile: 'DUST.cob', pixel: text['DOT.cob'], file: 'DOT.cob', to: 'PLATE', mode: 'points', count: DUST_COUNT, blend: 'add' },
  { name: 'ARCS', vertex: text['ARCS.cob'], vertexFile: 'ARCS.cob', pixel: text['ROPE.cob'], file: 'ROPE.cob', to: 'PLATE', mode: 'triangles', count: SEGMENTS * 6, instances: lanes.length, blend: 'add' },
  { name: 'STARS', vertex: text['STARS.cob'], vertexFile: 'STARS.cob', pixel: text['GLINT.cob'], file: 'GLINT.cob', to: 'PLATE', mode: 'points', count: stars.length, blend: 'add' },
  { name: 'HALO', pixel: text['HALO.cob'], file: 'HALO.cob', to: 'HALO', scale: 0.25 },
  { name: 'PRINT', pixel: text['PRINT.cob'], file: 'PRINT.cob' },
];
if (stage) {
  const started = performance.now();
  built = stage.edit(passes());
  if (!built.ok) { sorry(`${built.error.file} line ${built.error.line}: ${built.error.message}`); stage = null; }
  else {
    dials = built.dials;
    const lines = FILES.reduce((n, f) => n + text[f].split('\n').length, 0);
    $('#code-said').textContent = `${FILES.length} files and ${lines.toLocaleString()} lines of COBOL: ten programs draw the sky on your graphics card, and three more place the stars and fly you through them in JavaScript. cobgl compiled them all in ${Math.round(performance.now() - started)} ms when the page loaded.`;
  }
}
window.__tour = { stage, stops, stars, get at() { return at; }, get frames() { return frames; }, get flying() { return !!leg && leg.t < 1; } };

/* ---- flying */
let at = 0, leg = null, lastView = null, swingYaw = 0, swingPitch = 0, zoom = 1, idle = 0;
let clock = 0, lastMs = null, frames = 0, dawn = 0, mood = [0.5, 0.5, 0.6];
// Where on the screen the star you came to see sits: a little right of the middle, clear of
// the card, or on a phone a little above it. The eye turns; it doesn't move.
const aim = { yaw: 0, pitch: 0 };
function aimFor(stop) {
  const phone = innerWidth < 640;
  if (stop.kind === 'project' || stop.kind === 'home') return phone ? { yaw: 0, pitch: -0.2 } : { yaw: -0.13, pitch: -0.03 };
  if (stop.kind === 'group') return phone ? { yaw: 0, pitch: -0.16 } : { yaw: -0.1, pitch: 0 };
  return { yaw: 0, pitch: 0 };
}
function viewOf(stop) { return stop.view; }
function current() {
  if (!lastView) return { ...viewOf(stops[at]) };
  return { ...lastView };
}
function fly(to, { cut = false } = {}) {
  to = Math.max(0, Math.min(stops.length - 1, to));
  const from = current();
  const target = viewOf(stops[to]);
  const reach = Math.hypot(target.x - from.x, target.y - from.y, target.z - from.z);
  const seconds = cut || STILL ? 0.001 : 1.5 + Math.min(1.9, reach / 45) + Math.min(0.6, Math.abs(Math.log(target.dist / from.dist)) * 0.25);
  leg = { a: from, b: target, t: 0, seconds };
  swingYaw = 0; swingPitch = 0; zoom = 1; idle = 0;
  at = to;
  show();
}
function advance(n) { pilotOff(); fly(at + n); }

function step(dt) {
  if (leg) leg.t = Math.min(1, leg.t + dt / leg.seconds);
  idle += dt;
  const a = leg?.a ?? viewOf(stops[at]), b = leg?.b ?? viewOf(stops[at]), t = leg?.t ?? 1;
  // Resting at a stop, the eye drifts round it a little, as if it were orbiting.
  const drift = STILL ? 0 : (stops[at].kind === 'open' ? clock * 0.035 : 0.07 * Math.sin(idle * 0.11) * Math.min(1, idle / 4));
  Object.assign(flight.L, {
    A_X: a.x, A_Y: a.y, A_Z: a.z, A_YAW: a.yaw, A_PITCH: a.pitch, A_DIST: a.dist,
    B_X: b.x, B_Y: b.y, B_Z: b.z, B_YAW: b.yaw, B_PITCH: b.pitch, B_DIST: b.dist,
    LEG_T: t, SWING_YAW: swingYaw + drift, SWING_PITCH: swingPitch, ZOOM: zoom, BASE_LENS,
  });
  flight.RUN();
  const L = flight.L;
  // Where the eye is focused, for the next leg to start from.
  const s = t * t * t * (t * (t * 6 - 15) + 10);
  lastView = { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s, yaw: L.V_YAW, pitch: L.V_PITCH,
    dist: Math.hypot(L.V_X - (a.x + (b.x - a.x) * s), L.V_Y - (a.y + (b.y - a.y) * s), L.V_Z - (a.z + (b.z - a.z) * s)) };
  return L;
}

/* ---- names on the page, placed by LOOK */
const tagsBox = $('#tags');
const tags = stars.map((s, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'star-tag' + (s.soon ? ' soon' : ''); b.tabIndex = -1;
  b.innerHTML = `${esc(s.p.name)}${s.p.tag ? `<small>${esc(s.p.tag)}</small>` : ''}`;
  b.style.setProperty('--tag-hue', hex(s.hue));
  b.addEventListener('click', () => { pilotOff(); fly(stops.findIndex((x) => x.star === i + 1)); });
  b.addEventListener('pointerenter', () => { hover = i + 1; });
  b.addEventListener('pointerleave', () => { if (hover === i + 1) hover = 0; });
  tagsBox.append(b);
  return b;
});
const groupTags = GROUPS.map((g, k) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'star-tag group'; b.tabIndex = -1;
  b.innerHTML = `${esc(g.name)}<small>${esc(g.kind)}</small>`;
  b.style.setProperty('--tag-hue', hex(g.hue));
  b.addEventListener('click', () => { pilotOff(); fly(stops.findIndex((x) => x.kind === 'group' && x.group === k)); });
  tagsBox.append(b);
  return b;
});
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

const seen = new Array(stars.length).fill(null);
function lookAt(view, x, y, z, W, H) {
  Object.assign(look.L, { SCREEN_W: W, SCREEN_H: H, EYE_X: view.V_X, EYE_Y: view.V_Y, EYE_Z: view.V_Z, EYE_YAW: view.V_YAW,
    EYE_PITCH: view.V_PITCH, EYE_ROLL: view.V_ROLL, EYE_LENS: view.V_LENS, SPOT_X: x, SPOT_Y: y, SPOT_Z: z });
  look.RUN();
  return { x: (look.L.SEEN_X * 0.5 + 0.5) * W, y: (0.5 - look.L.SEEN_Y * 0.5) * H, z: look.L.SEEN_Z, front: look.L.SEEN_FRONT > 0 };
}
function placeTags(view) {
  const W = innerWidth, H = innerHeight, stop = stops[at], small = W < 640;
  stars.forEach((s, i) => {
    const q = lookAt(view, s.x, s.y, s.z, W, H), el = tags[i];
    const size = Math.min(240, Math.max(14, s.size * view.V_LENS * H * 0.9 / q.z));
    seen[i] = q.front && q.z > 0.6 ? { ...q, r: size * 0.5 } : null;
    const mine = stop.group >= 0 && s.group === stop.group + 1;
    const focus = stop.star === i + 1;
    let alpha = 0;
    if (seen[i] && q.x > -40 && q.x < W + 40 && q.y > -20 && q.y < H + 20) {
      if (stop.kind === 'open') alpha = 0;
      else if (focus) alpha = 0;                   // the card names it
      else if (mine) alpha = small && stop.kind === 'group' ? 0 : small ? 0.75 : 0.92;
      else if (stop.kind === 'home') alpha = q.z < 60 ? 0.55 : 0;
      else alpha = q.z < 26 ? 0.5 : 0;
      if (hover === i + 1) alpha = 1;
    }
    el.style.opacity = alpha;
    el.classList.toggle('gone', alpha === 0);
    el.classList.toggle('bare', stop.kind === 'group');
    el.tabIndex = alpha > 0 ? 0 : -1;
    if (alpha > 0) el.style.transform = `translate3d(${(q.x + Math.max(8, size * 0.16)).toFixed(1)}px, ${(q.y - 10).toFixed(1)}px, 0)`;
  });
  GROUPS.forEach((g, k) => {
    const q = lookAt(view, g.at.x, g.at.y + 4, g.at.z, W, H), el = groupTags[k];
    let alpha = 0;
    if (q.front && q.x > -60 && q.x < W + 60 && q.y > 0 && q.y < H) {
      if (stop.kind === 'home') alpha = 0.95;
      else if (stop.kind === 'open') alpha = 0;
      else if (stop.group !== k) alpha = q.z > 22 ? 0.8 : 0;
      else alpha = stop.kind === 'group' ? 0 : 0;
    }
    el.style.opacity = alpha;
    el.classList.toggle('gone', alpha === 0);
    el.tabIndex = alpha > 0 ? 0 : -1;
    if (alpha > 0) el.style.transform = `translate3d(calc(${q.x.toFixed(1)}px - 50%), ${q.y.toFixed(1)}px, 0)`;
  });
}

/* ---- pointing at stars, dragging the view, zooming */
let hover = 0, drag = null;
function starUnder(x, y) {
  let best = 0, bestD = Infinity;
  seen.forEach((q, i) => {
    if (!q) return;
    const d = Math.hypot(q.x - x, q.y - y), reach = Math.max(16, q.r * 0.32);
    if (d < reach && d < bestD) { best = i + 1; bestD = d; }
  });
  return best;
}
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, moved: 0, yaw: swingYaw, pitch: swingPitch };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 4) {
      canvas.classList.add('dragging');
      swingYaw = drag.yaw + dx * 0.005; swingPitch = Math.max(-0.9, Math.min(0.9, drag.pitch + dy * 0.004));
      idle = 0; pilotOff();
    }
  } else {
    hover = starUnder(e.clientX, e.clientY);
    canvas.classList.toggle('over', hover > 0);
  }
});
canvas.addEventListener('pointerup', (e) => {
  canvas.classList.remove('dragging');
  if (drag && drag.moved <= 4) {
    const hit = starUnder(e.clientX, e.clientY);
    if (hit) { pilotOff(); fly(stops.findIndex((x) => x.star === hit)); }
  }
  drag = null;
});
canvas.addEventListener('pointercancel', () => { drag = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = Math.max(0.45, Math.min(2.6, zoom * Math.exp(e.deltaY * 0.0012)));
  idle = 0;
}, { passive: false });

/* ---- the card */
const card = $('#card');
function linksFor(p) {
  const out = [];
  const live = p.site && (p.live ?? !p.soon);
  if (live) out.push(`<a class="main" href="${p.site}" target="_blank" rel="noopener">${p.repo === 'cobtune' ? 'Hear it on the home page' : p.group >= 5 ? 'Play with it' : 'Open the site'}</a>`);
  else if (p.site) out.push('<span class="soon">Site on its way</span>');
  if (!p.soon || p.live) out.push(`<a href="${ORG}/${p.repo}" target="_blank" rel="noopener">The code</a>`);
  return out.join('');
}
function show() {
  const stop = stops[at];
  const g = stop.group >= 0 ? GROUPS[stop.group] : null;
  const hue = stop.p ? GROUPS[stop.p.group].hue : g ? g.hue : [1, 0.75, 0.48];
  document.documentElement.style.setProperty('--hue', hex(hue));
  document.documentElement.style.setProperty('--hue-soft', `rgba(${hue.map((v) => Math.round(v * 255)).join(',')}, 0.16)`);
  paintLanes(stop.star ?? 0, stop.group);
  history.replaceState(null, '', stop.key ? `#${stop.key}` : location.pathname + location.search);
  $('#rail').querySelectorAll('li').forEach((li, k) => li.classList.toggle('now', k === stop.group));
  updateRail();
  if (stop.kind === 'open') { card.hidden = true; $('#intro').classList.remove('away'); $('#intro').inert = false; $('#rail').classList.remove('on'); return; }
  $('#intro').classList.add('away'); $('#intro').inert = true; $('#rail').classList.add('on');
  card.hidden = false;
  card.classList.add('swap');
  setTimeout(() => {
    const projects = stops.filter((s) => s.kind === 'project').length;
    $('#name').classList.toggle('long', (stop.p?.name ?? '').length > 14);
    if (stop.kind === 'group') {
      const n = PROJECTS.filter((p) => p.group === stop.group).length;
      $('#where').textContent = `Part ${stop.group + 1} of ${GROUPS.length} · ${n} projects`;
      $('#name').textContent = g.name;
      $('#tag').textContent = g.kind;
      $('#text').textContent = g.intro;
      $('#links').innerHTML = '';
    } else if (stop.kind === 'project') {
      const p = stop.p;
      $('#where').textContent = `${GROUPS[p.group].name} · ${GROUPS[p.group].kind}`;
      $('#name').textContent = p.name;
      $('#tag').textContent = p.tag;
      $('#text').textContent = p.text;
      $('#links').innerHTML = linksFor(p);
      probe(p);
    } else {
      $('#where').textContent = 'Home';
      $('#name').textContent = 'cobolverse.github.io';
      $('#name').classList.add('long');
      $('#tag').textContent = 'Where it all starts';
      $('#text').textContent = `The bright middle is the cobolverse's home page, written in COBOL, with the catalog of all ${projects} projects, one docs site for the tools, and the song cobtune plays. That's the tour. Drag to look around, or pick any star.`;
      $('#links').innerHTML = `<a class="main" href="${HOME}" target="_blank" rel="noopener">The home page</a><a href="${HOME}docs/" target="_blank" rel="noopener">The docs</a><a href="${ORG}" target="_blank" rel="noopener">All the code</a>`;
    }
    $('#count').textContent = `${String(at).padStart(2, '0')} / ${stops.length - 1}`;
    $('#prev').disabled = at <= 1; $('#next').disabled = at >= stops.length - 1;
    card.classList.remove('swap');
  }, STILL ? 0 : 180);
}
$('#prev').addEventListener('click', () => advance(-1));
$('#next').addEventListener('click', () => advance(1));
let touch = null;
card.addEventListener('touchstart', (e) => { touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
card.addEventListener('touchend', (e) => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) advance(dx < 0 ? 1 : -1);
  touch = null;
});

/* ---- whether a site is up yet: asked of cobolverse.github.io itself, so only there */
const asked = new Map();
async function probe(p) {
  if (!ON_PAGES || !p.site?.startsWith('https://cobolverse.github.io/') || asked.has(p.repo)) return;
  asked.set(p.repo, true);
  try {
    const r = await fetch(p.site, { method: 'HEAD', cache: 'no-store' });
    p.live = r.ok;
  } catch { p.live = false; }
  if (p.soon && p.live) { stars[p.star - 1].soon = false; tags[p.star - 1].classList.remove('soon'); paintStars(); }
  if (stops[at].p === p) $('#links').innerHTML = linksFor(p);
}
PROJECTS.filter((p) => p.soon).forEach(probe);

/* ---- the rail and the chart */
const rail = $('#rail');
GROUPS.forEach((g, k) => {
  const n = PROJECTS.filter((p) => p.group === k).length;
  const li = document.createElement('li');
  li.style.setProperty('--n', n + 1);
  li.innerHTML = `<button type="button" style="--seg:${hex(g.hue)}"><i></i><span>${esc(g.name)}</span></button>`;
  li.querySelector('button').setAttribute('aria-label', `${g.name}, ${n} projects`);
  li.querySelector('button').addEventListener('click', () => { pilotOff(); fly(stops.findIndex((s) => s.kind === 'group' && s.group === k)); });
  rail.append(li);
});
function updateRail() {
  rail.querySelectorAll('li').forEach((li, k) => {
    const mine = stops.map((s, i) => [s, i]).filter(([s]) => s.group === k);
    const first = mine[0][1], last = mine.at(-1)[1];
    const fill = at > last || stops[at].kind === 'home' ? 100 : at < first ? 0 : ((at - first + 1) / (last - first + 1)) * 100;
    li.querySelector('i').style.setProperty('--fill', `${fill}%`);
  });
}
const chartGroups = $('#chart-groups');
GROUPS.forEach((g, k) => {
  const sec = document.createElement('section');
  sec.style.setProperty('--g', hex(g.hue));
  sec.innerHTML = `<h3><button type="button">${String(k + 1).padStart(2, '0')} · ${esc(g.name)}</button></h3><p>${esc(g.kind)}</p><ul></ul>`;
  sec.querySelector('h3 button').addEventListener('click', () => { closeSheets(); pilotOff(); fly(stops.findIndex((s) => s.kind === 'group' && s.group === k)); });
  PROJECTS.filter((p) => p.group === k).forEach((p) => {
    const li = document.createElement('li');
    if (p.soon) li.className = 'soon';
    li.innerHTML = `<button type="button">${esc(p.name)}<small>${esc(p.tag)}</small></button>`;
    li.querySelector('button').addEventListener('click', () => { closeSheets(); pilotOff(); fly(stops.findIndex((s) => s.p === p)); });
    sec.querySelector('ul').append(li);
  });
  chartGroups.append(sec);
});
function openSheet(id) { closeSheets(); $(id).hidden = false; $(id).querySelector('.shut').focus(); }
function closeSheets() { document.querySelectorAll('.sheet').forEach((s) => { s.hidden = true; }); }
document.querySelectorAll('[data-shut]').forEach((b) => b.addEventListener('click', closeSheets));
document.querySelectorAll('.sheet').forEach((s) => s.addEventListener('click', (e) => { if (e.target === s) closeSheets(); }));
$('#chart-open').addEventListener('click', () => openSheet('#chart'));
$('#intro-chart').addEventListener('click', () => openSheet('#chart'));

/* ---- the COBOL drawer: the source of every program, and its dials */
const SHOWN = ['SKY.cob', 'FAR.cob', 'DUST.cob', 'DOT.cob', 'ARCS.cob', 'ROPE.cob', 'STARS.cob', 'GLINT.cob', 'HALO.cob', 'PRINT.cob', 'LOOK.cob', 'GALAXY.cob', 'FLIGHT.cob', 'EYE.cpy'];
const pick = $('#code-pick');
let showing = 'GLINT.cob';
SHOWN.forEach((f) => {
  const b = document.createElement('button');
  b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = f.replace(/\.(cob|cpy)$/, '');
  b.addEventListener('click', () => { showing = f; drawCode(); });
  b.dataset.file = f;
  pick.append(b);
});
const WORDS = new Set('IDENTIFICATION PROGRAM-ID DATA DIVISION SECTION WORKING-STORAGE LOCAL-STORAGE LINKAGE PROCEDURE USING COMPUTE MOVE TO IF ELSE END-IF PERFORM VARYING FROM BY UNTIL END-PERFORM CALL GOBACK EVALUATE WHEN OTHER END-EVALUATE COPY VALUE THRU OCCURS COMP-1 COMP-5 PIC FUNCTION ADD AND OR'.split(' '));
function colour(line) {
  if (line.length > 6 && line[6] === '*') return `<span class="com">${esc(line)}</span>`;
  return esc(line).replace(/("[^"]*")|(\b\d+(?:\.\d+)?\b)|\b([A-Z][A-Z0-9-]*)\b/g, (m, s, n, w) => {
    if (s) return `<span class="str">${s}</span>`;
    if (n) return `<span class="num">${n}</span>`;
    return WORDS.has(w) ? `<span class="kw">${w}</span>` : w;
  });
}
function drawCode() {
  pick.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.file === showing)));
  $('#code-text').innerHTML = text[showing].replace(/\n$/, '').split('\n').map((l, i) => `<span class="ln" data-n="${i + 1}">${colour(l)}</span>`).join('');
  const program = showing.replace(/\.(cob|cpy)$/, '');
  const mine = dials.filter((d) => d.program === program && d.max !== undefined && d.max !== null);
  const box = $('#code-dials');
  box.innerHTML = '';
  for (const d of mine) {
    const id = `dial-${d.name}`, v = stage ? (turned.get(d.name) ?? d.value) : d.value;
    const row = document.createElement('div');
    row.style.display = 'contents';
    row.innerHTML = `<label for="${id}">${d.name}</label><input id="${id}" type="range" min="${d.min}" max="${d.max}" step="${(d.max - d.min) / 200}" value="${v}"><output>${(+v).toFixed(3)}</output>`;
    row.querySelector('input').addEventListener('input', (e) => {
      const value = Number(e.target.value);
      turned.set(d.name, value); stage?.turn(d.name, value);
      row.querySelector('output').textContent = value.toFixed(3);
    });
    box.append(row);
  }
  if (mine.length) {
    const reset = document.createElement('button');
    reset.type = 'button'; reset.className = 'reset'; reset.textContent = 'Back to the VALUEs';
    reset.addEventListener('click', () => { for (const d of mine) { turned.delete(d.name); stage?.turn(d.name); } drawCode(); });
    box.append(reset);
  }
}
const turned = new Map();
$('#code-open').addEventListener('click', () => { drawCode(); openSheet('#code'); });

/* ---- autopilot */
let pilot = false, pilotTimer = 0;
const pilotButton = $('#pilot');
function pilotOn() { pilot = true; pilotTimer = 0; pilotButton.setAttribute('aria-pressed', 'true'); if (at === 0) fly(1); }
function pilotOff() { pilot = false; pilotButton.setAttribute('aria-pressed', 'false'); }
pilotButton.addEventListener('click', () => (pilot ? pilotOff() : pilotOn()));

/* ---- keys */
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const open = document.querySelector('.sheet:not([hidden])');
  if (e.key === 'Escape') { if (open) closeSheets(); else if (at > 0) { pilotOff(); fly(0); } return; }
  if (open) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && e.target === document.body)) { e.preventDefault(); advance(1); }
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); advance(-1); }
  else if (e.key === 'Home') { pilotOff(); fly(1); }
  else if (e.key === 'End') { pilotOff(); fly(stops.length - 1); }
  else if (e.key === 'm' || e.key === 'M') openSheet('#chart');
  else if (e.key === 'c' || e.key === 'C') { drawCode(); openSheet('#code'); }
  else if (e.key === 'p' || e.key === 'P') (pilot ? pilotOff() : pilotOn());
});
$('#begin').addEventListener('click', () => { fly(1); });
$('#brand .mark').addEventListener('click', (e) => { e.preventDefault(); pilotOff(); fly(0); });

/* ---- every frame */
function frame(ms) {
  const dt = lastMs === null ? 1 / 60 : Math.min(0.1, (ms - lastMs) / 1000);
  lastMs = ms; clock += dt; frames++;
  dawn = Math.min(1, dawn + dt / (STILL ? 0.01 : 2.2));
  const want = aimFor(stops[at]), k = Math.min(1, dt * 2.2);
  aim.yaw += (want.yaw - aim.yaw) * k; aim.pitch += (want.pitch - aim.pitch) * k;
  const view = { ...step(dt) };
  view.V_YAW += aim.yaw; view.V_PITCH += aim.pitch;
  if (pilot && (!leg || leg.t >= 1)) {
    pilotTimer += dt;
    const dwell = stops[at].kind === 'group' ? 7 : 9;
    if (pilotTimer > dwell) { pilotTimer = 0; if (at < stops.length - 1) fly(at + 1); else pilotOff(); }
  }
  const stop = stops[at], target = stop.p ? GROUPS[stop.p.group].hue : stop.group >= 0 ? GROUPS[stop.group].hue : [0.55, 0.5, 0.62];
  mood = mood.map((v, i) => v + (target[i] - v) * Math.min(1, dt * 1.5));
  placeTags(view);
  if (stage) {
    stage.frame({
      CLOCK: clock, 'EYE-X': view.V_X, 'EYE-Y': view.V_Y, 'EYE-Z': view.V_Z, 'EYE-YAW': view.V_YAW, 'EYE-PITCH': view.V_PITCH,
      'EYE-ROLL': view.V_ROLL, 'EYE-LENS': view.V_LENS, 'FOCUS-NO': stop.star ?? 0, 'HOVER-NO': hover,
      'GROUP-NO': stop.group >= 0 ? stop.group + 1 : 0, SPEED: view.V_SPEED, DAWN: dawn,
      'FULL-W': canvas.width || 1, 'FULL-H': canvas.height || 1, 'MOOD-R': mood[0], 'MOOD-G': mood[1], 'MOOD-B': mood[2],
      'STAR-AT': STAR_AT, 'STAR-INK': STAR_INK, 'LANE-FROM': LANE_FROM, 'LANE-TO': LANE_TO, 'LANE-INK': LANE_INK,
    });
  }
  requestAnimationFrame(frame);
}

const start = stops.findIndex((s) => s.key && s.key === decodeURIComponent(location.hash.slice(1)));
paintLanes(0, -1);
if (start > 0) { at = start; lastView = null; fly(start, { cut: true }); dawn = 0.3; }
else show();
requestAnimationFrame(frame);
