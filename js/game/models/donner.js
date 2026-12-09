/**
 * Donner, the German artillery: its own model, built to the concept art (an original design, in-game name kept).
 * The Speer's heavy chassis (lofted hull, skirts with tow bars, hexagonal headlights, D-ring shackles, seven road
 * wheels) with a travel lock on the hull roof and ammunition boxes; a tall closed casemate at the rear with a steep
 * front, armoured cheek blocks either side of the gun, louvred side vents, a glass-ringed cupola, a roof machine gun,
 * an antenna and double rear doors. A thick howitzer on a long cradle with recoil cylinders, a plain heavy muzzle.
 * The casemate is fixed (spec turret 'casemate'); the gun mount traverses a little and elevates high.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { chamferBox } from '../paper.js';
import { loft } from './habicht.js';
import { materials as speerMaterials, hull as speerHull, shellGeometry as speerShell } from './speer.js';

/** Casemate outline at the hull roof and at its own roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.5], [0.42, -0.5], [0.5, -0.4], [0.5, 0.4], [0.42, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.48, -0.41], [0.3, -0.41], [0.36, -0.33], [0.36, 0.33], [0.3, 0.41], [-0.48, 0.41]];
export const HULL = true;
export const NO_FENDER_KIT = true;
export const materials = speerMaterials;
export const shellGeometry = speerShell;

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Strapped wooden ammunition box. */
function ammoBox(add, Hm, parent, [x, y, z], w = 0.75, h = 0.32, dz = 0.34) {
  add(chamferBox(w, h, dz, 0.03), Hm.canvas, parent, [x, y, z]);
  add(chamferBox(w + 0.02, 0.05, dz + 0.02, 0.01), Hm.canvas, parent, [x, y + h / 2, z]);
  for (const e of [-w * 0.3, w * 0.3]) add(chamferBox(0.05, h + 0.02, dz + 0.02, 0.01), Hm.strap, parent, [x + e, y, z]);
}

export function hull(C) {
  speerHull(C);
  const { add, smooth, M, HM: Hm, d, L, H, body } = C;
  const W2 = d.W / 2, runG = speerShell(d).runG;
  // travel lock: an A-frame on the hull roof ahead of the casemate with a padded cradle for the barrel
  const lx = L / 2 - runG - 0.55, top = H + d.th * 0.45 - d.gunR * 1.25 * 1.6;
  for (const sg of [-1, 1]) {
    const leg = add(chamferBox(0.12, top - H, 0.12, 0.02), Hm.shade, body, [lx, (top + H) / 2, sg * 0.32]); leg.rotation.x = sg * 0.22;
    add(chamferBox(0.3, 0.06, 0.24, 0.015), Hm.shade, body, [lx, H + 0.03, sg * 0.42]);
  }
  add(chamferBox(0.16, 0.1, 0.5, 0.02), Hm.shade, body, [lx, top - 0.02, 0]);
  for (const sg of [-1, 1]) add(chamferBox(0.16, 0.22, 0.07, 0.015), Hm.shade, body, [lx, top + 0.08, sg * 0.24]);
  // ammunition boxes on the hull roof beside the travel lock
  for (const sg of [-1, 1]) ammoBox(add, Hm, body, [lx + 0.15, H + 0.17, sg * (W2 - 0.38)], 0.7, 0.3, 0.4);
  void smooth; void M;
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.96 - 0.04, z * 0.94]), sc(TOP).map(([x, z]) => [x * 0.96 - 0.04, z * 0.94]), th - 0.01, th + 0.03), Hm.paint, oscTop);
  const wallZ = (y) => tw * (0.5 - (0.09 * y) / th), tilt = Math.atan2(0.09 * tw, th);
  const fx0 = tl * 0.5, slope = (0.14 * tl) / th;
  // armoured cheek blocks either side of the gun, standing out from the sloped front
  for (const sg of [-1, 1]) {
    const ch = th * 0.78, cz = sg * 0.86;
    add(loft([[fx0 - 0.3, cz - 0.2], [fx0 + 0.55, cz - 0.2], [fx0 + 0.55, cz + 0.2], [fx0 - 0.3, cz + 0.2]],
      [[fx0 - 0.3 - slope * ch, cz - 0.17], [fx0 + 0.35 - slope * ch * 0.5, cz - 0.17], [fx0 + 0.35 - slope * ch * 0.5, cz + 0.17], [fx0 - 0.3 - slope * ch, cz + 0.17]], 0.02, ch), Hm.paint, oscTop);
    for (const yy of [0.25, 0.6]) add(cylX(0.04, 0.04, 0.05, 6), Hm.shade, oscTop, [fx0 + 0.56 - (yy > 0.5 ? 0.12 : 0), ch * yy, cz], smooth);
  }
  // nation cross, louvred vent and an ammunition box on each side
  for (const sg of [-1, 1]) {
    const h = th * 0.36, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.05, th * 0.6, sg * (wallZ(th * 0.6) + 0.012)], smooth).rotation.x = -sg * tilt;
    const vx = -tl * 0.28, vy = th * 0.66, vz = sg * (wallZ(vy) + 0.03);
    add(chamferBox(0.85, th * 0.34, 0.05, 0.015), Hm.shade, oscTop, [vx, vy, vz]).rotation.x = -sg * tilt;
    for (let k = 0; k < 5; k++) add(chamferBox(0.75, 0.03, 0.04, 0.005), M.dark, oscTop, [vx, vy - th * 0.12 + k * th * 0.06, vz + sg * 0.02]).rotation.x = -sg * tilt;
    ammoBox(add, Hm, oscTop, [-tl * 0.3, th * 0.22, sg * (wallZ(th * 0.22) + 0.2)], 0.8, 0.34, 0.36);
  }
  // roof: glass-ringed cupola (right rear), machine gun on a pintle mount (left front), periscopes, antenna
  const cx = -tl * 0.12, cz = tw * 0.18;
  add(cylY(0.5, 0.54, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.08, cz], smooth);
  add(cylY(0.4, 0.42, 0.24, 14), Hm.paint, oscTop, [cx, th + 0.24, cz], smooth);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(chamferBox(0.05, 0.1, 0.18, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.41, th + 0.25, cz + Math.sin(a) * 0.41]).rotation.y = -a; }
  add(cylY(0.36, 0.38, 0.06, 14), Hm.shade, oscTop, [cx, th + 0.39, cz], smooth);
  const mx = tl * 0.14, mz = -tw * 0.22;
  add(cylY(0.2, 0.22, 0.08, 10), Hm.shade, oscTop, [mx, th + 0.06, mz], smooth);
  add(cylY(0.04, 0.05, 0.4, 6), M.dark, oscTop, [mx, th + 0.3, mz], smooth);
  add(chamferBox(0.44, 0.14, 0.13, 0.025), M.dark, oscTop, [mx + 0.05, th + 0.53, mz]);
  add(chamferBox(0.12, 0.2, 0.18, 0.02), M.dark, oscTop, [mx - 0.05, th + 0.52, mz - 0.13]);
  add(cylX(0.03, 0.03, 0.7, 6), M.dark, oscTop, [mx + 0.6, th + 0.55, mz], smooth);
  for (const z of [-tw * 0.02, tw * 0.3]) {
    add(chamferBox(0.28, 0.16, 0.36, 0.03), Hm.shade, oscTop, [tl * 0.24, th + 0.1, z]);
    add(chamferBox(0.04, 0.08, 0.28, 0.01), Hm.glass, oscTop, [tl * 0.24 + 0.15, th + 0.11, z]);
  }
  add(cylY(0.08, 0.1, 0.16, 6), M.dark, oscTop, [-tl * 0.42, th + 0.08, -tw * 0.3], smooth);
  add(cylY(0.016, 0.026, 2.1, 4), M.dark, oscTop, [-tl * 0.42, th + 1.2, -tw * 0.3], smooth);
  // rear face: double doors with hinges and handles, a step
  const rx = -tl * 0.5;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.05, th * 0.72, tw * 0.22, 0.015), Hm.shade, oscTop, [rx - 0.02, th * 0.42, sg * tw * 0.12]);
    for (const yy of [0.2, 0.62]) add(chamferBox(0.06, 0.08, 0.12, 0.01), M.dark, oscTop, [rx - 0.05, th * yy, sg * tw * 0.22]);
    add(chamferBox(0.06, 0.04, 0.16, 0.01), M.steel, oscTop, [rx - 0.06, th * 0.45, sg * tw * 0.04]);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, gun: mount, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45, slope = (0.14 * d.tl) / d.th, faceX = tf - slope * y, px = tf + 0.1;   // px: the elevation pivot
  // shield plate on the sloped front round the gun opening (traverses with the mount)
  const sh = add(chamferBox(0.16, d.th * 0.66, 1.15, 0.04), Hm.paint, turret, [faceX + 0.05, y, 0]); sh.rotation.z = Math.atan(slope);
  add(cylX(gr * 2.7, gr * 2.9, 0.3, 14), Hm.shade, turret, [faceX + 0.2, y, 0], smooth);
  // cradle (elevates with the gun, does not recoil): a long box with two recoil cylinders on top and one below
  const cx0 = faceX + 0.1 - px, cx1 = gl * 0.36;
  add(chamferBox(cx1 - cx0, gr * 2.9, gr * 4.2, 0.04), Hm.paint, mount, [(cx0 + cx1) / 2, ay - gr * 0.2, 0]);
  for (const sg of [-1, 1]) add(cylX(gr * 0.62, gr * 0.62, cx1 - cx0 + 0.15, 10), Hm.paint, mount, [(cx0 + cx1) / 2 + 0.07, ay + gr * 1.7, sg * gr * 1.05], smooth);
  add(cylX(gr * 0.5, gr * 0.5, (cx1 - cx0) * 0.7, 10), Hm.shade, mount, [cx0 + (cx1 - cx0) * 0.45, ay - gr * 1.75, 0], smooth);
  add(chamferBox(0.1, gr * 3.9, gr * 4.4, 0.02), Hm.shade, mount, [cx1 + 0.02, ay + gr * 0.2, 0]);
  // barrel: thick base inside the cradle, long plain tube, heavy muzzle ring, dark bore
  const s0 = cx0 + 0.1, e0 = cx1 + 0.35;
  add(cylX(gr * 1.4, gr * 1.45, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.15, gr * 1.3, gl - e0, 12), Hm.paint, barrel, [(e0 + gl) / 2, ay, 0], smooth);
  add(cylX(gr * 1.5, gr * 1.5, 0.3, 12), Hm.paint, barrel, [gl - 0.15, ay, 0], smooth);
  add(cylX(gr * 1.6, gr * 1.6, 0.05, 12), Hm.shade, barrel, [gl - 0.32, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 12), M.dark, barrel, [gl + 0.005, ay, 0], { lines: false });
  return gl + 0.08;
}
