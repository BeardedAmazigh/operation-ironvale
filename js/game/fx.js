import * as THREE from 'three';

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
    const l = new THREE.PointLight(color, intensity, dist, 1.6);
    l.position.copy(pos);
    this.scene.add(l);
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
    const m = new THREE.Mesh(this.tracerGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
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
    shell.tracer.material.dispose();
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

  update(dt) {
    this.smoke.update(dt);
    this.glow.update(dt);
    this.decals.update(dt);
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const L = this.lights[i];
      L.t += dt;
      const k = Math.max(0, 1 - L.t / L.dur);
      L.l.intensity = L.i0 * k * k;
      if (L.t >= L.dur) { this.scene.remove(L.l); L.l.dispose(); this.lights.splice(i, 1); }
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
    this.lights.forEach((L) => { this.scene.remove(L.l); L.l.dispose(); });
    this.lights = [];
    this.debris = [];
  }
}
