/**
 * Varg, the Swedish medium tank: its own model, built to the concept art (an original design, in-game name kept).
 * A low hull with a long, shallow glacis over a steep lower plate: headlight blocks on the front corners, D-ring
 * shackles, a grille panel and a driver's hatch on the glacis; sloped upper side plates over a modular skirt of bolted
 * panels, seven road wheels on hydropneumatic struts, strapped stowage boxes on the rear sides, engine grilles, big
 * tail lights. A low, angular turret: a wedge front with angled cheeks round a box mantlet, a gunner's sight with two
 * windows, a commander's cupola ringed with glass, a remote weapon station, a round hatch and two antennas; behind it a
 * frame with big diagonal hydraulic rams on each side. A long gun with a thermal sleeve and a two-port box brake.
 * Swedish ochre, green and dark camouflage, the flag on the turret sides.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order: angled cheeks, a wedge front. */
export const BOTTOM = [[-0.5, -0.46], [0.3, -0.5], [0.5, -0.3], [0.5, 0.3], [0.3, 0.5], [-0.5, 0.46]];
export const TOP = [[-0.48, -0.42], [0.1, -0.45], [0.2, -0.3], [0.2, 0.3], [0.1, 0.45], [-0.48, 0.42]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#9a8c58', { camo: ['#6c7046', '#4a4d38', 1.0] }),
    shade: paperMaterial('#6f6a45'),
    wheel: paperMaterial('#7a7650'),
    trackPlain: paperMaterial('#5a4636'),
    canvas: paperMaterial('#b09e5c'),
    strap: paperMaterial('#4d4632'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    flag: flagMaterial(),
  });
}

/** The Swedish flag as a painted decal: a yellow Nordic cross on blue (10:16), in muted paper tones, a thin dark rim. */
export function flagMaterial() {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 100;
  const g = c.getContext('2d');
  g.fillStyle = '#2f3a2a'; g.fillRect(0, 0, 160, 100);
  g.fillStyle = '#3d6496'; g.fillRect(4, 4, 152, 92);
  g.fillStyle = '#e2b93e'; g.fillRect(4, 40, 152, 20); g.fillRect(50, 4, 20, 92);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);
const cylZ = (r, len, seg = 10) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

/** A round bar from a to b (x, y, z), radius r. */
function rod(add, mat, parent, a, b, r, seg = 6, smooth) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
  const m = add(new THREE.CylinderGeometry(r, r, len, seg), mat, parent, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], smooth);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, the side wall, the upper side plate sloping in to the deck. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.42], [iz, 0.42], [iz, ft], [W2 + 0.04, ft], [W2 + 0.04, H - 0.4], [W2 - 0.26, H - 0.04], [W2 - 0.34, H], [0.5, H]];
}

/** Long, shallow glacis (about 13°) from a mid-height nose, a steep lower plate, a near-vertical rear. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.95, runG: 2.3, lfpRun: 0.3, rearTopRun: 0.2, rearTopDrop: 0.05, rearBotRun: 0.35, rearBotRise: 0.3 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, x1 = L / 2, xg = x1 - runG;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  const tilt = (m) => { m.rotation.z = -gA; return m; };
  // modular side armour: a row of bolted skirt panels hanging over the tracks, seams on the upper side plate
  const sA = Math.atan2(0.3, 0.36);              // the upper side plate's lean
  for (const sg of [-1, 1]) {
    const z = sg * (W2 + 0.07), xa = -L / 2 + 0.25, xb = x1 - 0.55, n = 8, pw = (xb - xa) / n, y0 = 0.6, y1 = H - 0.36;
    for (let k = 0; k < n; k++) {
      const x = xa + pw * (k + 0.5);
      add(chamferBox(pw - 0.035, y1 - y0, 0.07, 0.015), Hm.paint, body, [x, (y0 + y1) / 2, z]);
      for (const e of [-0.36, 0, 0.36]) add(chamferBox(0.035, 0.035, 0.02, 0.006), Hm.shade, body, [x + e * pw, y1 - 0.06, z + sg * 0.04]);
    }
    // the front panel cut back at an angle over the idler
    const fp = add(chamferBox(0.5, (y1 - y0) * 0.75, 0.07, 0.015), Hm.paint, body, [xb + 0.2, y0 + (y1 - y0) * 0.55, z]); fp.rotation.z = 0.5;
    add(chamferBox(xb - xa, 0.03, 0.025, 0.006), Hm.shade, body, [(xa + xb) / 2, y1 + 0.005, z + sg * 0.015]);
    for (let k = 1; k < 6; k++) {
      const seam = add(chamferBox(0.03, 0.44, 0.02, 0.006), Hm.shade, body, [-L / 2 + k * (L - runG + 0.2) / 6, H - 0.21, sg * (W2 - 0.11)]);
      seam.rotation.x = sg * sA;
    }
    // front track guard over the idler; a rear mud flap
    const gm = add(chamferBox(0.55, 0.06, d.trackW + 0.08, 0.02), Hm.paint, rg, [x1 - 0.3, ft - 0.06, sg * (W2 - d.trackW / 2 + 0.02)]); gm.rotation.z = -0.4;
    add(chamferBox(0.05, 0.3, d.trackW + 0.08, 0.015), Hm.paint, rg, [-L / 2 + 0.06, ft - 0.14, sg * (W2 - d.trackW / 2 + 0.02)]);
  }
  // nose: headlight blocks on the front corners, D-ring shackles on the lower plate, a lifting eye
  for (const sg of [-1, 1]) {
    const lx = x1 - 0.3, lz = sg * (W2 - 0.3);
    add(chamferBox(0.4, 0.24, 0.44, 0.04), Hm.paint, body, [lx, yTop(lx) + 0.1, lz]);
    add(chamferBox(0.04, 0.14, 0.34, 0.012), Hm.lamp, body, [lx + 0.205, yTop(lx) + 0.12, lz]);
    add(chamferBox(0.06, 0.04, 0.42, 0.01), Hm.shade, body, [lx + 0.19, yTop(lx) + 0.22, lz]);
    const dz = sg * 0.78, ly = noseY - 0.22;
    add(chamferBox(0.12, 0.14, 0.2, 0.02), M.steel, body, [x1 - 0.02, ly + 0.06, dz]);
    add(new THREE.TorusGeometry(0.11, 0.032, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.07, ly - 0.09, dz], smooth).rotation.z = 0.4;
  }
  // glacis: a louvred grille panel (left), the driver's hatch with periscopes (right), small fittings, a tow cable
  { const gx = x1 - 1.05, gz = -0.62;
    tilt(add(chamferBox(0.6, 0.05, 0.75, 0.015), Hm.shade, body, onG(gx, gz, 0.02)));
    for (let k = 0; k < 7; k++) tilt(add(chamferBox(0.035, 0.03, 0.68, 0.008), M.dark, body, onG(gx - 0.24 + k * 0.08, gz, 0.05)));
    const hx = xg + 0.55, hz = 0.45;
    tilt(add(chamferBox(0.6, 0.08, 0.6, 0.03), Hm.paint, body, onG(hx, hz, 0.04)));
    add(cylY(0.2, 0.22, 0.05, 12), Hm.shade, body, onG(hx, hz, 0.1), smooth).rotation.z = -gA;
    for (const e of [-0.18, 0, 0.18]) {
      add(chamferBox(0.12, 0.1, 0.12, 0.02), Hm.shade, body, onG(hx + 0.38, hz + e, 0.09));
      tilt(add(chamferBox(0.02, 0.06, 0.09, 0.006), Hm.glass, body, onG(hx + 0.45, hz + e, 0.1)));
    }
    for (const sg of [-1, 1]) tilt(add(chamferBox(0.22, 0.08, 0.16, 0.02), Hm.shade, body, onG(x1 - 0.7, sg * 0.15, 0.04)));
    tilt(add(cylX(0.025, 0.025, runG * 0.7, 5), M.steel, body, onG(xg + runG * 0.45, -0.05, 0.04), smooth)); }
  // deck behind the turret: engine grilles across, two strapped boxes on each rear side, small boxes on the corners
  const ex = -L / 2 + 0.85;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.2, 0.06, 0.9, 0.03), Hm.shade, body, [ex, H + 0.02, sg * 0.55]);
    add(chamferBox(1.06, 0.04, 0.78, 0.01), M.dark, body, [ex, H + 0.045, sg * 0.55]);
    for (let k = 0; k < 11; k++) add(chamferBox(0.055, 0.04, 0.76, 0.01), Hm.shade, body, [ex - 0.48 + k * 0.096, H + 0.065, sg * 0.55]).rotation.z = 0.35;
    for (const [bx, bl] of [[-L / 2 + 0.95, 1.05], [-L / 2 + 2.15, 0.95]]) {
      const b = add(chamferBox(bl, 0.32, 0.36, 0.06), Hm.canvas, body, [bx, H - 0.12, sg * (W2 - 0.08)]); b.rotation.x = sg * sA * 0.5;
      for (const e of [-0.32, 0.32]) { const s = add(chamferBox(0.045, 0.34, 0.38, 0.008), Hm.strap, body, [bx + e * bl, H - 0.12, sg * (W2 - 0.08)]); s.rotation.x = sg * sA * 0.5; }
      add(chamferBox(0.05, 0.08, 0.04, 0.01), M.steel, body, [bx + bl / 2 + 0.01, H - 0.1, sg * (W2 + 0.06)]);
    }
    add(chamferBox(0.4, 0.2, 0.34, 0.03), Hm.paint, body, [-L / 2 + 0.3, H + 0.1, sg * (W2 - 0.5)]);
  }
  // rear plate: big tail lights on the corners, a stowage box between them, tow shackles and hooks
  const bx = -L / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.1, 0.24, 0.42, 0.03), M.dark, body, [bx - 0.02, H - 0.36, sg * (W2 - 0.32)]);
    add(chamferBox(0.04, 0.17, 0.34, 0.015), Hm.tail, body, [bx - 0.075, H - 0.36, sg * (W2 - 0.32)]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [bx - 0.08, 0.62, sg * innerHalf * 0.6], smooth);
    add(chamferBox(0.08, 0.2, 0.08, 0.02), M.steel, body, [bx - 0.04, H - 0.62, sg * 0.75]);
  }
  add(chamferBox(0.3, 0.36, 1.1, 0.05), Hm.paint, body, [bx - 0.12, H - 0.3, 0]);
  for (const e of [-0.4, 0.4]) add(chamferBox(0.32, 0.38, 0.05, 0.01), Hm.strap, body, [bx - 0.12, H - 0.3, e]);
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, g);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.95 - 0.02, z * 0.92]), sc(TOP).map(([x, z]) => [x * 0.95 - 0.02, z * 0.92]), th - 0.01, th + 0.03), Hm.paint, g);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 14), Hm.shade, g, [0, 0.03, 0], smooth);
  // add-on armour on the cheeks: wedge blocks either side of the mantlet
  for (const sg of [-1, 1]) {
    const z0 = sg * tw * 0.17, z1 = sg * tw * 0.46, f = (x, z) => [x * tl, z];
    const bot = [f(0.18, z0), f(0.53, z0), f(0.53, sg * tw * 0.3), f(0.33, z1), f(0.18, z1)];
    const top = [f(0.15, z0 * 0.98), f(0.25, z0 * 0.98), f(0.25, sg * tw * 0.3), f(0.18, z1 * 0.95), f(0.12, z1 * 0.95)];
    add(loft(sg > 0 ? bot : bot.slice().reverse(), sg > 0 ? top : top.slice().reverse(), th * 0.08, th * 0.92), Hm.paint, g);
    for (const e of [0.3, 0.6]) add(chamferBox(0.03, 0.03, 0.03, 0.006), Hm.shade, g, [tl * 0.36, th * e, sg * tw * 0.36]);
  }
  // big Swedish flags on the side walls (they lean in a little)
  const lean = Math.atan2((0.5 - 0.45) * tw, th);
  for (const sg of [-1, 1]) {
    const h = th * 0.64, p = new THREE.PlaneGeometry(h * 1.6, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, Hm.flag, g, [tl * 0.0, th * 0.47, sg * (tw * 0.476 + 0.015)], { lines: false }).rotation.x = -sg * lean;
  }
  const ry = th + 0.02;
  // gunner's sight on the front left of the roof: a box with two big windows
  { const sx = tl * 0.06, sz = -tw * 0.3;
    add(chamferBox(0.5, 0.3, 0.6, 0.04), Hm.paint, g, [sx, ry + 0.15, sz]);
    for (const e of [-0.13, 0.13]) add(chamferBox(0.04, 0.17, 0.2, 0.012), Hm.glass, g, [sx + 0.255, ry + 0.16, sz + e]);
    add(chamferBox(0.56, 0.04, 0.66, 0.01), Hm.shade, g, [sx, ry + 0.31, sz]); }
  // commander's cupola ringed with glass (right, behind), a round hatch on it
  { const cx = -tl * 0.1, cz = tw * 0.25;
    add(cylY(0.44, 0.48, 0.1, 16), Hm.shade, g, [cx, ry + 0.03, cz], smooth);
    add(cylY(0.38, 0.42, 0.24, 8), Hm.paint, g, [cx, ry + 0.2, cz], smooth);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; add(chamferBox(0.05, 0.12, 0.2, 0.01), Hm.glass, g, [cx + Math.cos(a) * 0.37, ry + 0.2, cz + Math.sin(a) * 0.37]).rotation.y = -a; }
    add(cylY(0.34, 0.37, 0.06, 16), Hm.shade, g, [cx, ry + 0.35, cz], smooth); }
  // remote weapon station: a post, a box with an optic, a machine gun
  { const wx = -tl * 0.06, wz = -tw * 0.02;
    add(cylY(0.2, 0.24, 0.08, 12), Hm.shade, g, [wx, ry + 0.02, wz], smooth);
    add(cylY(0.08, 0.1, 0.24, 8), M.dark, g, [wx, ry + 0.18, wz], smooth);
    add(chamferBox(0.42, 0.28, 0.34, 0.035), Hm.paint, g, [wx, ry + 0.43, wz]);
    add(chamferBox(0.2, 0.2, 0.2, 0.03), Hm.paint, g, [wx + 0.05, ry + 0.45, wz + 0.27]);
    add(cylX(0.06, 0.06, 0.04, 10), Hm.glass, g, [wx + 0.16, ry + 0.45, wz + 0.27], smooth);
    add(chamferBox(0.32, 0.12, 0.12, 0.02), M.dark, g, [wx + 0.3, ry + 0.4, wz - 0.06]);
    add(cylX(0.026, 0.03, 0.75, 6), M.dark, g, [wx + 0.8, ry + 0.41, wz - 0.06], smooth); }
  // hatch, vent, lifting eyes; antennas on the rear corners
  add(cylY(0.26, 0.28, 0.05, 14), Hm.shade, g, [-tl * 0.3, ry, -tw * 0.18], smooth);
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, g, [tl * 0.12, ry, tw * 0.12], smooth);
  for (const sg of [-1, 1]) {
    add(new THREE.TorusGeometry(0.07, 0.022, 4, 8), M.steel, g, [tl * 0.16, ry + 0.03, sg * tw * 0.38], smooth);
    const ax = -tl * 0.44, az = sg * tw * 0.36;
    add(cylY(0.06, 0.08, 0.16, 6), M.dark, g, [ax, ry + 0.06, az], smooth);
    add(cylY(0.016, 0.024, sg < 0 ? 2.3 : 1.9, 4), M.dark, g, [ax, ry + (sg < 0 ? 1.2 : 1.0), az], smooth);
  }
  // the frame behind the turret, with a big diagonal hydraulic ram and a rod each side on pivots
  const fx = -tl * 0.5 - 0.3, fw = tw * 0.84, fh = th * 0.9;
  add(chamferBox(0.4, fh * 0.55, fw * 0.8, 0.04), Hm.shade, g, [fx + 0.05, th * 0.32, 0]);                 // the core between the side plates
  for (const sg of [-1, 1]) add(chamferBox(0.6, fh, 0.1, 0.03), Hm.paint, g, [fx, th * 0.48, sg * fw / 2]);
  for (const [y, e] of [[th * 0.88, 0.1], [th * 0.12, 0.1]]) add(chamferBox(0.12, e, fw, 0.02), Hm.paint, g, [fx - 0.24, y, 0]);
  for (const e of [-0.25, 0.25]) add(chamferBox(0.08, fh * 0.8, 0.08, 0.015), Hm.paint, g, [fx - 0.26, th * 0.5, e * fw]);
  add(cylZ(0.05, fw + 0.12, 8), M.steel, g, [fx - 0.05, th * 0.62, 0], smooth);
  for (const sg of [-1, 1]) {
    const zo = sg * (tw * 0.47 + 0.1), pA = [tl * 0.02, th * 0.3, zo], pB = [fx - 0.05, th * 0.85, zo], pC = [-tl * 0.2, th * 0.62, zo], pD = [fx, th * 0.3, zo];
    const m = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    rod(add, Hm.paint, g, pA, m(pA, pB, 0.62), 0.12, 6, smooth);          // the ram's cylinder (hexagonal)
    rod(add, M.steel, g, m(pA, pB, 0.55), pB, 0.06, 8, smooth);           // its piston rod
    rod(add, Hm.shade, g, pC, pD, 0.055, 6, smooth);
    for (const p of [pA, pB, pC, pD]) {
      add(cylZ(0.13, 0.08, 10), Hm.shade, g, [p[0], p[1], p[2]], smooth);
      add(cylZ(0.045, 0.1, 8), M.steel, g, [p[0], p[1], p[2] + sg * 0.02], smooth);
    }
    add(chamferBox(0.3, 0.24, 0.12, 0.03), Hm.paint, g, [pA[0], pA[1], pA[2] - sg * 0.07]);
    add(chamferBox(0.36, 0.3, 0.12, 0.03), Hm.paint, g, [pB[0], pB[1] - 0.05, pB[2] - sg * 0.07]);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * (d.gunH ?? 0.45), faceX = tf - (0.5 - TOP[3][0]) * d.tl * (y / d.th);   // sloped front at the gun axis
  // box mantlet between the cheeks, a bolted rim, a gun collar and a coaxial port
  const mw = d.tw * 0.32, mh = d.th * 0.72, mL = 0.85;
  add(chamferBox(mL, mh, mw, 0.06), Hm.paint, turret, [faceX + mL / 2 - 0.25, y, 0]);
  add(chamferBox(0.05, mh * 0.86, mw * 0.86, 0.012), Hm.shade, turret, [faceX + mL - 0.24, y, 0]);
  const cX = faceX + mL - 0.25;
  add(cylX(gr * 1.75, gr * 1.9, 0.22, 14), Hm.paint, turret, [cX + 0.1, y, 0], smooth);
  add(cylX(0.045, 0.045, 0.1, 6), M.dark, turret, [cX - 0.01, y - mh * 0.28, mw * 0.3], smooth);
  // barrel: a thermal sleeve with clamps, a step down to the tube, a collar, the box brake with two ports a side
  const s0 = cX + 0.2 - (tf + 0.1), span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 1.3, gr * 1.36, span * 0.36, 12), Hm.paint, barrel, [at(0.18), ay, 0], smooth);
  for (const f of [0.06, 0.2, 0.34]) add(cylX(gr * 1.42, gr * 1.42, 0.05, 12), Hm.shade, barrel, [at(f), ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.3, 0.1, 12), Hm.shade, barrel, [at(0.36) + 0.05, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 1.0, span * 0.46, 12), Hm.paint, barrel, [at(0.6), ay, 0], smooth);
  add(cylX(gr * 1.12, gr * 1.12, span * 0.03, 12), Hm.shade, barrel, [at(0.84), ay, 0], smooth);
  const bL = span * 0.13, bx = gl - bL / 2 + 0.05;
  add(chamferBox(bL, gr * 3.0, gr * 3.0, gr * 0.6), Hm.paint, barrel, [bx, ay, 0]);
  add(cylX(gr * 1.05, gr * 1.05, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) add(chamferBox(bL * 0.28, gr * 2.0, 0.05, 0.01), M.dark, barrel, [bx - bL * 0.2 + k * bL * 0.4, ay, sg * gr * 1.5]);
  return gl + 0.1;
}
