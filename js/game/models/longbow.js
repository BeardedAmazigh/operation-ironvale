/**
 * Longbow, the American tank destroyer: its own model, built to the concept art (an original design, in-game name kept).
 * A turreted tank destroyer on the Goliath's hull family (liberty.js): a long flat glacis with cut corners, a tow cable
 * across it, headlights in brush guards, D-ring shackles, a white star, wide fenders with strapped boxes, six big road
 * wheels. A big angular turret set well back: a sloped front plate, side walls with bevelled upper edges, a long
 * overhanging bustle carrying big strapped canvas bags; a heavy box mantlet with chamfered corners and a thick gun
 * shield, stowage cylinders on the front corners, a commander's cupola ringed with glass, a machine gun on a post, a
 * loader's periscope box, hatches and two antennas. A very long gun: a thick sleeve, a bore evacuator, the tube and a
 * big muzzle brake with two ports a side. Olive drab. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { chamferBox } from '../paper.js';
import { stack } from './volkov.js';
import { materials, hull as libertyHull } from './liberty.js';

export { materials };

/** Turret outline at the ring, at the start of the bevel and at the roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.42], [-0.44, -0.5], [0.32, -0.5], [0.5, -0.3], [0.5, 0.3], [0.32, 0.5], [-0.44, 0.5], [-0.5, 0.42]];
const MID = [[-0.5, -0.42], [-0.44, -0.49], [0.3, -0.49], [0.46, -0.29], [0.46, 0.29], [0.3, 0.49], [-0.44, 0.49], [-0.5, 0.42]];
export const TOP = [[-0.48, -0.32], [-0.43, -0.39], [0.22, -0.39], [0.4, -0.22], [0.4, 0.22], [0.22, 0.39], [-0.43, 0.39], [-0.48, 0.32]];
const MID_H = 0.62;
export const HULL = true;
export const NO_FENDER_KIT = true;

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

export function hull(C) {
  const { L } = C, x = (f) => L / 2 - f * L;
  libertyHull(C, {
    shell: { noseY: 0.86, runG: 1.7, lfpRun: 0.45, curve: 1.0, round: 0.3 },
    boxes: [[x(0.26), 0.9, 0.32], [x(0.45), 1.1, 0.3], [x(0.66), 0.9, 0.34], [x(0.88), 1.3, 0.4]],
    jerrycans: false,
  });
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(stack([[sc(BOTTOM), 0.02], [sc(MID), th * MID_H], [sc(TOP), th]]), Hm.paint, oscTop);
  add(stack([[sc(TOP).map(([x, z]) => [x * 0.94 - 0.03, z * 0.9]), th - 0.01], [sc(TOP).map(([x, z]) => [x * 0.94 - 0.03, z * 0.9]), th + 0.03]]), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 14), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = tw * 0.49;
  for (const sg of [-1, 1]) {
    // star on the flat side wall, a grab rail on the bevel, a stowage cylinder on the front corner, bags on the bustle
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.02, th * 0.38, sg * (tw * 0.5 + 0.012)], smooth);
    add(cylX(0.024, 0.024, tl * 0.4, 5), M.steel, oscTop, [-tl * 0.08, th * 0.78, sg * (tw * 0.45 + 0.03)], smooth);
    const fx = tl * 0.4, fz = sg * tw * 0.42;
    add(new THREE.CylinderGeometry(0.13, 0.13, th * 0.6, 10), Hm.canvas, oscTop, [fx, th * 0.45, fz + sg * 0.06], smooth);
    for (const e of [-0.15, 0.15]) add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 10), Hm.strap, oscTop, [fx, th * 0.45 + e, fz + sg * 0.06], smooth);
    const bz = sg * (wallZ + 0.12);
    for (const [bx, bl] of [[-tl * 0.36, 0.62], [-tl * 0.53, 0.42]]) {
      add(chamferBox(bl, th * 0.62, 0.3, 0.1), Hm.canvas, oscTop, [bx, th * 0.52, bz]);
      for (const e of [-0.3, 0.3]) add(chamferBox(0.04, th * 0.64, 0.32, 0.01), Hm.strap, oscTop, [bx + e * bl, th * 0.52, bz]);
    }
    add(new THREE.TorusGeometry(0.07, 0.022, 4, 8), M.steel, oscTop, [tl * 0.12, th + 0.04, sg * tw * 0.3], smooth);
  }
  // a big bag across the back of the bustle
  const bx = -tl * 0.5 - 0.12;
  add(chamferBox(0.36, th * 0.6, tw * 0.6, 0.1), Hm.canvas, oscTop, [bx, th * 0.52, 0]);
  for (const z of [-0.18, 0.18]) add(chamferBox(0.38, th * 0.62, 0.04, 0.01), Hm.strap, oscTop, [bx, th * 0.52, z * tw]);
  // commander's cupola ringed with glass (left, toward the rear), a machine gun on a post on its front
  const cx = -tl * 0.14, cz = -tw * 0.13, ry = th + 0.02;
  add(cylY(0.46, 0.5, 0.12, 16), Hm.paint, oscTop, [cx, ry + 0.04, cz], smooth);
  add(cylY(0.4, 0.44, 0.2, 16), Hm.paint, oscTop, [cx, ry + 0.2, cz], smooth);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(chamferBox(0.05, 0.1, 0.2, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.41, ry + 0.2, cz + Math.sin(a) * 0.41]).rotation.y = -a; }
  add(cylY(0.37, 0.41, 0.06, 16), Hm.shade, oscTop, [cx, ry + 0.33, cz], smooth);
  const mx = cx + 0.3, mz = tw * 0.02;
  add(cylY(0.045, 0.055, 0.5, 6), M.dark, oscTop, [mx, ry + 0.3, mz], smooth);
  add(chamferBox(0.32, 0.2, 0.2, 0.025), Hm.paint, oscTop, [mx, ry + 0.62, mz]);
  add(chamferBox(0.24, 0.16, 0.04, 0.01), Hm.shade, oscTop, [mx + 0.02, ry + 0.63, mz + 0.12]);
  add(cylX(0.032, 0.037, 0.75, 6), M.dark, oscTop, [mx + 0.53, ry + 0.64, mz], smooth);
  add(cylX(0.047, 0.047, 0.1, 6), M.dark, oscTop, [mx + 0.88, ry + 0.64, mz], smooth);
  // loader's periscope box (right), hatches, a vent; two antennas on the rear corners
  const lx = tl * 0.02, lz = tw * 0.25;
  add(chamferBox(0.34, 0.16, 0.34, 0.03), Hm.paint, oscTop, [lx, ry + 0.06, lz]);
  add(chamferBox(0.035, 0.08, 0.26, 0.008), Hm.glass, oscTop, [lx + 0.18, ry + 0.07, lz]);
  add(cylY(0.22, 0.24, 0.05, 12), Hm.shade, oscTop, [tl * 0.2, ry, tw * 0.15], smooth);
  add(cylY(0.2, 0.22, 0.05, 12), Hm.shade, oscTop, [-tl * 0.33, ry, tw * 0.12], smooth);
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, oscTop, [tl * 0.22, ry, -tw * 0.18], smooth);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.42, az = sg * tw * 0.3;
    add(cylY(0.06, 0.08, 0.16, 6), M.dark, oscTop, [ax, ry, az], smooth);
    add(cylY(0.016, 0.024, sg < 0 ? 2.4 : 2.0, 4), M.dark, oscTop, [ax, ry + (sg < 0 ? 1.25 : 1.05), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * (d.gunH ?? 0.45), faceX = tf - (0.5 - TOP[3][0]) * d.tl * (y / d.th);   // sloped front at the gun axis
  // heavy box mantlet with chamfered corners, bolted side strips, a thick cylindrical gun shield and a coaxial gun
  const mw = Math.min(d.tw * 0.46, 1.15), mh = d.th * 0.68, mL = 0.5;
  add(chamferBox(mL, mh, mw, 0.13), Hm.paint, turret, [faceX + mL / 2 - 0.1, y, 0]);
  for (const sg of [-1, 1]) add(chamferBox(mL * 0.8, mh * 0.8, 0.05, 0.015), Hm.shade, turret, [faceX + mL / 2 - 0.12, y, sg * (mw / 2 + 0.01)]);
  const cX = faceX + mL - 0.1;
  add(cylX(gr * 1.85, gr * 2.05, 0.34, 14), Hm.paint, turret, [cX + 0.12, y, 0], smooth);
  add(cylX(gr * 2.1, gr * 2.1, 0.05, 14), Hm.shade, turret, [cX + 0.0, y, 0], smooth);
  add(cylX(0.05, 0.05, 0.14, 6), M.dark, turret, [cX - 0.02, y + 0.06, mw * 0.32], smooth);
  // barrel: a thick sleeve, a step, a bore evacuator, the tube, a collar and a big brake with two ports a side
  const s0 = cX + 0.29 - (tf + 0.1), span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 1.35, gr * 1.4, span * 0.15, 12), Hm.paint, barrel, [at(0.075), ay, 0], smooth);
  add(cylX(gr * 1.22, gr * 1.22, span * 0.09, 12), Hm.paint, barrel, [at(0.195), ay, 0], smooth);
  add(cylX(gr * 1.4, gr * 1.4, span * 0.15, 12), Hm.paint, barrel, [at(0.315), ay, 0], smooth);
  for (const f of [0.24, 0.39]) add(cylX(gr * 1.05, gr * 1.4, 0.06, 12), Hm.shade, barrel, [at(f) + (f < 0.3 ? 0.03 : -0.03), ay, 0], smooth);
  add(cylX(gr * 0.92, gr * 1.0, span * 0.42, 12), Hm.paint, barrel, [at(0.6), ay, 0], smooth);
  add(cylX(gr * 1.15, gr * 1.15, span * 0.05, 12), Hm.paint, barrel, [at(0.8), ay, 0], smooth);
  const bL = span * 0.18, bx = gl - bL / 2 + 0.05;
  add(cylX(gr * 1.85, gr * 1.85, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.95, gr * 1.95, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.0, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(bL * 0.24, gr * 1.3, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.2 + k * bL * 0.36, ay, sg * gr * 1.82]);
  return gl + 0.1;
}
