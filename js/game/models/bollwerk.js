/**
 * Bollwerk, the German heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * A Maus-sized super-heavy: towering box hull with armoured side skirts down over the wheels (ten road wheels below),
 * big D-ring shackles and corner headlights, periscopes on the hull roof, tool racks on the skirts, a large grilled
 * engine deck, muffler and tail lights. Huge box turret with sloped walls, a stepped front block round the mantlet,
 * a two-tier round cupola ringed with glass, a raised sight, a pistol port, canvas rolls and two antennas; long gun
 * with an octagonal slotted muzzle brake. Grey-tan with diagonal brown bands.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';

export const BOTTOM = [[-0.5, -0.4], [-0.43, -0.5], [0.26, -0.5], [0.5, -0.3], [0.5, 0.3], [0.26, 0.5], [-0.43, 0.5], [-0.5, 0.4]];
export const TOP = [[-0.44, -0.29], [-0.38, -0.37], [0.12, -0.37], [0.33, -0.2], [0.33, 0.2], [0.12, 0.37], [-0.38, 0.37], [-0.44, 0.29]];
/** The skirts and the tall hull cover the fenders: buildModel skips its fender toolbox and lamps. */
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a6957f', { camo: ['#b9a98f', '#70604f', 0.9, 'stripes'] }),
    shade: paperMaterial('#6f6356'),
    wheel: paperMaterial('#a99a82'),
    trackPlain: paperMaterial('#4a443e'),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** The whole hull is this model's own (buildModel skips its shared hull and builds no hull plates of its own). */
export const HULL = true;

/**
 * Hull cross-section, right half, from the belly up (z, y): the tunnel the track runs in, the armoured skirt with a
 * bevelled foot, a small lip, the shoulder sloping in to the roof. Mirrored for the left half.
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H;
  return [[iz, 0.42], [iz, 1.0], [W2 + 0.01, 1.0], [W2 + 0.01, 0.64], [W2 + 0.07, 0.6], [W2 + 0.14, 0.7], [W2 + 0.14, 1.36],
    [W2 + 0.08, 1.42], [W2 * 0.78 + 0.03, H - 0.06], [W2 * 0.74, H]];
}

/**
 * Hull solid lofted along x through cross-sections. Each vertex is clamped between the hull's bottom line (belly rising
 * into the lower front plate and the rear) and its top line (roof falling into the glacis and the rear slope), so the
 * glacis, the cut front corners, the skirt fronts and the sloped rear all come out of one shape.
 */
export function shellGeometry(d) {
  const L = d.L, H = d.H, x1 = L / 2, x0 = -L / 2, noseY = 1.0, runG = 1.28 * (H - noseY);
  const yTop = (x) => (x > x1 - runG ? H - ((x - (x1 - runG)) / runG) * (H - noseY) : x < x0 + 0.45 ? H - ((x0 + 0.45 - x) / 0.45) * 0.4 : H);
  const yBot = (x) => (x > x1 - 0.45 ? 0.42 + ((x - (x1 - 0.45)) / 0.45) * (noseY - 0.42) : x < x0 + 0.3 ? 0.42 + ((x0 + 0.3 - x) / 0.3) * 0.23 : 0.42);
  const half = halfSection(d), ring = [...half, ...half.slice().reverse().map(([z, y]) => [-z, y])];
  const xs = [x0, x0 + 0.15, x0 + 0.3, x0 + 0.45];
  for (let i = 0; i <= 10; i++) xs.push(x1 - runG + (i / 10) * runG);
  if (!xs.includes(x1 - 0.45)) xs.push(x1 - 0.45);
  xs.sort((a, b) => a - b);
  const secs = xs.map((x) => ring.map(([z, y]) => new THREE.Vector3(x, Math.min(Math.max(y, yBot(x)), yTop(x)), z)));
  const pos = [];
  const tri = (a, b, c) => {
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-10) return;
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  let roofTri = -1;
  const roofI = half.length - 1, midK = Math.floor(secs.length / 3);
  for (let k = 0; k < secs.length - 1; k++) {
    const A = secs[k], B = secs[k + 1];
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      if (k === midK && i === roofI) roofTri = pos.length;
      tri(A[i], B[i], B[j]); tri(A[i], B[j], A[j]);
    }
  }
  // the roof strip must face up: otherwise every side triangle is wound inward, flip them all
  const flip = (from, to) => { for (let i = from; i < to; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; } };
  { const i = roofTri, ny = (pos[i + 5] - pos[i + 2]) * (pos[i + 6] - pos[i]) - (pos[i + 3] - pos[i]) * (pos[i + 8] - pos[i + 2]); if (ny < 0) flip(0, pos.length); }
  // rear cap (the front collapses to the nose line, no cap needed), facing back
  const cap = secs[0].filter((v, i, a) => v.distanceTo(a[(i + 1) % a.length]) > 1e-4);   // clamping merges points: drop repeats
  const idx = THREE.ShapeUtils.triangulateShape(cap.map((v) => new THREE.Vector2(v.z, v.y)), []);
  const from = pos.length;
  for (const [a, b, c] of idx) tri(cap[a], cap[b], cap[c]);
  for (let i = from; i < pos.length; i += 9) {
    const nx = (pos[i + 4] - pos[i + 1]) * (pos[i + 8] - pos[i + 2]) - (pos[i + 5] - pos[i + 2]) * (pos[i + 7] - pos[i + 1]);
    if (nx > 0) flip(i, i + 9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return { geo: g, noseY, runG, yTop, yBot, half };
}

/** Armour plates from the shell's own faces, grouped by zone from each face's outward normal. */
function shellPlates(geo, noseY) {
  const p = geo.attributes.position, byZone = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const cy = (a.y + b.y + c.y) / 3;
    const zone = n.y < -0.6 ? 'belly' : n.x > 0.45 ? (cy > noseY ? 'ufp' : 'lfp') : n.x < -0.45 ? 'rear' : n.y > 0.75 ? 'roof' : 'side';
    (byZone[zone] ||= []).push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  return Object.entries(byZone).map(([zone, arr]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return [zone, g]; });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, sz = W2 + 0.14, roofZ = W2 * 0.74, gA = Math.atan2(H - noseY, runG);
  // skirt panel seams with bolt heads, top and bottom
  const seams = 6, sx0 = -L / 2 + 0.5, sx1 = L / 2 - runG + 0.3;
  for (const sg of [-1, 1]) {
    for (let k = 0; k <= seams; k++) {
      const x = sx0 + ((sx1 - sx0) * k) / seams;
      add(chamferBox(0.06, 0.64, 0.03, 0.01), Hm.shade, rg, [x, 1.03, sg * (sz + 0.005)]);
    }
    for (let k = 0; k < seams; k++) for (const y of [0.8, 1.27]) for (const e of [0.25, 0.75]) {
      add(cylZ(0.038, 0.04, 6), Hm.shade, rg, [sx0 + ((sx1 - sx0) * (k + e)) / seams, y, sg * (sz + 0.01)], smooth);
    }
    // tool racks on the skirts: tow bars and tubes in clamps
    for (const [x0, nT, len] of [[-0.2, 2, 1.3], [-2.0, 3, 1.1]]) {
      for (let i = 0; i < nT; i++) add(cylX(0.055, 0.055, len, 8), Hm.shade, rg, [x0, 0.9 + i * 0.13, sg * (sz + 0.08)], smooth);
      for (const e of [-len * 0.38, len * 0.38]) add(chamferBox(0.08, 0.16 + nT * 0.13, 0.08, 0.015), M.dark, rg, [x0 + e, 0.9 + (nT - 1) * 0.065, sg * (sz + 0.04)]);
    }
  }
  // giant D-ring shackles on the lower front plate
  const lx = L / 2 - 0.22, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.22, 0.26, 0.3, 0.03), M.steel, body, [lx, ly + 0.1, sg * innerHalf * 0.7]);
    add(new THREE.TorusGeometry(0.19, 0.055, 6, 12).rotateY(Math.PI / 2), M.steel, body, [lx + 0.17, ly - 0.12, sg * innerHalf * 0.7], smooth).rotation.z = 0.45;
  }
  // headlights in square housings on the cut front corners, tilted with the glacis
  for (const sg of [-1, 1]) {
    const x = L / 2 - runG * 0.42, y = yTop(x), z = sg * (roofZ - 0.05);
    const hs = add(chamferBox(0.36, 0.3, 0.38, 0.05), Hm.shade, body, [x + Math.sin(gA) * 0.12, y + Math.cos(gA) * 0.12, z]); hs.rotation.z = -gA;
    add(cylX(0.12, 0.12, 0.05, 10), M.glass, body, [x + Math.sin(gA) * 0.12 + 0.19, y + Math.cos(gA) * 0.12 + 0.02, z], { lines: false, strokes: false });
  }
  // driver's and crew periscopes along the front of the roof, and a small light
  const px = L / 2 - runG - 0.25;
  for (const z of [-roofZ * 0.62, -roofZ * 0.15, roofZ * 0.62]) {
    add(chamferBox(0.3, 0.16, 0.42, 0.03), Hm.shade, body, [px, H + 0.08, z]);
    add(chamferBox(0.04, 0.08, 0.3, 0.01), Hm.glass, body, [px + 0.16, H + 0.09, z]);
  }
  add(chamferBox(0.14, 0.1, 0.2, 0.02), M.glass, body, [px - 0.45, H + 0.05, roofZ * 0.3], { lines: false, strokes: false });
  // engine deck: two big louvred grilles and a pair of intake covers
  const gx = -L / 2 + 1.25;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.35, 0.12, 1.05, 0.035), Hm.shade, body, [gx, H + 0.03, sg * roofZ * 0.48]);
    add(chamferBox(1.2, 0.04, 0.9, 0.01), M.dark, body, [gx, H + 0.08, sg * roofZ * 0.48]);
    for (let k = 0; k < 11; k++) add(chamferBox(0.07, 0.04, 0.88, 0.01), Hm.shade, body, [gx - 0.55 + k * 0.11, H + 0.1, sg * roofZ * 0.48]).rotation.z = 0.35;
    add(chamferBox(0.6, 0.12, 0.5, 0.03), Hm.paint, body, [gx + 1.1, H + 0.04, sg * roofZ * 0.55]);
  }
  // rear plate: muffler on brackets, tail lights, shackles, a louvred panel
  const rx = -L / 2, mx = rx - 0.18, my = 1.15;
  add(cylZ(0.17, roofZ * 1.1, 10), Hm.canvas, body, [mx, my, 0], smooth);
  for (const sg of [-1, 1]) {
    add(cylZ(0.185, 0.07, 10), Hm.shade, body, [mx, my, sg * roofZ * 0.55], smooth);
    add(chamferBox(0.24, 0.08, 0.1, 0.015), M.steel, body, [mx + 0.1, my, sg * roofZ * 0.3]);
    add(chamferBox(0.1, 0.24, 0.36, 0.02), M.dark, body, [rx - 0.02, 1.48, sg * (W2 - 0.3)]);
    add(chamferBox(0.04, 0.17, 0.28, 0.015), Hm.tail, body, [rx - 0.08, 1.48, sg * (W2 - 0.3)]);
    add(new THREE.TorusGeometry(0.13, 0.04, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.12, 0.78, sg * innerHalf * 0.6], smooth);
  }
  for (let k = 0; k < 4; k++) add(chamferBox(0.03, 0.04, roofZ * 0.9, 0.005), M.dark, body, [rx - 0.02, 1.55 + k * 0.07, 0]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.92 - 0.05, z * 0.88]), sc(TOP).map(([x, z]) => [x * 0.92 - 0.05, z * 0.88]), th - 0.01, th + 0.03), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.42, Math.min(tl, tw) * 0.44, 0.08, 14), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = (y) => tw * (0.5 - (0.13 * y) / th), tilt = Math.atan2(0.13 * tw, th);
  // nation cross, pistol port
  for (const sg of [-1, 1]) {
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.02, th * 0.55, sg * (wallZ(th * 0.55) + 0.012)], smooth).rotation.x = -sg * tilt;
    add(cylZ(0.11, 0.06, 10), Hm.shade, oscTop, [tl * 0.2, th * 0.33, sg * (wallZ(th * 0.33) + 0.02)], smooth);
    add(cylZ(0.05, 0.08, 8), M.dark, oscTop, [tl * 0.2, th * 0.33, sg * (wallZ(th * 0.33) + 0.03)], smooth);
  }
  // two-tier commander's cupola ringed with glass
  const cx = -tl * 0.1, cz = tw * 0.06;
  add(cylY(0.62, 0.66, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.06, cz], smooth);
  add(cylY(0.44, 0.47, 0.28, 14), Hm.paint, oscTop, [cx, th + 0.25, cz], smooth);
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; add(chamferBox(0.05, 0.1, 0.2, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.46, th + 0.27, cz + Math.sin(a) * 0.46]).rotation.y = -a; }
  add(cylY(0.4, 0.42, 0.06, 14), Hm.shade, oscTop, [cx, th + 0.42, cz], smooth);
  // raised gunner's sight (left front) and a periscope (right front)
  const sx = tl * 0.24, ssz = -tw * 0.3;
  add(chamferBox(0.2, 0.22, 0.2, 0.02), Hm.shade, oscTop, [sx, th + 0.11, ssz]);
  add(chamferBox(0.42, 0.3, 0.46, 0.04), Hm.paint, oscTop, [sx, th + 0.36, ssz]);
  add(chamferBox(0.03, 0.15, 0.34, 0.01), Hm.glass, oscTop, [sx + 0.22, th + 0.37, ssz]);
  add(chamferBox(0.46, 0.035, 0.5, 0.01), Hm.shade, oscTop, [sx + 0.02, th + 0.525, ssz]);
  add(chamferBox(0.3, 0.16, 0.36, 0.03), Hm.shade, oscTop, [sx, th + 0.08, tw * 0.3]);
  add(chamferBox(0.03, 0.08, 0.26, 0.01), Hm.glass, oscTop, [sx + 0.16, th + 0.09, tw * 0.3]);
  // loader's hatch and vent
  add(cylY(0.3, 0.32, 0.08, 12), Hm.shade, oscTop, [-tl * 0.3, th + 0.04, -tw * 0.22], smooth);
  add(chamferBox(0.12, 0.06, 0.38, 0.01), M.steel, oscTop, [-tl * 0.3, th + 0.1, -tw * 0.22]);
  add(cylY(0.1, 0.12, 0.12, 8), M.dark, oscTop, [tl * 0.05, th + 0.06, tw * 0.2], smooth);
  // canvas rolls and a bag strapped to the rear of the left side; a stowage box on the right
  const rz = -(wallZ(th * 0.5) + 0.16);
  for (const [yy, ox] of [[th * 0.35, 0], [th * 0.35, 0.95], [th * 0.68, 0.45]]) {
    add(cylX(0.16, 0.16, 0.85, 8), Hm.canvas, oscTop, [-tl * 0.32 + ox - 0.45, yy, rz], smooth);
    for (const e of [-0.25, 0.25]) add(cylX(0.17, 0.17, 0.05, 8), Hm.strap, oscTop, [-tl * 0.32 + ox - 0.45 + e, yy, rz], smooth);
  }
  add(chamferBox(0.9, th * 0.55, 0.32, 0.05), Hm.canvas, oscTop, [-tl * 0.33, th * 0.5, wallZ(th * 0.5) + 0.16]);
  // rear rack and two antennas
  add(chamferBox(0.4, th * 0.45, tw * 0.6, 0.04), Hm.shade, oscTop, [-tl * 0.5 - 0.12, th * 0.42, 0]);
  add(chamferBox(0.06, 0.06, tw * 0.68, 0.015), M.steel, oscTop, [-tl * 0.5 - 0.34, th * 0.64, 0]);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.42, az = sg * tw * 0.32;
    add(cylY(0.07, 0.09, 0.14, 6), M.dark, oscTop, [ax, th + 0.07, az], smooth);
    add(cylY(0.016, 0.026, sg < 0 ? 2.4 : 1.9, 4), M.dark, oscTop, [ax, th + 0.14 + (sg < 0 ? 1.2 : 0.95), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // mantlet: rounded block with a heavy gun collar
  // the sloped front face at the gun axis sits at tl * (0.5 - 0.14 * 0.45); the mantlet leans back like the turret front
  const fx = d.tl * (0.5 - 0.17 * 0.45) - tf, mw = d.tw * 0.26, c = 0.1;
  const oct = (x0, x1, w) => [[x0, -w + c], [x0 + c, -w], [x1 - c, -w], [x1, -w + c], [x1, w - c], [x1 - c, w], [x0 + c, w], [x0, w - c]];
  const mant = loft(oct(tf + fx - 0.3, tf + fx + 0.32, mw), oct(tf + fx - 0.3, tf + fx + 0.12, mw * 0.85), d.th * 0.1, d.th * 0.86);
  add(mant, Hm.paint, turret);
  add(cylX(gr * 2.3, gr * 2.5, 0.42, 12), Hm.shade, turret, [tf + fx + 0.38, y, 0], smooth);
  // barrel: thick base, long tapering tube, octagonal slotted muzzle brake with a dark bore
  // thick base sleeve runs back into the collar (gun pivot sits at tf + 0.1), so the tube is always seated
  const s0 = fx + 0.2, e0 = gl * 0.3 + 0.45;
  add(cylX(gr * 1.5, gr * 1.6, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.2, gl * 0.66, 12), Hm.paint, barrel, [gl * 0.65, ay, 0], smooth);
  add(cylX(gr * 1.35, gr * 1.35, 0.06, 12), Hm.shade, barrel, [gl * 0.46, ay, 0], smooth);
  const bL = gr * 4.2, bx = gl - bL / 2 + 0.15;
  add(cylX(gr * 1.75, gr * 1.75, bL, 8), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 8), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], smooth);
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.16, gr * 1.6, 0.04, 0.005), M.dark, barrel, [bx - bL * 0.28 + k * bL * 0.26, ay, sg * gr * 1.62]);
  return gl + 0.18;
}
