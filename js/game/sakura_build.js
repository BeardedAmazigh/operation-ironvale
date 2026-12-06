import * as THREE from 'three';
import { paperMaterial } from './paper.js';
import { propMaterials } from './props.js';
import { ColorBatch, BatchSimple, rockPrism } from './canyon.js';

/**
 * Sakura Highlands, the buildings and scenery: the temple on the hill (the palace, five-storey pagoda, bell tower,
 * two shrines, the south gate, a low stone rim wall, stone lanterns), torii gates, four bridges, the riverside
 * village (farmhouses, storehouses, bamboo fences), water in the rice paddies, two waterfalls, rock outcrops,
 * the distant mountains and the cherry groves (planted by World through L.groveTrees).
 * Shells and sight are stopped by one invisible box per object (cheap raycasts), as in the city.
 */
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const BLOCKER = new THREE.MeshBasicMaterial({ visible: false }), UNIT = new THREE.BoxGeometry(1, 1, 1);
function blocker(world, x, y, z, w, h, d, yaw = 0) {
  const m = new THREE.Mesh(UNIT, BLOCKER);
  m.position.set(x, y + h / 2, z); m.rotation.y = yaw; m.scale.set(w, h, d);
  m.updateMatrixWorld(true);
  world.scene.add(m);
  world.blockers.push(m);
}

/** Hip roof with upswept eaves (W along x, D along z, ridge height H, corner lift). Origin at the eave centre. */
function roofGeo(W, D, H, lift, n = 6) {
  const R = Math.max(0, (W - D) / 2), A = [-R, H, 0], B = [R, H, 0], tri = [];
  const eave = (x, z, t) => [x, lift * Math.abs(2 * t - 1) ** 3, z];
  for (const s of [1, -1]) {                                    // long faces
    const P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push(eave(-W / 2 + W * t, (s * D) / 2, t)); }
    for (let i = 0; i < n; i++) { const r = P[i][0] + P[i + 1][0] < 0 ? A : B; tri.push(P[i], P[i + 1], r); }
    tri.push(P[n / 2], B, A);
  }
  for (const s of [1, -1]) {                                    // hip ends
    const P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push(eave((s * W) / 2, -D / 2 + D * t, t)); }
    for (let i = 0; i < n; i++) tri.push(P[i], P[i + 1], s > 0 ? B : A);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3));
  return g;
}

export function buildSakura(world, rng) {
  const L = world.sakura, M = propMaterials(world.theme), scene = world.scene, BR = world.breakables;
  const mat = (c, o = {}) => paperMaterial(c, { vertexColors: false, ...o });
  const C = {
    red: mat('#c8402e'), redDark: mat('#9e3022'), wood: mat('#5a4030'), woodDark: mat('#3e2c22'), plank: mat('#8a6a4c'),
    plaster: mat('#efe6d2'), stone: mat('#a8a49a'), stoneDark: mat('#85817a'), tile: mat('#3a5a9c', { side: THREE.DoubleSide }),
    tileDark: mat('#2a4176'), tileGreen: mat('#3f8a5c', { side: THREE.DoubleSide }), pine: mat('#3f7f36'), pineLight: mat('#55973f'), thatch: mat('#9c8658', { side: THREE.DoubleSide }), thatchDark: mat('#7a6844'), gold: mat('#d4a84a'),
    bronze: mat('#6f6a4a'), black: mat('#24221f'), shoji: mat('#f4ecd8', { emissive: 0xffc77a, emissiveIntensity: 0.32 }),
    lamp: mat('#ffe2a8', { emissive: 0xffb860, emissiveIntensity: 0.9, ink: 0.3 }), bamboo: mat('#7f9a48'), bambooDark: mat('#5f7a34'),
    fall: mat('#e8f4f6', { ink: 0.2, side: THREE.DoubleSide }), foam: mat('#ffffff', { ink: 0.1, side: THREE.DoubleSide }),
    paddy: mat(world.theme.paper.water, { ink: 0, grain: 0.6, roughness: 0.4 }),
  };
  const B = new BatchSimple();
  const rocks = new ColorBatch(), far = new ColorBatch();
  const rockMat = paperMaterial(0xffffff, { ink: 0.7, fold: 0.8 });
  const wallRing = (x, z, W, D, yaw, step = 1.2, r = 0.75) => {   // colliders round a footprint
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => world.colliders.push({ x: x + lx * c + lz * s, z: z - lx * s + lz * c, r, kind: 'wall' });
    for (let u = -W / 2; u <= W / 2 + 1e-3; u += step) { P(u, -D / 2); P(u, D / 2); }
    for (let v = -D / 2 + step; v < D / 2; v += step) { P(-W / 2, v); P(W / 2, v); }
  };
  const groundMin = (x, z, W, D, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); let lo = Infinity, hi = -Infinity;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const lx = (a * W) / 2, lz = (b * D) / 2, h = world.heightAt(x + lx * c + lz * s, z - lx * s + lz * c); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    return [lo, hi]; };
  world.coverSpots = world.coverSpots || [];
  const cover = (x, z) => world.coverSpots.push(new THREE.Vector3(x, 0, z));
  L.groveTrees = [];      // [x, z] cherry trees planted by World (positions chosen here, clear of the buildings)
  const built = [];       // footprints [x, z, r] kept clear of trees and bamboo
  const clear = (x, z, r) => built.every(([bx, bz, br]) => Math.hypot(x - bx, z - bz) > br + r);

  // ------------------------------------------------------------ temple hill
  const T = L.TEMPLE, top = world.heightAt(T.x, T.z);
  const local = (x0, z0, yaw) => (lx, ly, lz, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M4(x0, 0, z0, yaw).multiply(M4(lx, ly, lz, ry, rx, rz, sx, sy, sz));

  // the palace (north of the flag, facing south), astride the north ramp: a stone gatehouse base with a wide arched
  // passage tanks drive through, a three-tier keep with gables and gilded roof ornaments, two low galleries
  {
    const x = 0, z = -42, P = local(x, z, 0), y = top, HW = 8.5, SPR = 4.2, APEX = 8, DECK = 9.5;
    // side blocks of the base (battered: each course a little narrower), leaving the passage open
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) { const wdt = 14 - HW - k * 0.4; B.add(new THREE.BoxGeometry(wdt, 1, 20 - k * 0.8), k % 2 ? C.stoneDark : C.stone, P(s * (HW + wdt / 2), y + 0.5 + k, 0)); }
      B.add(new THREE.BoxGeometry(14 - HW - 1.6, DECK - 4, 18.4), C.stone, P(s * (HW + (14 - HW) / 2 - 0.4), y + 4 + (DECK - 4) / 2, 0));
      wallRing(s * (HW + (14 - HW) / 2), z, 14 - HW, 20, 0, 1.2, 0.75);
      blocker(world, s * (HW + (14 - HW) / 2), y, z, 14 - HW, DECK, 20);
    }
    // the arch: voussoirs on both faces, a lintel slab over the passage, a darker vault inside
    const NSEG = 9;
    for (const f of [-1, 1]) for (let k = 0; k < NSEG; k++) {
      const t0 = k / NSEG, t1 = (k + 1) / NSEG, a0 = Math.PI * t0, a1 = Math.PI * t1;
      const px = (a) => -Math.cos(a) * HW, py = (a) => SPR + Math.sin(a) * (APEX - SPR);
      const mx = (px(a0) + px(a1)) / 2, my = (py(a0) + py(a1)) / 2, len = Math.hypot(px(a1) - px(a0), py(a1) - py(a0)) + 0.25;
      B.add(new THREE.BoxGeometry(len, 1.1, 1.2), k % 2 ? C.stone : C.stoneDark, P(mx, y + my + 0.4, f * 9.5, 0, 0, Math.atan2(py(a1) - py(a0), px(a1) - px(a0))));
      // spandrel fill above the arch up to the deck
      B.add(new THREE.BoxGeometry(len - 0.2, DECK - my - 0.5, 1.0), C.stone, P(mx, y + (my + 0.9 + DECK) / 2, f * 9.5));
    }
    B.add(new THREE.BoxGeometry(HW * 2 + 0.2, 0.6, 18), C.stoneDark, P(0, y + APEX + 0.9, 0));
    B.add(new THREE.BoxGeometry(28, 0.8, 20), C.stone, P(0, y + DECK - 0.4, 0));
    blocker(world, x, y + APEX + 0.6, z, HW * 2, DECK - APEX - 0.6, 20);
    for (const s of [-1, 1]) B.add(new THREE.CylinderGeometry(0.6, 0.7, SPR, 8), C.stoneDark, P(s * (HW - 0.3), y + SPR / 2, 9.6));
    const b0 = y + DECK;
    // galleries (low wings) left and right
    for (const s of [-1, 1]) {
      B.add(new THREE.BoxGeometry(6, 3, 14), C.plaster, P(s * 10, b0 + 1.5, 0));
      B.add(new THREE.BoxGeometry(6.1, 0.8, 14.1), C.woodDark, P(s * 10, b0 + 0.4, 0));
      for (let v = -5; v <= 5; v += 2.5) B.add(new THREE.BoxGeometry(0.1, 1, 1.2), C.black, P(s * 13.06, b0 + 1.9, v));
      B.add(roofGeo(16, 8.5, 2.4, 0.7), C.tile, P(s * 10, b0 + 3, 0, Math.PI / 2));
    }
    // the keep: three storeys, each with its own roof skirt, windows and a front gable
    const tiers = [[13, 11, 4.4], [10, 8.5, 3.8], [7, 6, 3.4]];
    let yy = b0;
    tiers.forEach(([W, D, H], i) => {
      B.add(new THREE.BoxGeometry(W, H, D), C.plaster, P(0, yy + H / 2, 0));
      B.add(new THREE.BoxGeometry(W + 0.1, 0.9, D + 0.1), C.woodDark, P(0, yy + 0.45, 0));
      for (let u = -W / 2 + 1.5; u < W / 2 - 0.5; u += 2.2) { B.add(new THREE.BoxGeometry(1.1, 1.1, 0.1), C.shoji, P(u + 0.4, yy + H * 0.6, D / 2 + 0.03)); B.add(new THREE.BoxGeometry(1.1, 1.1, 0.1), C.shoji, P(u + 0.4, yy + H * 0.6, -D / 2 - 0.03)); }
      for (const sx of [-1, 1]) B.add(new THREE.BoxGeometry(0.1, 1.1, 1.1), C.shoji, P(sx * (W / 2 + 0.03), yy + H * 0.6, 0));
      yy += H;
      const last = i === tiers.length - 1;
      B.add(roofGeo(W + 4, D + 4, last ? 3.6 : 1.8, last ? 1.6 : 1.2), C.tile, P(0, yy, 0));
      if (!last) {
        B.add(roofGeo(5, 3.2, 1.6, 0.4), C.tile, P(0, yy + 0.5, D / 2 + 1.2, Math.PI / 2));
        B.add(new THREE.ConeGeometry(1.6, 1.4, 3).rotateX(Math.PI / 2).rotateZ(Math.PI), C.plaster, P(0, yy + 0.9, D / 2 + 1.1, 0, 0, 0, 1, 1, 0.15));
      }
      yy += last ? 0 : 0.8;
    });
    B.add(new THREE.BoxGeometry(4.5, 0.6, 0.7), C.tileDark, P(0, yy + 3.6, 0));
    for (const s of [-1, 1]) {                                                      // golden shachi on the ridge
      B.add(new THREE.ConeGeometry(0.45, 1.6, 5), C.gold, P(s * 2.4, yy + 4.5, 0, 0, 0, s * 0.35));
      B.add(new THREE.ConeGeometry(0.35, 0.8, 4), C.gold, P(s * 2.7, yy + 5.3, 0, 0, 0, -s * 0.9));
    }
    blocker(world, x, b0, z, 13, yy - b0 + 4, 11);
    // two bronze incense burners either side of the way out to the flag
    for (const s of [-1, 1]) {
      B.add(new THREE.CylinderGeometry(0.8, 1, 1.2, 8), C.bronze, P(s * 12, y + 0.6, 15));
      B.add(new THREE.ConeGeometry(1.2, 1.1, 6), C.bronze, P(s * 12, y + 1.8, 15));
      world.colliders.push({ x: x + s * 12, z: z + 15, r: 1.2, kind: 'post' });
    }
    built.push([x - 11, z, 8], [x + 11, z, 8]);
    for (const [cx, cz] of [[-17, -32], [17, -32], [-17, -52], [17, -52], [-11, -28], [11, -28]]) cover(cx, cz);
  }

  // pagoda: `n` storeys on a stone plinth, scaled by k (the hill's five-storey one, and one up on a rock spire)
  const pagoda = (x, z, y, yaw, k = 1, n = 5) => {
    const P = (lx, ly, lz, ry = 0, rx = 0, rz = 0) => M4(x, y, z, yaw).multiply(M4(lx * k, ly * k, lz * k, ry, rx, rz, k, k, k));
    B.add(new THREE.BoxGeometry(12, 1, 12), C.stone, P(0, 0.3, 0));
    let yy = 0.8;
    for (let i = 0; i < n; i++) {
      const s = 7.6 - i * 0.85 * (5 / n), h = i ? 3.0 : 3.6;
      B.add(new THREE.BoxGeometry(s, h, s), C.plaster, P(0, yy + h / 2, 0));
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.add(new THREE.BoxGeometry(0.4, h, 0.4), C.red, P((a * s) / 2, yy + h / 2, (b * s) / 2));
      for (const r of [0, Math.PI / 2]) B.add(new THREE.BoxGeometry(s + 0.1, 0.35, s * 0.35), C.red, P(0, yy + h - 0.2, 0, r));
      B.add(new THREE.BoxGeometry(s * 0.34, h * 0.7, 0.1), C.red, P(0, yy + h * 0.42, s / 2 + 0.03));
      B.add(new THREE.BoxGeometry(s + 1.6, 0.25, s + 1.6), C.redDark, P(0, yy + h * 0.35, 0));          // balcony
      yy += h;
      B.add(roofGeo(s + 5.4, s + 5.4, 1.7, 1.1), C.tile, P(0, yy, 0));
      yy += 0.9;
    }
    B.add(new THREE.CylinderGeometry(0.22, 0.28, 7.5, 6), C.bronze, P(0, yy + 3.6, 0));
    for (let q = 0; q < 9; q++) B.add(new THREE.TorusGeometry(0.55 - q * 0.03, 0.09, 4, 10).rotateX(Math.PI / 2), C.bronze, P(0, yy + 1.4 + q * 0.6, 0));
    B.add(new THREE.SphereGeometry(0.45, 6, 4), C.gold, P(0, yy + 7.6, 0));
    return y + yy * k;
  };
  // a garden pine for rock tops and gardens (static: tanks never reach these)
  const gardenPine = (x, y, z, k = 1) => {
    const lean = (rng() - 0.5) * 0.6, yaw = rng() * 6;
    const P = (lx, ly, lz, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M4(x, y, z, yaw).multiply(M4(lx * k, ly * k, lz * k, ry, rx, rz, sx * k, sy * k, sz * k));
    B.add(new THREE.CylinderGeometry(0.18, 0.32, 3, 6), C.woodDark, P(Math.sin(lean) * -1.4, 1.4, 0, 0, 0, lean));
    const tx = Math.sin(lean) * -2.8;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rng(), r = 1.4 + rng() * 1.2, py = 1.8 + i * 0.6, pr = 1 + rng() * 0.6;
      B.add(new THREE.CylinderGeometry(0.06, 0.12, r, 4), C.woodDark, P(tx * 0.6 + Math.cos(a) * r / 2, py, Math.sin(a) * r / 2, -a, 0, Math.PI / 2 - 0.25));
      B.add(new THREE.IcosahedronGeometry(pr, 0), i % 2 ? C.pine : C.pineLight, P(tx * 0.6 + Math.cos(a) * r, py + 0.35, Math.sin(a) * r, rng() * 3, 0, 0, 1, 0.34, 1));
    }
    B.add(new THREE.IcosahedronGeometry(1.5, 0), C.pineLight, P(tx, 3.4, 0, rng() * 3, 0, 0, 1, 0.38, 1));
  };

  // five-storey pagoda (north-west) and the bell tower (north-east)
  {
    const x = -34, z = -27, y = top;
    const yy = pagoda(x, z, y, 0.3) - y;
    wallRing(x, z, 8, 8, 0.3, 1.3, 0.9);
    world.colliders.push({ x, z, r: 3.4, kind: 'wall' });
    blocker(world, x, y, z, 7.6, yy + 1, 7.6, 0.3);
    built.push([x, z, 8]);
    cover(x + 6, z + 6); cover(x - 6, z + 6);
  }
  {
    const x = 34, z = -27, y = top, P = local(x, z, -0.3);
    B.add(new THREE.BoxGeometry(8.5, 1.2, 8.5), C.stone, P(0, y + 0.3, 0));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { B.add(new THREE.CylinderGeometry(0.32, 0.36, 5.2, 8), C.red, P(a * 3, y + 3.4, b * 3)); }
    B.add(new THREE.BoxGeometry(6.6, 0.45, 6.6), C.redDark, P(0, y + 6, 0));
    B.add(roofGeo(10.5, 10.5, 3, 1.3), C.tile, P(0, y + 6.2, 0));
    B.add(new THREE.CylinderGeometry(0.9, 1.15, 2, 10), C.bronze, P(0, y + 4.4, 0));
    B.add(new THREE.SphereGeometry(0.9, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), C.bronze, P(0, y + 5.4, 0));
    B.add(new THREE.BoxGeometry(3.4, 0.25, 0.25), C.wood, P(-2.2, y + 3.9, 0));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = new THREE.Vector3(a * 3, 0, b * 3).applyMatrix4(M4(0, 0, 0, -0.3)); world.colliders.push({ x: x + p.x, z: z + p.z, r: 0.7, kind: 'post' }); }
    world.colliders.push({ x, z, r: 1.5, kind: 'post' });
    blocker(world, x, y + 3.3, z, 2.3, 2.4, 2.3);
    blocker(world, x, y + 6, z, 9, 2.6, 9, -0.3);
    built.push([x, z, 7]);
  }
  // two small shrines south-west and south-east (cover on the blue half of the hilltop)
  for (const s of [-1, 1]) {
    const x = s * 30, z = 21, y = top, yaw = -s * 0.5, P = local(x, z, yaw);
    B.add(new THREE.BoxGeometry(7, 0.9, 6), C.stone, P(0, y + 0.2, 0));
    B.add(new THREE.BoxGeometry(5.2, 2.6, 4.2), C.wood, P(0, y + 1.9, -0.2));
    B.add(new THREE.BoxGeometry(3.2, 2, 0.1), C.shoji, P(0, y + 1.8, 1.92));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.add(new THREE.BoxGeometry(0.3, 3, 0.3), C.red, P(a * 2.7, y + 2.1, b * 2.2));
    B.add(roofGeo(8, 7, 2.6, 0.9), C.tile, P(0, y + 3.6, 0));
    B.add(new THREE.BoxGeometry(1.4, 0.9, 0.8), C.wood, P(0, y + 1.1, 3.4));
    wallRing(x, z, 7, 6, yaw, 1.2, 0.7);
    blocker(world, x, y, z, 6, 4.5, 5, yaw);
    built.push([x, z, 6]);
    cover(x - s * 5, z + 6);
  }
  // south gate at the top of the south ramp: tanks drive through the 16 m middle bay
  {
    const x = 0, z = 47, y = world.heightAt(0, 47), P = local(x, z, 0), bx = 10.5;
    for (const s of [-1, 1]) {
      B.add(new THREE.BoxGeometry(5, 5.4, 6), C.wood, P(s * bx, y + 2.7, 0));
      B.add(new THREE.BoxGeometry(5.1, 1, 6.1), C.plaster, P(s * bx, y + 4.9, 0));
      for (const v of [-3, 3]) for (const u of [bx - 2.5, bx + 2.5]) B.add(new THREE.CylinderGeometry(0.36, 0.4, 6, 8), C.red, P(s * u, y + 3, v));
      wallRing(s * bx, z, 5, 6, 0, 1.2, 0.75);
      blocker(world, s * bx, y, z, 5, 6, 6);
    }
    B.add(new THREE.BoxGeometry(27, 0.6, 7.2), C.redDark, P(0, y + 6.2, 0));
    B.add(new THREE.BoxGeometry(22, 3.2, 5.4), C.red, P(0, y + 8.1, 0));
    for (let u = -9; u <= 9; u += 3) B.add(new THREE.BoxGeometry(1.8, 1.6, 0.1), C.shoji, P(u, y + 8.1, 2.72));
    B.add(roofGeo(31, 12.5, 4.4, 1.7), C.tile, P(0, y + 9.7, 0));
    B.add(new THREE.BoxGeometry(17, 0.5, 0.7), C.tileDark, P(0, y + 14.2, 0));
    for (const s of [-1, 1]) B.add(new THREE.ConeGeometry(0.4, 1.3, 5), C.gold, P(s * 8.6, y + 14.8, 0, 0, 0, s * 0.4));
    blocker(world, x, y + 6, z, 26, 8, 7);
    built.push([x, z, 17]);
    cover(-15, 52); cover(15, 52);
  }
  // low stone rim wall round the hilltop, open at the four ramps: hull-down cover over the slopes
  {
    const R = 51.5, seg = 2.6, rampA = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const geo = new THREE.BoxGeometry(seg + 0.1, 1.05, 0.9);
    let run = [];
    const flush = () => {
      if (run.length > 1) { const a = run[0], b = run[run.length - 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; blocker(world, mx, top - 0.4, mz, Math.hypot(b[0] - a[0], b[1] - a[1]) + seg, 1.6, 0.9, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); }
      run = [];
    };
    for (let a = 0; a < Math.PI * 2; a += seg / R) {
      const x = T.x + Math.sin(a) * R, z = T.z - Math.cos(a) * R;
      const da = Math.min(...rampA.map((r) => Math.abs(Math.atan2(Math.sin(a - r), Math.cos(a - r)))));
      if (da < 0.2 || Math.hypot(x, z - 47) < 16) { flush(); continue; }
      const y = world.heightAt(x, z);
      B.add(geo, C.stone, M4(x, y + 0.4, z, -a));
      B.add(new THREE.BoxGeometry(seg + 0.2, 0.25, 1.1), C.stoneDark, M4(x, y + 1.0, z, -a));
      world.colliders.push({ x, z, r: 0.8, rb: 1.2, h: 1.0, kind: 'bags' });
      run.push([x, z]);
      if (run.length >= 6) { flush(); run.push([x, z]); }
      if (Math.round(a * 100) % 47 === 0) cover(T.x + Math.sin(a) * (R - 3), T.z - Math.cos(a) * (R - 3));
    }
    flush();
  }

  // ------------------------------------------------------------ stone lanterns (tanks knock them over)
  const lanternBase = new THREE.BoxGeometry(0.9, 0.35, 0.9), lanternPost = new THREE.CylinderGeometry(0.2, 0.24, 1.2, 6),
    lanternBox = new THREE.BoxGeometry(0.7, 0.6, 0.7), lanternCap = new THREE.ConeGeometry(0.75, 0.55, 4);
  const lantern = (x, z) => {
    if (!clear(x, z, 1)) return;
    const y = world.heightAt(x, z), it = BR.item({ x, z, r: 0.6, y, color: '#a8a49a', chips: 6 });
    BR.part(it, lanternBase, C.stone, M4(x, y + 0.17, z));
    BR.part(it, lanternPost, C.stone, M4(x, y + 0.9, z));
    BR.part(it, lanternBox, C.lamp, M4(x, y + 1.8, z));
    BR.part(it, lanternCap, C.stoneDark, M4(x, y + 2.35, z, Math.PI / 4));
  };
  for (const r of L.ramps.filter((q) => q.to === 'temple')) {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
    for (let t = 0.06; t < 1.12; t += 0.16) for (const s of [-1, 1]) lantern(r.a[0] + dx * t + nx * s * (r.w / 2 + 1.2), r.a[1] + dz * t + nz * s * (r.w / 2 + 1.2));
  }
  for (const [x, z] of [[-14, -24], [14, -24], [-24, 4], [24, 4], [-10, 30], [10, 30]]) lantern(T.x + x, T.z + z);

  // ------------------------------------------------------------ torii gates
  const torii = (x, z, dirX, dirZ, span, h, big = false) => {
    const dl = Math.hypot(dirX, dirZ); dirX /= dl; dirZ /= dl;
    const yaw = Math.atan2(dirX, dirZ), y = Math.min(world.heightAt(x, z), world.heightAt(x + dirZ * span / 2, z - dirX * span / 2), world.heightAt(x - dirZ * span / 2, z + dirX * span / 2)) - 0.3;
    const P = local(x, z, yaw), r = big ? 0.75 : 0.42;
    for (const s of [-1, 1]) {
      B.add(new THREE.CylinderGeometry(r * 0.88, r, h + 0.6, 10), C.red, P((s * span) / 2, y + h / 2, 0));
      B.add(new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.9, 10), C.black, P((s * span) / 2, y + 0.45, 0));
      const p = new THREE.Vector3((s * span) / 2, 0, 0).applyMatrix4(M4(0, 0, 0, yaw));
      world.colliders.push({ x: x + p.x, z: z + p.z, r: r + 0.35, kind: 'post' });
    }
    B.add(new THREE.BoxGeometry(span + 1.6, r * 0.9, r * 1.1), C.red, P(0, y + h - 1.7 * (h / 10), 0));
    B.add(new THREE.BoxGeometry(span + 3.2, r * 1.1, r * 1.7), C.red, P(0, y + h + 0.3, 0));
    B.add(new THREE.BoxGeometry(span + 3.8, r * 0.7, r * 2), C.black, P(0, y + h + 0.95, 0));
    for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(1.6, r * 0.7, r * 2), C.black, P(s * (span / 2 + 2.3), y + h + 1.15, 0, 0, 0, s * 0.22));
    B.add(new THREE.BoxGeometry(r * 1.6, h * 0.17, r * 0.6), C.black, P(0, y + h - 0.55 * (h / 10), 0));
    built.push([x, z, 2]);
  };
  torii(L.torii.x, L.torii.z, 1, 0, 13, 12, true);                          // the great gate in the eastern pass
  torii(0, -100, 0, 1, 15.5, 9);                                           // one partway up each temple ramp, pillars clear of the lane
  torii(0, 100, 0, 1, 15.5, 9);
  torii(-100, -4, 1, 0, 15.5, 9); torii(100, -4, 1, 0, 15.5, 9);
  torii(-226, -294, 1, 0, 10, 7);                                           // up on the western heights
  torii(112, 112, 1, 1, 10, 7);                                             // village entrance from the ring road

  // ------------------------------------------------------------ bridges
  for (const b of L.bridges) {
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang), along = (u, w) => [b.x + u * sa + w * ca, b.z - u * ca + w * sa];
    const yaw = b.ang, hw = b.w / 2, n = Math.ceil(b.len / 2.5), du = b.len / n;
    const deckMat = b.kind === 'arch' ? C.red : b.kind === 'stone' ? C.stone : C.plank;
    const railMat = b.kind === 'stone' ? C.stoneDark : b.kind === 'arch' ? C.red : C.wood;
    const post = new THREE.BoxGeometry(0.3, 1.2, 0.3), rail = new THREE.BoxGeometry(0.16, 0.16, du + 0.05), stoneRail = new THREE.BoxGeometry(0.6, 0.9, du + 0.05);
    for (let i = 0; i < n; i++) {
      const u0 = -b.len / 2 + i * du, um = u0 + du / 2;
      const [mx, mz] = along(um, 0), [ax, az] = along(u0, 0), [bx, bz] = along(u0 + du, 0);
      const ya = world.heightAt(ax, az) + 0.12, yb = world.heightAt(bx, bz) + 0.12, ym = (ya + yb) / 2, tilt = Math.atan2(yb - ya, du);
      const seg = (x, y, z) => M4(x, y, z, yaw).multiply(M4(0, 0, 0, 0, tilt));
      B.add(new THREE.BoxGeometry(b.w, 0.35, du + 0.08), deckMat, seg(mx, ym - 0.1, mz));
      // skirt down to the river bed (hides the causeway)
      for (const s of [-1, 1]) { const [sx, sz] = along(um, s * (hw + 0.1)); B.add(new THREE.BoxGeometry(0.4, ym - L.BED + 0.5, du + 0.1), b.kind === 'stone' ? C.stone : b.kind === 'arch' ? C.redDark : C.wood, M4(sx, (ym + L.BED - 0.5) / 2, sz, yaw)); }
      // railings: breakable sections
      for (const s of [-1, 1]) {
        const [px, pz] = along(u0, s * (hw - 0.2)), [qx, qz] = along(u0 + du, s * (hw - 0.2)), [rx, rz] = along(um, s * (hw - 0.2));
        const it = BR.item({ seg: [px, pz, qx, qz], y: ym, color: b.kind === 'stone' ? '#a8a49a' : b.kind === 'arch' ? '#c8402e' : '#6a4c38', chips: 6 });
        if (b.kind === 'stone') BR.part(it, stoneRail, railMat, seg(rx, ym + 0.45, rz));
        else {
          BR.part(it, post, railMat, M4(px, ya + 0.6, pz, yaw));
          for (const hh of [0.55, 1.05]) BR.part(it, rail, railMat, seg(rx, ym + hh, rz));
        }
      }
    }
    if (b.kind === 'arch') for (const s of [-1, 1]) for (const e of [-1, 1]) {       // gilded finials on the end posts
      const [x, z] = along((e * b.len) / 2, s * (hw - 0.2)), y = world.heightAt(x, z);
      B.add(new THREE.CylinderGeometry(0.24, 0.24, 1.5, 8), C.red, M4(x, y + 0.75, z));
      B.add(new THREE.SphereGeometry(0.3, 8, 5), C.gold, M4(x, y + 1.7, z));   // no collider: it would push tanks off the deck
    }
    built.push([b.x, b.z, b.len / 2 + 4]);
  }

  // ------------------------------------------------------------ the village
  const houses = [];
  {
    const V = L.VILLAGE;
    const cand = [];
    for (let gx = -96; gx <= 96; gx += 14) for (let gz = -96; gz <= 96; gz += 14) cand.push([V.x + gx + (rng() - 0.5) * 6, V.z + gz + (rng() - 0.5) * 6]);
    cand.sort(() => rng() - 0.5);
    for (const [x, z] of cand) {
      if (houses.length >= 34) break;
      if (Math.hypot(x - V.x, z - V.z) > V.r0 - 10 || world.roadDist(x, z) < 11 || !clear(x, z, 6)) continue;
      if (houses.some((h) => Math.hypot(h[0] - x, h[1] - z) < 15.5)) continue;
      // face the nearest road
      let best = Infinity, yaw = 0;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) { const d = world.roadDist(x + Math.sin(a) * 14, z + Math.cos(a) * 14); if (d < best) { best = d; yaw = a; } }
      yaw = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2) + (rng() - 0.5) * 0.15;
      houses.push([x, z, yaw, rng() < 0.22 ? 'kura' : rng() < 0.55 ? 'thatch' : 'tile']);
    }
    for (const [x, z, yaw, kind] of houses) {
      const kura = kind === 'kura', W = kura ? 6 : 10 + rng() * 3, D = kura ? 7.5 : 7.5 + rng() * 2, P = local(x, z, yaw);
      const [lo, hi] = groundMin(x, z, W + 1, D + 1, yaw), yb = hi + 0.45;
      B.add(new THREE.BoxGeometry(W + 0.8, yb - lo + 0.4, D + 0.8), C.stone, P(0, (yb + lo) / 2 - 0.2, 0));
      if (kura) {
        B.add(new THREE.BoxGeometry(W, 6, D), C.plaster, P(0, yb + 3, 0));
        B.add(new THREE.BoxGeometry(W + 0.12, 1.4, D + 0.12), C.tileDark, P(0, yb + 0.7, 0));
        B.add(new THREE.BoxGeometry(1.1, 1.1, 0.14), C.black, P(0, yb + 4.4, D / 2 + 0.03));
        B.add(roofGeo(D + 1.6, W + 1.6, 2.4, 0.5), C.tile, P(0, yb + 6, 0, Math.PI / 2));
        wallRing(x, z, W, D, yaw);
        blocker(world, x, lo, z, W, yb - lo + 8, D, yaw);
      } else {
        const H = 3.1;
        B.add(new THREE.BoxGeometry(W, H, D), C.plaster, P(0, yb + H / 2, 0));
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.add(new THREE.BoxGeometry(0.3, H, 0.3), C.woodDark, P((a * W) / 2, yb + H / 2, (b * D) / 2));
        for (let u = -W / 2 + 2.4; u < W / 2 - 1; u += 2.4) for (const v of [-1, 1]) B.add(new THREE.BoxGeometry(0.22, H, 0.12), C.woodDark, P(u, yb + H / 2, (v * D) / 2 + v * 0.04));
        for (const v of [-1, 1]) B.add(new THREE.BoxGeometry(W + 0.1, 0.24, 0.12), C.woodDark, P(0, yb + H * 0.55, (v * D) / 2 + v * 0.05));
        for (let u = -W / 2 + 1.5; u < W / 2 - 1; u += 2.4) B.add(new THREE.BoxGeometry(1.8, 1.2, 0.08), C.shoji, P(u + 0.4, yb + 1.0, D / 2 + 0.06));
        B.add(new THREE.BoxGeometry(W, 0.2, 1.3), C.plank, P(0, yb + 0.3, D / 2 + 0.7));
        if (kind === 'thatch') {
          B.add(roofGeo(W + 2.6, D + 2.6, 4.6, 0.25), C.thatch, P(0, yb + H, 0));
          B.add(new THREE.BoxGeometry(Math.max(1, W - D) + 1.2, 0.8, 1.2), C.thatchDark, P(0, yb + H + 4.5, 0));
        } else {
          B.add(roofGeo(W + 2.2, D + 2.2, 2.9, 0.9), C.tile, P(0, yb + H, 0));
          B.add(new THREE.BoxGeometry(Math.max(1, W - D) + 0.6, 0.45, 0.6), C.tileDark, P(0, yb + H + 2.95, 0));
        }
        wallRing(x, z, W, D, yaw);
        blocker(world, x, lo, z, W, yb - lo + H + 2.5, D, yaw);
      }
      world.houses.push({ x, z, r: Math.hypot(W, D) / 2 });
      built.push([x, z, Math.hypot(W, D) / 2 + 2]);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [a, b] of [[-1, -1], [1, 1]]) { const lx = a * (W / 2 + 3), lz = b * (D / 2 + 3); cover(x + lx * c + lz * s, z - lx * s + lz * c); }
    }
    // bamboo fences round the gardens (breakable), lanterns along the street, a well and the village shrine
    const fPost = new THREE.CylinderGeometry(0.09, 0.09, 1.5, 5), fRail = new THREE.BoxGeometry(2.5, 0.08, 0.08);
    const fence = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 2.5)), yawF = Math.atan2(-(bz - az), bx - ax);
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n;
        if (world.roadDist((x0 + x1) / 2, (z0 + z1) / 2) < 6) continue;
        const fy = world.heightAt(x0, z0), it = BR.item({ seg: [x0, z0, x1, z1], y: fy, color: '#8aa050', chips: 5 });
        BR.part(it, fPost, C.bamboo, M4(x0, fy + 0.7, z0));
        for (const hh of [0.5, 1.0, 1.35]) BR.part(it, fRail, C.bambooDark, M4((x0 + x1) / 2, fy + hh, (z0 + z1) / 2, yawF, 0, 0, len / n / 2.5, 1, 1));
      }
    };
    for (const [x, z, yaw, kind] of houses) {
      if (kind === 'kura' || rng() < 0.3) continue;
      const c = Math.cos(yaw), s = Math.sin(yaw), Wg = 16, D0 = -6, D1 = -15;
      const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const a = P(-Wg / 2, D0), b = P(-Wg / 2, D1), cc = P(Wg / 2, D1), d = P(Wg / 2, D0);
      if (![a, b, cc, d].every(([px, pz]) => world.roadDist(px, pz) > 5 && Math.hypot(px - V.x, pz - V.z) < V.r1)) continue;
      fence(...a, ...b); fence(...b, ...cc); fence(...cc, ...d);
    }
    for (const road of [L.roads[9]]) for (let i = 2; i < road.length - 2; i += 3) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1], len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
      if (Math.hypot(ax - V.x, az - V.z) > V.r0) continue;
      lantern(ax + nx * 6, az + nz * 6); lantern(ax - nx * 6, az - nz * 6);
    }
    // a village shrine with its own little torii, and a well
    for (let tries = 0; tries < 60; tries++) {
      const x = V.x + (rng() - 0.5) * 120, z = V.z + (rng() - 0.5) * 120;
      if (Math.hypot(x - V.x, z - V.z) > V.r0 - 14 || world.roadDist(x, z) < 12 || !clear(x, z, 9)) continue;
      const y = world.heightAt(x, z), P = local(x, z, 0);
      B.add(new THREE.BoxGeometry(5, 0.8, 5), C.stone, P(0, y + 0.2, 0));
      B.add(new THREE.BoxGeometry(3, 2.4, 3), C.wood, P(0, y + 1.8, 0));
      B.add(roofGeo(5, 5, 2, 0.7), C.tile, P(0, y + 3, 0));
      wallRing(x, z, 4, 4, 0, 1.3, 0.8);
      blocker(world, x, y, z, 4, 4.5, 4);
      built.push([x, z, 4]);
      torii(x, z + 7, 0, 1, 4, 4);
      break;
    }
    for (let tries = 0; tries < 60; tries++) {
      const x = V.x + (rng() - 0.5) * 120, z = V.z + (rng() - 0.5) * 120;
      if (Math.hypot(x - V.x, z - V.z) > V.r0 - 10 || world.roadDist(x, z) < 8 || !clear(x, z, 3)) continue;
      const y = world.heightAt(x, z);
      B.add(new THREE.CylinderGeometry(1.1, 1.2, 1, 10), C.stone, M4(x, y + 0.5, z));
      for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(0.2, 2.6, 0.2), C.wood, M4(x + s * 1, y + 1.3, z));
      B.add(roofGeo(3, 2, 0.8, 0.2), C.tile, M4(x, y + 2.6, z));
      world.colliders.push({ x, z, r: 1.3, kind: 'post' });
      built.push([x, z, 3]);
      break;
    }
    // cherry trees between the houses
    for (let tries = 0, n = 0; n < 34 && tries < 600; tries++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (V.r0 + 4), x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r;
      if (world.roadDist(x, z) < 7 || !clear(x, z, 3)) continue;
      L.groveTrees.push([x, z]); built.push([x, z, 2]); n++;
    }
  }

  // ------------------------------------------------------------ rice paddies: still water on each terrace step
  {
    const TT = L.TERRACE, pos = [];
    for (let f = 1; f < 8; f++) {
      const level = L.GROUND + f * TT.step;
      const rOut = TT.r1 - ((TT.r1 - TT.r0) * f) / (TT.top / TT.step) - 1.4, rIn = TT.r1 - ((TT.r1 - TT.r0) * (f + 0.62)) / (TT.top / TT.step) + 0.8;
      if (rOut - rIn < 1.5) continue;
      const n = Math.ceil((Math.PI * 2 * rOut) / 4);
      for (let k = 0; k < n; k++) {
        const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
        const q = [[rIn, a0], [rOut, a0], [rOut, a1], [rIn, a1]].map(([r, a]) => [TT.x + Math.cos(a) * r, TT.z + Math.sin(a) * r]);
        if (!q.every(([x, z]) => Math.abs(world.heightAt(x, z) - level) < 0.12 && Math.abs(x) < 400 && Math.abs(z) < 400)) continue;
        const y = level + 0.1, [p0, p1, p2, p3] = q;
        pos.push(p0[0], y, p0[1], p2[0], y, p2[1], p1[0], y, p1[1], p0[0], y, p0[1], p3[0], y, p3[1], p2[0], y, p2[1]);
      }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, C.paddy);
      m.receiveShadow = true;
      scene.add(m);
    }
    // a farmhouse on the top terrace
    const x = TT.x + 6, z = TT.z - 4, yaw = 0.4, P = local(x, z, yaw), [lo, hi] = groundMin(x, z, 12, 9, yaw), yb = hi + 0.4;
    B.add(new THREE.BoxGeometry(12.8, yb - lo + 0.4, 9.8), C.stone, P(0, (yb + lo) / 2 - 0.2, 0));
    B.add(new THREE.BoxGeometry(12, 3.1, 9), C.plaster, P(0, yb + 1.55, 0));
    B.add(roofGeo(14.6, 11.6, 4.8, 0.25), C.thatch, P(0, yb + 3.1, 0));
    wallRing(x, z, 12, 9, yaw);
    blocker(world, x, lo, z, 12, yb - lo + 6, 9, yaw);
    world.houses.push({ x, z, r: 8 });
    built.push([x, z, 9]);
    cover(x - 9, z + 4);
  }

  // ------------------------------------------------------------ waterfalls (decorative cascades and spray)
  const cascade = (pts, w) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay, az] = pts[i - 1], [bx, by, bz] = pts[i], len = Math.hypot(bx - ax, by - ay, bz - az), yaw = Math.atan2(-(bz - az), bx - ax), pitch = Math.atan2(by - ay, Math.hypot(bx - ax, bz - az));
      B.add(new THREE.BoxGeometry(len + 0.3, 0.12, w), C.fall, M4((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, yaw, 0, pitch));
      B.add(new THREE.BoxGeometry(len + 0.3, 0.14, w * 0.35), C.foam, M4((ax + bx) / 2, (ay + by) / 2 + 0.05, (az + bz) / 2 + (i % 2 ? 0.6 : -0.6), yaw, 0, pitch));
    }
    const [ex, ey, ez] = pts[pts.length - 1];
    for (let k = 0; k < 7; k++) B.add(new THREE.IcosahedronGeometry(1 + rng() * 1.2, 0), C.foam, M4(ex + (rng() - 0.5) * w, ey + 0.2 + rng() * 0.6, ez + (rng() - 0.5) * w, rng() * 3, 0, 0, 1, 0.5, 1));
  };
  const fallLine = (x0, z0, x1, z1, n = 16) => { const out = []; for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; out.push([x, Math.max(world.water + 0.05, world.heightAt(x, z) + 0.25), z]); } return out; };
  cascade(fallLine(-264, -236, -248, -206), 4.5);                          // off the western heights into the stream pool
  cascade(fallLine(446, -224, 396, -212, 18), 7);                          // where the river leaves the eastern mountains
  for (const [x, z, h] of [[-264, -238, 3], [-270, -232, 2.4], [-258, -240, 2.2]]) {
    rocks.add(rockPrism(1.6 * h, 2 * h, h * 1.6, 7, rng), M4(x, world.heightAt(x, z) + h * 0.5, z, rng() * 3), (c, cx, cy, cz, ny) => c.set(ny > 0.6 ? '#6c7a48' : '#8a8780'));
    world.colliders.push({ x, z, r: 1.8 * h, kind: 'rock' });
  }

  // ------------------------------------------------------------ grey rock outcrops (cover) on the heights, ridge, outcrop and river banks
  const stoneColor = (c, cx, cy, cz, ny) => c.set(ny > 0.62 ? (world.noise(cx * 0.2, cz * 0.2) > 0 ? '#6c7a48' : '#7e8a56') : world.noise(cx * 0.3, cy * 0.3) > 0 ? '#8e8b84' : '#7a7770');
  const outcrop = (x, z, s) => {
    const y = world.heightAt(x, z);
    for (let k = 0; k < 3; k++) {
      const ox = (rng() - 0.5) * s * 1.6, oz = (rng() - 0.5) * s * 1.6, h = s * (0.8 + rng() * 0.9), r = s * (0.55 + rng() * 0.35);
      rocks.add(rockPrism(r * 0.6, r, h, 6, rng, 0.25), M4(x + ox, y + h / 2 - 0.6, z + oz, rng() * 3, (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.2), stoneColor);
      world.colliders.push({ x: x + ox, z: z + oz, r: r * 0.85, kind: 'rock' });
    }
    blocker(world, x, y - 0.5, z, s * 1.6, s * 1.2, s * 1.6);
    built.push([x, z, s * 1.6]);
    cover(x + s * 2.2, z); cover(x - s * 2.2, z);
  };
  const spots = [];
  for (let tries = 0; spots.length < 34 && tries < 4000; tries++) {
    const x = (rng() - 0.5) * 780, z = (rng() - 0.5) * 780, n = world.normalAt(x, z).y;
    const H = L.HEIGHTS, onHeights = Math.hypot((x - H.x) / H.rx, (z - H.z) / H.rz) < 0.75, onOut = Math.hypot(x - L.OUTCROP.x, z - L.OUTCROP.z) < L.OUTCROP.r0 - 6;
    const ridge = x > 250 && x < 345 && z > -170 && z < 110 && Math.abs(z - L.RIDGE.pass) > 26, bank = L.riverDist(x, z) > 22 && L.riverDist(x, z) < 40;
    if (!(onHeights || onOut || ridge || (bank && rng() < 0.3))) continue;
    if (n < 0.8 || world.roadDist(x, z) < 12 || L.reserved(x, z) || !clear(x, z, 7) || L.spawns.some((s) => Math.hypot(x - s.x, z - s.y) < 80)) continue;
    if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < 30)) continue;
    spots.push([x, z]);
    outcrop(x, z, 2.2 + rng() * 1.8);
  }

  // ------------------------------------------------------------ distant mountains, a snow-capped peak to the north-east
  const mountColor = (snowLine) => (c, cx, cy, cz, ny) => (cy > snowLine + world.noise(cx * 0.01, cz * 0.01) * 12 ? c.set(ny > 0.3 ? '#f2f2f6' : '#d6d8e2') : c.set(ny > 0.6 ? '#5f6e4a' : cy > 60 ? '#7d8090' : '#6a7258'));
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * Math.PI * 2 + rng() * 0.12, R = 600 + rng() * 260, x = Math.cos(a) * R, z = Math.sin(a) * R;
    const h = 80 + rng() * 110, r = 90 + rng() * 80;
    far.add(rockPrism(r * 0.12, r, h + 40, 9, rng, 0.14), M4(x, (h + 40) / 2 - 30, z, rng() * 3), mountColor(150));
  }
  far.add(rockPrism(14, 230, 300, 11, rng, 0.06), M4(640, 120, -700, 0.3), mountColor(160));                 // the great peak
  far.add(rockPrism(60, 140, 120, 9, rng, 0.1), M4(500, 30, -560, 0.8), mountColor(150));

  // ------------------------------------------------------------ cherry groves
  const groves = [[-120, -60, 26], [118, 60, 24], [-84, 96, 22], [86, -92, 20], [-300, -300, 34], [235, -258, 22], [-370, 230, 22], [-168, 40, 18],
    [140, -140, 18], [-60, 230, 24], [60, 300, 18], [-120, -250, 20], [290, 60, 20], [-300, 120, 22], [190, -40, 18], [-30, -230, 18]];
  for (const [gx, gz, gr] of groves) {
    for (let k = 0, tries = 0; k < Math.round(gr * 0.6) && tries < 200; tries++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * gr, x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r;
      if (world.roadDist(x, z) < 6.5 || L.riverDist(x, z) < 15 || L.onRamp(x, z, 2) || !clear(x, z, 3) || world.normalAt(x, z).y < 0.85) continue;
      if (Math.hypot(x - L.cap.x, z - L.cap.y) < 56 || L.spawns.some((s) => Math.hypot(x - s.x, z - s.y) < 50)) continue;
      L.groveTrees.push([x, z]); built.push([x, z, 2.5]); k++;
    }
  }
  // a few old cherries on the temple hilltop
  for (const [x, z] of [[-22, 12], [22, 12], [-40, -6], [40, -6], [-18, -58], [18, -58]]) if (clear(T.x + x, T.z + z, 2)) L.groveTrees.push([T.x + x, T.z + z]);

  // ------------------------------------------------------------ bamboo stands (tanks flatten them)
  const stalk = new THREE.CylinderGeometry(0.11, 0.13, 9, 5), leafTuft = new THREE.IcosahedronGeometry(1.1, 0);
  const bambooMat = C.bamboo, leafMat = mat('#6f8f3c');
  for (let tries = 0, n = 0; n < 40 && tries < 3000; tries++) {
    const cx = (rng() - 0.5) * 760, cz = (rng() - 0.5) * 760;
    const nearV = Math.hypot(cx - L.VILLAGE.x, cz - L.VILLAGE.z) < L.VILLAGE.r1 + 30, nearR = L.riverDist(cx, cz) > 16 && L.riverDist(cx, cz) < 36;
    if (!(nearV || nearR) || world.roadDist(cx, cz) < 8 || L.onRamp(cx, cz, 4) || !clear(cx, cz, 4) || world.normalAt(cx, cz).y < 0.9) continue;
    if (Math.hypot(cx - L.cap.x, cz - L.cap.y) < 80 || L.spawns.some((s) => Math.hypot(cx - s.x, cz - s.y) < 60)) continue;
    for (let k = 0; k < 6; k++) {
      const x = cx + (rng() - 0.5) * 7, z = cz + (rng() - 0.5) * 7, y = world.heightAt(x, z), h = 0.8 + rng() * 0.4, lean = (rng() - 0.5) * 0.12;
      const it = BR.item({ x, z, r: 1, y, color: '#7f9a48', chips: 4 });
      BR.part(it, stalk, bambooMat, M4(x, y + 4.5 * h, z, 0, lean, lean, 1, h, 1));
      BR.part(it, leafTuft, leafMat, M4(x + lean * 8, y + 8.6 * h, z - lean * 8, rng() * 3, 0, 0, 1.3, 0.8, 1.3));
    }
    built.push([cx, cz, 5]);
    n++;
  }


  // ------------------------------------------------------------ the castle: stone-clad flanks, corner towers, rim halls
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const rampA = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  const rampGap = (a) => Math.min(...rampA.map((r) => Math.abs(wrapA(a - r))));
  const onRim = (a, r) => [T.x + Math.sin(a) * r, T.z - Math.cos(a) * r];
  {
    // ishigaki: courses of grey stone laid over the steep flanks of the hill (visual: the slope is too steep to drive)
    const NA = 260, NR = 14, R0 = T.r0 - 2, R1 = T.r1 + 4, pos = [], col = [];
    const tones = ['#a09a90', '#8c877e', '#b0aa9f', '#958f86'].map((c) => new THREE.Color(c));
    const P = (a, r) => { const [x, z] = onRim(a, r); return [x, world.heightAt(x, z) + 0.35, z]; };
    for (let i = 0; i < NA; i++) {
      const a0 = (i / NA) * Math.PI * 2, a1 = ((i + 1) / NA) * Math.PI * 2;
      if (rampGap((a0 + a1) / 2) < 0.36) continue;
      for (let j = 0; j < NR; j++) {
        const r0 = R0 + ((R1 - R0) * j) / NR, r1 = R0 + ((R1 - R0) * (j + 1)) / NR;
        const p00 = P(a0, r0), p10 = P(a1, r0), p01 = P(a0, r1), p11 = P(a1, r1);
        if ((p00[1] - p01[1]) / (r1 - r0) < 0.45 || (p10[1] - p11[1]) / (r1 - r0) < 0.45) continue;   // only the steep part
        const band = Math.floor((p00[1] + p01[1]) / 2 / 1.25), c = tones[(band * 3 + ((i + (band % 2)) >> 1)) % 4];
        pos.push(...p00, ...p01, ...p11, ...p00, ...p11, ...p10);
        for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, paperMaterial(0xffffff, { ink: 0.5, side: THREE.DoubleSide }));
    m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.material.polygonOffsetUnits = -2;
    m.receiveShadow = true;
    scene.add(m);
  }
  // yagura: watchtowers on the rim (stone base, white walls, blue roofs)
  const yagura = (x, z, yaw, k = 1, tiers = 2) => {
    const y = world.heightAt(x, z), P = (lx, ly, lz, ry = 0) => M4(x, y, z, yaw).multiply(M4(lx * k, ly * k, lz * k, ry, 0, 0, k, k, k));
    for (let q = 0; q < 3; q++) B.add(new THREE.BoxGeometry(9.4 - q * 0.5, 1, 9.4 - q * 0.5), q % 2 ? C.stoneDark : C.stone, P(0, q + 0.5 - 0.6, 0));
    let yy = 2.4;
    for (let t = 0; t < tiers; t++) {
      const W = 7.6 - t * 2.2, H = t ? 3 : 4;
      B.add(new THREE.BoxGeometry(W, H, W), C.plaster, P(0, yy + H / 2, 0));
      B.add(new THREE.BoxGeometry(W + 0.1, 0.8, W + 0.1), C.woodDark, P(0, yy + 0.4, 0));
      for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) for (const u of t ? [0] : [-1.6, 1.6]) B.add(new THREE.BoxGeometry(1, 1, 0.1), C.black, M4(x, y, z, yaw).multiply(M4(0, 0, 0, r)).multiply(M4(u * k, (yy + H * 0.62) * k, (W / 2 + 0.04) * k, 0, 0, 0, k, k, k)));
      yy += H;
      B.add(roofGeo(W + 3.4, W + 3.4, t === tiers - 1 ? 2.8 : 1.4, 1.1), C.tile, P(0, yy, 0));
      yy += t === tiers - 1 ? 0 : 0.7;
    }
    for (const sx of [-1, 1]) B.add(new THREE.ConeGeometry(0.3, 1, 5), C.gold, P(sx * 1.4, yy + 2.9, 0, 0));
    wallRing(x, z, 8.6 * k, 8.6 * k, yaw, 1.2, 0.8);
    world.colliders.push({ x, z, r: 3.6 * k, kind: 'wall' });
    blocker(world, x, y - 0.6, z, 8.6 * k, (yy + 3) * k, 8.6 * k, yaw);
    built.push([x, z, 6.5 * k]);
  };
  // corner towers at the diagonals, and smaller turrets either side of the east and west ramp tops
  for (let q = 0; q < 4; q++) { const a = Math.PI / 4 + (q * Math.PI) / 2, [x, z] = onRim(a, 47.5); if (clear(x, z, 5)) { yagura(x, z, -a, 1, 2); cover(...onRim(a, 40)); } }
  for (const c of [Math.PI / 2, -Math.PI / 2]) for (const d of [-0.4, 0.4]) { const a = c + d, [x, z] = onRim(a, 48); if (clear(x, z, 4)) yagura(x, z, -a, 0.75, 1); }
  // long halls along the rim (backs to the drop, red posts and shoji facing the courtyard)
  for (let q = 0; q < 4; q++) for (const d of [0.58, 1.0]) {
    const a = (q * Math.PI) / 2 + d, [x, z] = onRim(a, 47);
    if (rampGap(a) < 0.45 || !clear(x, z, 6)) continue;
    const y = world.heightAt(x, z), yaw = -a, P = (lx, ly, lz, ry = 0) => M4(x, y, z, yaw).multiply(M4(lx, ly, lz, ry));
    const W = 11, D = 6;
    B.add(new THREE.BoxGeometry(W + 1, 0.9, D + 1), C.stone, P(0, 0.2, 0));
    B.add(new THREE.BoxGeometry(W, 3.2, D - 1.4), C.plaster, P(0, 2.2, -0.7));
    for (let u = -W / 2 + 1.2; u < W / 2 - 0.5; u += 2.2) B.add(new THREE.BoxGeometry(1.6, 1.6, 0.1), C.shoji, P(u + 0.3, 2.1, D / 2 - 1.35));
    for (let u = -W / 2; u <= W / 2 + 0.01; u += W / 4) B.add(new THREE.CylinderGeometry(0.22, 0.25, 3.4, 8), C.red, P(u, 2.3, D / 2 - 0.3));
    B.add(new THREE.BoxGeometry(W + 0.4, 0.35, 0.4), C.red, P(0, 3.8, D / 2 - 0.3));
    B.add(roofGeo(W + 3, D + 3, 2.6, 0.9), C.tile, P(0, 4, 0));
    B.add(new THREE.BoxGeometry(W - D + 0.8, 0.4, 0.5), C.tileDark, P(0, 6.6, 0));
    wallRing(x, z, W, D, yaw, 1.2, 0.75);
    blocker(world, x, y, z, W, 5.5, D, yaw);
    built.push([x, z, 7]);
    cover(...onRim(a, 40));
  }
  // two green-roofed pavilions on the courtyard (open sided: posts only), stone lanterns in front of them
  for (const s of [-1, 1]) {
    const x = T.x + s * 24, z = T.z - 22, y = world.heightAt(x, z);
    if (!clear(x, z, 4)) continue;
    B.add(new THREE.BoxGeometry(6, 0.5, 6), C.stone, M4(x, y + 0.1, z));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { B.add(new THREE.CylinderGeometry(0.2, 0.22, 3.2, 8), C.red, M4(x + a * 2.3, y + 1.9, z + b * 2.3)); world.colliders.push({ x: x + a * 2.3, z: z + b * 2.3, r: 0.5, kind: 'post' }); }
    B.add(roofGeo(7.5, 7.5, 2.4, 0.9), C.tileGreen, M4(x, y + 3.5, z));
    B.add(new THREE.ConeGeometry(0.3, 0.9, 6), C.gold, M4(x, y + 6.2, z));
    blocker(world, x, y + 3.4, z, 6.5, 2.4, 6.5);
    built.push([x, z, 4.5]);
  }

  // ------------------------------------------------------------ rock spires round the edge of the map, pines on top
  const spireColor = (c, cx, cy, cz, ny) => (ny > 0.55 ? c.set(world.noise(cx * 0.1, cz * 0.1) > 0 ? '#5d9a3a' : '#6fae45')
    : c.set(cy % 9 < 4.5 ? (world.noise(cx * 0.05, cy * 0.08) > 0 ? '#8d8698' : '#7d768a') : world.noise(cx * 0.07, cz * 0.07) > 0 ? '#9a94a2' : '#6f6a7c'));
  const spires = [];
  const spire = (x, z, h, r, flatTop = false) => {
    const y = world.heightAt(x, z) - 2;
    // two or three stacked, offset prisms: a jagged pillar, wider at the foot; green ledges where the top is flat
    rocks.add(rockPrism(r * 0.62, r, h * 0.55, 7, rng, 0.22), M4(x, y + h * 0.27, z, rng() * 3), spireColor);
    const ox = (rng() - 0.5) * r * 0.3, oz = (rng() - 0.5) * r * 0.3;
    rocks.add(rockPrism(flatTop ? r * 0.55 : r * 0.28, r * 0.66, h * 0.5, 6, rng, 0.2), M4(x + ox, y + h * 0.75, z + oz, rng() * 3), spireColor);
    if (!flatTop && rng() < 0.6) rocks.add(rockPrism(r * 0.08, r * 0.3, h * 0.22, 5, rng, 0.25), M4(x + ox * 1.6, y + h * 1.08, z + oz * 1.6, rng() * 3), spireColor);
    // grassy ledge and pines
    const ty = y + h;
    B.add(new THREE.CylinderGeometry(r * (flatTop ? 0.58 : 0.34), r * (flatTop ? 0.6 : 0.36), 0.6, 7), C.pineLight, M4(x + ox, ty - 0.1, z + oz, rng() * 3));
    if (!flatTop) { gardenPine(x + ox + r * 0.12, ty, z + oz, 0.9 + rng() * 0.5); if (rng() < 0.5) gardenPine(x + ox - r * 0.3, y + h * 0.62, z + oz + r * 0.45, 0.8); }
    world.colliders.push({ x, z, r: r * 0.9, kind: 'rock' });
    blocker(world, x, y, z, r * 1.3, h, r * 1.3);
    built.push([x, z, r + 2]);
    spires.push({ x: x + ox, z: z + oz, top: ty, r, flatTop });
  };
  // the tallest one carries a small pagoda, like a mountain shrine (west, beyond the valley road)
  {
    let best = null;
    for (const [x, z] of [[-418, 30], [-420, -60], [-414, 120], [-405, -150]]) {
      if (world.roadDist(x, z) > 34 && L.riverDist(x, z) > 40 && clear(x, z, 22)) { best = [x, z]; break; }
    }
    if (best) {
      spire(best[0], best[1], 46, 20, true);
      const S = spires[spires.length - 1];
      pagoda(S.x, S.z, S.top + 0.1, 0.5, 0.85, 4);
      gardenPine(S.x + 7, S.top, S.z - 6, 1.2); gardenPine(S.x - 7, S.top, S.z + 5, 1);
    }
  }
  // clusters of two to five pillars (a tall one and its smaller neighbours)
  const spireOK = (x, z, r) => world.roadDist(x, z) > r + 16 && L.riverDist(x, z) > r + 18 && !L.reserved(x, z) && !L.onRamp(x, z, r) && clear(x, z, r + 3)
    && !L.spawns.some((s) => Math.hypot(x - s.x, z - s.y) < 110) && Math.hypot(x - L.TERRACE.x, z - L.TERRACE.z) > L.TERRACE.r1 + r && Math.max(Math.abs(x), Math.abs(z)) < 445;
  for (let tries = 0, n = 0; n < 16 && tries < 5000; tries++) {
    const x = (rng() - 0.5) * 880, z = (rng() - 0.5) * 880, edge = Math.max(Math.abs(x), Math.abs(z));
    const onRidge = x > 262 && x < 336 && z > -160 && z < 100 && Math.abs(z - L.RIDGE.pass) > 34;
    if (!(edge > 345 || onRidge)) continue;
    const r = 8 + rng() * 8, h = 34 + rng() * 30 + (edge > 400 ? 10 : 0);
    if (!spireOK(x, z, r)) continue;
    spire(x, z, h, r);
    const k = 1 + Math.floor(rng() * 4);
    for (let j = 0, t2 = 0; j < k && t2 < 30; t2++) {
      const a = rng() * Math.PI * 2, d = r + 6 + rng() * 14, x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d, r2 = 4 + rng() * 5;
      if (!spireOK(x2, z2, r2)) continue;
      spire(x2, z2, h * (0.4 + rng() * 0.4), r2);
      j++;
    }
    n++;
  }

  // ------------------------------------------------------------ a small temple on the north-east outcrop
  {
    const O = L.OUTCROP, x = O.x + 4, z = O.z - 14, yaw = 0.1, P = local(x, z, yaw), [lo, hi] = groundMin(x, z, 14, 9, yaw), yb = hi + 0.5;
    if (clear(x, z, 9)) {
      B.add(new THREE.BoxGeometry(15, yb - lo + 0.6, 10), C.stone, P(0, (yb + lo) / 2 - 0.3, 0));
      B.add(new THREE.BoxGeometry(12, 3.6, 7), C.plaster, P(0, yb + 1.8, -0.4));
      for (let u = -5; u <= 5.01; u += 2.5) B.add(new THREE.CylinderGeometry(0.25, 0.28, 3.8, 8), C.red, P(u, yb + 1.9, 3.6));
      for (let u = -4; u <= 4; u += 2.6) B.add(new THREE.BoxGeometry(1.8, 1.8, 0.1), C.shoji, P(u, yb + 1.7, 3.12));
      B.add(roofGeo(16, 11, 3.4, 1.2), C.tile, P(0, yb + 3.8, 0));
      B.add(new THREE.BoxGeometry(6, 0.45, 0.6), C.tileDark, P(0, yb + 7.2, 0));
      wallRing(x, z, 14, 9, yaw);
      blocker(world, x, lo, z, 14, yb - lo + 7, 9, yaw);
      built.push([x, z, 10]);
      cover(x - 10, z + 8); cover(x + 10, z + 8);
      lantern(x - 4, z + 9); lantern(x + 4, z + 9);
    }
  }
  // garden pines round the castle foot and along the ring road
  for (let tries = 0, n = 0; n < 26 && tries < 800; tries++) {
    const a = rng() * Math.PI * 2, r = T.r1 + 8 + rng() * 30, [x, z] = onRim(a, r);
    if (world.roadDist(x, z) < 8 || L.onRamp(x, z, 3) || L.riverDist(x, z) < 15 || !clear(x, z, 3) || world.normalAt(x, z).y < 0.85) continue;
    gardenPine(x, world.heightAt(x, z) - 0.2, z, 0.9 + rng() * 0.4);
    world.colliders.push({ x, z, r: 0.6, kind: 'post' });
    built.push([x, z, 3]);
    n++;
  }

  B.build(scene, null);
  rocks.build(scene, rockMat, null);
  far.build(scene, rockMat, null);
  L.built = built;
}
