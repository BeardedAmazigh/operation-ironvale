/**
 * Running gear with real tracks: individual track links that run round the drive sprocket and the idler, lie flat
 * under the road wheels and sag between the return rollers on top; road wheels that turn and ride their own
 * suspension over the ground; sprocket teeth that turn with the track.
 *
 * Everything is drawn with a few instanced meshes per tank (links per side, then tyres, discs, hubs, bolts and
 * sprocket rings shared by both sides), in the paper style. Coordinates are the running gear's own: x along the
 * hull (+ front), y up from the bottom of the track, z across (each side has its own z).
 *
 * The track's path is a loop, anticlockwise seen from +z: bottom run rear → front under the wheels, up round the
 * idler, top run front → rear over the return rollers, down round the sprocket. A link's place on the loop moves
 * with the track speed, so links on the ground stay still while the tank drives over them.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paperize, chamferBox } from './paper.js';

const TRAVEL_UP = 0.2, TRAVEL_DOWN = 0.14;     // road wheel travel (m)
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);

/** Paper-ready geometry for an instanced part: facet normals, paper lines, uv and a flat vertex colour. */
function prep(geo, lines = false) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  g = paperize(g, { lines, strokes: lines });
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = new Float32Array(n * 3).fill(0.95);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const cylZ = (r, h, seg) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2);

export class RunningGear {
  /**
   * @param parent  the group the gear hangs from (the hull, or the hydropneumatic gear group)
   * @param o       layout: { tx0, tx1, R, band, tw, rw, wy, wheelX[], zc[2], rollerX[] }
   * @param mats    { track, paint, shade, steel, dark }
   */
  constructor(parent, o, mats) {
    Object.assign(this, o);
    this.Rc = o.R - o.band / 2;                          // radius of the link centre line round sprocket and idler
    this.nW = o.wheelX.length;
    this.dy = [new Float32Array(this.nW), new Float32Array(this.nW)];
    this.phase = [0, 0]; this.spin = [0, 0];
    this.meshes = [];
    const inst = (geo, mat, count) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.userData.gear = true;
      parent.add(m); this.meshes.push(m);
      return m;
    };
    // ---- the links: a plate with a cleat (grouser) outside and a guide horn inside
    const rest = this.loop(0, this.dy[0]);
    this.N = Math.max(24, Math.round(rest.total / (0.17 + 0.05 * Math.min(1, o.tw / 0.6))));
    const P = rest.total / this.N, b = o.band;
    const link = prep(mergeGeometries([
      prep(chamferBox(P * 0.84, b * 0.55, o.tw, 0.02)),
      prep(chamferBox(P * 0.2, b * 0.32, o.tw * 0.96, 0.01).translate(0, -b * 0.36, 0)),     // cleat, on the ground side
      prep(chamferBox(P * 0.32, b * 0.5, o.tw * 0.16, 0.01).translate(0, b * 0.42, 0)),      // guide horn, between the wheels
      prep(chamferBox(P * 0.3, b * 0.2, o.tw * 1.04, 0.008).translate(P * 0.42, 0, 0)),      // the hinge pin
    ].map((g) => { g.deleteAttribute('faceUv'); g.deleteAttribute('faceSize'); g.deleteAttribute('color'); return g; }), false), true);
    this.linkMat = mats.track.clone();
    this.links = [0, 1].map((side) => { const m = inst(link, this.linkMat, this.N); m.position.z = o.zc[side]; return m; });
    // ---- road wheels (two tyres and two discs each, a hub, a cap and a ring of bolts that shows them turning)
    const rw = o.rw, tw = o.tw, nW = this.nW;
    const bolts = mergeGeometries([0, 1, 2, 3, 4].map((k) => { const a = (k / 5) * Math.PI * 2; return cylZ(rw * 0.08, tw * 0.9, 6).translate(Math.cos(a) * rw * 0.56, Math.sin(a) * rw * 0.56, 0).toNonIndexed(); }), false);
    this.parts = [
      { m: inst(prep(cylZ(rw, tw * 0.3, 16)), mats.track, nW * 4), offs: [-tw * 0.23, tw * 0.23] },            // tyres
      { m: inst(prep(cylZ(rw * 0.8, tw * 0.33, 16)), mats.paint, nW * 4), offs: [-tw * 0.23, tw * 0.23] },     // discs
      { m: inst(prep(cylZ(rw * 0.4, tw * 0.84, 8)), mats.shade, nW * 2), offs: [0] },                           // hub
      { m: inst(prep(cylZ(rw * 0.18, tw * 0.92, 6)), mats.steel, nW * 2), offs: [0] },                          // cap
      { m: inst(prep(bolts), mats.dark, nW * 2), offs: [0] },                                                   // bolts
    ];
    // ---- drive sprocket rings (rear), turning with the track
    const gear = new THREE.Shape(), teeth = 11, ro = o.R - 0.015, ri = o.R - o.band - 0.01;
    for (let k = 0; k <= teeth * 2; k++) { const a = (k / (teeth * 2)) * Math.PI * 2, r = k % 2 ? ri : ro; k ? gear.lineTo(Math.cos(a) * r, Math.sin(a) * r) : gear.moveTo(r, 0); }
    const gg = new THREE.ExtrudeGeometry(gear, { depth: 0.08, bevelEnabled: false }); gg.translate(0, 0, -0.04);
    this.sprocket = inst(prep(gg), mats.shade, 4);
    this.update(0, [0, 0]);
  }

  /** The loop for one side: points, cumulative lengths, total. dy: each road wheel's lift (+ up). */
  loop(side, dy) {
    const { tx0, tx1, R, band, rw, wheelX, rollerX } = this, Rc = this.Rc ?? R - band / 2;
    const pts = [];
    const arc = (cx, a0, a1, n) => { for (let k = 1; k <= n; k++) { const a = a0 + ((a1 - a0) * k) / n; pts.push(cx + Math.cos(a) * Rc, R + Math.sin(a) * Rc); } };
    // bottom run, rear to front: flat under each road wheel
    pts.push(tx0, band / 2);
    wheelX.forEach((x, i) => { const y = band / 2 + dy[i]; pts.push(x - rw * 0.38, y, x + rw * 0.38, y); });
    pts.push(tx1, band / 2);
    arc(tx1, -Math.PI / 2, Math.PI / 2, 10);              // up round the idler
    // top run, front to rear, sagging between the return rollers
    const top = R + Rc, sup = [tx1, ...rollerX.slice().sort((a, b) => b - a), tx0], sag = 0.03 + 0.012 * (tx1 - tx0) / 4;
    for (let j = 0; j < sup.length - 1; j++) for (let k = 1; k <= 4; k++) { const u = k / 4, x = sup[j] + (sup[j + 1] - sup[j]) * u; pts.push(x, top - sag * Math.sin(Math.PI * u)); }
    arc(tx0, Math.PI / 2, Math.PI * 1.5, 10);             // down round the sprocket, back to the start
    const n = pts.length / 2, cum = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; cum[i + 1] = cum[i] + Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]); }
    return { pts, cum, n, total: cum[n] };
  }

  /**
   * Move it all. v: each track's surface speed (m/s, + forward) times dt, i.e. how far each track ran this frame.
   * The road wheels' lift (this.dy) is set by the vehicle before this.
   */
  update(dt, run) {
    const { rw, Rc, wy, wheelX, zc, nW } = this;
    for (let side = 0; side < 2; side++) {
      this.phase[side] -= run[side];
      this.spin[side] -= run[side] / rw;
      // links along the loop
      const L = this.loop(side, this.dy[side]), mesh = this.links[side], step = L.total / this.N;
      let ph = this.phase[side] % L.total; if (ph < 0) ph += L.total;
      let seg = 0;
      for (let i = 0; i < this.N; i++) {
        let s = ph + i * step; if (s >= L.total) s -= L.total;
        if (s < L.cum[seg]) seg = 0;
        while (seg < L.n - 1 && L.cum[seg + 1] <= s) seg++;
        const j = (seg + 1) % L.n, u = (s - L.cum[seg]) / Math.max(1e-6, L.cum[seg + 1] - L.cum[seg]);
        const ax = L.pts[seg * 2], ay = L.pts[seg * 2 + 1], bx = L.pts[j * 2], by = L.pts[j * 2 + 1];
        tmpP.set(ax + (bx - ax) * u, ay + (by - ay) * u, 0);
        tmpQ.setFromAxisAngle(Z, Math.atan2(by - ay, bx - ax));
        mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS));
      }
      mesh.instanceMatrix.needsUpdate = true;
      // road wheels: turn with the track, ride up and down with the ground
      tmpQ.setFromAxisAngle(Z, this.spin[side]);
      for (const part of this.parts) {
        const per = part.offs.length;
        for (let i = 0; i < nW; i++) for (let k = 0; k < per; k++) {
          tmpP.set(wheelX[i], wy + this.dy[side][i], zc[side] + part.offs[k]);
          part.m.setMatrixAt((side * nW + i) * per + k, tmpM.compose(tmpP, tmpQ, tmpS));
        }
      }
      // sprocket rings
      tmpQ.setFromAxisAngle(Z, (this.phase[side] / Rc) % (Math.PI * 2));
      for (const [k, off] of [[0, -this.tw * 0.32], [1, this.tw * 0.32]]) { tmpP.set(this.tx0, this.R, zc[side] + off); this.sprocket.setMatrixAt(side * 2 + k, tmpM.compose(tmpP, tmpQ, tmpS)); }
    }
    for (const p of this.parts) p.m.instanceMatrix.needsUpdate = true;
    this.sprocket.instanceMatrix.needsUpdate = true;
  }

  /** A side's track knocked off (hidden) or back on. */
  setBroken(side, broken) { this.links[side].visible = !broken; }
  /** The burnt-out wreck: one material for every part. */
  wreck(mat) { for (const m of this.meshes) m.material = mat; }
  dispose() { for (const m of this.meshes) m.geometry.dispose(); this.linkMat.dispose(); }
}
