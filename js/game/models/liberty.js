/**
 * Liberty, the American medium tank: its own model, built to the concept art (an original design, in-game name kept).
 * A cast hull (shell.js) with a nose rounded in plan and in profile, wide fenders over the tracks with boxy front
 * guards, headlights in brush guards, D-ring shackles, a white star on the glacis, six road wheels with the track's top
 * run open under the fenders; stowage boxes, jerrycans and a tool tube on the fenders, a big louvred engine deck, a
 * grilled rear plate and red tail lights. A rounded cast turret with a long bustle, a broad mantlet with a rounded
 * front and a coaxial gun, rangefinder blisters at the front corners, a tall commander's cupola ringed with glass with
 * a machine gun on a post beside it, a loader's periscope box, grab rails, canvas bags on the bustle and two antennas.
 * 90 mm-style gun with a bore evacuator and a big cylindrical blast deflector. Olive drab with dark bands.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { habichtMaterials } from './habicht.js';
import { stack } from './volkov.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Turret rings (fractions of tl x tw): an egg seen from above, narrowing to the mantlet, the bustle kept wide. */
const RING = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [c * 0.5, s * 0.5 * (c > 0 ? 1 - 0.3 * c * c : 1 - 0.12 * c * c)];
});
const scaleRing = (k, dx = 0, kz = k) => RING.map(([x, z]) => [x * k + dx, z * kz]);
export const BOTTOM = RING;
export const TOP = scaleRing(0.76, -0.03, 0.74);   // hit plates from the ring to the roof edge: the mean slope of the casting
// rounded casting: walls that bulge a little, then roll over into a domed roof
const LEVELS = [[RING, 0], [scaleRing(1.0, 0, 1.0), 0.22], [scaleRing(0.97, -0.005, 0.96), 0.5], [scaleRing(0.89, -0.015, 0.87), 0.78], [TOP, 0.94], [scaleRing(0.62, -0.04, 0.6), 1]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#7d7646', { camo: ['#8a8352', '#625d36', 1.0] }),
    shade: paperMaterial('#555231'),
    wheel: paperMaterial('#7a7446'),
    trackPlain: paperMaterial('#5a4436'),
    canvas: paperMaterial('#827a4a'),
    strap: paperMaterial('#4a4430'),
    star: paperMaterial('#f1f0e8', { ink: 0.2 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Flat five-pointed star in the x-y plane (facing +z), outer radius r. */
export function starGeo(r) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.4 : r;
    if (i) sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return new THREE.ShapeGeometry(sh);
}

/**
 * Hull cross-section, right half, from the belly up (z, y): the belly, the track tunnel, a wide fender over the track,
 * the upper hull wall set in from the fender edge, a rounded roof edge. Extra points across the belly and the roof
 * let the nose round off in plan.
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03, wz = W2 - 0.42;
  return [[iz * 0.35, 0.42], [iz * 0.7, 0.42], [iz, 0.42], [iz, ft], [W2 + 0.05, ft], [W2 + 0.05, ft + 0.07], [wz + 0.04, ft + 0.09], [wz, H - 0.12], [wz - 0.1, H - 0.02], [wz - 0.22, H], [wz * 0.6, H], [wz * 0.3, H]];
}

/** Rounded cast nose: the glacis rolls down into the lower plate, and the whole front curves back toward the sides. */
export function shellGeometry(d, o = {}) {
  return loftShell(d, { half: halfSection(d), noseY: 0.78, runG: 1.55, lfpRun: 0.55, curve: 1.6, round: 0.55,
    rearTopRun: 0.3, rearTopDrop: 0.08, rearBotRun: 0.4, rearBotRise: 0.3, ...o });
}

/**
 * The hull and its fittings. o (Goliath): shell = loft options over the Liberty's, boxes = fender boxes [x, length,
 * height], jerrycans / tube false leave those out.
 */
export function hull(C, o = {}) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d, o.shell), { noseY, runG, yTop, px } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, ft = 2 * (d.wheelR + 0.1) + 0.03, fw = d.trackW + 0.12, fz = W2 - d.trackW / 2 + 0.03;
  const gslope = (x) => Math.atan2(yTop(x - 0.05) - yTop(x + 0.05), 0.1);   // local glacis angle
  // boxy front guards over the idlers (two sloped segments and a front face), sloped rear fender ends
  for (const sg of [-1, 1]) {
    const z = sg * fz, x0 = L / 2 - 0.4;
    for (let k = 0; k < 2; k++) { const m = add(chamferBox(0.42, 0.07, fw, 0.02), Hm.paint, rg, [x0 - 0.12 - k * 0.4, ft - 0.04 + k * 0.09, z]); m.rotation.z = -0.22; }
    add(chamferBox(0.07, 0.26, fw, 0.02), Hm.paint, rg, [x0 + 0.1, ft - 0.16, z]);
    for (let k = 0; k < 3; k++) add(chamferBox(0.02, 0.26, 0.035, 0.005), Hm.shade, rg, [x0 + 0.14, ft - 0.16, z + (k - 1) * fw * 0.3]);
    const r = add(chamferBox(0.45, 0.06, fw, 0.02), Hm.paint, rg, [-L / 2 + 0.05, ft - 0.03, z]); r.rotation.z = -0.35;
    // fender edge strip with bolts along it
    add(chamferBox(L - 1.0, 0.05, 0.04, 0.012), Hm.shade, body, [-0.1, ft + 0.035, sg * (W2 + 0.07)]);
  }
  // white star on the glacis
  { const x = L / 2 - runG * 0.42, a = gslope(x), st = add(starGeo(0.3).rotateY(Math.PI / 2), Hm.star, body, [px(x, 0) + Math.sin(a) * 0.025, yTop(x) + Math.cos(a) * 0.025, 0], { lines: false });
    st.rotation.z = Math.PI / 2 - a; }
  // headlights in brush guards on the glacis corners
  for (const sg of [-1, 1]) {
    const x0 = L / 2 - runG * 0.38, z = sg * 0.78, x = px(x0, z), y = yTop(x0);
    add(chamferBox(0.16, 0.12, 0.2, 0.03), Hm.shade, body, [x - 0.04, y + 0.05, z]);
    add(cylX(0.12, 0.13, 0.16, 10), Hm.shade, body, [x + 0.04, y + 0.16, z], smooth);
    add(cylX(0.095, 0.095, 0.03, 10), Hm.lamp, body, [x + 0.125, y + 0.16, z], smooth);
    for (const e of [-0.16, 0.16]) add(chamferBox(0.04, 0.3, 0.035, 0.008), M.steel, body, [x + 0.08, y + 0.15, z + e]);
    add(new THREE.TorusGeometry(0.16, 0.018, 4, 10, Math.PI).rotateY(Math.PI / 2), M.steel, body, [x + 0.16, y + 0.18, z], smooth);
    add(chamferBox(0.035, 0.035, 0.34, 0.008), M.steel, body, [x + 0.17, y + 0.08, z]);
  }
  // big D-ring shackles on the lower plate
  const ly = 0.42 + (noseY - 0.42) * 0.55;
  for (const sg of [-1, 1]) {
    const z = sg * 0.6, x = px(L / 2 - 0.12, z);
    add(chamferBox(0.14, 0.16, 0.22, 0.02), M.steel, body, [x, ly + 0.06, z]);
    add(new THREE.TorusGeometry(0.12, 0.034, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x + 0.1, ly - 0.08, z], smooth).rotation.z = 0.4;
  }
  // tow cable looped across the top of the glacis, a driver's hatch with periscopes
  { const xc = L / 2 - runG + 0.15;
    add(cylZ(0.03, W2 * 1.1, 6), Hm.strap, body, [xc, H + 0.03, 0], smooth);
    for (const sg of [-1, 1]) add(new THREE.TorusGeometry(0.08, 0.025, 4, 8).rotateX(Math.PI / 2), Hm.strap, body, [xc, H + 0.03, sg * W2 * 0.58], smooth);
    add(cylY(0.24, 0.26, 0.05, 12), Hm.shade, body, [xc - 0.35, H + 0.02, -W2 * 0.35], smooth);
    for (const e of [-0.1, 0.1]) add(chamferBox(0.08, 0.08, 0.1, 0.015), Hm.glass, body, [xc - 0.12, H + 0.05, -W2 * 0.35 + e]); }
  // fender stowage: big strapped boxes ahead of and behind the turret, jerrycans, a tool tube between them
  const fy = ft + 0.09, sz = W2 - 0.2;
  for (const sg of [-1, 1]) {
    const z = sg * sz;
    for (const [bx, bl, bh] of o.boxes || [[d.tx + d.tl * 0.5 - 0.15, 0.85, 0.36], [d.tx - d.tl * 0.45, 0.95, 0.36], [-L / 2 + 0.55, 0.5, 0.3]]) {
      add(chamferBox(bl, bh, 0.34, 0.03), Hm.paint, body, [bx, fy + bh / 2, z]);
      add(chamferBox(bl + 0.02, 0.04, 0.36, 0.01), Hm.shade, body, [bx, fy + bh - 0.05, z]);
      for (const e of [-0.3, 0.3]) add(chamferBox(0.04, bh + 0.02, 0.36, 0.01), Hm.strap, body, [bx + e * bl, fy + bh / 2, z]);
    }
    const jx = d.tx - d.tl * 0.05;
    if (o.jerrycans !== false) for (let k = 0; k < 2; k++) { add(chamferBox(0.16, 0.34, 0.26, 0.025), Hm.shade, body, [jx + k * 0.19, fy + 0.17, z]); add(chamferBox(0.04, 0.05, 0.05, 0.01), M.dark, body, [jx + k * 0.19, fy + 0.36, z]); }
    if (o.tube !== false) add(cylX(0.06, 0.06, 0.9, 8), Hm.paint, body, [d.tx + d.tl * 0.17, fy + 0.08, z], smooth);
  }
  // engine deck: a big louvred grille across the deck, a smaller one ahead, filler caps
  const gx = -L / 2 + 0.95;
  add(chamferBox(1.2, 0.08, (W2 - 0.42) * 1.6, 0.03), Hm.shade, body, [gx, H + 0.02, 0]);
  add(chamferBox(1.05, 0.04, (W2 - 0.42) * 1.48, 0.01), M.dark, body, [gx, H + 0.05, 0]);
  for (let k = 0; k < 11; k++) add(chamferBox(0.06, 0.04, (W2 - 0.42) * 1.46, 0.01), Hm.shade, body, [gx - 0.47 + k * 0.094, H + 0.07, 0]).rotation.z = 0.35;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.36, 0.06, 0.55, 0.02), Hm.shade, body, [gx + 0.85, H + 0.02, sg * 0.45]);
    for (let k = 0; k < 4; k++) add(chamferBox(0.04, 0.03, 0.48, 0.008), M.dark, body, [gx + 0.73 + k * 0.08, H + 0.055, sg * 0.45]);
    add(cylY(0.07, 0.08, 0.06, 8), Hm.shade, body, [gx + 0.85, H + 0.03, sg * 0.95], smooth);
  }
  // rear plate: big grille doors, red tail lights on the fender ends, shackles and a tow pintle
  const rx = -L / 2;
  add(chamferBox(0.06, 0.4, (W2 - 0.42) * 1.6, 0.02), Hm.shade, body, [rx - 0.02, H - 0.3, 0]);
  for (let k = 0; k < 5; k++) add(chamferBox(0.04, 0.035, (W2 - 0.42) * 1.5, 0.008), M.dark, body, [rx - 0.05, H - 0.46 + k * 0.08, 0]);
  add(chamferBox(0.12, 0.2, 0.14, 0.02), M.steel, body, [rx - 0.06, 0.62, 0]);
  for (const sg of [-1, 1]) {
    add(chamferBox(0.1, 0.16, 0.26, 0.02), M.dark, body, [rx + 0.02, ft + 0.2, sg * fz]);
    add(chamferBox(0.04, 0.12, 0.2, 0.015), Hm.tail, body, [rx - 0.03, ft + 0.2, sg * fz]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.08, 0.58, sg * innerHalf * 0.55], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  add(stack(LEVELS.map(([r, y]) => [r.map(([x, z]) => [x * tl, z * tw]), y * th])), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 16), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  // side wall at height y, at the widest point (RING[4/5] sit near the side)
  const sideZ = (y) => { const f = y / th; for (let k = 0; k < LEVELS.length - 1; k++) { const [r0, y0] = LEVELS[k], [r1, y1] = LEVELS[k + 1]; if (f <= y1) { const z0 = Math.max(...r0.map((p) => p[1])), z1 = Math.max(...r1.map((p) => p[1])); return tw * (z0 + ((f - y0) / (y1 - y0)) * (z1 - z0)); } } return tw * 0.3; };
  const lean = Math.atan2(sideZ(th * 0.45) - sideZ(th * 0.75), th * 0.3);
  for (const sg of [-1, 1]) {
    // star, a grab rail along the upper side, a rangefinder blister at the front corner, canvas bags on the bustle
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [tl * 0.02, th * 0.5, sg * (sideZ(th * 0.5) + 0.015)], smooth).rotation.x = -sg * lean;
    const ry = th * 0.8, rz = sg * (sideZ(ry) + 0.03);
    add(cylX(0.022, 0.022, tl * 0.5, 5), M.steel, oscTop, [-tl * 0.05, ry, rz], smooth);
    for (const e of [-0.27, 0.17]) add(chamferBox(0.04, 0.05, 0.06, 0.01), M.steel, oscTop, [tl * e, ry, rz - sg * 0.02]);
    const bz = sg * (sideZ(th * 0.75) - 0.02);
    add(cylZ(0.11, 0.16, 10), Hm.shade, oscTop, [tl * 0.27, th * 0.75, bz], smooth);
    add(cylZ(0.08, 0.05, 10), M.dark, oscTop, [tl * 0.27, th * 0.75, bz + sg * 0.09], { lines: false });
    add(chamferBox(0.75, th * 0.5, 0.26, 0.08), Hm.canvas, oscTop, [-tl * 0.33, th * 0.45, sg * (sideZ(th * 0.45) + 0.06)]);
    for (const e of [-0.22, 0.22]) add(chamferBox(0.04, th * 0.52, 0.28, 0.01), Hm.strap, oscTop, [-tl * 0.33 + e, th * 0.45, sg * (sideZ(th * 0.45) + 0.06)]);
  }
  // bustle rack across the back with a rolled tarp
  const bx = -tl * 0.5 - 0.06;
  add(chamferBox(0.36, 0.05, tw * 0.72, 0.01), M.steel, oscTop, [bx, th * 0.55, 0]);
  for (const sg of [-1, 1]) add(chamferBox(0.36, 0.05, 0.05, 0.01), M.steel, oscTop, [bx, th * 0.75, sg * tw * 0.36]);
  add(cylZ(0.13, tw * 0.6, 10), Hm.canvas, oscTop, [bx - 0.05, th * 0.7, 0], smooth);
  for (const z of [-0.2, 0.2]) add(cylZ(0.14, 0.05, 10), Hm.strap, oscTop, [bx - 0.05, th * 0.7, z * tw], smooth);
  // tall commander's cupola ringed with glass (left of centre, toward the rear), a machine gun on a post beside it
  const cx = -tl * 0.14, cz = -tw * 0.1, ry = th;
  add(cylY(0.46, 0.5, 0.12, 16), Hm.paint, oscTop, [cx, ry + 0.02, cz], smooth);
  add(cylY(0.4, 0.44, 0.24, 16), Hm.paint, oscTop, [cx, ry + 0.2, cz], smooth);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; add(chamferBox(0.05, 0.11, 0.2, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.41, ry + 0.21, cz + Math.sin(a) * 0.41]).rotation.y = -a; }
  add(cylY(0.36, 0.41, 0.07, 16), Hm.shade, oscTop, [cx, ry + 0.355, cz], smooth);
  add(cylY(0.2, 0.22, 0.04, 12), Hm.paint, oscTop, [cx - 0.04, ry + 0.41, cz], smooth);
  const mx = -tl * 0.02, mz = tw * 0.2;
  add(cylY(0.13, 0.15, 0.06, 8), Hm.shade, oscTop, [mx, ry + 0.03, mz], smooth);
  add(cylY(0.04, 0.05, 0.42, 6), M.dark, oscTop, [mx, ry + 0.27, mz], smooth);
  add(chamferBox(0.3, 0.18, 0.18, 0.025), Hm.paint, oscTop, [mx, ry + 0.55, mz]);
  add(chamferBox(0.22, 0.14, 0.04, 0.01), Hm.shade, oscTop, [mx + 0.02, ry + 0.56, mz + 0.11]);
  add(cylX(0.03, 0.035, 0.7, 6), M.dark, oscTop, [mx + 0.5, ry + 0.57, mz], smooth);
  add(cylX(0.045, 0.045, 0.1, 6), M.dark, oscTop, [mx + 0.83, ry + 0.57, mz], smooth);
  // loader's periscope box (right front), a hatch, a vent; two antennas at the rear
  const lx = tl * 0.17, lz = tw * 0.26;
  add(chamferBox(0.3, 0.16, 0.3, 0.03), Hm.paint, oscTop, [lx, ry + 0.05, lz]);
  add(chamferBox(0.035, 0.07, 0.22, 0.008), Hm.glass, oscTop, [lx + 0.16, ry + 0.07, lz]);
  add(cylY(0.22, 0.24, 0.05, 12), Hm.shade, oscTop, [-tl * 0.2, ry, tw * 0.2], smooth);
  add(cylY(0.07, 0.09, 0.08, 8), M.dark, oscTop, [tl * 0.12, ry - 0.01, -tw * 0.16], smooth);
  for (const [az, len] of [[-0.24, 2.3], [0.24, 1.8]]) {
    const ax = -tl * 0.36;
    add(cylY(0.06, 0.08, 0.14, 6), M.dark, oscTop, [ax, ry - 0.02, az * tw], smooth);
    add(cylY(0.014, 0.022, len, 4), M.dark, oscTop, [ax, ry + len / 2, az * tw], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * (d.gunH ?? 0.45), faceX = tf - 0.12;
  // broad mantlet: a block with a rounded front, a coaxial gun to the right, a collar round the main gun
  const mw = Math.min(d.tw * 0.4, 0.82), mh = d.th * 0.62;
  add(chamferBox(0.34, mh, mw, 0.05), Hm.paint, turret, [faceX, y, 0]);
  add(cylZ(mh / 2, mw, 14), Hm.paint, turret, [faceX + 0.17, y, 0], smooth);
  for (const sg of [-1, 1]) add(chamferBox(0.36, mh * 0.85, 0.04, 0.01), Hm.shade, turret, [faceX + 0.05, y, sg * (mw / 2 + 0.01)]);
  const cX = faceX + 0.17 + mh / 2;
  add(cylX(gr * 1.9, gr * 2.1, 0.18, 12), Hm.paint, turret, [cX + 0.05, y, 0], smooth);
  add(cylX(0.05, 0.05, 0.14, 6), M.dark, turret, [cX - 0.02, y + 0.02, mw * 0.3], smooth);
  // barrel: a base sleeve, the tube, a bore evacuator, a big cylindrical blast deflector with a slot either side
  const s0 = cX - (tf + 0.1) + 0.1, span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 1.3, gr * 1.35, span * 0.1, 12), Hm.paint, barrel, [at(0.05), ay, 0], smooth);
  add(cylX(gr * 0.92, gr * 1.0, span * 0.84, 12), Hm.paint, barrel, [at(0.5), ay, 0], smooth);
  add(cylX(gr * 1.45, gr * 1.45, span * 0.18, 12), Hm.paint, barrel, [at(0.36), ay, 0], smooth);
  for (const f of [0.27, 0.45]) add(cylX(gr * 1.0, gr * 1.45, 0.06, 12), Hm.shade, barrel, [at(f) + (f < 0.3 ? 0.03 : -0.03), ay, 0], smooth);
  const bL = span * 0.15, bx = gl - bL / 2 + 0.06;
  add(cylX(gr * 1.75, gr * 1.75, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.85, gr * 1.85, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) add(chamferBox(bL * 0.5, gr * 1.1, 0.06, 0.01), M.dark, barrel, [bx - bL * 0.05, ay, sg * gr * 1.72]);
  return gl + 0.1;
}
