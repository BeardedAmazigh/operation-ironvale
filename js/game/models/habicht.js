/**
 * Habicht, the German light tank: its own model, built to the concept art (an original design).
 * Faceted low turret with sloped walls and wedge cheeks, long gun with a box muzzle brake, square commander's cupola
 * and a raised sight with blue-green glass, canvas stowage rolls, two antennas; hull with D-ring shackles, engine
 * grilles, a rear muffler and tail lights; grey-tan splinter camo. Armour plates for hit detection follow the
 * turret's sloped walls (TOP/BOTTOM below); the hull keeps the shared plate layout.
 * Coordinates as in buildModel: x forward, y up, z to the side, metres.
 */
import * as THREE from 'three';
import { paperMaterial, chamferBox } from '../paper.js';

/** Turret footprint at the ring (bottom) and at the roof (top), as fractions of tl x tw. Same vertex order. */
export const BOTTOM = [[-0.5, -0.4], [-0.4, -0.5], [0.18, -0.5], [0.5, -0.2], [0.5, 0.2], [0.18, 0.5], [-0.4, 0.5], [-0.5, 0.4]];
export const TOP = [[-0.46, -0.33], [-0.37, -0.41], [0.12, -0.41], [0.35, -0.16], [0.35, 0.16], [0.12, 0.41], [-0.37, 0.41], [-0.46, 0.33]];

let MATS = null;
export function habichtMaterials() {
  if (MATS) return MATS;
  return (MATS = {
    paint: paperMaterial('#a69680', { camo: ['#c9bca4', '#6e6152', 1.25] }),
    shade: paperMaterial('#6f6252'),
    wheel: paperMaterial('#a8977a'),
    trackPlain: paperMaterial('#4a4541'),
    glass: paperMaterial('#8fdcdc', { emissive: 0x1f7f88, emissiveIntensity: 0.9, ink: 0.3 }),
    tail: paperMaterial('#d8462a', { emissive: 0x8a1c08, emissiveIntensity: 1.2, ink: 0.3 }),
    canvas: paperMaterial('#a99a63'),
    strap: paperMaterial('#5e5440'),
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Closed solid between two convex outlines (bottom at y0, top at y1), outward-facing triangles. */
export function loft(bottom, top, y0, y1) {
  const pos = [], c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  const mid = new THREE.Vector3(
    bottom.reduce((a, p) => a + p[0], 0) / bottom.length, (y0 + y1) / 2, bottom.reduce((a, p) => a + p[1], 0) / bottom.length);
  const tri = (a, b, d) => {
    e1.subVectors(b, a); e2.subVectors(d, a); n.crossVectors(e1, e2);
    c.copy(a).add(b).add(d).multiplyScalar(1 / 3).sub(mid);
    if (n.dot(c) < 0) pos.push(a.x, a.y, a.z, d.x, d.y, d.z, b.x, b.y, b.z); else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
  };
  const B = bottom.map(([x, z]) => new THREE.Vector3(x, y0, z)), T = top.map(([x, z]) => new THREE.Vector3(x, y1, z));
  const cb = new THREE.Vector3(mid.x, y0, mid.z), ct = new THREE.Vector3(
    top.reduce((a, p) => a + p[0], 0) / top.length, y1, top.reduce((a, p) => a + p[1], 0) / top.length);
  for (let i = 0; i < B.length; i++) {
    const j = (i + 1) % B.length;
    tri(B[i], B[j], T[j]); tri(B[i], T[j], T[i]);
    tri(cb, B[i], B[j]); tri(ct, T[i], T[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Hull fittings (body group). */
export function habichtHull(C) {
  const { add, smooth, M, HM: Hm, d, L, H, hz, innerHalf, noseY, glacisA, onGlacis, body, rg, trackTop, tx1, R } = C;
  // D-ring shackles on the lower front plate
  const lx = L / 2 - 0.27, ly = (0.42 + noseY) / 2;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.12, 0.14, 0.2, 0.02), M.steel, body, [lx + 0.02, ly + 0.05, sg * innerHalf * 0.55]);
    const ring = add(new THREE.TorusGeometry(0.1, 0.03, 5, 10).rotateY(Math.PI / 2), M.steel, body, [lx + 0.12, ly - 0.06, sg * innerHalf * 0.55], smooth);
    ring.rotation.z = 0.5;
  }
  // driver's periscopes: blue-green glass on the vision block at the top of the glacis
  { const gb = add(chamferBox(0.05, 0.08, 0.3, 0.01), Hm.glass, body, onGlacis(0.93, hz * 0.38, 0.115)); gb.rotation.z = -glacisA; }
  // engine deck: two square louvred grilles side by side, filler cap between
  const gx = -L / 2 + 0.85;
  for (const sg of [-1, 1]) {
    add(chamferBox(0.86, 0.1, 0.8, 0.03), Hm.shade, body, [gx, H + 0.03, sg * hz * 0.45]);                    // frame
    add(chamferBox(0.7, 0.04, 0.64, 0.01), M.dark, body, [gx, H + 0.07, sg * hz * 0.45]);                      // dark well
    for (let k = 0; k < 7; k++) add(chamferBox(0.06, 0.04, 0.62, 0.01), Hm.shade, body, [gx - 0.3 + k * 0.1, H + 0.09, sg * hz * 0.45]).rotation.z = 0.35;   // louvres
  }
  add(cylY(0.09, 0.1, 0.07, 8), Hm.shade, body, [gx + 0.6, H + 0.03, 0], smooth);
  // rear plate: muffler across the back on brackets, tail lights on the corners
  const mx = -L / 2 - 0.15, my = H - 0.42;
  add(cylZ(0.14, hz * 1.15, 10), Hm.canvas, body, [mx, my, 0], smooth);
  for (const sg of [-1, 1]) {
    add(cylZ(0.155, 0.06, 10), Hm.shade, body, [mx, my, sg * hz * 0.575], smooth);
    add(chamferBox(0.2, 0.06, 0.08, 0.015), M.steel, body, [mx + 0.08, my, sg * hz * 0.3]);
    add(chamferBox(0.08, 0.16, 0.24, 0.02), M.dark, body, [-L / 2 + 0.02, H - 0.14, sg * (hz - 0.2)]);
    add(chamferBox(0.04, 0.11, 0.17, 0.015), Hm.tail, body, [-L / 2 - 0.03, H - 0.14, sg * (hz - 0.2)]);
  }
  // stowage box on each fender, ahead of the toolbox
  for (const sg of [-1, 1]) add(chamferBox(0.62, 0.24, d.trackW * 0.62, 0.03), Hm.shade, rg, [L * 0.12, trackTop + 0.2, sg * (d.W / 2 - d.trackW * 0.36)]);
  // headlight guards: box frames round the lamps
  for (const sg of [-1, 1]) add(chamferBox(0.1, 0.36, 0.36, 0.02), M.dark, rg, [tx1 + R * 0.15 - 0.06, trackTop + 0.24, sg * (d.W / 2 - d.trackW * 0.55)]);
}

/** Turret shell and fittings. `top` is the moving turret group (roof at d.th). Returns the front x at the gun axis. */
export function habichtTurret(C) {
  const { add, smooth, M, HM: Hm, d, oscTop, markDecal } = C;
  const tl = d.tl, tw = d.tw, th = d.th;
  const sc = (P) => P.map(([x, z]) => [x * tl, z * tw]);
  // main shell: lofted from the ring outline to the smaller roof outline (sloped walls, wedge cheeks)
  add(loft(sc(BOTTOM), sc(TOP), 0.02, th), Hm.paint, oscTop);
  // thin roof plate inset (reads as a separate armour plate)
  add(loft(sc(TOP).map(([x, z]) => [x * 0.9 - 0.04, z * 0.86]), sc(TOP).map(([x, z]) => [x * 0.9 - 0.04, z * 0.86]), th - 0.01, th + 0.025), Hm.paint, oscTop);
  add(cylY(Math.min(tl, tw) * 0.44, Math.min(tl, tw) * 0.46, 0.07, 12), Hm.shade, oscTop, [0, 0.03, 0], smooth);   // ring
  // wall slope at a given side: x of the wall at height y between the bottom and top outlines
  const wallZ = (fz, y) => fz * tw * (0.5 - (0.09 * y) / th);
  // nation cross on both sides (sloped like the wall)
  const tilt = Math.atan2(0.09 * tw, th);
  for (const sg of [-1, 1]) {
    const h = th * 0.5, p = new THREE.PlaneGeometry(h * 2, h);
    if (sg < 0) p.rotateY(Math.PI);
    const m = add(p, markDecal, oscTop, [tl * 0.05, th * 0.5, sg * (wallZ(1, th * 0.5) + 0.012)], smooth);
    m.rotation.x = -sg * tilt;
  }
  // commander's cupola (right rear): square drum with wide vision windows, hatch on top
  const cx = -tl * 0.2, cz = tw * 0.16;
  add(chamferBox(0.56, 0.3, 0.56, 0.04), Hm.paint, oscTop, [cx, th + 0.15, cz]);
  add(chamferBox(0.04, 0.12, 0.38, 0.01), Hm.glass, oscTop, [cx + 0.285, th + 0.18, cz]);
  for (const sg of [-1, 1]) add(chamferBox(0.34, 0.12, 0.04, 0.01), Hm.glass, oscTop, [cx, th + 0.18, cz + sg * 0.285]);
  add(chamferBox(0.48, 0.06, 0.48, 0.02), Hm.shade, oscTop, [cx - 0.02, th + 0.33, cz]);
  add(chamferBox(0.12, 0.05, 0.05, 0.01), M.steel, oscTop, [cx - 0.05, th + 0.38, cz]);
  // gunner's raised sight (left front): post and a head with glass facing forward
  const sx = tl * 0.14, sz = -tw * 0.24;
  add(chamferBox(0.14, 0.24, 0.14, 0.02), Hm.shade, oscTop, [sx, th + 0.12, sz]);
  add(chamferBox(0.3, 0.24, 0.3, 0.03), Hm.paint, oscTop, [sx, th + 0.34, sz]);
  add(chamferBox(0.03, 0.14, 0.22, 0.01), Hm.glass, oscTop, [sx + 0.16, th + 0.35, sz]);
  add(chamferBox(0.34, 0.03, 0.34, 0.01), Hm.shade, oscTop, [sx + 0.02, th + 0.475, sz]);   // sun visor
  // loader's hatch (left rear) and a vent
  add(cylY(0.25, 0.27, 0.07, 10), Hm.shade, oscTop, [-tl * 0.2, th + 0.04, -tw * 0.17], smooth);
  add(chamferBox(0.1, 0.05, 0.3, 0.01), M.steel, oscTop, [-tl * 0.2, th + 0.09, -tw * 0.17]);
  add(cylY(0.08, 0.1, 0.1, 8), M.dark, oscTop, [tl * 0.02, th + 0.05, tw * 0.05], smooth);
  // grab handles on the cheeks
  for (const sg of [-1, 1]) add(chamferBox(0.36, 0.04, 0.04, 0.01), M.steel, oscTop, [tl * 0.05, th * 0.78, sg * (wallZ(1, th * 0.78) + 0.04)]);
  // canvas rolls strapped to the left side, toward the rear
  const rz = -(wallZ(1, th * 0.55) + 0.13);
  for (const [yy, rr] of [[th * 0.4, 0.13], [th * 0.72, 0.11]]) add(cylX(rr, rr, 0.8, 8), Hm.canvas, oscTop, [-tl * 0.33, yy, rz - (rr - 0.11)], smooth);
  for (const ox of [-0.25, 0.25]) add(chamferBox(0.05, th * 0.62, 0.3, 0.01), Hm.strap, oscTop, [-tl * 0.33 + ox, th * 0.56, rz]);
  // rear bustle box with a rail
  add(chamferBox(0.36, th * 0.55, tw * 0.6, 0.03), Hm.shade, oscTop, [-tl * 0.5 - 0.12, th * 0.42, 0]);
  add(chamferBox(0.05, 0.05, tw * 0.66, 0.012), M.steel, oscTop, [-tl * 0.5 - 0.31, th * 0.62, 0]);
  // two antennas on the rear corners
  for (const sg of [-1, 1]) {
    const ax = -tl * 0.4, az = sg * tw * 0.3;
    add(cylY(0.06, 0.08, 0.12, 6), M.dark, oscTop, [ax, th + 0.06, az], smooth);
    add(cylY(0.014, 0.022, sg < 0 ? 2.1 : 1.6, 4), M.dark, oscTop, [ax, th + 0.12 + (sg < 0 ? 1.05 : 0.8), az], smooth);
  }
  return tl * (0.5 - 0.15 * 0.45);    // sloped front face at the gun axis (th * 0.45)
}

/** Mantlet (turret) and barrel (recoiling group). Returns the muzzle x. */
export function habichtGun(C) {
  const { add, smooth, M, HM: Hm, d, turret, barrel, gr, gl, tf, ay } = C;
  const y = d.th * 0.45;
  // box mantlet with chamfered cheeks and a cylindrical gun collar
  add(chamferBox(0.42, d.th * 0.6, d.tw * 0.36, 0.06), Hm.paint, turret, [tf, y, 0]);
  add(cylX(gr * 2.3, gr * 2.4, 0.3, 10), Hm.shade, turret, [tf + 0.3, y, 0], smooth);
  // barrel: thick sleeve, long tube, thermal band, box muzzle brake with an open front
  add(cylX(gr * 1.55, gr * 1.6, gl * 0.26, 10), Hm.paint, barrel, [gl * 0.13 + 0.3, ay, 0], smooth);
  add(cylX(gr * 1.05, gr * 1.15, gl * 0.72, 10), Hm.paint, barrel, [gl * 0.62, ay, 0], smooth);
  add(cylX(gr * 1.3, gr * 1.3, 0.05, 10), Hm.shade, barrel, [gl * 0.42, ay, 0], smooth);
  const bL = gr * 3.4, bx = gl - bL / 2 + 0.05;
  add(chamferBox(bL, gr * 3, gr * 3.6, 0.03), Hm.paint, barrel, [bx, ay, 0]);
  add(chamferBox(0.03, gr * 2.1, gr * 2.7, 0.005), M.dark, barrel, [bx + bL / 2 + 0.002, ay, 0]);     // open front
  for (const sg of [-1, 1]) add(chamferBox(bL * 0.5, gr * 1.9, 0.03, 0.005), M.dark, barrel, [bx, ay, sg * gr * 1.81]);   // side ports
  return gl + 0.08;
}

// common interface used by buildModel (see MODELS in vehicle.js)
export { habichtMaterials as materials, habichtHull as hull, habichtTurret as turret, habichtGun as gun };
