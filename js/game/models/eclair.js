/**
 * Éclair, the French light tank: its own model, built to the concept art (an original design, in-game name kept).
 * A compact hull on five road wheels with a raised idler and sprocket: a glacis over a short lower plate, headlight
 * boxes on the front track guards, D-ring shackles, vertical side walls with a louvred grille and a strapped stowage box
 * at the back, a grilled rear plate with tail lights. An oscillating turret set back from the middle: a collar on the
 * ring and on it an angular upper turret (vertical lower walls, upper walls sloping in, angled cheeks) with a big box
 * mantlet carrying the twin autocannons side by side, a strapped box on each side and across the back, a remote sensor
 * head with two big lenses on a post, a small sensor box and a hatch box, two antennas. The two guns sit at the same
 * height, left and right, each with a sleeve and a perforated brake. Tan with dark grey diagonal bands, roundels.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

// outlines drawn in metres for the turret this model is built for (tl 2.45, tw 1.85), stored as fractions
const TL = 2.45, TW = 1.85, fr = (P) => P.map(([x, z]) => [+(x / TL).toFixed(4), +(z / TW).toFixed(4)]);
/** Upper turret outline at the collar (the lower walls are vertical up to the crease) and at the roof; the pivot at 0. */
export const BOTTOM = fr([[-1.24, -0.86], [0.7, -0.92], [1.12, -0.52], [1.12, 0.52], [0.7, 0.92], [-1.24, 0.86]]);
export const TOP = fr([[-1.2, -0.72], [0.55, -0.78], [0.94, -0.44], [0.94, 0.44], [0.55, 0.78], [-1.2, 0.72]]);
export const HULL = true;
export const NO_FENDER_KIT = true;
/** Half the distance between the two autocannons (side by side, same height). */
export const TWIN_GAP = 0.17;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a58654', { camo: ['#b39462', '#57514a', 0.95, 'stripes'] }),
    shade: paperMaterial('#5d564a'),
    wheel: paperMaterial('#9a8256'),
    trackPlain: paperMaterial('#5a4636'),
    box: paperMaterial('#a78a58'),
    strap: paperMaterial('#4d4632'),
    lens: paperMaterial('#5fa8ff', { emissive: 0x2a6cff, emissiveIntensity: 1.6, ink: 0.3 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    roundel: roundelMaterial(),
  });
}

/** The French roundel as a painted decal: blue centre, white, red ring (transparent outside). */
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
const bolt = (add, mat, parent, p, s = 0.03) => add(chamferBox(s, s, s, 0.006), mat, parent, p);

/** A box with straps round it (stowage). */
function strapBox(add, Hm, M, parent, p, [lx, ly, lz], straps = 3, rot = null) {
  const b = add(chamferBox(lx, ly, lz, 0.03), Hm.box, parent, p);
  if (rot) b.rotation.set(...rot);
  for (let k = 0; k < straps; k++) {
    const e = (k + 0.5) / straps - 0.5;
    add(chamferBox(0.04, ly + 0.02, lz + 0.02, 0.005), Hm.strap, parent, [p[0] + e * lx * 0.9, p[1], p[2]]);
  }
  add(chamferBox(lx + 0.02, 0.025, lz + 0.01, 0.005), M.dark, parent, [p[0], p[1] + ly * 0.22, p[2]]);
}

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, vertical side walls over the tracks, a chamfered deck edge. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.4], [iz, 0.4], [iz, ft - 0.1], [W2 + 0.02, ft - 0.1], [W2 + 0.02, H - 0.07], [W2 - 0.05, H], [0.5, H]];
}

/** Glacis about 67° from vertical over a short, steep lower plate; the rear corners cut under a short deck slope. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.72, runG: 0.9, lfpRun: 0.28, belly: 0.4, rearTopRun: 0.18, rearTopDrop: 0.06, rearBotRun: 0.4, rearBotRise: 0.3 });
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
    // side walls: a ledge along the foot, panel seams with bolts, a louvred grille in the middle, a strapped box at the back
    add(chamferBox(L - 0.5, 0.05, 0.06, 0.01), Hm.shade, body, [-0.1, ft + 0.02, sg * (zs + 0.02)]);
    for (const x of [x1 - 1.3, -0.05, -1.0, x0 + 0.5]) add(chamferBox(0.025, H - ft - 0.08, 0.02, 0.005), Hm.shade, body, [x, wy, sg * (zs + 0.005)]);
    for (let k = 0; k < 8; k++) bolt(add, Hm.shade, body, [x0 + 0.4 + k * 0.62, H - 0.06, sg * (zs + 0.005)]);
    const gx = -0.38;
    add(chamferBox(0.85, 0.22, 0.04, 0.01), Hm.shade, body, [gx, wy - 0.02, sg * zs]);
    for (let k = 0; k < 5; k++) add(chamferBox(0.79, 0.02, 0.03, 0.004), M.dark, body, [gx, wy - 0.1 + k * 0.04, sg * (zs + 0.02)]);
    strapBox(add, Hm, M, body, [-1.6, H - 0.06, sg * (zs + 0.14)], [1.15, 0.32, 0.24], 4);
    add(chamferBox(0.06, 0.06, 0.16, 0.01), Hm.shade, body, [-1.25, H - 0.06, sg * (zs + 0.06)]);
    add(chamferBox(0.06, 0.06, 0.16, 0.01), Hm.shade, body, [-1.95, H - 0.06, sg * (zs + 0.06)]);
    // front track guards sloping down to the nose, a headlight box on each, a small box behind it on the deck edge
    const tz = sg * (W2 - d.trackW / 2 + 0.02);
    add(chamferBox(0.7, 0.1, d.trackW + 0.08, 0.03), Hm.paint, rg, [x1 - 0.3, ft + 0.05, tz]).rotation.z = -0.25;
    add(chamferBox(0.05, 0.28, d.trackW + 0.08, 0.015), Hm.paint, rg, [x0 + 0.06, ft - 0.14, tz]);
    const lx = x1 - 0.35, ly = yTop(lx) + 0.15, lz = sg * (W2 - 0.27);
    add(chamferBox(0.34, 0.26, 0.4, 0.04), Hm.paint, body, [lx, ly, lz]);
    add(chamferBox(0.04, 0.15, 0.3, 0.012), Hm.lamp, body, [lx + 0.17, ly + 0.01, lz]);
    add(chamferBox(0.06, 0.2, 0.38, 0.012), Hm.shade, body, [lx + 0.14, ly + 0.01, lz]);
    add(chamferBox(0.22, 0.12, 0.18, 0.02), Hm.shade, body, [xg - 0.15, H + 0.06, sg * (W2 - 0.22)]);
    // D-ring shackles on brackets on the lower plate
    const dz = sg * 0.55, dy = noseY - 0.14;
    add(chamferBox(0.1, 0.16, 0.18, 0.02), Hm.shade, body, [x1 - 0.02, dy + 0.05, dz]);
    add(new THREE.TorusGeometry(0.09, 0.026, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.05, dy - 0.08, dz], smooth).rotation.z = 0.3;
  }
  // glacis: a bolted edge, the driver's hatch with periscopes, small plates
  for (let k = 0; k < 6; k++) tilt(bolt(add, Hm.shade, body, onG(x1 - 0.08, -0.75 + k * 0.3, 0.02)));
  { const hx = xg + 0.2, hz = -0.42;
    tilt(add(chamferBox(0.42, 0.05, 0.46, 0.02), Hm.paint, body, onG(hx, hz, 0.03)));
    for (const e of [-0.12, 0, 0.12]) {
      add(chamferBox(0.09, 0.07, 0.1, 0.012), Hm.shade, body, [xg - 0.06, H + 0.04, hz + e]);
      add(chamferBox(0.02, 0.04, 0.07, 0.004), Hm.glass, body, [xg - 0.01, H + 0.045, hz + e]);
    }
    tilt(add(chamferBox(0.26, 0.05, 0.22, 0.015), Hm.shade, body, onG(x1 - 0.45, 0.3, 0.03)));
    tilt(add(chamferBox(0.2, 0.05, 0.16, 0.015), Hm.shade, body, onG(x1 - 0.45, -0.05, 0.03))); }
  // engine deck: a grille and a hatch, small boxes at the corners
  { const ex = x0 + 0.65;
    add(chamferBox(0.75, 0.04, 1.2, 0.02), Hm.shade, body, [ex, H + 0.02, 0]);
    for (let k = 0; k < 7; k++) add(chamferBox(0.05, 0.03, 1.1, 0.006), M.dark, body, [ex - 0.3 + k * 0.1, H + 0.04, 0]).rotation.z = 0.35;
    for (const sg of [-1, 1]) add(chamferBox(0.3, 0.12, 0.24, 0.025), Hm.paint, body, [x0 + 0.3, H + 0.06, sg * (W2 - 0.25)]); }
  // rear plate: a louvred grille across with a centre post, tail lights on the corners, tow shackles hanging below
  add(chamferBox(0.05, 0.3, W2 * 2 - 1.3, 0.01), Hm.shade, body, [x0 - 0.01, H - 0.22, 0]);
  for (let k = 0; k < 5; k++) add(chamferBox(0.03, 0.022, W2 * 2 - 1.4, 0.004), M.dark, body, [x0 - 0.035, H - 0.33 + k * 0.055, 0]);
  add(chamferBox(0.04, 0.32, 0.05, 0.006), Hm.shade, body, [x0 - 0.045, H - 0.22, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.2, 0.4, 0.03), M.dark, body, [x0 - 0.02, H - 0.2, sg * (W2 - 0.25)]);
    add(chamferBox(0.04, 0.13, 0.32, 0.01), Hm.tail, body, [x0 - 0.065, H - 0.2, sg * (W2 - 0.25)]);
    add(chamferBox(0.03, 0.3, 0.03, 0.005), M.steel, body, [x0 - 0.05, H - 0.32, sg * 0.42]);
    add(new THREE.TorusGeometry(0.08, 0.024, 5, 10).rotateY(Math.PI / 2), M.steel, body, [x0 - 0.05, H - 0.56, sg * 0.42], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g, housing, collar = 0 } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  const B = sc(BOTTOM), T = sc(TOP), yc = th * 0.5;            // crease between the vertical lower walls and the sloped upper walls
  // collar on the turret ring (stays level), dark; the upper turret on it (tilts with the guns)
  add(cylY(0.86, 0.9, collar + 0.03, 18), Hm.shade, housing, [0, (collar + 0.03) / 2, 0], smooth);
  add(cylY(0.94, 0.94, 0.04, 18), Hm.shade, housing, [0, 0.02, 0], smooth);
  for (const sg of [-1, 1]) add(cylY(0.12, 0.12, 0.1, 10).rotateX(Math.PI / 2), Hm.shade, housing, [0.1, collar + 0.1, sg * 0.86], smooth);
  add(loft(B, B, collar, yc), Hm.paint, g);
  add(loft(B, T, yc, th), Hm.paint, g);
  add(loft(T.map(([x, z]) => [x * 0.97, z * 0.94]), T.map(([x, z]) => [x * 0.97, z * 0.94]), th - 0.01, th + 0.02), Hm.paint, g);
  add(loft(B.map(([x, z]) => [x * 1.005, z * 1.01]), B.map(([x, z]) => [x * 1.005, z * 1.01]), yc - 0.018, yc + 0.004), Hm.shade, g);
  const upLean = Math.atan2(Math.abs(BOTTOM[1][1] - TOP[1][1]) * tw, th - yc), zMid = tw * (Math.abs(BOTTOM[1][1]) + Math.abs(TOP[1][1])) / 2;
  for (const sg of [-1, 1]) {
    for (let k = 0; k < 6; k++) bolt(add, Hm.shade, g, [-1.1 + k * 0.32, yc - 0.05, sg * (0.9 + 0.01)], 0.028);
    // roundel on the sloped upper wall, a strapped box on the rear of each side
    const disc = new THREE.PlaneGeometry(0.3, 0.3);
    if (sg < 0) disc.rotateY(Math.PI);
    add(disc, Hm.roundel, g, [0.2, (yc + th) / 2, sg * (zMid + 0.012)], { lines: false }).rotation.x = -sg * upLean;
    strapBox(add, Hm, M, g, [-0.72, (collar + th) / 2 + 0.03, sg * (0.9 + 0.12)], [1.0, th - collar - 0.06, 0.24], 3);
    // lifting eyes on the cheeks
    add(new THREE.TorusGeometry(0.04, 0.014, 4, 8), M.steel, g, [0.7, th + 0.02, sg * 0.62], smooth);
  }
  // strapped box across the bustle's back
  strapBox(add, Hm, M, g, [-1.24 - 0.14, (collar + th) / 2 + 0.03, 0], [0.26, th - collar - 0.04, 1.75], 1);
  for (const e of [-0.55, 0, 0.55]) add(chamferBox(0.28, th - collar - 0.02, 0.04, 0.005), Hm.strap, g, [-1.24 - 0.14, (collar + th) / 2 + 0.03, e]);
  const ry = th + 0.01;
  // remote sensor head on a post: a box with two big lenses and a small window
  { const wx = -0.3, wz = 0;
    add(chamferBox(0.36, 0.08, 0.36, 0.02), Hm.shade, g, [wx, ry + 0.04, wz]);
    add(cylY(0.07, 0.09, 0.2, 8), M.dark, g, [wx, ry + 0.17, wz], smooth);
    add(chamferBox(0.32, 0.26, 0.56, 0.04), Hm.paint, g, [wx, ry + 0.4, wz]);
    add(chamferBox(0.05, 0.22, 0.52, 0.01), M.dark, g, [wx + 0.15, ry + 0.4, wz]);
    for (const e of [-0.12, 0.12]) {
      add(cylX(0.085, 0.085, 0.05, 12), Hm.shade, g, [wx + 0.18, ry + 0.4, wz + e], smooth);
      add(cylX(0.06, 0.06, 0.03, 12), Hm.lens, g, [wx + 0.2, ry + 0.4, wz + e], { lines: false });
    }
    add(chamferBox(0.02, 0.1, 0.06, 0.005), Hm.lens, g, [wx + 0.18, ry + 0.4, wz + 0.25]);
    add(chamferBox(0.34, 0.03, 0.58, 0.01), Hm.shade, g, [wx, ry + 0.545, wz]); }
  // small sensor box with a lens (front left), a hatch box (front right), a small hatch behind
  { const sx = 0.45, sz = -0.42;
    add(chamferBox(0.24, 0.16, 0.24, 0.025), Hm.paint, g, [sx, ry + 0.08, sz]);
    add(cylX(0.05, 0.05, 0.03, 10), Hm.lens, g, [sx + 0.13, ry + 0.09, sz], { lines: false }); }
  add(chamferBox(0.28, 0.12, 0.26, 0.025), Hm.paint, g, [0.42, ry + 0.06, 0.42]);
  add(chamferBox(0.04, 0.05, 0.18, 0.008), Hm.glass, g, [0.57, ry + 0.07, 0.42]);
  add(chamferBox(0.34, 0.04, 0.34, 0.012), Hm.shade, g, [-0.75, ry + 0.02, 0.35]);
  // two antennas on the bustle's rear corners
  for (const sg of [-1, 1]) {
    const ax = -1.0, az = sg * 0.58;
    add(cylY(0.05, 0.07, 0.14, 6), Hm.shade, g, [ax, ry + 0.06, az], smooth);
    add(cylY(0.03, 0.04, 0.3, 6), Hm.box, g, [ax, ry + 0.28, az], smooth);
    add(cylY(0.012, 0.02, 1.7, 4), M.dark, g, [ax, ry + 1.25, az], smooth);
  }
}

/** Box mantlet on the turret nose with a recessed frame; both guns pass through it side by side. */
export function gun(C) {
  const { add, smooth, M, HM: Hm, d, mant, gr, gz = TWIN_GAP } = C;
  const th = d.th, y = th * (d.gunH ?? 0.45), nose = BOTTOM[3][0] * d.tl;
  add(chamferBox(0.46, 0.52, 0.92, 0.05), Hm.paint, mant, [nose + 0.06, y, 0]);
  add(chamferBox(0.06, 0.4, 0.76, 0.015), M.dark, mant, [nose + 0.29, y, 0]);
  for (const sg of [-1, 1]) {
    add(cylX(gr * 2.4, gr * 2.6, 0.14, 12), Hm.shade, mant, [nose + 0.36, y, sg * gz], smooth);
    for (const e of [-1, 1]) bolt(add, Hm.shade, mant, [nose + 0.3, y + e * 0.21, sg * 0.41], 0.03);
  }
}

/** One autocannon (called for each barrel at z): a thick sleeve, a long tube, a perforated brake. Returns the muzzle x. */
export function autocannon(C) {
  const { add, smooth, M, HM: Hm, d, barrel, gr, gl, bo = 0, trunX = 0, ay, z } = C;
  const nose = BOTTOM[3][0] * d.tl, s0 = nose + 0.4 - trunX, s1 = bo + gl - 0.32;
  add(cylX(gr * 1.9, gr * 2.0, 0.4, 12), Hm.shade, barrel, [s0 + 0.2, ay, z], smooth);
  add(cylX(gr * 2.1, gr * 2.1, 0.05, 12), M.dark, barrel, [s0 + 0.38, ay, z], smooth);
  add(cylX(gr * 1.2, gr * 1.35, s1 - s0 - 0.4, 10), Hm.shade, barrel, [(s0 + 0.4 + s1) / 2, ay, z], smooth);
  const bL = 0.32, bx = s1 + bL / 2;
  add(cylX(gr * 1.7, gr * 1.7, bL, 12), Hm.box, barrel, [bx, ay, z], smooth);
  add(cylX(gr * 1.05, gr * 1.05, 0.02, 10), M.dark, barrel, [bx + bL / 2 + 0.005, ay, z], { lines: false });
  for (let k = 0; k < 4; k++) add(cylX(gr * 1.74, gr * 1.74, 0.03, 12), M.dark, barrel, [s1 + 0.05 + k * 0.06, ay, z], smooth);
  return s1 + bL + 0.03;
}
