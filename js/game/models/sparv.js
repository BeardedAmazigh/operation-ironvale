/**
 * Sparv, the Swedish light tank: its own model, built to the concept art (an original design, in-game name kept).
 * A long, low hull on six road wheels with a raised idler and sprocket: a long shallow glacis over a short lower
 * plate, headlight boxes on the front corners, D-ring shackles, vertical side walls over the tracks with a louvred
 * grille and a long stowage panel on each side, a strapped bag and cleaning rods on the left, a big louvred engine
 * deck, tail lights and tow shackles on the rear. A compact wedge turret: a front sloped back with angled cheeks round
 * a recessed mantlet, strapped stowage boxes on the rear of its sides, a rail basket behind it, a commander's sight
 * with two windows, a remote weapon station with twin sensor heads and a machine gun, a small rear sight and two
 * antennas. A long 90 mm gun with a thick sleeve, a stepped tube and a two-slot brake. Swedish camouflage, the flag
 * on the turret sides.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';
import { flagMaterial } from './varg.js';

/** Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order: angled cheeks, a wedge front. */
export const BOTTOM = [[-0.5, -0.44], [0.25, -0.5], [0.5, -0.2], [0.5, 0.2], [0.25, 0.5], [-0.5, 0.44]];
export const TOP = [[-0.48, -0.41], [0.19, -0.45], [0.38, -0.17], [0.38, 0.17], [0.19, 0.45], [-0.48, 0.41]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a6945b', { camo: ['#6f7249', '#5a4b37', 1.0] }),
    shade: paperMaterial('#736b48'),
    wheel: paperMaterial('#7f7852'),
    trackPlain: paperMaterial('#5a4636'),
    strap: paperMaterial('#4d4632'),
    canvas: paperMaterial('#a8995e'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    flag: flagMaterial(),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);
const bolt = (add, mat, parent, p, s = 0.03) => add(chamferBox(s, s, s, 0.006), mat, parent, p);

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, vertical side walls over the tracks, a chamfered deck edge. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.38], [iz, 0.38], [iz, ft], [W2 + 0.02, ft], [W2 + 0.02, H - 0.08], [W2 - 0.06, H], [0.5, H]];
}

/** A long shallow glacis (about 14°) from a low nose, a short lower plate, a near-vertical rear. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.85, runG: 1.3, lfpRun: 0.35, rearTopRun: 0.15, rearTopDrop: 0.05, rearBotRun: 0.35, rearBotRise: 0.3, belly: 0.38 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, x1 = L / 2, x0 = -L / 2, xg = x1 - runG;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  const tilt = (m) => { m.rotation.z = -gA; return m; };
  const wy = (ft + H) / 2, zs = W2 + 0.03;   // the side wall's middle height, its face
  for (const sg of [-1, 1]) {
    // side walls: a louvred grille in the middle, a long stowage panel behind it, a seam and bolts on the front plate
    const gx = -0.25;
    add(chamferBox(0.8, 0.27, 0.04, 0.01), Hm.shade, body, [gx, wy + 0.02, sg * zs]);
    for (let k = 0; k < 6; k++) add(chamferBox(0.72, 0.022, 0.03, 0.004), M.dark, body, [gx, wy - 0.08 + k * 0.04, sg * (zs + 0.02)]);
    add(chamferBox(1.25, 0.28, 0.08, 0.02), Hm.paint, body, [x0 + 1.35, wy + 0.02, sg * (zs + 0.02)]);
    for (const e of [-0.5, 0, 0.5]) add(chamferBox(0.03, 0.29, 0.09, 0.004), Hm.shade, body, [x0 + 1.35 + e * 1.25, wy + 0.02, sg * (zs + 0.025)]);
    add(chamferBox(0.03, H - ft - 0.06, 0.02, 0.005), Hm.shade, body, [0.75, wy, sg * (zs + 0.005)]);
    for (const e of [0.95, 1.25, 1.55]) bolt(add, Hm.shade, body, [e, H - 0.08, sg * (zs + 0.01)]);
    // a skirt lip along the bottom of the wall, front mudguards sloping down over the idler, a rear mud flap
    add(chamferBox(L - 1.0, 0.05, 0.08, 0.01), Hm.shade, body, [-0.25, ft + 0.02, sg * (zs + 0.01)]);
    const mg = add(chamferBox(0.6, 0.05, d.trackW + 0.06, 0.015), Hm.paint, rg, [x1 - 0.32, ft - 0.08, sg * (W2 - d.trackW / 2 + 0.02)]); mg.rotation.z = -0.3;
    add(chamferBox(0.05, 0.26, d.trackW + 0.06, 0.015), Hm.paint, rg, [x0 + 0.05, ft - 0.12, sg * (W2 - d.trackW / 2 + 0.02)]);
    // front corners: headlight boxes, a small marker light on the side
    const lx = x1 - 0.32, lz = sg * (W2 - 0.24), ly = yTop(lx) + 0.12;
    add(chamferBox(0.34, 0.22, 0.4, 0.04), Hm.paint, body, [lx, ly, lz]);
    add(chamferBox(0.04, 0.14, 0.3, 0.012), Hm.lamp, body, [lx + 0.175, ly + 0.01, lz]);
    add(chamferBox(0.07, 0.04, 0.38, 0.01), Hm.shade, body, [lx + 0.16, ly + 0.11, lz]);
    add(chamferBox(0.08, 0.06, 0.03, 0.008), Hm.tail, body, [lx - 0.05, ly - 0.03, lz + sg * 0.21]);
    // D-ring shackles on the lower plate
    const dz = sg * 0.55, dy = noseY - 0.2;
    add(chamferBox(0.1, 0.12, 0.18, 0.02), M.steel, body, [x1 - 0.05, dy + 0.06, dz]);
    add(new THREE.TorusGeometry(0.09, 0.028, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.02, dy - 0.07, dz], smooth).rotation.z = 0.35;
  }
  // left side: a strapped bag and two cleaning rods in brackets
  { const z = -(zs + 0.08);
    add(chamferBox(0.75, 0.24, 0.14, 0.06), Hm.canvas, body, [0.95, wy + 0.01, z]);
    for (const e of [-0.25, 0.25]) add(chamferBox(0.04, 0.26, 0.16, 0.006), Hm.strap, body, [0.95 + e, wy + 0.01, z]);
    add(chamferBox(0.85, 0.3, 0.03, 0.01), M.dark, body, [0.95, wy + 0.01, -(zs + 0.005)]);
    for (const y of [wy + 0.07, wy - 0.05]) add(cylX(0.025, 0.025, 0.95, 6), M.steel, body, [0.22, y, -(zs + 0.05)], smooth);
    for (const e of [-0.35, 0.35]) add(chamferBox(0.04, 0.2, 0.06, 0.008), M.dark, body, [0.22 + e, wy + 0.01, -(zs + 0.035)]);
    for (const y of [wy + 0.07, wy - 0.05]) add(cylX(0.04, 0.04, 0.06, 8), M.dark, body, [0.72, y, -(zs + 0.05)], smooth); }
  // glacis: a raised plate edge, the driver's hatch with periscopes, small fittings
  tilt(add(chamferBox(0.06, 0.04, W2 * 2 - 1.1, 0.01), Hm.shade, body, onG(xg + runG * 0.45, 0, 0.02)));
  { const hx = xg + 0.3, hz = -0.45;
    tilt(add(chamferBox(0.45, 0.06, 0.48, 0.02), Hm.paint, body, onG(hx, hz, 0.03)));
    for (const e of [-0.13, 0, 0.13]) {
      add(chamferBox(0.1, 0.08, 0.1, 0.015), Hm.shade, body, onG(hx + 0.28, hz + e, 0.06));
      tilt(add(chamferBox(0.02, 0.05, 0.08, 0.005), Hm.glass, body, onG(hx + 0.335, hz + e, 0.07)));
    }
    for (const sg of [-1, 1]) tilt(add(chamferBox(0.2, 0.06, 0.12, 0.015), Hm.shade, body, onG(x1 - 0.55, sg * 0.3, 0.03)));
    tilt(add(chamferBox(0.25, 0.1, 0.2, 0.02), Hm.paint, body, onG(xg + 0.4, 0.5, 0.05))); }
  // engine deck: a big louvred grille, small boxes and lifting eyes on the corners
  { const ex = x0 + 0.75;
    add(chamferBox(1.0, 0.05, 1.3, 0.02), Hm.shade, body, [ex, H + 0.02, 0]);
    add(chamferBox(0.9, 0.03, 1.18, 0.01), M.dark, body, [ex, H + 0.04, 0]);
    for (let k = 0; k < 9; k++) add(chamferBox(0.05, 0.035, 1.16, 0.008), Hm.shade, body, [ex - 0.4 + k * 0.1, H + 0.055, 0]).rotation.z = 0.35;
    for (const sg of [-1, 1]) {
      add(chamferBox(0.45, 0.14, 0.3, 0.03), Hm.paint, body, [ex + 0.1, H + 0.07, sg * (W2 - 0.3)]);
      add(new THREE.TorusGeometry(0.06, 0.02, 4, 8), M.steel, body, [x0 + 0.15, H + 0.03, sg * (W2 - 0.12)], smooth);
    } }
  // rear plate: tail lights on the corners, tow shackles on brackets, a tow hook in the middle
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.18, 0.4, 0.03), M.dark, body, [x0 - 0.02, H - 0.2, sg * (W2 - 0.3)]);
    add(chamferBox(0.04, 0.13, 0.32, 0.012), Hm.tail, body, [x0 - 0.065, H - 0.2, sg * (W2 - 0.3)]);
    add(chamferBox(0.08, 0.18, 0.08, 0.015), M.steel, body, [x0 - 0.04, H - 0.48, sg * 0.6]);
    add(new THREE.TorusGeometry(0.08, 0.025, 5, 10).rotateY(Math.PI / 2), M.steel, body, [x0 - 0.06, H - 0.62, sg * 0.6], smooth);
  }
  add(chamferBox(0.1, 0.12, 0.14, 0.02), M.steel, body, [x0 - 0.04, 0.55, 0]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, g);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.96, z * 0.93]), sc(TOP).map(([x, z]) => [x * 0.96, z * 0.93]), th - 0.01, th + 0.025), Hm.paint, g);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.06, 14), Hm.shade, g, [0, 0.03, 0], smooth);
  const sideZ = (x, y) => { const f = y / th, zb = 0.44 + (0.5 - 0.44) * Math.min(1, Math.max(0, (x / tl + 0.5) / 0.75)), zt = 0.41 + (0.45 - 0.41) * Math.min(1, Math.max(0, (x / tl + 0.48) / 0.67)); return (zb + (zt - zb) * f) * tw; };
  for (const sg of [-1, 1]) {
    // the flag just behind the cheek, strapped stowage boxes on the rear of the side wall
    const fx = tl * 0.12, fy = th * 0.52, h = th * 0.44, p = new THREE.PlaneGeometry(h * 1.6, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, Hm.flag, g, [fx, fy, sg * (sideZ(fx, fy) + 0.012)], { lines: false }).rotation.x = -sg * Math.atan2(0.05 * tw, th);
    const bx = -tl * 0.2, bl = tl * 0.42, bz = sg * (sideZ(bx, th * 0.55) + 0.12);
    add(chamferBox(bl, th * 0.5, 0.24, 0.04), Hm.paint, g, [bx, th * 0.55, bz]);
    for (const e of [-0.3, 0, 0.3]) add(chamferBox(0.04, th * 0.52, 0.26, 0.006), Hm.strap, g, [bx + e * bl, th * 0.55, bz]);
    add(chamferBox(0.06, 0.05, 0.03, 0.008), M.steel, g, [bx + bl * 0.45, th * 0.6, bz + sg * 0.13]);
    // bolts along the cheek
    for (const fy2 of [0.25, 0.7]) bolt(add, Hm.shade, g, [tl * 0.36, th * fy2, sg * tw * 0.36]);
  }
  const ry = th + 0.01;
  // commander's sight (left front): a box with two windows
  { const sx = tl * 0.08, sz = -tw * 0.24;
    add(chamferBox(0.36, 0.16, 0.42, 0.03), Hm.paint, g, [sx, ry + 0.08, sz]);
    for (const e of [-0.09, 0.09]) add(chamferBox(0.03, 0.09, 0.14, 0.01), Hm.glass, g, [sx + 0.185, ry + 0.09, sz + e]);
    add(chamferBox(0.4, 0.03, 0.46, 0.008), Hm.shade, g, [sx, ry + 0.17, sz]); }
  // remote weapon station: a ring, a post, a cradle with twin sensor heads, a machine gun on the left
  { const wx = -tl * 0.1, wz = tw * 0.06;
    add(cylY(0.22, 0.25, 0.07, 12), Hm.shade, g, [wx, ry + 0.03, wz], smooth);
    add(cylY(0.07, 0.09, 0.26, 8), M.dark, g, [wx, ry + 0.18, wz], smooth);
    add(chamferBox(0.26, 0.12, 0.5, 0.02), Hm.shade, g, [wx, ry + 0.33, wz]);
    for (const e of [-0.15, 0.15]) {
      add(chamferBox(0.28, 0.24, 0.24, 0.035), Hm.paint, g, [wx + 0.02, ry + 0.5, wz + e]);
      add(cylX(0.07, 0.07, 0.03, 12), Hm.glass, g, [wx + 0.16, ry + 0.5, wz + e], smooth);
    }
    add(chamferBox(0.3, 0.1, 0.1, 0.015), M.dark, g, [wx + 0.05, ry + 0.48, wz - 0.34]);
    add(cylX(0.022, 0.026, 0.6, 6), M.dark, g, [wx + 0.48, ry + 0.49, wz - 0.34], smooth); }
  // a small sight on the right rear, a hatch, lifting eyes, two antennas
  { const px = -tl * 0.3, pz = tw * 0.3;
    add(chamferBox(0.22, 0.14, 0.2, 0.03), Hm.paint, g, [px, ry + 0.07, pz]);
    add(cylY(0.06, 0.06, 0.08, 8), Hm.shade, g, [px, ry + 0.18, pz], smooth); }
  add(cylY(0.22, 0.24, 0.04, 14), Hm.shade, g, [-tl * 0.12, ry, -tw * 0.22], smooth);
  for (const sg of [-1, 1]) {
    add(new THREE.TorusGeometry(0.05, 0.016, 4, 8), M.steel, g, [tl * 0.24, ry + 0.02, sg * tw * 0.32], smooth);
    const ax = -tl * 0.42, az = sg * tw * 0.3;
    add(cylY(0.05, 0.07, 0.12, 6), M.dark, g, [ax, ry + 0.05, az], smooth);
    add(cylY(0.013, 0.02, 2.0, 4), M.dark, g, [ax, ry + 1.05, az], smooth);
  }
  // the rail basket behind the turret
  { const x0 = -tl * 0.5 + 0.02, bl = 0.62, bw = tw * 0.82, y0 = th * 0.3, y1 = th + 0.12;
    add(chamferBox(bl, 0.04, bw, 0.01), M.dark, g, [x0 - bl / 2, y0, 0]);
    for (const y of [y0 + (y1 - y0) * 0.5, y1]) {
      add(chamferBox(0.035, 0.035, bw, 0.006), Hm.shade, g, [x0 - bl, y, 0]);
      for (const sg of [-1, 1]) add(chamferBox(bl, 0.035, 0.035, 0.006), Hm.shade, g, [x0 - bl / 2, y, sg * bw / 2]);
    }
    for (const e of [-0.5, -0.17, 0.17, 0.5]) add(chamferBox(0.03, y1 - y0, 0.03, 0.006), Hm.shade, g, [x0 - bl, (y0 + y1) / 2, e * bw]);
    for (const sg of [-1, 1]) for (const f of [0.5, 1]) add(chamferBox(0.03, y1 - y0, 0.03, 0.006), Hm.shade, g, [x0 - bl * f + (f === 0.5 ? 0 : 0), (y0 + y1) / 2, sg * bw / 2]);
    add(chamferBox(bl * 0.8, 0.14, bw * 0.7, 0.04), Hm.canvas, g, [x0 - bl / 2, y0 + 0.09, 0]); }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, ay } = C;
  const tl = d.tl, th = d.th, fB = BOTTOM[2][0] * tl, fT = TOP[2][0] * tl, faceX = (y) => fB + (fT - fB) * (y / th);
  const y = th * (d.gunH ?? 0.45);
  // a dark recess in the front plate holding a box mantlet, a gun collar, a coaxial port
  const mw = d.tw * 0.28, y0 = 0.05, y1 = th - 0.05;
  const rect = (yy, out, back) => { const f = faceX(yy) + out; return [[f - back, -mw / 2], [f, -mw / 2], [f, mw / 2], [f - back, mw / 2]]; };
  add(loft(rect(y0, 0.015, 0.2), rect(y1, 0.015, 0.2), y0, y1), M.dark, turret);
  const mh = th * 0.62, m0 = y - mh / 2, m1 = y + mh / 2, mw2 = mw * 0.8;
  const rect2 = (yy) => { const f = faceX(yy) + 0.09; return [[f - 0.35, -mw2 / 2], [f, -mw2 / 2], [f, mw2 / 2], [f - 0.35, mw2 / 2]]; };
  add(loft(rect2(m0), rect2(m1), m0, m1), Hm.paint, turret);
  add(cylX(gr * 1.7, gr * 1.85, 0.14, 14), Hm.shade, turret, [faceX(y) + 0.14, y, 0], smooth);
  add(cylX(0.035, 0.035, 0.08, 6), M.dark, turret, [faceX(y + mh * 0.3) + 0.09, y + mh * 0.3, mw2 * 0.3], smooth);
  // barrel: a thick sleeve, a step down, a mid section, the thin tube, a cylindrical brake with two slots a side
  const s0 = faceX(y) + 0.2 - (BOTTOM[2][0] * tl + (d.gunX ?? 0.1)), sl = 0.8;
  add(cylX(gr * 1.25, gr * 1.3, sl, 12), Hm.paint, barrel, [s0 + sl / 2, ay, 0], smooth);
  add(cylX(gr * 1.38, gr * 1.38, 0.04, 12), Hm.shade, barrel, [s0 + 0.06, ay, 0], smooth);
  add(cylX(gr * 0.78, gr * 1.25, 0.1, 12), Hm.paint, barrel, [s0 + sl + 0.05, ay, 0], smooth);
  const m0b = s0 + sl + 0.1, bL = 0.36, tEnd = gl - bL + 0.04, mEnd = m0b + (tEnd - m0b) * 0.42;
  add(cylX(gr * 0.72, gr * 0.78, mEnd - m0b, 12), Hm.paint, barrel, [(m0b + mEnd) / 2, ay, 0], smooth);
  add(cylX(gr * 0.58, gr * 0.72, 0.06, 12), Hm.shade, barrel, [mEnd + 0.03, ay, 0], smooth);
  add(cylX(gr * 0.58, gr * 0.58, tEnd - mEnd - 0.06, 12), Hm.paint, barrel, [(mEnd + 0.06 + tEnd) / 2, ay, 0], smooth);
  const bx = tEnd + bL / 2;
  add(cylX(gr * 0.92, gr * 0.92, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.55, gr * 0.55, 0.02, 12), M.dark, barrel, [bx + bL / 2 + 0.005, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(bL * 0.24, gr * 0.9, gr * 0.5, 0.008), M.dark, barrel, [tEnd + bL * (0.32 + k * 0.36), ay, sg * gr * 0.7]);
  return gl + 0.05;
}
