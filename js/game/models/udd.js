/**
 * Udd, the Swedish tank destroyer: its own model, built to the concept art (an original design, in-game name kept).
 * A turretless wedge: a very long glacis at about 12° from horizontal over a short lower plate, the gun fixed in the hull
 * (aimed by turning the tracks and pitching the suspension). Bar-frame stowage racks with headlights across the nose,
 * D-ring shackles; wide side armour panels with bolted seams, their fronts cut back along the glacis, over five big road
 * wheels with a raised idler; a ridge along the centre of the glacis housing the gun, a square collar where it emerges,
 * raised hatch boxes on the front corners, periscopes with blue glass, a remote machine-gun station, a commander's cupola
 * with glass, two antennas, engine grilles at the rear, strapped boxes on the rear sides, tail lights and grilles on the
 * rear plate. Long, slim gun with a thick muzzle sleeve. Swedish three-tone camouflage.
 * The centre ridge is the fixed casemate (spec turret 'casemate'): BOTTOM/TOP give its plates.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { loft, habichtMaterials } from './habicht.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Centre ridge outline at its foot and at its top (fractions of tl x tw): a sloped front, the sides leaning in. */
export const BOTTOM = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
export const TOP = [[-0.5, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.5, 0.4]];
export const HULL = true;
export const NO_FENDER_KIT = true;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#6b7046', { camo: ['#8f895a', '#52573c', 1.0] }),
    shade: paperMaterial('#4f5236'),
    wheel: paperMaterial('#74744b'),
    trackPlain: paperMaterial('#594536'),
    canvas: paperMaterial('#7d7a4c'),
    strap: paperMaterial('#4a4632'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Hull cross-section, right half, from the belly up (z, y): track tunnel, a shelf over the track, the tall side panel, a bevelled roof edge. */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz * 0.5, 0.42], [iz, 0.42], [iz, ft], [W2 + 0.04, ft], [W2 + 0.04, H - 0.3], [W2 - 0.12, H - 0.07], [W2 - 0.32, H], [0.5, H]];
}

/** Very long glacis (about 12° from horizontal) from a low nose, a short lower plate, a near-vertical rear. */
export function shellGeometry(d) {
  const noseY = d.H * 0.6;
  return loftShell(d, { half: halfSection(d), noseY, runG: d.L / 2 - 0.5, lfpRun: 0.35, rearTopRun: 0.25, rearTopDrop: 0.06, rearBotRun: 0.35, rearBotRise: 0.3 });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, x1 = L / 2, xg = x1 - runG;
  const onG = (x, z, out = 0) => [x + Math.sin(gA) * out, yTop(x) + Math.cos(gA) * out, z];
  // side armour panels: a skirt strip down over the track top, bolted vertical seams, a horizontal seam
  for (const sg of [-1, 1]) {
    const z = sg * (W2 + 0.05), xa = -L / 2 + 0.15, xb = x1 - 0.65;
    add(chamferBox(xb - xa, 0.24, 0.06, 0.015), Hm.paint, body, [(xa + xb) / 2, ft - 0.1, z]);
    add(chamferBox(xb - xa, 0.035, 0.03, 0.008), Hm.shade, body, [(xa + xb) / 2, ft + 0.02, z + sg * 0.005]);
    for (let k = 0; k <= 8; k++) {
      const x = xa + 0.1 + ((xb - xa - 0.2) * k) / 8, top = Math.min(H - 0.32, yTop(x) - 0.06);
      if (top < ft + 0.1) continue;
      add(chamferBox(0.035, top - ft + 0.25, 0.025, 0.008), Hm.shade, body, [x, (top + ft - 0.25) / 2, z]);
    }
    add(chamferBox(L * 0.7, 0.035, 0.025, 0.008), Hm.shade, body, [-L * 0.12, (ft + H - 0.3) / 2, z]);
    // front corner of the track: a short sloped guard over the idler; a rear mud flap
    const gm = add(chamferBox(0.5, 0.06, d.trackW + 0.08, 0.02), Hm.paint, rg, [x1 - 0.32, ft - 0.08, sg * (W2 - d.trackW / 2 + 0.02)]); gm.rotation.z = -0.35;
    add(chamferBox(0.05, 0.26, d.trackW + 0.08, 0.015), Hm.paint, rg, [-L / 2 + 0.04, ft - 0.12, sg * (W2 - d.trackW / 2 + 0.02)]);
  }
  // bar-frame stowage racks across the nose either side of the gun, headlights in their lower corners, D-ring shackles
  const ny = noseY, rx = x1 + 0.08;
  for (const sg of [-1, 1]) {
    const z0 = sg * 0.32, z1 = sg * (W2 - 0.15), zc = (z0 + z1) / 2, wz = Math.abs(z1 - z0), rh = 0.5;
    add(chamferBox(0.06, 0.05, wz, 0.012), M.steel, body, [rx, ny + rh, zc]);
    add(chamferBox(0.06, 0.05, wz, 0.012), M.steel, body, [rx, ny + 0.06, zc]);
    for (let k = 0; k <= 9; k++) add(chamferBox(0.04, rh, 0.035, 0.008), M.steel, body, [rx, ny + rh / 2 + 0.03, z0 + ((z1 - z0) * k) / 9]);
    for (const zz of [z0, z1]) add(chamferBox(0.32, 0.05, 0.05, 0.01), M.steel, body, [rx - 0.16, ny + rh - 0.02, zz]);
    const lz = sg * (W2 - 0.55);
    add(chamferBox(0.12, 0.16, 0.32, 0.025), M.dark, body, [rx + 0.02, ny + 0.16, lz]);
    add(chamferBox(0.03, 0.11, 0.26, 0.01), Hm.lamp, body, [rx + 0.085, ny + 0.16, lz]);
    const dz = sg * 0.72, ly = (0.42 + noseY) / 2;
    add(chamferBox(0.12, 0.16, 0.2, 0.02), M.steel, body, [x1 - 0.05, ly + 0.08, dz]);
    add(new THREE.TorusGeometry(0.11, 0.032, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x1 + 0.05, ly - 0.06, dz], smooth).rotation.z = 0.4;
  }
  // raised hatch boxes on the front corners of the deck, periscopes with blue glass behind them
  for (const sg of [-1, 1]) {
    const bx = xg + 0.9, bz = sg * (W2 - 0.55);
    const b = add(chamferBox(1.0, 0.24, 0.6, 0.04), Hm.paint, body, onG(bx, bz, 0.1)); b.rotation.z = -gA;
    const lid = add(chamferBox(0.6, 0.05, 0.5, 0.015), Hm.shade, body, onG(bx - 0.1, bz, 0.24)); lid.rotation.z = -gA;
  }
  for (const z of [-0.75, -0.5]) {
    add(chamferBox(0.2, 0.12, 0.2, 0.025), Hm.shade, body, [xg + 0.12, H + 0.06, z]);
    add(chamferBox(0.03, 0.06, 0.15, 0.008), Hm.glass, body, [xg + 0.23, H + 0.08, z]);
  }
  // remote machine-gun station on a ring (left of the ridge), commander's cupola with glass (right), hatches
  { const mx = xg - 0.95, mz = -0.55;
    add(cylY(0.26, 0.3, 0.08, 12), Hm.shade, body, [mx, H + 0.04, mz], smooth);
    add(cylY(0.08, 0.1, 0.16, 8), M.dark, body, [mx, H + 0.16, mz], smooth);
    add(chamferBox(0.36, 0.26, 0.3, 0.03), Hm.paint, body, [mx, H + 0.37, mz]);
    add(chamferBox(0.03, 0.1, 0.12, 0.01), Hm.glass, body, [mx + 0.19, H + 0.4, mz + 0.06]);
    add(chamferBox(0.26, 0.12, 0.1, 0.02), M.dark, body, [mx + 0.2, H + 0.32, mz - 0.11]);
    add(cylX(0.03, 0.035, 0.6, 6), M.dark, body, [mx + 0.6, H + 0.33, mz - 0.11], smooth);
    const cx = xg - 1.75, cz = 0.62;
    add(cylY(0.36, 0.4, 0.1, 12), Hm.paint, body, [cx, H + 0.05, cz], smooth);
    add(chamferBox(0.56, 0.2, 0.5, 0.04), Hm.paint, body, [cx, H + 0.2, cz]);
    for (const e of [-0.12, 0.12]) add(chamferBox(0.04, 0.1, 0.16, 0.01), Hm.glass, body, [cx + 0.29, H + 0.21, cz + e]);
    for (const sg of [-1, 1]) add(chamferBox(0.3, 0.1, 0.04, 0.01), Hm.glass, body, [cx, H + 0.21, cz + sg * 0.26]);
    add(chamferBox(0.46, 0.04, 0.42, 0.01), Hm.shade, body, [cx, H + 0.32, cz]);
    add(cylY(0.12, 0.13, 0.12, 10), Hm.shade, body, [cx + 0.5, H + 0.06, cz + 0.35], smooth);
    add(cylY(0.22, 0.24, 0.05, 12), Hm.shade, body, [xg - 1.6, H + 0.02, -0.55], smooth); }
  // engine deck: two louvred grilles at the rear; antennas on the rear corners
  const gx = -L / 2 + 0.85;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.1, 0.07, 0.95, 0.03), Hm.shade, body, [gx, H + 0.02, sg * 0.55]);
    add(chamferBox(0.96, 0.04, 0.82, 0.01), M.dark, body, [gx, H + 0.05, sg * 0.55]);
    for (let k = 0; k < 10; k++) add(chamferBox(0.06, 0.04, 0.8, 0.01), Hm.shade, body, [gx - 0.43 + k * 0.095, H + 0.07, sg * 0.55]).rotation.z = 0.35;
    const ax = -L / 2 + 0.35, az = sg * (W2 - 0.45);
    add(cylY(0.07, 0.09, 0.16, 6), M.dark, body, [ax, H + 0.08, az], smooth);
    add(cylY(0.016, 0.024, 2.3, 4), M.dark, body, [ax, H + 1.3, az], smooth);
    // strapped box on the upper rear side, a small box on the deck corner
    const sz = sg * (W2 + 0.2);
    add(chamferBox(1.2, 0.34, 0.3, 0.08), Hm.canvas, body, [-L / 2 + 1.05, H - 0.3, sz]);
    for (const e of [-0.4, 0, 0.4]) add(chamferBox(0.05, 0.36, 0.32, 0.01), Hm.strap, body, [-L / 2 + 1.05 + e, H - 0.3, sz]);
    add(chamferBox(0.36, 0.2, 0.3, 0.03), Hm.paint, body, [-L / 2 + 0.3, H + 0.1, sg * (W2 - 0.2)]);
  }
  // rear plate: two grilles high up, tail lights on the corners, shackles and a tow hook
  const bx = -L / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.05, 0.3, 0.9, 0.015), Hm.shade, body, [bx - 0.02, H - 0.24, sg * 0.5]);
    for (let k = 0; k < 4; k++) add(chamferBox(0.03, 0.03, 0.82, 0.008), M.dark, body, [bx - 0.05, H - 0.34 + k * 0.07, sg * 0.5]);
    add(chamferBox(0.08, 0.16, 0.3, 0.02), M.dark, body, [bx - 0.01, H - 0.4, sg * (W2 - 0.2)]);
    add(chamferBox(0.04, 0.12, 0.24, 0.015), Hm.tail, body, [bx - 0.05, H - 0.4, sg * (W2 - 0.2)]);
    add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [bx - 0.08, 0.62, sg * innerHalf * 0.6], smooth);
  }
  add(chamferBox(0.1, 0.22, 0.12, 0.02), M.steel, body, [bx - 0.05, 0.7, 0]);
}

/** The centre ridge (fixed): its plated part above the deck, a sloped block below running down into the glacis, the flags. */
export function turret(C) {
  const { add, smooth, HM: Hm, d, oscTop: g, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th, sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  add(loft(sc(BOTTOM), sc(TOP), 0, th), Hm.paint, g);
  add(loft([[-tl / 2, -tw / 2], [tl / 2, -tw / 2], [tl / 2, tw / 2], [-tl / 2, tw / 2]], sc(BOTTOM), -0.6, 0.001), Hm.paint, g);
  add(chamferBox(tl * 0.7, 0.04, tw * 0.6, 0.01), Hm.shade, g, [-tl * 0.1, th + 0.01, 0]);
  for (let k = 0; k < 3; k++) add(chamferBox(0.06, 0.04, tw * 0.7, 0.01), Hm.shade, g, [-tl * 0.35 + k * 0.4, th + 0.02, 0]);
  // nation flags on the hull side panels (the ridge's group is centred over the hull)
  for (const sg of [-1, 1]) {
    const h = 0.42, p = new THREE.PlaneGeometry(h * 1.6, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, g, [-0.4 - d.tx, -0.55, sg * (d.W / 2 + 0.05)], smooth);
  }
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * d.gunH;
  // square collar block where the gun leaves the hull, a round sleeve in front of it
  add(chamferBox(0.6, 0.46, 0.56, 0.05), Hm.paint, turret, [tf - 0.05, y, 0]);
  add(chamferBox(0.62, 0.05, 0.58, 0.015), Hm.shade, turret, [tf - 0.05, y + 0.2, 0]);
  add(cylX(gr * 1.25, gr * 1.4, 0.3, 12), Hm.paint, turret, [tf + 0.4, y, 0], smooth);
  // barrel: the slim tube from the collar, a thick sleeve over its last part, the open muzzle
  const s0 = tf + 0.5 - (tf + d.gunX), span = gl - s0, at = (f) => s0 + span * f;
  add(cylX(gr * 0.78, gr * 0.85, span * 0.76, 12), Hm.paint, barrel, [at(0.38), ay, 0], smooth);
  add(cylX(gr * 1.02, gr * 1.02, span * 0.24, 12), Hm.paint, barrel, [at(0.88), ay, 0], smooth);
  for (const f of [0.76, 0.995]) add(cylX(gr * 1.08, gr * 1.08, 0.05, 12), Hm.shade, barrel, [at(f), ay, 0], smooth);
  add(cylX(gr * 0.6, gr * 0.6, 0.03, 12), M.dark, barrel, [gl + 0.01, ay, 0], { lines: false });
  return gl + 0.03;
}
