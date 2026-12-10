/**
 * Fjäll, the Swedish heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * A long hull on six road wheels with a raised idler and sprocket: a broad glacis between two front track-guard boxes
 * carrying caged headlights, D-ring shackles on the lower plate, two rows of bolted box modules along the sides (the
 * side armour), stowage bins and a raised engine deck at the back, big tail lights and tow rings on the rear plate.
 * A large angular turret: a broad front sloped well back with angled cheeks round a box mantlet, vertical slab sides,
 * a long rear bustle carrying the autoloader (packs of shell tubes on its sides and across its back behind latched
 * frame boxes), a gunner's sight, a commander's cupola ringed with glass, a remote weapon station with twin optics,
 * two antennas. A 120 mm gun with a thick sleeve and a slotted muzzle brake. Swedish three-tone camouflage, the flag
 * on the turret sides.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';
import { flagMaterial } from './varg.js';

/**
 * Turret outline at the ring and at the roof (fractions of tl x tw), same vertex order. The turret turns about its
 * main block; the narrower bustle runs back from a step. The front slopes back from 0.315 at the ring to 0.08 at the roof.
 */
export const BOTTOM = [[-0.685, -0.32], [-0.315, -0.32], [-0.315, -0.5], [0.175, -0.5], [0.315, -0.3], [0.315, 0.3], [0.175, 0.5], [-0.315, 0.5], [-0.315, 0.32], [-0.685, 0.32]];
export const TOP = [[-0.685, -0.3], [-0.315, -0.3], [-0.315, -0.47], [-0.015, -0.47], [0.08, -0.28], [0.08, 0.28], [-0.015, 0.47], [-0.315, 0.47], [-0.315, 0.3], [-0.685, 0.3]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a39158', { camo: ['#6e7249', '#4f4736', 1.0] }),
    shade: paperMaterial('#716a47'),
    wheel: paperMaterial('#7d7651'),
    trackPlain: paperMaterial('#5a4636'),
    strap: paperMaterial('#4d4632'),
    tube: paperMaterial('#8c8556'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    flag: flagMaterial(),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);
const cylZ = (r, len, seg = 10) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const bolt = (add, mat, parent, p) => add(chamferBox(0.04, 0.04, 0.04, 0.008), mat, parent, p);

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, a near-vertical side wall, a chamfered deck edge. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.42], [iz, 0.42], [iz, ft], [W2 - 0.02, ft], [W2 - 0.02, H - 0.3], [W2 - 0.14, H - 0.04], [W2 - 0.2, H], [0.5, H]];
}

/** A broad glacis at about 22° from a mid-height nose, a steep lower plate, a near-vertical rear. */
export function shellGeometry(d) {
  return loftShell(d, { half: halfSection(d), noseY: 0.95, runG: 1.5, lfpRun: 0.42, rearTopRun: 0.25, rearTopDrop: 0.1, rearBotRun: 0.5, rearBotRise: 0.35 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, x1 = L / 2, x0 = -L / 2, xg = x1 - runG;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  const tilt = (m) => { m.rotation.z = -gA; return m; };
  // side armour: a lower row of big bolted box modules over the tracks, an upper row of shallower bins along the deck edge
  for (const sg of [-1, 1]) {
    const xa = x0 + 0.45, xb = x1 - 0.95, n = 7, pw = (xb - xa) / n, y0 = ft - 0.12, y1 = H - 0.3, z = sg * (W2 + 0.06);
    for (let k = 0; k < n; k++) {
      const x = xa + pw * (k + 0.5);
      add(chamferBox(pw - 0.04, y1 - y0, 0.2, 0.04), Hm.paint, body, [x, (y0 + y1) / 2, z]);
      for (const ex of [-0.4, 0.4]) for (const ey of [-0.36, 0.36]) bolt(add, Hm.shade, body, [x + ex * pw, (y0 + y1) / 2 + ey * (y1 - y0), z + sg * 0.1]);
    }
    // the front module cut back at an angle over the idler
    const fp = add(chamferBox(0.75, (y1 - y0) * 0.8, 0.2, 0.04), Hm.paint, body, [xb + 0.32, y0 + (y1 - y0) * 0.5, z]); fp.rotation.z = 0.42;
    const ua = x0 + 0.5, ub = x1 - 1.3, un = 6, uw = (ub - ua) / un;
    for (let k = 0; k < un; k++) {
      const b = add(chamferBox(uw - 0.05, 0.24, 0.3, 0.05), Hm.paint, body, [ua + uw * (k + 0.5), H - 0.16, sg * (W2 - 0.08)]); b.rotation.x = sg * 0.35;
      bolt(add, Hm.shade, body, [ua + uw * (k + 0.5), H - 0.06, sg * (W2 - 0.02)]);
    }
    // a tow cable along the deck edge on brackets
    add(cylX(0.03, 0.03, ub - ua, 5), M.steel, body, [(ua + ub) / 2, H + 0.06, sg * (W2 - 0.36)], smooth);
    for (const e of [0.15, 0.5, 0.85]) add(chamferBox(0.05, 0.08, 0.08, 0.01), M.dark, body, [ua + (ub - ua) * e, H + 0.03, sg * (W2 - 0.36)]);
    // rear mud flap
    add(chamferBox(0.05, 0.3, d.trackW + 0.1, 0.015), Hm.paint, rg, [x0 + 0.06, ft - 0.14, sg * (W2 - d.trackW / 2)]);
  }
  // nose: track-guard boxes on the front corners with caged headlights on top, D-ring shackles on the lower plate
  for (const sg of [-1, 1]) {
    const bz = sg * (W2 - d.trackW / 2 + 0.02), bx = x1 - 0.42, by = ft + 0.1;
    add(chamferBox(0.85, 0.42, d.trackW + 0.12, 0.05), Hm.paint, body, [bx, by, bz]);
    for (const e of [-0.3, 0, 0.3]) bolt(add, Hm.shade, body, [bx + 0.43, by + 0.12, bz + e * d.trackW]);
    const lx = x1 - 0.32, ly = by + 0.21 + 0.12, lz = bz - sg * 0.04;
    add(chamferBox(0.34, 0.24, 0.38, 0.04), Hm.paint, body, [lx, ly, lz]);
    add(chamferBox(0.04, 0.15, 0.28, 0.012), Hm.lamp, body, [lx + 0.175, ly + 0.01, lz]);
    for (const e of [-0.15, 0, 0.15]) add(chamferBox(0.025, 0.26, 0.025, 0.005), M.dark, body, [lx + 0.24, ly + 0.01, lz + e]);
    add(chamferBox(0.1, 0.025, 0.36, 0.005), M.dark, body, [lx + 0.2, ly + 0.14, lz]);
    const dz = sg * 0.75, dy = noseY - 0.24;
    add(chamferBox(0.12, 0.16, 0.22, 0.02), M.steel, body, [x1 - 0.06, dy + 0.06, dz]);
    add(new THREE.TorusGeometry(0.12, 0.035, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.03, dy - 0.1, dz], smooth).rotation.z = 0.35;
  }
  // glacis: bolted edges of the plate, a lifting eye, the driver's hatch with periscopes (left, at the top)
  for (let k = 0; k < 6; k++) for (const sg of [-1, 1]) tilt(bolt(add, Hm.shade, body, onG(xg + 0.15 + k * (runG - 0.3) / 5, sg * (W2 - d.trackW - 0.12), 0.02)));
  { const hx = xg + 0.05, hz = -0.6;
    add(chamferBox(0.6, 0.08, 0.6, 0.03), Hm.paint, body, [hx - 0.2, H + 0.04, hz]);
    add(cylY(0.2, 0.22, 0.05, 12), Hm.shade, body, [hx - 0.2, H + 0.1, hz], smooth);
    for (const e of [-0.18, 0, 0.18]) {
      add(chamferBox(0.12, 0.1, 0.12, 0.02), Hm.shade, body, [hx + 0.16, H + 0.08, hz + e]);
      add(chamferBox(0.02, 0.06, 0.09, 0.006), Hm.glass, body, [hx + 0.225, H + 0.09, hz + e]);
    }
    add(new THREE.TorusGeometry(0.07, 0.022, 4, 8), M.steel, body, onG(xg + 0.5, 0.5, 0.04), smooth).rotation.z = -gA;
    // a sloped stowage box on the right front of the deck
    const sb = add(chamferBox(0.7, 0.3, 0.55, 0.05), Hm.paint, body, [xg - 0.15, H + 0.15, W2 - 0.62]); sb.rotation.z = -0.12;
    add(chamferBox(0.05, 0.32, 0.57, 0.008), Hm.strap, body, [xg - 0.15, H + 0.15, W2 - 0.62]); }
  // engine deck behind the turret: a raised box with grilles, small boxes on the corners
  { const ex = x0 + 0.72, el = 1.1;
    add(chamferBox(el, 0.2, W2 * 2 - 1.0, 0.04), Hm.paint, body, [ex, H + 0.1, 0]);
    for (const sg of [-1, 1]) {
      add(chamferBox(el - 0.16, 0.03, 0.8, 0.01), M.dark, body, [ex, H + 0.205, sg * 0.55]);
      for (let k = 0; k < 9; k++) add(chamferBox(0.05, 0.035, 0.78, 0.01), Hm.shade, body, [ex - 0.4 + k * 0.1, H + 0.22, sg * 0.55]).rotation.z = 0.35;
      add(chamferBox(0.5, 0.26, 0.4, 0.04), Hm.paint, body, [ex, H + 0.13, sg * (W2 - 0.38)]);
    }
  }
  // rear plate: tail lights high on the corners, tow rings, a towing bar stowed upright in the middle
  for (const sg of [-1, 1]) {
    add(chamferBox(0.1, 0.22, 0.48, 0.03), M.dark, body, [x0 - 0.02, H - 0.3, sg * (W2 - 0.4)]);
    add(chamferBox(0.04, 0.15, 0.38, 0.015), Hm.tail, body, [x0 - 0.075, H - 0.3, sg * (W2 - 0.4)]);
    add(new THREE.TorusGeometry(0.11, 0.032, 5, 10).rotateY(Math.PI / 2), M.steel, body, [x0 - 0.06, 0.62, sg * 0.75], smooth);
    add(cylY(0.03, 0.03, H - 0.75, 5), M.steel, body, [x0 - 0.06, 0.65 + (H - 0.75) / 2, sg * 0.72], smooth);
  }
  add(cylY(0.035, 0.035, H - 0.6, 5), M.steel, body, [x0 - 0.07, 0.4 + (H - 0.6) / 2, 0], smooth);
  add(new THREE.TorusGeometry(0.09, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [x0 - 0.07, 0.45, 0], smooth);
  void innerHalf;
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop: g } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, g);
  add(cylY(1.05, 1.1, 0.08, 16), Hm.shade, g, [0, 0.03, 0], smooth);
  const fB = BOTTOM[4][0] * tl, fT = TOP[4][0] * tl, faceX = (y) => fB + (fT - fB) * (y / th);   // the sloped front
  const lean = Math.atan2(fB - fT, th);
  // the front plates' bolted borders, a step at the cheeks
  for (const sg of [-1, 1]) for (const fy of [0.15, 0.5, 0.85]) bolt(add, Hm.shade, g, [faceX(th * fy) + 0.02, th * fy, sg * tw * 0.27]);
  for (const sg of [-1, 1]) for (const fy of [0.2, 0.55, 0.9]) {
    const x = BOTTOM[3][0] * tl + (TOP[3][0] - BOTTOM[3][0]) * tl * fy;
    bolt(add, Hm.shade, g, [x + 0.03, th * fy, sg * (tw * (0.5 - 0.03 * fy) + 0.01)]);
  }
  // side walls: a seam, bolts along the top, the big Swedish flag
  for (const sg of [-1, 1]) {
    const z = sg * (tw * 0.5 - 0.03 * 0.5 + 0.015);
    add(chamferBox(0.03, th * 0.9, 0.03, 0.006), Hm.shade, g, [tl * -0.1, th * 0.48, sg * (tw * 0.485 + 0.012)]);
    for (let k = 0; k < 5; k++) bolt(add, Hm.shade, g, [tl * (-0.28 + k * 0.1), th * 0.92, sg * (tw * 0.47 + 0.015)]);
    const h = th * 0.46, p = new THREE.PlaneGeometry(h * 1.6, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, Hm.flag, g, [tl * -0.2, th * 0.56, z], { lines: false }).rotation.x = -sg * Math.atan2(0.03 * tw, th);
  }
  const ry = th + 0.01;
  add(loft(sc(TOP).map(([x, z]) => [x * 0.97, z * 0.95]), sc(TOP).map(([x, z]) => [x * 0.97, z * 0.95]), th - 0.01, th + 0.03), Hm.paint, g);
  // gunner's sight (left front): a low box with a wide window
  { const sx = tl * -0.02, sz = -tw * 0.3;
    add(chamferBox(0.5, 0.22, 0.55, 0.04), Hm.paint, g, [sx, ry + 0.11, sz]);
    add(chamferBox(0.04, 0.12, 0.4, 0.012), Hm.glass, g, [sx + 0.255, ry + 0.12, sz]);
    add(chamferBox(0.56, 0.04, 0.6, 0.01), Hm.shade, g, [sx, ry + 0.23, sz]); }
  // remote weapon station on a post: a head with twin round optics, a machine gun on its left
  { const wx = tl * -0.1, wz = -tw * 0.08;
    add(cylY(0.22, 0.26, 0.08, 12), Hm.shade, g, [wx, ry + 0.03, wz], smooth);
    add(cylY(0.08, 0.1, 0.36, 8), M.dark, g, [wx, ry + 0.24, wz], smooth);
    add(chamferBox(0.36, 0.26, 0.62, 0.04), Hm.paint, g, [wx, ry + 0.52, wz]);
    for (const e of [-0.16, 0.16]) {
      add(cylX(0.1, 0.1, 0.1, 12), Hm.shade, g, [wx + 0.2, ry + 0.52, wz + e], smooth);
      add(cylX(0.075, 0.075, 0.02, 12), Hm.glass, g, [wx + 0.255, ry + 0.52, wz + e], smooth);
    }
    add(chamferBox(0.34, 0.12, 0.12, 0.02), M.dark, g, [wx + 0.05, ry + 0.52, wz - 0.4]);
    add(cylX(0.026, 0.03, 0.75, 6), M.dark, g, [wx + 0.55, ry + 0.53, wz - 0.4], smooth); }
  // commander's cupola ringed with glass (right), a hatch on top; a loader's hatch and periscope behind the sight
  { const cx = tl * -0.12, cz = tw * 0.26;
    add(cylY(0.46, 0.5, 0.1, 16), Hm.shade, g, [cx, ry + 0.04, cz], smooth);
    add(cylY(0.4, 0.44, 0.24, 8), Hm.paint, g, [cx, ry + 0.2, cz], smooth);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; add(chamferBox(0.05, 0.12, 0.2, 0.01), Hm.glass, g, [cx + Math.cos(a) * 0.39, ry + 0.2, cz + Math.sin(a) * 0.39]).rotation.y = -a; }
    add(cylY(0.34, 0.38, 0.07, 16), Hm.shade, g, [cx, ry + 0.355, cz], smooth);
    add(chamferBox(0.16, 0.06, 0.12, 0.015), M.steel, g, [cx - 0.3, ry + 0.38, cz]); }
  add(cylY(0.27, 0.29, 0.05, 14), Hm.shade, g, [tl * -0.24, ry, -tw * 0.22], smooth);
  { const px = tl * -0.17, pz = -tw * 0.36;
    add(chamferBox(0.22, 0.14, 0.22, 0.03), Hm.paint, g, [px, ry + 0.07, pz]);
    add(chamferBox(0.03, 0.07, 0.16, 0.01), Hm.glass, g, [px + 0.115, ry + 0.08, pz]); }
  for (const sg of [-1, 1]) add(new THREE.TorusGeometry(0.07, 0.022, 4, 8), M.steel, g, [tl * 0.02, ry + 0.03, sg * tw * 0.42], smooth);
  // antennas: one on the bustle's front left, one at its back right
  for (const [ax, az, h] of [[tl * -0.33, -tw * 0.26, 2.0], [tl * -0.64, tw * 0.24, 2.4]]) {
    add(cylY(0.06, 0.08, 0.16, 6), M.dark, g, [ax, ry + 0.06, az], smooth);
    add(cylY(0.016, 0.024, h, 4), M.dark, g, [ax, ry + h / 2 + 0.1, az], smooth);
  }
  // the bustle: roof bolts and a vent box; the autoloader's shell tubes in packs on its sides behind latched frame boxes,
  // and three tubes across its back
  const b0 = BOTTOM[1][0] * tl, b1 = BOTTOM[0][0] * tl, bz = Math.abs(BOTTOM[0][1]) * tw, r = 0.11, ty = th * 0.62;
  add(chamferBox(0.5, 0.12, 0.7, 0.03), Hm.shade, g, [(b0 + b1) / 2, ry + 0.06, 0]);
  for (const sg of [-1, 1]) {
    const zc = sg * (bz + 0.02 + 2 * r);
    // frame box with latches and handles, its vertical plates
    const fx0 = b0 - 0.02, fl = 0.48;
    add(chamferBox(fl, 3 * 2 * r + 0.1, 4 * r + 0.06, 0.04), Hm.paint, g, [fx0 - fl / 2, ty, zc]);
    for (const e of [-0.32, 0.32]) {
      add(chamferBox(0.05, 3 * 2 * r + 0.16, 4 * r + 0.1, 0.01), Hm.shade, g, [fx0 - fl / 2 + e * fl, ty, zc]);
      add(chamferBox(0.06, 0.1, 0.04, 0.01), M.steel, g, [fx0 - fl / 2 + e * fl * 0.5, ty + 0.12, zc + sg * (2 * r + 0.04)]);
    }
    add(chamferBox(0.2, 0.03, 0.03, 0.006), M.steel, g, [fx0 - fl / 2, ty - 0.12, zc + sg * (2 * r + 0.05)]);
    // 2 x 3 tubes running back to the bustle's end, strapped, with end caps
    const t0 = fx0 - fl, t1 = b1 - 0.1, tlen = t0 - t1;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      const z = zc + (i - 0.5) * 2 * r, y = ty + (j - 1) * 2 * r;
      add(cylX(r, r, tlen, 10), Hm.tube, g, [(t0 + t1) / 2, y, z], smooth);
      add(cylX(r * 0.8, r * 0.95, 0.06, 10), Hm.shade, g, [t1 - 0.03, y, z], smooth);
    }
    for (const e of [0.25, 0.75]) add(chamferBox(0.06, 3 * 2 * r + 0.04, 4 * r + 0.04, 0.01), Hm.strap, g, [t0 - tlen * e, ty, zc]);
  }
  { const xr = b1 - 0.02 - r, zl = (bz + 0.02) * 2;
    for (let j = 0; j < 3; j++) {
      add(cylZ(r, zl, 10), Hm.tube, g, [xr, ty + (j - 1) * 2 * r, 0], smooth);
      for (const sg of [-1, 1]) add(cylZ(r * 0.8, 0.05, 10), Hm.shade, g, [xr, ty + (j - 1) * 2 * r, sg * zl / 2], smooth);
    }
    for (const e of [-0.32, 0, 0.32]) add(chamferBox(2 * r + 0.04, 3 * 2 * r + 0.04, 0.06, 0.01), Hm.strap, g, [xr, ty, e * zl]);
    add(chamferBox(0.06, 0.08, zl, 0.01), Hm.shade, g, [xr, ty + 3 * r + 0.06, 0]); }
  void lean;
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, ay } = C;
  const tl = d.tl, th = d.th, fB = BOTTOM[4][0] * tl, fT = TOP[4][0] * tl, faceX = (y) => fB + (fT - fB) * (y / th);
  const y = th * (d.gunH ?? 0.45);
  // box mantlet between the cheeks, its front parallel to the sloped turret face, a gun collar and a coaxial port
  const mw = d.tw * 0.24, mh = th * 0.8, y0 = Math.max(0.04, y - mh / 2), y1 = Math.min(th - 0.02, y + mh / 2), out = 0.14;
  const rect = (yy) => { const f = faceX(yy) + out; return [[f - 0.5, -mw / 2], [f, -mw / 2], [f, mw / 2], [f - 0.5, mw / 2]]; };
  add(loft(rect(y0), rect(y1), y0, y1), Hm.paint, turret);
  for (const sg of [-1, 1]) for (const e of [0.2, 0.8]) { const yy = y0 + (y1 - y0) * e; bolt(add, Hm.shade, turret, [faceX(yy) + out + 0.01, yy, sg * mw * 0.36]); }
  const cX = faceX(y) + out - (d.gunX ?? 0.1) - (BOTTOM[4][0] * tl);   // the face, in the barrel's frame
  add(cylX(gr * 1.9, gr * 2.0, 0.2, 14), Hm.shade, turret, [faceX(y) + out + 0.08, y, 0], smooth);
  add(cylX(0.045, 0.045, 0.1, 6), M.dark, turret, [faceX(y + mh * 0.3) + out, y + mh * 0.3, mw * 0.28], smooth);
  // barrel: a thick sleeve, a taper, the long tube with a collar, a round brake with three slots a side
  const s0 = cX + 0.15, sl = 1.15;
  add(cylX(gr * 1.4, gr * 1.45, sl, 14), Hm.paint, barrel, [s0 + sl / 2, ay, 0], smooth);
  add(cylX(gr * 1.5, gr * 1.5, 0.05, 14), Hm.shade, barrel, [s0 + 0.08, ay, 0], smooth);
  add(cylX(gr * 0.88, gr * 1.4, 0.14, 14), Hm.paint, barrel, [s0 + sl + 0.07, ay, 0], smooth);
  const t0 = s0 + sl + 0.14, bL = 0.62, t1 = gl - bL + 0.05;
  add(cylX(gr * 0.8, gr * 0.88, t1 - t0, 12), Hm.paint, barrel, [(t0 + t1) / 2, ay, 0], smooth);
  add(cylX(gr * 1.0, gr * 1.0, 0.08, 12), Hm.shade, barrel, [t0 + (t1 - t0) * 0.3, ay, 0], smooth);
  const bx = t1 + bL / 2;
  add(cylX(gr * 1.35, gr * 1.35, bL, 14), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.45, gr * 1.45, 0.06, 14), Hm.shade, barrel, [t1 + 0.03, ay, 0], smooth);
  add(cylX(gr * 0.85, gr * 0.85, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.005, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.18, gr * 1.3, gr * 0.7, 0.01), M.dark, barrel, [t1 + bL * (0.24 + k * 0.25), ay, sg * gr * 1.05]);
  return gl + 0.06;
}
