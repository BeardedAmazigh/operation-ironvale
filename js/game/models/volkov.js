/**
 * Volkov, the Soviet medium tank: its own model, built to the concept art (an original design, in-game name kept).
 * Low lofted hull (shell.js) with a long, shallow glacis, hexagonal headlights and D-ring shackles, thin segmented
 * side skirts over the top of six road wheels, flat front mudguards, an engine deck with a big grille, a muffler
 * across the rear and tail lights. A wide, low faceted dome turret: cupola with periscopes, a heavy machine gun on a
 * mount, sight boxes with glass, stowage boxes on the rear flanks, an antenna. Long gun with a bore evacuator and a
 * slotted muzzle brake. Olive with tan patches. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Dome rings (fractions of tl x tw): the outline at the ring, at 55 %, 85 % and at the flat roof. */
const RING = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [c * (c > 0 ? 0.5 : 0.47), s * 0.5 * (c > 0 ? 1 - 0.12 * c * c : 1)];
});
const scaleRing = (k, dx = 0) => RING.map(([x, z]) => [x * k + dx, z * k]);
export const BOTTOM = RING;
export const TOP = scaleRing(0.5, -0.04);   // armour plates run from the ring to the roof edge: the dome's mean slope
const LEVELS = [[RING, 0], [scaleRing(0.97, -0.005), 0.42], [scaleRing(0.84, -0.015), 0.78], [scaleRing(0.62, -0.03), 0.95], [TOP, 1]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#77733f', { camo: ['#948a55', '#55562f', 1.1] }),
    shade: paperMaterial('#504e2d'),
    wheel: paperMaterial('#7c7747'),
    trackPlain: paperMaterial('#5a4436'),
    canvas: paperMaterial('#a98f55'),
    strap: paperMaterial('#5a4a32'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Closed solid through several horizontal outlines (same vertex count), capped top and bottom, faces outward. */
export function stack(levels) {
  const pos = [], v = (x, y, z) => new THREE.Vector3(x, y, z);
  const tri = (a, b, c, out) => {
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-12) return;
    const flip = n.dot(out) < 0;
    for (const p of flip ? [a, c, b] : [a, b, c]) pos.push(p.x, p.y, p.z);
  };
  const ctr = (ring) => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  for (let k = 0; k < levels.length - 1; k++) {
    const [A, ya] = levels[k], [B, yb] = levels[k + 1], [cx, cz] = ctr(A);
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length, a0 = v(A[i][0], ya, A[i][1]), a1 = v(A[j][0], ya, A[j][1]), b0 = v(B[i][0], yb, B[i][1]), b1 = v(B[j][0], yb, B[j][1]);
      const out = v((A[i][0] + A[j][0]) / 2 - cx, 0, (A[i][1] + A[j][1]) / 2 - cz);
      tri(a0, a1, b1, out); tri(a0, b1, b0, out);
    }
  }
  for (const [k, up] of [[0, -1], [levels.length - 1, 1]]) {
    const [R, y] = levels[k], [cx, cz] = ctr(R), c = v(cx, y, cz);
    for (let i = 0; i < R.length; i++) { const j = (i + 1) % R.length; tri(c, v(R[i][0], y, R[i][1]), v(R[j][0], y, R[j][1]), v(0, up, 0)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/**
 * Hull cross-section, right half, from the belly up (z, y): the track tunnel, a thin skirt hanging over the top of the
 * road wheels, the hull side above it leaning in a little, a chamfered roof edge.
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz, 0.42], [iz, ft], [W2 + 0.01, ft], [W2 + 0.01, 0.8], [W2 + 0.06, 0.78], [W2 + 0.07, ft + 0.1], [W2 + 0.02, H - 0.1], [W2 - 0.12, H]];
}

/** Long, shallow glacis (20° from horizontal, as before) meeting a steep lower plate; short sloped rear. */
export function shellGeometry(d) {
  const noseY = 0.8;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) / Math.tan((20 * Math.PI) / 180), lfpRun: 0.55, rearTopRun: 0.35, rearTopDrop: 0.16, rearBotRun: 0.3, rearBotRise: 0.2 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, sz = W2 + 0.07, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, fw = d.trackW + 0.1;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  // skirt panel seams and bolts; flat mudguards over the idlers
  const seams = 5, sx0 = -L / 2 + 0.4, sx1 = L / 2 - runG * 0.55;
  for (const sg of [-1, 1]) {
    for (let k = 0; k <= seams; k++) add(chamferBox(0.05, ft + 0.1 - 0.8, 0.025, 0.008), Hm.shade, rg, [sx0 + ((sx1 - sx0) * k) / seams, (ft + 0.9) / 2, sg * (sz + 0.005)]);
    for (let k = 0; k < seams; k++) for (const e of [0.3, 0.7]) add(cylZ(0.028, 0.03, 6), Hm.shade, rg, [sx0 + ((sx1 - sx0) * (k + e)) / seams, ft + 0.03, sg * (sz + 0.008)], smooth);
    const mg = add(chamferBox(0.42, 0.05, fw, 0.02), Hm.paint, rg, [L / 2 - 0.22, noseY + 0.12, sg * (W2 - d.trackW / 2 + 0.04)]); mg.rotation.z = -0.25;
  }
  // D-ring shackles on the lower front plate
  const lx = L / 2 - 0.27, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.14, 0.16, 0.22, 0.02), M.steel, body, [lx + 0.02, ly + 0.06, sg * innerHalf * 0.6]);
    add(new THREE.TorusGeometry(0.12, 0.034, 5, 10).rotateY(Math.PI / 2), M.steel, body, [lx + 0.14, ly - 0.07, sg * innerHalf * 0.6], smooth).rotation.z = 0.5;
  }
  // hexagonal headlights in raised housings near the top corners of the glacis
  for (const sg of [-1, 1]) {
    const x = L / 2 - runG * 0.62, z = sg * (W2 - 0.42);
    const hs = add(cylX(0.17, 0.19, 0.2, 6), Hm.shade, body, onG(x, z, 0.1), smooth); hs.rotation.z = -gA * 0.4;
    add(cylX(0.13, 0.13, 0.04, 6), Hm.lamp, body, [x + 0.11, yTop(x) + 0.12, z], smooth);
  }
  // driver's periscopes at the top of the glacis, a stamped plate in the middle
  const px = L / 2 - runG + 0.1;
  add(chamferBox(0.26, 0.12, 0.5, 0.025), Hm.shade, body, [px, H + 0.06, -W2 * 0.35]);
  add(chamferBox(0.04, 0.07, 0.38, 0.01), Hm.glass, body, [px + 0.14, H + 0.07, -W2 * 0.35]);
  { const pl = add(chamferBox(0.5, 0.03, 0.9, 0.01), Hm.shade, body, onG(L / 2 - runG * 0.45, 0, 0.015)); pl.rotation.z = -gA; }
  // engine deck: a big louvred grille and filler caps; stowage boxes on the rear corners of the hull roof
  const gx = -L / 2 + 0.95;
  add(chamferBox(1.2, 0.08, W2 * 1.1, 0.03), Hm.shade, body, [gx, H + 0.02, 0]);
  add(chamferBox(1.05, 0.04, W2 * 0.95, 0.01), M.dark, body, [gx, H + 0.05, 0]);
  for (let k = 0; k < 10; k++) add(chamferBox(0.06, 0.04, W2 * 0.93, 0.01), Hm.shade, body, [gx - 0.46 + k * 0.102, H + 0.07, 0]).rotation.z = 0.35;
  for (const sg of [-1, 1]) {
    add(cylY(0.08, 0.09, 0.06, 8), Hm.shade, body, [gx + 0.75, H + 0.03, sg * W2 * 0.55], smooth);
    add(chamferBox(0.7, 0.28, 0.42, 0.03), Hm.shade, body, [-L / 2 + 0.55, H + 0.14, sg * (W2 - 0.3)]);
    add(chamferBox(0.72, 0.04, 0.44, 0.01), Hm.paint, body, [-L / 2 + 0.55, H + 0.29, sg * (W2 - 0.3)]);
  }
  // rear: muffler across the plate on brackets, tail lights, shackles
  const rx = -L / 2, my = H - 0.28;
  add(cylZ(0.14, W2 * 1.0, 10), Hm.shade, body, [rx - 0.14, my, 0], smooth);
  for (const sg of [-1, 1]) {
    add(cylZ(0.155, 0.06, 10), M.dark, body, [rx - 0.14, my, sg * W2 * 0.5], smooth);
    add(chamferBox(0.2, 0.06, 0.08, 0.015), M.steel, body, [rx - 0.06, my, sg * W2 * 0.32]);
    add(chamferBox(0.08, 0.2, 0.3, 0.02), M.dark, body, [rx - 0.03, H - 0.3, sg * (W2 - 0.22)]);
    add(chamferBox(0.04, 0.14, 0.22, 0.015), Hm.tail, body, [rx - 0.075, H - 0.3, sg * (W2 - 0.22)]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.09, 0.62, sg * innerHalf * 0.55], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const lv = LEVELS.map(([r, y]) => [r.map(([x, z]) => [x * tl, z * tw]), y * th]);
  add(stack(lv), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 16), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  // wall slope at mid height (for parts that sit on the side): z of the dome surface at y, and its lean
  const sideZ = (y) => { const f = y / th; for (let k = 0; k < LEVELS.length - 1; k++) { const [r0, y0] = LEVELS[k], [r1, y1] = LEVELS[k + 1]; if (f <= y1) return tw * (r0[4][1] + ((f - y0) / (y1 - y0)) * (r1[4][1] - r0[4][1])); } return tw * TOP[4][1]; };
  const lean = Math.atan2(sideZ(th * 0.35) - sideZ(th * 0.7), th * 0.35);
  // red star on both sides
  for (const sg of [-1, 1]) {
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.02, th * 0.52, sg * (sideZ(th * 0.52) + 0.015)], smooth).rotation.x = -sg * lean;
  }
  // commander's cupola (right rear) with periscopes and a hatch, a sight box with glass on its front
  const cx = -tl * 0.1, cz = tw * 0.16, ry = th;
  add(cylY(0.36, 0.4, 0.16, 12), Hm.paint, oscTop, [cx, ry + 0.06, cz], smooth);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.5; add(chamferBox(0.05, 0.07, 0.13, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.37, ry + 0.09, cz + Math.sin(a) * 0.37]).rotation.y = -a; }
  add(cylY(0.3, 0.32, 0.06, 12), Hm.shade, oscTop, [cx, ry + 0.17, cz], smooth);
  add(chamferBox(0.28, 0.24, 0.3, 0.03), Hm.shade, oscTop, [cx + 0.32, ry + 0.3, cz + 0.05]);
  add(chamferBox(0.03, 0.12, 0.22, 0.01), Hm.glass, oscTop, [cx + 0.47, ry + 0.31, cz + 0.05]);
  // loader's hatch (left) carrying a heavy machine gun on a box mount
  const lx = -tl * 0.08, lz = -tw * 0.17;
  add(cylY(0.3, 0.32, 0.07, 12), Hm.shade, oscTop, [lx, ry + 0.03, lz], smooth);
  add(cylY(0.05, 0.06, 0.26, 6), M.dark, oscTop, [lx, ry + 0.18, lz], smooth);
  add(chamferBox(0.3, 0.2, 0.24, 0.03), Hm.shade, oscTop, [lx + 0.05, ry + 0.38, lz]);
  add(chamferBox(0.5, 0.12, 0.12, 0.02), M.dark, oscTop, [lx + 0.25, ry + 0.4, lz]);
  add(cylX(0.035, 0.04, 0.75, 6), M.dark, oscTop, [lx + 0.85, ry + 0.41, lz], smooth);
  add(cylX(0.05, 0.05, 0.08, 6), M.dark, oscTop, [lx + 1.2, ry + 0.41, lz], smooth);
  // gunner's sight (left front) with glass, on the dome's shoulder
  const sx = tl * 0.17, sz = -tw * 0.22, sy = th * 0.93;
  add(chamferBox(0.34, 0.24, 0.3, 0.03), Hm.shade, oscTop, [sx, sy + 0.1, sz]);
  add(chamferBox(0.03, 0.14, 0.24, 0.01), Hm.glass, oscTop, [sx + 0.18, sy + 0.11, sz]);
  add(chamferBox(0.38, 0.03, 0.34, 0.01), Hm.paint, oscTop, [sx + 0.02, sy + 0.235, sz]);
  // stowage boxes with straps on the rear flanks, an antenna at the back
  for (const sg of [-1, 1]) {
    const bx = -tl * 0.34, by = th * 0.5, bz = sg * (sideZ(by) - 0.02);
    add(chamferBox(0.62, th * 0.62, 0.34, 0.06), Hm.canvas, oscTop, [bx, by, bz]);
    for (const e of [-0.18, 0.18]) add(chamferBox(0.05, th * 0.64, 0.36, 0.01), Hm.strap, oscTop, [bx + e, by, bz]);
  }
  add(chamferBox(0.32, th * 0.55, tw * 0.42, 0.05), Hm.canvas, oscTop, [-tl * 0.49, th * 0.45, 0]);
  add(cylY(0.07, 0.09, 0.12, 6), M.dark, oscTop, [-tl * 0.3, th * 0.9, -tw * 0.08], smooth);
  add(cylY(0.016, 0.024, 2.3, 4), M.dark, oscTop, [-tl * 0.3, th * 0.9 + 1.2, -tw * 0.08], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // cast mantlet: a rounded hub sunk into the dome front with a collar
  add(cylX(gr * 3.1, gr * 2.7, 0.5, 12), Hm.paint, turret, [tf - 0.05, y, 0], smooth);
  add(cylX(gr * 2.2, gr * 2.2, 0.18, 12), Hm.shade, turret, [tf + 0.26, y, 0], smooth);
  // barrel: base tube from inside the collar, bore evacuator a third of the way out, long tube, slotted brake
  const s0 = 0.05, e0 = gl * 0.4;
  add(cylX(gr * 1.3, gr * 1.4, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.75, gr * 1.75, gl * 0.13, 12), Hm.paint, barrel, [gl * 0.44, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.2, gl * 0.56, 12), Hm.paint, barrel, [gl * 0.72, ay, 0], smooth);
  const bL = gr * 4.2, bx = gl - bL / 2 + 0.1;
  add(cylX(gr * 1.6, gr * 1.6, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.9, gr * 0.9, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.15, gr * 1.4, 0.05, 0.008), M.dark, barrel, [bx - bL * 0.28 + k * bL * 0.25, ay, sg * gr * 1.57]);
  return gl + 0.13;
}
