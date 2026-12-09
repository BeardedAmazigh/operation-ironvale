/**
 * Shell hits leave marks on the tanks, cut from paper like everything else:
 *
 * - penetration: a black hole with torn bare-steel petals round it and a sooty scorch, its rim glowing orange-hot
 *   for a moment and a wisp of smoke curling out;
 * - bounced off (no penetration): a bright splash of scraped steel round a dent;
 * - ricochet: a long bright gouge where the shell skidded off;
 * - a hit on a wreck: a small dent.
 *
 * The mark is laid on the tank's visible surface (found by a short ray at the hit point) and attached to that part,
 * so it turns with the turret and stays on the wreck. Each tank keeps its latest MAX_MARKS marks.
 */
import * as THREE from 'three';

const MAX_MARKS = 30;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, ...o });
let M = null;
const mats = () => M || (M = {
  soot: mat(0x1d1a17, { transparent: true, opacity: 0.55 }),
  steel: mat(0xa8a69f),
  bright: mat(0xd6d2c6),
  dent: mat(0x55524c),
  hole: new THREE.MeshBasicMaterial({ color: 0x050505, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, depthWrite: false }),
});

/** A ragged disc (or star when `spikes` is set) in the x-y plane, z = 0. */
function blob(r, { n = 14, jag = 0.25, spikes = 0, inner = 0.6, stretch = 1 } = {}) {
  const sh = new THREE.Shape(), N = spikes ? spikes * 2 : n;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, rr = spikes ? (i % 2 ? r * (inner + Math.random() * 0.15) : r * (0.8 + Math.random() * 0.4)) : r * (1 - jag / 2 + Math.random() * jag);
    const x = Math.cos(a) * rr * stretch, y = Math.sin(a) * rr;
    i ? sh.lineTo(x, y) : sh.moveTo(x, y);
  }
  return new THREE.ShapeGeometry(sh);
}

export class HitMarks {
  constructor(game) { this.g = game; this.hot = []; this.ray = new THREE.Raycaster(); }

  /** r: 'p' penetration, 'n' no penetration, 'r' ricochet, 'x' a wreck. p, n: the hit point and the plate's normal (world). */
  add(v, r, p, n, owner) {
    if (!v?.visuals || !'pnrx'.includes(r)) return;
    // the visible surface at the hit (the armour plates used for hits are simple boxes round the model)
    const ray = this.ray;
    ray.set(p.clone().addScaledVector(n, 1.2), n.clone().negate()); ray.near = 0; ray.far = 2.4;
    const hit = ray.intersectObjects(v.visuals, false).find((h) => !h.object.material?.transparent);
    if (!hit) return;
    const part = hit.object, nW = hit.face.normal.clone().transformDirection(part.matrixWorld).normalize();
    const cal = owner?.spec?.caliber || 75, r0 = Math.max(0.03, Math.min(0.09, (cal / 1000) * 0.6));   // hole radius: about the shell's calibre
    const K = mats(), g = new THREE.Group();
    const layer = (geo, m, z = 0) => { const mesh = new THREE.Mesh(geo, m); mesh.position.z = z; mesh.renderOrder = 3; g.add(mesh); return mesh; };
    if (r === 'p') {
      layer(blob(r0 * 2.7, { n: 18, jag: 0.45 }), K.soot, 0.002);
      layer(blob(r0 * 1.75, { spikes: 9, inner: 0.62 }), K.steel, 0.006);
      const rim = layer(new THREE.RingGeometry(r0 * 0.92, r0 * 1.38, 18), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 1, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0.008);
      layer(blob(r0, { n: 12, jag: 0.2 }), K.hole, 0.01);
      this.hot.push({ rim, g, t: 0, smoke: 3.5 });
    } else if (r === 'n') {
      layer(blob(r0 * 2.2, { n: 16, jag: 0.5 }), K.soot, 0.002);
      layer(blob(r0 * 1.6, { spikes: 8, inner: 0.45 }), K.bright, 0.006);
      layer(blob(r0 * 0.6, { n: 10, jag: 0.2 }), K.dent, 0.009);
    } else if (r === 'r') {
      layer(blob(r0 * 0.75, { n: 12, jag: 0.3, stretch: 3.6 }), K.bright, 0.005);
      layer(blob(r0 * 0.22, { n: 8, jag: 0.2, stretch: 8 }), K.dent, 0.008);
      g.userData.spin = Math.random() * Math.PI;         // the gouge and its scratch run the same way
    } else {
      layer(blob(r0 * 0.9, { spikes: 7, inner: 0.5 }), K.dent, 0.005);
    }
    if (g.userData.spin) g.children.forEach((c) => { c.rotation.z = g.userData.spin; });
    else g.children.forEach((c) => { c.rotation.z = Math.random() * Math.PI * 2; });
    // place it on the surface, facing out, then hang it on that part of the tank
    g.position.copy(hit.point).addScaledVector(nW, 0.01);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nW);
    this.g.scene.add(g);
    g.updateMatrixWorld(true);
    part.attach(g);
    const list = (v.hitMarks ||= []);
    list.push(g);
    if (list.length > MAX_MARKS) this.remove(list.shift());
  }

  remove(g) {
    g.parent?.remove(g);
    g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (!Object.values(mats()).includes(o.material)) o.material.dispose(); } });
    this.hot = this.hot.filter((h) => h.g !== g);
  }

  /** The glowing rims cool down; the fresh holes smoke for a few seconds. */
  update(dt) {
    const fx = this.g.fx, wp = new THREE.Vector3();
    for (let i = this.hot.length - 1; i >= 0; i--) {
      const h = this.hot[i];
      h.t += dt;
      const k = Math.max(0, 1 - h.t / 2.5);
      h.rim.material.opacity = k;
      h.rim.material.color.setRGB(1, 0.35 + 0.4 * k, 0.1 * k);
      if (h.t < h.smoke && Math.random() < 0.5) {
        h.g.getWorldPosition(wp);
        const f = 1 - h.t / h.smoke;
        fx.smoke.emit({ x: wp.x, y: wp.y, z: wp.z, vx: (Math.random() - 0.5) * 0.4, vy: 0.9 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.4, life: 1.6, s0: 0.25, s1: 1.4, c0: [0.16, 0.15, 0.14], c1: [0.4, 0.39, 0.38], a0: 0.55 * f, a1: 0, drag: 0.5 });
      }
      if (h.t > Math.max(2.5, h.smoke)) { h.rim.visible = false; this.hot.splice(i, 1); }
    }
  }
  clear() { this.hot.length = 0; }
}
