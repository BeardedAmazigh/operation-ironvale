import * as THREE from 'three';
import { paperMaterial, paperize } from './paper.js';

function radial(stops, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** One draw call per system: GPU points with per-particle size, colour and alpha. */
class Particles {
  constructor(scene, cap, tex, additive) {
    this.cap = cap;
    this.n = 0;
    this.d = new Float32Array(cap * 20); // px py pz vx vy vz age life s0 s1 r0 g0 b0 r1 g1 b1 a0 a1 grav drag
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { map: { value: tex }, scale: { value: 500 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 100 }, fogFar: { value: 500 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float psize; attribute vec4 pcolor; varying vec4 vC; varying float vF; uniform float scale; uniform float fogNear; uniform float fogFar;
        void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(512.0, psize * scale / max(0.5, -mv.z)); vF = smoothstep(fogNear, fogFar, -mv.z); vC.a *= smoothstep(1.5, 9.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogColor; varying vec4 vC; varying float vF;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); ${additive
          ? 'gl_FragColor = vec4(vC.rgb * t.rgb, vC.a * t.a * (1.0 - vF));'
          : 'gl_FragColor = vec4(mix(vC.rgb * t.rgb, fogColor, vF * 0.8), vC.a * t.a);'} }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(o) {
    if (this.n >= this.cap) return;
    const d = this.d, i = this.n++ * 20, c0 = o.c0 || [1, 1, 1], c1 = o.c1 || c0;
    d.set([o.x, o.y, o.z, o.vx || 0, o.vy || 0, o.vz || 0, 0, o.life || 1, o.s0 || 1, o.s1 ?? o.s0 ?? 1, c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], o.a0 ?? 1, o.a1 ?? 0, o.grav || 0, o.drag || 0], i);
  }
  update(dt) {
    const d = this.d;
    for (let k = 0; k < this.n; k++) {
      const i = k * 20;
      d[i + 6] += dt;
      if (d[i + 6] >= d[i + 7]) { // swap-remove
        this.n--;
        if (k !== this.n) d.copyWithin(i, this.n * 20, this.n * 20 + 20);
        k--;
        continue;
      }
      const drag = Math.exp(-d[i + 19] * dt);
      d[i + 3] *= drag; d[i + 4] = d[i + 4] * drag - d[i + 18] * dt; d[i + 5] *= drag;
      d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
      const t = d[i + 6] / d[i + 7];
      this.pos[k * 3] = d[i]; this.pos[k * 3 + 1] = d[i + 1]; this.pos[k * 3 + 2] = d[i + 2];
      this.size[k] = d[i + 8] + (d[i + 9] - d[i + 8]) * Math.sqrt(t);
      this.col[k * 4] = d[i + 10] + (d[i + 13] - d[i + 10]) * t;
      this.col[k * 4 + 1] = d[i + 11] + (d[i + 14] - d[i + 11]) * t;
      this.col[k * 4 + 2] = d[i + 12] + (d[i + 15] - d[i + 12]) * t;
      this.col[k * 4 + 3] = (d[i + 16] + (d[i + 17] - d[i + 16]) * t) * Math.min(1, t * 12);
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = g.attributes.pcolor.needsUpdate = g.attributes.psize.needsUpdate = true;
  }
  clear() { this.n = 0; }
}

/** Ring buffer of ground quads: track marks and scorch decals that fade out. */
class Decals {
  constructor(scene, cap = 1600) {
    this.cap = cap; this.i = 0;
    this.pos = new Float32Array(cap * 12);
    this.col = new Float32Array(cap * 16);
    this.meta = new Float32Array(cap * 3); // age, life, baseAlpha
    const idx = [];
    for (let k = 0; k < cap; k++) idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }
  add(world, x, z, fx, fz, len, wid, rgb, alpha, life) {
    const k = this.i, rx = -fz, rz = fx;
    this.i = (this.i + 1) % this.cap;
    const pts = [[-len / 2, -wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2], [-len / 2, wid / 2]];
    pts.forEach(([a, b], j) => {
      const px = x + fx * a + rx * b, pz = z + fz * a + rz * b;
      this.pos.set([px, world.heightAt(px, pz) + 0.05, pz], k * 12 + j * 3);
      this.col.set([rgb[0], rgb[1], rgb[2], alpha], k * 16 + j * 4);
    });
    this.meta.set([0, life, alpha], k * 3);
    this.dirty = true;
  }
  update(dt) {
    for (let k = 0; k < this.cap; k++) {
      const m = k * 3;
      if (this.meta[m + 1] <= 0) continue;
      this.meta[m] += dt;
      const a = this.meta[m + 2] * Math.max(0, 1 - this.meta[m] / this.meta[m + 1]);
      for (let j = 0; j < 4; j++) this.col[k * 16 + j * 4 + 3] = a;
      if (a <= 0) this.meta[m + 1] = 0;
    }
    const g = this.mesh.geometry;
    g.attributes.color.needsUpdate = true;
    if (this.dirty) { g.attributes.position.needsUpdate = true; this.dirty = false; }
  }
}


// ---------------------------------------------------------------- artillery mushroom clouds
/**
 * Cartoon mushroom clouds of layered cut paper for artillery impacts (purely cosmetic).
 * Every puff of every cloud is one instance of a single faceted, ink-outlined paper blob: one draw call
 * for all clouds on screen. Colours step in flat paper tiers, warm at the base, smoky at the cap.
 * Stages: flash + ground ring -> stem rises -> cap rolls out -> peak (puffs bob) -> darken, swell, pop away.
 * Pool: MAX clouds at once; a new impact reuses the oldest. Phones use half the puffs.
 */
const MUSH_MAX = 6, MUSH_LIFE = 3.6;
const TIER = ['#ffd24a', '#ff9a2a', '#ea6a26', '#c4602f', '#8f6a54', '#5c524e', '#47403e'].map((c) => new THREE.Color(c));
const SOOT = new THREE.Color('#2e2a29');
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3);
const easeBack = (x) => { if (x <= 0) return 0; if (x >= 1) return 1; const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };

/** Puff layout in units of the blast radius: [kind, angle/index, x, y, z, size, colour tier, birth time]. */
function mushroomLayout(lite) {
  const P = [], rnd = (() => { let s = 9; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const ring = (n, r, y, size, tier, tb, kind) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rnd() * 0.4; P.push({ kind, a, r, y: y + (rnd() - 0.5) * 0.12, size: size * (0.85 + rnd() * 0.3), tier, tb: tb + rnd() * 0.08, spin: rnd() * 6 }); } };
  const k = lite ? 0.5 : 1;
  ring(Math.round(12 * k), 1.25, 0.12, 0.34, 4, 0.02, 'base');            // ground surge, dusty
  ring(Math.round(5 * k + 1), 0.25, 0.25, 0.42, 0, 0.0, 'core');           // fireball at the root
  for (let i = 0; i < Math.round(8 * k + 1); i++) P.push({ kind: 'stem', a: rnd() * 6.28, r: 0.1 + rnd() * 0.08, y: 0.35 + i * (1.3 / Math.round(8 * k + 1)), size: 0.36 + rnd() * 0.1, tier: i < 2 ? 1 : i < 5 ? 2 : 3, tb: 0.08 + i * 0.07, spin: rnd() * 6 });
  ring(Math.round(12 * k), 0.85, 1.72, 0.52, 3, 0.45, 'cap');              // rolling rim of the cap
  ring(Math.round(7 * k), 0.45, 2.02, 0.58, 5, 0.6, 'cap');                // upper cap
  P.push({ kind: 'cap', a: 0, r: 0, y: 2.18, size: 0.7, tier: 6, tb: 0.7, spin: 1 });
  ring(Math.round(6 * k), 0.62, 1.55, 0.4, 2, 0.5, 'cap');                 // glowing underside
  return P;
}

class MushroomClouds {
  constructor(scene, lite) {
    this.layout = mushroomLayout(lite);
    const per = this.layout.length;
    // hand-cut blob: a faceted ball with jittered corners, inked by the paper shader
    let g = new THREE.IcosahedronGeometry(1, 1);
    const pos = g.attributes.position, seen = new Map();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      if (!seen.has(key)) seen.set(key, 0.82 + Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.3);
      const f = seen.get(key);
      pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.92, pos.getZ(i) * f);
    }
    g = g.toNonIndexed(); g.computeVertexNormals();
    g = paperize(g, { lines: true, strokes: true });
    const mat = paperMaterial(0xffffff, { vertexColors: false, ink: 0.9, grain: 1.2, emissive: 0xffffff, emissiveIntensity: 0.42 });
    // self-lit in each puff's own colour (keeps the paper tiers saturated at night instead of washing them out)
    const pc = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => { pc(sh, r); sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor;'); };
    mat.customProgramCacheKey = () => 'mushroom-paper';
    // see-through: the battlefield (and the cloud's own far side) shows through the paper puffs
    mat.transparent = true; mat.opacity = 0.7; mat.depthWrite = false;
    this.mesh = new THREE.InstancedMesh(g, mat, MUSH_MAX * per);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MUSH_MAX * per * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 3;
    this.per = per;
    this.clouds = [];
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MUSH_MAX * per; i++) this.mesh.setMatrixAt(i, this.zero);
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.sv = new THREE.Vector3(); this.c = new THREE.Color();
  }
  spawn(p, radius) {
    let slot = this.clouds.length < MUSH_MAX ? this.clouds.length : this.clouds.reduce((o, c, i, a) => (c.t > a[o].t ? i : o), 0);
    const cl = { p: p.clone(), S: radius * 0.85 * 0.8, t: 0, seed: Math.random() * 6, slot };
    if (slot === this.clouds.length) this.clouds.push(cl); else this.clouds[slot] = cl;
  }
  update(dt) {
    if (!this.clouds.length) return;
    const L = this.layout, per = this.per, m = this.m, mesh = this.mesh;
    for (let ci = this.clouds.length - 1; ci >= 0; ci--) {
      const cl = this.clouds[ci], t = (cl.t += dt), S = cl.S, base = cl.slot * per;
      if (t > MUSH_LIFE) { for (let i = 0; i < per; i++) mesh.setMatrixAt(base + i, this.zero); this.clouds[ci] = { ...cl, dead: true, t: 1e9 }; continue; }
      const rise = ease((t - 0.08) / 0.75), capOut = easeBack((t - 0.45) / 0.9), swell = 1 + 0.25 * ease((t - 2.2) / 1.4), dark = ease((t - 1.9) / 1.6);
      for (let i = 0; i < per; i++) {
        const d = L[i];
        let x = Math.cos(d.a + cl.seed) * d.r, z = Math.sin(d.a + cl.seed) * d.r, y = d.y, sz = d.size * easeBack((t - d.tb) / 0.35);
        if (d.kind === 'base') { const k = ease(t / 0.55); x *= 0.3 + 0.7 * k; z *= 0.3 + 0.7 * k; sz *= 1.2 - 0.5 * ease((t - 0.6) / 1.5); }
        else if (d.kind === 'core') { sz *= 1.25 - 0.6 * ease((t - 0.3) / 1); }
        else if (d.kind === 'stem') { y = 0.2 + (d.y - 0.2) * rise; }
        else { y = 0.35 + (d.y - 0.35) * rise; x *= 0.35 + 0.65 * capOut; z *= 0.35 + 0.65 * capOut; }
        // peak: puffs roll and bob a little; dissipation: everything swells, darkens, then pops away one by one
        const bob = 1 + 0.05 * Math.sin(t * 3.1 + d.spin * 2);
        const pop = 1 - easeBack((t - (2.55 + (d.spin / 6) * 0.75)) / 0.4);
        sz *= bob * swell * Math.max(0, pop);
        y += 0.15 * dark * (d.kind === 'base' ? 0 : 1);
        this.v.set(cl.p.x + x * S * swell, cl.p.y + y * S, cl.p.z + z * S * swell);
        this.e.set(0, d.spin + t * 0.25, 0); this.q.setFromEuler(this.e);
        this.sv.set(sz * S, sz * S * (d.kind === 'cap' ? 0.8 : 1), sz * S);
        m.compose(this.v, this.q, this.sv);
        mesh.setMatrixAt(base + i, m);
        // flat paper colour tiers; the fireball fades from yellow to orange, then everything sinks to soot
        const tier = d.kind === 'core' ? Math.min(2, Math.floor(t * 2.2)) : d.tier;
        this.c.copy(TIER[tier]).lerp(SOOT, dark * (0.35 + 0.1 * tier));
        mesh.setColorAt(base + i, this.c);
      }
    }
    if (this.clouds.every((c) => c.dead)) this.clouds.length = 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    const soft = radial([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
    const fire = radial([[0, 'rgba(255,255,240,1)'], [0.3, 'rgba(255,220,140,0.9)'], [0.7, 'rgba(255,120,40,0.3)'], [1, 'rgba(255,60,0,0)']]);
    this.smoke = new Particles(scene, 2600, soft, false);
    this.glow = new Particles(scene, 2200, fire, true);
    this.decals = new Decals(scene);
    this.tracers = [];
    this.tracerGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 6).rotateZ(-Math.PI / 2).translate(-0.5, 0, 0);
    this.lights = [];
    this.debris = [];
    // flash lights: a fixed pool that always stays in the scene (dark when unused). The number of lights is part
    // of every material's shader, so adding/removing a light per flash recompiled all of them mid-battle
    // (multi-second freezes on some GPUs). With a constant count nothing recompiles.
    this.lightPool = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffa040, 0, 40, 1.6); scene.add(l); return l; });
  }
  /** Build effect objects that would otherwise be created on first use (their shaders compile at battle start). */
  prewarm(lite = false, at = null) {
    if (!this.mush) this.mush = new MushroomClouds(this.scene, lite);
    // one tracer of each colour in view for the compile pass; returns the clean-up
    const tmp = [0xff7a2a, 0xffd27a].map((c) => { const s = { ammoType: c === 0xff7a2a ? 'HE' : 'AP' }; this.tracer(s); if (at) s.tracer.position.copy(at); return s; });
    return () => tmp.forEach((s) => this.removeTracer(s));
  }
  setFog(fog, scale) {
    for (const p of [this.smoke, this.glow]) {
      p.uniforms.fogColor.value.copy(fog.color);
      p.uniforms.fogNear.value = fog.near;
      p.uniforms.fogFar.value = fog.far;
      p.uniforms.scale.value = scale;
    }
  }
  flashLight(pos, color = 0xffa040, intensity = 300, dur = 0.15, dist = 40) {
    // a free pool light, else the one closest to fading out
    let l = this.lightPool.find((x) => !this.lights.some((L) => L.l === x));
    if (!l) { const old = this.lights.reduce((a, b) => (b.dur - b.t < a.dur - a.t ? b : a)); l = old.l; this.lights.splice(this.lights.indexOf(old), 1); }
    l.color.set(color); l.intensity = intensity; l.distance = dist; l.position.copy(pos);
    this.lights.push({ l, t: 0, dur, i0: intensity });
  }

  muzzle(origin, dir, big = true) {
    // big: calibre-based blast scale (or a boolean for older callers)
    const k = typeof big === 'number' ? big : big ? 1 : 0.7;
    for (let i = 0; i < 26; i++) {
      const sp = (2 + Math.random() * 12) * k;
      this.smoke.emit({ x: origin.x + dir.x * Math.random() * 2, y: origin.y + dir.y * Math.random() * 2, z: origin.z + dir.z * Math.random() * 2,
        vx: dir.x * sp + (Math.random() - 0.5) * 3, vy: dir.y * sp + Math.random() * 1.5, vz: dir.z * sp + (Math.random() - 0.5) * 3,
        life: 2 + Math.random() * 2.5, s0: 0.8 * k, s1: (4 + Math.random() * 4) * k, c0: [0.74, 0.71, 0.65], c1: [0.55, 0.53, 0.5], a0: 0.55, a1: 0, drag: 2.2, grav: -0.4 });
    }
    for (let i = 0; i < 14; i++) {
      const sp = 6 + Math.random() * 18;
      this.glow.emit({ x: origin.x, y: origin.y, z: origin.z, vx: dir.x * sp + (Math.random() - 0.5) * 4, vy: dir.y * sp + (Math.random() - 0.5) * 4, vz: dir.z * sp + (Math.random() - 0.5) * 4,
        life: 0.12 + Math.random() * 0.1, s0: 2.6 * k, s1: 0.6, c0: [1, 0.85, 0.5], c1: [1, 0.35, 0.05], a0: 1, a1: 0, drag: 4 });
    }
    this.glow.emit({ x: origin.x + dir.x, y: origin.y + dir.y, z: origin.z + dir.z, life: 0.09, s0: 5 * k, s1: 3, c0: [1, 0.9, 0.7], a0: 1, a1: 0 });
    this.flashLight(origin, 0xffa040, 260 * k, 0.14, 45);
    // dust kicked up from the ground by the blast
    const gy = this.world.heightAt(origin.x, origin.z);
    if (origin.y - gy < 3.5) for (let i = 0; i < 14; i++) {
      const a = Math.random() * 6.283;
      this.smoke.emit({ x: origin.x + Math.cos(a), y: gy + 0.4, z: origin.z + Math.sin(a), vx: Math.cos(a) * 5, vy: 0.8, vz: Math.sin(a) * 5, life: 2.4, s0: 1.2, s1: 5, c0: [0.55, 0.48, 0.36], a0: 0.45, a1: 0, drag: 1.8 });
    }
  }

  /** Autocannon round: a short flash and a puff, no point light (lights are costly at 5 rounds a second). */
  /**
   * After the shot: smoke keeps curling out of the barrel tip for a while (it follows the barrel as the hull
   * rocks and the turret turns), thinning out; bigger guns smoke longer. Plus a slow, heavy cloud left hanging
   * in front of the muzzle that drifts up and spreads.
   */
  muzzleTrail(vehicle, k = 1, small = false) {
    const mz = vehicle.muzzles?.[(vehicle.barrelIdx + vehicle.muzzles.length - 1) % vehicle.muzzles.length];
    if (!mz) return;
    (this.trails ||= []).push({ mz, v: vehicle, t: 0, dur: small ? 0.7 : 1.4 + 1.3 * Math.min(1.6, k), k: small ? 0.35 : k, acc: 0 });
    if (this.trails.length > 24) this.trails.shift();
    if (small) return;
    const o = mz.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(1, 0, 0).transformDirection(mz.matrixWorld);
    for (let i = 0; i < 7; i++) {                 // the hanging cloud
      const f = 1.5 + Math.random() * 5 * k;
      this.smoke.emit({ x: o.x + d.x * f + (Math.random() - 0.5) * 1.5, y: o.y + d.y * f + Math.random() * 0.8, z: o.z + d.z * f + (Math.random() - 0.5) * 1.5,
        vx: d.x * 0.6 + (Math.random() - 0.5) * 0.5, vy: 0.35 + Math.random() * 0.4, vz: d.z * 0.6 + (Math.random() - 0.5) * 0.5,
        life: 4.5 + Math.random() * 3, s0: 2.2 * k, s1: (7 + Math.random() * 4) * k, c0: [0.72, 0.7, 0.66], c1: [0.6, 0.59, 0.58], a0: 0.38, a1: 0, drag: 0.8, grav: -0.15 });
    }
  }
  updateTrails(dt) {
    if (!this.trails?.length) return;
    const o = this.tmpO ||= new THREE.Vector3(), d = this.tmpD ||= new THREE.Vector3();
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const T = this.trails[i];
      T.t += dt;
      if (T.t >= T.dur || !T.v.root.parent) { this.trails.splice(i, 1); continue; }
      const fade = 1 - T.t / T.dur;
      T.acc += dt * (8 + 26 * fade) * (T.k > 0.5 ? 1 : 0.6);        // fewer puffs as it thins out
      if (T.acc < 1) continue;
      T.mz.getWorldPosition(o); d.set(1, 0, 0).transformDirection(T.mz.matrixWorld);
      while (T.acc >= 1) {
        T.acc -= 1;
        const sp = 0.4 + Math.random() * 0.9;
        this.smoke.emit({ x: o.x + d.x * 0.2, y: o.y + d.y * 0.2, z: o.z + d.z * 0.2,
          vx: d.x * sp + (Math.random() - 0.5) * 0.35, vy: d.y * sp + 0.5 + Math.random() * 0.5, vz: d.z * sp + (Math.random() - 0.5) * 0.35,
          life: 1.4 + Math.random() * 1.2, s0: 0.28 * T.k + 0.12, s1: (1.6 + Math.random() * 1.4) * T.k + 0.5,
          c0: [0.7, 0.68, 0.64], c1: [0.58, 0.57, 0.56], a0: 0.55 * fade + 0.1, a1: 0, drag: 1.4, grav: -0.55 });
      }
    }
  }

  muzzleSmall(origin, dir) {
    for (let i = 0; i < 4; i++) {
      const sp = 3 + Math.random() * 6;
      this.smoke.emit({ x: origin.x, y: origin.y, z: origin.z, vx: dir.x * sp + (Math.random() - 0.5) * 1.5, vy: dir.y * sp + Math.random() * 0.8, vz: dir.z * sp + (Math.random() - 0.5) * 1.5,
        life: 0.9 + Math.random() * 0.8, s0: 0.3, s1: 1.4 + Math.random(), c0: [0.76, 0.73, 0.67], c1: [0.6, 0.58, 0.55], a0: 0.4, a1: 0, drag: 2.5, grav: -0.3 });
    }
    for (let i = 0; i < 5; i++) {
      const sp = 4 + Math.random() * 10;
      this.glow.emit({ x: origin.x, y: origin.y, z: origin.z, vx: dir.x * sp + (Math.random() - 0.5) * 2, vy: dir.y * sp + (Math.random() - 0.5) * 2, vz: dir.z * sp + (Math.random() - 0.5) * 2,
        life: 0.06 + Math.random() * 0.05, s0: 0.9, s1: 0.3, c0: [1, 0.88, 0.55], c1: [1, 0.4, 0.08], a0: 1, a1: 0, drag: 4 });
    }
    this.glow.emit({ x: origin.x + dir.x * 0.4, y: origin.y + dir.y * 0.4, z: origin.z + dir.z * 0.4, life: 0.05, s0: 1.8, s1: 1, c0: [1, 0.92, 0.7], a0: 1, a1: 0 });
  }

  tracer(shell) {
    const color = shell.ammoType === 'HE' ? 0xff7a2a : 0xffd27a;
    // shared materials (one per colour): a material per shell, disposed on impact, freed its shader whenever no
    // other tracer was in flight, so the next shot recompiled it
    const mats = (this.tracerMats ||= new Map());
    if (!mats.has(color)) mats.set(color, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const m = new THREE.Mesh(this.tracerGeo, mats.get(color));
    if (shell.rapid) m.scale.set(2.6, 0.7, 0.7); else if (shell.big) m.scale.set(5, 2.2 * shell.big, 2.2 * shell.big); else m.scale.set(4, 1.4, 1.4);
    this.scene.add(m);
    shell.tracer = m;
  }
  orientTracer(shell) {
    if (!shell.tracer) return;
    shell.tracer.position.copy(shell.pos);
    shell.tracer.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), shell.vel.clone().normalize());
  }
  removeTracer(shell) {
    if (!shell.tracer) return;
    this.scene.remove(shell.tracer);
    shell.tracer = null;
  }

  sparks(p, n = 22, normal = null, color = [1, 0.8, 0.4]) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 16);
      if (normal && v.dot(normal) < 0) v.reflect(normal);
      this.glow.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y + 3, vz: v.z, life: 0.3 + Math.random() * 0.5, s0: 0.35, s1: 0.1, c0: color, c1: [1, 0.3, 0.05], a0: 1, a1: 0, grav: 18, drag: 1.2 });
    }
    this.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.12, s0: 2.5, s1: 0.5, c0: [1, 0.85, 0.6], a0: 1, a1: 0 });
    this.flashLight(p, 0xffc070, 80, 0.1, 18);
  }

  dirt(p, big = false) {
    const k = big ? 1.6 : 1;
    for (let i = 0; i < 24 * k; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, 5 + Math.random() * 12, (Math.random() - 0.5) * 6).multiplyScalar(k);
      this.smoke.emit({ x: p.x, y: p.y + 0.2, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: 1 + Math.random() * 1.6, s0: 0.5 * k, s1: (2.5 + Math.random() * 2) * k, c0: [0.38, 0.31, 0.22], c1: [0.55, 0.5, 0.42], a0: 0.85, a1: 0, grav: 9, drag: 1.2 });
    }
    for (let i = 0; i < 10; i++) this.smoke.emit({ x: p.x, y: p.y + 0.5, z: p.z, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 3, life: 2.5 + Math.random() * 2, s0: 1.5 * k, s1: 6 * k, c0: [0.5, 0.45, 0.36], a0: 0.4, a1: 0, drag: 0.8 });
  }

  explosion(p, size = 1) {
    for (let i = 0; i < 40 * size; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar((4 + Math.random() * 10) * size);
      this.glow.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: 0.35 + Math.random() * 0.5, s0: 3 * size, s1: 6 * size, c0: [1, 0.85, 0.5], c1: [0.9, 0.25, 0.05], a0: 1, a1: 0, drag: 3.5, grav: -2 });
    }
    for (let i = 0; i < 30 * size; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar((3 + Math.random() * 6) * size);
      this.smoke.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: 2.5 + Math.random() * 3, s0: 2 * size, s1: (7 + Math.random() * 6) * size, c0: [0.25, 0.22, 0.2], c1: [0.45, 0.43, 0.4], a0: 0.85, a1: 0, drag: 1.6, grav: -1.2 });
    }
    for (let i = 0; i < 26 * size; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize().multiplyScalar(10 + Math.random() * 20);
      this.glow.emit({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y + 6, vz: v.z, life: 0.8 + Math.random() * 0.8, s0: 0.4, s1: 0.15, c0: [1, 0.75, 0.35], c1: [1, 0.2, 0], a0: 1, a1: 0, grav: 20, drag: 0.6 });
    }
    // shockwave ring
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * 6.283;
      this.smoke.emit({ x: p.x, y: p.y + 0.3, z: p.z, vx: Math.cos(a) * 16 * size, vy: 0.5, vz: Math.sin(a) * 16 * size, life: 0.9, s0: 1.4, s1: 4 * size, c0: [0.7, 0.64, 0.55], a0: 0.45, a1: 0, drag: 3 });
    }
    this.flashLight(p, 0xff8a30, 900 * size, 0.3, 60 * size);
  }

  burn(p, intensity = 1) { // call every frame for a burning wreck
    if (Math.random() < 0.7 * intensity) this.glow.emit({ x: p.x + (Math.random() - 0.5) * 1.6, y: p.y, z: p.z + (Math.random() - 0.5) * 1.6, vx: (Math.random() - 0.5) * 0.6, vy: 2 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 0.6, life: 0.5 + Math.random() * 0.6, s0: 2.4 * intensity, s1: 0.6, c0: [1, 0.8, 0.4], c1: [1, 0.25, 0.02], a0: 0.95, a1: 0 });
    if (Math.random() < 0.45 * intensity) this.smoke.emit({ x: p.x + (Math.random() - 0.5), y: p.y + 1.2, z: p.z + (Math.random() - 0.5), vx: (Math.random() - 0.5) + 0.6, vy: 2.2 + Math.random() * 1.5, vz: (Math.random() - 0.5), life: 4 + Math.random() * 3, s0: 1.5, s1: 8, c0: [0.12, 0.11, 0.1], c1: [0.3, 0.29, 0.28], a0: 0.7, a1: 0, drag: 0.3 });
  }

  /** Artillery impact: the paper mushroom cloud, a flash and a ground ring, a few paper chips and dust. */
  mushroom(p, radius, lite = false) {
    if (!this.mush) this.mush = new MushroomClouds(this.scene, lite);
    this.mush.spawn(p, radius);
    const k = radius / 9;
    this.glow.emit({ x: p.x, y: p.y + 1, z: p.z, life: 0.16, s0: 14 * k, s1: 22 * k, c0: [1, 0.95, 0.75], a0: 1, a1: 0 });            // flash
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * 6.283, sp = (8 + Math.random() * 10) * k;
      this.glow.emit({ x: p.x, y: p.y + 0.5, z: p.z, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 3, vz: Math.sin(a) * sp, life: 0.25 + Math.random() * 0.2, s0: 3 * k, s1: 1, c0: [1, 0.8, 0.4], c1: [1, 0.35, 0.05], a0: 1, a1: 0, drag: 4 });
    }
    for (let i = 0; i < (lite ? 8 : 16); i++) {                       // paper chips and dirt flung out
      const a = Math.random() * 6.283, sp = 4 + Math.random() * 9 * k;
      this.smoke.emit({ x: p.x, y: p.y + 0.6, z: p.z, vx: Math.cos(a) * sp, vy: 5 + Math.random() * 9, vz: Math.sin(a) * sp, life: 1.3 + Math.random() * 0.6, s0: 0.5, s1: 0.35, c0: [0.3, 0.26, 0.22], a0: 0.95, a1: 0.6, grav: 14, drag: 0.6 });
    }
  }

  update(dt) {
    this.mush?.update(dt);
    this.updateTrails(dt);
    this.smoke.update(dt);
    this.glow.update(dt);
    this.decals.update(dt);
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const L = this.lights[i];
      L.t += dt;
      const k = Math.max(0, 1 - L.t / L.dur);
      L.l.intensity = L.i0 * k * k;
      if (L.t >= L.dur) { L.l.intensity = 0; this.lights.splice(i, 1); }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.vel.y -= 9.81 * dt;
      d.obj.position.addScaledVector(d.vel, dt);
      d.obj.rotation.x += d.spin.x * dt; d.obj.rotation.z += d.spin.z * dt;
      const gy = this.world.heightAt(d.obj.position.x, d.obj.position.z);
      if (d.obj.position.y < gy + 0.3 && d.vel.y < 0) {
        d.obj.position.y = gy + 0.3;
        if (Math.abs(d.vel.y) > 3) { d.vel.y *= -0.25; d.vel.x *= 0.5; d.vel.z *= 0.5; d.spin.multiplyScalar(0.4); this.dirt(d.obj.position); }
        else this.debris.splice(i, 1);
      }
    }
  }
  clear() {
    this.smoke.clear(); this.glow.clear();
    this.lights.forEach((L) => { L.l.intensity = 0; });
    this.lights = [];
    this.debris = [];
  }
}
