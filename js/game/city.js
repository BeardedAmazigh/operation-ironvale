/**
 * "Old Town": a European city map. Street grid with a tree-lined central boulevard from base to base,
 * a square with a monument at the flag, perimeter blocks of 3-5 storey terraced buildings with courtyards,
 * parks, streetlamps, wrecked cars and some bomb damage. Everything is procedural, low poly, cheap to draw
 * (painted facade textures instead of modelled windows), and the AI gets a street graph to route through.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paperMaterial, paperize } from './paper.js';

const LINES = [-300, -200, -100, 0, 100, 200, 300];      // street centrelines, both axes
const HALF = (v) => (v === 0 ? 13 : 8);                    // boulevard is 26 m wide, other streets 16 m
const WALK = 4;                                            // sidewalk width
const EXTENT = 330;                                        // the city stops here; outskirts beyond
const BAY = 3.2, FLOOR = 3.2, SHOP = 4.0;                  // facade grid (m)

/** Seeded city layout: blocks, buildings, parks. Built before the terrain so ground types can follow it. */
export function cityLayout(rng, { cap, spawns }) {
  const blocks = [], buildings = [], gaps = [];
  const parks = new Set(['1,4', '4,1', '0,2', '5,3', '2,0', '3,5']);
  for (let i = 0; i < LINES.length - 1; i++) for (let j = 0; j < LINES.length - 1; j++) {
    const x0 = LINES[i] + HALF(LINES[i]) + WALK, x1 = LINES[i + 1] - HALF(LINES[i + 1]) - WALK;
    const z0 = LINES[j] + 8 + WALK, z1 = LINES[j + 1] - 8 - WALK;
    const b = { i, j, x0, x1, z0, z1, park: parks.has(`${i},${j}`) };
    blocks.push(b);
    if (b.park) continue;
    // perimeter block: buildings on all four sides around a courtyard
    const d = 11 + rng() * 2.5;
    const row = (from, to, place) => {
      let p = from;
      while (to - p > 6) {
        const bays = Math.max(2, Math.min(5, Math.round((7 + rng() * 7) / BAY)));
        let w = bays * BAY;
        if (to - p - w < 6.4) w = to - p;             // last building fills the row
        place(p, w);
        p += w;
      }
    };
    const add = (cx, cz, w, dd, yaw) => {
      const near = (x, z, r) => Math.hypot(cx - x, cz - z) < r;
      if (near(cap.x, cap.y, 64) || spawns.some((s) => near(s.x, s.y, 75))) return;
      if (rng() < 0.06) { gaps.push({ cx, cz, w, d: dd, yaw }); return; }   // bombed-out lot
      const along = Math.abs(Math.sin(yaw)) < 0.5;   // facade runs along x
      const hw = (along ? w : dd) / 2, hd = (along ? dd : w) / 2;
      buildings.push({ cx, cz, w, d: dd, yaw, floors: 3 + Math.floor(rng() * 3), minx: cx - hw, maxx: cx + hw, minz: cz - hd, maxz: cz + hd,
        style: Math.floor(rng() * 1000), damaged: rng() < 0.12, mansard: rng() < 0.4 });
    };
    row(x0, x1, (p, w) => add(p + w / 2, z0 + d / 2, w, d, Math.PI));          // north side, faces -z
    row(x0, x1, (p, w) => add(p + w / 2, z1 - d / 2, w, d, 0));                // south side, faces +z
    row(z0 + d, z1 - d, (p, w) => add(x0 + d / 2, p + w / 2, w, d, -Math.PI / 2)); // west side, faces -x
    row(z0 + d, z1 - d, (p, w) => add(x1 - d / 2, p + w / 2, w, d, Math.PI / 2));  // east side, faces +x
  }
  // ---- ruins: some buildings are collapsed, more of them around the central square.
  // mound: a rubble hill (high ground) with broken walls on top facing the street;
  // shell: the ground-floor walls still stand around a rubble-strewn lot, the back is open.
  const ruins = [];
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i], dc = Math.hypot(b.cx - cap.x, b.cz - cap.y);
    const p = 0.045 + 0.22 * Math.exp(-(((dc - 85) / 120) ** 2));     // ~5% across town, ~25% around the square
    if (b.w < 7 || rng() >= p) continue;
    buildings.splice(i, 1);
    const kind = rng() < 0.55 ? 'mound' : 'shell';
    ruins.push({ ...b, kind, hm: kind === 'mound' ? 2.6 + rng() * 1.6 : 0.5, seed: Math.floor(rng() * 1e6) });
  }
  // broken walls around the square: cover with firing windows next to the flag
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.35 + rng() * 0.3, r = 36 + rng() * 14;
    ruins.push({ kind: 'wall', cx: cap.x + Math.cos(a) * r, cz: cap.y + Math.sin(a) * r, w: 9.6 + Math.floor(rng() * 2) * 3.2, d: 0.6, yaw: -a + Math.PI / 2, hm: 0, seed: Math.floor(rng() * 1e6), style: Math.floor(rng() * 1000) });
  }
  for (const r of ruins) {
    const along = Math.abs(Math.sin(r.yaw)) < 0.5, pad = r.kind === 'mound' ? r.hm / 0.4 : 2;
    const hw = (along ? r.w : r.d) / 2 + pad, hd = (along ? r.d : r.w) / 2 + pad;
    Object.assign(r, { minx: r.cx - hw, maxx: r.cx + hw, minz: r.cz - hd, maxz: r.cz + hd, c: Math.cos(r.yaw), s: Math.sin(r.yaw) });
  }
  /** Building-local coordinates (u along the facade, v toward the street) of a world point. */
  const toLocal = (r, x, z) => { const dx = x - r.cx, dz = z - r.cz; return [dx * r.c - dz * r.s, dx * r.s + dz * r.c]; };
  const ruinsNear = (x, z) => ruins.filter((r) => x > r.minx && x < r.maxx && z > r.minz && z < r.maxz);
  /** Extra terrain height from rubble: a plateau over the collapsed building, ramps spilling out ~30% steep. */
  const moundAt = (x, z) => {
    let best = 0;
    for (const r of ruinsNear(x, z)) {
      if (r.kind === 'wall') continue;
      const [u, v] = toLocal(r, x, z), a = r.w / 2 - 1.5, b = r.d / 2 - 1.5;
      const e = Math.hypot(Math.max(0, Math.abs(u) - a), Math.max(0, Math.abs(v) - b));
      const R = r.kind === 'mound' ? r.hm / 0.4 : 2.5, k = Math.max(0, 1 - e / R), sm = k * k * (3 - 2 * k);
      const lumps = r.kind === 'mound' ? (0.35 * Math.sin(u * 0.9 + r.seed) * Math.sin(v * 1.1 - r.seed) + 0.2 * Math.sin(u * 2.3 - v * 1.7 + r.seed)) * sm : 0;
      best = Math.max(best, r.hm * sm + lumps);
    }
    return best;
  };
  const inRuin = (x, z) => ruinsNear(x, z).some((r) => r.kind !== 'wall' && moundAt(x, z) > 0.25);

  // spatial grid of footprints for fast "inside a building" checks
  const grid = new Map(), CELLS = 20;
  for (const b of buildings) for (let gx = Math.floor(b.minx / CELLS); gx <= Math.floor(b.maxx / CELLS); gx++) for (let gz = Math.floor(b.minz / CELLS); gz <= Math.floor(b.maxz / CELLS); gz++) {
    const k = gx * 1000 + gz;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(b);
  }
  const inBuilding = (x, z, pad = 0) => {
    for (const b of grid.get(Math.floor(x / CELLS) * 1000 + Math.floor(z / CELLS)) || []) if (x > b.minx - pad && x < b.maxx + pad && z > b.minz - pad && z < b.maxz + pad) return b;
    if (pad > 0) for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (const b of grid.get((Math.floor(x / CELLS) + dx) * 1000 + Math.floor(z / CELLS) + dz) || []) if (x > b.minx - pad && x < b.maxx + pad && z > b.minz - pad && z < b.maxz + pad) return b;
    return null;
  };
  const inCity = (x, z) => Math.abs(x) < EXTENT && Math.abs(z) < EXTENT;
  /** Distance to the nearest street centreline (inside the city). */
  const streetDist = (x, z) => {
    if (!inCity(x, z)) return Infinity;
    let best = Infinity;
    for (const L of LINES) { best = Math.min(best, Math.abs(x - L) - HALF(L) + 8, Math.abs(z - L)); }
    return best;
  };
  const blockAt = (x, z) => blocks.find((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
  const ground = (x, z) => {
    if (!inCity(x, z)) return 0;
    if (Math.hypot(x - cap.x, z - cap.y) < 58) return 4;                      // the square
    for (const L of LINES) { if (Math.abs(x - L) < HALF(L)) return L === 0 && Math.abs(x) < 3.5 ? 0 : 5; if (Math.abs(z - L) < 8) return 5; }
    for (const L of LINES) { if (Math.abs(x - L) < HALF(L) + WALK || Math.abs(z - L) < 8 + WALK) return 4; }
    if (inRuin(x, z)) return 3;                                                // rubble
    const b = blockAt(x, z);
    if (!b || b.park) return 0;
    return inBuilding(x, z, 1) ? 4 : 0;                                        // courtyards are green
  };
  /** Somewhere trees, bushes and grass may grow. */
  const green = (x, z) => ground(x, z) === 0 && !inBuilding(x, z, 2.5) && !ruinsNear(x, z).length;
  // street graph for AI routing: every intersection, linked to its neighbours
  const nodes = [];
  for (const X of LINES) for (const Z of LINES) nodes.push({ x: X, z: Z, links: [] });
  const at = (a, b) => nodes[a * LINES.length + b];
  for (let a = 0; a < LINES.length; a++) for (let b = 0; b < LINES.length; b++) {
    if (a + 1 < LINES.length) { at(a, b).links.push(at(a + 1, b)); at(a + 1, b).links.push(at(a, b)); }
    if (b + 1 < LINES.length) { at(a, b).links.push(at(a, b + 1)); at(a, b + 1).links.push(at(a, b)); }
  }
  return { blocks, buildings, gaps, ruins, moundAt, inBuilding, inCity, streetDist, ground, green, nodes, LINES, HALF, EXTENT };
}

// ---------------------------------------------------------------- facade textures (one bay x one floor, tiled)
const WALLS = ['#e8dcc2', '#d8b884', '#c5ccd0', '#dfb59c', '#b8c0a2', '#9e5a3c', '#e2d6b6', '#b9a48a'];
const SHUTTERS = ['#3f5f3a', '#2f4f6f', '#6a3a2a', null, null];
function facadeTexture(wall, shutter, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = wall; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.06})`; g.fillRect(r() * 128, r() * 128, 2, 2); }
  g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 120, 128, 8);                     // floor line
  if (shutter) { g.fillStyle = shutter; g.fillRect(22, 26, 14, 76); g.fillRect(92, 26, 14, 76); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 30; y < 100; y += 6) { g.fillRect(24, y, 10, 1); g.fillRect(94, y, 10, 1); } }
  g.fillStyle = '#ece6da'; g.fillRect(36, 24, 56, 80);                                 // frame
  const gl = g.createLinearGradient(40, 28, 88, 100);
  gl.addColorStop(0, '#3b4a57'); gl.addColorStop(0.55, '#1c2530'); gl.addColorStop(1, '#2c3946');
  g.fillStyle = gl; g.fillRect(40, 28, 48, 72);                                        // glass
  g.fillStyle = '#ece6da'; g.fillRect(62, 28, 4, 72); g.fillRect(40, 54, 48, 3);       // mullions
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(32, 104, 64, 4);                        // sill shadow
  g.fillStyle = '#d8d2c4'; g.fillRect(32, 102, 64, 4);                                 // sill
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(34, 18, 60, 6);                         // lintel
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function shopTexture(wall, sign, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = wall; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.07})`; g.fillRect(r() * 128, r() * 128, 2, 2); }
  g.fillStyle = sign; g.fillRect(0, 6, 128, 18);                                       // sign band
  g.fillStyle = 'rgba(255,255,255,0.35)'; for (let x = 14; x < 110; x += 12) g.fillRect(x, 12, 7, 6);
  g.fillStyle = '#3a2c22'; g.fillRect(10, 30, 108, 98);                                // frame
  const gl = g.createLinearGradient(14, 34, 114, 128);
  gl.addColorStop(0, '#46525c'); gl.addColorStop(0.6, '#1a2027'); gl.addColorStop(1, '#2a333c');
  g.fillStyle = gl; g.fillRect(14, 34, 100, 94);
  g.fillStyle = '#3a2c22'; g.fillRect(62, 34, 4, 94);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 122, 128, 6);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
let CITY_MATS = null;
/** Emissive mask for the facade/shop textures: only the glass glows. */
function glowMask(rects) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff'; for (const [x, y, w, h] of rects) g.fillRect(x, y, w, h);
  g.fillStyle = '#000'; g.fillRect(62, 0, 4, 128);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const flat = (col, o = {}) => paperMaterial(col, { vertexColors: false, ...o });
function cityMaterials() {
  if (CITY_MATS) return CITY_MATS;
  const signs = ['#7a2a22', '#24476a', '#2e5a34', '#6a5422', '#3a3a3a'];
  CITY_MATS = {
    facades: WALLS.map((w, i) => { const m = flat(0xe6e1d8, { map: facadeTexture(w, SHUTTERS[i % SHUTTERS.length], 11 + i * 7), ink: 0.6 });
      if (i % 3 === 1) { m.emissive.set('#ffb35a'); m.emissiveMap = glowMask([[40, 28, 48, 72]]); m.emissiveIntensity = 1.3; } return m; }),
    shops: WALLS.map((w, i) => { const m = flat(0xe6e1d8, { map: shopTexture(w, signs[i % signs.length], 5 + i * 13), ink: 0.6 });
      if (i % 2 === 0) { m.emissive.set('#ffc070'); m.emissiveMap = glowMask([[14, 34, 100, 94]]); m.emissiveIntensity = 1.1; } return m; }),
    trim: flat('#e4ddcf'),
    roof: flat('#6b7178'),                 // slate
    flat: flat('#5a5652'),
    chimney: flat('#9a5a44'),
    rubble: flat('#8a8076', { ink: 0 }),
    iron: flat('#3a3c3b'),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffd890, emissiveIntensity: 0.9, roughness: 0.4 }),
    car: ['#9a4a40', '#4a6a86', '#7a7f62', '#a4a49c', '#4a4a4a'].map((col) => flat(col)),
    burnt: flat('#3a3430', { ink: 0 }),
    tyre: flat('#262626', { ink: 0 }),
    glass: flat('#2c3a46', { ink: 0 }),
    stone: flat('#c9c0b0'),
    bronze: flat('#5e6a52'),
  };
  return CITY_MATS;
}

/** Box with facade UVs: one texture tile per bay horizontally and per floor vertically (local units). */
function facadeBox(w, h, d, bay = BAY, floor = FLOOR, v0 = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), az = Math.abs(n.getZ(i));
    const u = az > 0.5 ? (p.getX(i) + w / 2) / bay : ax > 0.5 ? (p.getZ(i) + d / 2) / bay : 0;
    uv.setXY(i, u, ax > 0.5 || az > 0.5 ? (p.getY(i) + h / 2) / floor + v0 : 0.02);
  }
  return g;
}

/** Collects geometry per material, merges, adds to the scene (and to shell/sight blockers). */
class Batch {
  constructor() { this.map = new Map(); }
  add(geo, mat, m) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(m);
    g = paperize(g, { lines: !!mat.userData?.paper, strokes: !!mat.userData?.paper });
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  build(scene, blockers) {
    for (const [mat, geos] of this.map) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      if (blockers) blockers.push(mesh);
      geos.forEach((g) => g.dispose());
    }
  }
}
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Build every building, the monument, lamps, wrecks and rubble; register colliders. */
const BLOCKER = new THREE.MeshBasicMaterial({ visible: false }), UNIT = new THREE.BoxGeometry(1, 1, 1);
/** Invisible box that stops shells and blocks sight. One small mesh per object keeps raycasts cheap
 *  (the merged render meshes span the whole city, so testing rays against them would be very slow). */
function blocker(world, x, y, z, w, h, d, yaw) {
  const m = new THREE.Mesh(UNIT, BLOCKER);
  m.position.set(x, y + h / 2, z); m.rotation.y = yaw; m.scale.set(w, h, d);
  m.updateMatrixWorld(true);
  world.scene.add(m);
  world.blockers.push(m);
}

export function buildCity(world, rng) {
  const C = world.city, CM = cityMaterials(), B = new Batch(), P = new Batch();
  const wall = (cx, cz) => world.colliders.push({ x: cx, z: cz, r: 0.8, kind: 'wall' });
  for (const b of C.buildings) {
    const { cx, cz, w, d, yaw } = b, vi = b.style % WALLS.length;
    const cc = Math.cos(yaw), ss = Math.sin(yaw);
    const y0 = Math.min(...[[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, e]) => world.heightAt(cx + (a * w / 2) * cc + (e * d / 2) * ss, cz - (a * w / 2) * ss + (e * d / 2) * cc))) - 0.3;
    const rot = (lx, ly, lz) => M4(cx, 0, cz, yaw).multiply(M4(lx, ly, lz));
    const H = SHOP + FLOOR * (b.floors - 1);
    // ground floor shops on the street side, flats above; damaged buildings lose part of their upper floors
    B.add(facadeBox(w, SHOP, d, BAY, SHOP), CM.shops[vi], rot(0, y0 + SHOP / 2, 0));
    const upper = (x0, x1, top) => { const ww = x1 - x0; if (top > SHOP + 0.5) B.add(facadeBox(ww, top - SHOP, d, BAY, FLOOR), CM.facades[vi], rot((x0 + x1) / 2, y0 + (SHOP + top) / 2, 0)); };
    if (b.damaged) {
      const cut = -w / 2 + w * (0.35 + rng() * 0.3);
      upper(-w / 2, cut, H);
      const steps = 3;
      for (let k = 0; k < steps; k++) { const a = cut + ((w / 2 - cut) * k) / steps, c2 = cut + ((w / 2 - cut) * (k + 1)) / steps; upper(a, c2, SHOP + FLOOR * Math.max(0, b.floors - 2 - k) * (0.5 + rng() * 0.5)); }
      for (let k = 0; k < 14; k++) { // rubble spilling into the street
        const s = 0.5 + rng() * 1.1;
        P.add(new THREE.IcosahedronGeometry(s, 0), CM.rubble, rot(cut + rng() * (w / 2 - cut), y0 + s * 0.4, d / 2 + rng() * 4.5));
      }
      world.colliders.push(...[0, 1, 2].map((k) => { const p = new THREE.Vector3(cut + (w / 2 - cut) * (k + 0.5) / 3, 0, d / 2 + 2).applyMatrix4(M4(cx, 0, cz, yaw)); return { x: p.x, z: p.z, r: 1.6, rb: 2.6, h: 1.0, kind: 'bags' }; }));
    } else {
      upper(-w / 2, w / 2, H);
      // cornice and roof: flat with parapet, or a slate mansard
      B.add(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3), CM.trim, rot(0, y0 + H + 0.17, 0));
      if (b.mansard) {
        const prof = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(d / 2 - 1.3, 2.8), new THREE.Vector2(-d / 2 + 1.3, 2.8)]);
        const mg = new THREE.ExtrudeGeometry(prof, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2);
        B.add(mg, CM.roof, rot(0, y0 + H + 0.35, 0));
        for (let k = 0; k < Math.floor(w / BAY); k++) { // dormers
          const dx = -w / 2 + BAY * (k + 0.5);
          B.add(facadeBox(1.3, 1.5, 1.2, 1.4, 1.6, 0.0), CM.facades[vi], rot(dx, y0 + H + 1.3, d / 2 - 0.9));
          B.add(new THREE.ConeGeometry(1.0, 0.8, 4).rotateY(Math.PI / 4), CM.roof, rot(dx, y0 + H + 2.45, d / 2 - 0.9));
        }
      } else {
        B.add(new THREE.BoxGeometry(w - 0.4, 0.2, d - 0.4), CM.flat, rot(0, y0 + H + 0.3, 0));
        for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(w + 0.1, 0.9, 0.25), CM.trim, rot(0, y0 + H + 0.75, s * (d / 2)));
      }
      for (let k = 0; k < 2; k++) B.add(new THREE.BoxGeometry(0.8, 1.8, 0.8), CM.chimney, rot((k ? 1 : -1) * w * 0.3, y0 + H + 1.4, -d * 0.2));
    }
    blocker(world, cx, y0, cz, w - 0.1, b.damaged ? SHOP + FLOOR * Math.max(1, b.floors - 2) : H + (b.mansard ? 2.5 : 0.8), d - 0.1, yaw);
    // colliders along the outline
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const loc = (u, v) => [cx + u * c + v * s, cz - u * s + v * c];
    for (let u = -w / 2 + 0.6; u <= w / 2 - 0.6 + 1e-3; u += 1.3) for (const v of [-d / 2 + 0.6, d / 2 - 0.6]) wall(...loc(u, v));
    for (let v = -d / 2 + 1.9; v < d / 2 - 1.2; v += 1.3) for (const u of [-w / 2 + 0.6, w / 2 - 0.6]) wall(...loc(u, v));
  }
  buildRuins(world, rng, CM, P);
  // bombed-out lots: rubble mounds you can climb
  for (const gp of C.gaps) {
    const y0 = world.heightAt(gp.cx, gp.cz);
    for (let k = 0; k < 18; k++) { const s = 0.6 + rng() * 1.4; P.add(new THREE.IcosahedronGeometry(s, 0), CM.rubble, M4(gp.cx + (rng() - 0.5) * gp.w, y0 + s * 0.35, gp.cz + (rng() - 0.5) * gp.d, rng() * 3)); }
    world.colliders.push({ x: gp.cx, z: gp.cz, r: 2.5, rb: 4.5, h: 1.2, kind: 'bags' });
  }
  // monument on the square: stepped plinth and a bronze figure on horseback (abstracted)
  const mx = world.capPos.x, mz = world.capPos.y, my = world.heightAt(mx, mz);
  P.add(new THREE.BoxGeometry(6, 0.6, 6), CM.stone, M4(mx, my + 0.3, mz));
  P.add(new THREE.BoxGeometry(4.4, 0.6, 4.4), CM.stone, M4(mx, my + 0.9, mz));
  P.add(new THREE.BoxGeometry(2.6, 3.2, 2.6), CM.stone, M4(mx, my + 2.8, mz));
  P.add(new THREE.BoxGeometry(1.0, 1.0, 2.6), CM.bronze, M4(mx, my + 5.0, mz));          // horse body
  P.add(new THREE.BoxGeometry(0.5, 1.1, 0.6), CM.bronze, M4(mx, my + 5.7, mz + 1.3, 0, -0.6)); // neck/head
  for (const [lx, lz] of [[-0.3, -1], [0.3, -1], [-0.3, 1], [0.3, 1]]) P.add(new THREE.BoxGeometry(0.22, 1.0, 0.22), CM.bronze, M4(mx + lx, my + 4.2, mz + lz));
  P.add(new THREE.CylinderGeometry(0.28, 0.32, 1.3, 6), CM.bronze, M4(mx, my + 6.0, mz - 0.2)); // rider
  P.add(new THREE.SphereGeometry(0.25, 6, 4), CM.bronze, M4(mx, my + 6.85, mz - 0.2));
  world.colliders.push({ x: mx, z: mz, r: 3.2, kind: 'wall' });
  blocker(world, mx, my, mz, 2.8, 6.5, 2.8, 0);
  P.build(world.scene, null);
  B.build(world.scene, null);
  addLamps(world, rng, CM);
  addCars(world, rng, CM);
}

/**
 * Ruined walls with real window openings: every wall piece (the sill wall, the piers between windows, the
 * lintels) is its own box for shells and sight, so the openings are true holes. A tank behind a wall hides
 * its hull and lower plate below the 1.35 m sill and fires through the window.
 */
const RUIN_MATS = {};
function ruinMat(color) { return (RUIN_MATS[color] ||= flat(color, { ink: 0.5 })); }
function buildRuins(world, rng, CM, P) {
  const C = world.city;
  world.coverSpots = world.coverSpots || [];
  const SILL = 1.35, WIN = 1.5, WW = 1.6, T = 0.55;
  for (const r of C.ruins) {
    const R = (() => { let s = r.seed || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const mat = ruinMat(WALLS[(r.style || 0) % WALLS.length]), dark = CM.burnt;
    const rot = (lx, ly, lz) => M4(r.cx, 0, r.cz, r.yaw).multiply(M4(lx, ly, lz));
    const world2 = (u, v) => new THREE.Vector3(u, 0, v).applyMatrix4(M4(r.cx, 0, r.cz, r.yaw));
    const box = (u, v, y0, w, h, tt, m = mat) => {              // one wall piece: render + blocker
      const p = world2(u, v);
      P.add(new THREE.BoxGeometry(w, h, tt), m, rot(u, y0 + h / 2, v));
      blocker(world, p.x, y0, p.z, w, h, tt, r.yaw);
    };
    /** A wall along u from u0 to u1 at v, windows every 3.2 m bay; floors: 1 or 2 storeys of windows. */
    const wall = (u0, u1, v, floors, alongV = false, breach = false) => {
      const bays = Math.max(1, Math.round((u1 - u0) / BAY)), bw = (u1 - u0) / bays;
      // a collapsed bay (or two) is the way in for tanks
      const gap = breach && bays > 2 ? 1 + Math.floor(R() * (bays - 2)) : -9, gap2 = breach && bays > 5 ? gap + 1 : -9;
      for (let k = 0; k < bays; k++) {
        if (k === gap || k === gap2) continue;
        const a = u0 + k * bw, mid = a + bw / 2, base = world.heightAt(...(() => { const q = alongV ? world2(v, mid) : world2(mid, v); return [q.x, q.z]; })()) - 0.4;
        const place = (u, w, y0, h) => alongV ? boxV(v, u, y0, w, h) : box(u, v, y0, w, h, T);
        const top = floors === 2 ? 4.6 + R() * 2.6 : 3.1 + R() * 1.3;    // jagged broken top
        place(mid, bw, base - 0.6, SILL + 0.6 + 0.4);                     // sill wall (hides the lower hull)
        const pw = bw - WW;                                               // pier beside the window
        place(a + pw / 2, pw, base + SILL + 0.4, top - SILL);
        if (top > SILL + WIN + 0.5 && R() > 0.25) place(a + pw + WW / 2, WW, base + 0.4 + SILL + WIN, top - SILL - WIN);   // lintel (some fell)
        if (R() < 0.5) P.add(new THREE.BoxGeometry(WW + 0.2, 0.12, T + 0.2), CM.trim, alongV ? rot(v, base + 0.4 + SILL, a + pw + WW / 2) : rot(a + pw + WW / 2, base + 0.4 + SILL, v));
      }
      // colliders along the wall: tanks stop against it
      if (gap >= 0) gaps.push([u0 + gap * bw - 1.5, u0 + (gap2 >= 0 ? gap2 + 1 : gap + 1) * bw + 1.5]);
      for (let u = u0 + 0.4; u <= u1 - 0.4; u += 0.9) { const kb = Math.floor((u - u0) / bw); if (kb === gap || kb === gap2) continue; const q = alongV ? world2(v, u) : world2(u, v); world.colliders.push({ x: q.x, z: q.z, r: 0.55, kind: 'wall' }); }
    };
    const boxV = (v, u, y0, w, h) => {                           // piece of a wall running along v (side walls)
      const p = world2(v, u);
      P.add(new THREE.BoxGeometry(T, h, w), mat, rot(v, y0 + h / 2, u));
      blocker(world, p.x, y0, p.z, T, h, w, r.yaw);
    };
    const gaps = [];                                             // breaches: not cover
    const cover = (u, v) => { if (gaps.some(([g0, g1]) => u > g0 && u < g1)) return; const q = world2(u, v); q.ruin = r; world.coverSpots.push(q); };
    if (r.kind === 'wall') {
      wall(-r.w / 2, r.w / 2, 0, 1);
      for (const sg of [-1, 1]) for (let u = -r.w / 2 + 2; u < r.w / 2 - 1; u += 4) cover(u, sg * 3.2);
      for (let k = 0; k < 6; k++) { const sz = 0.3 + R() * 0.6, q = world2((R() - 0.5) * r.w, (R() - 0.5) * 3); P.add(new THREE.IcosahedronGeometry(sz, 0), CM.rubble, M4(q.x, world.heightAt(q.x, q.z) + sz * 0.3, q.z, R() * 3)); }
      continue;
    }
    const a = r.w / 2 - 1.5, b = r.d / 2 - 1.5;
    if (r.kind === 'mound') {
      // broken walls on the crest of the rubble, facing the street, and part of one side
      const cut = R() < 0.5 ? -1 : 1;
      wall(-a, a, b, 1, false, true);
      if (R() < 0.6) wall(cut < 0 ? -b + 2 : -b, cut < 0 ? b : b - 2, cut * a, 1, true);
      for (let u = -a + 2; u < a - 1; u += 3.6) cover(u, b - 3.6);
      // a fallen floor slab and broken beams on the slope
      for (let k = 0; k < 2; k++) {
        const u = (R() - 0.5) * r.w * 0.6, v = -b + R() * b, q = world2(u, v);
        P.add(new THREE.BoxGeometry(3 + R() * 2, 0.3, 2 + R() * 1.5), CM.flat, M4(q.x, world.heightAt(q.x, q.z) + 0.1, q.z, r.yaw + R(), (R() - 0.5) * 0.5, (R() - 0.5) * 0.4));
      }
    } else {
      // shell: street facade and one side stand (two storeys in places); the back has collapsed
      wall(-r.w / 2 + 0.3, r.w / 2 - 0.3, r.d / 2 - 0.3, 2, false, true);
      const side = R() < 0.5 ? -1 : 1;
      wall(-r.d / 2 + 2.5, r.d / 2 - 0.6, side * (r.w / 2 - 0.3), 1, true);
      for (let u = -r.w / 2 + 2; u < r.w / 2 - 1.5; u += 3.6) cover(u, r.d / 2 - 3.8);
    }
    // rubble chunks, broken beams and bricks over the ruin and its spill
    const spread = r.kind === 'mound' ? r.hm / 0.4 * 1.6 : 4, n = Math.round((r.w + spread) * (r.d + spread) * 0.16);
    for (let k = 0; k < 3; k++) { const q = world2((R() - 0.5) * r.w, (R() - 0.5) * r.d); P.add(new THREE.BoxGeometry(4 + R() * 3, 0.22, 0.22), CM.burnt, M4(q.x, world.heightAt(q.x, q.z) + 0.5, q.z, R() * 3, 0, (R() - 0.5) * 0.9)); }
    for (let k = 0; k < n; k++) {
      const sz = 0.25 + R() * 0.5, q = world2((R() - 0.5) * (r.w + spread), (R() - 0.5) * (r.d + spread));
      P.add(new THREE.IcosahedronGeometry(sz, 0), R() < 0.2 ? dark : CM.rubble, M4(q.x, world.heightAt(q.x, q.z) + sz * 0.2, q.z, R() * 3, R() * 3));
    }
  }
}

function addLamps(world, rng, CM) {
  const C = world.city, BR = world.breakables;
  const pole = new THREE.CylinderGeometry(0.07, 0.1, 5, 6), arm = new THREE.BoxGeometry(0.9, 0.07, 0.07), head = new THREE.CylinderGeometry(0.12, 0.28, 0.35, 6), bulb = new THREE.SphereGeometry(0.13, 6, 4);
  for (const L of C.LINES) for (let t = -C.EXTENT + 10; t < C.EXTENT; t += 32) for (const side of [-1, 1]) {
    for (const vertical of [true, false]) {
      const off = (vertical ? C.HALF(L) : 8) + 1.2;
      const x = vertical ? L + side * off : t, z = vertical ? t : L + side * off;
      if (C.inBuilding(x, z, 1) || Math.hypot(x - world.capPos.x, z - world.capPos.y) < 50 || C.streetDist(x, z) > 14) continue;
      const y = world.heightAt(x, z), yaw = vertical ? (side > 0 ? Math.PI : 0) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
      const m = M4(x, y, z, yaw), it = BR.item({ x, z, y, r: 0.15, tall: 5, color: '#4a4b4d', chips: 7 });
      BR.part(it, pole, CM.iron, m.clone().multiply(M4(0, 2.5, 0)));
      BR.part(it, arm, CM.iron, m.clone().multiply(M4(0.45, 4.95, 0)));
      BR.part(it, head, CM.iron, m.clone().multiply(M4(0.85, 4.85, 0)));
      BR.part(it, bulb, CM.lamp, m.clone().multiply(M4(0.85, 4.62, 0)));
    }
  }
}

function addCars(world, rng, CM) {
  const C = world.city, B = new Batch();
  const body = new THREE.BoxGeometry(4.2, 0.75, 1.75), cabin = new THREE.BoxGeometry(2.2, 0.65, 1.6), wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 7).rotateX(Math.PI / 2);
  let placed = 0;
  for (let tries = 0; placed < 34 && tries < 500; tries++) {
    const L = C.LINES[Math.floor(rng() * C.LINES.length)], vertical = rng() < 0.5, t = (rng() - 0.5) * C.EXTENT * 1.8, side = rng() < 0.5 ? -1 : 1;
    const off = (vertical ? C.HALF(L) : 8) - 1.6;
    const x = vertical ? L + side * off : t, z = vertical ? t : L + side * off;
    if (C.inBuilding(x, z, 3) || Math.hypot(x - world.capPos.x, z - world.capPos.y) < 60 || Math.abs(z) > C.EXTENT - 30) continue;
    placed++;
    const burnt = rng() < 0.45, paint = burnt ? CM.burnt : CM.car[Math.floor(rng() * CM.car.length)];
    const yaw = (vertical ? Math.PI / 2 : 0) + (rng() - 0.5) * 0.35, y = world.heightAt(x, z);
    const m = M4(x, y, z, yaw, 0, (rng() - 0.5) * 0.06);
    B.add(body, paint, m.clone().multiply(M4(0, 0.72, 0)));
    B.add(cabin, paint, m.clone().multiply(M4(-0.2, 1.42, 0)));
    if (!burnt) for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(2.0, 0.45, 0.02), CM.glass, m.clone().multiply(M4(-0.2, 1.45, s * 0.81)));
    for (const [wx, wz] of [[-1.35, -0.85], [1.35, -0.85], [-1.35, 0.85], [1.35, 0.85]]) B.add(wheel, CM.tyre, m.clone().multiply(M4(wx, 0.36, wz)));
    // tanks crush cars: low obstacle they climb over with a jolt
    world.colliders.push({ x, z, r: 1.2, rb: 2.2, h: 1.3, kind: 'bags' });
    blocker(world, x, y, z, 4.2, 1.7, 1.8, yaw);
  }
  B.build(world.scene, null);
}

/** AI routing: next point to drive to, following the streets when the straight line hits buildings. */
export function cityWaypoint(C, from, to) {
  const clear = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 4);
    for (let i = 1; i < n; i++) { const t = i / n; if (C.inBuilding(ax + (bx - ax) * t, az + (bz - az) * t, 3)) return false; }
    return true;
  };
  if (clear(from.x, from.z, to.x, to.z)) return to;
  const nearest = (p, filter) => C.nodes.filter((n) => Math.abs(n.x - p.x) < 140 && Math.abs(n.z - p.z) < 140).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)).find(filter) || C.nodes[0];
  const start = nearest(from, (n) => clear(from.x, from.z, n.x, n.z));
  const goal = nearest(to, (n) => clear(n.x, n.z, to.x, to.z));
  // breadth-first over the street grid (all edges are open streets)
  const prev = new Map([[start, null]]), q = [start];
  while (q.length) { const n = q.shift(); if (n === goal) break; for (const m of n.links) if (!prev.has(m)) { prev.set(m, n); q.push(m); } }
  const path = [];
  for (let n = goal; n; n = prev.get(n)) path.unshift(n);
  // skip nodes we've reached or can already see past
  let i = 0;
  while (i < path.length - 1 && (Math.hypot(path[i].x - from.x, path[i].z - from.z) < 10 || clear(from.x, from.z, path[i + 1].x, path[i + 1].z))) i++;
  if (i === path.length - 1 && clear(from.x, from.z, to.x, to.z)) return to;
  return new THREE.Vector3(path[i].x, 0, path[i].z);
}
