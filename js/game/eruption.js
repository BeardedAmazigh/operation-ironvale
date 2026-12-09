/**
 * Paradise Island's random event: the volcano erupts.
 *
 * Timeline (seconds from the first rumble):
 *   0–6     the mountain rumbles: the ground shakes, the plume darkens, a warning banner.
 *   6       the blast: a white flash, a paper shockwave ring racing across the island, a paper mushroom of ash,
 *           and the whole island lit orange by the fire fountain.
 *   6–40    a lava fountain, glowing lava streams running down the upper flanks, and lava bombs: glowing rocks
 *           thrown in high arcs onto the island. An orange ring marks each landing spot a few seconds before.
 *   40–90   the fountain dies down, the streams cool from orange to dark crust, the light fades back to night.
 *
 * Every screen plays the same eruption from the same seed (a private battle's host sends it); only the host
 * deals the lava bombs' damage. Everything is low-poly, flat and self-lit, like the rest of the paper world.
 */
import * as THREE from 'three';
import { VOLCANO } from './island.js';

export const ERUPT_WARN = 6;          // rumbling before the blast
const BOMB_END = 40;                  // last bomb launch
const END = 92;                       // all back to normal
const BOMB_R = 11;                    // blast radius of a lava bomb (m)
const BOMB_DMG = 520;                 // at the centre, before armour
const RING_LEAD = 3;                  // the landing ring shows this long before the impact

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Eruption {
  constructor(game, seed) {
    this.g = game; this.w = game.world; this.t = 0; this.done = false;
    const w = this.w, I = w.island, C = VOLCANO, rng = mulberry(seed);
    this.top = new THREE.Vector3(C.x, (I.lavaY || w.heightAt(C.x, C.z)) + 2, C.z);
    this.objs = [];
    const add = (o) => { w.scene.add(o); this.objs.push(o); return o; };

    // ---- lava bombs: launched in volleys, landing on dry land round the volcano (none on the flag square's centre)
    this.bombs = [];
    const N = game.quality < 1 ? 46 : 64;
    for (let i = 0; i < N; i++) {
      let x = 0, z = 0;
      for (let k = 0; k < 40; k++) {
        const a = rng() * Math.PI * 2, r = 70 + 340 * Math.sqrt(rng());
        x = C.x + Math.cos(a) * r; z = C.z + Math.sin(a) * r;
        if (w.groundAt(x, z) !== 2 && w.heightAt(x, z) > 0.5) break;
      }
      const volley = rng() < 0.55 ? ERUPT_WARN + rng() * 6 : ERUPT_WARN + rng() * (BOMB_END - ERUPT_WARN);
      const ft = 4.5 + rng() * 2.5;
      this.bombs.push({ t0: volley, ft, x, z, y: w.heightAt(x, z), peak: 110 + rng() * 110, spin: [rng() * 4 - 2, rng() * 4 - 2], s: 1.1 + rng() * 1.1, state: 0, mesh: null, ring: null });
    }
    this.bombs.sort((a, b) => a.t0 + a.ft - (b.t0 + b.ft));
    this.bombGeo = new THREE.IcosahedronGeometry(1, 0);
    this.bombMat = new THREE.MeshStandardMaterial({ color: 0x2a1c16, emissive: 0xff5410, emissiveIntensity: 1.4, flatShading: true, roughness: 0.9 });
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
    this.ringFill = new THREE.CircleGeometry(0.86, 40).rotateX(-Math.PI / 2);

    // ---- lava streams down the upper flanks, from the rim to just above the balconies (they never reach the ledges)
    this.streams = [];
    const streamMat = this.streamMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
    const nS = 9;
    for (let i = 0; i < nS; i++) {
      let a = (i / nS) * Math.PI * 2 + rng() * 0.4;
      const pts = [];
      for (let r = C.rim - 2; r < C.R; r += 2.5) {
        a += (rng() - 0.5) * 0.03;
        const x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r, y = w.heightAt(x, z);
        if (y < 7 + C.H * C.hb + 12) break;            // stop well above the balcony ledge
        pts.push([x, y, z, a]);
      }
      if (pts.length < 4) continue;
      const pos = [], idx = [];
      pts.forEach(([x, y, z, aa], k) => {
        const wd = 2.2 + 1.6 * Math.sin((k / pts.length) * Math.PI) + rng() * 0.6, tx = -Math.sin(aa) * wd, tz = Math.cos(aa) * wd;
        pos.push(x - tx, w.heightAt(x - tx, z - tz) + 0.5, z - tz, x + tx, w.heightAt(x + tx, z + tz) + 0.5, z + tz);
        if (k) { const b = (k - 1) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
      geo.setDrawRange(0, 0);
      const m = add(new THREE.Mesh(geo, streamMat));
      m.frustumCulled = false;
      this.streams.push({ m, n: idx.length, delay: rng() * 4 });
    }

    // ---- the shockwave: a flat paper ring racing out across the island
    this.wave = add(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })));
    this.wave.position.set(C.x, 14, C.z);
    this.wave.visible = false;

    // ---- the island lit by the fire: a big warm light over the crater, and the sky, fog and fill pulled to orange
    this.light = add(new THREE.PointLight(0xff7a30, 0, 1500, 1));
    this.light.position.set(C.x, this.top.y + 50, C.z);
    const sc = game.scene;
    this.base = { fog: sc.fog.color.clone(), hemi: game.hemi.color.clone(), hemiG: game.hemi.groundColor.clone(), hemiI: game.hemi.intensity, sun: game.sun.color.clone(), exp: game.renderer.toneMappingExposure };
    this.hot = { fog: new THREE.Color('#7a3c34'), hemi: new THREE.Color('#ffae7a'), hemiG: new THREE.Color('#8a3c1c'), sun: new THREE.Color('#ffc9a0') };
  }

  /** How hard the fire lights the island (0..1) at time t. */
  heat(t) {
    if (t < ERUPT_WARN) return 0.12 * smooth(0, ERUPT_WARN, t) * (0.7 + 0.3 * Math.sin(t * 9));
    return smooth(ERUPT_WARN, ERUPT_WARN + 0.6, t) * (1 - smooth(BOMB_END - 5, END - 8, t));
  }

  update(dt) {
    if (this.done) return;
    const g = this.g, w = this.w, I = w.island, t0 = this.t, t = (this.t += dt), C = VOLCANO, top = this.top, cam = g.camera.position;
    const dist = Math.hypot(cam.x - C.x, cam.z - C.z), near = Math.max(0.25, 1 - dist / 700);
    // --- the rumble
    if (t < ERUPT_WARN) {
      g.shake = Math.max(g.shake, (0.08 + 0.25 * (t / ERUPT_WARN)) * near);
      if (Math.floor(t0 / 2) !== Math.floor(t / 2)) g.audio.explosion?.(top, 1.4);
      if (I.fx) I.fx.activity = 0.4 * (t / ERUPT_WARN);
    }
    // --- the blast
    if (t0 < ERUPT_WARN && t >= ERUPT_WARN) {
      g.audio.explosion?.(top, 2.2); g.audio.explosion?.(top.clone().setY(top.y + 40), 2.2);
      g.shake = Math.max(g.shake, 1.6 * near);
      g.fx.mushroom(top.clone().setY(top.y + 6), 46, g.quality < 1);
      g.fx.glow.emit({ x: top.x, y: top.y + 20, z: top.z, life: 0.5, s0: 160, s1: 260, c0: [1, 0.96, 0.8], c1: [1, 0.6, 0.2], a0: 1, a1: 0 });
      this.wave.visible = true;
      g.banner('ERUPTION!', 'Lava bombs are falling · an orange ring marks where each one lands · keep moving');
    }
    if (t >= ERUPT_WARN) {
      if (I.fx) I.fx.activity = 0.4 + 0.6 * (1 - smooth(BOMB_END, END - 10, t));
      // the shockwave ring
      const u = (t - ERUPT_WARN) / 3.2;
      if (u < 1) { this.wave.scale.setScalar(20 + u * 620); this.wave.material.opacity = 0.85 * (1 - u); } else this.wave.visible = false;
      // the fire fountain: glowing paper sparks thrown high, falling back on the cone
      const fount = 1 - smooth(BOMB_END - 8, BOMB_END + 10, t);
      const n = Math.round((g.quality < 1 ? 10 : 22) * fount * Math.min(1, dt * 60));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, sp = 6 + Math.random() * 16;
        g.fx.glow.emit({ x: top.x + Math.cos(a) * 6, y: top.y, z: top.z + Math.sin(a) * 6, vx: Math.cos(a) * sp, vy: 35 + Math.random() * 45, vz: Math.sin(a) * sp, life: 2.5 + Math.random() * 2, s0: 5 + Math.random() * 4, s1: 2, c0: [1, 0.85, 0.4], c1: [0.95, 0.25, 0.04], a0: 1, a1: 0.2, grav: 22, drag: 0.15 });
      }
      if (Math.random() < 0.5 * fount) g.fx.smoke.emit({ x: top.x + (Math.random() - 0.5) * 20, y: top.y + 10, z: top.z + (Math.random() - 0.5) * 20, vx: 2 + Math.random() * 3, vy: 18 + Math.random() * 12, vz: 1 + Math.random() * 2, life: 10, s0: 18, s1: 60, c0: [0.14, 0.12, 0.11], c1: [0.32, 0.3, 0.29], a0: 0.85, a1: 0, drag: 0.15 });
      // the lava streams: run down over ~12 s, glow, then cool to a dark crust
      const cool = smooth(BOMB_END - 5, END - 5, t);
      for (const S of this.streams) {
        const k = smooth(ERUPT_WARN + S.delay, ERUPT_WARN + S.delay + 12, t);
        S.m.geometry.setDrawRange(0, Math.floor((k * S.n) / 6) * 6);
      }
      const f = 0.85 + 0.15 * Math.sin(t * 6.1) * Math.sin(t * 2.3);
      this.streamMat.color.setRGB(1 * f * (1 - cool) + 0.22 * cool, (0.42 * f) * (1 - cool) + 0.12 * cool, 0.08 * (1 - cool) + 0.09 * cool);
    }
    // --- the light on the island
    const h = this.heat(t), fl = 0.88 + 0.12 * Math.sin(t * 7.7) * Math.sin(t * 3.3), B = this.base, H = this.hot, sc = g.scene;
    this.light.intensity = 5200 * h * fl;
    sc.fog.color.copy(B.fog).lerp(H.fog, h * 0.85);
    g.hemi.color.copy(B.hemi).lerp(H.hemi, h * 0.7); g.hemi.groundColor.copy(B.hemiG).lerp(H.hemiG, h * 0.6);
    g.hemi.intensity = B.hemiI * (1 + 0.15 * h);
    g.sun.color.copy(B.sun).lerp(H.sun, h * 0.5);
    g.renderer.toneMappingExposure = B.exp * (1 + 0.06 * h);
    // --- lava bombs
    for (const b of this.bombs) {
      if (b.state === 2 || t < b.t0) continue;
      const k = (t - b.t0) / b.ft;
      if (b.state === 0) {
        b.state = 1;
        b.mesh = new THREE.Mesh(this.bombGeo, this.bombMat); b.mesh.scale.setScalar(b.s); w.scene.add(b.mesh);
      }
      if (!b.ring && t > b.t0 + b.ft - RING_LEAD) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
        const fill = new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false });
        b.ring = new THREE.Group();
        b.ring.add(new THREE.Mesh(this.ringGeo, mat), new THREE.Mesh(this.ringFill, fill));
        b.ring.position.set(b.x, b.y + 0.35, b.z); b.ring.scale.setScalar(BOMB_R);
        w.scene.add(b.ring);
      }
      if (b.ring) { const p = (b.t0 + b.ft - t) / RING_LEAD; b.ring.children[0].material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(t * (8 + (1 - p) * 10))); b.ring.children[1].material.opacity = 0.1 + 0.22 * (1 - p); }
      if (k >= 1) { this.impact(b); continue; }
      const x = top.x + (b.x - top.x) * k, z = top.z + (b.z - top.z) * k, y = top.y + (b.y - top.y) * k + 4 * b.peak * k * (1 - k);
      b.mesh.position.set(x, y, z);
      b.mesh.rotation.x += b.spin[0] * dt; b.mesh.rotation.z += b.spin[1] * dt;
      if (Math.random() < 0.8) g.fx.glow.emit({ x, y, z, vy: 0.5, life: 0.5, s0: 4 * b.s, s1: 1.5, c0: [1, 0.75, 0.3], c1: [1, 0.3, 0.05], a0: 0.9, a1: 0 });
      if (Math.random() < 0.6) g.fx.smoke.emit({ x, y, z, vx: 0, vy: 1, vz: 0, life: 3, s0: 2.5 * b.s, s1: 9, c0: [0.16, 0.14, 0.13], c1: [0.35, 0.33, 0.31], a0: 0.7, a1: 0, drag: 0.4 });
    }
    if (t >= END) this.dispose();
  }

  /** A bomb lands: a paper blast and scorch on every screen; damage (host only, like artillery: cover stops it). */
  impact(b) {
    const g = this.g, w = this.w, p = new THREE.Vector3(b.x, b.y, b.z);
    b.state = 2;
    w.scene.remove(b.mesh); b.mesh = null;
    if (b.ring) { w.scene.remove(b.ring); b.ring.children.forEach((m) => m.material.dispose()); b.ring = null; }
    g.explodeFx(p, BOMB_R * 0.8, true);
    g.fx.decals.add(w, p.x, p.z, 1, 0, 9, 9, [0.2, 0.06, 0.02], 0.85, 160);   // a glowing-red scorch
    for (let i = 0; i < 10; i++) { const a = Math.random() * 6.283, sp = 6 + Math.random() * 10; g.fx.glow.emit({ x: p.x, y: p.y + 1, z: p.z, vx: Math.cos(a) * sp, vy: 8 + Math.random() * 10, vz: Math.sin(a) * sp, life: 1 + Math.random() * 0.6, s0: 2.6, s1: 0.8, c0: [1, 0.8, 0.35], c1: [1, 0.3, 0.05], a0: 1, a1: 0, grav: 20 }); }
    const from = p.clone().setY(p.y + 0.8);
    for (const v of g.vehicles) {
      if (!v.alive) continue;
      const c = v.center, d = Math.max(0, p.distanceTo(c) - v.radius * 0.6);
      if (d >= BOMB_R) continue;
      if (w.raycastTerrain(from, c)) continue;
      v.lavaBombAt = g.time;                        // for the kill message (every screen)
      const armorRef = (v.spec.armor.roof + v.spec.armor.side) / 2, dmg = BOMB_DMG * (1 - d / BOMB_R) - armorRef * 0.35;
      if (dmg <= 0) continue;
      if (v === g.player) g.msg(`LAVA BOMB −${Math.round(dmg)}`, 'hurt');
      if (!g.netClient) g.applyDamage(v, dmg, null, p);
    }
  }

  /** Everything back as it was (also when the battle ends or the map changes mid-eruption). */
  dispose() {
    if (this.done) return;
    this.done = true;
    const g = this.g, w = this.w, B = this.base;
    for (const o of this.objs) { w.scene.remove(o); o.geometry?.dispose(); }
    for (const b of this.bombs) { if (b.mesh) w.scene.remove(b.mesh); if (b.ring) w.scene.remove(b.ring); }
    this.bombGeo.dispose(); this.bombMat.dispose(); this.ringGeo.dispose(); this.ringFill.dispose(); this.streamMat.dispose();
    g.scene.fog.color.copy(B.fog); g.hemi.color.copy(B.hemi); g.hemi.groundColor.copy(B.hemiG); g.hemi.intensity = B.hemiI;
    g.sun.color.copy(B.sun); g.renderer.toneMappingExposure = B.exp;
    if (w.island?.fx) w.island.fx.activity = 0;
  }
}
