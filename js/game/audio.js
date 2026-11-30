/** All game sounds are synthesised with the Web Audio API (no audio files). */
export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = (() => { try { return localStorage.getItem('ti:sound') === '0'; } catch { return false; } })();
    this.clank = 0;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = (this.ctx = new C());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Engine: two detuned saws through a lowpass, pitched by RPM
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 300;
    this.engOsc = [ctx.createOscillator(), ctx.createOscillator()];
    this.engOsc[0].type = 'sawtooth'; this.engOsc[1].type = 'square';
    this.engOsc.forEach((o, i) => { o.frequency.value = 35 * (i + 1); o.connect(this.engFilter); o.start(); });
    const rumble = ctx.createBufferSource(); rumble.buffer = this.noise; rumble.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 120;
    this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
    rumble.connect(rf).connect(this.rumbleGain).connect(this.master);
    rumble.start();
    this.engFilter.connect(this.engGain).connect(this.master);
  }
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('ti:sound', m ? '0' : '1'); } catch { /* ignore */ }
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }
  engine(rpm, on = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engOsc[0].frequency.setTargetAtTime(30 + rpm * 46, t, 0.15);
    this.engOsc[1].frequency.setTargetAtTime(60 + rpm * 92, t, 0.15);
    this.engFilter.frequency.setTargetAtTime(220 + rpm * 700, t, 0.15);
    this.engGain.gain.setTargetAtTime(on ? 0.05 + rpm * 0.06 : 0, t, 0.2);
    this.rumbleGain.gain.setTargetAtTime(on ? 0.12 + rpm * 0.25 : 0, t, 0.2);
  }
  tracks(speed, dt) {
    if (!this.ctx || speed < 0.6) return;
    this.clank += dt * Math.min(16, speed * 1.4);
    if (this.clank >= 1) { this.clank = 0; this.noiseHit({ freq: 1700 + Math.random() * 600, q: 5, dur: 0.04, gain: 0.05 + Math.min(0.06, speed * 0.004) }); }
  }
  att(dist) { return 1 / (1 + Math.max(0, dist) / 70); }
  noiseHit({ freq = 1000, q = 1, type = 'bandpass', dur = 0.2, gain = 0.3, sweep = null, dist = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain * this.att(dist), t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  tone({ type = 'sine', f0 = 100, f1 = 40, dur = 0.4, gain = 0.4, dist = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(gain * this.att(dist), t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  cannon(dist = 0, size = 1) {
    // bigger calibres: deeper, longer boom; small guns: sharper crack
    const far = dist > 60;
    this.noiseHit({ type: 'lowpass', freq: (far ? 900 : 3000) / size, sweep: 140, dur: (far ? 1.6 : 1.4) * (0.75 + 0.25 * size), gain: 0.75 + 0.15 * size, dist });
    this.tone({ f0: 95 / size, f1: 30 / size, dur: 0.45 + 0.12 * size, gain: 0.8 + 0.2 * size, dist });
    if (!far) this.noiseHit({ type: 'highpass', freq: 2500, dur: 0.12, gain: 0.35, dist });
  }
  autocannon(dist = 0) {
    // a short, sharp crack with a little thump: reads as a stream at 5 rounds a second
    this.noiseHit({ type: 'bandpass', freq: dist > 60 ? 900 : 2200, q: 0.8, dur: 0.16, gain: 0.55, dist });
    this.tone({ type: 'triangle', f0: 180, f1: 70, dur: 0.12, gain: 0.45, dist });
  }
  explosion(dist = 0, size = 1) {
    // size > 1: artillery shells; a longer, deeper rumble
    this.noiseHit({ type: 'lowpass', freq: 1600 / Math.sqrt(size), sweep: 90 / size, dur: 2.0 * (0.7 + 0.3 * size), gain: Math.min(1.5, 0.8 + 0.25 * size), dist });
    this.tone({ f0: 70 / Math.sqrt(size), f1: 22 / Math.sqrt(size), dur: 0.9 * (0.6 + 0.4 * size), gain: Math.min(1.6, 0.9 + 0.25 * size), dist });
  }
  /** Incoming artillery shell: a falling whistle that ends as it lands. */
  whistle(dist = 0, dur = 1) {
    this.tone({ type: 'sine', f0: 1900, f1: 650, dur: Math.max(0.3, dur), gain: 0.16, dist: dist * 0.5 });
  }
  ricochet(dist = 0) {
    this.tone({ type: 'sine', f0: 2600 + Math.random() * 800, f1: 700, dur: 0.45, gain: 0.18, dist });
    this.noiseHit({ freq: 3200, q: 8, dur: 0.15, gain: 0.25, dist });
  }
  armorHit(pen, dist = 0) {
    this.noiseHit({ freq: 1400, q: 1.5, dur: 0.18, gain: 0.6, dist });
    this.tone({ type: 'triangle', f0: 220, f1: 120, dur: 0.35, gain: 0.35, dist });
    if (pen) this.noiseHit({ type: 'lowpass', freq: 900, sweep: 150, dur: 0.6, gain: 0.7, dist });
  }
  ground(dist = 0) { this.noiseHit({ type: 'lowpass', freq: 700, sweep: 120, dur: 0.5, gain: 0.5, dist }); }
  reload() { this.tone({ type: 'square', f0: 1500, f1: 1400, dur: 0.03, gain: 0.08 }); setTimeout(() => this.tone({ type: 'square', f0: 1100, f1: 1000, dur: 0.04, gain: 0.08 }), 70); }
  spotted() { this.tone({ type: 'square', f0: 880, f1: 860, dur: 0.12, gain: 0.12 }); setTimeout(() => this.tone({ type: 'square', f0: 1180, f1: 1160, dur: 0.18, gain: 0.12 }), 140); }
  click() { this.tone({ type: 'triangle', f0: 900, f1: 600, dur: 0.06, gain: 0.12 }); }
  stopEngine() { this.engine(0, false); }
}
