/**
 * Sandstorm Basin's random event: a sandstorm sweeps over the basin for about a minute.
 *
 * - Gameplay (while the storm is up): every tank's view range is halved and every tank's camouflage is 20% better
 *   (×1.2, still capped at 90%). The host (or a solo game) applies it in the spotting; every screen shows it.
 * - Look, in the paper style: the sky and the distance close in behind a flat ochre haze, cut-paper streaks of sand
 *   race past in the wind, low dust clouds roll over the dunes, the light turns warm and dim.
 * - Sound: a wind made live from filtered noise: a low roar, a howl that rises and falls with the gusts, the hiss
 *   of blowing sand, and gust whooshes now and then.
 *
 * Timeline: 6 s rolling in, ~60 s at full strength, 8 s clearing.
 */
import * as THREE from 'three';

export const STORM_VIEW = 0.5;        // view range multiplier during the storm
export const STORM_CAMO = 1.2;        // camouflage multiplier during the storm
const IN = 6, FULL = 60, OUT = 8, END = IN + FULL + OUT;
const STREAKS = 700, BOX = 170, HIGH = 46;

const B0 = (c) => c.clone();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Sandstorm {
  constructor(game, seed) {
    this.g = game; this.t = 0; this.done = false; this.k = 0;
    const rng = mulberry(seed), sc = game.scene;
    const a = rng() * Math.PI * 2;
    this.wind = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));     // the wind's direction (same on every screen)
    this.speed = 34;
    this.objs = [];
    // ---- the haze: a dome round the camera that hides the sky and the far distance
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 12), new THREE.MeshBasicMaterial({ color: 0x8a6a46, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.dome.renderOrder = 2;          // after the night sky (its stars), under the nearer scenery (depth test)
    sc.add(this.dome); this.objs.push(this.dome);
    // ---- cut-paper sand streaks flying past the camera
    const n = game.quality < 1 ? STREAKS * 0.55 | 0 : STREAKS;
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    this.streakMat = mat;
    this.streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
    this.streaks.frustumCulled = false;
    this.streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const tones = [0xd9c4a0, 0xc8ae86, 0xb89c74, 0xe6d6b8];
    this.sd = [];
    for (let i = 0; i < n; i++) {
      this.sd.push({ x: (rng() - 0.5) * BOX * 2, y: rng() ** 2.6 * HIGH, z: (rng() - 0.5) * BOX * 2, len: 3 + rng() * 9, th: 0.12 + rng() * 0.22, sp: 0.75 + rng() * 0.6, wob: rng() * 6.28 });
      this.streaks.setColorAt(i, new THREE.Color(tones[i % tones.length]));
    }
    sc.add(this.streaks); this.objs.push(this.streaks);
    this.cam0 = game.camera.position.clone();
    // ---- the light and fog the storm pulls toward
    this.base = { fog: sc.fog.color.clone(), near: sc.fog.near, far: sc.fog.far, hemi: game.hemi.color.clone(), hemiI: game.hemi.intensity, sunI: game.sun.intensity };
    this.dust = new THREE.Color(0xb08c62);
    this.hemiDust = new THREE.Color(0xe0b47e);
    this.domeCol = B0(sc.fog.color); this.domeDust = new THREE.Color(0xc9a878);
    this.m4 = new THREE.Matrix4(); this.v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.sound();
  }

  /** How strong the storm is now (0..1). */
  strength(t) { return smooth(0, IN, t) * (1 - smooth(IN + FULL, END, t)); }
  /** The gameplay effect is on while the storm is properly up. */
  get active() { return !this.done && this.k > 0.5; }

  // ---------------------------------------------------------------- sound
  sound() {
    const A = this.g.audio, ctx = A?.ctx;
    if (!ctx || !A.bus) return;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(A.bus.ambience);
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.985 * b + 0.015 * w; d[i] = w * 0.5 + b * 6; } }
    const layer = (type, f, q, g) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random() * 3;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = g;
      s.connect(fl).connect(gg).connect(out); s.start(ctx.currentTime, Math.random() * 3);
      return { s, fl, gg, f, g };
    };
    this.snd = {
      out,
      roar: layer('lowpass', 220, 0.7, 1.1),      // the deep body of the storm
      howl: layer('bandpass', 640, 5, 0.9),       // the wind singing over the dunes
      howl2: layer('bandpass', 980, 7, 0.45),
      hiss: layer('highpass', 3200, 0.6, 0.32),   // sand hissing against the armour
      gustT: 1.5,
    };
  }
  updateSound(dt) {
    const S = this.snd, ctx = this.g.audio?.ctx;
    if (!S || !ctx) return;
    const now = ctx.currentTime, k = this.k, t = this.t;
    const gust = 0.65 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1) + 0.15 * Math.sin(t * 2.3);
    S.out.gain.setTargetAtTime(1.2 * k, now, 0.3);
    S.roar.gg.gain.setTargetAtTime(S.roar.g * (0.7 + 0.5 * gust), now, 0.2);
    S.howl.fl.frequency.setTargetAtTime(S.howl.f * (0.75 + 0.55 * gust), now, 0.25);
    S.howl.gg.gain.setTargetAtTime(S.howl.g * gust * gust, now, 0.25);
    S.howl2.fl.frequency.setTargetAtTime(S.howl2.f * (0.8 + 0.5 * gust), now, 0.3);
    S.hiss.gg.gain.setTargetAtTime(S.hiss.g * (0.6 + 0.6 * gust), now, 0.15);
    // a gust whoosh every few seconds: a sweep of the howl filter up and back
    if ((S.gustT -= dt) <= 0 && k > 0.3) {
      S.gustT = 2.5 + Math.random() * 4;
      const f = S.hiss.fl.frequency;
      f.cancelScheduledValues(now); f.setValueAtTime(2000, now); f.linearRampToValueAtTime(5200, now + 0.9); f.linearRampToValueAtTime(3200, now + 2.2);
      const g = S.hiss.gg.gain; g.cancelScheduledValues(now); g.setValueAtTime(S.hiss.g, now); g.linearRampToValueAtTime(S.hiss.g * 2.6, now + 0.8); g.linearRampToValueAtTime(S.hiss.g, now + 2.2);
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (this.done) return;
    const g = this.g, t = (this.t += dt), k = (this.k = this.strength(t)), sc = g.scene, B = this.base, cam = g.camera.position;
    // fog, haze and light
    sc.fog.color.copy(B.fog).lerp(this.dust, k);
    sc.fog.near = B.near + (22 - B.near) * k;
    sc.fog.far = B.far + (300 - B.far) * k;
    g.hemi.color.copy(B.hemi).lerp(this.hemiDust, k * 0.6);
    g.hemi.intensity = B.hemiI * (1 + 0.15 * k);
    g.sun.intensity = B.sunI * (1 - 0.55 * k);
    this.dome.position.copy(cam);
    this.dome.material.opacity = 0.97 * k;
    this.dome.material.color.copy(this.domeCol).lerp(this.domeDust, k);
    // sand streaks: carried along by the wind in a box that travels with the camera (wrapping round it)
    this.streakMat.opacity = 0.85 * smooth(0.05, 0.6, k);
    this.streaks.visible = k > 0.02;
    if (this.streaks.visible) {
      const W = this.wind, mv = cam.clone().sub(this.cam0); this.cam0.copy(cam);
      const gust = 0.8 + 0.4 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
      const [x, y, z, p] = this.v, M = this.m4, wrap = (v) => ((((v + BOX) % (2 * BOX)) + 2 * BOX) % (2 * BOX)) - BOX;
      for (let i = 0; i < this.sd.length; i++) {
        const s = this.sd[i], sp = this.speed * s.sp * gust * dt;
        s.x = wrap(s.x + W.x * sp - mv.x); s.z = wrap(s.z + W.z * sp - mv.z);
        s.wob += dt * 3;
        p.set(cam.x + s.x, 0, cam.z + s.z);
        p.y = g.world.heightAt(p.x, p.z) + 0.4 + s.y + Math.sin(s.wob) * 0.6;
        // a flat strip along the wind, turned about the wind to face the camera
        x.copy(W); z.set(cam.x - p.x, cam.y - p.y, cam.z - p.z); z.addScaledVector(x, -z.dot(x)).normalize(); y.crossVectors(z, x);
        M.makeBasis(x.multiplyScalar(s.len * (0.6 + 0.6 * k)), y.multiplyScalar(s.th), z); M.setPosition(p);
        this.streaks.setMatrixAt(i, M);
      }
      this.streaks.instanceMatrix.needsUpdate = true;
    }
    // low dust clouds rolling over the ground round the camera (the fx smoke: soft, self-lit paper puffs)
    const nP = Math.round((g.quality < 1 ? 2 : 4) * k * Math.min(1, dt * 60));
    for (let i = 0; i < nP; i++) {
      const a = Math.random() * 6.283, r = 15 + Math.random() * 110, px = cam.x + Math.cos(a) * r - this.wind.x * 40, pz = cam.z + Math.sin(a) * r - this.wind.z * 40;
      const sh = 0.42 + Math.random() * 0.12;
      g.fx.smoke.emit({ x: px, y: g.world.heightAt(px, pz) + 1 + Math.random() * 3, z: pz, vx: this.wind.x * (14 + Math.random() * 10), vy: 0.6 + Math.random(), vz: this.wind.z * (14 + Math.random() * 10), life: 5 + Math.random() * 3, s0: 8 + Math.random() * 6, s1: 26 + Math.random() * 14, c0: [sh * 1.25, sh, sh * 0.72], c1: [sh * 1.3, sh * 1.05, sh * 0.78], a0: 0.45 * k, a1: 0, drag: 0.1 });
    }
    this.updateSound(dt);
    if (t >= END) this.dispose();
  }

  /** Everything back as it was (also when the battle ends or the map changes mid-storm). */
  dispose() {
    if (this.done) return;
    this.done = true; this.k = 0;
    const g = this.g, sc = g.scene, B = this.base;
    for (const o of this.objs) { sc.remove(o); o.geometry?.dispose(); o.material?.dispose(); }
    sc.fog.color.copy(B.fog); sc.fog.near = B.near; sc.fog.far = B.far;
    g.hemi.color.copy(B.hemi); g.hemi.intensity = B.hemiI; g.sun.intensity = B.sunI;
    const S = this.snd, ctx = g.audio?.ctx;
    if (S && ctx) {
      const now = ctx.currentTime;
      S.out.gain.cancelScheduledValues(now); S.out.gain.setTargetAtTime(0, now, 0.4);
      for (const L of [S.roar, S.howl, S.howl2, S.hiss]) try { L.s.stop(now + 2.5); } catch { /* ignore */ }
      setTimeout(() => { try { S.out.disconnect(); } catch { /* ignore */ } }, 3000);
    }
  }
}
