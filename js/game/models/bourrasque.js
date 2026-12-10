/**
 * Bourrasque, the French medium tank: its own model, built to the concept art (an original design, in-game name kept).
 * A long hull on four big road wheels with a raised idler and sprocket and return rollers: a long, shallow glacis over
 * a steep lower plate, headlights in small cages on the front track guards, big D-ring shackles, low vertical side
 * walls with seams and a louvred grille at the back, a deck with two big louvred engine grilles, double tail lights
 * and hanging tow shackles on the rear. An oscillating turret set well back: a collar on the ring, and on it a long
 * upper turret that tilts with the gun, with vertical lower walls under a crease and upper walls sloping in, a wedge
 * nose round a big cylindrical gun collar, the autoloader's magazines in framed cradles on the bustle sides, a
 * glass-ringed commander's cupola, a remote weapon station with a round optic and a machine gun, a sight box, a hatch
 * plate and two antennas. A long gun with a slotted brake. Olive, tan and grey camouflage, French roundels.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

// the outlines are drawn in metres for the turret this model is built for (tl 3.24, tw 2.1) and stored as fractions
const TL = 3.24, TW = 2.1, fr = (P) => P.map(([x, z]) => [+(x / TL).toFixed(4), +(z / TW).toFixed(4)]);
/** Upper turret outline at the collar (also the crease: the lower walls are vertical) and at the roof; the pivot at 0. */
export const BOTTOM = fr([[-1.96, -0.86], [-0.9, -0.95], [0.55, -0.95], [1.28, -0.34], [1.28, 0.34], [0.55, 0.95], [-0.9, 0.95], [-1.96, 0.86]]);
export const TOP = fr([[-1.9, -0.7], [-0.9, -0.75], [0.35, -0.75], [0.92, -0.26], [0.92, 0.26], [0.35, 0.75], [-0.9, 0.75], [-1.9, 0.7]]);
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#8f8657', { camo: ['#62633f', '#5a5a50', 1.0] }),
    shade: paperMaterial('#67623f'),
    wheel: paperMaterial('#7a7450'),
    trackPlain: paperMaterial('#5a4636'),
    strap: paperMaterial('#4d4632'),
    tube: paperMaterial('#9a8d5a'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    roundel: roundelMaterial(),
  });
}

/** The French roundel as a painted decal: blue centre, white, red ring, in muted paper tones (transparent outside). */
function roundelMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (const [r, col] of [[62, '#2f2c26'], [58, '#b8332c'], [40, '#ece6d4'], [22, '#2f4f8c']]) { g.fillStyle = col; g.beginPath(); g.arc(64, 64, r, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);
const bolt = (add, mat, parent, p, s = 0.035) => add(chamferBox(s, s, s, 0.007), mat, parent, p);

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, low vertical side walls over the tracks, a chamfered deck edge. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.42], [iz, 0.42], [iz, ft - 0.1], [W2 + 0.02, ft - 0.1], [W2 + 0.02, H - 0.08], [W2 - 0.07, H], [0.5, H]];
}

/** A long glacis (about 22°) over a short, steep lower plate, the rear corners cut under a short sloped deck edge. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.75, runG: 1.5, lfpRun: 0.32, rearTopRun: 0.2, rearTopDrop: 0.06, rearBotRun: 0.5, rearBotRise: 0.4 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03 - 0.1, x1 = L / 2, x0 = -L / 2, xg = x1 - runG;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  const tilt = (m) => { m.rotation.z = -gA; return m; };
  const wy = (ft + H) / 2, zs = W2 + 0.03;
  for (const sg of [-1, 1]) {
    // side walls: a seam and bolts along them, a louvred grille at the back, small tool boxes along the front of the deck edge
    add(chamferBox(L - 1.4, 0.025, 0.02, 0.005), Hm.shade, body, [-0.3, wy + 0.04, sg * (zs + 0.005)]);
    for (let k = 0; k < 9; k++) bolt(add, Hm.shade, body, [x0 + 0.6 + k * 0.6, H - 0.06, sg * (zs + 0.005)], 0.03);
    for (const x of [-0.6, 0.6]) add(chamferBox(0.025, H - ft - 0.06, 0.02, 0.005), Hm.shade, body, [x, wy, sg * (zs + 0.005)]);
    const gx = x0 + 1.45;
    add(chamferBox(1.15, 0.24, 0.04, 0.01), Hm.shade, body, [gx, wy + 0.01, sg * zs]);
    for (let k = 0; k < 5; k++) add(chamferBox(1.07, 0.022, 0.03, 0.004), M.dark, body, [gx, wy - 0.07 + k * 0.04, sg * (zs + 0.02)]);
    for (const [bx, bl] of [[x1 - 1.0, 0.3], [x1 - 1.45, 0.22], [x1 - 1.85, 0.35]]) add(chamferBox(bl, 0.1, 0.16, 0.02), Hm.shade, body, [bx, yTop(bx) + 0.05, sg * (W2 - 0.12)]);
    // front track guards: boxes over the track fronts, sloping down to the nose, with the headlights in small cages
    const tz = sg * (W2 - d.trackW / 2 + 0.02);
    const tg = add(chamferBox(0.85, 0.12, d.trackW + 0.08, 0.03), Hm.paint, rg, [x1 - 0.35, ft + 0.02, tz]); tg.rotation.z = -0.22;
    add(chamferBox(0.05, 0.3, d.trackW + 0.08, 0.015), Hm.paint, rg, [x0 + 0.08, ft - 0.16, tz]);
    const lx = x1 - 0.42, ly = yTop(lx) + 0.14, lz = sg * (W2 - 0.3);
    add(chamferBox(0.3, 0.24, 0.34, 0.04), Hm.paint, body, [lx, ly, lz]);
    add(chamferBox(0.04, 0.15, 0.25, 0.012), Hm.lamp, body, [lx + 0.155, ly + 0.01, lz]);
    for (const e of [-0.12, 0, 0.12]) add(chamferBox(0.02, 0.24, 0.02, 0.004), M.dark, body, [lx + 0.21, ly + 0.01, lz + e]);
    add(chamferBox(0.09, 0.02, 0.3, 0.004), M.dark, body, [lx + 0.17, ly + 0.13, lz]);
    // big D-ring shackles on brackets on the lower plate
    const dz = sg * 0.62, dy = noseY - 0.18;
    add(chamferBox(0.12, 0.2, 0.22, 0.025), Hm.shade, body, [x1 - 0.02, dy + 0.05, dz]);
    add(new THREE.TorusGeometry(0.12, 0.034, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.06, dy - 0.12, dz], smooth).rotation.z = 0.3;
  }
  // glacis: a bolted edge across, the driver's hatch (left) with periscopes, small fittings
  for (let k = 0; k < 7; k++) tilt(bolt(add, Hm.shade, body, onG(x1 - 0.1, -0.9 + k * 0.3, 0.02)));
  { const hx = xg + 0.3, hz = -0.5;
    tilt(add(chamferBox(0.5, 0.06, 0.55, 0.02), Hm.paint, body, onG(hx, hz, 0.03)));
    for (const e of [-0.15, 0, 0.15]) {
      add(chamferBox(0.1, 0.08, 0.11, 0.015), Hm.shade, body, onG(hx + 0.3, hz + e, 0.06));
      tilt(add(chamferBox(0.02, 0.05, 0.08, 0.005), Hm.glass, body, onG(hx + 0.355, hz + e, 0.07)));
    }
    for (const sg of [-1, 1]) tilt(add(chamferBox(0.24, 0.08, 0.14, 0.02), Hm.shade, body, onG(x1 - 0.6, sg * 0.25, 0.04)));
    tilt(add(chamferBox(0.32, 0.06, 0.3, 0.015), Hm.shade, body, onG(xg + 0.25, 0.55, 0.03))); }
  // engine deck: two big louvred grilles side by side, small boxes on the corners
  { const ex = x0 + 0.75;
    for (const sg of [-1, 1]) {
      add(chamferBox(1.0, 0.05, 0.85, 0.02), Hm.shade, body, [ex, H + 0.02, sg * 0.5]);
      add(chamferBox(0.9, 0.03, 0.75, 0.01), M.dark, body, [ex, H + 0.04, sg * 0.5]);
      for (let k = 0; k < 9; k++) add(chamferBox(0.05, 0.035, 0.74, 0.008), Hm.shade, body, [ex - 0.4 + k * 0.1, H + 0.055, sg * 0.5]).rotation.z = 0.35;
      add(chamferBox(0.4, 0.14, 0.32, 0.03), Hm.paint, body, [ex + 0.05, H + 0.07, sg * (W2 - 0.3)]);
    } }
  // rear plate: a grille strip under the deck, double tail lights on the corners, tow shackles hanging on brackets
  add(chamferBox(0.05, 0.16, W2 * 2 - 1.5, 0.01), M.dark, body, [x0 - 0.01, H - 0.14, 0]);
  for (let k = 0; k < 3; k++) add(chamferBox(0.03, 0.025, W2 * 2 - 1.6, 0.004), Hm.shade, body, [x0 - 0.03, H - 0.19 + k * 0.05, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.2, 0.5, 0.03), M.dark, body, [x0 - 0.02, H - 0.34, sg * (W2 - 0.36)]);
    for (const e of [-0.11, 0.11]) add(chamferBox(0.04, 0.14, 0.2, 0.01), Hm.tail, body, [x0 - 0.065, H - 0.34, sg * (W2 - 0.36) + e]);
    add(chamferBox(0.08, 0.26, 0.1, 0.015), M.steel, body, [x0 - 0.04, H - 0.45, sg * 0.55]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [x0 - 0.06, H - 0.66, sg * 0.55], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g, housing, collar = 0 } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  const B = sc(BOTTOM), T = sc(TOP), yc = th * 0.56;           // the crease between the vertical lower walls and the sloped upper walls
  // the collar on the turret ring (it stays level), the upper turret on it (it tilts with the gun)
  add(cylY(1.02, 1.08, collar + 0.03, 18), Hm.paint, housing, [0, (collar + 0.03) / 2, 0], smooth);
  add(cylY(1.1, 1.1, 0.05, 18), Hm.shade, housing, [0, 0.03, 0], smooth);
  for (const sg of [-1, 1]) add(cylY(0.16, 0.16, 0.12, 10).rotateX(Math.PI / 2), Hm.shade, housing, [0.05, collar + 0.1, sg * 1.0], smooth);
  add(loft(B, B, collar, yc), Hm.paint, g);
  add(loft(B, T, yc, th), Hm.paint, g);
  add(loft(T.map(([x, z]) => [x * 0.97, z * 0.94]), T.map(([x, z]) => [x * 0.97, z * 0.94]), th - 0.01, th + 0.025), Hm.paint, g);
  // the crease as a ledge, bolts along it
  add(loft(B.map(([x, z]) => [x * 1.005, z * 1.01]), B.map(([x, z]) => [x * 1.005, z * 1.01]), yc - 0.02, yc + 0.005), Hm.shade, g);
  const upLean = Math.atan2((BOTTOM[2][1] - TOP[2][1]) * -tw, th - yc);   // the upper side wall's lean (BOTTOM z is negative on the left)
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 6; k++) bolt(add, Hm.shade, g, [tl * (-0.45 + k * 0.12), yc - 0.06, sg * (tw * Math.abs(BOTTOM[2][1]) + 0.01)], 0.03);
    // the roundel on the sloped upper wall
    const ry2 = (yc + th) / 2, zw = tw * (Math.abs(BOTTOM[2][1]) + Math.abs(TOP[2][1])) / 2;
    const disc = new THREE.PlaneGeometry(0.34, 0.34);
    if (sg < 0) disc.rotateY(Math.PI);
    add(disc, Hm.roundel, g, [-tl * 0.05, ry2, sg * (zw + 0.012)], { lines: false }).rotation.x = -sg * Math.abs(upLean);
    // a hatch plate on the upper wall front, lifting eyes on the cheeks
    add(new THREE.TorusGeometry(0.05, 0.016, 4, 8), M.steel, g, [tl * 0.17, th + 0.02, sg * tw * 0.3], smooth);
  }
  const ry = th + 0.01;
  // the autoloader's magazines: framed cradles with two big tubes on each side of the bustle
  for (const sg of [-1, 1]) {
    const x0 = -1.0, x1 = -1.9, r = 0.11, zc = sg * (tw * 0.45 + 0.13), yy = (collar + th) / 2 + 0.02;
    add(chamferBox(x0 - x1, 0.5, 0.06, 0.015), Hm.shade, g, [(x0 + x1) / 2, yy, zc - sg * 0.1]);
    for (const j of [-1, 1]) add(cylX(r, r, x0 - x1 - 0.1, 10), Hm.tube, g, [(x0 + x1) / 2, yy + j * (r + 0.01), zc], smooth);
    for (const e of [x0, x1]) {
      add(chamferBox(0.12, 0.54, 0.3, 0.025), Hm.paint, g, [e, yy, zc]);
      add(chamferBox(0.03, 0.08, 0.05, 0.008), M.steel, g, [e + (e === x0 ? 0.07 : -0.07), yy + 0.12, zc + sg * 0.12]);
    }
    add(chamferBox(0.05, 0.5, 0.28, 0.008), Hm.strap, g, [(x0 + x1) / 2, yy, zc]);
  }
  // bustle rear wall: vertical panel seams and a box
  for (const e of [-0.3, 0, 0.3]) add(chamferBox(0.03, th - collar - 0.06, 0.03, 0.006), Hm.shade, g, [BOTTOM[0][0] * tl - 0.01, (collar + th) / 2, e * tw]);
  // sight box (front left), a hatch plate (front right)
  { const sx = tl * 0.12, sz = -tw * 0.22;
    add(chamferBox(0.36, 0.16, 0.36, 0.03), Hm.paint, g, [sx, ry + 0.08, sz]);
    add(chamferBox(0.03, 0.09, 0.26, 0.01), Hm.glass, g, [sx + 0.185, ry + 0.09, sz]); }
  add(chamferBox(0.45, 0.05, 0.4, 0.015), Hm.shade, g, [tl * 0.1, ry + 0.02, tw * 0.2]).rotation.z = -0.1;
  // remote weapon station: a post, a box with a round optic, a machine gun on its left
  { const wx = -tl * 0.08, wz = -tw * 0.12;
    add(cylY(0.2, 0.23, 0.07, 12), Hm.shade, g, [wx, ry + 0.03, wz], smooth);
    add(cylY(0.07, 0.09, 0.32, 8), M.dark, g, [wx, ry + 0.2, wz], smooth);
    add(chamferBox(0.36, 0.3, 0.36, 0.04), Hm.paint, g, [wx, ry + 0.5, wz]);
    add(cylX(0.08, 0.08, 0.03, 12), Hm.glass, g, [wx + 0.19, ry + 0.5, wz + 0.04], smooth);
    add(chamferBox(0.04, 0.2, 0.06, 0.01), Hm.shade, g, [wx + 0.17, ry + 0.5, wz - 0.12]);
    add(chamferBox(0.3, 0.1, 0.1, 0.015), M.dark, g, [wx + 0.04, ry + 0.48, wz - 0.26]);
    add(cylX(0.022, 0.026, 0.62, 6), M.dark, g, [wx + 0.5, ry + 0.49, wz - 0.26], smooth); }
  // commander's cupola ringed with glass (right), a small hatch on it
  { const cx = -tl * 0.12, cz = tw * 0.22;
    add(cylY(0.36, 0.4, 0.08, 14), Hm.shade, g, [cx, ry + 0.03, cz], smooth);
    add(cylY(0.3, 0.34, 0.2, 8), Hm.paint, g, [cx, ry + 0.17, cz], smooth);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; add(chamferBox(0.04, 0.09, 0.15, 0.008), Hm.glass, g, [cx + Math.cos(a) * 0.29, ry + 0.17, cz + Math.sin(a) * 0.29]).rotation.y = -a; }
    add(cylY(0.26, 0.29, 0.06, 14), Hm.shade, g, [cx, ry + 0.3, cz], smooth); }
  // a vent, two antennas on the bustle's rear corners, a small box between them
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, g, [-tl * 0.3, ry + 0.03, 0], smooth);
  add(chamferBox(0.3, 0.12, 0.5, 0.03), Hm.paint, g, [-tl * 0.5, ry + 0.06, 0]);
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.52, az = sg * tw * 0.3;
    add(cylY(0.06, 0.08, 0.16, 6), Hm.shade, g, [ax, ry + 0.07, az], smooth);
    add(cylY(0.015, 0.022, sg < 0 ? 2.1 : 1.8, 4), M.dark, g, [ax, ry + (sg < 0 ? 1.15 : 1.0), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, mant, barrel, gr, gl, tf, bo = 0, trunX = 0, ay } = C;
  const th = d.th, y = th * (d.gunH ?? 0.45), tl = d.tl;
  // the big cylindrical gun collar at the nose, a coaxial port beside it (part of the tilting top)
  const nose = BOTTOM[3][0] * tl;
  add(cylX(gr * 1.85, gr * 1.95, 0.55, 16), Hm.paint, mant, [nose + 0.05, y, 0], smooth);
  add(cylX(gr * 2.05, gr * 2.05, 0.05, 16), Hm.shade, mant, [nose - 0.18, y, 0], smooth);
  add(cylX(gr * 1.55, gr * 1.85, 0.12, 16), Hm.shade, mant, [nose + 0.38, y, 0], smooth);
  add(cylX(0.035, 0.035, 0.12, 6), M.dark, mant, [nose - 0.05, y + 0.12, -gr * 2.4], smooth);
  // barrel (its frame starts at the trunnions): a short sleeve out of the collar, a long tube in two steps, a round brake with three slots a side
  const s0 = nose + 0.44 - trunX, s1 = trunX + bo + gl - 0.55 - trunX;
  add(cylX(gr * 1.1, gr * 1.2, 0.35, 12), Hm.paint, barrel, [s0 + 0.17, ay, 0], smooth);
  const mid = s0 + 0.35 + (s1 - s0 - 0.35) * 0.45;
  add(cylX(gr * 0.78, gr * 0.86, mid - s0 - 0.35, 12), Hm.paint, barrel, [(s0 + 0.35 + mid) / 2, ay, 0], smooth);
  add(cylX(gr * 0.7, gr * 0.78, s1 - mid, 12), Hm.paint, barrel, [(mid + s1) / 2, ay, 0], smooth);
  add(cylX(gr * 0.9, gr * 0.9, 0.05, 12), Hm.shade, barrel, [mid, ay, 0], smooth);
  const bL = 0.55, bx = s1 + bL / 2;
  add(cylX(gr * 1.08, gr * 1.08, bL, 14), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.7, gr * 0.7, 0.02, 12), M.dark, barrel, [bx + bL / 2 + 0.005, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.17, gr * 1.0, gr * 0.6, 0.008), M.dark, barrel, [s1 + bL * (0.2 + k * 0.28), ay, sg * gr * 0.82]);
  void tf;
  return s1 + bL + 0.03;
}
