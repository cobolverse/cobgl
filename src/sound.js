// Sound for a stage: what is playing, as COBOL names and numbers from 0 to 1.
//
//   const ear = listen(audioContext.createMediaElementSource(audio));
//   stage.frame({ CLOCK: audio.currentTime, ...ear.read() });
//
// A program that wants them has them in its LINKAGE SECTION: BASS, MID, TREBLE,
// LOUDNESS and BEAT, and a table with one COMP-1 field called SPECTRUM or WAVE.

const mean = (bins, from, to) => { let s = 0; for (let i = from; i < to; i++) s += bins[i]; return s / Math.max(1, to - from) / 255; };

/** Turn frequency bins (0 to 255) into the numbers. `memory` is an object that carries the beat from one call to the next. */
export function measure(bins, sampleRate, seconds, memory = {}, bands = 64) {
  const hertz = f => Math.max(1, Math.min(bins.length, Math.round(f / (sampleRate / 2) * bins.length)));
  const BASS = mean(bins, hertz(30), hertz(160) + 1), MID = mean(bins, hertz(160), hertz(2000) + 1), TREBLE = mean(bins, hertz(2000), hertz(12000) + 1);
  // Each band is as wide to the ear as the next, from 40 Hz to 14 kHz.
  const SPECTRUM = new Float32Array(bands), edge = i => hertz(40 * (14000 / 40) ** (i / bands));
  for (let i = 0; i < bands; i++) SPECTRUM[i] = mean(bins, edge(i), Math.max(edge(i) + 1, edge(i + 1)));
  // A beat is bass that jumps above what it has been lately. BEAT is 1 then, and fades.
  const dt = Math.max(0, Math.min(0.25, seconds - (memory.seconds ?? seconds)));
  memory.average ??= BASS; memory.beat ??= 0; memory.wait ??= 0;
  memory.beat *= Math.exp(-dt * 6); memory.wait -= dt;
  if (BASS > memory.average * 1.18 + 0.03 && memory.wait <= 0) { memory.beat = 1; memory.wait = 0.22; }
  memory.average += (BASS - memory.average) * (1 - Math.exp(-dt * 3));
  memory.seconds = seconds;
  return { BASS, MID, TREBLE, LOUDNESS: BASS * 0.4 + MID * 0.4 + TREBLE * 0.2, BEAT: memory.beat, SPECTRUM };
}

/** Listen to a Web Audio node. It is not connected to the speakers here; the page does that. */
export function listen(node, { bands = 64, smoothing = 0.7 } = {}) {
  const { context } = node, analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: smoothing });
  node.connect(analyser);
  const bins = new Uint8Array(analyser.frequencyBinCount), wave = new Float32Array(analyser.fftSize), memory = {};
  return {
    analyser,
    read() {
      analyser.getByteFrequencyData(bins); analyser.getFloatTimeDomainData(wave);
      return { ...measure(bins, context.sampleRate, context.currentTime, memory, bands), WAVE: wave };
    },
    stop() { node.disconnect(analyser); },
  };
}
