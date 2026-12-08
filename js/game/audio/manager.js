/**
 * Central audio manager (Web Audio API). One AudioContext, category buses with their own volume, a map
 * reverb send, a 3D listener on the camera, positional one-shots with voice limits and priorities,
 * speed-of-sound delay and air absorption, engine voices for the nearest vehicles, ambience loops.
 */
import * as S from './synth.js';
import { GUN_BUCKETS, HOWITZER_BUCKETS, engineProfile } from './profiles.js';
import { SAMPLE_BASE, SAMPLE_KEYS, ENGINE_SAMPLE } from './samples.js';

export const CATEGORIES = ['master', 'weapons', 'engines', 'impacts', 'ambience', 'ui'];
const DEFAULT_VOL = { master: 0.9, weapons: 1, engines: 0.8, impacts: 1, ambience: 0.5, ui: 0.8 };
const MAX_VOICES = 28, MAX_ENGINES = 4, CULL = 750, SOUND_SPEED = 343;
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.vol = { ...DEFAULT_VOL, ...store.get('ti:vol', {}) };
    // Realistic is the default (a new key, so earlier saved choices start on Realistic once; the menu still switches)
    this.style = store.get('ti:sstyle2', 'realistic') === 'cartoon' ? 'cartoon' : 'realistic';
    this.muted = (() => { try { return localStorage.getItem('ti:sound') === '0'; } catch { return false; } })();
    this.voices = [];
    this.engines = [];
    this.loops = new Set();
    this.lp = { x: 0, y: 0, z: 0 };
    this.ambKind = null;
  }

  /** Create the context on the first user gesture (autoplay rules); render the sound bank in the background. */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.held) this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = (this.ctx = new C({ latencyHint: 'interactive' }));
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.2;   // attack lets the transient punch through
    this.out = ctx.createGain(); this.out.gain.value = this.muted ? 0 : 1;
    this.out.connect(comp).connect(ctx.destination);
    this.bus = {};
    this.bus.master = ctx.createGain(); this.bus.master.connect(this.out);
    for (const c of CATEGORIES.slice(1)) { this.bus[c] = ctx.createGain(); this.bus[c].connect(this.bus.master); }
    this.duck = ctx.createGain(); this.duck.connect(this.bus.master);   // weapons/engines/ambience pass here (ducked by big blasts)
    for (const c of ['weapons', 'engines', 'ambience']) { this.bus[c].disconnect(); this.bus[c].connect(this.duck); }
    this.reverb = ctx.createConvolver(); this.revGain = ctx.createGain(); this.revGain.gain.value = 0.8;
    this.reverb.connect(this.revGain).connect(this.bus.master);
    this.applyVolumes();
    this.ready = this.loadBank();
  }

  /** Every generated sound: key -> render function (the cartoon style, and the fallback for the realistic one). */
  synthTable() {
    const T = {};
    for (const b of GUN_BUCKETS) { T[`gun${b}`] = () => S.gun(b); T[`gun${b}_far`] = () => S.gun(b, { far: true }); }
    for (const b of HOWITZER_BUCKETS) { T[`how${b}`] = () => S.gun(b, { howitzer: true }); T[`how${b}_far`] = () => S.gun(b, { far: true }); }
    T.ac0 = () => S.autocannon(0); T.ac1 = () => S.autocannon(1); T.casings = () => S.casings();
    T.rammer = () => S.rammer(); T.rammerLight = () => S.rammer(true); T.magLoad = () => S.magLoad(); T.acReload = () => S.acReload();
    for (const c of [80, 110, 145]) T[`breech${c}`] = () => S.breech(c);
    for (const t of [40, 110, 200]) T[`clang${t}`] = () => S.clang(t);
    T.pen = () => S.penetrate(); for (let v = 0; v < 3; v++) T[`rico${v}`] = () => S.ricochet(v);
    T.track = () => S.trackBreak(); for (let g = 0; g < 6; g++) T[`ground${g}`] = () => S.groundHit(g);
    for (const [k, sz] of [['expS', 0.6], ['expM', 1.1], ['expL', 1.7], ['expXL', 2.2]]) { T[k] = () => S.explosion(sz); T[`${k}_far`] = () => S.explosion(sz, true); }
    T.cookoff = () => S.cookoff(); T.flyby = () => S.flyby(); T.splinter = () => S.splinter(); T.treeFall = () => S.splinter(true); T.crash = () => S.crash();
    T.hydro = () => S.hydro(); T.hydroLong = () => S.hydro(true);
    T.trackLoop = () => S.trackLoop(); T.servoT = () => S.servo(420); T.servoE = () => S.servo(780); T.fire = () => S.fireLoop();
    T.distant = () => S.distantBattle(); T.siren = () => S.siren();
    for (const k of ['spotted', 'lock', 'unlock', 'ready', 'kill', 'hurt', 'lowhp', 'click']) T[`ui_${k}`] = () => S.ui(k);
    return T;
  }
  /** Decode one recorded file (cached per session). */
  sample(name) {
    this.files ||= {};
    return (this.files[name] ||= fetch(`${SAMPLE_BASE}${name}.ogg`).then((r) => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); }).then((a) => this.ctx.decodeAudioData(a)));
  }
  /** The buffers for one key in a style: recorded variants (realistic) or the generated sound. */
  styled(style, key, T) {
    if (style === 'realistic' && SAMPLE_KEYS[key]) return Promise.all(SAMPLE_KEYS[key].map(([f, r]) => this.sample(f).then((b) => ({ b, r }))));
    return T[key] ? T[key]() : Promise.resolve(null);
  }
  async loadBank() {
    const T = this.synthTable(), B = this.buffers, style = this.style;
    const keys = [...new Set([...Object.keys(T), ...(style === 'realistic' ? Object.keys(SAMPLE_KEYS) : [])])];
    const first = keys.filter((k) => /^(gun|how|ac)/.test(k)), rest = keys.filter((k) => !first.includes(k));    // weapons first
    for (const list of [first, rest]) await Promise.all(list.map((k) => this.styled(style, k, T).then((b) => { if (b) B[k] = b; }).catch((e) => console.warn(`sound ${k} failed to load`, e))));
    this.bankReady = true;
    if (this.ambKind) this.startAmbience(this.ambKind, this.reverbKind);
  }
  /**
   * Sound style: 'cartoon' (default: the generated set, punchy but stylised, matching the paper art) or
   * 'realistic' (recorded sounds from the CC0 library in assets/sfx/real). The new set loads in the background
   * and replaces the old one in one go; engines and ambience restart with it.
   */
  async setStyle(style) {
    this.style = style;
    store.set('ti:sstyle2', style);
    if (!this.ctx) return;
    await this.ready;
    const T = this.synthTable(), fresh = {};
    const keys = [...new Set([...Object.keys(SAMPLE_KEYS).filter((k) => style === 'realistic' || T[k])])];
    await Promise.all(keys.map((k) => this.styled(style, k, T).then((b) => { fresh[k] = b; }).catch((e) => console.warn(`sound ${k} failed to load`, e))));
    if (this.style !== style) return;
    for (const [k, b] of Object.entries(fresh)) if (b) this.buffers[k] = b; else delete this.buffers[k];
    if (style !== 'realistic') for (const k of Object.keys(this.buffers)) if (!T[k] && !k.startsWith('amb_')) delete this.buffers[k];   // recorded-only loops
    for (const k of Object.keys(this.buffers)) if (k.startsWith('amb_')) delete this.buffers[k];
    for (const e of this.engines) e.kill();
    this.engines = [];
    if (this.ambKind) { this.stopAmbience(); this.startAmbience(this.ambKind, this.reverbKind); }
  }
  /** A buffer for a key: one of its variants at random, with the variant's playback rate. */
  pick(key) {
    const v = this.buffers[key];
    if (!v) return null;
    if (Array.isArray(v)) { const x = v[Math.floor(Math.random() * v.length)]; return x ? { b: x.b, r: x.r } : null; }
    return { b: v, r: 1 };
  }

  // ---------------------------------------------------------------- volume, lifecycle
  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const c of CATEGORIES) this.bus[c].gain.setTargetAtTime(this.vol[c], t, 0.03);
  }
  setVolume(cat, v) { this.vol[cat] = Math.max(0, Math.min(1, v)); store.set('ti:vol', this.vol); this.applyVolumes(); }
  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('ti:sound', m ? '0' : '1'); } catch { /* ignore */ }
    if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }
  /** Pause / hidden tab: freeze all audio (the context stops; nothing is lost). */
  hold(on) {
    this.held = on;
    if (!this.ctx) return;
    // always issue the call: a suspend still in flight must not swallow the resume that follows it
    (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }
  /** Leaving a battle: every voice, engine, loop and the ambience stop. */
  stopAll() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const v of this.voices) try { v.g.gain.setTargetAtTime(0, t, 0.03); v.src.stop(t + 0.15); } catch { /* ignore */ }
    this.voices = [];
    for (const e of this.engines) e.kill();
    this.engines = [];
    for (const l of this.loops) l.stop();
    this.loops.clear();
    this.stopAmbience();
  }

  // ---------------------------------------------------------------- listener and positional one-shots
  setListener(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = cam.getWorldDirection(this._f || (this._f = p.clone())), u = cam.up;
    this.lp = { x: p.x, y: p.y, z: p.z };
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02);
      L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02);
      L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }
  dist(pos) { return pos ? Math.hypot(pos.x - this.lp.x, pos.y - this.lp.y, pos.z - this.lp.z) : 0; }
  panner(pos, ref) {
    const pn = this.ctx.createPanner();
    pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1; pn.maxDistance = 10000;
    if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y; pn.positionZ.value = pos.z; } else pn.setPosition(pos.x, pos.y, pos.z);
    return pn;
  }
  /**
   * Play a buffer. opts: pos (world point, omitted = non-positional), cat, gain, rate, prio (0..3; 3 = never
   * dropped), ref (distance at full volume), send (reverb amount), delay (s), far (buffer key used beyond ~120 m).
   */
  play(key, { pos = null, cat = 'impacts', gain = 1, rate = 1, prio = 1, ref = 14, send = 0.15, delay = 0, far = null, farFrom = 120, loop = false, dur = 0 } = {}) {
    if (!this.ctx || this.held) return null;
    const d = this.dist(pos);
    if (pos && d > CULL * (prio >= 2 ? 1.6 : 1)) return null;
    const pk = this.pick(d > farFrom && far && this.buffers[far] ? far : key);
    if (!pk) return null;
    const buf = pk.b; rate *= pk.r;
    const heard = gain * (pos ? ref / (ref + Math.max(0, d - ref)) : 1);
    if (heard < 0.004 && prio < 3) return null;
    this.reap();
    if (this.voices.length >= MAX_VOICES) {           // steal the quietest lower-priority voice, or drop this one
      let w = -1;
      for (let i = 0; i < this.voices.length; i++) { const v = this.voices[i]; if (v.prio <= prio && (w < 0 || v.heard < this.voices[w].heard)) w = i; }
      if (w < 0 || this.voices[w].heard > heard) return null;
      const v = this.voices.splice(w, 1)[0]; try { v.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01); v.src.stop(this.ctx.currentTime + 0.05); } catch { /* ignore */ }
    }
    const ctx = this.ctx, t = ctx.currentTime + delay + (pos && d > 30 ? Math.min(2.2, d / SOUND_SPEED) : 0);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; src.loop = loop;
    const g = ctx.createGain(); g.gain.value = gain;
    let node = src;
    if (pos && d > 150) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 14000 * Math.exp(-d / 260)); node.connect(lp); node = lp; }   // air absorption
    node.connect(g);
    let tail = g;
    if (pos) { const pn = this.panner(pos, ref); g.connect(pn); tail = pn; }
    tail.connect(this.bus[cat]);
    if (send > 0 && this.reverb.buffer) { const s = ctx.createGain(); s.gain.value = send; tail.connect(s).connect(this.reverb); }
    src.start(t);
    if (dur) src.stop(t + dur);
    const v = { src, g, prio, heard, end: loop ? Infinity : t + buf.duration / rate + 0.05 };
    src.onended = () => { v.done = true; };
    this.voices.push(v);
    return v;
  }
  reap() { if (this.voices.length > MAX_VOICES * 0.6) this.voices = this.voices.filter((v) => !v.done); }
  /** Big blast near the listener: everything else dips for a moment. */
  duckFor(amount, secs) {
    if (!this.ctx) return;
    const g = this.duck.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1 - amount, t + 0.03); g.linearRampToValueAtTime(1, t + secs);
  }

  // ---------------------------------------------------------------- loops attached to things (servos, fires)
  loop(key, { pos = null, cat = 'impacts', gain = 0, ref = 10 } = {}) {
    const pk = this.ctx && this.pick(key);
    if (!pk) return null;
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = pk.b; src.loop = true; src.playbackRate.value = pk.r;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(g);
    const pn = pos ? this.panner(pos, ref) : null;
    (pn ? g.connect(pn) : g).connect(this.bus[cat]);
    src.start(ctx.currentTime, Math.random() * pk.b.duration);
    const L = {
      src, g, pn,
      set: (gn, rate) => { const t = ctx.currentTime; g.gain.setTargetAtTime(gn, t, 0.08); if (rate) src.playbackRate.setTargetAtTime(rate, t, 0.08); },
      move: (p) => { if (pn?.positionX) { pn.positionX.value = p.x; pn.positionY.value = p.y; pn.positionZ.value = p.z; } else pn?.setPosition(p.x, p.y, p.z); },
      stop: () => { try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); src.stop(ctx.currentTime + 0.5); } catch { /* ignore */ } this.loops.delete(L); },
    };
    this.loops.add(L);
    return L;
  }

  // ---------------------------------------------------------------- engines
  /** Give engine voices to the nearest live vehicles (the player always gets one). Called every frame. */
  updateEngines(vehicles, player, dt, world) {
    if (!this.ctx || this.held) return;
    this.engT = (this.engT || 0) - dt;
    if (this.engT <= 0) {
      this.engT = 0.3;
      const want = vehicles.filter((v) => v.alive && (v === player || this.dist(v.pos) < 170))
        .sort((a, b) => (a === player ? -1 : b === player ? 1 : this.dist(a.pos) - this.dist(b.pos))).slice(0, MAX_ENGINES);
      for (const e of this.engines) if (!want.includes(e.v)) e.kill();
      this.engines = this.engines.filter((e) => !e.dead);
      for (const v of want) if (!this.engines.some((e) => e.v === v)) this.engines.push(new EngineVoice(this, v));
    }
    for (const e of this.engines) e.update(dt, world, e.v === player);
  }

  // ---------------------------------------------------------------- ambience
  startAmbience(kind, reverbKind = kind) {
    this.ambKind = kind; this.reverbKind = reverbKind;
    if (!this.ctx) return;
    this.reverb.buffer = S.impulse(this.ctx, reverbKind);
    if (!this.bankReady || this.amb?.kind === kind) return;
    this.stopAmbience();
    const key = `amb_${kind}`;
    if (!this.buffers[key]) {             // only the current map's ambience is kept in memory
      for (const k of Object.keys(this.buffers)) if (k.startsWith('amb_')) delete this.buffers[k];
      if (this.ambLoading !== kind) {
        this.ambLoading = kind;
        const load = this.style === 'realistic' && SAMPLE_KEYS[key] ? this.styled('realistic', key, {}) : S.ambience(kind);   // recorded or generated
        load.then((b) => { this.buffers[key] = b; this.ambLoading = null; if (this.ambKind === kind && !this.amb) this.startAmbience(kind, this.reverbKind); }).catch((e) => { this.ambLoading = null; console.warn('ambience failed to load', e); });
      }
      return;
    }
    const L = this.loop(key, { cat: 'ambience', gain: 0 });
    if (!L) return;
    const lvl = { valley: 0.2, desert: 0.13, snow: 0.12, city: 0.17, canyon: 0.15, sakura: 0.18, island: 0.18 }[kind] ?? 0.15;   // a bed under the battle, not over it
    L.set(lvl * (this.style === 'realistic' ? 0.55 : 1));                                             // recordings are denser
    this.amb = { kind, L };
    this.loops.delete(L);              // ambience survives stopAll of battle loops only via stopAmbience
  }
  stopAmbience() { if (this.amb) { this.amb.L.stop(); this.amb = null; } }
  /** Random far-off gunfire rolling around the horizon. */
  ambientTick(dt) {
    if (!this.ctx || this.held || !this.amb) return;
    this.distT = (this.distT ?? 8) - dt;
    if (this.distT <= 0) {
      this.distT = 9 + Math.random() * 16;
      const a = Math.random() * Math.PI * 2, r = 600 + Math.random() * 400;
      this.play('distant', { pos: { x: this.lp.x + Math.cos(a) * r, y: this.lp.y, z: this.lp.z + Math.sin(a) * r }, cat: 'ambience', gain: 0.9, ref: 400, prio: 0, send: 0.3, rate: 0.85 + Math.random() * 0.3 });
    }
  }
}

/** Live engine for one vehicle: firing fundamental + sub + combustion noise + whine, a track loop, all positional. */
class EngineVoice {
  constructor(M, v) {
    this.M = M; this.v = v; this.p = engineProfile(v.spec);
    const ctx = M.ctx, p = this.p;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.pn = M.panner(v.pos, 9);
    this.out.connect(this.pn).connect(M.bus.engines);
    this.track = M.loop('trackLoop', { pos: v.pos, cat: 'engines', gain: 0, ref: 9 });
    this.squeal = null;
    this.rpm = 0.1; this.gear = 1;
    this.fade = 0;
    // realistic style: a recorded engine loop for the class, pitched by revs (the nation's profile shifts it)
    const rec = M.style === 'realistic' && M.pick(ENGINE_SAMPLE[v.spec.cls] || 'engM');
    if (rec) {
      const classIdle = { light: 46, medium: 36, heavy: 27, td: 31, spg: 33 }[v.spec.cls] || 36;
      this.recRate = rec.r * Math.max(0.85, Math.min(1.2, p.idle / classIdle));
      this.src = ctx.createBufferSource(); this.src.buffer = rec.b; this.src.loop = true;
      this.recF = ctx.createBiquadFilter(); this.recF.type = 'lowpass'; this.recF.frequency.value = 3000;
      this.src.connect(this.recF).connect(this.out); this.src.start(ctx.currentTime, Math.random() * rec.b.duration);
      this.sample = true;
      return;
    }
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 1.2; this.filter.connect(this.out);
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    this.g2 = ctx.createGain(); this.g2.gain.value = 0.5;
    this.o1.connect(this.filter); this.o2.connect(this.g2).connect(this.filter);
    // combustion: noise amplitude-modulated at the firing frequency
    this.nz = ctx.createBufferSource(); this.nz.buffer = M.noiseBuf || (M.noiseBuf = (() => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })()); this.nz.loop = true;
    this.nf = ctx.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.Q.value = 0.8;
    this.ng = ctx.createGain(); this.ng.gain.value = 0;
    this.am = ctx.createGain(); this.am.gain.value = 0.5;
    this.lfo = ctx.createOscillator(); this.lfo.type = 'square';
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.5; this.lfo.connect(lfoG).connect(this.am.gain);
    this.nz.connect(this.nf).connect(this.am).connect(this.ng).connect(this.out);
    this.w = ctx.createOscillator(); this.w.type = 'sine'; this.wg = ctx.createGain(); this.wg.gain.value = 0;
    this.w.connect(this.wg).connect(this.out);
    for (const o of [this.o1, this.o2, this.nz, this.lfo, this.w]) o.start();
  }
  update(dt, world, isPlayer) {
    const v = this.v, p = this.p, ctx = this.M.ctx, t = ctx.currentTime, s = v.spec;
    const sp = Math.abs(v.speed), frac = Math.min(1, sp / s.maxF), th = Math.abs(v.input?.throttle || 0);
    // gearbox: rpm climbs through each gear and drops on the shift
    const g = Math.min(p.gears, 1 + Math.floor(frac * p.gears * 0.999));
    const inGear = frac * p.gears - (g - 1);
    let target = 0.12 + 0.55 * inGear + 0.25 * th + 0.25 * Math.min(1, Math.abs(v.yawRate) * 0.6);
    if (frac < 0.03) target = 0.1 + 0.35 * th + 0.2 * Math.min(1, Math.abs(v.yawRate) * 0.8);
    if (!v.alive) target = 0;
    this.rpm += (Math.min(1, target) - this.rpm) * Math.min(1, dt * (g !== this.gear ? 12 : 4));
    this.gear = g;
    const f = p.idle * (1 + this.rpm * (p.rev - 1)), load = 0.4 + 0.6 * th;
    if (this.sample) {   // recorded loop: revs raise the pitch, load opens the filter
      this.src.playbackRate.setTargetAtTime(this.recRate * (0.78 + 0.62 * this.rpm), t, 0.08);
      this.recF.frequency.setTargetAtTime(1400 + 3600 * this.rpm * load, t, 0.1);
    } else {
    this.o1.frequency.setTargetAtTime(f, t, 0.05); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05); this.lfo.frequency.setTargetAtTime(f, t, 0.05);
    this.filter.frequency.setTargetAtTime((180 + this.rpm * 650 * load) * p.dark, t, 0.08);
    this.nf.frequency.setTargetAtTime((300 + this.rpm * 900) * p.dark, t, 0.08);
    this.ng.gain.setTargetAtTime(p.rough * (0.15 + 0.35 * load), t, 0.08);
    this.w.frequency.setTargetAtTime(f * 14, t, 0.1); this.wg.gain.setTargetAtTime(p.whine * 0.025 * (0.3 + this.rpm), t, 0.1);
    }
    this.fade = Math.min(1, this.fade + dt * 2);
    const base = (isPlayer ? 0.16 : 0.2) * p.gain * this.fade * (v.alive ? 1 : 0) * (this.sample ? 1.6 : 1);
    this.out.gain.setTargetAtTime(base * (0.55 + 0.45 * this.rpm), t, 0.08);
    const pos = v.pos;
    if (this.pn.positionX) { this.pn.positionX.value = pos.x; this.pn.positionY.value = pos.y + 1; this.pn.positionZ.value = pos.z; } else this.pn.setPosition(pos.x, pos.y + 1, pos.z);
    // tracks: clank rate follows speed; the ground colours it (sand hiss, snow crunch, water)
    const tr = sp + Math.abs(v.yawRate) * 2.2;
    if (this.track) {
      this.track.move(pos);
      const gk = world.groundAt(pos.x, pos.z), soft = gk === 2 ? 0.5 : world.theme?.key === 'snow' ? 0.7 : 1;
      this.track.set(tr < 0.4 ? 0 : Math.min(0.5, 0.1 + tr * 0.03) * soft * this.fade, 0.45 + Math.min(2.2, tr * 0.12));
    }
    // pivot turns on the spot: the tracks squeal
    const piv = Math.abs(v.yawRate) > 0.45 && sp < 2.5 && v.alive;
    if (piv && !this.squeal && this.M.buffers.servoE) this.squeal = this.M.loop('servoE', { pos, cat: 'engines', gain: 0, ref: 8 });
    if (this.squeal) { this.squeal.move(pos); this.squeal.set(piv ? 0.05 : 0, 1.6); if (!piv) { this.squeal.stop(); this.squeal = null; } }
  }
  kill() {
    if (this.dead) return;
    this.dead = true;
    const t = this.M.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.15);
    for (const o of [this.o1, this.o2, this.nz, this.lfo, this.w, this.src]) try { o?.stop(t + 0.8); } catch { /* ignore */ }
    this.track?.stop(); this.squeal?.stop();
  }
}
