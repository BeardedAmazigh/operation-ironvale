/**
 * Faucheur, the French tank destroyer: its own model, built to the concept art (an original design, in-game name kept).
 * A long, low hull on six road wheels with an idler and a sprocket: a shallow nose plate between two fender boxes over
 * the tracks carrying the headlights, D-ring shackles on the lower plate, bolted armour panels along the sides down to
 * the wheel tops. A big casemate over the rear two thirds of the hull: a long sloped front plate carrying the gun in a
 * raised box mantlet with a round gun port, sides sloping in, a near-vertical rear with the engine grille and tail
 * lights. On its roof two glass-ringed cupolas with a sight between them, hatches, vents and two antennas at the back;
 * a French roundel and a louvred vent on each side, a stowage tube high on the sides and a strapped crate on the right.
 * A long gun with a thick sleeve and a slotted cylindrical brake. Tan with dark grey diagonal bands.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 * The casemate stays a fixed superstructure (spec turret 'casemate'): BOTTOM/TOP below give its sloped plates.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Casemate outline at the hull roof and at its own roof (fractions of tl x tw), same vertex order. */
// the casemate front carries straight on from the hull's nose plate: one plate from the nose to the casemate roof
export const PLATE = 1.92;   // run per metre of rise of that front plate (about 62° from vertical)
export const BOTTOM = [[-0.5, -0.5], [0.45, -0.5], [0.5, -0.37], [0.5, 0.37], [0.45, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.49, -0.39], [0.19, -0.39], [0.2223, -0.3], [0.2223, 0.3], [0.19, 0.39], [-0.49, 0.39]];
const TF = TOP[2][0];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#9c8a5a', { camo: ['#ab9862', '#55534b', 0.95, 'stripes'] }),
    shade: paperMaterial('#5f5b4e'),
    wheel: paperMaterial('#9a8a5c'),
    trackPlain: paperMaterial('#5a4636'),
    tube: paperMaterial('#a39260'),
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
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);
const bolt = (add, mat, parent, p, s = 0.035) => add(chamferBox(s, s, s, 0.007), mat, parent, p);

/**
 * Hull cross-section, right half, from the belly up (z, y): the track tunnel, a bolted side plate down to the wheel
 * tops with a bevelled foot, a vertical upper side and a short chamfer to the deck (the casemate sits on it).
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H;
  return [[iz, 0.42], [iz, 0.9], [W2 + 0.01, 0.9], [W2 + 0.01, 0.74], [W2 + 0.05, 0.7], [W2 + 0.1, 0.74], [W2 + 0.1, H - 0.09],
    [W2 + 0.04, H - 0.02], [W2 - 0.03, H]];
}

/** Nose plate in the plane of the casemate front (PLATE), meeting it at the casemate's foot; a short steep lower plate, a short chamfer at the rear. */
export function shellGeometry(d) {
  const noseY = 0.86;
  return loftShell(d, { half: halfSection(d), noseY, runG: (d.H - noseY) * PLATE, lfpRun: 0.3, rearTopRun: 0.2, rearTopDrop: 0.08, rearBotRun: 0.3, rearBotRise: 0.22 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, sz = W2 + 0.1, gA = Math.atan2(H - noseY, runG);
  // bolted side armour: panel seams with bolt heads down each side
  const sx = [-L / 2 + 0.3, -L / 2 + 1.25, -L / 2 + 2.05, -L / 2 + 3.6, L / 2 - 1.9, L / 2 - 0.85];
  for (const sg of [-1, 1]) {
    for (const x of sx) add(chamferBox(0.05, H - 0.8, 0.03, 0.01), Hm.shade, rg, [x, (H + 0.74) / 2, sg * (sz + 0.005)]);
    for (let k = 0; k < sx.length - 1; k++) for (const e of [0.2, 0.5, 0.8]) for (const y of [0.8, H - 0.14]) bolt(add, Hm.shade, rg, [sx[k] + (sx[k + 1] - sx[k]) * e, y, sg * (sz + 0.012)]);
  }
  // fender boxes over the front of the tracks: a sloped top running down to the nose, headlights in their faces
  const fx0 = L / 2 - 0.55, fz = W2 - d.trackW / 2 + 0.06, fw = d.trackW + 0.06;
  const prof = new THREE.Shape([[fx0, 0.78], [fx0, H + 0.02], [L / 2 - 0.35, H + 0.02], [L / 2 + 0.02, 0.98], [L / 2 + 0.02, 0.82], [L / 2 - 0.1, 0.74]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const sg of [-1, 1]) {
    const fg = new THREE.ExtrudeGeometry(prof, { depth: fw, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    fg.translate(0, 0, -fw / 2);
    add(fg, Hm.paint, body, [0, 0, sg * fz]);
    // headlight: a lit lens in a dark box on the fender's sloped face
    const fA = Math.atan2(H + 0.02 - 0.98, 0.37), hx = L / 2 - 0.17, hy = 0.98 + 0.19 * Math.tan(fA) + 0.06;
    add(chamferBox(0.22, 0.16, 0.36, 0.02), M.dark, body, [hx, hy, sg * fz]).rotation.z = -fA;
    add(chamferBox(0.03, 0.1, 0.28, 0.01), Hm.lamp, body, [hx + 0.1, hy + 0.01, sg * fz]).rotation.z = -fA;
    bolt(add, Hm.shade, body, [L / 2 + 0.03, 0.9, sg * (fz - fw * 0.3)]);
    bolt(add, Hm.shade, body, [L / 2 + 0.03, 0.9, sg * (fz + fw * 0.3)]);
  }
  // D-ring shackles on the lower plate, a small lamp box at each upper corner of the nose plate
  const lx = L / 2 - 0.08, ly = (0.42 + noseY) / 2 + 0.12;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.12, 0.16, 0.2, 0.025), M.steel, body, [lx, ly + 0.08, sg * innerHalf * 0.55]);
    add(new THREE.TorusGeometry(0.11, 0.03, 6, 12).rotateY(Math.PI / 2), M.steel, body, [lx + 0.08, ly - 0.06, sg * innerHalf * 0.55], smooth).rotation.z = 0.3;
    const bx = L / 2 - runG * 0.75, bz = sg * (innerHalf - 0.15);
    add(chamferBox(0.18, 0.12, 0.2, 0.02), Hm.shade, body, [bx, yTop(bx) + 0.07, bz]).rotation.z = -gA;
  }
  // rear: hull plate with big tail lights over the tracks, a tow bar across, D-rings hanging under it
  const rx = -L / 2;
  add(cylX(0.04, 0.04, 0.06, 6), Hm.shade, body, [rx - 0.04, 1.0, 0], smooth);
  add(chamferBox(0.06, 0.07, W2 * 1.1, 0.015), Hm.shade, body, [rx - 0.07, 1.0, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.08, 0.06, 0.06, 0.01), Hm.shade, body, [rx - 0.04, 1.0, sg * W2 * 0.5]);
    add(chamferBox(0.1, 0.24, 0.46, 0.02), M.dark, body, [rx + 0.02, H - 0.17, sg * (W2 - 0.15)]);
    add(chamferBox(0.04, 0.17, 0.38, 0.015), Hm.tail, body, [rx - 0.04, H - 0.17, sg * (W2 - 0.15)]);
    for (const y of [0.9, 0.78, 0.66]) add(chamferBox(0.04, 0.06, 0.03, 0.008), M.steel, body, [rx - 0.06, y, sg * innerHalf * 0.38]);
    add(new THREE.TorusGeometry(0.1, 0.028, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.07, 0.55, sg * innerHalf * 0.38], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0, th), Hm.paint, oscTop);
  const inset = sc(TOP).map(([x, z]) => [x * 0.97 - 0.03, z * 0.95]);
  add(loft(inset, inset, th - 0.01, th + 0.03), Hm.paint, oscTop);
  const wallZ = (y) => tw * (0.5 - (0.11 * y) / th), tilt = Math.atan2(0.11 * tw, th);
  const rearX = (y) => tl * (-0.5 + (0.01 * y) / th), slope = ((0.5 - TF) * tl) / th, fA = Math.atan(slope);
  const faceX = (y) => tl * 0.5 - slope * y;
  const X = (hx) => hx - d.tx;   // hull x (metres from the hull's middle) to casemate x
  for (const sg of [-1, 1]) {
    const on = (x, y, out = 0) => [x, y, sg * (wallZ(y) + out)];
    // roundel forward on the side, a louvred vent low in the middle, a stowage tube high at the back
    const p = new THREE.PlaneGeometry(0.56, 0.56);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, Hm.roundel, oscTop, on(X(0.4), th * 0.6, 0.012), smooth).rotation.x = -sg * tilt;
    const vx = X(-1.27), vy = th * 0.28;
    add(chamferBox(1.25, 0.32, 0.05, 0.015), Hm.shade, oscTop, on(vx, vy, 0.025)).rotation.x = -sg * tilt;
    for (let k = 0; k < 6; k++) add(chamferBox(1.15, 0.025, 0.04, 0.005), M.dark, oscTop, on(vx, vy - 0.12 + k * 0.048, 0.045)).rotation.x = -sg * tilt;
    const ty = th * 0.74, tz = sg * (wallZ(ty) + 0.13), tx = X(-2.15), tL = 1.75;
    add(cylX(0.1, 0.1, tL, 12), Hm.tube, oscTop, [tx, ty, tz], smooth);
    add(cylX(0.115, 0.115, 0.08, 12), Hm.shade, oscTop, [tx + tL / 2 - 0.02, ty, tz], smooth);
    add(cylX(0.115, 0.115, 0.08, 12), Hm.shade, oscTop, [tx - tL / 2 + 0.02, ty, tz], smooth);
    for (const e of [-0.32, 0.32]) {
      add(cylX(0.112, 0.112, 0.04, 12), M.dark, oscTop, [tx + e * tL, ty, tz], smooth);
      add(chamferBox(0.06, 0.1, 0.14, 0.01), M.dark, oscTop, [tx + e * tL, ty - 0.08, sg * (wallZ(ty - 0.08) + 0.05)]);
    }
    // small lamp boxes high on the front plate's corners
    const ly = th * 0.78;
    add(chamferBox(0.08, 0.12, 0.24, 0.015), Hm.shade, oscTop, [faceX(ly) - 0.12, ly, sg * tw * 0.31]).rotation.z = fA;
  }
  // strapped crate on the right side, forward of the tube
  { const cy = th * 0.6, cz = wallZ(cy) + 0.2;
    add(chamferBox(1.0, 0.36, 0.34, 0.03), Hm.tube, oscTop, [X(-0.5), cy, cz]).rotation.x = -tilt * 0.5;
    for (const e of [-0.3, 0, 0.3]) add(chamferBox(0.04, 0.38, 0.36, 0.005), M.dark, oscTop, [X(-0.5) + e, cy, cz]).rotation.x = -tilt * 0.5; }
  // rear wall: engine grille with a centre post, tail lights in its corners
  { const gy = th * 0.55, gx = rearX(gy) - 0.03;
    add(chamferBox(0.06, 0.44, tw * 0.58, 0.015), Hm.shade, oscTop, [gx, gy, 0]);
    for (let k = 0; k < 6; k++) add(chamferBox(0.05, 0.03, tw * 0.55, 0.005), M.dark, oscTop, [gx - 0.03, gy - 0.17 + k * 0.068, 0]);
    add(chamferBox(0.08, 0.46, 0.06, 0.01), Hm.shade, oscTop, [gx - 0.04, gy, 0]);
    add(chamferBox(0.08, 0.06, tw * 0.6, 0.01), Hm.shade, oscTop, [gx - 0.05, th * 0.22, 0]);
    for (const sg of [-1, 1]) {
      add(chamferBox(0.1, 0.2, 0.26, 0.02), M.dark, oscTop, [rearX(th * 0.6) - 0.04, th * 0.6, sg * tw * 0.39]);
      add(chamferBox(0.04, 0.14, 0.2, 0.01), Hm.tail, oscTop, [rearX(th * 0.6) - 0.1, th * 0.6, sg * tw * 0.39]);
    } }
  // roof: two cupolas ringed with glass, a sight between them, hatches and vents behind, two antennas at the back
  const R = th + 0.02, fxRoof = X(0.75);
  for (const [cx, cz, r] of [[fxRoof - 0.65, -tw * 0.21, 0.36], [fxRoof - 0.6, tw * 0.19, 0.33]]) {
    add(cylY(r, r + 0.03, 0.2, 8), Hm.paint, oscTop, [cx, R + 0.1, cz], smooth);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; add(chamferBox(0.04, 0.09, r * 0.62, 0.008), Hm.glass, oscTop, [cx + Math.cos(a) * (r * 0.93), R + 0.11, cz + Math.sin(a) * (r * 0.93)]).rotation.y = -a + Math.PI / 2; }
    add(cylY(r * 0.96, r, 0.06, 8), Hm.shade, oscTop, [cx, R + 0.23, cz], smooth);
    add(cylY(r * 0.5, r * 0.55, 0.05, 10), Hm.paint, oscTop, [cx - 0.05, R + 0.28, cz], smooth);
  }
  { const sx = fxRoof - 0.55;
    add(chamferBox(0.36, 0.2, 0.3, 0.03), Hm.shade, oscTop, [sx, R + 0.1, 0]);
    add(cylX(0.07, 0.08, 0.5, 10), Hm.paint, oscTop, [sx + 0.38, R + 0.13, 0], smooth);
    add(cylX(0.05, 0.05, 0.03, 10), Hm.glass, oscTop, [sx + 0.64, R + 0.13, 0], { lines: false });
    add(chamferBox(0.05, 0.08, 0.06, 0.01), M.dark, oscTop, [sx + 0.05, R + 0.25, 0]); }
  for (const [hx, hz, w, h] of [[X(-1.2), -tw * 0.18, 0.5, 0.4], [X(-1.2), tw * 0.16, 0.42, 0.36], [X(-2.05), 0, 0.6, 0.5]]) {
    add(chamferBox(w, 0.06, h, 0.02), Hm.shade, oscTop, [hx, R + 0.02, hz]);
    add(chamferBox(w * 0.8, 0.04, h * 0.8, 0.01), Hm.paint, oscTop, [hx, R + 0.06, hz]);
  }
  for (const [vx, vz] of [[X(-1.6), -tw * 0.33], [X(-1.6), tw * 0.33], [X(-0.85), tw * 0.33]]) {
    add(chamferBox(0.22, 0.12, 0.2, 0.02), Hm.shade, oscTop, [vx, R + 0.05, vz]);
    add(chamferBox(0.04, 0.06, 0.14, 0.01), Hm.glass, oscTop, [vx + 0.11, R + 0.07, vz]);
  }
  for (const sg of [-1, 1]) {
    const ax = X(-2.5), az = sg * tw * 0.27;
    add(cylY(0.09, 0.11, 0.14, 8), M.dark, oscTop, [ax, R + 0.07, az], smooth);
    add(cylY(0.016, 0.026, 2.0, 4), M.dark, oscTop, [ax, R + 1.1, az], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, ay } = C;
  // the turret group sits at the casemate's front edge on the hull roof; the front plate leans back from there
  const y = d.th * (d.gunH ?? 0.45), slope = ((0.5 - TF) * d.tl) / d.th, fA = Math.atan(slope), faceX = -slope * y;
  const trun = d.gunX ?? 0.1;   // barrel origin relative to the turret group
  // raised box mantlet lying on the front plate: rounded, leaning back with it, a round gun port in its face
  const mw = 1.0, mh = 0.86, mt = 0.28;
  const n = [Math.cos(fA), Math.sin(fA)], u = [-Math.sin(fA), Math.cos(fA)];   // front plate: outward normal, up the plate (x, y)
  const sOff = -0.8 * (n[1] * mt) / u[1];   // slid down the plate so the gun comes out of the box face, a little below its middle
  const mx = faceX + n[0] * mt / 2 + u[0] * sOff, my = y + n[1] * mt / 2 + u[1] * sOff;
  add(chamferBox(mt, mh, mw, 0.08), Hm.paint, turret, [mx, my, 0]).rotation.z = fA;
  for (const sg of [-1, 1]) for (const e of [-1, 1]) add(chamferBox(0.04, 0.04, 0.04, 0.008), Hm.shade, turret, [mx + n[0] * mt / 2 + u[0] * e * mh * 0.36, my + n[1] * mt / 2 + u[1] * e * mh * 0.36, sg * mw * 0.4]).rotation.z = fA;
  const px = faceX + mt / Math.cos(fA) - 0.02;
  add(cylX(gr * 2.0, gr * 2.15, 0.2, 16), Hm.shade, turret, [px, y, 0], smooth);
  add(cylX(gr * 1.7, gr * 1.7, 0.22, 16), Hm.paint, turret, [px + 0.06, y, 0], smooth);
  // barrel: thick sleeve out of the port, a stepped collar, long tube, cylindrical brake with three slots a side
  const s0 = px - trun, e0 = s0 + 0.95;
  add(cylX(gr * 1.4, gr * 1.55, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.6, gr * 1.6, 0.06, 12), Hm.shade, barrel, [e0, ay, 0], smooth);
  const bL = gr * 4.2, bx = gl - bL / 2 + 0.1;
  add(cylX(gr * 1.0, gr * 1.2, bx - bL / 2 - e0, 12), Hm.paint, barrel, [(e0 + bx - bL / 2) / 2, ay, 0], smooth);
  add(cylX(gr * 1.7, gr * 1.7, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.8, gr * 1.8, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 1.8, gr * 1.8, 0.06, 12), Hm.shade, barrel, [bx - bL / 2 + 0.03, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.16, gr * 1.4, 0.05, 0.008), M.dark, barrel, [bx - bL * 0.28 + k * bL * 0.26, ay, sg * gr * 1.68]);
  return gl + 0.13;
}
