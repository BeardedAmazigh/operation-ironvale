import * as THREE from 'three';
import { paperMaterial, paperize } from './paper.js';

/**
 * Small destructible props: fence sections, telegraph poles and street lamps. Each item is a handful of
 * instanced parts. A vehicle whose hull rectangle touches an item breaks it: its parts vanish, a burst of
 * paper splinters flies off, tumbles and shrinks away. Only items under the hull break, so a tank crossing a
 * fence leaves a gap about its own width. Wires between poles drop with the pole they hang from.
 */
const CELL = 12;
const MAX_CHIPS = 220;
const CHIP_LIFE = 2.4;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _c = new THREE.Color();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export class Breakables {
  constructor(world) {
    this.world = world;
    this.kinds = new Map();   // geo|mat -> { geo, mat, mats: [] }
    this.items = [];
    this.grid = new Map();
    this.wireSpans = [];      // { a, b, start, count }
    this.wirePts = [];
    this.chips = [];
  }

  /** Starts an item. `seg` [ax, az, bx, bz] for a fence run, else a point at x, z with radius r. */
  item(o) {
    const it = { ...o, parts: [], broken: false, col: new THREE.Color(o.color ?? '#8a6a4c') };
    if (it.seg) { it.x = (it.seg[0] + it.seg[2]) / 2; it.z = (it.seg[1] + it.seg[3]) / 2; }
    this.items.push(it);
    const k = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
    if (!this.grid.has(k)) this.grid.set(k, []);
    this.grid.get(k).push(it);
    return it;
  }

  part(it, geo, mat, matrix) {
    const key = `${geo.uuid}|${mat.uuid}`;
    if (!this.kinds.has(key)) this.kinds.set(key, { geo, mat, mats: [] });
    const K = this.kinds.get(key);
    it.parts.push([K, K.mats.length]);
    K.mats.push(matrix.clone());
  }

  /** Wire run between two pole items (points in world space, already sagged). */
  wire(a, b, pts) {
    this.wireSpans.push({ a, b, start: this.wirePts.length, count: pts.length });
    this.wirePts.push(...pts);
  }

  build(scene, wireMat) {
    for (const K of this.kinds.values()) {
      const g = paperize(K.geo.index ? K.geo.toNonIndexed() : K.geo.clone(), { lines: true, strokes: true });
      const im = new THREE.InstancedMesh(g, K.mat, K.mats.length);
      K.mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im);
      K.mesh = im;
    }
    if (this.wirePts.length) {
      this.wireGeo = new THREE.BufferGeometry().setFromPoints(this.wirePts);
      this.wireRest = this.wireGeo.attributes.position.array.slice();
      scene.add(new THREE.LineSegments(this.wireGeo, wireMat));
    }
    // splinters: one instanced box, coloured per chip
    const chipGeo = paperize(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), { lines: true, strokes: false });
    this.chipMesh = new THREE.InstancedMesh(chipGeo, paperMaterial(0xffffff, { ink: 0.6, vertexColors: false }), MAX_CHIPS);
    this.chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_CHIPS; i++) { this.chipMesh.setMatrixAt(i, HIDDEN); this.chipMesh.setColorAt(i, new THREE.Color(1, 1, 1)); }
    this.chipMesh.count = MAX_CHIPS;
    this.chipMesh.frustumCulled = false;
    this.chipMesh.castShadow = true;
    scene.add(this.chipMesh);
    this.freeChips = [...Array(MAX_CHIPS).keys()].reverse();
  }

  /** Breaks every item under the hull rectangle (fence sections need a quarter of their length under it). */
  crush(v) {
    if (!this.items.length) return;
    const d = v.spec.dims, hl = d.L / 2 + 0.1, hw = d.W / 2 - 0.1, f = v.forward(), rg = v.right(), px = v.pos.x, pz = v.pos.z;
    const inside = (x, z, r = 0) => { const dx = x - px, dz = z - pz, u = dx * f.x + dz * f.z, w = dx * rg.x + dz * rg.z; return Math.abs(u) < hl + r && Math.abs(w) < hw + r; };
    const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.grid.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const it of list) {
        if (it.broken || Math.abs(it.y - v.pos.y) > 4) continue;
        let hit = false;
        if (it.seg) {
          const [ax, az, bx, bz] = it.seg;
          for (const t of [0.25, 0.5, 0.75]) if (inside(ax + (bx - ax) * t, az + (bz - az) * t)) { hit = true; break; }
        } else hit = inside(it.x, it.z, it.r);
        if (hit) this.smash(it, f.x * v.speed, f.z * v.speed);
      }
    }
  }

  smash(it, vx, vz) {
    it.broken = true;
    this.onSmash?.(it);
    for (const [K, i] of it.parts) { K.mesh.setMatrixAt(i, HIDDEN); K.mesh.instanceMatrix.needsUpdate = true; }
    if (it.wires) for (const s of it.wires) this.dropWire(s);
    // splinters along the item: several short ones, a couple of long beams for poles
    const sp = Math.min(14, Math.hypot(vx, vz));
    const n = it.chips ?? 7;
    for (let k = 0; k < n; k++) {
      const id = this.freeChips.pop();
      if (id === undefined) break;
      let x = it.x, z = it.z;
      if (it.seg) { const t = Math.random(); x = it.seg[0] + (it.seg[2] - it.seg[0]) * t; z = it.seg[1] + (it.seg[3] - it.seg[1]) * t; }
      const long = it.tall && k < 2;
      const y = it.y + (it.tall ? 0.6 + Math.random() * (it.tall - 1) : 0.3 + Math.random() * 0.8);
      const a = Math.random() * 6.283, out = 1 + Math.random() * 2.5;
      this.chips.push({
        id, t: 0, life: CHIP_LIFE * (0.75 + Math.random() * 0.5),
        p: new THREE.Vector3(x, y, z),
        v: new THREE.Vector3(vx * 0.55 + Math.cos(a) * out, 2 + Math.random() * 3.5 * (0.4 + sp / 14), vz * 0.55 + Math.sin(a) * out),
        r: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 12),
        s: long ? new THREE.Vector3(0.18, 1.4 + Math.random() * 1.2, 0.18) : new THREE.Vector3(0.08 + Math.random() * 0.1, 0.25 + Math.random() * 0.5, 0.06 + Math.random() * 0.08),
        rest: false,
      });
      this.chipMesh.setColorAt(id, _c.copy(it.col).multiplyScalar(0.8 + Math.random() * 0.35));
    }
    this.chipMesh.instanceColor.needsUpdate = true;
  }

  dropWire(s) {
    if (s.down) return;
    s.down = true;
    const a = this.wireGeo.attributes.position.array;
    for (let i = s.start; i < s.start + s.count; i++) { a[i * 3] = a[s.start * 3]; a[i * 3 + 1] = a[s.start * 3 + 1]; a[i * 3 + 2] = a[s.start * 3 + 2]; }
    this.wireGeo.attributes.position.needsUpdate = true;
  }

  update(dt) {
    if (!this.chips.length) return;
    const W = this.world;
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.t += dt;
      if (!c.rest) {
        c.v.y -= 14 * dt;
        c.p.addScaledVector(c.v, dt);
        c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
        const gy = W.heightAt(c.p.x, c.p.z) + c.s.x * 0.5;
        if (c.p.y < gy) {
          c.p.y = gy;
          if (c.v.y < -2.5) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; c.w.multiplyScalar(0.5); }
          else { c.rest = true; c.r.x = Math.PI / 2; c.r.z = 0; }   // lie flat
        }
      }
      const fade = Math.min(1, Math.max(0, (c.life - c.t) / 0.6));   // shrink away over the last 0.6 s
      if (c.t >= c.life) {
        this.chipMesh.setMatrixAt(c.id, HIDDEN);
        this.freeChips.push(c.id);
        this.chips.splice(i, 1);
        continue;
      }
      _q.setFromEuler(_e.copy(c.r));
      this.chipMesh.setMatrixAt(c.id, _m.compose(c.p, _q, _s.copy(c.s).multiplyScalar(fade)));
    }
    this.chipMesh.instanceMatrix.needsUpdate = true;
  }

  /** New battle: everything stands again. */
  reset() {
    for (const it of this.items) {
      if (!it.broken) continue;
      it.broken = false;
      for (const [K, i] of it.parts) { K.mesh.setMatrixAt(i, K.mats[i]); K.mesh.instanceMatrix.needsUpdate = true; }
    }
    for (const s of this.wireSpans) s.down = false;
    if (this.wireGeo) { this.wireGeo.attributes.position.array.set(this.wireRest); this.wireGeo.attributes.position.needsUpdate = true; }
    for (const c of this.chips) { this.chipMesh.setMatrixAt(c.id, HIDDEN); this.freeChips.push(c.id); }
    this.chips = [];
    if (this.chipMesh) this.chipMesh.instanceMatrix.needsUpdate = true;
  }
}
