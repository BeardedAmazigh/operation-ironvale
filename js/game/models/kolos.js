/**
 * Kolos, the Soviet heavy tank: its own model, built to the concept art (an original design, in-game name kept).
 * Long lofted hull (shell.js) with a pike nose (the glacis folds back into a V), hexagonal headlights, D-ring
 * shackles, angled front mudguards; steep sloped upper sides over a side plate with a ledge, a tow cable in clamps
 * along it, seven road wheels; an engine deck with two grilles, fuel drums on the rear deck, twin exhausts and tail
 * lights. A long, low cast turret tapering to a pointed nose round the mantlet, a cupola ringed with glass, a heavy
 * machine gun on a box mount, periscopes, grab rails, stowage boxes and an antenna. Long gun with a big slotted
 * muzzle brake. Olive. Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';
import { habichtMaterials } from './habicht.js';
import { stack } from './volkov.js';
import { shellGeometry as loftShell, shellPlates } from './shell.js';

/** Turret rings (fractions of tl x tw): long and low, its nose narrowing to the mantlet. */
const RING = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [c * 0.5, s * 0.5 * (c > 0 ? 1 - 0.46 * c * c : 1 - 0.22 * c * c)];
});
const scaleRing = (k, dx = 0) => RING.map(([x, z]) => [x * k + dx, z * k]);
export const BOTTOM = RING;
export const TOP = scaleRing(0.66, -0.05);   // the hit plates run from the ring to the roof edge: the mean slope
// low and flat: steep cast sides rounding over into a broad roof
const LEVELS = [[RING, 0], [scaleRing(0.97, -0.005), 0.3], [scaleRing(0.9, -0.018), 0.6], [scaleRing(0.79, -0.035), 0.86], [TOP, 1]];
export const HULL = true;
export const NO_FENDER_KIT = true;
const PIKE = 0.32;

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  return (MATS = {
    ...habichtMaterials(),
    paint: paperMaterial('#7f7642', { camo: ['#8d8450', '#6a6236', 1.4] }),
    shade: paperMaterial('#575130'),
    wheel: paperMaterial('#837a48'),
    trackPlain: paperMaterial('#5c4334'),
    canvas: paperMaterial('#8e8450'),
    strap: paperMaterial('#4f4630'),
    cable: paperMaterial('#5b4030'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/**
 * Hull cross-section, right half, from the belly up (z, y): the track tunnel, a side plate over the top of the road
 * wheels, a ledge, then the wide upper side plate sloping in (about 50°) to a roof two thirds of the width.
 */
function halfSection(d) {
  const W2 = d.W / 2, iz = W2 - d.trackW - 0.02, H = d.H, ft = 2 * (d.wheelR + 0.1) + 0.03;
  return [[iz, 0.42], [iz, ft], [W2 + 0.03, ft], [W2 + 0.03, 0.9], [W2 + 0.09, 0.88], [W2 + 0.11, ft + 0.16], [W2 + 0.06, ft + 0.2], [W2 - 0.6, H - 0.03], [W2 - 0.64, H]];
}

/** Long glacis (20° from horizontal, as before) over a short lower plate, folded into a pike nose; sloped rear. */
export function shellGeometry(d) {
  const noseY = 0.42 + (d.H - 0.42) * 0.38;
  return loftShell(d, { half: halfSection(d), noseY, runG: Math.min(d.L * 0.4, (d.H - noseY) / Math.tan((20 * Math.PI) / 180)), lfpRun: 0.55,
    rearTopRun: 0.5, rearTopDrop: 0.26, rearBotRun: 0.35, rearBotRise: 0.24, pike: PIKE });
}

export function hull(C) {
  const { add, smooth, proxy, M, HM: Hm, d, L, H, innerHalf, body, rg } = C;
  const S = shellGeometry(d), { noseY, runG, yTop, px } = S;
  add(S.geo, Hm.paint, body);
  for (const [zone, g] of shellPlates(S.geo, noseY)) proxy(g, zone, body);
  const W2 = d.W / 2, gA = Math.atan2(H - noseY, runG), ft = 2 * (d.wheelR + 0.1) + 0.03, fw = d.trackW + 0.12, ly0 = ft + 0.2;
  // weld seams along the pike ridge, where the two upper plates (and the two lower plates) meet
  { const sg = add(chamferBox(Math.hypot(runG, H - noseY) + 0.02, 0.05, 0.07, 0.015), Hm.shade, body, [L / 2 - runG / 2, (H + noseY) / 2 + 0.01, 0]); sg.rotation.z = -gA; }
  { const la = Math.atan2(noseY - 0.42, 0.55), sg = add(chamferBox(Math.hypot(0.55, noseY - 0.42), 0.05, 0.07, 0.015), Hm.shade, body, [L / 2 - 0.275, (noseY + 0.42) / 2, 0]); sg.rotation.z = la; }
  // angled front mudguards over the idlers (segmented), short rear flaps
  for (const sg of [-1, 1]) {
    const z = sg * (W2 - d.trackW / 2 + 0.05);
    for (let k = 0; k < 2; k++) { const mg = add(chamferBox(0.36, 0.06, fw, 0.02), Hm.paint, rg, [px(L / 2 - 0.12, z) - k * 0.33, noseY + 0.12 + k * 0.12, z]); mg.rotation.z = -0.38; }
    add(chamferBox(0.05, 0.3, fw, 0.015), Hm.paint, rg, [-L / 2 + 0.08, ft - 0.12, z]);
  }
  // D-ring shackles on the lower plate, near the tracks
  const ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    const z = sg * innerHalf * 0.72, x = px(L / 2 - 0.28, z);
    add(chamferBox(0.16, 0.18, 0.24, 0.025), M.steel, body, [x + 0.02, ly + 0.07, z]);
    add(new THREE.TorusGeometry(0.14, 0.04, 6, 10).rotateY(Math.PI / 2), M.steel, body, [x + 0.15, ly - 0.08, z], smooth).rotation.z = 0.5;
  }
  // hexagonal headlights in raised housings on the upper glacis, near the sides
  for (const sg of [-1, 1]) {
    const x0 = L / 2 - runG * 0.68, z = sg * (W2 - 0.9), x = px(x0, z), y = yTop(x0);
    add(cylX(0.18, 0.2, 0.22, 6), Hm.shade, body, [x + 0.02, y + 0.13, z], smooth);
    add(cylX(0.14, 0.14, 0.04, 6), Hm.lamp, body, [x + 0.14, y + 0.13, z], smooth);
    add(chamferBox(0.1, 0.12, 0.1, 0.02), Hm.shade, body, [x - 0.05, y + 0.03, z]);
  }
  // tow cable in clamps along the ledge on each side, with eyes at the ends
  for (const sg of [-1, 1]) {
    const z = sg * (W2 + 0.1), xa = -L / 2 + 0.7, xb = L / 2 - runG * 0.55;
    add(cylX(0.032, 0.032, xb - xa, 6), Hm.cable, body, [(xa + xb) / 2, ly0 + 0.06, z], smooth);
    for (let k = 0; k <= 4; k++) add(chamferBox(0.06, 0.1, 0.08, 0.015), M.dark, body, [xa + ((xb - xa) * k) / 4, ly0 + 0.04, z]);
    for (const x of [xa - 0.08, xb + 0.08]) add(new THREE.TorusGeometry(0.07, 0.024, 4, 8), Hm.cable, body, [x, ly0 + 0.06, z], smooth);
  }
  // driver's periscope at the top of the glacis
  const pxx = L / 2 - runG + 0.12;
  add(chamferBox(0.24, 0.12, 0.42, 0.025), Hm.shade, body, [pxx, H + 0.06, -W2 * 0.3]);
  add(chamferBox(0.04, 0.07, 0.32, 0.01), Hm.glass, body, [pxx + 0.13, H + 0.07, -W2 * 0.3]);
  // engine deck: two louvred grilles, filler caps; fuel drums lying on the rear corners
  const gx = -L / 2 + 1.3;
  for (const sg of [-1, 1]) {
    add(chamferBox(1.05, 0.08, 0.9, 0.03), Hm.shade, body, [gx, H + 0.02, sg * W2 * 0.33]);
    add(chamferBox(0.9, 0.04, 0.76, 0.01), M.dark, body, [gx, H + 0.05, sg * W2 * 0.33]);
    for (let k = 0; k < 9; k++) add(chamferBox(0.06, 0.04, 0.74, 0.01), Hm.shade, body, [gx - 0.4 + k * 0.1, H + 0.07, sg * W2 * 0.33]).rotation.z = 0.35;
    add(cylY(0.08, 0.09, 0.06, 8), Hm.shade, body, [gx + 0.72, H + 0.03, sg * W2 * 0.33], smooth);
    // (resting on the sloped upper sides)
    const dz = sg * (W2 - 0.15), dy = H - 0.05;
    add(cylX(0.24, 0.24, 0.9, 12), Hm.canvas, body, [-L / 2 + 0.95, dy, dz], smooth);
    for (const e of [-0.3, 0.3]) add(cylX(0.255, 0.255, 0.05, 12), Hm.strap, body, [-L / 2 + 0.95 + e, dy, dz], smooth);
  }
  // rear: twin exhausts, tail lights, shackles, a louvred panel
  const rx = -L / 2, ey = H - 0.5;
  add(chamferBox(0.05, 0.3, W2 * 0.9, 0.015), M.dark, body, [rx - 0.02, H - 0.8, 0]);
  for (const sg of [-1, 1]) {
    add(cylX(0.15, 0.15, 0.3, 10), Hm.shade, body, [rx - 0.12, ey, sg * W2 * 0.42], smooth);
    add(cylX(0.1, 0.1, 0.04, 10), M.dark, body, [rx - 0.28, ey, sg * W2 * 0.42], { lines: false });
    add(chamferBox(0.08, 0.2, 0.32, 0.02), M.dark, body, [rx - 0.02, H - 0.36, sg * (W2 - 0.4)]);
    add(chamferBox(0.04, 0.14, 0.24, 0.015), Hm.tail, body, [rx - 0.07, H - 0.36, sg * (W2 - 0.4)]);
    add(new THREE.TorusGeometry(0.11, 0.034, 5, 10).rotateY(Math.PI / 2), M.steel, body, [rx - 0.1, 0.66, sg * innerHalf * 0.6], smooth);
  }
}

export function turret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  add(stack(LEVELS.map(([r, y]) => [r.map(([x, z]) => [x * tl, z * tw]), y * th])), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 16), Hm.shade, oscTop, [0, 0.03, 0], smooth);
  const sideZ = (y) => { const f = y / th; for (let k = 0; k < LEVELS.length - 1; k++) { const [r0, y0] = LEVELS[k], [r1, y1] = LEVELS[k + 1]; if (f <= y1) return tw * (r0[4][1] + ((f - y0) / (y1 - y0)) * (r1[4][1] - r0[4][1])); } return tw * TOP[4][1]; };
  const lean = Math.atan2(sideZ(th * 0.3) - sideZ(th * 0.65), th * 0.35);
  // star, a grab rail and a stowage box on each side
  for (const sg of [-1, 1]) {
    const h = th * 0.46, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    add(p, markDecal, oscTop, [-tl * 0.05, th * 0.48, sg * (sideZ(th * 0.48) + 0.015)], smooth).rotation.x = -sg * lean;
    add(new THREE.TorusGeometry(0.09, 0.022, 4, 8, Math.PI).rotateX(sg * Math.PI / 2 - sg * lean), M.steel, oscTop, [tl * 0.12, th * 0.72, sg * (sideZ(th * 0.72) + 0.02)], smooth);
    add(chamferBox(0.55, th * 0.45, 0.3, 0.05), Hm.canvas, oscTop, [-tl * 0.38, th * 0.45, sg * (sideZ(th * 0.45) - 0.04)]);
    add(chamferBox(0.04, th * 0.47, 0.32, 0.01), Hm.strap, oscTop, [-tl * 0.38, th * 0.45, sg * (sideZ(th * 0.45) - 0.04)]);
  }
  // cupola ringed with glass (right), a machine gun on a box mount behind it, periscopes, loader's hatch, antenna
  const cx = -tl * 0.06, cz = tw * 0.15, ry = th;
  add(cylY(0.42, 0.46, 0.14, 14), Hm.paint, oscTop, [cx, ry + 0.05, cz], smooth);
  add(cylY(0.34, 0.36, 0.18, 14), Hm.paint, oscTop, [cx, ry + 0.2, cz], smooth);
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; add(chamferBox(0.05, 0.08, 0.15, 0.01), Hm.glass, oscTop, [cx + Math.cos(a) * 0.35, ry + 0.21, cz + Math.sin(a) * 0.35]).rotation.y = -a; }
  add(cylY(0.3, 0.32, 0.05, 14), Hm.shade, oscTop, [cx, ry + 0.31, cz], smooth);
  const mx = -tl * 0.2, mz = -tw * 0.12;
  add(cylY(0.26, 0.28, 0.07, 12), Hm.shade, oscTop, [mx, ry + 0.02, mz], smooth);
  add(cylY(0.05, 0.06, 0.3, 6), M.dark, oscTop, [mx, ry + 0.2, mz], smooth);
  add(chamferBox(0.36, 0.26, 0.26, 0.03), Hm.shade, oscTop, [mx + 0.05, ry + 0.45, mz]);
  add(chamferBox(0.5, 0.12, 0.12, 0.02), M.dark, oscTop, [mx + 0.32, ry + 0.46, mz]);
  add(cylX(0.035, 0.04, 0.8, 6), M.dark, oscTop, [mx + 0.95, ry + 0.47, mz], smooth);
  for (const z of [-tw * 0.2, tw * 0.02]) {
    add(chamferBox(0.26, 0.16, 0.3, 0.03), Hm.shade, oscTop, [tl * 0.12, ry + 0.02, z]);
    add(chamferBox(0.04, 0.08, 0.22, 0.01), Hm.glass, oscTop, [tl * 0.12 + 0.14, ry + 0.04, z]);
  }
  add(cylY(0.07, 0.09, 0.12, 6), M.dark, oscTop, [-tl * 0.3, th * 0.93, tw * 0.2], smooth);
  add(cylY(0.016, 0.024, 2.4, 4), M.dark, oscTop, [-tl * 0.3, th * 0.93 + 1.25, tw * 0.2], smooth);
}

export function gun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // cast mantlet hub in the turret's nose, with a collar
  add(cylX(gr * 3.0, gr * 2.5, 0.55, 12), Hm.paint, turret, [tf - 0.08, y, 0], smooth);
  add(cylX(gr * 2.0, gr * 2.1, 0.2, 12), Hm.shade, turret, [tf + 0.27, y, 0], smooth);
  // barrel: base tube from inside the collar, a step, the long tube, a big brake with three slots a side
  const s0 = 0.05, e0 = gl * 0.38;
  add(cylX(gr * 1.4, gr * 1.5, e0 - s0, 12), Hm.paint, barrel, [(s0 + e0) / 2, ay, 0], smooth);
  add(cylX(gr * 1.55, gr * 1.55, 0.06, 12), Hm.shade, barrel, [e0, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.25, gl - e0, 12), Hm.paint, barrel, [(e0 + gl) / 2, ay, 0], smooth);
  const bL = gr * 4.6, bx = gl - bL / 2 + 0.12;
  add(cylX(gr * 1.75, gr * 1.75, bL, 12), Hm.paint, barrel, [bx, ay, 0], smooth);
  add(cylX(gr * 1.85, gr * 1.85, 0.06, 12), Hm.shade, barrel, [bx + bL / 2 - 0.03, ay, 0], smooth);
  add(cylX(gr * 0.95, gr * 0.95, 0.03, 12), M.dark, barrel, [bx + bL / 2 + 0.01, ay, 0], { lines: false });
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(bL * 0.15, gr * 1.55, 0.05, 0.008), M.dark, barrel, [bx - bL * 0.3 + k * bL * 0.25, ay, sg * gr * 1.72]);
  return gl + 0.15;
}
