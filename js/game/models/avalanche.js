/**
 * Avalanche, the American artillery: its own model, built to the concept art (an original design, in-game name kept).
 * The Liberty's hull family (liberty.js), long and low on eight road wheels: a flat glacis with a white star,
 * headlights in brush guards, D-ring shackles, boxy front guards, strapped boxes on the front deck. Over the rear half
 * an open fighting compartment: tall box walls on both sides with sloped fronts, railings on top and strapped boxes on
 * the outside, a low sloped plate between them at the front, a rear wall with a star, a dark
 * floor. The huge gun sits high on a mount at the back of the compartment: two big trunnion brackets with a handwheel,
 * a breech housing behind, equilibrator struts running down to the deck, a cradle with recoil cylinders under the
 * barrel. Thick barrel with banded steps, a long tube and a cylindrical brake with four slots a side. Olive drab.
 * The compartment is a fixed casemate (spec turret 'casemate'); its outline below gives the hit plates.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { chamferBox } from '../paper.js';
import { loft } from './habicht.js';
import { materials, hull as libertyHull, starGeo } from './liberty.js';

export { materials };

/** Compartment outline at the hull roof and at the top of its walls (fractions of tl x tw): sloped front, vertical sides. */
export const BOTTOM = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.5, -0.5], [0.38, -0.5], [0.38, 0.5], [-0.5, 0.5]];
export const HULL = true;
export const NO_FENDER_KIT = true;
const WALL = 0.16;   // side box width, fraction of tw

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** A cylinder between two points (struts, rails). */
function rod(add, mat, parent, a, b, r, seg = 8, opts) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const m = add(new THREE.CylinderGeometry(r, r, len, seg), mat, parent, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], opts);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}

/** Strapped stowage box. */
function box(add, Hm, parent, [x, y, z], w, h, dz) {
  add(chamferBox(w, h, dz, 0.03), Hm.paint, parent, [x, y, z]);
  add(chamferBox(w + 0.02, 0.04, dz + 0.02, 0.01), Hm.shade, parent, [x, y + h / 2 - 0.05, z]);
  for (const e of [-w * 0.3, w * 0.3]) add(chamferBox(0.04, h + 0.02, dz + 0.02, 0.01), Hm.strap, parent, [x + e, y, z]);
}

export function hull(C) {
  const { L } = C, x = (f) => L / 2 - f * L;
  libertyHull(C, {
    shell: { noseY: 0.72, runG: 1.3, lfpRun: 0.4, curve: 1.0, round: 0.3, rearTopRun: 0.15, rearTopDrop: 0.03 },
    boxes: [[x(0.2), 0.6, 0.3], [x(0.29), 0.55, 0.3], [x(0.39), 0.6, 0.28]],
    jerrycans: false, tube: false,
  });
}

/** The open compartment (fixed): side boxes, front plate, rear wall, floor, railings, stowage. */
export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g } = C;
  const tl = d.tl, tw = d.tw, th = d.th, wz = tw * WALL, x0 = -tl / 2, x1 = tl / 2, xt = TOP[1][0] * tl;
  for (const sg of [-1, 1]) {
    const zi = sg * (tw / 2 - wz), zo = sg * (tw / 2);
    const P = (x, z) => [x, z];
    const zz = [zi, zo].sort((a, b) => a - b);
    add(loft([P(x0, zz[0]), P(x1, zz[0]), P(x1, zz[1]), P(x0, zz[1])], [P(x0, zz[0]), P(xt, zz[0]), P(xt, zz[1]), P(x0, zz[1])], 0, th), Hm.paint, g);
    // white star on the outer wall, strapped boxes and a tube along its foot, a lid seam on top
    add(starGeo(th * 0.28).rotateY(sg > 0 ? 0 : Math.PI), Hm.star, g, [-tl * 0.05, th * 0.58, zo + sg * 0.012], { lines: false });
    for (const [bx, bl] of [[-tl * 0.3, 0.6], [tl * 0.12, 0.9]]) box(add, Hm, g, [bx, th * 0.28, zo + sg * 0.17], bl, th * 0.44, 0.3);
    add(cylX(0.06, 0.06, tl * 0.5, 8), Hm.paint, g, [-tl * 0.02, 0.1, zo + sg * 0.08], smooth);
    add(chamferBox(xt - x0 - 0.1, 0.04, wz * 0.8, 0.01), Hm.shade, g, [(x0 + xt) / 2, th + 0.01, (zi + zo) / 2]);
    // railings on top of the wall, rear two thirds
    const ry = th + 0.42, rx0 = x0 + 0.08, rx1 = x0 + tl * 0.62, rz = (zi + zo) / 2;
    for (const px of [rx0, (rx0 + rx1) / 2, rx1]) rod(add, M.steel, g, [px, th, rz], [px, ry, rz], 0.025, 6, smooth);
    rod(add, M.steel, g, [rx0, ry, rz], [rx1, ry, rz], 0.025, 6, smooth);
    rod(add, M.steel, g, [rx0, th + 0.22, rz], [rx1, th + 0.22, rz], 0.02, 6, smooth);
  }
  // rear wall across the back with a star, a low sloped plate across the front between the side boxes, the floor
  const iw = tw * (1 - 2 * WALL);
  add(chamferBox(0.14, th * 0.92, iw + 0.02, 0.02), Hm.paint, g, [x0 + 0.07, th * 0.46, 0]);
  add(starGeo(th * 0.26).rotateY(-Math.PI / 2), Hm.star, g, [x0 - 0.012, th * 0.5, 0], { lines: false });
  { const fp = add(chamferBox(0.4, 0.08, iw, 0.02), Hm.paint, g, [x1 - 0.17, 0.12, 0]); fp.rotation.z = -0.5; }
  add(chamferBox(tl - 0.2, 0.04, iw, 0.01), M.dark, g, [0, 0.03, 0]);
  // ammunition racks against the inside of the rear wall
  for (let k = 0; k < 6; k++) add(cylY(0.1, 0.1, th * 0.55, 8), Hm.shade, g, [x0 + 0.25, th * 0.3, (k - 2.5) * iw * 0.12], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * d.gunH, px = tf + d.gunX, bz = gr * 1.6;
  // two big trunnion brackets from the floor up to the trunnions, a handwheel on the right, a crossbeam at their feet
  for (const sg of [-1, 1]) {
    const z = sg * bz, t = 0.08;
    add(loft([[px - 0.95, z - t], [px + 0.6, z - t], [px + 0.6, z + t], [px - 0.95, z + t]], [[px - 0.3, z - t], [px + 0.25, z - t], [px + 0.25, z + t], [px - 0.3, z + t]], 0.04, y + 0.12), Hm.paint, turret);
    add(cylZ(gr * 0.75, 0.16, 12), Hm.shade, turret, [px, y, z + sg * 0.1], smooth);
    // equilibrator struts from the deck ahead of the compartment up to the bracket tops
    rod(add, Hm.paint, turret, [0.75, 0.12, sg * (bz + 0.18)], [px + 0.1, y + 0.05, sg * (bz + 0.16)], 0.1, 10, smooth);
    rod(add, Hm.shade, turret, [0.75, 0.12, sg * (bz + 0.18)], [(0.75 + px) / 2 + 0.2, (0.12 + y) / 2, sg * (bz + 0.16)], 0.125, 10, smooth);
    add(chamferBox(0.22, 0.14, 0.26, 0.03), Hm.shade, turret, [0.75, 0.08, sg * (bz + 0.18)]);
  }
  add(new THREE.TorusGeometry(0.17, 0.025, 5, 12), M.steel, turret, [px - 0.2, y - 0.4, bz + 0.2], smooth);
  add(cylZ(0.03, 0.14, 6), M.steel, turret, [px - 0.2, y - 0.4, bz + 0.13], smooth);
  add(chamferBox(1.2, 0.16, bz * 2 + 0.2, 0.03), Hm.shade, turret, [px - 0.2, 0.1, 0]);
  // cradle (elevates with the gun): a long box under the barrel with recoil cylinders, a breech housing behind the trunnions
  const cx0 = -0.7, cx1 = 1.5;
  add(chamferBox(cx1 - cx0, gr * 1.5, gr * 2.4, 0.04), Hm.paint, C.gun, [(cx0 + cx1) / 2, ay - gr * 0.55, 0]);
  add(cylX(gr * 0.42, gr * 0.42, cx1 - cx0 + 0.6, 10), Hm.paint, C.gun, [(cx0 + cx1) / 2 + 0.3, ay - gr * 1.3, 0], smooth);
  for (const sg of [-1, 1]) add(cylX(gr * 0.3, gr * 0.3, (cx1 - cx0) * 0.8, 10), Hm.shade, C.gun, [(cx0 + cx1) / 2, ay + gr * 0.75, sg * gr * 0.75], smooth);
  add(chamferBox(0.1, gr * 2.2, gr * 2.5, 0.02), Hm.shade, C.gun, [cx1 + 0.02, ay - gr * 0.25, 0]);
  add(chamferBox(0.7, gr * 2.4, gr * 2.4, 0.06), Hm.paint, C.gun, [-0.85, ay + gr * 0.2, 0]);
  add(chamferBox(0.05, gr * 1.6, gr * 1.6, 0.02), Hm.shade, C.gun, [-1.21, ay + gr * 0.2, 0]);
  // barrel: thick base with banded steps, a collar, the long tube, a cylindrical brake with four slots a side
  const s0 = -0.5, span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 0.85, gr * 0.88, span * 0.42, 12), Hm.paint, barrel, [at(0.21), ay, 0], smooth);
  for (const f of [0.18, 0.33]) add(cylX(gr * 0.9, gr * 0.9, 0.08, 12), Hm.shade, barrel, [at(f), ay, 0], smooth);
  add(cylX(gr * 0.72, gr * 0.75, span * 0.08, 12), Hm.paint, barrel, [at(0.46), ay, 0], smooth);
  add(cylX(gr * 0.55, gr * 0.62, span * 0.36, 12), Hm.paint, barrel, [at(0.67), ay, 0], smooth);
  const bL = span * 0.16, bx = gl - bL / 2 + 0.05;
  add(cylX(gr * 0.72, gr * 0.72, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.76, gr * 0.76, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 0.45, gr * 0.45, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 4; k++) add(chamferBox(bL * 0.12, gr * 0.6, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.3 + k * bL * 0.19, ay, sg * gr * 0.7]);
  return gl + 0.1;
}
