// The overlay, the input and the clock, with no browser: what they put in their tables,
// what they make of events, and that GnuCOBOL takes the overlay's two programs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compile } from '../src/cobgl.js';
import { createOverlay, ears, inkOf, MARK } from '../src/overlay.js';
import { createInput } from '../src/input.js';
import { createLoop } from '../src/clock.js';

const has = (tool, flag = '--version') => !spawnSync(tool, [flag]).error;
const close = (a, b, what = '') => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-5, `${what} ${a} is not ${b}`));

test('MARK and PEN compile for the GPU, fit in 72 columns, and GnuCOBOL takes them', { skip: !has('cobc') && !process.env.CI && 'no cobc here' }, () => {
  const { vertex, pixel, books } = createOverlay().pass(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-'));
  const v = compile(vertex, { books, memory: true, dials: true }), p = compile(pixel, { books, memory: true, dials: true, from: v });
  assert.match(p.code, /void main/);
  for (const text of [vertex, pixel, ...Object.values(books)]) for (const l of text.split('\n')) assert.ok(l.length <= 72, l);
  for (const [n, s] of Object.entries(books)) fs.writeFileSync(path.join(dir, `${n}.cpy`), s);
  for (const [n, s] of [['MARK', vertex], ['PEN', pixel]]) { fs.writeFileSync(path.join(dir, `${n}.cob`), s); execFileSync('cobc', ['-fsyntax-only', '-I', dir, path.join(dir, `${n}.cob`)], { stdio: 'pipe' }); }
  if (has('glslangValidator')) for (const [n, s] of [['a.vert', v.code], ['a.frag', p.code]]) { fs.writeFileSync(path.join(dir, n), s); execFileSync('glslangValidator', [path.join(dir, n)], { stdio: 'pipe' }); }
  fs.rmSync(dir, { recursive: true });
});

test('transforms stack, and a region is found through them', () => {
  const ink = createOverlay();
  ink.clear(200, 100).push().move(50, 20).turn(Math.PI / 2).scale(2, 3).box(0, 0, 4, 2, '#fff').region('A', 0, 0, 4, 2).region('B', 0, 0, 1, 1).pop().box(1, 2, 2, 2, '#fff');
  const v = ink.values();
  // The middle of the box, (2, 1), sized to (4, 3), turned to (-3, 4), and moved.
  close([...v['MARK-PLACES'].slice(0, 4)], [47, 24, 0, 2]); close([...v['MARK-SIZES'].slice(0, 4)], [-3, 0, 2, 1]);
  close([...v['MARK-PLACES'].slice(4, 8)], [2, 3, 1, 0]);
  assert.deepEqual([ink.at(47, 24), ink.at(49, 21), ink.at(51, 24), ink.at(47, 29)], ['A', 'B', null, null]);
  assert.throws(() => ink.pop(), /more pop/);
  assert.equal(ink.clear(200, 100).at(47, 24), null);
});

test('text is measured, aligned and broken into lines, and a letter there isn\'t is a question mark', () => {
  const ink = createOverlay(), middles = () => { const p = ink.values()['MARK-PLACES']; return Array.from({ length: ink.count }, (_, i) => [p[i * 4], p[i * 4 + 1]]); };
  assert.equal(ink.measure('ABCD', { size: 8 }), 32);
  assert.equal(ink.measure('ABCD', { size: 8, spacing: 2 }), 38);
  ink.clear(100, 100).text('AB', 50, 50, '#fff', { size: 8, align: 'right', base: 'top' }); close(middles().flat(), [38, 54, 46, 54]);
  ink.clear(100, 100).text('A B\nC', 10, 0, '#fff', { size: 8, base: 'top', leading: 2 }); close(middles().flat(), [14, 4, 30, 4, 14, 20]);
  ink.clear(100, 100).text('é?', 0, 0, '#fff');
  const u = ink.values()['MARK-PARTS']; assert.deepEqual([...u.slice(0, 4)], [...u.slice(4, 8)]);
  assert.throws(() => ink.text('A', 0, 0, '#fff', { font: 'NONE' }), /no font called NONE/);
  assert.throws(() => ink.text('A', 0, 0, '#fff', { align: 'middle' }), /align is/);
  assert.throws(() => ink.box(0, 0, 1, 1, 'red'), /not a colour/);
  assert.deepEqual([inkOf('#fff'), inkOf([1, 0, 0])], [[1, 1, 1, 1], [1, 0, 0, 1]]);
});

test('a polygon is cut into triangles that cover it once, whichever way it goes round', () => {
  const area = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  const star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2 : 5, a = i * Math.PI / 5; return [r * Math.cos(a), r * Math.sin(a)]; });
  for (const shape of [[[0, 0], [4, 0], [4, 4], [0, 4]], [[0, 0], [4, 0], [4, 6], [8, 6], [8, 10], [0, 10]], star, [[0, 0], [2, 0], [4, 0], [4, 4]]]) for (const p of [shape, [...shape].reverse()]) {
    const t = ears(p);
    assert.ok(Math.abs(t.reduce((s, [a, b, c]) => s + area([p[a], p[b], p[c]]), 0) - area(p)) < 1e-9);
    assert.ok(t.length <= p.length - 2);
  }
  // Every side of the star is an edge of just one triangle, and no other side is.
  assert.equal(ears(star).reduce((n, [, , , e]) => n + (e & 1) + (e >> 1 & 1) + (e >> 2 & 1), 0), 10);
  const ink = createOverlay().clear(10, 10).polygon(star, '#fff'); assert.equal(ink.values()['MARK-KINDS'][0], MARK.TRIANGLE);
});

function hearing() {
  const fs_ = new Map(), t = { width: 400, height: 200, clientWidth: 200, clientHeight: 100, style: {}, getBoundingClientRect: () => ({ left: 10, top: 20 }), setPointerCapture() {},
    addEventListener(n, f) { fs_.set(n, f); }, removeEventListener(n) { fs_.delete(n); } };
  return { t, count: () => fs_.size, say: (n, e = {}) => fs_.get(n)?.({ pointerId: 1, buttons: 1, button: 0, pointerType: 'mouse', preventDefault() {}, deltaY: 0, deltaMode: 0, ...e }) };
}
const go = (h, n, x, y, e) => h.say(n, { clientX: x + 10, clientY: y + 20, ...e });

test('a click is a press that stayed where it was; a drag is not one', () => {
  const h = hearing(), i = createInput(h.t, { keys: null });
  go(h, 'pointermove', 5, 6, { buttons: 0 }); let now = i.poll(); assert.deepEqual([now.x, now.y, now.inside, now.down, now.dx], [5, 6, true, false, 0]);
  go(h, 'pointerdown', 50, 60); go(h, 'pointermove', 52, 61); go(h, 'pointerup', 52, 61); now = i.poll();      // all between two frames
  assert.deepEqual([now.pressed, now.released, now.clicked, now.x, now.y], [true, true, true, 50, 60]);
  assert.deepEqual([i.values()['POINTER-X'], i.values()['POINTER-Y'], i.values()['POINTER-CLICKED']], [100, 80, 1]);
  assert.equal(i.poll().clicked, false);
  go(h, 'pointerdown', 50, 60); go(h, 'pointermove', 80, 50); now = i.poll(); assert.deepEqual([now.dragging, now.dx, now.dy], [true, 30, -10]);
  go(h, 'pointermove', 50, 60); go(h, 'pointerup', 50, 60); assert.equal(i.poll().clicked, false);
  go(h, 'pointerdown', 50, 60, { button: 2, buttons: 2 }); go(h, 'pointerup', 50, 60); assert.equal(i.poll().clicked, false);
  go(h, 'pointerdown', 50, 60); go(h, 'pointercancel', 50, 60); assert.equal(i.poll().clicked, false);
  i.close(); assert.equal(h.count(), 0);
});

test('two fingers pinch and move together, and are never a click', () => {
  const h = hearing(), i = createInput(h.t, { keys: null }), touch = id => ({ pointerId: id, pointerType: 'touch' });
  go(h, 'pointerdown', 40, 50, touch(1)); go(h, 'pointerdown', 60, 50, touch(2)); i.poll();
  go(h, 'pointermove', 30, 50, touch(1)); go(h, 'pointermove', 70, 50, touch(2));
  let now = i.poll(); assert.ok(Math.abs(now.pinch - 2) < 1e-9); assert.deepEqual([now.dx, now.fingers], [0, 2]);
  go(h, 'pointerup', 30, 50, touch(1)); go(h, 'pointermove', 75, 50, touch(2)); now = i.poll(); assert.deepEqual([now.dx, now.pinch], [5, 1]);
  go(h, 'pointerup', 75, 50, touch(2)); now = i.poll(); assert.deepEqual([now.clicked, now.inside, now.down], [false, false, false]);
});

test('keys are held and hit, but not while someone types, and all let go when the page loses them', () => {
  const h = hearing(), k = hearing(), i = createInput(h.t, { keys: k.t, grab: ['Space'] });
  let stopped = 0; const press = (code, e = {}) => k.say('keydown', { code, target: { tagName: 'BODY' }, preventDefault() { stopped++; }, ...e });
  press('KeyW'); k.say('keyup', { code: 'KeyW' });                                  // down and up between two frames still counts
  let now = i.poll(); assert.deepEqual([now.key('KeyW'), now.hit('KeyW')], [true, true]);
  now = i.poll(); assert.deepEqual([now.key('KeyW'), now.hit('KeyW')], [false, false]);
  press('KeyD'); press('KeyD', { repeat: true }); i.poll(); now = i.poll(); assert.deepEqual([now.key('KeyD'), now.hit('KeyD'), now.axis('KeyA', ['KeyD', 'ArrowRight'])], [true, false, 1]);
  press('KeyA', { target: { tagName: 'INPUT' } }); press('KeyA', { ctrlKey: true }); press('Space', { target: { tagName: 'BUTTON' } }); now = i.poll(); assert.deepEqual([now.key('KeyA'), now.key('Space'), stopped], [false, false, 0]);
  press('Space'); assert.equal(stopped, 1);
  k.say('blur'); assert.equal(i.poll().key('KeyD'), false);
});

test('the loop gives each frame its step, never a long one, ticks a fixed step, and stops at an error', () => {
  let next = null, id = 0; const seen = [], ticks = [];
  const options = { request: f => { next = f; return ++id; }, cancel: () => { next = null; } };
  const loop = createLoop(f => seen.push([f.frame, Math.round(f.step * 1000), Math.round(f.seconds * 1000)]), { ...options, every: 0.01, tick: s => ticks.push(s) });
  loop.start(); loop.start(); next(1000); next(1016); next(1032); next(9000);
  assert.deepEqual(seen, [[1, 0, 0], [2, 16, 16], [3, 16, 32], [4, 100, 132]]); assert.equal(ticks.length, 13);
  assert.equal(loop.values()['FRAME-NO'], 4);
  loop.stop(); assert.equal(next, null); assert.equal(loop.running, false);
  loop.start(); next(20000); assert.deepEqual(seen.at(-1), [5, 0, 132]);
  const bad = createLoop(() => { throw new Error('no'); }, options); bad.start(); assert.throws(() => next(1), /no/); assert.equal(bad.running, false);
  const once = createLoop(() => once.stop(), options); once.start(); next(1); assert.equal(once.running, false);
});
