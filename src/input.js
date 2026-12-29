// Input for a page that draws with cobgl: mouse, pen, touch, wheel and keys, asked
// for once a frame. Everything that happened since the last poll() is in what it
// returns, so the 2D overlay, a 3D camera and the page all see the same frame of it.
//
//   const input = createInput(canvas);
//   const now = input.poll();            // once, at the start of each frame
//   if (now.clicked) ...                 // now.x, now.y in CSS pixels from the top left
//   stage.frame({ ...input.values() });  // POINTER-X and the rest, for a COBOL program

const SLOP = 6;                                  // a press that moves less than this, in CSS pixels, is a click

/** Listen on `target`, a canvas. Keys are heard on `keys` (the window), but not while someone types in a field.
 *  `grab` is the key codes to keep from the browser, such as ['Space', 'ArrowUp'], which scroll the page.
 *  `wheel: false` leaves the wheel to the page, for a canvas that is part of something longer. */
export function createInput(target, { keys = globalThis.window ?? null, grab = [], wheel: takeWheel = true } = {}) {
  const fingers = new Map(), held = new Set(), kept = new Set(grab);
  let x = -1, y = -1, inside = false, buttons = 0, kind = 'mouse';
  let dx = 0, dy = 0, wheel = 0, pinch = 1, pressed = false, released = false, clicked = false, hits = new Set();
  let start = null, spread = 0, now = null;

  const at = e => { const r = target.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const middle = () => { const all = [...fingers.values()]; return [0, 1].map(i => all.reduce((s, p) => s + p[i], 0) / all.length); };

  function down(e) {
    try { target.setPointerCapture?.(e.pointerId); } catch { /* a pointer the browser has already let go */ }
    fingers.set(e.pointerId, at(e)); [x, y] = at(e); inside = true; kind = e.pointerType || 'mouse'; buttons = e.buttons || 1;
    if (fingers.size === 1) { pressed = true; start = { x, y, button: e.button ?? 0, still: true }; }
    else { spread = apart(); if (start) start.still = false; }              // two fingers are never a click
  }
  function move(e) {
    const p = at(e);
    if (fingers.size && !fingers.has(e.pointerId)) return;
    if (!fingers.size) { [x, y] = p; inside = true; kind = e.pointerType || 'mouse'; return; }
    const before = middle(); fingers.set(e.pointerId, p); const after = middle();
    dx += after[0] - before[0]; dy += after[1] - before[1];
    if (fingers.size > 1) { const d = apart(); if (spread > 0 && d > 0) pinch *= d / spread; spread = d; }
    [x, y] = after; buttons = e.buttons || buttons;
    if (start && Math.hypot(x - start.x, y - start.y) > SLOP) start.still = false;
  }
  function up(e, lost = false) {
    if (!fingers.delete(e.pointerId)) return;
    if (fingers.size > 1) { spread = apart(); return; }
    if (fingers.size) { [x, y] = middle(); return; }
    released = true; buttons = 0;
    if (!lost && start?.still && start.button === 0) { clicked = true; [x, y] = [start.x, start.y]; }
    start = null;
    if (kind === 'touch') inside = false;                                    // a finger that has gone points at nothing
  }
  const cancel = e => up(e, true);
  const leave = () => { if (!fingers.size) inside = false; };
  const roll = e => { e.preventDefault(); wheel += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1); };
  const typing = e => { const t = e.target; return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? '')); };
  const press = e => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    // Space and Enter on a button of the page's press that button, and nothing else.
    if (/^(BUTTON|A|SUMMARY)$/.test(e.target?.tagName ?? '') && /^(Space|Enter)$/.test(e.code)) return;
    if (kept.has(e.code)) e.preventDefault();
    if (!e.repeat && !held.has(e.code)) hits.add(e.code);
    held.add(e.code);
  };
  const lift = e => held.delete(e.code);
  // A page that loses the keyboard never hears the key come up.
  const blur = () => { held.clear(); for (const id of [...fingers.keys()]) up({ pointerId: id }, true); };

  const on = [[target, 'pointerdown', down], [target, 'pointermove', move], [target, 'pointerup', up], [target, 'pointercancel', cancel], [target, 'pointerleave', leave],
    ...(takeWheel ? [[target, 'wheel', roll]] : []), ...(keys ? [[keys, 'keydown', press], [keys, 'keyup', lift], [keys, 'blur', blur]] : [])];
  for (const [t, name, f] of on) t.addEventListener(name, f, name === 'wheel' ? { passive: false } : undefined);
  const touchAction = target.style?.touchAction;
  if (target.style) target.style.touchAction = takeWheel ? 'none' : 'pan-y';

  // A frame's own copy, so that it still says the same after the next poll. A key that went down and up
  // between two frames was down for this one.
  function snap() {
    const hit = hits, keysDown = new Set([...held, ...hits]), any = list => [list].flat().some(k => keysDown.has(k));
    return {
      x, y, inside, kind, buttons, down: buttons !== 0, fingers: fingers.size,
      dx, dy, wheel, pinch, pressed, released, clicked, dragging: !!start && !start.still,
      /** Is this key down? By its code: 'KeyW', 'ArrowUp', 'Space'. */
      key: code => keysDown.has(code),
      /** Did it go down since the last frame? */
      hit: code => hit.has(code),
      /** -1, 0 or 1: one key, or any of a list, against another. */
      axis: (less, more) => (any(more) ? 1 : 0) - (any(less) ? 1 : 0),
    };
  }
  now = snap();

  return {
    /** What happened since the last poll. Call it once a frame, and hand what it returns to whoever wants it. */
    poll() {
      now = snap();
      dx = dy = wheel = 0; pinch = 1; pressed = released = clicked = false; hits = new Set();
      return now;
    },
    /** The last poll. */
    get now() { return now; },
    /** The last poll by COBOL name. POINTER-X and -Y are pixels of the picture from the bottom left, as 01 PIXEL has them. */
    values() {
      const kx = target.clientWidth ? target.width / target.clientWidth : 1, ky = target.clientHeight ? target.height / target.clientHeight : 1;
      return { 'POINTER-X': now.x * kx, 'POINTER-Y': target.height - now.y * ky, 'POINTER-ON': now.inside ? 1 : 0, 'POINTER-DOWN': now.down ? 1 : 0,
        'POINTER-CLICKED': now.clicked ? 1 : 0, 'POINTER-MOVED-X': now.dx * kx, 'POINTER-MOVED-Y': -now.dy * ky, 'WHEEL-TURNED': now.wheel };
    },
    /** Stop listening. */
    close() {
      for (const [t, name, f] of on) t.removeEventListener(name, f);
      if (target.style) target.style.touchAction = touchAction ?? '';
      held.clear(); fingers.clear();
    },
  };
}
