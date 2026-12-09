/**
 * Map weather events: a storm sweeps over the map for about a minute (6 s rolling in, ~60 s full, 8 s clearing).
 *
 * - Sandstorm Basin, the sandstorm: every tank's view range is halved and its camouflage is 20% better (×1.2,
 *   still capped at 90%); the basin disappears in an ochre dust haze with low dust clouds rolling over the dunes.
 * - Frostbite Pass, the blizzard: every tank's mobility drops by 30% (top speed and acceleration); the pass goes
 *   white behind blowing snow, with cut-paper snowflakes driven sideways by the wind and snow drifts swirling low.
 *
 * Both close the distance in behind a flat haze (a dome round the camera hides the sky) and dim the light, in the
 * paper style. The wind is made live from filtered noise: a low roar, a howl rising and falling with the gusts, a
 * hiss of sand or snow, and gust whooshes now and then. The host (or a solo game) starts the storm and applies the
 * view and camouflage changes in the spotting; every screen applies the mobility change to the tanks it drives.
 */
import * as THREE from 'three';

export const STORM_VIEW = 0.5;        // sandstorm: view range multiplier
export const STORM_CAMO = 1.2;        // sandstorm: camouflage multiplier
export const BLIZZARD_MOBILITY = 0.7; // blizzard: top speed and acceleration multiplier (−30%)
const IN = 6, FULL = 60, OUT = 8, END = IN + FULL + OUT;

const KINDS = {
  sand: {
    fog: 0xb08c62, hemi: 0xe0b47e, dome: 0xc9a878, near: 22, far: 300, sun: 0.55, flakes: 0,
    puff: (sh) => [[sh * 1.25, sh, sh * 0.72], [sh * 1.3, sh * 1.05, sh * 0.78]], puffShade: [0.42, 0.12], puffA: 0.45,
    sound: { roar: 220, howl: [640, 5, 0.9], howl2: [980, 7, 0.45], hiss: [3200, 0.32], sweep: [2000, 5200, 3200] },
  },
  snow: {
    fog: 0xa3afc2, hemi: 0xd0dcee, dome: 0xaeb9cb, near: 24, far: 420, sun: 0.5, flakes: 2400,
    puff: (sh) => [[sh, sh * 1.02, sh * 1.06], [sh, sh * 1.02, sh * 1.06]], puffShade: [0.72, 0.12], puffA: 0.4,
    sound: { roar: 160, howl: [430, 9, 1.0], howl2: [720, 12, 0.5], hiss: [4600, 0.2], sweep: [3000, 6500, 4600] },
  },
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Storm {
  constructor(game, kind, seed) {
    this.g = game; this.kind = kind; this.K = KINDS[kind]; this.t = 0; this.done = false; this.k = 0;
    const K = this.K, rng = mulberry(seed), sc = game.scene;
    const a = rng() * Math.PI * 2;
    this.wind = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));     // the wind's direction (same on every screen)
    this.objs = [];
    // ---- the haze: a dome round the camera that hides the sky and the far distance
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(560, K.far + 140), 24, 12), new THREE.MeshBasicMaterial({ color: K.dome, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.dome.renderOrder = 2;          // after the night sky (its stars), under the nearer scenery (depth test)
    sc.add(this.dome); this.objs.push(this.dome);
    // ---- blizzard: cut-paper snowflakes round the camera, falling and driven sideways by the wind
    const n = Math.round(K.flakes * (game.quality < 1 ? 0.55 : 1));
    if (n) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      this.flakeMat = mat;
      this.flakes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
      this.flakes.frustumCulled = false;
      this.flakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const tones = [0xffffff, 0xf2f6fb, 0xe4ecf6, 0xfafcff];
      this.fd = [];
      for (let i = 0; i < n; i++) {
        this.fd.push({ x: (rng() - 0.5) * 80, y: rng() * 40 - 8, z: (rng() - 0.5) * 80, s: 0.22 + rng() * 0.3, fall: 3 + rng() * 4, sp: 0.7 + rng() * 0.6, spin: rng() * 6.28, spinV: (rng() - 0.5) * 8 });
        this.flakes.setColorAt(i, new THREE.Color(tones[i % tones.length]));
      }
      sc.add(this.flakes); this.objs.push(this.flakes);
      this.q = new THREE.Quaternion(); this.qz = new THREE.Quaternion(); this.zAxis = new THREE.Vector3(0, 0, 1);
      this.m4 = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.sv = new THREE.Vector3();
    }
    this.cam0 = game.camera.position.clone();
    // ---- the light and fog the storm pulls toward
    this.base = { fog: sc.fog.color.clone(), near: sc.fog.near, far: sc.fog.far, hemi: game.hemi.color.clone(), hemiI: game.hemi.intensity, sunI: game.sun.intensity };
    this.fogTo = new THREE.Color(K.fog); this.hemiTo = new THREE.Color(K.hemi);
    this.domeFrom = sc.fog.color.clone(); this.domeTo = new THREE.Color(K.dome);
    this.sound();
  }

  /** How strong the storm is now (0..1). */
  strength(t) { return smooth(0, IN, t) * (1 - smooth(IN + FULL, END, t)); }
  /** The sandstorm's spotting changes are on while the storm is properly up. */
  get active() { return !this.done && this.k > 0.5; }
  /** Mobility multiplier right now (the blizzard eases in and out with the storm). */
  get mobility() { return this.kind === 'snow' && !this.done ? 1 - (1 - BLIZZARD_MOBILITY) * smooth(0.1, 0.9, this.k) : 1; }

  // ---------------------------------------------------------------- sound
  sound() {
    const A = this.g.audio, ctx = A?.ctx, P = this.K.sound;
    if (!ctx || !A.bus) return;
    const out = ctx.createGain(); out.gain.value = 0; out.connect(A.bus.ambience);
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.985 * b + 0.015 * w; d[i] = w * 0.5 + b * 6; } }
    const layer = (type, f, q, g) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gg = ctx.createGain(); gg.gain.value = g;
      s.connect(fl).connect(gg).connect(out); s.start(ctx.currentTime, Math.random() * 3);
      return { s, fl, gg, f, g };
    };
    this.snd = {
      out,
      roar: layer('lowpass', P.roar, 0.7, 1.1),                 // the deep body of the storm
      howl: layer('bandpass', P.howl[0], P.howl[1], P.howl[2]),  // the wind singing over the ground
      howl2: layer('bandpass', P.howl2[0], P.howl2[1], P.howl2[2]),
      hiss: layer('highpass', P.hiss[0], 0.6, P.hiss[1]),       // sand or snow hissing against the armour
      gustT: 1.5,
    };
  }
  updateSound(dt) {
    const S = this.snd, ctx = this.g.audio?.ctx, P = this.K.sound;
    if (!S || !ctx) return;
    const now = ctx.currentTime, k = this.k, t = this.t;
    const gust = 0.65 + 0.35 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1) + 0.15 * Math.sin(t * 2.3);
    S.out.gain.setTargetAtTime(1.2 * k, now, 0.3);
    S.roar.gg.gain.setTargetAtTime(S.roar.g * (0.7 + 0.5 * gust), now, 0.2);
    S.howl.fl.frequency.setTargetAtTime(S.howl.f * (0.75 + 0.55 * gust), now, 0.25);
    S.howl.gg.gain.setTargetAtTime(S.howl.g * gust * gust, now, 0.25);
    S.howl2.fl.frequency.setTargetAtTime(S.howl2.f * (0.8 + 0.5 * gust), now, 0.3);
    S.hiss.gg.gain.setTargetAtTime(S.hiss.g * (0.6 + 0.6 * gust), now, 0.15);
    // a gust whoosh every few seconds: a sweep of the hiss filter up and back
    if ((S.gustT -= dt) <= 0 && k > 0.3) {
      S.gustT = 2.5 + Math.random() * 4;
      const f = S.hiss.fl.frequency, [f0, f1, f2] = P.sweep;
      f.cancelScheduledValues(now); f.setValueAtTime(f0, now); f.linearRampToValueAtTime(f1, now + 0.9); f.linearRampToValueAtTime(f2, now + 2.2);
      const g = S.hiss.gg.gain; g.cancelScheduledValues(now); g.setValueAtTime(S.hiss.g, now); g.linearRampToValueAtTime(S.hiss.g * 2.6, now + 0.8); g.linearRampToValueAtTime(S.hiss.g, now + 2.2);
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (this.done) return;
    const g = this.g, K = this.K, t = (this.t += dt), k = (this.k = this.strength(t)), sc = g.scene, B = this.base, cam = g.camera.position;
    // fog, haze and light
    sc.fog.color.copy(B.fog).lerp(this.fogTo, k);
    sc.fog.near = B.near + (K.near - B.near) * k;
    sc.fog.far = B.far + (Math.min(B.far, K.far) - B.far) * k;
    g.hemi.color.copy(B.hemi).lerp(this.hemiTo, k * 0.6);
    g.hemi.intensity = B.hemiI * (1 + 0.15 * k);
    g.sun.intensity = B.sunI * (1 - K.sun * k);
    this.dome.position.copy(cam);
    this.dome.material.opacity = 0.97 * k;
    this.dome.material.color.copy(this.domeFrom).lerp(this.domeTo, k);
    const gust = 0.8 + 0.4 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
    // snowflakes: a box of flakes that travels with the camera (wrapping round it), each a little paper square
    // facing the camera and turning as it tumbles
    if (this.flakes) {
      this.flakeMat.opacity = 0.95 * smooth(0.05, 0.6, k);
      this.flakes.visible = k > 0.02;
      if (this.flakes.visible) {
        const W = this.wind, mv = cam.clone().sub(this.cam0); this.cam0.copy(cam);
        const wrap = (v, h) => ((((v + h) % (2 * h)) + 2 * h) % (2 * h)) - h, M = this.m4, p = this.p, sv = this.sv, ws = 24 * gust * (0.5 + 0.5 * k);
        for (let i = 0; i < this.fd.length; i++) {
          const f = this.fd[i];
          f.x = wrap(f.x + W.x * ws * f.sp * dt - mv.x, 40); f.z = wrap(f.z + W.z * ws * f.sp * dt - mv.z, 40);
          f.y = wrap(f.y - f.fall * dt - mv.y - 12, 20) + 12;      // from 8 m below the camera to 32 m above
          f.spin += f.spinV * dt;
          p.set(cam.x + f.x, cam.y + f.y, cam.z + f.z);
          this.qz.setFromAxisAngle(this.zAxis, f.spin);
          this.q.copy(g.camera.quaternion).multiply(this.qz);
          M.compose(p, this.q, sv.set(f.s, f.s, f.s));
          this.flakes.setMatrixAt(i, M);
        }
        this.flakes.instanceMatrix.needsUpdate = true;
      }
    }
    // low clouds of dust or snow rolling over the ground round the camera (the fx smoke: soft, self-lit paper puffs)
    const nP = Math.round((g.quality < 1 ? 2 : 4) * k * Math.min(1, dt * 60));
    for (let i = 0; i < nP; i++) {
      const a = Math.random() * 6.283, r = 15 + Math.random() * 110, px = cam.x + Math.cos(a) * r - this.wind.x * 40, pz = cam.z + Math.sin(a) * r - this.wind.z * 40;
      const [c0, c1] = K.puff(K.puffShade[0] + Math.random() * K.puffShade[1]);
      g.fx.smoke.emit({ x: px, y: g.world.heightAt(px, pz) + 1 + Math.random() * 3, z: pz, vx: this.wind.x * (14 + Math.random() * 10) * gust, vy: 0.6 + Math.random(), vz: this.wind.z * (14 + Math.random() * 10) * gust, life: 5 + Math.random() * 3, s0: 8 + Math.random() * 6, s1: 26 + Math.random() * 14, c0, c1, a0: K.puffA * k, a1: 0, drag: 0.1 });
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
