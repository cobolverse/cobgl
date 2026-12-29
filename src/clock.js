// The frame's clock: how long since the last frame, for anything that moves.
//
//   const loop = createLoop(({ seconds, step }) => { ...move by step...; stage.frame({ CLOCK: seconds }); });
//   loop.start();

/** Call `draw({ seconds, step, frame, clock })` for every frame the browser shows. `step` is the seconds since the last
 *  one, never more than `longest`, so nothing leaps when a tab comes back, and `seconds` is their sum. With `every`,
 *  `tick(every)` is called as many times as fit first, for things that have to move the same on every machine.
 *  An error in a frame stops the loop and is thrown, instead of again sixty times a second. */
export function createLoop(draw, { longest = 0.1, every = 0, tick = null, request = f => requestAnimationFrame(f), cancel = id => cancelAnimationFrame(id) } = {}) {
  let id = null, last = null, seconds = 0, frame = 0, step = 0, owed = 0;
  function run(ms) {
    if (id === null) return;
    step = last === null ? 0 : Math.min(longest, Math.max(0, (ms - last) / 1000));
    last = ms; seconds += step; frame++;
    if (every > 0 && tick) for (owed += step; owed >= every - 1e-9; owed -= every) tick(every);
    const mine = id;
    try { draw({ seconds, step, frame, clock: ms }); } catch (e) { stop(); throw e; }
    if (id === mine) id = request(run);
  }
  function stop() { if (id !== null) cancel(id); id = null; last = null; }
  return {
    start() { if (id === null) id = request(run); },
    /** Stop. start() goes on from the same second. */
    stop,
    get running() { return id !== null; },
    get seconds() { return seconds; },
    /** By COBOL name, for a program's LINKAGE SECTION. */
    values() { return { CLOCK: seconds, 'SECONDS-STEP': step, 'FRAME-NO': frame }; },
  };
}
