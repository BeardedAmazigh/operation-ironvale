/**
 * Colosse, the French heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * A long hull on five big road wheels with a raised idler and sprocket and return rollers: a long glacis over a short
 * lower plate, headlights in small cages on the front track guards, big D-ring shackles, low side walls with seams,
 * a long louvred grille and a stowage panel, a deck with a big louvred engine grille, tail lights, a rail frame and
 * tow shackles on the rear. A big oscillating turret: a collar on the ring, and on it a tall upper turret that tilts
 * with the gun, with a long nose sloped well back round a big round gun collar, vertical lower walls under a ledge,
 * upper walls sloping in, the autoloader's boxes on the bustle sides and a rail cage round the bustle, two cupolas
 * with glass, a remote weapon station and two antennas. A long gun with a thick sleeve and a big slotted brake.
 * Tan, brown and grey camouflage, French roundels.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

// the outlines are drawn in metres for the turret this model is built for (tl 3.24, tw 2.1) and stored as fractions
const TL = 3.02, TW = 2.3, fr = (P) => P.map(([x, z]) => [+(x / TL).toFixed(4), +(z / TW).toFixed(4)]);
/** Upper turret outline at the collar (also the crease: the lower walls are vertical) and at the roof; the pivot at 0. */
export const BOTTOM = fr([[-1.37, -1.0], [-0.6, -1.1], [0.8, -1.1], [1.65, -0.42], [1.65, 0.42], [0.8, 1.1], [-0.6, 1.1], [-1.37, 1.0]]);
export const TOP = fr([[-1.32, -0.8], [-0.6, -0.86], [0.4, -0.86], [0.85, -0.3], [0.85, 0.3], [0.4, 0.86], [-0.6, 0.86], [-1.32, 0.8]]);
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#9a8660', { camo: ['#6b5a45', '#5f5a52', 1.0] }),
    shade: paperMaterial('#6e604a'),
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

/** A long glacis (about 21°) over a short, steep lower plate, the rear corners cut under a short sloped deck edge. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.85, runG: 1.9, lfpRun: 0.38, rearTopRun: 0.2, rearTopDrop: 0.06, rearBotRun: 0.5, rearBotRise: 0.4 });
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
    const gx = -0.86;
    add(chamferBox(1.7, 0.3, 0.04, 0.01), Hm.shade, body, [gx, wy + 0.01, sg * zs]);
    for (let k = 0; k < 6; k++) add(chamferBox(1.62, 0.022, 0.03, 0.004), M.dark, body, [gx, wy - 0.09 + k * 0.04, sg * (zs + 0.02)]);
    add(chamferBox(0.03, 0.3, 0.05, 0.004), Hm.shade, body, [gx, wy + 0.01, sg * (zs + 0.025)]);
    add(chamferBox(1.4, 0.3, 0.08, 0.02), Hm.paint, body, [x0 + 1.2, wy + 0.01, sg * (zs + 0.02)]);
    for (const e of [-0.5, 0.5]) add(chamferBox(0.03, 0.31, 0.09, 0.004), Hm.shade, body, [x0 + 1.2 + e * 1.4, wy + 0.01, sg * (zs + 0.025)]);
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
    const dz = sg * 0.72, dy = noseY - 0.18;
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
  { const ex = x0 + 0.85;
    for (const sg of [-1, 1]) {
      add(chamferBox(1.2, 0.05, 0.9, 0.02), Hm.shade, body, [ex, H + 0.02, sg * 0.5]);
      add(chamferBox(1.1, 0.03, 0.8, 0.01), M.dark, body, [ex, H + 0.04, sg * 0.5]);
      for (let k = 0; k < 11; k++) add(chamferBox(0.05, 0.035, 0.78, 0.008), Hm.shade, body, [ex - 0.5 + k * 0.1, H + 0.055, sg * 0.5]).rotation.z = 0.35;
      add(chamferBox(0.5, 0.16, 0.36, 0.03), Hm.paint, body, [ex + 0.05, H + 0.08, sg * (W2 - 0.32)]);
    } }
  // rear plate: a grille strip under the deck, double tail lights on the corners, tow shackles hanging on brackets
  add(chamferBox(0.05, 0.16, W2 * 2 - 1.5, 0.01), M.dark, body, [x0 - 0.01, H - 0.14, 0]);
  for (let k = 0; k < 3; k++) add(chamferBox(0.03, 0.025, W2 * 2 - 1.6, 0.004), Hm.shade, body, [x0 - 0.03, H - 0.19 + k * 0.05, 0]);
  // a rail frame across the rear plate
  for (const e of [-0.66, -0.22, 0.22, 0.66]) add(chamferBox(0.03, 0.5, 0.03, 0.006), M.steel, body, [x0 - 0.1, H - 0.42, e]);
  for (const y of [H - 0.2, H - 0.62]) add(chamferBox(0.03, 0.03, 1.4, 0.006), M.steel, body, [x0 - 0.1, y, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.2, 0.5, 0.03), M.dark, body, [x0 - 0.02, H - 0.34, sg * (W2 - 0.36)]);
    add(chamferBox(0.04, 0.14, 0.42, 0.01), Hm.tail, body, [x0 - 0.065, H - 0.34, sg * (W2 - 0.36)]);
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
    const disc = new THREE.PlaneGeometry(0.4, 0.4);
    if (sg < 0) disc.rotateY(Math.PI);
    add(disc, Hm.roundel, g, [-tl * 0.05, ry2, sg * (zw + 0.012)], { lines: false }).rotation.x = -sg * Math.abs(upLean);
    // a hatch plate on the upper wall front, lifting eyes on the cheeks
    add(new THREE.TorusGeometry(0.05, 0.016, 4, 8), M.steel, g, [tl * 0.17, th + 0.02, sg * tw * 0.3], smooth);
  }
  const ry = th + 0.01;
  // the autoloader's boxes on the bustle sides (latched lids), a rail cage round the bustle's back with a box in it
  for (const sg of [-1, 1]) {
    const bx = -0.85, bl = 0.9, yy = (collar + th) / 2 + 0.05, z = sg * (tw * 0.48 + 0.12);
    add(chamferBox(bl, th * 0.48, 0.26, 0.04), Hm.paint, g, [bx, yy, z]);
    for (const e of [-0.3, 0.3]) add(chamferBox(0.04, th * 0.5, 0.28, 0.006), Hm.shade, g, [bx + e * bl, yy, z]);
    add(chamferBox(0.08, 0.06, 0.03, 0.008), M.steel, g, [bx, yy + 0.1, z + sg * 0.14]);
  }
  { const x0 = BOTTOM[0][0] * tl + 0.02, cl = 1.1, cw = tw * 0.84, y0 = collar + 0.32, y1 = th + 0.1;
    add(chamferBox(cl, 0.04, cw, 0.01), M.dark, g, [x0 - cl / 2, y0, 0]);
    add(chamferBox(cl * 0.7, 0.3, cw * 0.6, 0.05), Hm.paint, g, [x0 - cl * 0.45, y0 + 0.17, 0]);
    for (const y of [y0 + (y1 - y0) * 0.5, y1]) {
      add(chamferBox(0.035, 0.035, cw, 0.006), Hm.shade, g, [x0 - cl, y, 0]);
      for (const sg of [-1, 1]) add(chamferBox(cl, 0.035, 0.035, 0.006), Hm.shade, g, [x0 - cl / 2, y, sg * cw / 2]);
    }
    for (const e of [-0.5, -0.25, 0, 0.25, 0.5]) add(chamferBox(0.03, y1 - y0, 0.03, 0.006), Hm.shade, g, [x0 - cl, (y0 + y1) / 2, e * cw]);
    for (const sg of [-1, 1]) for (const f of [0.33, 0.66]) add(chamferBox(0.03, y1 - y0, 0.03, 0.006), Hm.shade, g, [x0 - cl * f, (y0 + y1) / 2, sg * cw / 2]); }
  // sight box (front left), a hatch plate (front right)
  { const sx = tl * 0.08, sz = -tw * 0.22;
    add(chamferBox(0.6, 0.08, 0.6, 0.02), Hm.shade, g, [sx, ry + 0.03, sz]);
    add(chamferBox(0.5, 0.2, 0.5, 0.04), Hm.paint, g, [sx, ry + 0.16, sz]);
    for (const [ex, ez, ry2] of [[0.255, 0, 0], [0, 0.255, Math.PI / 2], [0, -0.255, Math.PI / 2]]) for (const e of [-0.12, 0.12]) add(chamferBox(0.025, 0.09, 0.15, 0.008), Hm.glass, g, [sx + ex + (ez ? e : 0), ry + 0.17, sz + ez + (ez ? 0 : e)]).rotation.y = ry2;
    add(chamferBox(0.42, 0.04, 0.42, 0.01), Hm.shade, g, [sx, ry + 0.28, sz]); }
  add(chamferBox(0.4, 0.05, 0.4, 0.015), Hm.shade, g, [tl * 0.12, ry + 0.02, tw * 0.15]).rotation.z = -0.1;
  // remote weapon station: a post, a box with a round optic, a machine gun on its left
  { const wx = -tl * 0.12, wz = -tw * 0.02;
    add(cylY(0.2, 0.23, 0.07, 12), Hm.shade, g, [wx, ry + 0.03, wz], smooth);
    add(cylY(0.07, 0.09, 0.32, 8), M.dark, g, [wx, ry + 0.2, wz], smooth);
    add(chamferBox(0.36, 0.3, 0.36, 0.04), Hm.paint, g, [wx, ry + 0.5, wz]);
    add(cylX(0.08, 0.08, 0.03, 12), Hm.glass, g, [wx + 0.19, ry + 0.5, wz + 0.04], smooth);
    add(chamferBox(0.04, 0.2, 0.06, 0.01), Hm.shade, g, [wx + 0.17, ry + 0.5, wz - 0.12]);
    add(chamferBox(0.3, 0.1, 0.1, 0.015), M.dark, g, [wx + 0.04, ry + 0.48, wz - 0.26]);
    add(cylX(0.022, 0.026, 0.62, 6), M.dark, g, [wx + 0.5, ry + 0.49, wz - 0.26], smooth); }
  // commander's cupola ringed with glass (right), a small hatch on it
  { const cx = -tl * 0.05, cz = tw * 0.25;
    add(cylY(0.36, 0.4, 0.08, 14), Hm.shade, g, [cx, ry + 0.03, cz], smooth);
    add(cylY(0.3, 0.34, 0.2, 8), Hm.paint, g, [cx, ry + 0.17, cz], smooth);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; add(chamferBox(0.04, 0.09, 0.15, 0.008), Hm.glass, g, [cx + Math.cos(a) * 0.29, ry + 0.17, cz + Math.sin(a) * 0.29]).rotation.y = -a; }
    add(cylY(0.26, 0.29, 0.06, 14), Hm.shade, g, [cx, ry + 0.3, cz], smooth); }
  // a vent, two antennas on the bustle's rear corners, a small box between them
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, g, [-tl * 0.3, ry + 0.03, 0], smooth);
    for (const sg of [-1, 1]) {
    const ax = -tl * 0.4, az = sg * tw * 0.33;
    add(cylY(0.06, 0.08, 0.16, 6), Hm.shade, g, [ax, ry + 0.07, az], smooth);
    add(cylY(0.015, 0.022, sg < 0 ? 2.1 : 1.8, 4), M.dark, g, [ax, ry + (sg < 0 ? 1.15 : 1.0), az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, mant, barrel, gr, gl, tf, bo = 0, trunX = 0, ay } = C;
  const th = d.th, y = th * (d.gunH ?? 0.45), tl = d.tl;
  // the big cylindrical gun collar at the nose, a coaxial port beside it (part of the tilting top)
  const nose = BOTTOM[3][0] * tl;
  add(cylX(gr * 1.95, gr * 2.05, 0.6, 16), Hm.paint, mant, [nose + 0.02, y, 0], smooth);
  add(cylX(gr * 2.05, gr * 2.05, 0.05, 16), Hm.shade, mant, [nose - 0.18, y, 0], smooth);
  add(cylX(gr * 1.55, gr * 1.85, 0.12, 16), Hm.shade, mant, [nose + 0.38, y, 0], smooth);
  add(cylX(0.035, 0.035, 0.12, 6), M.dark, mant, [nose - 0.05, y + 0.12, -gr * 2.4], smooth);
  // barrel (its frame starts at the trunnions): a short sleeve out of the collar, a long tube in two steps, a round brake with three slots a side
  const s0 = nose + 0.44 - trunX, s1 = bo + gl - 0.62, sl = 0.95;
  add(cylX(gr * 1.3, gr * 1.36, sl, 12), Hm.paint, barrel, [s0 + sl / 2, ay, 0], smooth);
  for (const f of [0.1, 0.9]) add(cylX(gr * 1.42, gr * 1.42, 0.05, 12), Hm.shade, barrel, [s0 + sl * f, ay, 0], smooth);
  add(cylX(gr * 0.86, gr * 1.3, 0.1, 12), Hm.paint, barrel, [s0 + sl + 0.05, ay, 0], smooth);
  const mid = s0 + sl + 0.1 + (s1 - s0 - sl - 0.1) * 0.45;
  add(cylX(gr * 0.8, gr * 0.86, mid - s0 - sl - 0.1, 12), Hm.paint, barrel, [(s0 + sl + 0.1 + mid) / 2, ay, 0], smooth);
  add(cylX(gr * 0.74, gr * 0.8, s1 - mid, 12), Hm.paint, barrel, [(mid + s1) / 2, ay, 0], smooth);
  add(cylX(gr * 0.9, gr * 0.9, 0.05, 12), Hm.shade, barrel, [mid, ay, 0], smooth);
  const bL = 0.62, bx = s1 + bL / 2;
  add(cylX(gr * 1.25, gr * 1.25, bL, 14), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 0.7, gr * 0.7, 0.02, 12), M.dark, barrel, [bx + bL / 2 + 0.005, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.17, gr * 1.2, gr * 0.6, 0.008), M.dark, barrel, [s1 + bL * (0.2 + k * 0.28), ay, sg * gr * 1.0]);
  void tf;
  return s1 + bL + 0.03;
}
