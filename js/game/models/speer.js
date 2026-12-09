/**
 * Speer, the German tank destroyer: its own model, built to the concept art (an original design, in-game name kept).
 * A heavy chassis with a lofted hull (shell.js): a long glacis with hexagonal headlights and two driver's periscopes,
 * cut front corners, giant D-ring shackles on the lower plate, armoured side skirts down to the wheel hubs carrying
 * tow bars, seven road wheels. A tall casemate from mid-hull to the rear with a steep sloped front, sloped sides, a
 * louvred vent on each side, a round cupola and periscopes, hatches and engine grilles on its roof; the gun in a
 * bolted pot mantlet, long barrel with a slotted cylindrical muzzle brake. Twin exhausts and tail lights at the rear.
 * Grey-tan with diagonal brown bands. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 * The casemate stays a fixed superstructure (spec turret 'casemate'): BOTTOM/TOP below give its sloped plates.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Casemate outline at the hull roof and at its own roof (fractions of tl x tw), same vertex order. */
export const BOTTOM = [[-0.5, -0.5], [0.42, -0.5], [0.5, -0.4], [0.5, 0.4], [0.42, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.47, -0.42], [0.3, -0.42], [0.36, -0.34], [0.36, 0.34], [0.3, 0.42], [-0.47, 0.42]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#a39079', { camo: ['#b9a78b', '#6f5d4b', 0.9, 'stripes'] }),
    shade: paperMaterial('#6d6052'),
    wheel: paperMaterial('#a99a82'),
    trackPlain: paperMaterial('#4a443e'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/**
 * Hull cross-section, right half, from the belly up (z, y): the track tunnel, an armoured skirt down to the wheel hubs
 * with a bevelled foot, near-vertical upper side, a short chamfer to the roof (the casemate sits flush on it).
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H;
  return [[iz, 0.42], [iz, 1.0], [W2 + 0.01, 1.0], [W2 + 0.01, 0.66], [W2 + 0.07, 0.62], [W2 + 0.13, 0.7], [W2 + 0.13, 1.3],
    [W2 + 0.06, 1.37], [W2 - 0.02, H - 0.06], [W2 - 0.07, H]];
}

/** Glacis 60° from vertical meeting a steep lower plate; short chamfer at the rear. */
export function shellGeometry(d) {
  const noseY = 0.95;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) / Math.tan((30 * Math.PI) / 180), lfpRun: 0.5, rearTopRun: 0.25, rearTopDrop: 0.12, rearBotRun: 0.3, rearBotRise: 0.2 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, sz = W2 + 0.13, gA = Math.atan2(H - noseY, runG);
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  // skirt panel seams with bolt heads; two tow bars in clamps along the middle of each skirt
  const seams = 5, sx0 = -L / 2 + 0.45, sx1 = L / 2 - runG * 0.75;
  for (const sg of [-1, 1]) {
    for (let k = 0; k <= seams; k++) add(chamferBox(0.06, 0.6, 0.03, 0.01), Hm.shade, rg, [sx0 + ((sx1 - sx0) * k) / seams, 1.0, sg * (sz + 0.005)]);
    for (let k = 0; k < seams; k++) for (const y of [0.8, 1.22]) for (const e of [0.25, 0.75]) add(cylZ(0.035, 0.04, 6), Hm.shade, rg, [sx0 + ((sx1 - sx0) * (k + e)) / seams, y, sg * (sz + 0.01)], smooth);
    for (const [i, y] of [[0, 1.02], [1, 1.15]]) add(cylX(0.065, 0.065, 2.3, 8), Hm.paint, rg, [0.1 + i * 0.15, y, sg * (sz + 0.09)], smooth);
    for (const e of [-0.95, 0, 0.95]) add(chamferBox(0.1, 0.32, 0.1, 0.02), M.dark, rg, [0.15 + e, 1.08, sg * (sz + 0.05)]);
  }
  // giant D-ring shackles on the lower front plate
  const lx = L / 2 - 0.24, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.2, 0.24, 0.28, 0.03), M.steel, body, [lx, ly + 0.1, sg * innerHalf * 0.62]);
    add(new THREE.TorusGeometry(0.17, 0.05, 6, 12).rotateY(Math.PI / 2), M.steel, body, [lx + 0.16, ly - 0.1, sg * innerHalf * 0.62], smooth).rotation.z = 0.45;
  }
  // hexagonal headlights in raised housings on the glacis, two driver's periscopes at its top
  for (const sg of [-1, 1]) {
    const x = L / 2 - runG * 0.5, z = sg * (W2 - 0.55);
    const hs = add(cylX(0.2, 0.22, 0.22, 6), Hm.shade, body, onG(x, z, 0.08), smooth); hs.rotation.z = -gA;
    add(cylX(0.15, 0.15, 0.04, 6), Hm.lamp, body, [x + Math.cos(gA) * 0.14 + Math.sin(gA) * 0.08, yTop(x) + Math.cos(gA) * 0.08 + Math.sin(gA) * 0.14, z], smooth).rotation.z = -gA;
    const px = L / 2 - runG + 0.05, pz = sg * (W2 - 0.75);
    add(chamferBox(0.3, 0.18, 0.44, 0.03), Hm.shade, body, [px, H + 0.09, pz]);
    add(chamferBox(0.04, 0.09, 0.32, 0.01), Hm.glass, body, [px + 0.16, H + 0.1, pz]);
  }
  // rear plate: twin exhausts, tail lights, shackles, an access panel
  const rx = -L / 2;
  add(chamferBox(0.05, 0.5, W2 * 0.9, 0.02), Hm.shade, body, [rx - 0.02, 1.18, 0]);
  for (const sg of [-1, 1]) {
    add(cylX(0.13, 0.13, 0.32, 10), M.dark, body, [rx - 0.14, 0.95, sg * 0.5], smooth);
    add(cylX(0.08, 0.08, 0.04, 10), M.dark, body, [rx - 0.31, 0.95, sg * 0.5], { lines: false });
    add(cylX(0.16, 0.16, 0.06, 10), Hm.shade, body, [rx - 0.02, 0.95, sg * 0.5], smooth);
    add(chamferBox(0.1, 0.2, 0.36, 0.02), M.dark, body, [rx - 0.02, 1.35, sg * (W2 - 0.3)]);
    add(chamferBox(0.04, 0.14, 0.28, 0.015), Hm.tail, body, [rx - 0.075, 1.35, sg * (W2 - 0.3)]);
    add(new THREE.TorusGeometry(0.12, 0.04, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.1, 0.62, sg * innerHalf * 0.6], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0, th), Hm.paint, oscTop);
  add(loft(sc(TOP).map(([x, z]) => [x * 0.96 - 0.04, z * 0.94]), sc(TOP).map(([x, z]) => [x * 0.96 - 0.04, z * 0.94]), th - 0.01, th + 0.03), Hm.paint, oscTop);
  const wallZ = (y) => tw * (0.5 - (0.08 * y) / th), tilt = Math.atan2(0.08 * tw, th);
  // nation cross mid-side, a louvred vent high on the rear of each side
  for (const sg of [-1, 1]) {
    const h = th * 0.42, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.02, th * 0.5, sg * (wallZ(th * 0.5) + 0.012)], smooth).rotation.x = -sg * tilt;
    const vx = -tl * 0.3, vy = th * 0.62, vz = sg * (wallZ(vy) + 0.03);
    add(chamferBox(0.95, th * 0.42, 0.05, 0.015), Hm.shade, oscTop, [vx, vy, vz]).rotation.x = -sg * tilt;
    for (let k = 0; k < 5; k++) add(chamferBox(0.85, 0.035, 0.04, 0.005), M.dark, oscTop, [vx, vy - th * 0.15 + k * th * 0.075, vz + sg * 0.02]).rotation.x = -sg * tilt;
  }
  // roof: periscope blocks along the front edge, a round cupola, two hatches, engine grilles at the rear, antennas
  const fx = tl * 0.2;
  for (const z of [-tw * 0.28, tw * 0.05]) {
    add(chamferBox(0.32, 0.18, 0.42, 0.03), Hm.shade, oscTop, [fx, th + 0.12, z]);
    add(chamferBox(0.04, 0.09, 0.32, 0.01), Hm.glass, oscTop, [fx + 0.17, th + 0.13, z]);
  }
  const cx = tl * 0.02, cz = tw * 0.25;
  add(cylY(0.46, 0.5, 0.12, 14), Hm.paint, oscTop, [cx, th + 0.08, cz], smooth);
  add(cylY(0.36, 0.38, 0.2, 14), Hm.paint, oscTop, [cx, th + 0.22, cz], smooth);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(chamferBox(0.05, 0.08, 0.16, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.37, th + 0.23, cz + Math.sin(a) * 0.37]).rotation.y = -a; }
  add(cylY(0.32, 0.34, 0.05, 14), Hm.shade, oscTop, [cx, th + 0.34, cz], smooth);
  for (const [hx, hz] of [[-tl * 0.12, -tw * 0.2], [-tl * 0.12, tw * 0.02]]) {
    add(cylY(0.3, 0.32, 0.07, 12), Hm.shade, oscTop, [hx, th + 0.05, hz], smooth);
    add(cylY(0.22, 0.24, 0.04, 12), Hm.paint, oscTop, [hx, th + 0.1, hz], smooth);
  }
  const gx = -tl * 0.34;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.1, 0.08, 0.9, 0.03), Hm.shade, oscTop, [gx, th + 0.04, sg * tw * 0.2]);
    add(chamferBox(0.96, 0.04, 0.76, 0.01), M.dark, oscTop, [gx, th + 0.07, sg * tw * 0.2]);
    for (let k = 0; k < 9; k++) add(chamferBox(0.06, 0.04, 0.74, 0.01), Hm.shade, oscTop, [gx - 0.42 + k * 0.105, th + 0.09, sg * tw * 0.2]).rotation.z = 0.35;
  }
  for (const [ax, az, len] of [[-tl * 0.43, -tw * 0.34, 2.2], [tl * 0.12, -tw * 0.36, 1.6]]) {
    add(cylY(0.08, 0.1, 0.16, 6), M.dark, oscTop, [ax, th + 0.08, az], smooth);
    add(cylY(0.016, 0.026, len, 4), M.dark, oscTop, [ax, th + 0.16 + len / 2, az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45, slope = (0.14 * d.tl) / d.th, faceX = tf - slope * y;   // the sloped casemate front at the gun axis
  // square armour collar lying on the front plate, ringed with bolts
  const cw = Math.min(d.tw * 0.36, gr * 7), ch = d.th * 0.7;
  const col = add(chamferBox(0.16, ch, cw, 0.04), Hm.paint, turret, [faceX + 0.06, y, 0]); col.rotation.z = Math.atan(slope);   // leans back with the front plate
  // bolted pot mantlet round the gun
  const pr = Math.min(gr * 2.7, d.th * 0.42), pL = 0.75, px = faceX + 0.08 + pL / 2;
  add(cylX(pr, pr * 0.82, pL, 14), Hm.paint, turret, [px, y, 0], smooth);
  add(cylX(pr * 1.08, pr * 1.08, 0.1, 14), Hm.shade, turret, [faceX + 0.16, y, 0], smooth);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.39; add(cylX(0.045, 0.045, 0.06, 6), Hm.shade, turret, [faceX + 0.22, y + Math.sin(a) * pr * 0.92, Math.cos(a) * pr * 0.92], smooth); }
  for (const sg of [-1, 1]) for (const yy of [-1, 1]) add(cylX(0.05, 0.05, 0.06, 6), Hm.shade, turret, [faceX + 0.13 - slope * yy * ch * 0.38, y + yy * ch * 0.38, sg * cw * 0.4], smooth);
  // barrel: thick base seated in the pot, a stepped collar, long tube, cylindrical brake with three slots a side
  const s0 = px - 0.2 - (tf + 0.1), e0 = gl * 0.34;
  add(cylX(gr * 1.45, gr * 1.55, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.6, gr * 1.6, 0.08, 12), Hm.shade, barrel, [e0, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.25, gl * 0.62, 12), Hm.paint, barrel, [e0 + gl * 0.31, ay, 0], smooth);
  const bL = gr * 4.4, bx = gl - bL / 2 + 0.1;
  add(cylX(gr * 1.75, gr * 1.75, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.85, gr * 1.85, 0.07, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.16, gr * 1.5, 0.05, 0.008), M.dark, barrel, [bx - bL * 0.3 + k * bL * 0.24, ay, sg * gr * 1.72]);
  return gl + 0.13;
}
