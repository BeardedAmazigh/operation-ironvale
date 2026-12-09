/**
 * Strizh, the Soviet light tank: its own model, built to the concept art (an original design, in-game name kept).
 * A long, low lofted hull (shell.js): a long shallow glacis over a tall lower plate with D-ring shackles, hexagonal
 * headlights near the front corners, boxy segmented mudguards over the idlers, side plates over the top of the
 * tracks with a skirt lip and panel seams, seven road wheels; an engine deck with a big louvred grille, stowage boxes
 * on the rear corners, tail lights. A low, wide faceted turret set back from the middle: a wedge front sloping back
 * round a block mantlet, sides leaning in, big strapped stowage boxes on the rear of each side and across the rear;
 * on the roof a machine gun turret on a post, a round cupola and a box cupola with blue-green glass, periscopes and an
 * antenna. Long gun: a thick base sleeve, a bore evacuator, the tube and a cylindrical brake with two slots a side.
 * Khaki olive. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order: wedge front, leaning sides. */
export const BOTTOM = [[-0.5, -0.4], [-0.42, -0.5], [0.28, -0.5], [0.5, -0.27], [0.5, 0.27], [0.28, 0.5], [-0.42, 0.5], [-0.5, 0.4]];
export const TOP = [[-0.48, -0.33], [-0.41, -0.42], [0.18, -0.42], [0.35, -0.22], [0.35, 0.22], [0.18, 0.42], [-0.41, 0.42], [-0.48, 0.33]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#8c7d45', { camo: ['#9a8b54', '#73663a', 0.9] }),
    shade: paperMaterial('#62582f'),
    wheel: paperMaterial('#8f8049'),
    trackPlain: paperMaterial('#5e4436'),
    canvas: paperMaterial('#937f4a'),
    strap: paperMaterial('#4e4530'),
    cable: paperMaterial('#5b4030'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, a vertical side plate over the track, a ledge, the upper side leaning in. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz, 0.42], [iz, ft], [W2 + 0.03, ft], [W2 + 0.03, ft + 0.24], [W2 - 0.02, ft + 0.27], [W2 - 0.08, H - 0.03], [W2 - 0.12, H]];
}

/** Long shallow glacis (16° from horizontal) over a tall, steep lower plate; a short slope at the rear. */
export function shellGeometry(d) {
  const noseY = d.H - 0.32;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) / Math.tan((16 * Math.PI) / 180), lfpRun: 0.3,
    rearTopRun: 0.25, rearTopDrop: 0.07, rearBotRun: 0.3, rearBotRise: 0.24 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, fw = d.trackW + 0.08;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  // a weld seam across the top of the lower plate
  add(chamferBox(0.06, 0.05, innerHalf * 2 - 0.1, 0.015), Hm.shade, body, [L / 2 + 0.01, noseY, 0]);
  // boxy front mudguards over the idlers: a sloped top in three segments and a front face; short rear flaps
  for (const sg of [-1, 1]) {
    const z = sg * (W2 - d.trackW / 2 + 0.02), x0 = L / 2 - 0.02;
    for (let k = 0; k < 3; k++) { const m = add(chamferBox(0.3, 0.06, fw, 0.02), Hm.paint, rg, [x0 - 0.06 - k * 0.27, noseY - 0.02 + k * 0.045, z]); m.rotation.z = -0.17; }
    add(chamferBox(0.07, 0.24, fw, 0.02), Hm.paint, rg, [x0 + 0.1, noseY - 0.1, z]);
    for (let k = 0; k < 3; k++) add(chamferBox(0.02, 0.24, 0.035, 0.005), Hm.shade, rg, [x0 + 0.14, noseY - 0.1, z + (k - 1) * fw * 0.3]);
    add(chamferBox(0.05, 0.24, fw, 0.015), Hm.paint, rg, [-L / 2 + 0.05, ft - 0.08, z]);
  }
  // side plates: a skirt lip along the bottom edge, panel seams, a ledge strip
  for (const sg of [-1, 1]) {
    const z = sg * (W2 + 0.045), xa = -L / 2 + 0.2, xb = L / 2 - runG * 0.25;
    add(chamferBox(xb - xa, 0.12, 0.05, 0.015), Hm.paint, rg, [(xa + xb) / 2, ft - 0.03, z]);
    for (const f of [0.2, 0.45, 0.72]) add(chamferBox(0.035, 0.36, 0.03, 0.008), Hm.shade, body, [xa + (xb - xa) * f, ft + 0.12, sg * (W2 + 0.04)]);
    add(chamferBox(xb - xa, 0.035, 0.04, 0.01), Hm.shade, body, [(xa + xb) / 2, ft + 0.255, sg * (W2 + 0.01)]);
    // tow cable in clamps along the upper side
    const ca = -L / 2 + 0.6, cb = L / 2 - runG - 0.1, cy = ft + 0.36;
    add(cylX(0.026, 0.026, cb - ca, 6), Hm.cable, body, [(ca + cb) / 2, cy, sg * (W2 - 0.03)], smooth);
    for (let k = 0; k <= 3; k++) add(chamferBox(0.05, 0.08, 0.06, 0.012), M.dark, body, [ca + ((cb - ca) * k) / 3, cy - 0.01, sg * (W2 - 0.03)]);
  }
  // big D-ring shackles on the lower plate
  const ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    const z = sg * innerHalf * 0.62, x = L / 2 - 0.1;
    add(chamferBox(0.14, 0.17, 0.2, 0.02), M.steel, body, [x + 0.02, ly + 0.08, z]);
    add(new THREE.TorusGeometry(0.12, 0.036, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x + 0.12, ly - 0.07, z], smooth).rotation.z = 0.4;
  }
  // hexagonal headlights in raised housings near the front of the glacis, small boxes and a tow loop beside them
  for (const sg of [-1, 1]) {
    const x0 = L / 2 - runG * 0.22, z = sg * 0.74, y = yTop(x0);
    add(cylX(0.15, 0.17, 0.2, 6), Hm.shade, body, [x0 + 0.02, y + 0.11, z], smooth);
    add(cylX(0.115, 0.115, 0.04, 6), Hm.lamp, body, [x0 + 0.13, y + 0.11, z], smooth);
    add(chamferBox(0.1, 0.1, 0.1, 0.02), Hm.shade, body, [x0 - 0.04, y + 0.02, z]);
    const bx = L / 2 - runG * 0.55, b = add(chamferBox(0.32, 0.1, 0.22, 0.02), Hm.shade, body, onG(bx, sg * (W2 - 0.3), 0.05)); b.rotation.z = -gA;
    add(new THREE.TorusGeometry(0.09, 0.025, 4, 8).rotateX(Math.PI / 2), Hm.cable, body, onG(L / 2 - runG * 0.4, sg * (W2 - 0.12), 0.03), smooth).rotation.z = -gA;
  }
  // driver's hatch with periscopes at the top of the glacis; spare track links on the glacis
  const dx = L / 2 - runG + 0.05;
  add(chamferBox(0.42, 0.05, 0.46, 0.02), Hm.shade, body, [dx - 0.2, H + 0.02, -W2 * 0.3]);
  for (const e of [-0.12, 0.12]) { const pb = add(chamferBox(0.07, 0.08, 0.12, 0.015), Hm.glass, body, onG(dx + 0.02, -W2 * 0.3 + e, 0.04)); pb.rotation.z = -gA; }
  for (let k = 0; k < 3; k++) { const x = L / 2 - runG * 0.55 + (k - 1) * 0.16, m = add(chamferBox(0.14, 0.05, 0.5, 0.015), M.dark, body, onG(x, 0.25, 0.025)); m.rotation.z = -gA; }
  // engine deck: a big louvred grille, a smaller one ahead of it, filler caps; boxes on the rear corners
  const gx = -L / 2 + 0.85;
  add(chamferBox(1.0, 0.08, W2 * 1.0, 0.03), Hm.shade, body, [gx, H + 0.02, 0]);
  add(chamferBox(0.86, 0.04, W2 * 0.88, 0.01), M.dark, body, [gx, H + 0.05, 0]);
  for (let k = 0; k < 9; k++) add(chamferBox(0.06, 0.04, W2 * 0.86, 0.01), Hm.shade, body, [gx - 0.38 + k * 0.095, H + 0.07, 0]).rotation.z = 0.35;
  add(chamferBox(0.36, 0.06, 0.5, 0.02), Hm.shade, body, [gx + 0.78, H + 0.02, -W2 * 0.35]);
  for (let k = 0; k < 4; k++) add(chamferBox(0.04, 0.03, 0.44, 0.008), M.dark, body, [gx + 0.66 + k * 0.08, H + 0.055, -W2 * 0.35]);
  for (const sg of [-1, 1]) {
    add(cylY(0.07, 0.08, 0.06, 8), Hm.shade, body, [gx + 0.75, H + 0.03, sg * W2 * 0.4 + 0.25], smooth);
    const bz = sg * (W2 - 0.24);
    add(chamferBox(0.5, 0.26, 0.4, 0.04), Hm.paint, body, [-L / 2 + 0.32, H + 0.13, bz]);
    add(chamferBox(0.52, 0.03, 0.42, 0.01), Hm.strap, body, [-L / 2 + 0.32, H + 0.22, bz]);
    add(chamferBox(0.04, 0.12, 0.3, 0.01), Hm.shade, body, [-L / 2 + 0.58, H + 0.12, bz]);
  }
  // rear plate: tail lights high on the corners, a louvred panel, shackles, a tow hook
  const rx = -L / 2;
  add(chamferBox(0.05, 0.26, W2 * 0.95, 0.015), M.dark, body, [rx - 0.02, H - 0.38, 0]);
  for (let k = 0; k < 4; k++) add(chamferBox(0.04, 0.03, W2 * 0.9, 0.008), Hm.shade, body, [rx - 0.04, H - 0.48 + k * 0.065, 0]);
  add(chamferBox(0.1, 0.22, 0.1, 0.02), M.steel, body, [rx - 0.05, 0.64, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.18, 0.3, 0.02), M.dark, body, [rx - 0.02, H - 0.13, sg * (W2 - 0.26)]);
    add(chamferBox(0.04, 0.13, 0.24, 0.015), Hm.tail, body, [rx - 0.06, H - 0.13, sg * (W2 - 0.26)]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.08, 0.58, sg * innerHalf * 0.6], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.93 - 0.03, z * 0.9]), sc(TOP).map(([x, z]) => [x * 0.93 - 0.03, z * 0.9]), th - 0.01, th + 0.025), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 14), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = (y) => tw * (0.5 - (0.08 * y) / th), tilt = Math.atan2(0.08 * tw, th);
  // red star mid-side; big strapped stowage boxes on the rear of each side; a grab rail ahead of the star
  for (const sg of [-1, 1]) {
    const h = th * 0.56, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.02, th * 0.5, sg * (wallZ(th * 0.5) + 0.012)], smooth).rotation.x = -sg * tilt;
    const bz = sg * (wallZ(th * 0.5) + 0.1);
    for (const [bx, bl] of [[-tl * 0.27, 0.5], [-tl * 0.46, 0.4]]) {
      add(chamferBox(bl, th * 0.7, 0.26, 0.07), Hm.canvas, oscTop, [bx, th * 0.5, bz]);
      add(chamferBox(0.045, th * 0.72, 0.28, 0.01), Hm.strap, oscTop, [bx + bl * 0.22, th * 0.5, bz]);
      add(chamferBox(0.045, th * 0.72, 0.28, 0.01), Hm.strap, oscTop, [bx - bl * 0.22, th * 0.5, bz]);
    }
    add(new THREE.TorusGeometry(0.08, 0.02, 4, 8, Math.PI).rotateX(sg * Math.PI / 2 - sg * tilt), M.steel, oscTop, [tl * 0.2, th * 0.72, sg * (wallZ(th * 0.72) + 0.02)], smooth);
  }
  // rear: a box across the back, the rack behind it
  add(chamferBox(0.32, th * 0.72, tw * 0.62, 0.06), Hm.canvas, oscTop, [-tl * 0.5 - 0.12, th * 0.5, 0]);
  for (const z of [-0.22, 0.22]) add(chamferBox(0.34, th * 0.74, 0.045, 0.01), Hm.strap, oscTop, [-tl * 0.5 - 0.12, th * 0.5, z * tw]);
  // roof: a machine gun turret on a post (centre), a round cupola ringed with glass (left), a box cupola with glass
  // (right front), periscopes, a vent and an antenna on the left rear
  const ry = th;
  const cx = -tl * 0.05, cz = -tw * 0.23;
  add(cylY(0.27, 0.3, 0.1, 10), Hm.paint, oscTop, [cx, ry + 0.06, cz], smooth);
  add(cylY(0.24, 0.26, 0.13, 10), Hm.shade, oscTop, [cx, ry + 0.17, cz], smooth);
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + ((k - 2) / 5) * Math.PI * 1.3 + Math.PI / 2; add(chamferBox(0.04, 0.08, 0.14, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.25, ry + 0.17, cz + Math.sin(a) * 0.25]).rotation.y = -a; }
  add(cylY(0.22, 0.25, 0.05, 10), Hm.paint, oscTop, [cx, ry + 0.26, cz], smooth);
  const bx = tl * 0.24, bz = tw * 0.24;
  add(chamferBox(0.36, 0.2, 0.38, 0.04), Hm.paint, oscTop, [bx, ry + 0.11, bz]);
  add(chamferBox(0.04, 0.09, 0.28, 0.01), Hm.glass, oscTop, [bx + 0.18, ry + 0.13, bz]);
  for (const sg of [-1, 1]) add(chamferBox(0.2, 0.09, 0.04, 0.01), Hm.glass, oscTop, [bx, ry + 0.13, bz + sg * 0.19]);
  add(chamferBox(0.3, 0.04, 0.32, 0.01), Hm.shade, oscTop, [bx - 0.02, ry + 0.23, bz]);
  const mx = -tl * 0.02, mz = tw * 0.02;
  add(cylY(0.17, 0.2, 0.07, 10), Hm.shade, oscTop, [mx, ry + 0.04, mz], smooth);
  add(cylY(0.05, 0.06, 0.26, 6), M.dark, oscTop, [mx, ry + 0.2, mz], smooth);
  add(chamferBox(0.36, 0.24, 0.3, 0.03), Hm.paint, oscTop, [mx, ry + 0.43, mz]);
  add(chamferBox(0.04, 0.08, 0.2, 0.01), Hm.glass, oscTop, [mx + 0.19, ry + 0.47, mz + 0.03]);
  add(chamferBox(0.24, 0.12, 0.1, 0.02), M.dark, oscTop, [mx + 0.24, ry + 0.38, mz - 0.1]);
  add(cylX(0.03, 0.035, 0.6, 6), M.dark, oscTop, [mx + 0.62, ry + 0.39, mz - 0.1], smooth);
  add(cylX(0.045, 0.045, 0.1, 6), M.dark, oscTop, [mx + 0.9, ry + 0.39, mz - 0.1], smooth);
  for (const z of [-tw * 0.05, tw * 0.3]) {
    add(chamferBox(0.18, 0.1, 0.22, 0.02), Hm.shade, oscTop, [tl * 0.06, ry + 0.04, z]);
    add(chamferBox(0.03, 0.05, 0.16, 0.008), Hm.glass, oscTop, [tl * 0.06 + 0.1, ry + 0.05, z]);
  }
  add(cylY(0.08, 0.1, 0.08, 8), M.dark, oscTop, [-tl * 0.3, ry + 0.04, tw * 0.15], smooth);
  const ax = -tl * 0.36, az = -tw * 0.32;
  add(cylY(0.07, 0.09, 0.14, 6), M.dark, oscTop, [ax, ry + 0.07, az], smooth);
  add(cylY(0.03, 0.04, 0.3, 6), Hm.shade, oscTop, [ax, ry + 0.28, az], smooth);
  add(cylY(0.014, 0.024, 2.2, 4), M.dark, oscTop, [ax, ry + 1.5, az], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * (d.gunH ?? 0.45), faceX = tf - (0.5 - TOP[3][0]) * d.tl * (y / d.th);   // sloped front at the gun axis
  // block mantlet set into the wedge front, a round collar round the gun
  const mw = Math.min(d.tw * 0.3, gr * 6), mh = d.th * 0.78;
  add(chamferBox(0.34, mh, mw, 0.06), Hm.paint, turret, [faceX + 0.08, y - d.th * 0.04, 0]);
  for (const sg of [-1, 1]) add(chamferBox(0.3, mh * 0.9, 0.04, 0.01), Hm.shade, turret, [faceX + 0.08, y - d.th * 0.04, sg * (mw / 2 + 0.01)]);
  const cX = faceX + 0.3;
  add(cylX(gr * 1.9, gr * 2.05, 0.24, 12), Hm.paint, turret, [cX, y, 0], smooth);
  add(cylX(gr * 2.15, gr * 2.15, 0.05, 12), Hm.shade, turret, [cX - 0.1, y, 0], smooth);
  // barrel: a thick base sleeve, a bore evacuator, the tube, a cylindrical brake with two slots a side
  const s0 = cX - (tf + 0.1) + 0.1, span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 1.05, gr * 1.12, span * 0.36, 12), Hm.paint, barrel, [at(0.18), ay, 0], smooth);
  add(cylX(gr * 1.35, gr * 1.35, 0.06, 12), Hm.shade, barrel, [at(0.03), ay, 0], smooth);
  add(cylX(gr * 0.86, gr * 0.92, span * 0.66, 12), Hm.paint, barrel, [at(0.67), ay, 0], smooth);
  add(cylX(gr * 1.3, gr * 1.3, span * 0.19, 12), Hm.paint, barrel, [at(0.47), ay, 0], smooth);
  for (const f of [0.375, 0.565]) add(cylX(gr * 1.1, gr * 1.3, 0.06, 12), Hm.shade, barrel, [at(f), ay, 0], smooth);
  const bL = span * 0.15, bx = gl - bL / 2 + 0.06;
  add(cylX(gr * 1.5, gr * 1.5, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.58, gr * 1.58, 0.05, 12), Hm.shade, barrel, [bx + bL / 2 - 0.025, ay, 0], smooth);
  add(cylX(gr * 0.85, gr * 0.85, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(bL * 0.26, gr * 1.3, 0.05, 0.01), M.dark, barrel, [bx - bL * 0.18 + k * bL * 0.36, ay, sg * gr * 1.47]);
  return gl + 0.1;
}
