import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paperMaterial, paperize } from './paper.js';
import { addHouse, propMaterials } from './props.js';

/**
 * Crimson Canyon: red sandstone plateaus cut by a winding main canyon (base to base, through the flag) and an
 * eastern side canyon. Ramps lead up onto the plateaus. The layout shapes the height field (see World), and
 * buildCanyon adds the rock spires, arch, railway trestles, mining camps and the fossil.
 */
const sm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const smooth = (a, b, x) => sm((x - a) / (b - a));
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Sandstone strata, bottom to top (also used by the terrain shader on cliffs). */
export const STRATA = ['#b8583a', '#d27a4c', '#9a4630', '#c9693f', '#e09460', '#a9512f'];
const BONE = '#ece2c6', BONE_SHADE = '#cdbf9b';

export function distPoly(pts, x, z, skip = 140) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    if ((x - ax > skip && x - bx > skip) || (ax - x > skip && bx - x > skip) || (z - az > skip && z - bz > skip) || (az - z > skip && bz - z > skip)) continue;
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) best = d;
  }
  return best;
}
export function spline(ctrl, n) {
  const c = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return c.getSpacedPoints(n).map((v) => [v.x, v.z]);
}

export function canyonLayout(world, { spawns, cap }) {
  const road = world.road;
  const side = spline([[0, 236], [120, 222], [218, 168], [258, 80], [266, -20], [250, -112], [196, -186], [110, -214], [0, -224]], 140);
  const ramps = [
    { a: [-58, 262], b: [-150, 196], w: 16 }, { a: [-58, -252], b: [-150, -188], w: 16 },   // west plateau, one per base
    { a: [46, 42], b: [126, 82], w: 15 }, { a: [46, -50], b: [126, -90], w: 15 },             // mid mesa, from the flag arena
    { a: [272, 66], b: [348, 104], w: 14 },                                                     // east plateau, from the side canyon
  ];
  const L = { road, side, ramps, spawns, cap, TOP: 23 };
  L.hwMain = (z) => { const hw = 34 + 8 * Math.sin(z * 0.023 + 1); return hw + (64 - hw) * (1 - smooth(70, 120, Math.abs(z - cap.y))); };
  /** Signed distance to the nearest canyon floor edge (negative inside the floor). */
  L.floorDist = (x, z) => Math.min(
    distPoly(road, x, z) - L.hwMain(z), distPoly(side, x, z) - 17,
    Math.hypot(x - spawns[0].x, z - spawns[0].y) - 120, Math.hypot(x - spawns[1].x, z - spawns[1].y) - 120);
  // stepped cliff: a steep lower face, a narrow ledge, a steep upper face (stratified sandstone terraces)
  L.cliff = (d) => (d <= 0 ? 0 : d < 4 ? 0.46 * sm(d / 4) : d < 7 ? 0.46 + 0.06 * ((d - 4) / 3) : d < 11 ? 0.52 + 0.48 * sm((d - 7) / 4) : 1);
  L.topAt = (x, z) => L.TOP + 3 * world.fbm(x * 0.008 + 20, z * 0.008 - 11, 2);
  /** Height added to the base terrain at (x, z); also returns the plateau mask in L.lastMask. */
  L.height = (x, z, y0) => {
    const d = L.floorDist(x, z);
    let m = L.cliff(d);
    let y = y0 + L.topAt(x, z) * m;
    if (d < 0) y -= 1.6 * Math.exp(-((distPoly(road, x, z) / 7) ** 2));          // dry riverbed down the middle
    for (const r of ramps) {
      const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz);
      const t = ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / (len * len), l = Math.abs(((x - r.a[0]) * dz - (z - r.a[1]) * dx) / len);
      if (t < -0.02 || t > 1.02 || l > r.w / 2 + 6) continue;
      const k = 1 - smooth(r.w / 2, r.w / 2 + 6, l), tt = Math.max(0, Math.min(1, t));
      const yr = y0 + L.topAt(r.b[0], r.b[1]) * (0.04 + 0.96 * tt);
      y = y * (1 - k) + yr * k;
      m = m * (1 - k) + tt * k;
    }
    L.lastMask = m;
    return y;
  };
  /** On (or within pad of) a ramp: kept clear of rocks, trees and props. */
  L.onRamp = (x, z, pad = 0) => ramps.some((r) => distPoly([r.a, r.b], x, z) < r.w / 2 + 6 + pad);
  return L;
}

// ---------------------------------------------------------------- navigation (AI)
/** Straight drive from a to b with no cliff on the way (3 m steps, < ~32 deg). */
function drivable(world, ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 3));
  let prev = world.heightAt(ax, az);
  for (let i = 1; i <= n; i++) {
    const t = i / n, h = world.heightAt(ax + (bx - ax) * t, az + (bz - az) * t);
    if (Math.abs(h - prev) > (len / n) * 0.62) return false;
    prev = h;
  }
  return true;
}
function buildNav(world, L) {
  const nodes = [];
  const push = (x, z) => { if (Math.abs(x) < 420 && Math.abs(z) < 420 && world.normalAt(x, z).y > 0.86) nodes.push({ x, z, e: [] }); };
  for (let i = 0; i < L.road.length; i += 12) push(...L.road[i]);
  for (let i = 0; i < L.side.length; i += 10) push(...L.side[i]);
  for (const r of L.ramps) {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz);
    push(...r.a); push(r.a[0] + dx * 0.5, r.a[1] + dz * 0.5); push(...r.b); push(r.b[0] + (dx / len) * 35, r.b[1] + (dz / len) * 35);
  }
  for (let z = -300; z <= 300; z += 60) { push(-210, z); push(-320, z); push(165, z); push(360, z); }
  for (const s of L.spawns) push(s.x, s.y);
  push(L.cap.x, L.cap.y);
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j], d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < 95 && drivable(world, a.x, a.z, b.x, b.z)) { a.e.push([j, d]); b.e.push([i, d]); }
  }
  return nodes;
}
/** Next point to drive to on the way from `from` to `to`: straight if no cliff is in the way, else along the graph. */
export function canyonWaypoint(world, from, to) {
  const L = world.canyon;
  if (drivable(world, from.x, from.z, to.x, to.z)) return to;
  const N = L.nav || (L.nav = buildNav(world, L));
  const dist = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length);
  for (let i = 0; i < N.length; i++) {
    const n = N[i], d = Math.hypot(n.x - from.x, n.z - from.z);
    if (d < 130 && drivable(world, from.x, from.z, n.x, n.z)) dist[i] = d;
  }
  let best = -1, bestCost = Infinity;
  for (;;) {
    let u = -1;
    for (let i = 0; i < N.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] >= bestCost) break;
    done[u] = 1;
    const n = N[u], dg = Math.hypot(n.x - to.x, n.z - to.z);
    if (dg < 160 && dist[u] + dg < bestCost && drivable(world, n.x, n.z, to.x, to.z)) { bestCost = dist[u] + dg; best = u; }
    for (const [j, w] of n.e) if (dist[u] + w < dist[j]) { dist[j] = dist[u] + w; prev[j] = u; }
  }
  if (best < 0) return to;
  const path = [];
  for (let k = best; k >= 0; k = prev[k]) path.unshift(k);
  const k = path.length > 1 && Math.hypot(N[path[0]].x - from.x, N[path[0]].z - from.z) < 9 ? path[1] : path[0];
  return new THREE.Vector3(N[k].x, 0, N[k].z);
}
export const canyonDrivable = drivable;

// ---------------------------------------------------------------- props
/** Collects faceted, vertex-coloured pieces and merges them into one paper mesh (colour per face). */
export class ColorBatch {
  constructor() { this.geos = []; }
  add(geo, matrix, colorFn) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.applyMatrix4(matrix);
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) {
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      colorFn(c, cx, cy, cz, n.getY(i));
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    this.geos.push(paperize(g, { lines: true, strokes: true }));
  }
  build(scene, mat, blockers) {
    if (!this.geos.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.geos, false), mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    if (blockers) blockers.push(m);
    this.geos.forEach((g) => g.dispose());
    return m;
  }
}
const strataColor = (c, y, x, z, ny, noise) => {
  const w = noise ? noise(x * 0.06, z * 0.06) * 1.2 : 0;
  const band = Math.floor((y + w + 40) / 2.6), k = ((band % STRATA.length) + STRATA.length) % STRATA.length;
  c.set(STRATA[k]);
  if (ny > 0.75) c.lerp(new THREE.Color('#e3a06a'), 0.45);           // sun-bleached tops
  return c;
};
/** A faceted cylinder with jittered vertices (rock pillars, spire segments). */
export function rockPrism(rTop, rBot, h, seg, rng, jit = 0.18) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 2);
  const p = g.attributes.position;
  const key = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`, off = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    if (!off.has(k)) off.set(k, [(rng() - 0.5) * jit * (rTop + rBot), (rng() - 0.5) * jit * h * 0.3, (rng() - 0.5) * jit * (rTop + rBot)]);
    const o = off.get(k);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  return g;
}

export function buildCanyon(world, rng) {
  const L = world.canyon, M = propMaterials(world.theme), scene = world.scene, BR = world.breakables;
  const rockMat = paperMaterial(0xffffff, { ink: 0.7, fold: 0.8 });
  const noise = (x, z) => world.noise(x, z);
  const rocks = new ColorBatch(), farRocks = new ColorBatch();
  const col = (x, z, r, extra = {}) => world.colliders.push({ x, z, r, kind: 'rock', ...extra });
  const floorAt = (x, z) => L.floorDist(x, z);
  const roadD = (x, z) => distPoly(L.road, x, z);
  const nearSpawnCap = (x, z, pad) => L.spawns.some((s) => Math.hypot(x - s.x, z - s.y) < 70 + pad) || Math.hypot(x - L.cap.x, z - L.cap.y) < 40 + pad;
  const placed = [];
  const free = (x, z, r) => placed.every((p) => Math.hypot(p[0] - x, p[1] - z) > p[2] + r);
  world.coverSpots = world.coverSpots || [];

  // ---- hoodoo spires and balanced rocks on the canyon floor (cover, sight blockers) and a few on the plateaus
  const spire = (x, z, h, r, onTop) => {
    const y0 = world.heightAt(x, z) - 1.5;
    let y = y0, rr = r;
    const segs = 3 + Math.floor(rng() * 2);
    for (let k = 0; k < segs; k++) {
      const sh = (h / segs) * (0.8 + rng() * 0.4), rt = rr * (0.72 + rng() * 0.15);
      rocks.add(rockPrism(rt, rr, sh, 7, rng), M4(x + (rng() - 0.5) * 0.6, y + sh / 2, z + (rng() - 0.5) * 0.6, rng() * 3), (c, cx, cy, cz, ny) => strataColor(c, cy, cx, cz, ny, noise));
      y += sh * 0.96; rr = rt;
    }
    if (onTop) rocks.add(rockPrism(rr * 1.7, rr * 1.4, 1.6, 7, rng, 0.25), M4(x, y + 0.6, z, rng() * 3), (c, cx, cy, cz, ny) => strataColor(c, cy + 3, cx, cz, ny, noise));   // hoodoo cap
    col(x, z, r * 0.95);
    placed.push([x, z, r + 2]);
  };
  const balanced = (x, z) => {
    const y0 = world.heightAt(x, z) - 0.5, ph = 4 + rng() * 3, pr = 1.4 + rng() * 0.6;
    rocks.add(rockPrism(pr * 0.7, pr, ph, 6, rng), M4(x, y0 + ph / 2, z), (c, cx, cy, cz, ny) => strataColor(c, cy, cx, cz, ny, noise));
    const br = 3 + rng() * 1.5, b = new THREE.IcosahedronGeometry(br, 0);
    rocks.add(b, M4(x + 0.4, y0 + ph + br * 0.65, z, rng() * 3, rng() * 0.5, rng() * 0.5, 1.2, 0.8, 1), (c, cx, cy, cz, ny) => c.set(ny > 0.5 ? '#d98a56' : '#a24e32'));
    col(x, z, pr + 0.6);
    placed.push([x, z, br + 1]);
  };
  for (let n = 0, tries = 0; n < 30 && tries < 2500; tries++) {
    const x = (rng() - 0.5) * 820, z = (rng() - 0.5) * 760, fd = floorAt(x, z);
    const onFloor = fd < -7, onTop = fd > 16 && rng() < 0.35;
    if (!(onFloor || onTop) || roadD(x, z) < 15 || nearSpawnCap(x, z, 0) || !free(x, z, 6)) continue;
    if (L.onRamp(x, z, 4)) continue;
    if (rng() < 0.75) spire(x, z, (onFloor ? 10 : 7) + rng() * 12, 2.4 + rng() * 2.2, rng() < 0.6); else balanced(x, z);
    if (onFloor) world.coverSpots.push(new THREE.Vector3(x, 0, z));
    n++;
  }

  // ---- natural arch across the side canyon
  {
    const z = -30, cx = 266, span = 46, apex = 17, w = 7, segs = 14;
    let prevP = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, a = Math.PI * t;
      const x = cx - (span / 2) * Math.cos(a), y = Math.max(world.heightAt(cx - span / 2, z), world.heightAt(cx + span / 2, z)) - 2 + apex * Math.sin(a) ** 0.8;
      const p = new THREE.Vector3(x, y, z);
      if (prevP) {
        const mid = prevP.clone().add(p).multiplyScalar(0.5), len = prevP.distanceTo(p) + 1.4, ang = Math.atan2(p.y - prevP.y, p.x - prevP.x);
        const th = 4.2 + 1.8 * (1 - Math.sin(a));
        rocks.add(new THREE.BoxGeometry(len, th, w + (rng() - 0.5)), M4(mid.x, mid.y, mid.z + (rng() - 0.5) * 0.6, 0, 0, ang), (c, ccx, cy, ccz, ny) => strataColor(c, cy, ccx, ccz, ny, noise));
      }
      prevP = p;
    }
    for (const sx of [-1, 1]) { const lx = cx + sx * span / 2; rocks.add(rockPrism(5, 6.5, 14, 7, rng), M4(lx, world.heightAt(lx, z) + 4, z), (c, ccx, cy, ccz, ny) => strataColor(c, cy, ccx, ccz, ny, noise)); col(lx, z, 5.5); }
  }

  // ---- distant mesas and buttes around the battlefield (backdrop only)
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2 + rng() * 0.15, R = 560 + rng() * 260;
    const x = Math.cos(a) * R, z = Math.sin(a) * R, h = 50 + rng() * 90, r = 30 + rng() * 60;
    farRocks.add(rockPrism(r * (0.75 + rng() * 0.2), r, h + 60, 8, rng, 0.12), M4(x, h / 2 - 20, z, rng() * 3), (c, cx, cy, cz, ny) => strataColor(c, cy * 0.45, cx, cz, ny, null));
    if (rng() < 0.4) farRocks.add(rockPrism(r * 0.18, r * 0.26, h * 0.6, 6, rng), M4(x + r * 1.3, h * 0.3 - 10, z + r * 0.4), (c, cx, cy, cz, ny) => strataColor(c, cy * 0.45, cx, cz, ny, null));
  }

  // ---- railway across the map on the plateaus, with timber trestles over both canyons
  const wood = paperMaterial('#8a6a4c', { vertexColors: false }), woodDark = paperMaterial('#6a513d', { vertexColors: false }), steel = paperMaterial('#6c6e6b', { vertexColors: false });
  const timber = new BatchSimple(), trestleLegs = new BatchSimple();
  const RZ = 118;
  const railGround = [];
  {
    // deck height: the ground, or a straight level deck where the line crosses a canyon
    const xs = [], hs = [];
    for (let x = -440; x <= 440; x += 2) { xs.push(x); hs.push(world.heightAt(x, RZ)); }
    const deck = hs.slice();
    for (let i = 1; i < xs.length - 1; i++) {
      if (hs[i] > hs[i - 1] - 0.6 || hs[i] > L.TOP * 0.6) continue;
      // start of a dip: find where the ground climbs back up to the rim height
      const rim = hs[i - 1];
      let j = i;
      while (j < xs.length - 1 && hs[j] < rim - 1.2) j++;
      if (xs[j] - xs[i] > 12) { const lvl = Math.min(rim, hs[j]) + 0.4; for (let k = i - 1; k <= j; k++) deck[k] = Math.max(deck[k], lvl); }
      i = j;
    }
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i], y = deck[i], g = hs[i];
      if (i % 1 === 0) timber.add(new THREE.BoxGeometry(0.35, 0.16, 2.6), woodDark, M4(x, y + 0.08, RZ));                     // sleeper
      if (i > 0) for (const s of [-0.72, 0.72]) {                                                                               // rails
        const x0 = xs[i - 1], y0 = deck[i - 1], len = Math.hypot(x - x0, y - y0);
        timber.add(new THREE.BoxGeometry(len + 0.02, 0.12, 0.1), steel, M4((x + x0) / 2, (y + y0) / 2 + 0.22, RZ + s, 0, 0, Math.atan2(y - y0, x - x0)));
      }
      if (y - g > 2) {                                                                                                         // over a canyon
        if (i > 0) for (const s of [-1.1, 1.1]) { const x0 = xs[i - 1]; timber.add(new THREE.BoxGeometry(2.05, 0.5, 0.3), wood, M4((x + x0) / 2, y - 0.25, RZ + s)); }
        if (Math.round(x) % 6 === 0) {                                                                                          // trestle bent
          const hgt = y - g + 1.2, my = g - 1.2 + hgt / 2;
          for (const s of [-1, 1]) {
            trestleLegs.add(new THREE.BoxGeometry(0.42, hgt, 0.42), wood, M4(x, my, RZ + s * (1.6 + hgt * 0.06), 0, s * -0.06, 0));
          }
          trestleLegs.add(new THREE.BoxGeometry(0.42, hgt, 0.36), woodDark, M4(x, my, RZ));
          for (let yy = g + 4; yy < y - 1; yy += 5) trestleLegs.add(new THREE.BoxGeometry(0.3, 0.3, 3.4 + (y - yy) * 0.12), woodDark, M4(x, yy, RZ));
          const brace = Math.hypot(hgt, 3.2);
          for (const s of [-1, 1]) timber.add(new THREE.BoxGeometry(0.18, brace, 0.16), woodDark, M4(x, my, RZ, 0, s * Math.atan2(3.2, hgt), 0));
          world.colliders.push({ x, z: RZ - 1.8, r: 0.7, kind: 'post' }, { x, z: RZ + 1.8, r: 0.7, kind: 'post' });
          if (Math.round(x) % 12 === 0) for (const s of [-1, 1]) timber.add(new THREE.BoxGeometry(6.2, 0.2, 0.2), woodDark, M4(x + 3, my + s * hgt * 0.25, RZ + s * 1.9, 0, 0, s * 0.35));
        }
      } else railGround.push([x, g]);
    }
    // ore carts standing on the line
    for (const cx of [-310, -190, 330]) {
      const y = world.heightAt(cx, RZ);
      timber.add(new THREE.BoxGeometry(2.4, 1.1, 1.7), woodDark, M4(cx, y + 1.0, RZ));
      timber.add(new THREE.BoxGeometry(2.6, 0.12, 1.85), steel, M4(cx, y + 1.58, RZ));
      for (const ex of [-0.8, 0.8]) for (const s of [-0.9, 0.9]) timber.add(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 8).rotateX(Math.PI / 2), steel, M4(cx + ex, y + 0.45, RZ + s));
      world.colliders.push({ x: cx, z: RZ, r: 1.6, kind: 'cart', h: 1.6 });
    }
  }

  // ---- mining camps: a mine portal in the canyon wall, a head frame above it, shacks, a water tower or windmill
  const wallX = (z, dir, x0) => { const f = world.heightAt(x0, z); for (let x = x0; Math.abs(x - x0) < 140; x += dir * 1.5) if (world.heightAt(x, z) > f + 9) return x; return x0 + dir * 60; };
  const camp = (z, dir) => {
    const cx = L.road.reduce((b, p) => (Math.abs(p[1] - z) < Math.abs(b[1] - z) ? p : b))[0];
    const wx = wallX(z, dir, cx), fx = wx - dir * 3, fy = world.heightAt(fx - dir * 4, z), yaw = dir > 0 ? Math.PI : 0;
    // portal: posts, lintel, dark adit cut into the rock, plank cladding, a short track and a cart
    const px = wx - dir * 1.2;
    for (const s of [-2.2, 2.2]) timber.add(new THREE.BoxGeometry(0.5, 4.6, 0.5), wood, M4(px, fy + 2.3, z + s));
    timber.add(new THREE.BoxGeometry(0.6, 0.6, 5.8), wood, M4(px, fy + 4.7, z));
    timber.add(new THREE.BoxGeometry(2.4, 4.2, 3.9), paperMaterial('#1d1714', { vertexColors: false, ink: 0 }), M4(px + dir * 1.1, fy + 2.1, z));
    for (let k = 0; k < 4; k++) timber.add(new THREE.BoxGeometry(0.12, 0.5, 6.2), woodDark, M4(px - dir * 0.2, fy + 5.2 + k * 0.5, z));
    for (let k = 0; k < 9; k++) {
      const x = px - dir * (2 + k * 2.2), y = world.heightAt(x, z);
      timber.add(new THREE.BoxGeometry(0.3, 0.14, 2.2), woodDark, M4(x, y + 0.07, z));
      for (const s of [-0.6, 0.6]) timber.add(new THREE.BoxGeometry(2.25, 0.1, 0.08), steel, M4(x, y + 0.2, z + s));
    }
    { const x = px - dir * 9, y = world.heightAt(x, z); timber.add(new THREE.BoxGeometry(2.2, 1, 1.5), woodDark, M4(x, y + 0.9, z)); world.colliders.push({ x, z, r: 1.4, kind: 'cart', h: 1.4 }); }
    // head frame on the plateau above
    { const hx = wx + dir * 16, hy = world.heightAt(hx, z), H = 14;
      for (const [ex, ez] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) timber.add(new THREE.BoxGeometry(0.4, H, 0.4), wood, M4(hx + ex * (1 - 0.2), hy + H / 2, z + ez * (1 - 0.2), 0, ez * 0.07, -ex * 0.07));
      for (let yy = 3; yy < H; yy += 3.5) for (const s of [-1, 1]) { timber.add(new THREE.BoxGeometry(3.6, 0.22, 0.22), woodDark, M4(hx, hy + yy, z + s * 1.7)); timber.add(new THREE.BoxGeometry(0.22, 0.22, 3.6), woodDark, M4(hx + s * 1.7, hy + yy, z)); }
      timber.add(new THREE.TorusGeometry(1.5, 0.16, 6, 16), steel, M4(hx, hy + H + 0.6, z, Math.PI / 2));
      timber.add(new THREE.BoxGeometry(5, 0.3, 0.3), woodDark, M4(hx - dir * 1.5, hy + H - 3, z, 0, 0, dir * 0.6));
      world.colliders.push({ x: hx, z, r: 2.6, kind: 'post' }); }
    // shacks on the floor beside the portal
    const spots = [];
    for (let tries = 0; spots.length < 4 && tries < 200; tries++) {
      const x = fx - dir * (14 + rng() * 26), zz = z + (rng() - 0.5) * 60;
      if (floorAt(x, zz) > -6 || roadD(x, zz) < 12 || world.normalAt(x, zz).y < 0.92 || spots.some((s) => Math.hypot(s[0] - x, s[1] - zz) < 13) || !free(x, zz, 6)) continue;
      spots.push([x, zz]);
    }
    for (const [x, zz] of spots) { world.houses.push(addHouse(world, x, zz, yaw + (rng() - 0.5) * 0.5, rng() < 0.25, 'shack')); placed.push([x, zz, 7]); }
    return { fx, z, dir, spots };
  };
  const campA = camp(176, -1), campB = camp(-170, 1);

  // water tower (camp A) and windmill (camp B)
  const nearCamp = (C, d) => { for (let tries = 0; tries < 100; tries++) { const x = C.fx - C.dir * (10 + rng() * 34), z = C.z + (rng() - 0.5) * 70; if (floorAt(x, z) < -5 && roadD(x, z) > 10 && free(x, z, 4)) { placed.push([x, z, d]); return [x, z]; } } return null; };
  { const p = nearCamp(campA, 4); if (p) { const [x, z] = p, y = world.heightAt(x, z);
    for (const [ex, ez] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) timber.add(new THREE.BoxGeometry(0.35, 7, 0.35), wood, M4(x + ex, y + 3.5, z + ez));
    timber.add(new THREE.CylinderGeometry(2.4, 2.4, 3.2, 12), wood, M4(x, y + 8.6, z));
    for (const yy of [7.4, 9.8]) timber.add(new THREE.TorusGeometry(2.42, 0.07, 4, 16).rotateX(Math.PI / 2), steel, M4(x, y + yy, z));
    timber.add(new THREE.ConeGeometry(2.7, 1.6, 12), woodDark, M4(x, y + 11, z));
    world.colliders.push({ x, z, r: 2.6, kind: 'post' }); } }
  { const p = nearCamp(campB, 4); if (p) { const [x, z] = p, y = world.heightAt(x, z), H = 11;
    for (const [ex, ez] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) timber.add(new THREE.BoxGeometry(0.22, H, 0.22), steel, M4(x + ex * 0.6, y + H / 2, z + ez * 0.6, 0, ez * 0.08, -ex * 0.08));
    const hub = new THREE.Vector3(x + 0.9, y + H + 0.4, z);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; timber.add(new THREE.BoxGeometry(0.05, 2.2, 0.5), steel, M4(hub.x, hub.y + Math.sin(a) * 1.2, hub.z + Math.cos(a) * 1.2, Math.PI / 2, a, 0)); }
    timber.add(new THREE.BoxGeometry(2.6, 0.12, 0.12), steel, M4(x - 0.6, y + H + 0.4, z));
    timber.add(new THREE.BoxGeometry(0.05, 1.2, 1.6), steel, M4(x - 1.9, y + H + 0.6, z));
    world.colliders.push({ x, z, r: 1.6, kind: 'post' }); } }

  // covered wagons, barrels and crates around the camps; a fenced vegetable plot (breakable) at camp A
  const canvas = paperMaterial('#e8dcc0', { vertexColors: false, side: THREE.DoubleSide });
  for (const C of [campA, campB]) {
    for (let k = 0; k < 2; k++) { const p = nearCamp(C, 3.5); if (!p) continue; const [x, z] = p, y = world.heightAt(x, z), yaw = rng() * Math.PI;
      timber.add(new THREE.BoxGeometry(3.8, 0.7, 1.8), wood, M4(x, y + 1.05, z, yaw));
      for (const ex of [-1.3, 1.3]) for (const s of [-1, 1]) timber.add(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 10).rotateX(Math.PI / 2), woodDark, M4(x + Math.cos(yaw) * ex + Math.sin(yaw) * s * 0.98, y + 0.6, z - Math.sin(yaw) * ex + Math.cos(yaw) * s * 0.98, yaw));
      timber.add(new THREE.CylinderGeometry(1.05, 1.05, 3.4, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), canvas, M4(x, y + 1.35, z, yaw));
      world.colliders.push({ x, z, r: 2.1, kind: 'cart', h: 2 }); }
    for (let k = 0; k < 7; k++) { const p = nearCamp(C, 1); if (!p) continue; const [x, z] = p, y = world.heightAt(x, z);
      if (rng() < 0.5) timber.add(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 9), rng() < 0.5 ? woodDark : paperMaterial('#8a3f2a', { vertexColors: false }), M4(x, y + 0.5, z));
      else timber.add(new THREE.BoxGeometry(1, 1, 1), wood, M4(x, y + 0.5, z, rng() * 3));
      world.colliders.push({ x, z, r: 0.7, kind: 'crate', h: 1 }); }
  }
  { const p = nearCamp(campA, 9); if (p) { const [x, z] = p, W = 14, D = 9, y = world.heightAt(x, z);
    const crop = paperMaterial('#6f8a3c', { vertexColors: false });
    for (let k = 0; k < 5; k++) timber.add(new THREE.BoxGeometry(W - 2, 0.35, 0.8), crop, M4(x, world.heightAt(x, z - D / 2 + 1.2 + k * 1.6) + 0.15, z - D / 2 + 1.2 + k * 1.6));
    const post = new THREE.BoxGeometry(0.14, 1.2, 0.14), rail = new THREE.BoxGeometry(2.6, 0.1, 0.06);
    const sides = [[[x - W / 2, z - D / 2], [1, 0], W], [[x - W / 2, z + D / 2], [1, 0], W], [[x - W / 2, z - D / 2], [0, 1], D], [[x + W / 2, z - D / 2], [0, 1], D]];
    for (const [[sx, sz], [dx, dz], len] of sides) for (let s = 0; s < len - 0.1; s += 2.6) {
      const fx0 = sx + dx * s, fz0 = sz + dz * s, fy = world.heightAt(fx0, fz0), yawF = Math.atan2(-dz, dx);
      const it = BR.item({ seg: [fx0, fz0, fx0 + dx * 2.6, fz0 + dz * 2.6], y: fy, color: '#8a6a4c', chips: 6 });
      BR.part(it, post, M.wood, M4(fx0, fy + 0.55, fz0, yawF));
      for (const hh of [0.45, 0.95]) BR.part(it, rail, M.wood, M4(fx0 + dx * 1.3, fy + hh, fz0 + dz * 1.3, yawF));
    } } }
  // plank footbridges over the dry riverbed (breakable)
  for (const fz of [205, -200]) {
    const i = L.road.reduce((b, p, k) => (Math.abs(p[1] - fz) < Math.abs(L.road[b][1] - fz) ? k : b), 0), [rx, rz] = L.road[i];
    const plank = new THREE.BoxGeometry(2.6, 0.16, 3.2), rail = new THREE.BoxGeometry(2.6, 0.08, 0.08), post = new THREE.BoxGeometry(0.12, 1, 0.12);
    const yDeck = Math.max(world.heightAt(rx - 8, rz), world.heightAt(rx + 8, rz)) + 0.1;
    for (let s = -7.8; s < 7.8; s += 2.6) {
      const x = rx + s + 1.3;
      const it = BR.item({ seg: [x - 1.3, rz, x + 1.3, rz], y: yDeck - 1, color: '#7d5f45', chips: 6 });
      BR.part(it, plank, M.wood, M4(x, yDeck, rz));
      for (const sz of [-1.5, 1.5]) { BR.part(it, rail, M.wood, M4(x, yDeck + 0.85, rz + sz)); BR.part(it, post, M.wood, M4(x - 1.2, yDeck + 0.45, rz + sz)); }
      for (const sz of [-1.2, 1.2]) BR.part(it, post, M.wood, M4(x, (yDeck + world.heightAt(x, rz + sz)) / 2 - 0.1, rz + sz, 0, 0, 0));
    }
  }

  // ---- the fossil: a huge skeleton draped over the mid-mesa rim, skull on the floor facing the flag
  {
    const bone = paperMaterial(BONE, { vertexColors: false }), shade = paperMaterial(BONE_SHADE, { vertexColors: false });
    const fossil = new BatchSimple(), z0 = -6, N = 22, x0 = 134, x1 = 46, K = 1.7;   // K: overall scale
    const P = [];
    for (let i = 0; i <= N; i++) { const t = i / N, x = x0 + (x1 - x0) * t, zz = z0 + Math.sin(t * 3.2) * 3; P.push(new THREE.Vector3(x, world.heightAt(x, zz) + 2.2 + 3.4 * Math.sin(Math.PI * Math.min(1, t * 1.15)), zz)); }
    for (let i = 0; i < N; i++) {
      const a = P[i], b = P[i + 1], t = i / N, s = (0.55 + 0.9 * t) * K;            // tail (plateau) to neck (floor)
      const mid = a.clone().add(b).multiplyScalar(0.5), ang = Math.atan2(b.y - a.y, b.x - a.x), yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
      fossil.add(new THREE.BoxGeometry(a.distanceTo(b) * 0.66, 0.9 * s, 1.1 * s), bone, M4(mid.x, mid.y, mid.z, yaw, 0, ang));
      fossil.add(new THREE.BoxGeometry(a.distanceTo(b) * 0.2, 0.7 * s, 0.8 * s), shade, M4(b.x, b.y, b.z, yaw, 0, ang));   // disc between vertebrae
      fossil.add(new THREE.ConeGeometry(0.28 * s, 1.5 * s, 4), shade, M4(mid.x, mid.y + 0.9 * s, mid.z, yaw, 0, ang - 0.3));
      if (t > 0.22 && t < 0.78) for (const sd of [-1, 1]) {                    // ribs arching down to the ground
        let q = mid.clone(); const len = (3.4 + 4.2 * Math.sin(Math.PI * (t - 0.22) / 0.56)) * K;
        for (let k = 0; k < 5; k++) {
          const a2 = (k / 5) * 1.5, step = len / 5, dz = Math.cos(a2) * step * sd, dy = -Math.sin(a2) * step - 0.3 * k * 0.2;
          const nq = q.clone().add(new THREE.Vector3((rng() - 0.5) * 0.1, dy, dz));
          const gy = world.heightAt(nq.x, nq.z) + 0.2; if (nq.y < gy) nq.y = gy;
          const m2 = q.clone().add(nq).multiplyScalar(0.5);
          fossil.add(new THREE.BoxGeometry(0.5, q.distanceTo(nq) + 0.15, 0.46), bone, M4(m2.x, m2.y, m2.z, 0, Math.atan2(nq.z - q.z, nq.y - q.y), 0));
          q = nq;
        }
        world.colliders.push({ x: q.x, z: q.z, r: 0.5, kind: 'post', h: 1.2 });
      }
    }
    // skull
    const hp = P[N], hy = world.heightAt(hp.x - 2.5, hp.z);
    const sk = new THREE.Vector3(hp.x - 3 * K, hy + 1.6 * K, hp.z), S = K;
    fossil.add(new THREE.BoxGeometry(4.6 * S, 2.2 * S, 2.4 * S), bone, M4(sk.x, sk.y, sk.z, 0, 0, -0.12));
    fossil.add(new THREE.BoxGeometry(2.6 * S, 1.3 * S, 1.9 * S), bone, M4(sk.x - 2.6 * S, sk.y - 0.35 * S, sk.z, 0, 0, -0.18));
    fossil.add(new THREE.BoxGeometry(4.2 * S, 0.6 * S, 2 * S), shade, M4(sk.x - 1.2 * S, sk.y - 1.5 * S, sk.z, 0, 0, 0.18));
    for (const s of [-1, 1]) {
      fossil.add(new THREE.BoxGeometry(0.8 * S, 0.7 * S, 0.2), paperMaterial('#2a2420', { vertexColors: false, ink: 0 }), M4(sk.x + 0.6 * S, sk.y + 0.3 * S, sk.z + s * 1.21 * S));
      fossil.add(new THREE.ConeGeometry(0.3 * S, 1.6 * S, 5), shade, M4(sk.x + 1.2 * S, sk.y + 1.5 * S, sk.z + s * 0.8 * S, 0, s * 0.35, 0.5));
      for (let k = 0; k < 5; k++) fossil.add(new THREE.ConeGeometry(0.12 * S, 0.45 * S, 4), bone, M4(sk.x - 3.6 * S + k * 0.55 * S, sk.y - 1.05 * S, sk.z + s * 0.85 * S, 0, 0, Math.PI));
    }
    world.colliders.push({ x: sk.x - 1, z: sk.z, r: 2.6 * S, kind: 'rock' });
    for (let i = N - 4; i <= N; i++) world.colliders.push({ x: P[i].x, z: P[i].z, r: 0.9, kind: 'post', h: 1.3 });
    fossil.build(scene, world.blockers);
  }

  // firing positions for the AI (snipers, tank destroyers): plateau rims looking down into the canyons
  const rims = [];
  for (let x = -330; x <= 330; x += 12) for (let z = -300; z <= 300; z += 12) {
    const fd = floorAt(x, z);
    if (fd < 12 || fd > 17 || L.onRamp(x, z) || world.normalAt(x, z).y < 0.92 || nearSpawnCap(x, z, -20)) continue;
    rims.push(new THREE.Vector3(x, 0, z));
  }
  for (let i = 0; i < rims.length; i += 3) world.coverSpots.push(rims[i]);

  rocks.build(scene, rockMat, world.blockers);
  farRocks.build(scene, rockMat, null);
  timber.build(scene, null);
  trestleLegs.build(scene, world.blockers);
}

/** Plain batch for painted parts (no vertex colours): one merged mesh per material. */
export class BatchSimple {
  constructor() { this.map = new Map(); }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.applyMatrix4(matrix);
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g = paperize(g, { lines: !!mat.userData?.paper, strokes: !!mat.userData?.paper });
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  build(scene, blockers) {
    for (const [mat, geos] of this.map) {
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      if (blockers) blockers.push(m);
      geos.forEach((g) => g.dispose());
    }
  }
}
