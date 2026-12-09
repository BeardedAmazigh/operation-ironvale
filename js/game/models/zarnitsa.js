/**
 * Zarnitsa, the Soviet artillery: its own model, built to the concept art (an original design, in-game name kept).
 * The Molot's heavy chassis (pike-nosed glacis, hexagonal headlights, D-ring shackles, boxy front mudguards) on eight
 * road wheels, with a travel lock on the hull deck. A long casemate over the rear half: two sloped cheek blocks with
 * the gun bay between them, sides leaning in, louvred grilles high on the sides and the rear, double rear doors; a
 * machine-gun turret, a glass-ringed cupola, a cable along the roof edge and an antenna on top; a strapped box and two
 * pipes in clamps on each side. The long gun sits high on big trunnion brackets in the bay, over a cradle with
 * recoil cylinders; a cylindrical muzzle brake with four slots a side. Warm olive.
 * The casemate is fixed (spec turret 'casemate'); its outline below is notched for the gun bay.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft } from './habicht.js';
import { materials as molotMaterials, hull as molotHull, shellGeometry as molotShell } from './molot.js';

/** Casemate outline at the hull roof and at its roof (fractions of tl x tw), same vertex order: cheeks either side of a bay. */
const BX = 0.31, BXT = 0.07, BZ = 0.21, FX = 0.5, FXT = 0.26, SZT = 0.43;
export const BOTTOM = [[-0.5, -0.5], [FX, -0.5], [FX, -BZ], [BX, -BZ], [BX, BZ], [FX, BZ], [FX, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.5, -SZT], [FXT, -SZT], [FXT, -BZ], [BXT, -BZ], [BXT, BZ], [FXT, BZ], [FXT, SZT], [-0.5, SZT]];
export const HULL = true;
export const NO_FENDER_KIT = true;
export const shellGeometry = molotShell;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...molotMaterials(),
    paint: paperMaterial('#86783f', { camo: ['#95874d', '#6f6433', 0.8] }),
    shade: paperMaterial('#5e5530'),
    wheel: paperMaterial('#8a7c47'),
    pipe: paperMaterial('#8e8048'),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Strapped stowage box. */
function box(add, Hm, parent, [x, y, z], w, h, dz) {
  add(chamferBox(w, h, dz, 0.03), Hm.canvas, parent, [x, y, z]);
  add(chamferBox(w + 0.02, 0.04, dz + 0.02, 0.01), Hm.shade, parent, [x, y + h / 2, z]);
  for (const e of [-w * 0.32, 0, w * 0.32]) add(chamferBox(0.05, h + 0.02, dz + 0.02, 0.01), Hm.strap, parent, [x + e, y, z]);
}

/** Louvred grille: a frame with slats, `n` panels. */
function grille(add, Hm, M, parent, w, h, n) {
  const g = new THREE.Group();
  add(chamferBox(0.05, h, w, 0.015), Hm.shade, g, [0, 0, 0]);
  for (let k = 0; k < 6; k++) add(chamferBox(0.04, 0.03, w * 0.94, 0.005), M.dark, g, [0.03, -h * 0.38 + (k * h * 0.76) / 5, 0]);
  for (let k = 1; k < n; k++) add(chamferBox(0.06, h, 0.04, 0.01), Hm.shade, g, [0.02, 0, -w / 2 + (k * w) / n]);
  parent.add(g);
  return g;
}

export function hull(C) {
  molotHull(C, { rearBox: false, exhausts: false });
  const { add, M, HM: Hm, d, H, body } = C;
  // travel lock on the deck ahead of the casemate: a post with a padded cradle under the barrel
  const lx = d.tx + d.tl / 2 + 1.45, gy = H + d.th * d.gunH, top = gy - d.gunR * 1.25 * 1.55;
  add(chamferBox(0.22, top - H, 0.3, 0.03), Hm.shade, body, [lx, (top + H) / 2, 0]);
  add(chamferBox(0.42, 0.08, 0.5, 0.02), Hm.shade, body, [lx, H + 0.04, 0]);
  add(chamferBox(0.2, 0.1, 0.46, 0.02), Hm.shade, body, [lx, top, 0]);
  for (const sg of [-1, 1]) add(chamferBox(0.2, 0.24, 0.07, 0.015), Hm.shade, body, [lx, top + 0.1, sg * 0.22]);
  for (const sg of [-1, 1]) { const b = add(chamferBox(0.08, (top - H) * 0.9, 0.08, 0.015), Hm.shade, body, [lx - 0.25, (top + H) / 2 - 0.05, sg * 0.1]); b.rotation.z = -0.5; }
  void M;
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const P = (x, z) => [x * tl, z * tw];
  // main block (its front is the bay's back wall) and the two cheek blocks; a lip round the roof
  add(loft([P(-0.5, -0.5), P(BX, -0.5), P(BX, 0.5), P(-0.5, 0.5)], [P(-0.5, -SZT), P(BXT, -SZT), P(BXT, SZT), P(-0.5, SZT)], 0, th), Hm.paint, oscTop);
  for (const sg of [-1, 1]) {
    const q = (pts) => (sg > 0 ? pts : pts.map(([x, z]) => [x, -z]).reverse());
    add(loft(q([P(BX - 0.02, BZ), P(FX, BZ), P(FX, 0.5), P(BX - 0.02, 0.5)]), q([P(BXT - 0.02, BZ), P(FXT, BZ), P(FXT, SZT), P(BXT - 0.02, SZT)]), 0, th), Hm.paint, oscTop);
  }
  const slope = ((FX - FXT) * tl) / th, fa = Math.atan(slope), wallZ = (y) => tw * (0.5 - ((0.5 - SZT) * y) / th), tilt = Math.atan2((0.5 - SZT) * tw, th);
  // cheek fronts: an access panel on each, bolts
  for (const sg of [-1, 1]) {
    const y = th * 0.6, x = FX * tl - slope * y, z = sg * tw * (BZ + 0.5) / 2 * 0.98;
    const pnl = add(chamferBox(0.05, th * 0.3, tw * 0.17, 0.015), Hm.shade, oscTop, [x + 0.03, y, z]); pnl.rotation.z = fa;
  }
  // sides: red star, a louvred grille high at the rear, a strapped box and two pipes in clamps low down
  for (const sg of [-1, 1]) {
    const h = th * 0.36, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.05, th * 0.58, sg * (wallZ(th * 0.58) + 0.012)], smooth).rotation.x = -sg * tilt;
    const gy = th * 0.68, gr = grille(add, Hm, M, oscTop, tl * 0.3, th * 0.32, 3);
    gr.rotation.y = -sg * Math.PI / 2; gr.position.set(-tl * 0.3, gy, sg * (wallZ(gy) + 0.01)); gr.rotation.x = -sg * tilt;
    box(add, Hm, oscTop, [-tl * 0.02, th * 0.2, sg * (wallZ(th * 0.2) + 0.17)], tl * 0.36, th * 0.3, 0.3);
    for (const yy of [0.1, 0.27]) add(cylX(0.075, 0.075, tl * 0.32, 8), Hm.pipe, oscTop, [-tl * 0.33, th * yy, sg * (wallZ(th * yy) + 0.1)], smooth);
    for (const e of [-0.12, 0.12]) add(chamferBox(0.05, th * 0.27, 0.2, 0.01), Hm.strap, oscTop, [-tl * 0.33 + e * tl, th * 0.185, sg * (wallZ(th * 0.185) + 0.1)]);
  }
  // rear: a louvred grille on the upper rear, double doors with hinges and handles below
  const rx = -tl / 2;
  const rg = grille(add, Hm, M, oscTop, tw * 0.6, th * 0.28, 4);
  rg.rotation.y = Math.PI; rg.position.set(rx - 0.01, th * 0.78, 0);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.05, th * 0.4, tw * 0.17, 0.015), Hm.shade, oscTop, [rx - 0.02, th * 0.3, sg * tw * 0.09]);
    for (const yy of [0.18, 0.42]) add(chamferBox(0.07, 0.08, 0.14, 0.01), M.dark, oscTop, [rx - 0.05, th * yy, sg * tw * 0.18]);
    add(chamferBox(0.06, 0.04, 0.14, 0.01), M.steel, oscTop, [rx - 0.06, th * 0.32, sg * tw * 0.02]);
  }
  // roof: machine gun turret (front), glass-ringed cupola (behind it), a cable along the roof edge, antenna (rear)
  const mx = -tl * 0.05, mz = -tw * 0.08;
  add(cylY(0.26, 0.29, 0.08, 12), Hm.shade, oscTop, [mx, th + 0.05, mz], smooth);
  add(cylY(0.06, 0.07, 0.28, 6), M.dark, oscTop, [mx, th + 0.22, mz], smooth);
  add(chamferBox(0.44, 0.3, 0.36, 0.04), Hm.paint, oscTop, [mx, th + 0.48, mz]);
  add(chamferBox(0.04, 0.1, 0.26, 0.01), Hm.glass, oscTop, [mx + 0.23, th + 0.54, mz]);
  add(chamferBox(0.3, 0.12, 0.12, 0.02), M.dark, oscTop, [mx + 0.3, th + 0.42, mz - 0.14]);
  add(cylX(0.035, 0.04, 0.9, 6), M.dark, oscTop, [mx + 0.88, th + 0.42, mz - 0.14], smooth);
  const cx = -tl * 0.27, cz = tw * 0.12;
  add(cylY(0.42, 0.46, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.08, cz], smooth);
  add(cylY(0.34, 0.36, 0.18, 14), Hm.paint, oscTop, [cx, th + 0.22, cz], smooth);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(chamferBox(0.05, 0.08, 0.15, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.35, th + 0.23, cz + Math.sin(a) * 0.35]).rotation.y = -a; }
  add(cylY(0.3, 0.32, 0.05, 14), Hm.shade, oscTop, [cx, th + 0.33, cz], smooth);
  for (const sg of [-1, 1]) add(cylX(0.03, 0.03, tl * 0.7, 6), Hm.strap, oscTop, [-tl * 0.1, th + 0.04, sg * tw * (SZT - 0.03)], smooth);
  add(cylY(0.07, 0.09, 0.16, 6), M.dark, oscTop, [-tl * 0.45, th + 0.08, -tw * 0.33], smooth);
  add(cylY(0.016, 0.026, 2.2, 4), M.dark, oscTop, [-tl * 0.45, th + 1.2, -tw * 0.33], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * d.gunH, px = tf + d.gunX, bayX = tf - (FX - BX) * d.tl - ((BX - BXT) * d.tl / d.th) * y;   // the bay's back wall at the gun axis
  // trunnion brackets either side of the gun (fixed to the casemate), a shield on the bay's back wall
  for (const sg of [-1, 1]) {
    const z = sg * gr * 3.1;
    add(loft([[bayX, z - 0.06], [px + 0.25, z - 0.06], [px + 0.25, z + 0.06], [bayX, z + 0.06]], [[bayX, z - 0.06], [px + 0.05, z - 0.06], [px + 0.05, z + 0.06], [bayX, z + 0.06]], 0.02, y + gr * 1.2), Hm.paint, turret);
    add(cylX(gr * 1.1, gr * 1.1, 0.14, 10).rotateY(Math.PI / 2), Hm.shade, turret, [px, y, z + sg * 0.06], smooth);
  }
  add(chamferBox(0.12, d.th * 0.55, d.tw * BZ * 1.9, 0.03), Hm.shade, turret, [bayX + 0.05, y - 0.05, 0]);
  // cradle (elevates with the gun): a long box under the barrel reaching forward, recoil cylinders above and below
  const cx0 = bayX + 0.12 - px, cx1 = 1.6;
  add(chamferBox(cx1 - cx0, gr * 2.8, gr * 3.6, 0.04), Hm.paint, C.gun, [(cx0 + cx1) / 2, ay - gr * 0.3, 0]);
  add(cylX(gr * 0.7, gr * 0.7, cx1 - cx0 + 0.3, 10), Hm.paint, C.gun, [(cx0 + cx1) / 2 + 0.15, ay - gr * 2.2, 0], smooth);
  for (const sg of [-1, 1]) add(cylX(gr * 0.5, gr * 0.5, (cx1 - cx0) * 0.8, 10), Hm.shade, C.gun, [(cx0 + cx1) / 2, ay + gr * 1.45, sg * gr * 1.1], smooth);
  add(chamferBox(0.1, gr * 3.6, gr * 3.9, 0.02), Hm.shade, C.gun, [cx1 + 0.02, ay - gr * 0.2, 0]);
  // barrel: thick base through the cradle, a step, long tube, a cylindrical brake with four slots a side
  const s0 = cx0 + 0.1, e0 = gl * 0.42;
  add(cylX(gr * 1.45, gr * 1.5, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.58, gr * 1.58, 0.08, 12), Hm.shade, barrel, [e0, ay, 0], smooth);
  add(cylX(gr * 1.1, gr * 1.3, gl * 0.5, 12), Hm.paint, barrel, [e0 + gl * 0.25, ay, 0], smooth);
  const bL = gr * 5.6, bx = gl - bL / 2 + 0.1;
  add(cylX(gr * 1.85, gr * 1.85, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.95, gr * 1.95, 0.07, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.0, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 4; k++) add(chamferBox(bL * 0.12, gr * 1.6, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.3 + k * bL * 0.19, ay, sg * gr * 1.82]);
  return gl + 0.14;
}
