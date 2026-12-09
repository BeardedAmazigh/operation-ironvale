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

/** Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.38], [-0.42, -0.5], [0.16, -0.5], [0.5, -0.19], [0.5, 0.19], [0.16, 0.5], [-0.42, 0.5], [-0.5, 0.38]];
export const TOP = [[-0.47, -0.31], [-0.4, -0.4], [0.1, -0.4], [0.34, -0.14], [0.34, 0.14], [0.1, 0.4], [-0.4, 0.4], [-0.47, 0.31]];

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

export function hull(C) {
  const { add, smooth, M, HM: Hm, d, L, H, hz, innerHalf, noseY, glacisA, onGlacis, body, rg, trackTop, tx0, tx1, R } = C;
  const fw = d.trackW + 0.12, fz = (sg) => sg * (d.W / 2 - fw / 2 + 0.06);
  // D-ring shackles on brackets, lower front plate
  const lx = L / 2 - 0.27, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.14, 0.16, 0.22, 0.02), M.steel, body, [lx + 0.02, ly + 0.06, sg * innerHalf * 0.5]);
    add(new THREE.TorusGeometry(0.11, 0.032, 5, 10).rotateY(Math.PI / 2), M.steel, body, [lx + 0.13, ly - 0.06, sg * innerHalf * 0.5], smooth).rotation.z = 0.5;
  }
  // big angled front mudguards over the idlers, with a side cheek
  for (const sg of [-1, 1]) {
    const mg = add(chamferBox(0.7, 0.08, fw, 0.025), Hm.paint, rg, [tx1 + R * 0.72, trackTop - 0.1, fz(sg)]); mg.rotation.z = -0.55;
  }
  // square headlight guards round the lamps
  for (const sg of [-1, 1]) add(chamferBox(0.1, 0.38, 0.38, 0.02), M.dark, rg, [tx1 + R * 0.15 - 0.06, trackTop + 0.24, sg * (d.W / 2 - d.trackW * 0.55)]);
  // driver's periscopes
  { const gb = add(chamferBox(0.05, 0.08, 0.32, 0.01), Hm.glass, body, onGlacis(0.93, hz * 0.38, 0.115)); gb.rotation.z = -glacisA; }
  // stowage boxes along the fenders, and a tool rack with a tow bar on each hull side
  for (const sg of [-1, 1]) {
    for (const x of [L * 0.18, -L * 0.05]) add(chamferBox(0.7, 0.26, fw * 0.6, 0.03), Hm.shade, rg, [x, trackTop + 0.2, sg * (d.W / 2 - fw * 0.36 + 0.06)]);
    add(cylX(0.035, 0.035, 1.3, 6), M.steel, body, [L * 0.05, H - 0.2, sg * (hz + 0.05)], smooth);
    for (const ox of [-0.5, 0, 0.5]) add(chamferBox(0.06, 0.12, 0.08, 0.01), M.dark, body, [L * 0.05 + ox, H - 0.2, sg * (hz + 0.03)]);
    // louvres on the rear of the hull sides (engine air)
    for (let k = 0; k < 5; k++) add(chamferBox(0.05, (H - trackTop) * 0.55, 0.04, 0.01), M.dark, body, [-L / 2 + 0.55 + k * 0.13, (H + trackTop) / 2 + 0.02, sg * (hz + 0.012)]);
  }
  // engine deck: two louvred grilles, filler caps
  const gx = -L / 2 + 0.95;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.95, 0.1, 0.9, 0.03), Hm.shade, body, [gx, H + 0.03, sg * hz * 0.45]);
    add(chamferBox(0.8, 0.04, 0.74, 0.01), M.dark, body, [gx, H + 0.07, sg * hz * 0.45]);
    for (let k = 0; k < 8; k++) add(chamferBox(0.06, 0.04, 0.72, 0.01), Hm.shade, body, [gx - 0.35 + k * 0.1, H + 0.09, sg * hz * 0.45]).rotation.z = 0.35;
    add(cylY(0.08, 0.09, 0.07, 8), Hm.shade, body, [gx + 0.65, H + 0.03, sg * hz * 0.45], smooth);
  }
  // rear: big tail-light clusters, jerrycans on the rear fenders, exhaust grille, tow hooks
  for (const sg of [-1, 1]) {
    const tz = sg * (hz - 0.25);
    add(chamferBox(0.1, 0.22, 0.34, 0.02), M.dark, body, [-L / 2 + 0.02, H - 0.17, tz]);
    add(chamferBox(0.04, 0.15, 0.13, 0.01), Hm.tail, body, [-L / 2 - 0.035, H - 0.17, tz - sg * 0.07]);
    add(chamferBox(0.04, 0.15, 0.13, 0.01), Hm.amber, body, [-L / 2 - 0.035, H - 0.17, tz + sg * 0.07]);
    add(cylZ(0.13, 0.55, 10), Hm.canvas, body, [-L / 2 + 0.28, H + 0.13, sg * (hz - 0.42)], smooth);      // fuel cans lying on the rear deck
    for (const e of [-0.2, 0.2]) add(cylZ(0.14, 0.04, 10), Hm.strap, body, [-L / 2 + 0.28, H + 0.13, sg * (hz - 0.42) + e], smooth);
  }
  add(chamferBox(0.06, 0.3, hz * 0.9, 0.015), M.dark, body, [-L / 2 - 0.01, H - 0.55, 0]);
  for (let k = 0; k < 4; k++) add(chamferBox(0.03, 0.03, hz * 0.86, 0.005), Hm.shade, body, [-L / 2 - 0.045, H - 0.67 + k * 0.08, 0]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.9 - 0.05, z * 0.86]), sc(TOP).map(([x, z]) => [x * 0.9 - 0.05, z * 0.86]), th - 0.01, th + 0.025), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.42, Math.min(tl, tw) * 0.44, 0.07, 12), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = (y) => tw * (0.5 - (0.1 * y) / th), tilt = Math.atan2(0.1 * tw, th);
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
