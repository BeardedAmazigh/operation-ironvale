/**
 * Greif, the German medium tank: its own model, built to the concept art (an original design, in-game name kept).
 * Long hull on seven road wheels with big angled front mudguards, square headlights in guards, D-ring shackles,
 * side louvres and a tool rack; engine deck with two grilles, jerrycans and large tail lights. Welded wedge turret
 * with sloped walls, a round commander's cupola ringed with glass, two raised sights, smoke dischargers and a
 * stowage box on each side; long gun with a clamped thermal sleeve, fume extractor and a ported box muzzle brake.
 * Warm tan-brown splinter camo. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.36], [-0.42, -0.5], [0.12, -0.5], [0.5, -0.2], [0.5, 0.2], [0.12, 0.5], [-0.42, 0.5], [-0.5, 0.36]];
export const TOP = [[-0.46, -0.25], [-0.4, -0.33], [0.06, -0.33], [0.3, -0.13], [0.3, 0.13], [0.06, 0.33], [-0.4, 0.33], [-0.46, 0.25]];

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  const H = habichtMaterials();
  return (MATS = {
    ...H,
    paint: paperMaterial('#a48d70', { camo: ['#c1ad8d', '#7a6550', 1.2] }),
    shade: paperMaterial('#6e5d4c'),
    wheel: paperMaterial('#ab9878'),
    trackPlain: paperMaterial('#4b443d'),
    amber: paperMaterial('#e08a2a', { emissive: 0x8a4a08, emissiveIntensity: 1.1, ink: 0.3 }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** The whole hull is this model's own: a lofted shell with sponsons over the tracks (buildModel skips its hull). */
export const HULL = true;
export const NO_FENDER_KIT = true;

/**
 * Hull cross-section, right half, from the belly up (z, y): the narrow lower hull between the tracks, the sponson
 * floor over the track (the fender) with a small lip, the near-vertical hull side, a chamfered top edge.
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz, 0.42], [iz, ft], [W2 + 0.04, ft], [W2 + 0.04, ft + 0.05], [W2, ft + 0.07], [W2 - 0.02, H - 0.1], [W2 - 0.13, H]];
}

/** Long, shallow upper glacis (60° from vertical) meeting a steep lower plate at a sharp nose; near-vertical rear. */
export function shellGeometry(d) {
  const noseY = 0.82;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) / Math.tan((30 * Math.PI) / 180), lfpRun: 0.5, rearTopRun: 0.3, rearTopDrop: 0.16, rearBotRun: 0.28, rearBotRise: 0.2 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg, trackTop, tx0, tx1, R } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), fw = d.trackW + 0.08, fz = (sg) => sg * (W2 - d.trackW / 2);
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  // D-ring shackles on brackets, lower front plate
  const lx = L / 2 - 0.25, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.14, 0.16, 0.22, 0.02), M.steel, body, [lx + 0.02, ly + 0.06, sg * innerHalf * 0.5]);
    add(new THREE.TorusGeometry(0.11, 0.032, 5, 10).rotateY(Math.PI / 2), M.steel, body, [lx + 0.13, ly - 0.06, sg * innerHalf * 0.5], smooth).rotation.z = 0.5;
  }
  // big angled front mudguards over the idlers, carrying on the glacis line; short rear mud flaps
  for (const sg of [-1, 1]) {
    const mg = add(chamferBox(0.5, 0.06, fw, 0.02), Hm.paint, rg, [L / 2 - 0.02, noseY + 0.04, fz(sg)]); mg.rotation.z = -0.45;
    add(chamferBox(0.05, 0.3, fw, 0.015), Hm.paint, rg, [-L / 2 + 0.06, trackTop - 0.1, fz(sg)]);
  }
  // headlights in square guards on the front corners of the glacis
  for (const sg of [-1, 1]) {
    const x = L / 2 - runG * 0.28, z = sg * (W2 - 0.22);
    const hb = add(chamferBox(0.26, 0.2, 0.26, 0.03), M.dark, body, onG(x, z, 0.1)); hb.rotation.z = -gA;
    add(cylX(0.09, 0.09, 0.04, 10), M.glass, body, [x + Math.sin(gA) * 0.1 + 0.14, yTop(x) + Math.cos(gA) * 0.1 + 0.02, z], smooth);
    for (const e of [-0.16, 0.16]) add(chamferBox(0.05, 0.3, 0.04, 0.01), M.steel, body, [x + 0.06, yTop(x) + 0.14, z + e]);
  }
  // driver's hatch and periscopes at the top of the glacis (right side)
  const dx = L / 2 - runG + 0.05, dz = W2 * 0.42;
  add(chamferBox(0.6, 0.05, 0.62, 0.02), Hm.shade, body, [dx - 0.35, H + 0.02, dz]);
  for (const e of [-0.18, 0, 0.18]) { const pb = add(chamferBox(0.08, 0.1, 0.14, 0.015), Hm.glass, body, onG(dx - 0.02, dz + e, 0.06)); pb.rotation.z = -gA; }
  // spare track links laid across the glacis, a tow bar rack and louvres on each hull side
  for (let k = 0; k < 3; k++) { const lk = add(chamferBox(0.24, 0.06, 0.42, 0.015), Hm.trackPlain, body, onG(L / 2 - runG * 0.55, (k - 1) * 0.46 - 0.35, 0.03)); lk.rotation.z = -gA; }
  for (const sg of [-1, 1]) {
    add(cylX(0.035, 0.035, 1.5, 6), M.steel, body, [L * 0.04, H - 0.24, sg * (W2 + 0.03)], smooth);
    for (const ox of [-0.6, 0, 0.6]) add(chamferBox(0.06, 0.12, 0.06, 0.01), M.dark, body, [L * 0.04 + ox, H - 0.24, sg * (W2 + 0.01)]);
    for (let k = 0; k < 6; k++) add(chamferBox(0.05, (H - trackTop) * 0.5, 0.04, 0.01), M.dark, body, [-L / 2 + 0.6 + k * 0.13, (H + trackTop) / 2 + 0.03, sg * (W2 + 0.0)]);
    // stowage bins on the sponson tops beside the turret ring
    add(chamferBox(0.9, 0.22, 0.34, 0.03), Hm.shade, body, [-L * 0.22, H + 0.11, sg * (W2 - 0.3)]);
    add(chamferBox(0.92, 0.04, 0.36, 0.01), Hm.paint, body, [-L * 0.22, H + 0.23, sg * (W2 - 0.3)]);
  }
  // engine deck: two louvred grilles, filler caps, a central access plate
  const gx = -L / 2 + 1.05;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.0, 0.08, 0.9, 0.03), Hm.shade, body, [gx, H + 0.02, sg * W2 * 0.42]);
    add(chamferBox(0.86, 0.04, 0.74, 0.01), M.dark, body, [gx, H + 0.05, sg * W2 * 0.42]);
    for (let k = 0; k < 8; k++) add(chamferBox(0.06, 0.04, 0.72, 0.01), Hm.shade, body, [gx - 0.36 + k * 0.105, H + 0.07, sg * W2 * 0.42]).rotation.z = 0.35;
    add(cylY(0.08, 0.09, 0.06, 8), Hm.shade, body, [gx + 0.68, H + 0.03, sg * W2 * 0.42], smooth);
  }
  add(chamferBox(0.7, 0.05, 0.5, 0.02), Hm.paint, body, [gx + 0.95, H + 0.02, 0]);
  // rear: big tail-light clusters, fuel cans on the rear deck, exhaust grille, tow shackles
  const rx = -L / 2;
  for (const sg of [-1, 1]) {
    const tz = sg * (W2 - 0.35), ty = H - 0.3;
    add(chamferBox(0.08, 0.22, 0.34, 0.02), M.dark, body, [rx - 0.02, ty, tz]);
    add(chamferBox(0.04, 0.15, 0.13, 0.01), Hm.tail, body, [rx - 0.065, ty, tz - sg * 0.07]);
    add(chamferBox(0.04, 0.15, 0.13, 0.01), Hm.amber, body, [rx - 0.065, ty, tz + sg * 0.07]);
    add(cylZ(0.13, 0.55, 10), Hm.canvas, body, [rx + 0.5, H + 0.13, sg * (W2 - 0.55)], smooth);
    for (const e of [-0.2, 0.2]) add(cylZ(0.14, 0.04, 10), Hm.strap, body, [rx + 0.5, H + 0.13, sg * (W2 - 0.55) + e], smooth);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.1, 0.62, sg * innerHalf * 0.55], smooth);
  }
  add(chamferBox(0.05, 0.3, W2 * 0.9, 0.015), M.dark, body, [rx - 0.02, H - 0.62, 0]);
  for (let k = 0; k < 4; k++) add(chamferBox(0.03, 0.03, W2 * 0.86, 0.005), Hm.shade, body, [rx - 0.05, H - 0.74 + k * 0.08, 0]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.9 - 0.05, z * 0.86]), sc(TOP).map(([x, z]) => [x * 0.9 - 0.05, z * 0.86]), th - 0.01, th + 0.025), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.42, Math.min(tl, tw) * 0.44, 0.07, 12), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = (y) => tw * (0.5 - (0.17 * y) / th), tilt = Math.atan2(0.17 * tw, th);
  // nation cross on both sides
  for (const sg of [-1, 1]) {
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.06, th * 0.5, sg * (wallZ(th * 0.5) + 0.012)], smooth).rotation.x = -sg * tilt;
  }
  // commander's cupola (right rear): round drum ringed with glass blocks, hatch lid
  const cx = -tl * 0.16, cz = tw * 0.17, cr = 0.32;
  add(cylY(cr, cr + 0.03, 0.24, 12), Hm.paint, oscTop, [cx, th + 0.12, cz], smooth);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(chamferBox(0.05, 0.09, 0.16, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * (cr + 0.01), th + 0.15, cz + Math.sin(a) * (cr + 0.01)]).rotation.y = -a; }
  add(cylY(cr - 0.04, cr - 0.02, 0.06, 12), Hm.shade, oscTop, [cx, th + 0.27, cz], smooth);
  // gunner's main sight (left front): tall box with two glass faces and a visor
  const sx = tl * 0.12, sz = -tw * 0.24;
  add(chamferBox(0.16, 0.2, 0.16, 0.02), Hm.shade, oscTop, [sx, th + 0.1, sz]);
  add(chamferBox(0.36, 0.28, 0.4, 0.03), Hm.paint, oscTop, [sx, th + 0.32, sz]);
  add(chamferBox(0.03, 0.14, 0.3, 0.01), Hm.glass, oscTop, [sx + 0.19, th + 0.33, sz]);
  add(chamferBox(0.2, 0.1, 0.03, 0.01), Hm.glass, oscTop, [sx, th + 0.33, sz - 0.205]);
  add(chamferBox(0.4, 0.03, 0.44, 0.01), Hm.shade, oscTop, [sx + 0.02, th + 0.475, sz]);
  // small round periscope head beside it and a second sight box (right front)
  add(cylY(0.08, 0.1, 0.18, 8), Hm.shade, oscTop, [sx - 0.35, th + 0.09, sz + 0.05], smooth);
  add(cylX(0.08, 0.08, 0.14, 8), Hm.paint, oscTop, [sx - 0.33, th + 0.22, sz + 0.05], smooth);
  add(chamferBox(0.3, 0.2, 0.3, 0.03), Hm.paint, oscTop, [tl * 0.08, th + 0.1, tw * 0.16]);
  add(chamferBox(0.03, 0.1, 0.22, 0.01), Hm.glass, oscTop, [tl * 0.08 + 0.16, th + 0.12, tw * 0.16]);
  // loader's hatch (left rear)
  add(cylY(0.26, 0.28, 0.07, 10), Hm.shade, oscTop, [-tl * 0.22, th + 0.04, -tw * 0.17], smooth);
  add(chamferBox(0.1, 0.05, 0.32, 0.01), M.steel, oscTop, [-tl * 0.22, th + 0.09, -tw * 0.17]);
  // smoke dischargers: a 2 x 3 cluster on each side, aimed out and up; stowage box behind them
  for (const sg of [-1, 1]) {
    const zx = -tl * 0.2, zz = sg * (wallZ(th * 0.6) + 0.12);
    add(chamferBox(0.5, 0.26, 0.1, 0.02), Hm.shade, oscTop, [zx, th * 0.6, zz - sg * 0.06]);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const t = add(cylY(0.065, 0.065, 0.22, 8), M.dark, oscTop, [zx - 0.15 + i * 0.15, th * 0.48 + j * 0.15, zz + sg * 0.04], smooth);
      t.rotation.set(sg * 1.1, 0, -0.35);
      add(cylY(0.072, 0.072, 0.03, 8), Hm.shade, oscTop, [zx - 0.15 + i * 0.15 + 0.03, th * 0.48 + j * 0.15 + 0.04, zz + sg * 0.13], smooth).rotation.set(sg * 1.1, 0, -0.35);
    }
    add(chamferBox(0.55, th * 0.6, 0.3, 0.04), Hm.canvas, oscTop, [-tl * 0.4, th * 0.5, sg * (wallZ(th * 0.5) + 0.12)]);
    add(chamferBox(0.04, th * 0.62, 0.32, 0.01), Hm.strap, oscTop, [-tl * 0.4, th * 0.5, sg * (wallZ(th * 0.5) + 0.12)]);
  }
  // rear bustle rack and two antennas
  add(chamferBox(0.34, th * 0.5, tw * 0.62, 0.03), Hm.shade, oscTop, [-tl * 0.5 - 0.1, th * 0.42, 0]);
  add(chamferBox(0.05, 0.05, tw * 0.7, 0.012), M.steel, oscTop, [-tl * 0.5 - 0.3, th * 0.66, 0]);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.4, az = sg * tw * 0.3;
    add(cylY(0.06, 0.08, 0.12, 6), M.dark, oscTop, [ax, th + 0.06, az], smooth);
    add(cylY(0.014, 0.022, sg < 0 ? 2.2 : 1.7, 4), M.dark, oscTop, [ax, th + 0.12 + (sg < 0 ? 1.1 : 0.85), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // narrow box mantlet with a gun collar
  add(chamferBox(0.46, d.th * 0.66, d.tw * 0.3, 0.06), Hm.paint, turret, [tf, y, 0]);
  add(cylX(gr * 2.2, gr * 2.3, 0.3, 10), Hm.shade, turret, [tf + 0.32, y, 0], smooth);
  // thermal sleeve in sections with clamps, fume extractor, slimmer muzzle end
  add(cylX(gr * 1.5, gr * 1.55, gl * 0.34, 10), Hm.paint, barrel, [gl * 0.17 + 0.3, ay, 0], smooth);
  add(cylX(gr * 1.95, gr * 1.95, gl * 0.14, 10), Hm.paint, barrel, [gl * 0.52, ay, 0], smooth);             // fume extractor
  add(cylX(gr * 1.3, gr * 1.35, gl * 0.4, 10), Hm.paint, barrel, [gl * 0.79, ay, 0], smooth);
  for (const xx of [0.38, 0.45, 0.62, 0.72, 0.86]) add(cylX(gr * (xx < 0.5 ? 1.62 : 1.42), gr * (xx < 0.5 ? 1.62 : 1.42), 0.04, 10), Hm.shade, barrel, [gl * xx, ay, 0], smooth);
  // box muzzle brake with two side ports and an open front
  const bL = gr * 4, bx = gl - bL / 2 + 0.1;
  add(chamferBox(bL, gr * 3, gr * 3.4, 0.03), Hm.paint, barrel, [bx, ay, 0]);
  add(chamferBox(0.03, gr * 1.9, gr * 2.4, 0.005), M.dark, barrel, [bx + bL / 2 + 0.002, ay, 0]);
  for (const sg of [-1, 1]) for (const k of [-1, 1]) add(chamferBox(bL * 0.3, gr * 1.8, 0.03, 0.005), M.dark, barrel, [bx + k * bL * 0.22, ay, sg * gr * 1.71]);
  return gl + 0.13;
}
