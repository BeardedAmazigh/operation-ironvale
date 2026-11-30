/**
 * Sound recipes, rendered once into AudioBuffers with OfflineAudioContext (no audio files, nothing to
 * download). Playback is then a cheap buffer source per event. Every recipe is a function of a few numbers
 * (calibre, size, surface...), so each gun, impact and ambience gets its own sound from the game data.
 */
const SR_HI = 32000, SR_LO = 22050, SR_DULL = 16000;   // dull sounds (far reports, ambience) need no treble

function make(dur, sr, ch = 1) {
  const ctx = new OfflineAudioContext(ch, Math.ceil(dur * sr), sr);
  const nb = ctx.createBuffer(1, sr * 2, sr), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const out = ctx.createGain(); out.connect(ctx.destination);
  const R = {
    ctx, out,
    /** Filtered noise burst: filter sweeps f0 -> f1, attack then exponential decay. */
    noise({ t = 0, dur: d0 = 0.2, gain = 0.5, type = 'lowpass', f0 = 1000, f1 = null, q = 0.7, attack = 0.002, to = out, curve = 'exp' }) {
      const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
      if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + d0);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack);
      if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + d0); else g.gain.linearRampToValueAtTime(0, t + d0);
      s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 1.5); s.stop(t + d0 + 0.02);
      return g;
    },
    /** Oscillator with a pitch sweep and an exponential decay. */
    tone({ t = 0, dur: d0 = 0.3, gain = 0.5, type = 'sine', f0 = 100, f1 = null, attack = 0.003, to = out }) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d0);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + d0);
      o.connect(g).connect(to); o.start(t); o.stop(t + d0 + 0.02);
    },
    /** Metallic ring: inharmonic partials (struck plate / breech / bell). */
    metal({ t = 0, dur: d0 = 0.4, gain = 0.3, f = 800, partials = [1, 2.76, 5.4, 8.93], to = out }) {
      partials.forEach((k, i) => R.tone({ t, dur: d0 / (1 + i * 0.6), gain: gain / (1 + i * 0.7), type: 'sine', f0: f * k * (1 + (Math.random() - 0.5) * 0.02), to }));
      R.noise({ t, dur: 0.03, gain: gain * 0.8, type: 'bandpass', f0: f * 3, q: 2, to });
    },
  };
  return R;
}
/** Render and normalise to a fixed peak, so loudness is set only by the play gain. */
const render = async (R, peak = 0.9) => {
  const b = await R.ctx.startRendering();
  let m = 0;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); }
  if (m > 0) for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c), k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; }
  return b;
};
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- weapons
/**
 * A gun report from its calibre (mm). Four layers: the muzzle crack (short, high, bigger guns duller), the
 * blast body (filtered noise falling in pitch), the low thump (sub sine) and the breech/recoil mechanics;
 * the room tail comes from the map's reverb at play time. far: the same shot heard from far away (no crack,
 * dull, longer rolling boom).
 */
export async function gun(cal, { far = false, howitzer = false } = {}) {
  const k = Math.min(1, Math.max(0, (cal - 30) / 170));            // 0: 30 mm ... 1: 200 mm
  const dur = far ? 1.6 + k * 1.4 : 0.9 + k * 0.9 + (howitzer ? 0.5 : 0);
  const R = make(dur, far ? SR_DULL : SR_HI);
  if (!far) {
    R.noise({ dur: 0.012 + k * 0.03, gain: 0.9 - k * 0.3, type: 'highpass', f0: 4200 - k * 2600, attack: 0.0008 });                   // crack
    R.noise({ dur: 0.18 + k * 0.5, gain: 0.9, type: 'lowpass', f0: 9000 - k * 6500, f1: 520 - k * 380, q: 0.9, attack: 0.001 });       // blast body
    R.tone({ dur: 0.14 + k * 0.45, gain: 0.55 + k * 0.6, f0: 150 - k * 105, f1: 42 - k * 18, attack: 0.002 });                       // thump
    R.tone({ t: 0.01, dur: 0.1 + k * 0.25, gain: 0.25 + k * 0.3, type: 'triangle', f0: 95 - k * 50, f1: 30, attack: 0.004 });
    // breech / recoil mechanics, heavier and later on big guns
    R.metal({ t: 0.07 + k * 0.06, dur: 0.12 + k * 0.12, gain: 0.09, f: 900 - k * 500 });
    R.noise({ t: 0.06 + k * 0.05, dur: 0.07, gain: 0.12, type: 'bandpass', f0: 1800 - k * 900, q: 3 });
    if (howitzer) { // long rolling boom of a big howitzer charge
      R.noise({ t: 0.08, dur: dur - 0.1, gain: 0.45, type: 'lowpass', f0: 380, f1: 60, attack: 0.05 });
      R.tone({ t: 0.03, dur: 0.9, gain: 0.5, f0: 55, f1: 22, attack: 0.01 });
    }
  } else {
    R.noise({ dur: 0.45 + k * 0.6, gain: 0.8, type: 'lowpass', f0: 1100 - k * 600, f1: 90, attack: 0.008 });
    R.tone({ dur: 0.5 + k * 0.7, gain: 0.6 + k * 0.4, f0: 75 - k * 35, f1: 24, attack: 0.01 });
    R.noise({ t: 0.25 + k * 0.2, dur: dur - 0.4 - k * 0.2, gain: 0.35, type: 'lowpass', f0: 420, f1: 60, attack: 0.15 });     // rolling echo off the terrain
  }
  return render(R);
}
/** One autocannon round: a sharp crack and a light thump; two barrels sound a little different. */
export async function autocannon(barrel) {
  const R = make(0.32, SR_HI), f = barrel ? 1.06 : 0.95;
  R.noise({ dur: 0.01, gain: 0.85, type: 'highpass', f0: 4800 * f, attack: 0.0006 });
  R.noise({ dur: 0.13, gain: 0.7, type: 'lowpass', f0: 7000 * f, f1: 700, attack: 0.0008 });
  R.tone({ dur: 0.1, gain: 0.45, f0: 210 * f, f1: 80 });
  R.metal({ t: 0.03, dur: 0.06, gain: 0.05, f: 2100 * f });
  return render(R);
}
/** Spent cases tinkling on the deck. */
export async function casings() {
  const R = make(0.6, SR_HI);
  for (let i = 0; i < 3; i++) R.metal({ t: 0.05 + i * rnd(0.08, 0.14), dur: 0.12, gain: 0.05, f: rnd(2600, 3600), partials: [1, 2.3, 4.1] });
  return render(R);
}
/** Autoloader rammer: the next shell slammed home (light: Sparv's small rounds). */
export async function rammer(light = false) {
  const R = make(0.55, SR_LO), f = light ? 1.5 : 1;
  R.noise({ dur: 0.18, gain: 0.25, type: 'bandpass', f0: 600 * f, f1: 1300 * f, q: 2, attack: 0.02, curve: 'lin' });        // shell sliding
  R.metal({ t: 0.18, dur: 0.22, gain: 0.22, f: 420 * f });                                                                     // seated
  R.noise({ t: 0.18, dur: 0.12, gain: 0.35, type: 'lowpass', f0: 900 * f, f1: 200 });
  R.metal({ t: 0.32, dur: 0.12, gain: 0.12, f: 1300 * f, partials: [1, 2.1, 3.7] });                                       // breech closes
  return render(R);
}
/** Magazine reload: the clip drum turning, a rack of clicks and a heavy slam (about 1.3 s, ends on the slam). */
export async function magLoad() {
  const R = make(1.5, SR_LO);
  R.noise({ dur: 0.5, gain: 0.18, type: 'bandpass', f0: 500, f1: 900, q: 3, attack: 0.05, curve: 'lin' });
  for (let i = 0; i < 6; i++) R.metal({ t: 0.45 + i * 0.09, dur: 0.06, gain: 0.08, f: 1500 + i * 60, partials: [1, 2.4] });
  R.metal({ t: 1.15, dur: 0.3, gain: 0.3, f: 300 });
  R.noise({ t: 1.15, dur: 0.18, gain: 0.4, type: 'lowpass', f0: 800, f1: 150 });
  return render(R);
}
/** Cannon breech closing on a fresh shell (the end of a single-shot reload). */
export async function breech(cal) {
  const k = Math.min(1, Math.max(0, (cal - 60) / 110)), R = make(0.45, SR_LO);
  R.noise({ dur: 0.06, gain: 0.25, type: 'bandpass', f0: 1600 - k * 600, q: 2 });
  R.metal({ t: 0.05, dur: 0.25, gain: 0.2, f: 700 - k * 300 });
  R.tone({ t: 0.05, dur: 0.12, gain: 0.2, f0: 120 - k * 40, f1: 60 });
  return render(R);
}
/** Autocannon magazine change: catch, new box, charging handle. */
export async function acReload() {
  const R = make(1.0, SR_LO);
  R.metal({ dur: 0.1, gain: 0.12, f: 1800, partials: [1, 2.2] });
  R.noise({ t: 0.25, dur: 0.18, gain: 0.25, type: 'lowpass', f0: 900, f1: 300 });
  R.metal({ t: 0.6, dur: 0.15, gain: 0.18, f: 1100 });
  R.noise({ t: 0.6, dur: 0.12, gain: 0.3, type: 'bandpass', f0: 2400, q: 1.5 });
  return render(R);
}

// ---------------------------------------------------------------- impacts and explosions
/** Shell hitting armour without getting through: a struck bell, deeper on thick plates. */
export async function clang(thick) {
  const k = Math.min(1, thick / 250), R = make(1.0, SR_HI);
  R.noise({ dur: 0.05, gain: 0.8, type: 'highpass', f0: 2500, attack: 0.0006 });
  R.metal({ dur: 0.8 - k * 0.2, gain: 0.45, f: 640 - k * 330, partials: [1, 2.32, 4.25, 6.63, 9.1] });
  R.tone({ dur: 0.25, gain: 0.35, f0: 160 - k * 60, f1: 70 });
  return render(R);
}
/** Penetration: a dull punch through the plate and a crash of things inside. */
export async function penetrate() {
  const R = make(1.1, SR_LO);
  R.noise({ dur: 0.08, gain: 0.7, type: 'bandpass', f0: 1500, q: 1 });
  R.tone({ dur: 0.35, gain: 0.7, f0: 110, f1: 45 });
  R.noise({ t: 0.03, dur: 0.5, gain: 0.6, type: 'lowpass', f0: 1200, f1: 180 });
  for (let i = 0; i < 4; i++) R.metal({ t: 0.1 + i * rnd(0.06, 0.12), dur: 0.15, gain: 0.07, f: rnd(700, 1600), partials: [1, 2.6, 4.4] });
  return render(R);
}
/** Ricochet: a whining skid off the plate (pitch and length vary per variant). */
export async function ricochet(v) {
  const R = make(0.9, SR_HI), f = [1, 1.25, 0.82][v % 3];
  R.noise({ dur: 0.04, gain: 0.6, type: 'highpass', f0: 3000 });
  R.metal({ dur: 0.18, gain: 0.18, f: 900 * f });
  R.tone({ t: 0.02, dur: 0.55 + v * 0.1, gain: 0.22, f0: 3400 * f, f1: 600 * f, attack: 0.01 });
  R.tone({ t: 0.03, dur: 0.45, gain: 0.1, type: 'triangle', f0: 2300 * f, f1: 450 * f, attack: 0.02 });
  return render(R);
}
/** Track knocked off: links clattering, a heavy drop. */
export async function trackBreak() {
  const R = make(1.0, SR_LO);
  for (let i = 0; i < 7; i++) R.metal({ t: i * rnd(0.05, 0.1), dur: 0.1, gain: 0.12, f: rnd(500, 1100), partials: [1, 2.2, 3.9] });
  R.noise({ t: 0.35, dur: 0.3, gain: 0.4, type: 'lowpass', f0: 600, f1: 120 });
  return render(R);
}
/** Shell into the ground, per surface: 0 dirt, 1 sand, 2 rock, 3 snow, 4 water, 5 wood/building. */
export async function groundHit(surf) {
  const R = make(0.9, SR_LO);
  if (surf === 4) { R.noise({ dur: 0.7, gain: 0.55, type: 'bandpass', f0: 1400, f1: 500, q: 0.8, attack: 0.01 }); R.tone({ dur: 0.2, gain: 0.3, f0: 90, f1: 40 }); for (let i = 0; i < 6; i++) R.tone({ t: 0.25 + i * 0.07, dur: 0.06, gain: 0.05, f0: rnd(900, 1800), f1: rnd(1800, 2600) }); }
  else if (surf === 3) { R.noise({ dur: 0.35, gain: 0.5, type: 'lowpass', f0: 1800, f1: 250 }); R.tone({ dur: 0.22, gain: 0.35, f0: 80, f1: 40 }); }
  else if (surf === 2) { R.noise({ dur: 0.06, gain: 0.7, type: 'highpass', f0: 2200 }); R.noise({ dur: 0.5, gain: 0.5, type: 'lowpass', f0: 2200, f1: 220 }); for (let i = 0; i < 5; i++) R.noise({ t: 0.15 + i * rnd(0.05, 0.1), dur: 0.04, gain: 0.12, type: 'bandpass', f0: rnd(1500, 3500), q: 4 }); }
  else if (surf === 5) { R.noise({ dur: 0.08, gain: 0.6, type: 'bandpass', f0: 1100, q: 1.5 }); R.noise({ t: 0.04, dur: 0.6, gain: 0.45, type: 'lowpass', f0: 1500, f1: 200 }); for (let i = 0; i < 5; i++) R.noise({ t: 0.1 + i * 0.08, dur: 0.05, gain: 0.1, type: 'bandpass', f0: rnd(600, 1400), q: 5 }); }
  else { R.noise({ dur: 0.55, gain: 0.55, type: 'lowpass', f0: surf === 1 ? 1300 : 900, f1: 120 }); R.tone({ dur: 0.3, gain: 0.45, f0: 85, f1: 35 }); if (surf === 1) R.noise({ t: 0.1, dur: 0.6, gain: 0.15, type: 'highpass', f0: 3000, attack: 0.1 }); }
  return render(R);
}
/** HE / tank explosion: size 0.5 (small shell) ... 2.2 (big artillery). far: the dull version. */
export async function explosion(size, far = false) {
  const k = Math.min(1, size / 2.2), dur = far ? 2.4 : 1.4 + k * 1.6, R = make(dur, far ? SR_DULL : SR_LO);
  if (!far) R.noise({ dur: 0.03, gain: 0.8, type: 'highpass', f0: 2500 - k * 1200, attack: 0.001 });
  R.noise({ dur: dur * 0.8, gain: 1, type: 'lowpass', f0: far ? 700 : 3500 - k * 2200, f1: 70, attack: 0.004 });
  R.tone({ dur: 0.5 + k * 0.9, gain: 0.8 + k * 0.4, f0: 70 - k * 30, f1: 20, attack: 0.006 });
  R.noise({ t: 0.15, dur: dur - 0.2, gain: 0.4, type: 'lowpass', f0: 380, f1: 50, attack: 0.2 });                         // rumble
  if (!far && k > 0.4) for (let i = 0; i < 10; i++) R.noise({ t: 0.5 + Math.random() * (dur - 0.7), dur: 0.05, gain: 0.08, type: 'bandpass', f0: rnd(800, 3000), q: 3 });   // falling debris
  return render(R);
}
/** Ammunition cooking off inside a wreck: irregular pops and a whoosh. */
export async function cookoff() {
  const R = make(2.6, SR_LO);
  for (let i = 0; i < 9; i++) { const t = Math.random() * 2.2; R.noise({ t, dur: 0.12, gain: rnd(0.3, 0.7), type: 'lowpass', f0: rnd(1200, 2500), f1: 200 }); R.tone({ t, dur: 0.1, gain: 0.25, f0: rnd(90, 140), f1: 50 }); }
  R.noise({ t: 0.3, dur: 1.8, gain: 0.25, type: 'bandpass', f0: 600, f1: 300, q: 0.6, attack: 0.4 });
  return render(R);
}
/** Supersonic shell passing close: a snap and a short tearing hiss. */
export async function flyby() {
  const R = make(0.5, SR_HI);
  R.noise({ dur: 0.008, gain: 0.8, type: 'highpass', f0: 3500, attack: 0.0005 });
  R.noise({ t: 0.005, dur: 0.35, gain: 0.35, type: 'bandpass', f0: 4200, f1: 900, q: 1.2, attack: 0.02 });
  return render(R);
}
/** Wood splintering (fences, poles, footbridges), tree cracking (big), metal crash (rams). */
export async function splinter(big = false) {
  const R = make(big ? 1.4 : 0.7, SR_LO);
  for (let i = 0; i < (big ? 9 : 6); i++) R.noise({ t: i * rnd(0.03, 0.07), dur: 0.06, gain: rnd(0.2, 0.45), type: 'bandpass', f0: rnd(900, 2600), q: 3 });
  R.noise({ dur: big ? 0.9 : 0.35, gain: 0.3, type: 'lowpass', f0: 1500, f1: 200 });
  if (big) { R.tone({ t: 0.6, dur: 0.6, gain: 0.4, f0: 70, f1: 30 }); R.noise({ t: 0.6, dur: 0.7, gain: 0.35, type: 'lowpass', f0: 600, f1: 80 }); }   // trunk hits the ground
  return render(R);
}
export async function crash() {
  const R = make(1.0, SR_LO);
  R.noise({ dur: 0.5, gain: 0.7, type: 'lowpass', f0: 2400, f1: 200 });
  R.metal({ dur: 0.6, gain: 0.35, f: 300, partials: [1, 2.13, 3.8, 5.9] });
  R.tone({ dur: 0.35, gain: 0.5, f0: 90, f1: 35 });
  return render(R);
}
/** Hydropneumatic suspension: hiss of fluid and a thunk as it locks (long: siege mode change). */
export async function hydro(long = false) {
  const d = long ? 2.1 : 0.9, R = make(d, SR_LO);
  R.noise({ dur: d - 0.25, gain: 0.25, type: 'bandpass', f0: 2600, f1: 1400, q: 1.5, attack: 0.08, curve: 'lin' });
  R.tone({ dur: d - 0.25, gain: 0.08, type: 'sawtooth', f0: long ? 70 : 90, f1: long ? 110 : 130, attack: 0.1 });
  R.metal({ t: d - 0.3, dur: 0.25, gain: 0.25, f: 260 });
  R.noise({ t: d - 0.3, dur: 0.15, gain: 0.3, type: 'lowpass', f0: 700, f1: 150 });
  return render(R);
}

// ---------------------------------------------------------------- loops (engines' tracks, servos, ambience)
function loopify(buf, xf = 0.25) {
  // crossfade the tail into the head so the loop has no click
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c), n = Math.floor(xf * buf.sampleRate), L = d.length;
    for (let i = 0; i < n; i++) { const a = i / n; d[i] = d[i] * a + d[L - n + i] * (1 - a); }
  }
  return buf;
}
/** Track links rattling over the sprockets: a 1 s rhythmic loop; playbackRate follows speed. */
export async function trackLoop() {
  const R = make(1.25, SR_LO);
  for (let i = 0; i < 10; i++) { const t = i * 0.1 + rnd(-0.01, 0.01); R.noise({ t, dur: 0.05, gain: rnd(0.25, 0.4), type: 'bandpass', f0: rnd(1400, 2200), q: 4 }); R.metal({ t, dur: 0.05, gain: 0.04, f: rnd(1700, 2300), partials: [1, 2.5] }); }
  R.noise({ dur: 1.25, gain: 0.12, type: 'lowpass', f0: 300, attack: 0.01, curve: 'lin' });
  return loopify(await render(R), 0.15);
}
/** Turret traverse / gun elevation servo whine (loop). */
export async function servo(f = 420) {
  const R = make(1.2, SR_LO);
  R.tone({ dur: 1.2, gain: 0.25, type: 'sawtooth', f0: f, attack: 0.01 });
  R.tone({ dur: 1.2, gain: 0.12, type: 'square', f0: f * 2.01, attack: 0.01 });
  R.noise({ dur: 1.2, gain: 0.15, type: 'bandpass', f0: f * 3, q: 4, attack: 0.01, curve: 'lin' });
  return loopify(await render(R), 0.2);
}
/** Fire crackling on a burning wreck (loop). */
export async function fireLoop() {
  const R = make(2, SR_LO);
  R.noise({ dur: 2, gain: 0.3, type: 'lowpass', f0: 500, attack: 0.05, curve: 'lin' });
  for (let i = 0; i < 28; i++) R.noise({ t: Math.random() * 1.9, dur: 0.03, gain: rnd(0.1, 0.4), type: 'highpass', f0: rnd(1500, 4000) });
  return loopify(await render(R));
}
/** Map ambience (stereo loops, 10 s). */
export async function ambience(kind) {
  const D = 8, R = make(D, SR_DULL, 2), ctx = R.ctx;
  const split = ctx.createChannelMerger(2); split.connect(R.out);
  const side = (c) => { const g = ctx.createGain(); g.connect(split, 0, c); return g; };
  const L = side(0), Rr = side(1);
  const wind = (to, f, q, g, rate) => {           // slowly gusting wind: noise whose level and colour wander
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, SR_DULL * D, SR_DULL); const d = s.buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = q; fl.frequency.value = f;
    const gg = ctx.createGain(); gg.gain.value = g * 0.5;
    for (let t = 0; t < D; t += 0.5) { gg.gain.linearRampToValueAtTime(g * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * rate + Math.random()))), t); fl.frequency.linearRampToValueAtTime(f * (0.7 + 0.6 * Math.random()), t); }
    s.connect(fl).connect(gg).connect(to); s.start();
  };
  const chirps = (to, n, f, g) => { for (let i = 0; i < n; i++) { const t = Math.random() * (D - 0.5); for (let k = 0; k < 3; k++) R.tone({ t: t + k * 0.045, dur: 0.03, gain: g, f0: f * rnd(0.95, 1.05), f1: f * 1.1, to }); } };
  if (kind === 'valley') { wind(L, 500, 0.6, 0.18, 0.7); wind(Rr, 460, 0.6, 0.18, 0.9); chirps(L, 50, 4300, 0.03); chirps(Rr, 50, 4600, 0.03); for (let i = 0; i < 3; i++) { const t = Math.random() * 8; R.tone({ t, dur: 0.35, gain: 0.035, f0: 900, f1: 600, to: i % 2 ? L : Rr }); R.tone({ t: t + 0.45, dur: 0.5, gain: 0.03, f0: 850, f1: 560, to: i % 2 ? L : Rr }); } }
  if (kind === 'desert') { wind(L, 700, 0.5, 0.25, 0.5); wind(Rr, 760, 0.5, 0.25, 0.6); wind(L, 3500, 1.2, 0.05, 1.3); wind(Rr, 3300, 1.2, 0.05, 1.1); }
  if (kind === 'snow') { wind(L, 380, 2.5, 0.3, 0.4); wind(Rr, 420, 2.5, 0.3, 0.45); wind(L, 900, 4, 0.08, 0.3); }
  if (kind === 'city') { wind(L, 300, 0.7, 0.14, 0.4); wind(Rr, 320, 0.7, 0.14, 0.5); R.tone({ dur: D, gain: 0.02, type: 'sawtooth', f0: 60, attack: 1, to: L }); for (let i = 0; i < 3; i++) R.metal({ t: Math.random() * 9, dur: 0.6, gain: 0.03, f: rnd(200, 400), to: i % 2 ? L : Rr }); }
  if (kind === 'canyon') { wind(L, 600, 0.6, 0.2, 0.5); wind(Rr, 640, 0.6, 0.2, 0.55); wind(L, 1250, 9, 0.06, 0.35); wind(Rr, 1700, 9, 0.05, 0.3); for (let i = 0; i < 2; i++) R.tone({ t: 2 + i * 5, dur: 1.4, gain: 0.02, type: 'triangle', f0: 330, f1: 260, to: i ? L : Rr }); }   // whistling rock, a creaking windmill
  return loopify(await render(R, 0.6), 0.8);
}
/** A far-off gun or shell: dull thud with a long roll (random battle ambience). */
export async function distantBattle() {
  const R = make(3, SR_DULL);
  R.noise({ dur: 2.6, gain: 0.5, type: 'lowpass', f0: 260, f1: 50, attack: 0.03 });
  R.tone({ dur: 1.2, gain: 0.4, f0: 50, f1: 25, attack: 0.02 });
  return render(R);
}

// ---------------------------------------------------------------- interface
export async function ui(kind) {
  const R = make(0.7, SR_LO);
  const beep = (t, f, d, g = 0.25, type = 'square') => R.tone({ t, dur: d, gain: g, type, f0: f, f1: f * 0.98, attack: 0.004 });
  if (kind === 'spotted') { beep(0, 880, 0.12); beep(0.14, 1180, 0.18); }
  if (kind === 'lock') { beep(0, 1250, 0.05, 0.18); beep(0.07, 1650, 0.05, 0.18); }
  if (kind === 'unlock') { beep(0, 900, 0.05, 0.15, 'triangle'); beep(0.06, 600, 0.06, 0.15, 'triangle'); }
  if (kind === 'ready') { beep(0, 1500, 0.03, 0.12); beep(0.07, 1100, 0.04, 0.12); }
  if (kind === 'kill') { beep(0, 660, 0.09, 0.2, 'triangle'); beep(0.1, 880, 0.09, 0.2, 'triangle'); beep(0.2, 1320, 0.22, 0.22, 'triangle'); }
  if (kind === 'hurt') { R.tone({ dur: 0.35, gain: 0.6, f0: 90, f1: 40 }); R.noise({ dur: 0.25, gain: 0.4, type: 'lowpass', f0: 700, f1: 150 }); }
  if (kind === 'lowhp') { beep(0, 520, 0.12, 0.18, 'sine'); beep(0.3, 520, 0.12, 0.18, 'sine'); }
  if (kind === 'click') beep(0, 900, 0.05, 0.12, 'triangle');
  return render(R);
}

/** Room / terrain reverb impulse per map: decay time, early echoes off walls or cliffs, damping. */
export function impulse(ctx, kind) {
  const P = { valley: [1.3, [], 5000], desert: [1.1, [], 6000], snow: [0.8, [], 2600], city: [1.6, [0.11, 0.23, 0.37], 4500], canyon: [2.8, [0.32, 0.71, 1.15], 4000] }[kind] || [1.2, [], 5000];
  const [T, echoes, damp] = P, sr = ctx.sampleRate, n = Math.floor(sr * (T + 0.2)), buf = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c); let lp = 0;
    const a = Math.exp(-2 * Math.PI * damp / sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, env = Math.exp(-6.9 * t / T) * Math.min(1, t / 0.015);
      lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
      d[i] = lp * env * 2.2;
    }
    for (const e of echoes) { const i0 = Math.floor((e + c * 0.013) * sr); for (let i = 0; i < sr * 0.06 && i0 + i < n; i++) d[i0 + i] += (Math.random() * 2 - 1) * 0.35 * Math.exp(-i / (sr * 0.012)) * Math.exp(-e / T * 2); }
  }
  return buf;
}
