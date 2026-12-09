/**
 * Goliath, the American heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * The Liberty's hull family (liberty.js), longer and lower: a long flat glacis with cut corners over a steep lower plate,
 * headlights in brush guards, D-ring shackles, a white star, wide fenders with boxy front guards and a row of strapped
 * boxes along them, six big road wheels. A big rounded cast turret set well back, with a huge rounded pot mantlet, round
 * ports in its cheeks, lifting eyes, a tall commander's cupola ringed with glass, a machine gun on a post, a loader's
 * periscope box, two antennas on the rear corners and big canvas bags on the bustle. A long gun: a thick sleeve, a bore
 * evacuator, the tube and a big muzzle brake with two ports a side. Olive drab with dark bands.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { chamferBox } from '../paper.js';
import { stack } from './volkov.js';
import { materials, hull as libertyHull } from './liberty.js';

export { materials };

/** Turret rings (fractions of tl x tw): a broad egg, the front kept wide for the mantlet. */
const RING = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [c * 0.5, s * 0.5 * (c > 0 ? 1 - 0.22 * c * c : 1 - 0.16 * c * c)];
});
const scaleRing = (k, dx = 0, kz = k) => RING.map(([x, z]) => [x * k + dx, z * kz]);
export const BOTTOM = RING;
export const TOP = scaleRing(0.8, -0.05, 0.8);   // the hit plates from the ring to the roof edge: the mean slope
// tall rounded casting: near-vertical walls rolling over into a broad, slightly domed roof
const LEVELS = [[RING, 0], [scaleRing(1.0, 0, 1.0), 0.3], [scaleRing(0.98, -0.01, 0.98), 0.58], [scaleRing(0.91, -0.025, 0.91), 0.82], [TOP, 0.95], [scaleRing(0.62, -0.07, 0.64), 1]];
export const HULL = true;
export const NO_FENDER_KIT = true;

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

export function hull(C) {
  const { d, L } = C, x = (f) => L / 2 - f * L;
  // a long flat glacis with slightly cut corners; strapped boxes all along the fenders, a taller one at the rear
  libertyHull(C, {
    shell: { noseY: 0.86, runG: 1.75, lfpRun: 0.45, curve: 1.0, round: 0.3 },
    boxes: [[x(0.25), 1.0, 0.34], [x(0.5), 1.6, 0.36], [x(0.7), 1.0, 0.36], [x(0.9), 1.3, 0.42]],
    jerrycans: false, tube: false,
  });
  void d;
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  add(stack(LEVELS.map(([r, y]) => [r.map(([x, z]) => [x * tl, z * tw]), y * th])), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 16), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const sideZ = (y) => { const f = y / th; for (let k = 0; k < LEVELS.length - 1; k++) { const [r0, y0] = LEVELS[k], [r1, y1] = LEVELS[k + 1]; if (f <= y1) { const z0 = Math.max(...r0.map((p) => p[1])), z1 = Math.max(...r1.map((p) => p[1])); return tw * (z0 + ((f - y0) / (y1 - y0)) * (z1 - z0)); } } return tw * 0.3; };
  const lean = Math.atan2(sideZ(th * 0.5) - sideZ(th * 0.8), th * 0.3);
  // front-corner wall (for the cheek ports): the ring at about 35° off the axis
  const cheek = (y) => { const a = 0.62, k = Math.min(1, sideZ(y) / (tw * 0.5)); return [Math.cos(a) * tl * 0.5 * k * 0.98, Math.sin(a) * tw * 0.5 * (1 - 0.22 * Math.cos(a) ** 2) * k]; };
  for (const sg of [-1, 1]) {
    // star, grab rail, a round port in each front cheek, big canvas bags strapped to the bustle sides
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.04, th * 0.52, sg * (sideZ(th * 0.52) + 0.015)], smooth).rotation.x = -sg * lean;
    const ry = th * 0.83, rz = sg * (sideZ(ry) + 0.03);
    add(cylX(0.024, 0.024, tl * 0.45, 5), M.steel, oscTop, [-tl * 0.05, ry, rz], smooth);
    for (const e of [-0.25, 0.15]) add(chamferBox(0.04, 0.05, 0.06, 0.01), M.steel, oscTop, [tl * e, ry, rz - sg * 0.02]);
    const [cx0, cz0] = cheek(th * 0.55), a = Math.atan2(cz0, cx0);
    const port = new THREE.CylinderGeometry(0.13, 0.15, 0.12, 12).rotateZ(-Math.PI / 2).rotateY(-sg * a);
    add(port, Hm.shade, oscTop, [cx0, th * 0.55, sg * cz0], smooth);
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 10).rotateZ(-Math.PI / 2).rotateY(-sg * a), M.dark, oscTop, [cx0 + Math.cos(a) * 0.01, th * 0.55, sg * (cz0 + Math.sin(a) * 0.01)], { lines: false });
    const bz = sg * (sideZ(th * 0.5) + 0.04);
    for (const [bx, bl] of [[-tl * 0.33, 0.6], [-tl * 0.5, 0.45]]) {
      add(chamferBox(bl, th * 0.55, 0.3, 0.1), Hm.canvas, oscTop, [bx, th * 0.55, bz]);
      for (const e of [-0.3, 0.3]) add(chamferBox(0.04, th * 0.57, 0.32, 0.01), Hm.strap, oscTop, [bx + e * bl, th * 0.55, bz]);
    }
    // lifting eyes on the roof edge
    add(new THREE.TorusGeometry(0.07, 0.022, 4, 8), M.steel, oscTop, [tl * 0.2, th * 0.98, sg * tw * 0.3], smooth);
  }
  // bustle rack across the back with a canvas bag
  const bx = -tl * 0.5 - 0.1;
  add(chamferBox(0.4, th * 0.5, tw * 0.6, 0.1), Hm.canvas, oscTop, [bx, th * 0.55, 0]);
  for (const z of [-0.18, 0.18]) add(chamferBox(0.42, th * 0.52, 0.04, 0.01), Hm.strap, oscTop, [bx, th * 0.55, z * tw]);
  // tall commander's cupola ringed with glass (left, toward the rear), a machine gun on a post ahead of it
  const cx = -tl * 0.12, cz = -tw * 0.12, ry = th;
  add(cylY(0.5, 0.54, 0.12, 16), Hm.paint, oscTop, [cx, ry + 0.02, cz], smooth);
  add(cylY(0.44, 0.48, 0.24, 16), Hm.paint, oscTop, [cx, ry + 0.2, cz], smooth);
  for (let k = 0; k < 8; k++) { const ang = (k / 8) * Math.PI * 2; add(chamferBox(0.05, 0.11, 0.22, 0.01), Hm.glass, oscTop, [cx + Math.cos(ang) * 0.45, ry + 0.21, cz + Math.sin(ang) * 0.45]).rotation.y = -ang; }
  add(cylY(0.4, 0.45, 0.07, 16), Hm.shade, oscTop, [cx, ry + 0.355, cz], smooth);
  add(cylY(0.22, 0.24, 0.04, 12), Hm.paint, oscTop, [cx - 0.05, ry + 0.41, cz], smooth);
  const mx = tl * 0.04, mz = tw * 0.06;
  add(cylY(0.13, 0.15, 0.06, 8), Hm.shade, oscTop, [mx, ry + 0.03, mz], smooth);
  add(cylY(0.045, 0.055, 0.48, 6), M.dark, oscTop, [mx, ry + 0.3, mz], smooth);
  add(chamferBox(0.32, 0.2, 0.2, 0.025), Hm.paint, oscTop, [mx, ry + 0.6, mz]);
  add(chamferBox(0.24, 0.16, 0.04, 0.01), Hm.shade, oscTop, [mx + 0.02, ry + 0.61, mz + 0.12]);
  add(cylX(0.032, 0.037, 0.75, 6), M.dark, oscTop, [mx + 0.53, ry + 0.62, mz], smooth);
  add(cylX(0.047, 0.047, 0.1, 6), M.dark, oscTop, [mx + 0.88, ry + 0.62, mz], smooth);
  // loader's periscope box (right front), a hatch, a vent; two antennas on the rear corners
  const lx = tl * 0.1, lz = tw * 0.27;
  add(chamferBox(0.34, 0.18, 0.34, 0.03), Hm.paint, oscTop, [lx, ry + 0.06, lz]);
  add(chamferBox(0.035, 0.08, 0.26, 0.008), Hm.glass, oscTop, [lx + 0.18, ry + 0.08, lz]);
  add(cylY(0.24, 0.26, 0.05, 12), Hm.shade, oscTop, [-tl * 0.24, ry, tw * 0.18], smooth);
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, oscTop, [tl * 0.2, ry - 0.01, -tw * 0.12], smooth);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.4, az = sg * tw * 0.3;
    add(cylY(0.06, 0.08, 0.16, 6), M.dark, oscTop, [ax, ry - 0.04, az], smooth);
    add(cylY(0.016, 0.024, 2.4, 4), M.dark, oscTop, [ax, ry + 1.2, az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * (d.gunH ?? 0.45), faceX = tf - 0.15;
  // huge rounded pot mantlet: a block with a rounded front and rounded corners, a big collar round the gun
  const mw = Math.min(d.tw * 0.46, 1.1), mh = d.th * 0.66;
  add(chamferBox(0.42, mh, mw, 0.14), Hm.paint, turret, [faceX, y, 0]);
  add(cylZ(mh / 2, mw * 0.86, 16), Hm.paint, turret, [faceX + 0.2, y, 0], smooth);
  for (const sg of [-1, 1]) add(new THREE.SphereGeometry(mh / 2, 12, 8, 0, Math.PI * 2, 0, Math.PI), Hm.paint, turret, [faceX + 0.2, y, sg * mw * 0.43], smooth);
  for (const sg of [-1, 1]) add(chamferBox(0.08, mh * 0.75, 0.05, 0.015), Hm.shade, turret, [faceX - 0.18, y, sg * (mw / 2 + 0.02)]);
  const cX = faceX + 0.2 + mh / 2;
  add(cylX(gr * 2.3, gr * 2.6, 0.24, 14), Hm.paint, turret, [cX + 0.06, y, 0], smooth);
  add(cylX(gr * 2.0, gr * 2.0, 0.05, 14), Hm.shade, turret, [cX + 0.19, y, 0], smooth);
  add(cylX(0.05, 0.05, 0.14, 6), M.dark, turret, [cX - 0.04, y + 0.05, mw * 0.3], smooth);
  // barrel: a thick sleeve, a bore evacuator, the tube, a collar and a big brake with two ports a side
  const s0 = cX - (tf + 0.1) + 0.2, span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 1.25, gr * 1.32, span * 0.27, 12), Hm.paint, barrel, [at(0.135), ay, 0], smooth);
  add(cylX(gr * 1.48, gr * 1.48, span * 0.14, 12), Hm.paint, barrel, [at(0.34), ay, 0], smooth);
  for (const f of [0.27, 0.41]) add(cylX(gr * 1.1, gr * 1.48, 0.06, 12), Hm.shade, barrel, [at(f) + (f < 0.3 ? 0.03 : -0.03), ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 1.02, span * 0.42, 12), Hm.paint, barrel, [at(0.62), ay, 0], smooth);
  add(cylX(gr * 1.25, gr * 1.25, span * 0.05, 12), Hm.paint, barrel, [at(0.81), ay, 0], smooth);
  const bL = span * 0.17, bx = gl - bL / 2 + 0.05;
  add(cylX(gr * 1.85, gr * 1.85, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.95, gr * 1.95, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.0, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(bL * 0.24, gr * 1.3, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.2 + k * bL * 0.36, ay, sg * gr * 1.82]);
  return gl + 0.1;
}
