/**
 * Molot, the Soviet tank destroyer: its own model, built to the concept art (an original design, in-game name kept).
 * A heavy chassis with a lofted hull (shell.js): a long, shallow glacis folded into a pike nose over a short lower
 * plate with big D-ring shackles, hexagonal headlights, boxy segmented front mudguards over the tracks, vertical
 * sides, seven road wheels without skirts. A casemate set back over the rear half: a steep sloped front with cut
 * corners, sides leaning in, a vertical rear; a big blocky cast mantlet low in its front plate; on the roof a box
 * cupola with glass, a round commander's cupola ringed with glass, a heavy machine gun in a small turret and an
 * antenna; bundles of tubes in clamps along its sides, a side door, a big strapped stowage box on the rear deck,
 * twin exhausts and tail lights at the rear. Long gun with banded sleeves and an octagonal brake, three slots a side.
 * Olive drab. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 * The casemate stays a fixed superstructure (spec turret 'casemate'): BOTTOM/TOP below give its sloped plates.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Casemate outline at the hull roof and at its own roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.5], [0.4, -0.5], [0.5, -0.38], [0.5, 0.38], [0.4, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.5, -0.4], [0.16, -0.4], [0.25, -0.3], [0.25, 0.3], [0.16, 0.4], [-0.5, 0.4]];
export const HULL = true;
export const NO_FENDER_KIT = true;
const PIKE = 0.26;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#7b7240', { camo: ['#8a8150', '#6a6236', 0.8] }),
    shade: paperMaterial('#5a5430'),
    wheel: paperMaterial('#7f7646'),
    trackPlain: paperMaterial('#5a4235'),
    canvas: paperMaterial('#8a7f4c'),
    strap: paperMaterial('#4c4430'),
    pipe: paperMaterial('#857c48'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Hull cross-section, right half, from the belly up (z, y): the track tunnel, a fender at the track top, vertical sides. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz, 0.42], [iz, ft], [W2 + 0.03, ft], [W2 + 0.03, H - 0.07], [W2 - 0.04, H]];
}

/** Long shallow glacis (18° from horizontal) folded into a pike nose, short steep lower plate, a chamfer at the rear. */
export function shellGeometry(d) {
  const noseY = 0.88;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) / Math.tan((18 * Math.PI) / 180), lfpRun: 0.42,
    rearTopRun: 0.2, rearTopDrop: 0.1, rearBotRun: 0.32, rearBotRise: 0.22, pike: PIKE });
}

/** The hull and its fittings; o.rearBox / o.exhausts false leave out the rear stowage box / the exhausts (Zarnitsa). */
export function hull(C, o = {}) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop, px } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, fw = d.trackW + 0.1;
  // weld seams along the pike ridges
  { const sg = add(chamferBox(Math.hypot(runG, H - noseY) + 0.02, 0.05, 0.07, 0.015), Hm.shade, body, [L / 2 - runG / 2, (H + noseY) / 2 + 0.01, 0]); sg.rotation.z = -gA; }
  { const la = Math.atan2(noseY - 0.42, 0.42), sg = add(chamferBox(Math.hypot(0.42, noseY - 0.42), 0.05, 0.07, 0.015), Hm.shade, body, [L / 2 - 0.21, (noseY + 0.42) / 2, 0]); sg.rotation.z = la; }
  // boxy front mudguards over the tracks: a sloped top in three segments and a front face; short rear flaps
  for (const sg of [-1, 1]) {
    const z = sg * (W2 - d.trackW / 2 + 0.02), x0 = px(L / 2 - 0.05, z);
    for (let k = 0; k < 3; k++) { const m = add(chamferBox(0.34, 0.07, fw, 0.02), Hm.paint, rg, [x0 - 0.1 - k * 0.3, ft + 0.14 + k * 0.05, z]); m.rotation.z = -0.17; }
    add(chamferBox(0.08, 0.3, fw, 0.02), Hm.paint, rg, [x0 + 0.08, ft + 0.02, z]);
    for (let k = 0; k < 3; k++) add(chamferBox(0.02, 0.3, 0.04, 0.005), Hm.shade, rg, [x0 + 0.13, ft + 0.02, z + (k - 1) * fw * 0.3]);
    add(chamferBox(0.06, 0.26, fw, 0.015), Hm.paint, rg, [-L / 2 + 0.06, ft - 0.1, z]);
  }
  // big D-ring shackles on the lower plate
  const ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    const z = sg * innerHalf * 0.6, x = px(L / 2 - 0.22, z);
    add(chamferBox(0.16, 0.2, 0.24, 0.025), M.steel, body, [x + 0.02, ly + 0.08, z]);
    add(new THREE.TorusGeometry(0.15, 0.045, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x + 0.15, ly - 0.09, z], smooth).rotation.z = 0.5;
  }
  // hexagonal headlights in raised housings near the front corners; tool boxes beside the casemate front
  for (const sg of [-1, 1]) {
    const x0 = L / 2 - runG * 0.72, z = sg * 0.78, x = px(x0, z), y = yTop(x0);
    add(cylX(0.17, 0.19, 0.22, 6), Hm.shade, body, [x + 0.02, y + 0.13, z], smooth);
    add(cylX(0.13, 0.13, 0.04, 6), Hm.lamp, body, [x + 0.14, y + 0.13, z], smooth);
    add(chamferBox(0.1, 0.12, 0.1, 0.02), Hm.shade, body, [x - 0.05, y + 0.03, z]);
    const bx = d.tx + d.tl / 2 + 0.35, by = yTop(bx);
    add(chamferBox(0.5, 0.22, 0.34, 0.03), Hm.paint, body, [bx, by + 0.11, sg * (W2 - 0.22)]);
    add(chamferBox(0.52, 0.03, 0.36, 0.01), Hm.strap, body, [bx, by + 0.19, sg * (W2 - 0.22)]);
    add(chamferBox(0.04, 0.24, 0.36, 0.01), Hm.strap, body, [bx, by + 0.11, sg * (W2 - 0.22)]);
  }
  // spare track links and a tow cable on the glacis
  for (let k = 0; k < 4; k++) { const x = L / 2 - runG * 0.42 + (k - 1.5) * 0.17, m = add(chamferBox(0.15, 0.05, 0.62, 0.015), M.dark, body, [x, yTop(x) + 0.03, -0.55]); m.rotation.z = -gA; }
  for (const sg of [-1, 1]) {
    const xa = d.tx - d.tl / 2 + 0.2, xb = d.tx + d.tl / 2 + 0.1, z = sg * (W2 + 0.06);
    add(cylX(0.03, 0.03, xb - xa, 6), Hm.strap, body, [(xa + xb) / 2, H - 0.12, z], smooth);
    for (let k = 0; k <= 3; k++) add(chamferBox(0.06, 0.08, 0.07, 0.015), M.dark, body, [xa + ((xb - xa) * k) / 3, H - 0.13, z]);
  }
  // rear deck: a big strapped stowage box behind the casemate
  const rx = -L / 2, cb = d.tx - d.tl / 2, bxL = cb - rx - 0.15, bxx = (cb + rx) / 2 - 0.02;
  if (o.rearBox !== false && bxL > 0.4) {
    add(chamferBox(bxL, 0.52, W2 * 1.72, 0.05), Hm.canvas, body, [bxx, H + 0.26, 0]);
    add(chamferBox(bxL * 0.9, 0.04, W2 * 1.6, 0.015), Hm.shade, body, [bxx, H + 0.53, 0]);
    for (const z of [-0.6, 0, 0.6].map((f) => f * W2)) add(chamferBox(bxL + 0.03, 0.54, 0.06, 0.01), Hm.strap, body, [bxx, H + 0.26, z]);
  }
  // rear plate: twin exhausts and a bar between them, tail lights, shackles and a tow hook
  const ey = H - 0.42;
  if (o.exhausts !== false) add(chamferBox(0.08, 0.08, 1.3, 0.02), Hm.shade, body, [rx - 0.1, ey, 0]);
  add(chamferBox(0.12, 0.3, 0.12, 0.02), M.steel, body, [rx - 0.06, ey - 0.25, 0]);
  add(new THREE.TorusGeometry(0.09, 0.03, 5, 8).rotateY(Math.PI / 2), M.steel, body, [rx - 0.12, ey - 0.43, 0], smooth);
  for (const sg of [-1, 1]) {
    if (o.exhausts !== false) {
      add(cylX(0.16, 0.16, 0.34, 10), Hm.shade, body, [rx - 0.14, ey, sg * 0.62], smooth);
      add(cylX(0.1, 0.1, 0.04, 10), M.dark, body, [rx - 0.32, ey, sg * 0.62], { lines: false });
    }
    add(chamferBox(0.08, 0.24, 0.44, 0.02), M.dark, body, [rx - 0.02, H - 0.3, sg * (W2 - 0.3)]);
    add(chamferBox(0.04, 0.18, 0.36, 0.015), Hm.tail, body, [rx - 0.07, H - 0.3, sg * (W2 - 0.3)]);
    add(new THREE.TorusGeometry(0.11, 0.035, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.1, 0.62, sg * 0.62], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.97 - 0.02, z * 0.95]), sc(TOP).map(([x, z]) => [x * 0.97 - 0.02, z * 0.95]), th - 0.01, th + 0.03), Hm.paint, oscTop);
  const wallZ = (y) => tw * (0.5 - (0.1 * y) / th), tilt = Math.atan2(0.1 * tw, th);
  // red star mid-side; a bundle of three tubes in clamps along the foot of each side; a door near the rear
  for (const sg of [-1, 1]) {
    const h = th * 0.42, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.02, th * 0.62, sg * (wallZ(th * 0.62) + 0.012)], smooth).rotation.x = -sg * tilt;
    const tx0 = -tl * 0.47, tx1 = tl * 0.36, tz = sg * (wallZ(0.2) + 0.12);
    for (const [dy, dz] of [[0.13, 0], [0.13, 0.22], [0.33, 0.11]]) add(cylX(0.11, 0.11, tx1 - tx0, 10), Hm.pipe, oscTop, [(tx0 + tx1) / 2, dy, tz + sg * (dz - 0.11)], smooth);
    for (let k = 0; k < 4; k++) add(chamferBox(0.05, 0.47, 0.48, 0.012), Hm.strap, oscTop, [tx0 + 0.3 + ((tx1 - tx0 - 0.6) * k) / 3, 0.22, tz]);
    for (const e of [tx0, tx1]) add(cylX(0.075, 0.075, 0.02, 10), Hm.shade, oscTop, [e + Math.sign(e) * 0.01, 0.13, tz - sg * 0.11], { lines: false });
    const dx = -tl * 0.34, dyy = th * 0.62;
    add(chamferBox(0.55, th * 0.42, 0.04, 0.015), Hm.shade, oscTop, [dx, dyy, sg * (wallZ(dyy) + 0.02)]).rotation.x = -sg * tilt;
    add(chamferBox(0.04, 0.16, 0.05, 0.01), M.dark, oscTop, [dx + 0.18, dyy, sg * (wallZ(dyy) + 0.05)]).rotation.x = -sg * tilt;
  }
  // rear wall: a stowage box and a hatch
  add(chamferBox(0.32, th * 0.4, tw * 0.3, 0.03), Hm.paint, oscTop, [-tl / 2 - 0.16, th * 0.7, -tw * 0.22]);
  add(chamferBox(0.04, th * 0.45, tw * 0.28, 0.015), Hm.shade, oscTop, [-tl / 2 - 0.02, th * 0.55, tw * 0.2]);
  // roof: a box cupola with glass (left front), a round cupola ringed with glass (right), a machine gun turret, a
  // round hatch at the front, an antenna at the rear corner
  const bxx = tl * 0.06, bz = -tw * 0.26;
  add(chamferBox(0.6, 0.22, 0.5, 0.04), Hm.paint, oscTop, [bxx, th + 0.13, bz]);
  add(chamferBox(0.04, 0.1, 0.36, 0.01), Hm.glass, oscTop, [bxx + 0.31, th + 0.16, bz]);
  add(chamferBox(0.5, 0.04, 0.42, 0.01), Hm.shade, oscTop, [bxx, th + 0.25, bz]);
  const cx = -tl * 0.12, cz = tw * 0.22;
  add(cylY(0.4, 0.44, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.08, cz], smooth);
  add(cylY(0.32, 0.34, 0.18, 14), Hm.paint, oscTop, [cx, th + 0.22, cz], smooth);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(chamferBox(0.05, 0.08, 0.15, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.33, th + 0.23, cz + Math.sin(a) * 0.33]).rotation.y = -a; }
  add(cylY(0.28, 0.3, 0.05, 14), Hm.shade, oscTop, [cx, th + 0.33, cz], smooth);
  add(cylY(0.25, 0.27, 0.07, 12), Hm.shade, oscTop, [tl * 0.12, th + 0.05, tw * 0.08], smooth);
  const mx = -tl * 0.14, mz = -tw * 0.02;
  add(cylY(0.24, 0.27, 0.08, 12), Hm.shade, oscTop, [mx, th + 0.06, mz], smooth);
  add(cylY(0.06, 0.07, 0.3, 6), M.dark, oscTop, [mx, th + 0.25, mz], smooth);
  add(chamferBox(0.42, 0.3, 0.34, 0.04), Hm.paint, oscTop, [mx, th + 0.52, mz]);
  add(chamferBox(0.04, 0.1, 0.24, 0.01), Hm.glass, oscTop, [mx + 0.22, th + 0.58, mz]);
  add(chamferBox(0.3, 0.12, 0.12, 0.02), M.dark, oscTop, [mx + 0.3, th + 0.46, mz - 0.12]);
  add(cylX(0.035, 0.04, 0.85, 6), M.dark, oscTop, [mx + 0.85, th + 0.46, mz - 0.12], smooth);
  add(cylY(0.07, 0.09, 0.14, 6), M.dark, oscTop, [-tl * 0.44, th + 0.07, tw * 0.33], smooth);
  add(cylY(0.016, 0.026, 2.3, 4), M.dark, oscTop, [-tl * 0.44, th + 1.25, tw * 0.33], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45, slope = ((0.5 - TOP[2][0]) * d.tl) / d.th, faceX = tf - slope * y;   // the sloped front plate at the gun axis
  // big blocky cast mantlet low in the front plate: a chamfered block, ribbed cheeks, a collar round the gun
  const mw = Math.min(d.tw * 0.44, gr * 9), mh = d.th * 0.62, mL = 0.62, mxx = faceX + mL / 2 - 0.08;
  add(chamferBox(mL, mh, mw, 0.1), Hm.paint, turret, [mxx, y, 0]);
  add(chamferBox(mL * 0.55, mh * 0.82, mw * 0.72, 0.08), Hm.paint, turret, [mxx + mL * 0.45, y + mh * 0.02, 0]);
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(mL * 0.8, mh * 0.9, 0.05, 0.015), Hm.shade, turret, [mxx + 0.02, y, sg * (mw * 0.5 - 0.12 - k * 0.14)]);
  const cX = mxx + mL * 0.74;
  add(cylX(gr * 2.3, gr * 2.4, 0.26, 12), Hm.paint, turret, [cX, y, 0], smooth);
  add(cylX(gr * 2.5, gr * 2.5, 0.06, 12), Hm.shade, turret, [cX - 0.1, y, 0], smooth);
  // barrel: thick sleeve from the collar, banded steps, the long tube, an octagonal brake with three slots a side
  const s0 = cX - (tf + 0.1), e0 = gl * 0.36;
  add(cylX(gr * 1.5, gr * 1.6, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  for (const e of [s0 + 0.35, e0]) add(cylX(gr * 1.68, gr * 1.68, 0.1, 12), Hm.shade, barrel, [e, ay, 0], smooth);
  add(cylX(gr * 1.1, gr * 1.3, gl * 0.62, 12), Hm.paint, barrel, [e0 + gl * 0.31, ay, 0], smooth);
  for (const f of [0.55, 0.72]) add(cylX(gr * 1.32, gr * 1.32, 0.12, 12), Hm.paint, barrel, [gl * f, ay, 0], smooth);
  const bL = gr * 5.2, bx = gl - bL / 2 + 0.1;
  add(cylX(gr * 2.05, gr * 2.05, bL, 8).rotateX(Math.PI / 8), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 2.15, gr * 2.15, 0.08, 8).rotateX(Math.PI / 8), Hm.shade, barrel, [bx + bL / 2 - 0.04, ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.0, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.14, gr * 1.9, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.28 + k * bL * 0.24, ay, sg * gr * 1.92]);
  return gl + 0.14;
}
