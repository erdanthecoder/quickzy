// sound.js — every sound Quickzy makes, played live with WebAudio.
//
// There are no audio files: each sound is built from small instruments (a
// marimba, bells, a plucked string, a soft electric piano, warm pads, real
// drum-machine drums) played through a room reverb and a gentle compressor.
// Notes are never quite the same twice: timing and loudness wander a little,
// the way a person plays.
//
// Respects the Sound and Music switches in Settings, and stays silent until
// the page has been touched (the browser's rule).

import { prefs } from '../services/session.js';

let ctx = null;
let master = null;   // everything ends here
let fx = null;       // sound effects
let room = null;     // reverb send

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.2;
    // a soft top end, so nothing is harsh on phone speakers
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 7000; shelf.gain.value = -4;
    master = ctx.createGain(); master.gain.value = 0.62;
    master.connect(shelf).connect(comp).connect(ctx.destination);
    const verb = ctx.createConvolver(); verb.buffer = impulse(ctx, 1.9, 2.6);
    room = ctx.createGain(); room.gain.value = 0.32;
    room.connect(verb).connect(master);
    fx = ctx.createGain(); fx.gain.value = 1; fx.connect(master);
    bakeKit();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** A stereo room: decaying noise that gets darker as it fades. */
function impulse(c, secs, decay) {
  const len = Math.floor(c.sampleRate * secs);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const a = 0.9 - k * 0.75; // darker over time
      lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
      d[i] = lp * (1 - k) ** decay * (i < 400 ? i / 400 : 1) * 2.2;
    }
  }
  return buf;
}

// unlock on the first touch or key
if (typeof window !== 'undefined') ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => audio(), { once: true, passive: true }));

const rnd = (a, b) => a + Math.random() * (b - a);
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const now = () => ctx.currentTime;

/** A gain node with a natural (exponential-ish) envelope. */
function env(t, { a = 0.005, peak = 0.3, d = 0.3, s = 0, hold = 0, r = 0.2 }) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  if (s > 0) {
    g.gain.setTargetAtTime(peak * s, t + a, d / 3);
    g.gain.setTargetAtTime(0, t + a + hold, r / 3);
  } else g.gain.setTargetAtTime(0, t + a, d / 3);
  return g;
}
const end = (t, { a = 0.005, d = 0.3, hold = 0, r = 0.2, s = 0 }) => t + a + (s > 0 ? hold + r * 2.5 : d * 2.5) + 0.05;

function osc(type, freq, t, stop) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  o.start(t); o.stop(stop);
  return o;
}
function send(node, out, wet) {
  node.connect(out);
  if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; node.connect(w).connect(room); }
}

let noiseBuf = null;
function noiseSrc(t, stop) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  s.start(t, Math.random() * 1.5); s.stop(stop);
  return s;
}
function filter(type, freq, q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }

/* ------------------------------------------------------------ instruments */

/**
 * FM synthesis: one sine bends another. With the right ratios it makes a
 * marimba, a bell, a woodblock or an electric piano.
 */
function fm(freq, t, { ratio = 1, index = 2, idecay = 0.2, a = 0.003, d = 0.5, s = 0, hold = 0, r = 0.3, gain = 0.2, out = fx, wet = 0.2, type = 'sine' } = {}) {
  const stop = end(t, { a, d, hold, r, s });
  const car = osc(type, freq, t, stop);
  const mod = osc('sine', freq * ratio, t, stop);
  const mg = ctx.createGain();
  mg.gain.setValueAtTime(freq * index, t);
  mg.gain.setTargetAtTime(freq * index * 0.08, t, idecay / 3);
  mod.connect(mg).connect(car.frequency);
  const g = env(t, { a, peak: gain, d, s, hold, r });
  car.connect(g); send(g, out, wet);
  return car;
}

const INST = {
  marimba: (f, t, v = 1, o = {}) => { fm(f, t, { ratio: 4, index: 1.6, idecay: 0.05, d: 0.42, gain: 0.22 * v, ...o }); fm(f, t, { ratio: 1, index: 0.3, idecay: 0.2, d: 0.5, gain: 0.12 * v, ...o }); },
  bell: (f, t, v = 1, o = {}) => { fm(f, t, { ratio: 3.5, index: 2.2, idecay: 0.6, d: 1.6, gain: 0.12 * v, wet: 0.45, ...o }); fm(f * 2, t, { ratio: 1.41, index: 1, idecay: 0.3, d: 0.9, gain: 0.05 * v, wet: 0.45, ...o }); },
  glock: (f, t, v = 1, o = {}) => { fm(f, t, { ratio: 3.01, index: 0.9, idecay: 0.05, d: 0.9, gain: 0.13 * v, wet: 0.4, ...o }); },
  wood: (f, t, v = 1, o = {}) => fm(f, t, { ratio: 2.71, index: 3, idecay: 0.02, d: 0.06, gain: 0.2 * v, wet: 0.12, ...o }),
  epiano: (f, t, v = 1, o = {}) => {
    fm(f, t, { ratio: 1, index: 1.4 * v, idecay: 0.5, a: 0.004, d: 1.4, gain: 0.13 * v, wet: 0.3, ...o });
    if (!o.lite) fm(f, t, { ratio: 14, index: 0.6, idecay: 0.03, d: 0.15, gain: 0.03 * v, wet: 0.3, ...o }); // the tine
  },
  pluck: (f, t, v = 1, o = {}) => pluck(f, t, { gain: 0.32 * v, ...o }),
  flute: (f, t, v = 1, { dur = 0.3, out = fx, wet = 0.35 } = {}) => {
    const stop = t + dur + 0.6;
    const o1 = osc('sine', f, t, stop); const o2 = osc('triangle', f * 2, t, stop);
    const vib = osc('sine', 5.2, t, stop); const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.25);
    vib.connect(vg); vg.connect(o1.frequency); vg.connect(o2.frequency);
    const g2 = ctx.createGain(); g2.gain.value = 0.18; o2.connect(g2);
    const breath = noiseSrc(t, stop); const bf = filter('bandpass', f * 2, 3); const bg = ctx.createGain(); bg.gain.value = 0.25;
    breath.connect(bf).connect(bg);
    const g = env(t, { a: 0.06, peak: 0.11 * v, s: 0.8, d: 0.2, hold: dur, r: 0.18 });
    o1.connect(g); g2.connect(g); bg.connect(g); send(g, out, wet);
  },
};

// plucked strings (Karplus–Strong), worked out once per note and kept
const strings = new Map();
function pluck(freq, t, { gain = 0.3, bright = 0.5, out = fx, wet = 0.25, secs = 1.4 } = {}) {
  const key = `${Math.round(freq)}:${bright}`;
  let buf = strings.get(key);
  if (!buf) {
    const sr = ctx.sampleRate; const n = Math.floor(sr * secs);
    buf = ctx.createBuffer(1, n, sr); const d = buf.getChannelData(0);
    const p = Math.max(2, Math.round(sr / freq)); const line = new Float32Array(p);
    for (let i = 0; i < p; i++) line[i] = (Math.random() * 2 - 1) * (0.6 + bright * 0.4);
    const damp = 0.997; const keep = bright * 0.5;
    for (let i = 0; i < n; i++) {
      const j = i % p; const cur = line[j]; const nxt = line[(j + 1) % p];
      d[i] = cur;
      line[j] = damp * (keep * cur + (1 - keep) * 0.5 * (cur + nxt));
    }
    strings.set(key, buf);
  }
  const s = ctx.createBufferSource(); s.buffer = buf;
  s.playbackRate.value = 1 + rnd(-0.002, 0.002);
  const g = ctx.createGain(); g.gain.value = gain;
  const lp = filter('lowpass', 1800 + bright * 5000);
  s.connect(lp).connect(g); send(g, out, wet);
  s.start(t);
}

/** Warm pad: detuned saws, a slow filter, a long fade. */
function pad(notes, t, dur, { gain = 0.03, out, cutoff = 1100 } = {}) {
  const stop = t + dur + 1.6;
  const lp = filter('lowpass', cutoff * 0.5, 0.4);
  lp.frequency.setValueAtTime(cutoff * 0.4, t);
  lp.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.5);
  lp.frequency.linearRampToValueAtTime(cutoff * 0.6, t + dur);
  const g = env(t, { a: 0.35, peak: gain, s: 0.9, d: 0.5, hold: dur, r: 1 });
  notes.forEach((n, k) => { const o = osc('sawtooth', midi(n), t, stop); o.detune.value = (k % 2 ? 7 : -7) + rnd(-2, 2); o.connect(lp); });
  const sub = osc('sine', midi(notes[0] - 12), t, stop); const sg = ctx.createGain(); sg.gain.value = 1.5; sub.connect(sg).connect(lp);
  lp.connect(g); send(g, out, 0.5);
}

/** Round bass: a sine for weight, a filtered saw for the pluck. */
function bassNote(n, t, dur, { gain = 0.2, out } = {}) {
  const f = midi(n); const stop = t + dur + 0.4;
  const s1 = osc('sine', f, t, stop); const s2 = osc('sawtooth', f, t, stop);
  const lp = filter('lowpass', 900, 2); lp.frequency.setValueAtTime(1100, t); lp.frequency.setTargetAtTime(240, t, 0.06);
  const g2 = ctx.createGain(); g2.gain.value = 0.35; s2.connect(lp).connect(g2);
  const g = env(t, { a: 0.006, peak: gain, s: 0.7, d: 0.12, hold: dur * 0.8, r: 0.08 });
  s1.connect(g); g2.connect(g); g.connect(out);
}

/* ----------------------------------------------------------------- drums */

function kick(t, out, v = 1) {
  const o = osc('sine', 150, t, t + 0.5);
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
  const g = env(t, { a: 0.002, peak: 0.7 * v, d: 0.32 });
  o.connect(g).connect(out);
  const n = noiseSrc(t, t + 0.03); const hp = filter('highpass', 3000); const cg = env(t, { a: 0.001, peak: 0.08 * v, d: 0.008 });
  n.connect(hp).connect(cg).connect(out);
}
function snare(t, out, v = 1) {
  const n = noiseSrc(t, t + 0.4); const bp = filter('bandpass', 3200, 0.8); const hp = filter('highpass', 900);
  const g = env(t, { a: 0.001, peak: 0.24 * v, d: 0.16 });
  n.connect(hp).connect(bp).connect(g); send(g, out, 0.25);
  const b = osc('triangle', 190, t, t + 0.2); b.frequency.exponentialRampToValueAtTime(140, t + 0.08);
  const bg = env(t, { a: 0.001, peak: 0.2 * v, d: 0.06 }); b.connect(bg).connect(out);
}
function clap(t, out, v = 1) {
  const n = noiseSrc(t, t + 0.5); const bp = filter('bandpass', rnd(1100, 1500), 1.4);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
  [0, 0.011, 0.022].forEach((dt) => { g.gain.setValueAtTime(0.32 * v, t + dt); g.gain.setTargetAtTime(0.02, t + dt + 0.001, 0.003); });
  g.gain.setValueAtTime(0.26 * v, t + 0.031); g.gain.setTargetAtTime(0, t + 0.032, 0.05);
  n.connect(bp).connect(g); send(g, out, 0.4);
}
// a real drum-machine hi-hat: six square waves at clangy ratios
const HAT = [2, 3, 4.16, 5.43, 6.79, 8.21];
function hat(t, out, v = 1, open = false) {
  const stop = t + (open ? 0.5 : 0.12);
  const bp = filter('bandpass', 10000, 0.8); const hp = filter('highpass', 7000);
  const g = env(t, { a: 0.001, peak: 0.12 * v, d: open ? 0.22 : 0.035 });
  for (const r of HAT) osc('square', 40 * r, t, stop).connect(bp);
  bp.connect(hp).connect(g); send(g, out, 0.1);
}
function shaker(t, out, v = 1) {
  const n = noiseSrc(t, t + 0.15); const hp = filter('highpass', 6500);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.025); g.gain.setTargetAtTime(0, t + 0.03, 0.02);
  n.connect(hp).connect(g).connect(out);
}
function cymbal(t, out, v = 1, secs = 1.6) {
  const n = noiseSrc(t, t + secs + 0.5); const hp = filter('highpass', 5500); const g = env(t, { a: 0.002, peak: 0.12 * v, d: secs });
  n.connect(hp).connect(g); send(g, out, 0.5);
  hat(t, out, v * 0.6, true);
}

// Drums are worked out once into little recordings, then played back: it
// sounds the same and costs a phone far less than building every hit live.
const baked = {};
const KIT = {
  kick: [0.5, (t, o) => kick(t, o)],
  snare: [0.45, (t, o) => snare(t, o)],
  clap: [0.4, (t, o) => clap(t, o)],
  hat: [0.15, (t, o) => hat(t, o)],
  openhat: [0.6, (t, o) => hat(t, o, 1, true)],
  shaker: [0.18, (t, o) => shaker(t, o)],
  crash: [2.2, (t, o) => cymbal(t, o, 1, 1.6)],
};
/** Record a sound once, in the background; later calls play the recording. */
function bake(key, secs, draw) {
  if (key in baked || typeof OfflineAudioContext === 'undefined') return;
  const real = ctx; const realRoom = room;
  baked[key] = null;
  try {
    const off = new OfflineAudioContext(1, Math.ceil(real.sampleRate * secs), real.sampleRate);
    ctx = off; room = off.createGain();
    draw(0, off.destination);
    off.startRendering().then((b) => { baked[key] = b; }).catch(() => {});
  } catch { /* play live instead */ } finally { ctx = real; room = realRoom; }
}
function bakeKit() { for (const [name, [secs, draw]] of Object.entries(KIT)) bake(name, secs, draw); }
function playBuf(b, t, out, v, wet = 0) {
  const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = 1 + rnd(-0.0015, 0.0015);
  const g = ctx.createGain(); g.gain.value = v;
  s.connect(g); send(g, out, wet); s.start(Math.max(t, ctx.currentTime));
}
const NOTE_SECS = { marimba: 1.3, bell: 2.5, glock: 1.6, epiano: 2.2, pluck: 1.4, flute: 0.9, bass: 0.6 };
/** One note of the music: a recording of that instrument and note once it's ready. */
function note(inst, n, t, out, v = 1, live = {}) {
  const key = `${inst}:${n}`;
  const b = baked[key];
  if (b) { playBuf(b, t, out, v); return; }
  if (!(key in baked)) bake(key, NOTE_SECS[inst] || 1, (t0, o) => (inst === 'bass' ? bassNote(n, t0, 0.22, { out: o }) : INST[inst](midi(n), t0, 1, { out: o, wet: 0, lite: true, bright: 0.45, dur: 0.3 })));
  if (inst === 'bass') bassNote(n, t, 0.22, { out, gain: 0.2 * v }); else INST[inst](midi(n), t, v, { out, wet: 0, lite: true, bright: 0.45, dur: 0.3, ...live });
}

/** Play a drum: the recording when it's ready, otherwise build it live. */
function drum(name, t, out, v = 1, wet = 0) {
  const b = baked[name];
  if (!b) { KIT[name][1](t, out); return; }
  playBuf(b, t, out, v, wet);
}

/* ----------------------------------------------------------- the effects */

/** A pitch sweep with an envelope — the base of whooshes and zaps. */
function sweep(type, f0, f1, t, dur, { gain = 0.15, out = fx, wet = 0.15, lp = 0 } = {}) {
  const o = osc(type, f0, t, t + dur + 0.3);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = env(t, { a: 0.004, peak: gain, d: dur * 0.6 });
  if (lp) { const f = filter('lowpass', lp); o.connect(f).connect(g); } else o.connect(g);
  send(g, out, wet);
  return o;
}
function whoosh(t, dur, { from = 300, to = 3200, gain = 0.2, q = 1.2, out = fx, wet = 0.3 } = {}) {
  const n = noiseSrc(t, t + dur + 0.3); const bp = filter('bandpass', from, q);
  bp.frequency.setValueAtTime(from, t); bp.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.7); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.15);
  n.connect(bp).connect(g); send(g, out, wet);
}
function thud(t, { f = 90, gain = 0.35, cut = 700, d = 0.18 } = {}) {
  const o = osc('sine', f * 1.6, t, t + d * 3); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + d);
  const g = env(t, { a: 0.002, peak: gain, d }); o.connect(g).connect(fx);
  const n = noiseSrc(t, t + d * 2); const lp = filter('lowpass', cut); const ng = env(t, { a: 0.001, peak: gain * 0.6, d: d * 0.5 });
  n.connect(lp).connect(ng); send(ng, fx, 0.12);
}
/** A brass-like chord: saws that open up as they're blown. */
function brass(notes, t, dur, gain = 0.06) {
  const stop = t + dur + 0.6;
  const lp = filter('lowpass', 400, 1.5); lp.frequency.setValueAtTime(400, t); lp.frequency.linearRampToValueAtTime(3200, t + 0.08); lp.frequency.setTargetAtTime(1500, t + 0.1, 0.2);
  for (const n of notes) for (const det of [-6, 5]) { const o = osc('sawtooth', midi(n), t, stop); o.detune.value = det + rnd(-3, 3); o.connect(lp); }
  const g = env(t, { a: 0.03, peak: gain, s: 0.75, d: 0.15, hold: dur, r: 0.25 });
  lp.connect(g); send(g, fx, 0.45);
}

const human = (t) => t + rnd(0, 0.008);
const play = (name, notes, step, v = 1, opts) => { const t0 = audio() && now(); notes.forEach((n, i) => { if (n != null) INST[name](midi(n), human(t0 + i * step), v * rnd(0.85, 1), opts); }); };

const SOUNDS = {
  // menus: a soft wooden tick, not a beep
  pick: () => { const t = now(); INST.wood(midi(84 + Math.floor(rnd(0, 3))), t, 1.6); INST.glock(midi(96), t, 0.5); },
  tap: () => { const t = now(); INST.wood(midi(88), t, 1.1); },
  // a friend arrives: a little two-note "hello" on the marimba and a sparkle
  join: () => { play('marimba', [79, 84], 0.085, 0.9); const t = now(); INST.glock(midi(96), t + 0.17, 0.4); },
  // right answer: a warm rising chord, the top note rings out
  right: () => { play('marimba', [72, 76, 79], 0.06, 1); const t = now(); INST.bell(midi(84), t + 0.18, 0.9); INST.glock(midi(91), t + 0.2, 0.4); },
  // wrong answer: a gentle, low "uh-oh", nothing harsh
  wrong: () => { const t = now(); fm(midi(58), t, { ratio: 1, index: 1.2, idecay: 0.08, d: 0.22, gain: 0.2, wet: 0.15 }); fm(midi(53), t + 0.17, { ratio: 1, index: 1, idecay: 0.1, d: 0.38, gain: 0.22, wet: 0.2 }); },
  tick: () => INST.wood(midi(96), now(), 1),
  countdown: () => { const t = now(); INST.wood(midi(81), t, 1.6); INST.marimba(midi(69), t, 1); },
  go: () => { const t = now(); [60, 64, 67, 72].forEach((n) => INST.pluck(midi(n), human(t), 0.7, { bright: 0.8 })); brass([60, 67, 72, 76], t, 0.35, 0.05); cymbal(t, fx, 0.6, 1.2); kick(t, fx, 0.8); },
  // the answer comes up: a quick harp run
  reveal: () => play('pluck', [67, 72, 76, 79, 84], 0.045, 0.8, { bright: 0.7 }),
  laser: () => { const t = now(); sweep('sine', 2600, 260, t, 0.17, { gain: 0.4, wet: 0.25 }); sweep('square', 1300, 130, t, 0.12, { gain: 0.08, lp: 2500 }); whoosh(t, 0.05, { from: 4000, to: 1200, gain: 0.15 }); },
  tagged: () => { const t = now(); thud(t, { f: 70, gain: 0.4, cut: 1200 }); sweep('sawtooth', 900, 120, t, 0.3, { gain: 0.05, lp: 1400, wet: 0.3 }); },
  // a springy "boing"
  jump: () => { const t = now(); const o = sweep('sine', 300, 760, t, 0.16, { gain: 0.4, wet: 0.1 }); const l = osc('sine', 28, t, t + 0.4); const lg = ctx.createGain(); lg.gain.value = 30; l.connect(lg).connect(o.frequency); },
  land: () => thud(now(), { f: 80, gain: 0.5, cut: 500, d: 0.08 }),
  bump: () => { const t = now(); thud(t, { f: 60, gain: 0.4, cut: 900 }); INST.wood(midi(50), t + 0.01, 0.8); },
  boost: () => { const t = now(); whoosh(t, 0.45, { from: 250, to: 4000, gain: 0.45 }); sweep('sine', 180, 700, t, 0.45, { gain: 0.08, wet: 0.3 }); },
  shoot: () => { const t = now(); sweep('sine', 1800, 300, t, 0.09, { gain: 0.3, wet: 0.15 }); },
  boom: () => {
    const t = now();
    const n = noiseSrc(t, t + 2); const lp = filter('lowpass', 2400, 0.8); lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(140, t + 1.1);
    const g = env(t, { a: 0.003, peak: 0.45, d: 0.8 }); n.connect(lp).connect(g); send(g, fx, 0.45);
    const s = osc('sine', 75, t, t + 1.2); s.frequency.exponentialRampToValueAtTime(32, t + 0.8); const sg = env(t, { a: 0.003, peak: 0.5, d: 0.5 }); s.connect(sg).connect(fx);
  },
  coin: () => { const t = now(); INST.bell(midi(83), t, 0.7, { d: 0.3 }); INST.bell(midi(88), t + 0.075, 0.9, { d: 1 }); },
  checkpoint: () => play('bell', [79, 83, 86, 91], 0.075, 0.8),
  // a slide whistle going down
  fall: () => { const t = now(); const o = sweep('sine', 1100, 260, t, 0.65, { gain: 0.3, wet: 0.25 }); const l = osc('sine', 7, t, t + 1); const lg = ctx.createGain(); lg.gain.value = 18; l.connect(lg).connect(o.frequency); },
  // a short fanfare: brass, timpani, cymbal and a harp run
  win: () => {
    const t = now();
    [[0, [60, 64, 67], 0.16], [0.18, [60, 64, 67], 0.1], [0.32, [65, 69, 72], 0.16], [0.52, [67, 71, 74], 0.22], [0.8, [72, 76, 79, 84], 1.1]].forEach(([at, ch, d]) => brass(ch, t + at, d, 0.045));
    [0, 0.32, 0.52].forEach((at) => thud(t + at, { f: 65, gain: 0.25, cut: 400, d: 0.25 }));
    kick(t + 0.8, fx, 0.9); cymbal(t + 0.8, fx, 0.9, 2);
    [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => INST.pluck(midi(n), t + 0.82 + i * 0.05, 0.6, { bright: 0.8 }));
    INST.bell(midi(96), t + 1.2, 0.6);
  },
  drum: () => { const t = now(); thud(t, { f: 72, gain: 0.35, cut: 600, d: 0.3 }); },
  // opening packs: only soft music-box chimes and a harp, never booms or drums
  'pack-tap': () => { const t = now(); INST.marimba(midi(76 + Math.floor(rnd(0, 2)) * 3), t, 0.55); },
  'pack-open': () => { play('pluck', [67, 72, 76, 79, 84], 0.04, 0.45, { bright: 0.5 }); const t = now(); INST.glock(midi(91), t + 0.22, 0.3); },
  'card-0': () => { const t = now(); INST.glock(midi(84), t, 0.4); },
  'card-1': () => play('glock', [79, 84], 0.07, 0.4),
  'card-2': () => { play('bell', [76, 79, 84], 0.08, 0.45); },
  'card-3': () => { play('bell', [72, 76, 79, 84], 0.08, 0.5); const t = now(); INST.glock(midi(96), t + 0.36, 0.3); },
  'card-4': () => { play('pluck', [72, 76, 79, 84, 88, 91], 0.06, 0.5, { bright: 0.6 }); const t = now(); [84, 88, 91].forEach((n) => INST.bell(midi(n), t + 0.4, 0.45)); },
  'pack-done': () => play('marimba', [72, 76, 79, 84], 0.09, 0.6),
  // a steam train's whistle: three detuned pipes and a puff of steam
  whistle: () => {
    const t = now(); const dur = 0.9;
    [523, 659, 784].forEach((f) => { const o = osc('sawtooth', f * 0.97, t, t + dur + 0.5); o.frequency.linearRampToValueAtTime(f, t + 0.12); const lp = filter('lowpass', 1800, 1); const g = env(t, { a: 0.08, peak: 0.035, s: 0.85, d: 0.2, hold: dur, r: 0.2 }); o.connect(lp).connect(g); send(g, fx, 0.5); });
    whoosh(t, dur, { from: 2000, to: 2600, gain: 0.08, q: 0.6 });
  },
  // a room full of people: real-sounding claps over a murmur, rising then fading
  applause: () => {
    const t = now(); const secs = 3.4;
    for (let i = 0; i < 160; i++) { const k = Math.random(); const at = k * secs; if (Math.random() > Math.sin(Math.PI * Math.min(1, k * 1.4)) + 0.15) continue; clap(t + at, fx, rnd(0.25, 0.7)); }
    const n = noiseSrc(t, t + secs + 1); const bp = filter('bandpass', 900, 0.5); const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.6); g.gain.linearRampToValueAtTime(0, t + secs);
    n.connect(bp).connect(g); send(g, fx, 0.5);
    // someone whistles
    const w = t + rnd(0.5, 1); sweep('sine', 1700, 2500, w, 0.25, { gain: 0.05, wet: 0.4 }); sweep('sine', 1700, 2800, w + 0.35, 0.3, { gain: 0.05, wet: 0.4 });
  },
};

/* ------------------------------------------------------- game sound sets */

// Every game has its own sound for a right answer, a coin, a wrong answer
// and a win, and each comes in a few versions, picked at random, so the same
// thing never sounds the same twice in a row. `k` shifts the key: it climbs
// as you get answers right in a row.
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const lastPick = {};
/** One of the versions, never the one that played last time. */
function vary(key, list) {
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastPick[key]) i = (i + 1) % list.length;
  lastPick[key] = i;
  return list[i];
}
/** A plain chiptune note: square or triangle, short and bright. */
function chip(type, f, t, d = 0.09, gain = 0.07, wet = 0.08) {
  const o = osc(type, f, t, t + d * 3 + 0.05);
  const g = env(t, { a: 0.002, peak: gain, d });
  o.connect(g); send(g, fx, wet);
  return o;
}
const chips = (type, notes, step, k = 0, d = 0.09, gain = 0.07) => { const t = now(); notes.forEach((n, i) => chip(type, midi(n + k), t + i * step, d, gain)); };
/** Sleigh bells: bursts of bright, filtered noise. */
function jingle(t, n = 4, gain = 0.12) {
  for (let i = 0; i < n; i++) {
    const at = t + i * rnd(0.035, 0.06);
    const s = noiseSrc(at, at + 0.2); const hp = filter('bandpass', rnd(6500, 9000), 4);
    const g = env(at, { a: 0.001, peak: gain * rnd(0.6, 1), d: 0.06 }); s.connect(hp).connect(g); send(g, fx, 0.2);
  }
}
/** A soap-bubble pop: a quick upward blip. */
const bubble = (f, t, gain = 0.25) => sweep('sine', f, f * 2.4, t, 0.07, { gain, wet: 0.12 });
/** An engine: a buzzy saw that revs up. */
function rev(t, from = 70, to = 190, dur = 0.45, gain = 0.06) {
  const o = sweep('sawtooth', from, to, t, dur, { gain, lp: 900, wet: 0.05 });
  return o;
}

const THEMES = {
  // neon arena: synth zaps and rising arpeggios
  lasertag: {
    right: (k) => vary('lt-r', [
      () => { chips('square', [72, 76, 79, 84], 0.05, k, 0.08, 0.05); sweep('sine', 900, 2400, now(), 0.18, { gain: 0.12 }); },
      () => { chips('sawtooth', [67, 74, 79, 86], 0.045, k, 0.07, 0.035); },
      () => { const t = now(); sweep('square', 400, 1600, t, 0.12, { gain: 0.05, lp: 3000 }); chips('triangle', [84, 91], 0.09, k, 0.12, 0.12); },
    ])(),
    coin: (k) => vary('lt-c', [
      () => chips('square', [88, 95], 0.04, k, 0.05, 0.05),
      () => sweep('sine', 1800 * 2 ** (k / 12), 3600, now(), 0.08, { gain: 0.15 }),
      () => chips('triangle', [91, 96, 100], 0.03, k, 0.05, 0.1),
    ])(),
    wrong: () => vary('lt-w', [
      () => sweep('sawtooth', 300, 70, now(), 0.35, { gain: 0.08, lp: 1200 }),
      () => chips('square', [52, 47], 0.12, 0, 0.12, 0.05),
    ])(),
    win: () => { chips('square', [60, 64, 67, 72, 76, 79, 84], 0.07, 0, 0.1, 0.05); const t = now(); sweep('sine', 600, 2400, t + 0.5, 0.4, { gain: 0.1 }); cymbal(t + 0.5, fx, 0.5, 1.4); },
  },
  // a robot: 8-bit bleeps and bloops
  robotrun: {
    right: (k) => vary('rr-r', [
      () => chips('square', [72, 79, 84], 0.06, k),
      () => chips('triangle', [76, 72, 79, 84], 0.05, k, 0.07, 0.12),
      () => chips('square', [60, 72, 67, 79], 0.045, k, 0.06, 0.05),
    ])(),
    coin: (k) => vary('rr-c', [() => chips('square', [83, 88], 0.05, k, 0.06, 0.05), () => chips('triangle', [84, 91], 0.04, k, 0.05, 0.12)])(),
    wrong: () => vary('rr-w', [() => chips('square', [55, 50, 45], 0.09, 0, 0.1, 0.05), () => chips('triangle', [48, 47, 46], 0.1, 0, 0.12, 0.12)])(),
    win: () => chips('square', [72, 72, 72, 76, 79, 76, 79, 84], 0.09, 0, 0.1, 0.05),
  },
  // floating islands: airy bells, wind and a high flute
  obby: {
    right: (k) => vary('ob-r', [
      () => play('glock', [79 + k, 83 + k, 86 + k, 91 + k], 0.07, 0.6),
      () => { play('bell', [74 + k, 79 + k, 86 + k], 0.09, 0.6); whoosh(now(), 0.4, { from: 800, to: 3000, gain: 0.06 }); },
      () => play('flute', [79 + k, 84 + k], 0.12, 0.7),
    ])(),
    coin: (k) => vary('ob-c', [() => INST.glock(midi(96 + k), now(), 0.5), () => play('bell', [91 + k, 96 + k], 0.06, 0.5)])(),
    wrong: () => { whoosh(now(), 0.35, { from: 1800, to: 300, gain: 0.08 }); INST.marimba(midi(55), now() + 0.05, 0.6); },
    win: () => { play('bell', [72, 76, 79, 84, 88, 91, 96], 0.08, 0.6); whoosh(now(), 1, { from: 400, to: 4000, gain: 0.08 }); },
  },
  // the railway: station bells and a little whistle
  train: {
    right: (k) => vary('tr-r', [
      () => { play('bell', [76 + k, 76 + k], 0.16, 0.7); },
      () => { play('marimba', [67 + k, 71 + k, 74 + k, 79 + k], 0.08, 0.9); },
      () => { const t = now(); [523, 659].forEach((f) => sweep('sine', f * 0.95 * 2 ** (k / 12), f * 2 ** (k / 12), t, 0.3, { gain: 0.06, wet: 0.3 })); },
    ])(),
    coin: (k) => vary('tr-c', [() => INST.bell(midi(84 + k), now(), 0.7), () => play('wood', [84 + k, 89 + k], 0.06, 1.2)])(),
    wrong: () => { const t = now(); thud(t, { f: 60, gain: 0.3, cut: 500 }); thud(t + 0.15, { f: 55, gain: 0.25, cut: 500 }); },
  },
  // the sky: jet whooshes and bright brass
  skyrace: {
    right: (k) => vary('sr-r', [
      () => { whoosh(now(), 0.3, { from: 400, to: 4000, gain: 0.12 }); play('pluck', [72 + k, 79 + k, 84 + k], 0.05, 0.7, { bright: 0.8 }); },
      () => { brass([67 + k, 71 + k, 74 + k], now(), 0.2, 0.04); },
      () => { sweep('sine', 500, 1500, now(), 0.25, { gain: 0.12 }); play('glock', [84 + k, 88 + k], 0.07, 0.5); },
    ])(),
    coin: (k) => vary('sr-c', [() => whoosh(now(), 0.15, { from: 2000, to: 6000, gain: 0.1 }), () => play('glock', [88 + k, 91 + k], 0.05, 0.5)])(),
    wrong: () => { const t = now(); whoosh(t, 0.5, { from: 3000, to: 200, gain: 0.12 }); thud(t + 0.3, { f: 60, gain: 0.25 }); },
  },
  // a pizzeria: a mandolin and a cash register
  pizza: {
    right: (k) => vary('pz-r', [
      () => { const t = now(); [0, 0.06, 0.12, 0.18].forEach((a, i) => INST.pluck(midi([67, 71, 74, 79][i] + k), t + a, 0.6, { bright: 0.9 })); },
      () => { const t = now(); for (let i = 0; i < 6; i++) INST.pluck(midi(76 + k), t + i * 0.045, 0.4, { bright: 0.9 }); INST.pluck(midi(72 + k), t, 0.5); },
      () => play('marimba', [72 + k, 76 + k, 79 + k, 76 + k, 84 + k], 0.06, 0.8),
    ])(),
    coin: (k) => vary('pz-c', [
      () => { const t = now(); INST.bell(midi(91 + k), t, 0.6, { d: 0.6 }); const s = noiseSrc(t, t + 0.1); const bp = filter('bandpass', 4000, 2); const g = env(t, { a: 0.001, peak: 0.15, d: 0.05 }); s.connect(bp).connect(g); send(g, fx, 0.1); },
      () => play('bell', [88 + k, 91 + k, 96 + k], 0.05, 0.5),
    ])(),
    wrong: () => { play('pluck', [62, 61, 60], 0.12, 0.6, { bright: 0.3 }); },
  },
  // snow: sleigh bells and a music box
  snowball: {
    right: (k) => vary('sb-r', [
      () => { jingle(now(), 5); play('glock', [79 + k, 84 + k, 88 + k], 0.07, 0.5); },
      () => { jingle(now(), 3); play('bell', [76 + k, 83 + k], 0.08, 0.6); },
      () => play('glock', [84 + k, 79 + k, 88 + k, 91 + k], 0.06, 0.5),
    ])(),
    coin: (k) => vary('sb-c', [() => jingle(now(), 3, 0.1), () => INST.glock(midi(91 + k), now(), 0.5)])(),
    wrong: () => { const t = now(); const s = noiseSrc(t, t + 0.3); const lp = filter('lowpass', 900); const g = env(t, { a: 0.002, peak: 0.25, d: 0.12 }); s.connect(lp).connect(g); send(g, fx, 0.1); },
    win: () => { jingle(now(), 12, 0.1); play('glock', [72, 76, 79, 84, 88, 91, 96], 0.09, 0.5); },
  },
  // pirates: a minor-key marimba and clinking gold
  treasure: {
    right: (k) => vary('tc-r', [
      () => play('marimba', [69 + k, 72 + k, 76 + k, 81 + k], 0.07, 0.9),
      () => play('marimba', [64 + k, 69 + k, 72 + k], 0.09, 1),
      () => { play('pluck', [57 + k, 64 + k, 69 + k], 0.06, 0.7, { bright: 0.5 }); INST.bell(midi(88 + k), now() + 0.2, 0.5); },
    ])(),
    coin: (k) => { const t = now(); const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) INST.bell(midi(pickOne([88, 91, 93, 96]) + k), t + i * rnd(0.04, 0.08), 0.5, { d: 0.25 }); },
    wrong: () => play('marimba', [57, 56], 0.18, 0.9),
  },
  // a sweet shop: bubbly pops and a music box
  candy: {
    right: (k) => vary('cd-r', [
      () => { const t = now(); [0, 0.06, 0.12].forEach((a, i) => bubble(500 * 2 ** ((k + i * 4) / 12), t + a)); },
      () => play('glock', [84 + k, 88 + k, 91 + k, 96 + k], 0.05, 0.45),
      () => { bubble(700 * 2 ** (k / 12), now()); play('epiano', [72 + k, 76 + k], 0.08, 0.6); },
    ])(),
    coin: (k) => vary('cd-c', [() => bubble(900 * 2 ** (k / 12), now()), () => INST.glock(midi(96 + k), now(), 0.4)])(),
    wrong: () => { const t = now(); sweep('sine', 500, 180, t, 0.25, { gain: 0.2 }); },
  },
  // the race track: engine revs
  grandprix: {
    right: (k) => vary('gp-r', [
      () => { rev(now()); play('pluck', [72 + k, 79 + k], 0.08, 0.6, { bright: 0.8 }); },
      () => { rev(now(), 90, 260, 0.35); },
      () => { play('marimba', [72 + k, 76 + k, 79 + k], 0.05, 0.8); rev(now() + 0.1, 80, 200, 0.3, 0.04); },
    ])(),
    wrong: () => { const t = now(); sweep('sawtooth', 160, 60, t, 0.5, { gain: 0.06, lp: 700 }); },
  },
};
// The quiz itself (no game): a few versions of each, so it never sounds stuck.
const QUIZ = {
  right: [() => SOUNDS.right(), (k) => play('marimba', [67 + k, 72 + k, 76 + k, 79 + k], 0.05, 0.9), (k) => { play('pluck', [72 + k, 76 + k, 79 + k, 84 + k], 0.05, 0.7, { bright: 0.8 }); INST.bell(midi(88 + k), now() + 0.2, 0.5); }],
  coin: [() => SOUNDS.coin(), (k) => play('bell', [84 + k, 91 + k], 0.06, 0.6), (k) => INST.glock(midi(91 + k), now(), 0.5)],
};
let theme = null;
/** Which game's sounds to use (a mode id), or null for the quiz's own. */
export function setSoundTheme(id) { theme = id && THEMES[id] ? id : null; }
export const soundThemes = () => Object.keys(THEMES);
/** For the tests: play one game sound directly (errors are not hidden). */
export function playThemed(id, name, k = 0) { if (!audio()) return false; const f = id ? THEMES[id][name] : QUIZ[name] && vary(`q-${name}`, QUIZ[name]); if (!f) return false; f(k); return true; }

// a little buzz on phones for the moments that matter (Android; iPhones ignore it)
const BUZZ = { right: 35, wrong: [60, 50, 60], win: [30, 40, 30, 40, 90], boom: 70, tagged: [40, 30, 40], checkpoint: 25 };

// Real recorded sound effects (Kenney, CC0 — assets/sfx). Each loads once;
// until it has, the built-in version plays instead.
const RECORDED = ['pick', 'tap', 'join', 'right', 'wrong', 'tick', 'countdown', 'go', 'reveal', 'laser', 'shoot', 'tagged', 'jump', 'land', 'bump', 'boost', 'boom', 'coin', 'checkpoint', 'fall', 'win', 'drum'];
const LEVEL = { pick: 0.5, tap: 0.4, tick: 0.35, land: 0.5, shoot: 0.6, laser: 0.7, join: 0.8, coin: 0.8 };
const clips = {};
let loadingClips = false;
function loadClips() {
  if (loadingClips || !ctx) return;
  loadingClips = true;
  for (const name of RECORDED) {
    fetch(`/assets/sfx/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
      .then((data) => new Promise((ok, no) => ctx.decodeAudioData(data, ok, no)))
      .then((buf) => { clips[name] = buf; }).catch(() => {});
  }
}
// Sounds that change note: a right answer or a coin climbs up the scale when
// you get several in a row, a click picks one of a few friendly notes.
const STEPS = [0, 2, 4, 5, 7, 9, 12];
const CLIMB = { right: 1, coin: 1, checkpoint: 1, boost: 1 };
const NOTES = { pick: [0, 2, 4, 7], tap: [0, 2, 4, 7], join: [0, 4, 7], jump: [-2, 0, 2, 4], land: [-2, 0, 2], bump: [-3, 0, 2], shoot: [-2, 0, 2], laser: [-2, 0, 3], tick: [0, 0, 2], reveal: [0, 5, 7] };
const streak = {};
function pitchOf(name) {
  if (CLIMB[name]) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const st = streak[name] || { n: -1, at: 0 };
    st.n = now - st.at < (name === 'right' ? 9000 : 1500) ? Math.min(st.n + 1, STEPS.length - 1) : 0;
    st.at = now; streak[name] = st;
    return STEPS[st.n];
  }
  const set = NOTES[name];
  return set ? set[Math.floor(Math.random() * set.length)] : 0;
}
function playClip(name) {
  const b = clips[name];
  if (!b) return false;
  const s = ctx.createBufferSource(); s.buffer = b;
  // never exactly the same twice, like a real thing being hit or clicked
  s.playbackRate.value = 2 ** (pitchOf(name) / 12) * (1 + rnd(-0.04, 0.04));
  const g = ctx.createGain(); g.gain.value = (LEVEL[name] ?? 0.9) * rnd(0.9, 1);
  s.connect(g); send(g, fx, name === 'win' || name === 'boom' ? 0.2 : 0.06);
  s.start();
  return true;
}
if (typeof window !== 'undefined') ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (audio()) loadClips(); }, { once: true, passive: true }));

export function sfx(name) {
  if (BUZZ[name] && prefs().vibrate !== false && typeof navigator !== 'undefined' && navigator.vibrate) { try { navigator.vibrate(BUZZ[name]); } catch { /* not allowed yet */ } }
  if (!prefs().sound) return;
  if (!audio()) return;
  loadClips();
  // a game's own sound, or one of a few versions of the quiz's
  const own = theme && THEMES[theme][name];
  if (own) { try { own(pitchOf(name)); return; } catch { /* fall back */ } }
  if (!theme && QUIZ[name] && Math.random() < 0.6) { try { vary(`q-${name}`, QUIZ[name])(pitchOf(name)); return; } catch { /* fall back */ } }
  try { if (playClip(name)) return; } catch { /* fall back */ }
  const fn = SOUNDS[name];
  if (fn) { try { fn(); } catch { /* audio not available */ } }
}

/* ------------------------------------------------------------------ music */

// Calm, beautiful music: famous classical pieces (all hundreds of years old,
// so free for everyone) played on a soft grand piano with a string section
// behind it, in a big warm hall. No drums.
//
//   menu     Satie, Gymnopédie No. 1
//   lobby    Bach, Prelude in C major
//   game     Pachelbel, Canon in D
//   arcade   Beethoven, Ode to Joy (Sky Race and the other arcade games)
//   tense    Bach (Petzold), Minuet in G: the last 30 seconds, lively but sweet
//   victory  Ode to Joy again, bigger, with the strings singing along
//
// Each scene also has a second piece, and they take turns (see PLAYLIST):
// Beethoven's Für Elise, Brahms' Lullaby, Mozart's Twinkle Twinkle and
// Eine kleine Nachtmusik.

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'F#4' → 66 */
function nm(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
/** 'F#5:1 r:.5 E5:.5' → [[66, 1], [null, .5], [64, .5]] */
const tune = (text) => text.trim().split(/\s+/).filter((w) => w !== '|').map((w) => {
  const [n, d = '1'] = w.split(':');
  return [n === 'r' ? null : nm(n), Number(d)];
});
const chord = (text) => text.trim().split(/\s+/).map(nm);

/* the piano: each note is worked out once (partials that ring and fade, a
   soft hammer, two strings a hair apart) and kept, like a real recording */
const pianoNotes = new Map();
function pianoBuf(m) {
  if (pianoNotes.has(m)) return pianoNotes.get(m);
  const sr = ctx.sampleRate;
  const f0 = midi(m);
  const secs = Math.max(1.6, Math.min(4.2, 4.6 - (m - 40) * 0.05));
  const n = Math.floor(sr * secs);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const B = 0.00008 * 2 ** ((m - 60) / 12);           // string stiffness
  const top = Math.min(12, Math.floor((sr * 0.42) / f0));
  for (let k = 1; k <= top; k++) {
    const fk = f0 * k * Math.sqrt(1 + B * k * k);
    const amp = (k === 1 ? 1 : k === 2 ? 0.55 : k === 3 ? 0.3 : 0.5 / (k * k * 0.25)) * (m > 84 ? 1 / k : 1);
    const tau = (secs * 0.42) / (1 + (k - 1) * 0.55) * (m < 48 ? 1.2 : 1);
    for (const det of k <= 3 ? [-0.6, 0.6] : [0]) {
      const w = (2 * Math.PI * fk * 2 ** (det / 1200)) / sr;
      const cw = Math.cos(w); const sw = Math.sin(w);
      let c = Math.cos(Math.random() * 6.28); let si = Math.sin(Math.random() * 6.28);
      const fall = Math.exp(-1 / (tau * sr));
      let a = amp * (k <= 3 ? 0.5 : 1);
      for (let i = 0; i < n; i++) {
        d[i] += a * si;
        const c2 = c * cw - si * sw; si = si * cw + c * sw; c = c2;
        a *= fall;
      }
    }
  }
  // the felt hammer: a tiny soft knock
  let lp = 0;
  const hn = Math.floor(sr * 0.02);
  for (let i = 0; i < hn; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.18; d[i] += lp * 0.25 * (1 - i / hn); }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const att = i < 90 ? i / 90 : 1;
    const tail = i > n - sr * 0.3 ? (n - i) / (sr * 0.3) : 1;
    d[i] *= att * tail;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  const norm = 0.5 / (peak || 1);
  for (let i = 0; i < n; i++) d[i] *= norm;
  pianoNotes.set(m, buf);
  return buf;
}
function piano(m, t, out, v = 0.6, len = 9) {
  const s = ctx.createBufferSource(); s.buffer = pianoBuf(m);
  const g = ctx.createGain();
  // softer notes are also darker, like a real piano
  const lp = filter('lowpass', 1400 + v * 6000, 0.5);
  g.gain.setValueAtTime(v * v * 1.1, t);
  // let go of the key: a gentle damper
  g.gain.setTargetAtTime(0, t + len, 0.25);
  s.connect(lp).connect(g).connect(out);
  s.start(t); s.stop(t + Math.min(len + 1.5, s.buffer.duration));
}

/* the strings: a warm section, bowed in slowly, with a little vibrato */
function bowed(notes, t, dur, out, v = 0.5) {
  const stop = t + dur + 2;
  const lp = filter('lowpass', 1500, 0.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.022 * v, t + Math.min(1.2, dur * 0.4));
  g.gain.setTargetAtTime(0, t + dur, 0.5);
  const vib = osc('sine', 4.6 + rnd(-0.3, 0.3), t, stop); const vg = ctx.createGain(); vg.gain.value = 5; vib.connect(vg);
  for (const n of notes) {
    for (const det of [-7, 0, 7]) {
      const o = osc('sawtooth', midi(n), t, stop); o.detune.value = det + rnd(-2, 2); vg.connect(o.detune); o.connect(lp);
    }
  }
  lp.connect(g).connect(out);
}

// chord voicings: the first note is the bass, the rest are on top
const V = {
  Gmaj7: 'G2 B3 D4 F#4', Dmaj7: 'D2 A3 C#4 F#4',
  D: 'D2 A3 D4 F#4', A: 'A1 A3 C#4 E4', A7: 'A1 G3 C#4 E4', Bm: 'B1 B3 D4 F#4', Fsm: 'F#2 A3 C#4 F#4', G: 'G2 B3 D4 G4',
  Gm: 'G2 B3 D4', Cm: 'C3 C4 E4 G4', Dm7: 'D3 C4 D4 F#4', Gw: 'G2 B3 D4 G4',
  C: 'C3 G3 C4 E4', F: 'F2 A3 C4 F4', G7: 'G2 F3 B3 D4', Am: 'A2 A3 C4 E4', E7: 'E2 G#3 B3 D4', D7: 'D2 A3 C4 F#4',
};
const bars = (list) => list.map((b) => (Array.isArray(b) ? b : [b]).map((c) => chord(V[c] || c)));

const TRACKS = {
  menu: {
    bpm: 74, beats: 3, style: 'gymno', strings: 0.5,
    bars: bars(Array.from({ length: 20 }, (_, i) => (i % 2 ? 'Dmaj7' : 'Gmaj7'))),
    melody: tune(`r:12
      r:1 F#5:1 A5:1 G5:1 F#5:1 C#5:1 B4:1 C#5:1 D5:1 A4:3 F#4:12
      r:1 F#5:1 A5:1 G5:1 F#5:1 C#5:1 B4:1 C#5:1 D5:1 A4:3 F#4:12`),
  },
  lobby: {
    bpm: 62, beats: 4, style: 'prelude', strings: 0.35,
    bars: bars(['C4 E4 G4 C5 E5', 'C4 D4 A4 D5 F5', 'B3 D4 G4 D5 F5', 'C4 E4 G4 C5 E5', 'C4 E4 A4 E5 A5', 'C4 D4 F#4 A4 D5', 'B3 D4 G4 D5 G5',
      'B3 C4 E4 G4 C5', 'A3 C4 E4 G4 C5', 'D3 A3 D4 F#4 C5', 'G3 B3 D4 G4 B4', 'G3 Bb3 E4 G4 C#5', 'F3 A3 D4 A4 D5', 'F3 Ab3 D4 F4 B4',
      'E3 G3 C4 G4 C5', 'E3 F3 A3 C4 F4', 'D3 F3 A3 C4 F4', 'G2 D3 G3 B3 F4', 'C3 E3 G3 C4 E4']),
  },
  game: {
    bpm: 70, beats: 4, style: 'canon', strings: 0.6,
    bars: bars(Array.from({ length: 3 }, () => [['D', 'A'], ['Bm', 'Fsm'], ['G', 'D'], ['G', 'A']]).flat()),
    melody: tune(`F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2
      D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5
      F#5:1 D5:.5 E5:.5 F#5:1 D5:.5 E5:.5 F#5:.5 A4:.5 B4:.5 C#5:.5 D5:.5 E5:.5 F#5:.5 G5:.5
      D5:1 B4:.5 C#5:.5 D5:1 D4:.5 E4:.5 F#4:.5 G4:.5 F#4:.5 E4:.5 F#4:.5 D5:.5 C#5:.5 D5:.5`),
  },
  arcade: {
    bpm: 92, beats: 4, style: 'alberti', strings: 0.45,
    bars: bars(['D', 'A', 'D', 'A', 'D', 'A', 'D', ['A', 'D'], 'A', 'D', 'A', ['D', 'A7'], 'D', 'A', 'D', ['A', 'D']]),
    melody: tune(`F#5 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 F#5:1.5 E5:.5 E5:2
      F#5 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 E5:1.5 D5:.5 D5:2
      E5 E5 F#5 D5 E5 F#5:.5 G5:.5 F#5 D5 E5 F#5:.5 G5:.5 F#5 E5 D5 E5 A4:2
      F#5 F#5 G5 A5 A5 G5 F#5 E5 D5 D5 E5 F#5 E5:1.5 D5:.5 D5:2`),
  },
  tense: {
    bpm: 120, beats: 3, style: 'waltz', strings: 0.3,
    bars: bars(['Gw', 'Gw', 'Cm', 'Gw', 'Cm', 'Gw', 'Dm7', 'Dm7', 'Gw', 'Gw', 'Cm', 'Gw', 'Cm', 'Gw', 'Dm7', 'Gw']),
    melody: tune(`D5 G4:.5 A4:.5 B4:.5 C5:.5 D5 G4 G4 E5 C5:.5 D5:.5 E5:.5 F#5:.5 G5 G4 G4
      C5 D5:.5 C5:.5 B4:.5 A4:.5 B4 C5:.5 B4:.5 A4:.5 G4:.5 F#4 G4:.5 A4:.5 B4:.5 G4:.5 A4:3
      D5 G4:.5 A4:.5 B4:.5 C5:.5 D5 G4 G4 E5 C5:.5 D5:.5 E5:.5 F#5:.5 G5 G4 G4
      C5 D5:.5 C5:.5 B4:.5 A4:.5 B4 C5:.5 B4:.5 A4:.5 G4:.5 A4 B4:.5 A4:.5 G4:.5 F#4:.5 G4:3`),
  },
  // Beethoven, Für Elise
  elise: {
    bpm: 112, beats: 3, style: 'bass', strings: 0.25,
    bars: bars(['Am', 'Am', 'Am', 'E7', 'Am', 'Am', 'Am', 'E7', 'Am']),
    melody: tune(`r:2 E5:.5 D#5:.5
      E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5  A4:1 r:.5 C4:.5 E4:.5 A4:.5  B4:1 r:.5 E4:.5 G#4:.5 B4:.5  C5:1 r:.5 E4:.5 E5:.5 D#5:.5
      E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5  A4:1 r:.5 C4:.5 E4:.5 A4:.5  B4:1 r:.5 E4:.5 C5:.5 B4:.5  A4:3`),
  },
  // Brahms, Lullaby
  lullaby: {
    bpm: 84, beats: 3, style: 'waltz', strings: 0.5,
    bars: bars(['C', 'C', 'C', 'F', 'C', 'G7', 'G7', 'G7', 'C']),
    melody: tune(`r:2 E5:.5 E5:.5
      G5:2 E5:.5 E5:.5  G5:2 E5:.5 G5:.5  C6:1 B5:1.5 A5:.5  A5:1 G5:1 D5:.5 E5:.5
      F5:1 D5:1 D5:.5 E5:.5  F5:2 D5:.5 F5:.5  B5:.5 A5:.5 G5:1 B5:1  C6:3`),
  },
  // Mozart, Twinkle Twinkle (his variations)
  twinkle: {
    bpm: 80, beats: 4, style: 'canon', strings: 0.5,
    bars: bars(['C', ['F', 'C'], ['F', 'C'], ['G7', 'C'], ['C', 'F'], ['C', 'G7'], ['C', 'F'], ['C', 'G7'], 'C', ['F', 'C'], ['F', 'C'], ['G7', 'C']]),
    melody: tune(`C5 C5 G5 G5 A5 A5 G5:2 F5 F5 E5 E5 D5 D5 C5:2
      G5 G5 F5 F5 E5 E5 D5:2 G5 G5 F5 F5 E5 E5 D5:2
      C5 C5 G5 G5 A5 A5 G5:2 F5 F5 E5 E5 D5 D5 C5:2`),
  },
  // Mozart, Eine kleine Nachtmusik
  nacht: {
    bpm: 100, beats: 4, style: 'alberti', strings: 0.4,
    bars: bars(['G', 'G', 'D7', 'D7', 'G', 'G', 'D7', ['D7', 'G']]),
    melody: tune(`G5:1 r:.5 D5:.5 G5:1 r:.5 D5:.5  G5:.5 D5:.5 G5:.5 B5:.5 D6:2  C6:1 r:.5 A5:.5 C6:1 r:.5 A5:.5  C6:.5 A5:.5 F#5:.5 A5:.5 D5:2
      G5:1 r:.5 D5:.5 G5:1 r:.5 D5:.5  G5:.5 D5:.5 G5:.5 B5:.5 D6:2  C6:1 r:.5 A5:.5 C6:1 r:.5 A5:.5  C6:.5 A5:.5 F#5:.5 A5:.5 G5:2`),
  },
};
// the podium: Ode to Joy, a fourth higher and brighter, strings singing too
TRACKS.victory = { ...TRACKS.arcade, bpm: 108, up: 5, strings: 1, sing: true };
TRACKS.cheer = { ...TRACKS.twinkle, bpm: 100, up: 2, strings: 1, sing: true };
TRACKS.quick = { ...TRACKS.nacht, bpm: 126, strings: 0.3 };
// every scene has a few pieces that take turns, so it is never the same tune
const PLAYLIST = {
  menu: ['menu', 'elise'],
  lobby: ['lobby', 'lullaby'],
  game: ['game', 'twinkle'],
  arcade: ['arcade', 'nacht'],
  tense: ['tense', 'quick'],
  victory: ['victory', 'cheer'],
};
PLAYLIST.space = PLAYLIST.arcade;

/** Everything one loop of a piece plays, in beats from its start. */
function score(s) {
  if (s.events) return s;
  const ev = [];
  const up = s.up || 0;
  s.bars.forEach((chords, b) => {
    const t0 = b * s.beats;
    const span = s.beats / chords.length;
    chords.forEach((c, k) => {
      const t = t0 + k * span;
      const [bass, ...top] = c.map((n) => n + up);
      if (s.strings) ev.push({ t, kind: 'strings', notes: top, dur: span, v: s.strings });
      if (s.style === 'gymno') {
        ev.push({ t, kind: 'piano', n: bass, v: 0.55, len: 1 });
        ev.push(...top.map((n, i) => ({ t: t + 1 + i * 0.01, kind: 'piano', n, v: 0.42, len: 2 })));
      } else if (s.style === 'prelude') {
        const all = [bass, ...top];
        const pat = [0, 1, 2, 3, 4, 2, 3, 4];
        for (let i = 0; i < 16; i++) ev.push({ t: t + i * 0.25, kind: 'piano', n: all[pat[i % 8]], v: i % 8 === 0 ? 0.6 : 0.46, len: i % 8 < 2 ? 2 : 0.5 });
      } else if (s.style === 'canon') {
        ev.push({ t, kind: 'piano', n: bass, v: 0.6, len: span });
        const arp = [top[0], top[1], top[2], top[1]];
        for (let i = 0; i < span * 2; i++) ev.push({ t: t + i * 0.5, kind: 'piano', n: arp[i % 4], v: 0.36, len: 0.6 });
      } else if (s.style === 'alberti') {
        ev.push({ t, kind: 'piano', n: bass, v: 0.55, len: span });
        const arp = [top[0], top[2], top[1], top[2]];
        for (let i = 0; i < span * 2; i++) ev.push({ t: t + i * 0.5, kind: 'piano', n: arp[i % 4], v: 0.32, len: 0.5 });
      } else if (s.style === 'bass') {
        ev.push({ t, kind: 'piano', n: bass, v: 0.42, len: span });
      } else if (s.style === 'waltz') {
        ev.push({ t, kind: 'piano', n: bass, v: 0.55, len: 1 });
        for (const beat of [1, 2]) ev.push(...top.map((n, i) => ({ t: t + beat + i * 0.008, kind: 'piano', n, v: 0.3, len: 0.6 })));
      }
    });
  });
  let t = 0;
  for (const [n, d] of s.melody || []) {
    if (n !== null) {
      ev.push({ t, kind: 'piano', n: n + up, v: 0.72, len: d * 1.05, lead: true });
      if (s.sing) ev.push({ t, kind: 'strings', notes: [n + up], dur: d, v: 1.6 });
    }
    t += d;
  }
  ev.sort((a, b) => a.t - b.t);
  s.events = ev;
  s.length = s.bars.length * s.beats;
  if (s.melody && Math.abs(t - s.length) > 0.01) console.warn(`music: the tune is ${t} beats but the chords are ${s.length}`);
  s.notes = [...new Set(ev.filter((e) => e.kind === 'piano').map((e) => e.n))];
  return s;
}

let music = null;

export function playMusic(scene = 'lobby') {
  if (!prefs().music) { stopMusic(); return; }
  if (music && music.scene === scene) return;
  stopMusic();
  const c = audio();
  if (!c) return;
  const list = (PLAYLIST[scene] || PLAYLIST.lobby).map((k) => score(TRACKS[k]));
  let pick = Math.floor(Math.random() * list.length);
  let s = list[pick];
  const bus = c.createGain();
  bus.gain.value = 0.0001;
  bus.gain.exponentialRampToValueAtTime(0.46, c.currentTime + 2);
  bus.connect(master);
  // a big, soft hall around everything
  const hall = c.createGain(); hall.gain.value = 0.55; bus.connect(hall).connect(room);
  let beat = 60 / s.bpm;
  const me = { scene, bus, timer: 0 };
  music = me;
  // work out the piano notes first, a few at a time, so nothing stutters
  const todo = [...new Set(list.flatMap((x) => x.notes))].filter((n) => !pianoNotes.has(n));
  const warm = () => {
    if (music !== me) return;
    const t0 = performance.now();
    while (todo.length && performance.now() - t0 < 12) pianoBuf(todo.shift());
    if (todo.length) { setTimeout(warm, 0); return; }
    begin();
  };
  function begin() {
    let i = 0;
    let loopAt = c.currentTime + 0.2;
    let played = 0;
    me.timer = setInterval(() => {
      if (!prefs().music) { stopMusic(); return; }
      const until = c.currentTime + 0.6;
      for (;;) {
        if (i >= s.events.length) {
          // the next piece starts right where this one ends
          loopAt += s.length * beat; i = 0; played += s.length * beat;
          // short pieces play twice before the next one has its turn
          if (played >= 24) { played = 0; pick = (pick + 1) % list.length; s = list[pick]; beat = 60 / s.bpm; }
        }
        const e = s.events[i];
        const t = loopAt + e.t * beat;
        if (t > until) break;
        // played by a person: a little looser, a little softer or louder
        const when = t + (e.lead ? rnd(0, 0.012) : rnd(-0.004, 0.008));
        if (e.kind === 'piano') piano(e.n, when, bus, e.v * rnd(0.9, 1.05), e.len * beat);
        else bowed(e.notes, t, e.dur * beat, bus, e.v);
        i += 1;
      }
    }, 120);
  }
  warm();
}

export function stopMusic() {
  if (!music) return;
  clearInterval(music.timer);
  const { bus } = music;
  try {
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), ctx.currentTime);
    bus.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    setTimeout(() => bus.disconnect(), 800);
  } catch { /* already gone */ }
  music = null;
}

/* -------------------------------------------------------------- wild rails */

// Wild Rails has its own sounds, all made here: guns, zombies, the train.
// Each call adds a little randomness so no two shots sound the same.
function boom(t, { freq = 900, q = 0.8, gain = 0.5, d = 0.18, thump = 90, tg = 0.5 } = {}) {
  const stop = t + d * 3 + 0.1;
  const n = noiseSrc(t, stop);
  const g = env(t, { a: 0.001, peak: gain, d });
  n.connect(filter('lowpass', freq * rnd(0.85, 1.15), q)).connect(g); send(g, fx, 0.25);
  const o = osc('sine', thump * rnd(0.9, 1.1), t, t + 0.4);
  o.frequency.exponentialRampToValueAtTime(thump * 0.4, t + 0.25);
  const og = env(t, { a: 0.001, peak: tg, d: 0.12 }); o.connect(og); send(og, fx, 0.1);
}
const WILD = {
  revolver: (t) => { boom(t, { freq: 2600, gain: 0.42, d: 0.12, thump: 120, tg: 0.45 }); },
  shotgun: (t) => { boom(t, { freq: 1300, gain: 0.6, d: 0.28, thump: 70, tg: 0.7 }); boom(t + 0.02, { freq: 3200, gain: 0.2, d: 0.08, thump: 60, tg: 0 }); },
  rifle: (t) => { boom(t, { freq: 4200, q: 1.4, gain: 0.5, d: 0.2, thump: 140, tg: 0.5 }); },
  swing: (t) => {
    const n = noiseSrc(t, t + 0.3); const f = filter('bandpass', 600, 2);
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.15);
    const g = env(t, { a: 0.03, peak: 0.25, d: 0.08 }); n.connect(f).connect(g); send(g, fx, 0.1);
  },
  hit: (t) => { boom(t, { freq: 500, gain: 0.35, d: 0.06, thump: 160, tg: 0.3 }); },
  click: (t) => INST.wood(1800, t, 0.6),
  reload: (t) => { INST.wood(1300, t, 0.5); INST.wood(900, t + 0.12, 0.6); INST.wood(1500, t + 0.3, 0.7); },
  groan: (t) => {
    const f0 = rnd(70, 110); const stop = t + 1.3;
    const o = osc('sawtooth', f0, t, stop); o.frequency.linearRampToValueAtTime(f0 * rnd(0.6, 0.8), t + 1.1);
    const lp = filter('bandpass', rnd(350, 600), 3);
    const g = env(t, { a: 0.15, peak: 0.12, d: 0.5, s: 0.6, hold: 0.6, r: 0.4 });
    o.connect(lp).connect(g); send(g, fx, 0.35);
  },
  howl: (t) => {
    const stop = t + 2.4;
    for (const [m, v] of [[1, 0.1], [2.01, 0.04], [3.02, 0.02]]) {
      const o = osc('sawtooth', 180 * m, t, stop);
      o.frequency.setValueAtTime(180 * m, t); o.frequency.linearRampToValueAtTime(420 * m, t + 0.6);
      o.frequency.setValueAtTime(420 * m, t + 1.4); o.frequency.linearRampToValueAtTime(260 * m, t + 2.2);
      const f = filter('bandpass', 900, 2); f.frequency.linearRampToValueAtTime(1500, t + 0.6);
      const g = env(t, { a: 0.25, peak: v, d: 0.6, s: 0.85, hold: 1.5, r: 0.5 }); o.connect(f).connect(g); send(g, fx, 0.6);
    }
  },
  die: (t) => {
    const o = osc('sawtooth', 140, t, t + 0.7); o.frequency.exponentialRampToValueAtTime(40, t + 0.6);
    const g = env(t, { a: 0.01, peak: 0.16, d: 0.3 }); o.connect(filter('lowpass', 700)).connect(g); send(g, fx, 0.3);
  },
  hurt: (t) => { boom(t, { freq: 300, gain: 0.3, d: 0.1, thump: 60, tg: 0.5 }); },
  loot: (t) => { INST.glock(midi(76), t, 0.8); INST.glock(midi(83), t + 0.08, 0.7); },
  cash: (t) => { INST.glock(midi(84), t, 0.7); INST.glock(midi(88), t + 0.06, 0.7); INST.bell(midi(91), t + 0.12, 0.5); },
  coal: (t) => { boom(t, { freq: 700, gain: 0.3, d: 0.15, thump: 80, tg: 0.2 }); },
  door: (t) => { INST.wood(220, t, 1); INST.wood(180, t + 0.1, 0.8); },
  whistle: (t) => {
    for (const [f, v] of [[midi(70), 0.07], [midi(74), 0.06], [midi(77), 0.05]]) {
      const stop = t + 1.6; const o = osc('sine', f * 0.97, t, stop); o.frequency.linearRampToValueAtTime(f, t + 0.15);
      const g = env(t, { a: 0.08, peak: v, d: 0.5, s: 0.9, hold: 1.0, r: 0.3 }); o.connect(g); send(g, fx, 0.5);
    }
    const n = noiseSrc(t, t + 1.6); const g = env(t, { a: 0.05, peak: 0.05, d: 0.5, s: 0.8, hold: 1, r: 0.3 });
    n.connect(filter('bandpass', 2400, 1)).connect(g); send(g, fx, 0.4);
  },
  chug: (t) => { const n = noiseSrc(t, t + 0.3); const g = env(t, { a: 0.005, peak: 0.12, d: 0.09 }); n.connect(filter('lowpass', 450)).connect(g); send(g, fx, 0.05); },
  bell: (t) => { INST.bell(midi(67), t, 1); INST.bell(midi(67), t + 0.7, 0.8); },
  thunder: (t) => {
    const n = noiseSrc(t, t + 3); const g = env(t, { a: 0.02, peak: 0.55, d: 1.6 });
    const lp = filter('lowpass', 900); lp.frequency.setValueAtTime(1600, t); lp.frequency.exponentialRampToValueAtTime(120, t + 2);
    n.connect(lp).connect(g); send(g, fx, 0.5);
  },
  sting: (t) => {
    for (const [n, d] of [[38, 0], [45, 0], [50, 0.02], [53, 0.04]]) {
      const o = osc('sawtooth', midi(n), t + d, t + 3); const g = env(t + d, { a: 0.02, peak: 0.07, d: 1.2 });
      o.connect(filter('lowpass', 1400)).connect(g); send(g, fx, 0.6);
    }
    boom(t, { freq: 200, gain: 0.5, d: 0.6, thump: 45, tg: 0.8 });
  },
  win: (t) => { [72, 76, 79, 84].forEach((n, i) => INST.bell(midi(n), t + i * 0.14, 0.9)); },
};

/** A Wild Rails sound by name (respects the sound setting). */
export function wildSfx(name, delay = 0) {
  if (!prefs().sound) return;
  const fn = WILD[name];
  if (!fn || !audio()) return;
  try { fn(now() + delay); } catch { /* audio not available */ }
}
export const wildSounds = () => Object.keys(WILD);
