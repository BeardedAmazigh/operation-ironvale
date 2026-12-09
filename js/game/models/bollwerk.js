/**
 * Bollwerk, the German heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * A Maus-sized super-heavy: towering box hull with armoured side skirts down over the wheels (ten road wheels below),
 * big D-ring shackles and corner headlights, periscopes on the hull roof, tool racks on the skirts, a large grilled
 * engine deck, muffler and tail lights. Huge box turret with sloped walls, a stepped front block round the mantlet,
 * a two-tier round cupola ringed with glass, a raised sight, a pistol port, canvas rolls and two antennas; long gun
 * with an octagonal slotted muzzle brake. Grey-tan with diagonal brown bands.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';

export const BOTTOM = [[-0.5, -0.42], [-0.44, -0.5], [0.3, -0.5], [0.5, -0.38], [0.5, 0.38], [0.3, 0.5], [-0.44, 0.5], [-0.5, 0.42]];
export const TOP = [[-0.47, -0.36], [-0.42, -0.43], [0.27, -0.43], [0.42, -0.32], [0.42, 0.32], [0.27, 0.43], [-0.42, 0.43], [-0.47, 0.36]];
/** The skirts and the tall hull cover the fenders: buildModel skips its fender toolbox and lamps. */
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a6957f', { camo: ['#b9a98f', '#70604f', 0.9, 'stripes'] }),
    shade: paperMaterial('#6f6356'),
    wheel: paperMaterial('#a99a82'),
    trackPlain: paperMaterial('#4a443e'),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

export function hull(C) {
  const { add, smooth, M, HM: Hm, d, L, H, hz, innerHalf, noseY, glacisA, onGlacis, body, rg, tx0, tx1, R } = C;
  // armoured side skirts: bolted panels from the sprocket to the idler, an angled nose piece, a sloped strip up to the hull
  const sz = d.W / 2 + 0.05, sTop = 1.5, sBot = 0.56, sx0 = tx0 - R * 0.55, sx1 = tx1 + R * 0.2, n = 6, sl = (sx1 - sx0) / n;
  for (const sg of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const x = sx0 + sl * (k + 0.5);
      add(chamferBox(sl - 0.03, sTop - sBot, 0.12, 0.035), Hm.paint, rg, [x, (sTop + sBot) / 2, sg * sz]);
      for (const y of [sBot + 0.1, sTop - 0.1]) for (const e of [-0.35, 0.35]) add(cylZ(0.04, 0.04, 6), Hm.shade, rg, [x + e * sl, y, sg * (sz + 0.06)], smooth);
    }
    // front panel: its lower front corner cut back along the track's rise to the idler
    const fs = new THREE.Shape(), fx0 = sx1 + 0.01, fx1 = tx1 + R * 1.05;
    fs.moveTo(fx0, sBot + 0.03); fs.lineTo(fx1 - 0.55, sBot + 0.03); fs.lineTo(fx1, sBot + 0.5); fs.lineTo(fx1, sTop - 0.03); fs.lineTo(fx0, sTop - 0.03); fs.closePath();
    const fg = new THREE.ExtrudeGeometry(fs, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 });
    fg.translate(0, 0, -0.03);
    add(fg, Hm.paint, rg, [0, 0, sg * sz]);
    const strip = add(chamferBox(sx1 - sx0 + 0.5, 0.2, 0.26, 0.03), Hm.paint, rg, [(sx0 + sx1) / 2 + 0.2, sTop + 0.06, sg * (sz - 0.1)]);
    strip.rotation.x = sg * 0.55;
    // tool racks on the skirts: tow bars and tubes in clamps
    for (const [x0, nT, len] of [[-0.3, 2, 1.3], [-2.1, 3, 1.1]]) {
      for (let i = 0; i < nT; i++) add(cylX(0.055, 0.055, len, 8), Hm.shade, rg, [x0, 0.98 + i * 0.13, sg * (sz + 0.13)], smooth);
      for (const e of [-len * 0.38, len * 0.38]) add(chamferBox(0.08, 0.16 + nT * 0.13, 0.1, 0.015), M.dark, rg, [x0 + e, 0.98 + (nT - 1) * 0.065, sg * (sz + 0.09)]);
    }
  }
  // giant D-ring shackles on the lower front plate
  const lx = L / 2 - 0.27, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.2, 0.26, 0.3, 0.03), M.steel, body, [lx + 0.04, ly + 0.12, sg * innerHalf * 0.7]);
    add(new THREE.TorusGeometry(0.19, 0.055, 6, 12).rotateY(Math.PI / 2), M.steel, body, [lx + 0.2, ly - 0.1, sg * innerHalf * 0.7], smooth).rotation.z = 0.45;
  }
  // headlights in square housings on the glacis corners
  for (const sg of [-1, 1]) {
    const at = onGlacis(0.78, sg * (hz - 0.45), 0.16);
    add(chamferBox(0.34, 0.32, 0.38, 0.04), Hm.shade, body, at).rotation.z = -glacisA;
    const lp = onGlacis(0.78, sg * (hz - 0.45), 0.34);
    add(cylX(0.12, 0.12, 0.04, 10), M.glass, body, [lp[0] + 0.02, lp[1], lp[2]], { lines: false, strokes: false });
  }
  // periscopes along the front of the hull roof, and a small light
  const px = L / 2 - (H - noseY) / Math.tan(glacisA) - 0.3;
  for (const z of [-hz * 0.62, -hz * 0.15, hz * 0.62]) {
    add(chamferBox(0.3, 0.16, 0.42, 0.03), Hm.shade, body, [px, H + 0.08, z]);
    add(chamferBox(0.04, 0.08, 0.3, 0.01), Hm.glass, body, [px + 0.16, H + 0.09, z]);
  }
  add(chamferBox(0.14, 0.1, 0.2, 0.02), M.glass, body, [px - 0.4, H + 0.05, hz * 0.25], { lines: false, strokes: false });
  // engine deck: two big louvred grilles and a pair of intake covers
  const gx = -L / 2 + 1.05;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.35, 0.12, 1.15, 0.035), Hm.shade, body, [gx, H + 0.03, sg * hz * 0.42]);
    add(chamferBox(1.2, 0.04, 1.0, 0.01), M.dark, body, [gx, H + 0.08, sg * hz * 0.42]);
    for (let k = 0; k < 11; k++) add(chamferBox(0.07, 0.04, 0.98, 0.01), Hm.shade, body, [gx - 0.55 + k * 0.11, H + 0.1, sg * hz * 0.42]).rotation.z = 0.35;
    add(chamferBox(0.6, 0.14, 0.5, 0.03), Hm.paint, body, [gx + 1.15, H + 0.05, sg * hz * 0.55]);
  }
  // rear plate: muffler on brackets, tail lights, shackles, a louvred panel
  const mx = -L / 2 - 0.18, my = H - 0.95;
  add(cylZ(0.17, hz * 0.85, 10), Hm.canvas, body, [mx, my, 0], smooth);
  for (const sg of [-1, 1]) {
    add(cylZ(0.185, 0.07, 10), Hm.shade, body, [mx, my, sg * hz * 0.425], smooth);
    add(chamferBox(0.24, 0.08, 0.1, 0.015), M.steel, body, [mx + 0.1, my, sg * hz * 0.25]);
    add(chamferBox(0.1, 0.24, 0.36, 0.02), M.dark, body, [-L / 2 - 0.02, H - 0.52, sg * (hz - 0.32)]);
    add(chamferBox(0.04, 0.17, 0.28, 0.015), Hm.tail, body, [-L / 2 - 0.08, H - 0.52, sg * (hz - 0.32)]);
    add(new THREE.TorusGeometry(0.13, 0.04, 5, 10).rotateY(Math.PI / 2), M.steel, body, [-L / 2 - 0.12, 0.7, sg * innerHalf * 0.6], smooth);
  }
  for (let k = 0; k < 4; k++) add(chamferBox(0.03, 0.04, hz * 0.7, 0.005), M.dark, body, [-L / 2 - 0.02, H - 0.6 + k * 0.07, 0]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.92 - 0.05, z * 0.88]), sc(TOP).map(([x, z]) => [x * 0.92 - 0.05, z * 0.88]), th - 0.01, th + 0.03), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.42, Math.min(tl, tw) * 0.44, 0.08, 14), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const wallZ = (y) => tw * (0.5 - (0.07 * y) / th), tilt = Math.atan2(0.07 * tw, th);
  // stepped front block round the mantlet
  const fx = tl * 0.5;
  add(chamferBox(0.55, th * 0.82, tw * 0.6, 0.07), Hm.paint, oscTop, [fx - 0.12, th * 0.45, 0]);
  // nation cross, pistol port
  for (const sg of [-1, 1]) {
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.02, th * 0.55, sg * (wallZ(th * 0.55) + 0.012)], smooth).rotation.x = -sg * tilt;
    add(cylZ(0.11, 0.06, 10), Hm.shade, oscTop, [tl * 0.2, th * 0.33, sg * (wallZ(th * 0.33) + 0.02)], smooth);
    add(cylZ(0.05, 0.08, 8), M.dark, oscTop, [tl * 0.2, th * 0.33, sg * (wallZ(th * 0.33) + 0.03)], smooth);
  }
  // two-tier commander's cupola ringed with glass
  const cx = -tl * 0.1, cz = tw * 0.06;
  add(cylY(0.62, 0.66, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.06, cz], smooth);
  add(cylY(0.44, 0.47, 0.28, 14), Hm.paint, oscTop, [cx, th + 0.25, cz], smooth);
  for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; add(chamferBox(0.05, 0.1, 0.2, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.46, th + 0.27, cz + Math.sin(a) * 0.46]).rotation.y = -a; }
  add(cylY(0.4, 0.42, 0.06, 14), Hm.shade, oscTop, [cx, th + 0.42, cz], smooth);
  // raised gunner's sight (left front) and a periscope (right front)
  const sx = tl * 0.24, ssz = -tw * 0.3;
  add(chamferBox(0.2, 0.22, 0.2, 0.02), Hm.shade, oscTop, [sx, th + 0.11, ssz]);
  add(chamferBox(0.42, 0.3, 0.46, 0.04), Hm.paint, oscTop, [sx, th + 0.36, ssz]);
  add(chamferBox(0.03, 0.15, 0.34, 0.01), Hm.glass, oscTop, [sx + 0.22, th + 0.37, ssz]);
  add(chamferBox(0.46, 0.035, 0.5, 0.01), Hm.shade, oscTop, [sx + 0.02, th + 0.525, ssz]);
  add(chamferBox(0.3, 0.16, 0.36, 0.03), Hm.shade, oscTop, [sx, th + 0.08, tw * 0.3]);
  add(chamferBox(0.03, 0.08, 0.26, 0.01), Hm.glass, oscTop, [sx + 0.16, th + 0.09, tw * 0.3]);
  // loader's hatch and vent
  add(cylY(0.3, 0.32, 0.08, 12), Hm.shade, oscTop, [-tl * 0.3, th + 0.04, -tw * 0.22], smooth);
  add(chamferBox(0.12, 0.06, 0.38, 0.01), M.steel, oscTop, [-tl * 0.3, th + 0.1, -tw * 0.22]);
  add(cylY(0.1, 0.12, 0.12, 8), M.dark, oscTop, [tl * 0.05, th + 0.06, tw * 0.2], smooth);
  // canvas rolls and a bag strapped to the rear of the left side; a stowage box on the right
  const rz = -(wallZ(th * 0.5) + 0.16);
  for (const [yy, ox] of [[th * 0.35, 0], [th * 0.35, 0.95], [th * 0.68, 0.45]]) {
    add(cylX(0.16, 0.16, 0.85, 8), Hm.canvas, oscTop, [-tl * 0.32 + ox - 0.45, yy, rz], smooth);
    for (const e of [-0.25, 0.25]) add(cylX(0.17, 0.17, 0.05, 8), Hm.strap, oscTop, [-tl * 0.32 + ox - 0.45 + e, yy, rz], smooth);
  }
  add(chamferBox(0.9, th * 0.55, 0.32, 0.05), Hm.canvas, oscTop, [-tl * 0.33, th * 0.5, wallZ(th * 0.5) + 0.16]);
  // rear rack and two antennas
  add(chamferBox(0.4, th * 0.45, tw * 0.6, 0.04), Hm.shade, oscTop, [-tl * 0.5 - 0.12, th * 0.42, 0]);
  add(chamferBox(0.06, 0.06, tw * 0.68, 0.015), M.steel, oscTop, [-tl * 0.5 - 0.34, th * 0.64, 0]);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.42, az = sg * tw * 0.32;
    add(cylY(0.07, 0.09, 0.14, 6), M.dark, oscTop, [ax, th + 0.07, az], smooth);
    add(cylY(0.016, 0.026, sg < 0 ? 2.4 : 1.9, 4), M.dark, oscTop, [ax, th + 0.14 + (sg < 0 ? 1.2 : 0.95), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // mantlet: rounded block with a heavy gun collar
  add(chamferBox(0.5, d.th * 0.62, d.tw * 0.34, 0.09), Hm.paint, turret, [tf + 0.12, y, 0]);
  add(cylX(gr * 2.4, gr * 2.6, 0.4, 12), Hm.shade, turret, [tf + 0.5, y, 0], smooth);
  // barrel: thick base, long tapering tube, octagonal slotted muzzle brake with a dark bore
  add(cylX(gr * 1.5, gr * 1.6, gl * 0.3, 12), Hm.paint, barrel, [gl * 0.15 + 0.4, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.2, gl * 0.66, 12), Hm.paint, barrel, [gl * 0.65, ay, 0], smooth);
  add(cylX(gr * 1.35, gr * 1.35, 0.06, 12), Hm.shade, barrel, [gl * 0.46, ay, 0], smooth);
  const bL = gr * 4.2, bx = gl - bL / 2 + 0.15;
  add(cylX(gr * 1.75, gr * 1.75, bL, 8), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 8), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], smooth);
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.16, gr * 1.6, 0.04, 0.005), M.dark, barrel, [bx - bL * 0.28 + k * bL * 0.26, ay, sg * gr * 1.62]);
  return gl + 0.18;
}
