import * as THREE from 'three';
import { distPoly, spline } from './canyon.js';

/**
 * Sakura Highlands: a temple hill in the middle (the flag), a riverside village south-east, stepped rice terraces
 * south-west, a river valley along the west, a torii pass through the eastern ridge and the western heights in the
 * north-west. The layout shapes the height field (see World); buildSakura (stage 2) adds the buildings and plants.
 *
 * Balance: red (north) holds the western heights and the north-east outcrop and must cross the river (three
 * bridges and a ford); blue (south) holds the terraces and the village and crosses the river to reach the valley.
 */
const sm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const smooth = (a, b, x) => sm((x - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;

/** Signed distance to a box centred at (cx, cz) with half sizes (hx, hz), rounded by r. */
const sdBox = (x, z, cx, cz, hx, hz, r = 0) => {
  const qx = Math.abs(x - cx) - hx + r, qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
};

/** Distance to a set of polylines, with the segments bucketed on a grid (exact within `reach` m, else `reach`). */
function segGrid(lines, reach, cell = 30) {
  const G = new Map(), key = (i, j) => i * 4096 + j;
  for (const pts of lines) for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
    const i0 = Math.floor((Math.min(ax, bx) - reach) / cell), i1 = Math.floor((Math.max(ax, bx) + reach) / cell);
    const j0 = Math.floor((Math.min(az, bz) - reach) / cell), j1 = Math.floor((Math.max(az, bz) + reach) / cell);
    const seg = [ax, az, bx - ax, bz - az];
    seg.push(seg[2] * seg[2] + seg[3] * seg[3] || 1);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const q = key(i + 2048, j + 2048); if (!G.has(q)) G.set(q, []); G.get(q).push(seg); }
  }
  return (x, z) => {
    const list = G.get(key(Math.floor(x / cell) + 2048, Math.floor(z / cell) + 2048));
    let best = reach * reach;
    if (list) for (const [ax, az, dx, dz, l2] of list) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
}

export function sakuraLayout(world, { spawns, cap }) {
  const L = { spawns, cap };
  L.WATER = -0.5;          // one water level: river, ponds and paddies; the bed is 1.5 m below (fordable)
  L.BED = -2;
  L.GROUND = 1.6;          // lowland level
  L.TEMPLE = { x: cap.x, z: cap.y, top: 17.5, r0: 54, r1: 76 };
  L.HEIGHTS = { x: -300, z: -290, rx: 112, rz: 88, top: 18 };
  L.OUTCROP = { x: 238, z: -262, r0: 44, r1: 60, top: 12 };
  L.TERRACE = { x: -360, z: 240, r0: 34, r1: 128, top: 16, step: 2 };
  L.VILLAGE = { x: 195, z: 190, r0: 92, r1: 116, y: 2.2 };
  L.RIDGE = { cx: 298, cz: -26, hx: 40, hz: 136, top: 24, pass: -40, passW: 20, passY: 6 };

  // river: from the eastern hills, past the temple's north side, then south down the western valley
  L.river = spline([[440, -222], [380, -210], [330, -204], [230, -190], [120, -176], [20, -160], [-80, -150], [-150, -112],
    [-195, -40], [-205, 40], [-188, 110], [-205, 180], [-245, 260], [-262, 340], [-252, 450]], 260);
  // a stream from the heights' waterfall pool down to the river
  L.stream = spline([[-246, -206], [-232, -170], [-212, -120], [-180, -86]], 40);

  const ring = [];
  for (let a = 0; a <= 360; a += 6) ring.push([cap.x + 128 * Math.sin((a * Math.PI) / 180), cap.y - 128 * Math.cos((a * Math.PI) / 180)]);
  L.roads = [
    [[0, -335], [0, -250], [0, -190], [0, -128], [0, -60]],                                    // north road (red bridge)
    [[0, 345], [14, 280], [6, 200], [0, 124], [0, 52]],                                         // south road
    ring,                                                                                         // ring road round the hill
    [[-128, -4], [-56, -4]], [[128, -4], [56, -4]],                                               // west / east ramps
    [[-128, -4], [-176, -4], [-200, -4], [-226, -4], [-262, -48], [-292, -120], [-300, -200]],    // west spoke: stone bridge, heights south ramp
    spline([[-226, -4], [-268, 40], [-318, 72], [-356, 100], [-360, 150], [-360, 196]], 40),     // river valley road to the terraces
    spline([[128, -4], [200, -22], [262, -38], [300, -40], [336, -40], [368, -60], [372, -150], [369, -210], [356, -248], [332, -266], [282, -266]], 70),   // torii pass, east bridge, outcrop
    spline([[336, -40], [372, 10], [372, 80], [344, 150], [292, 186], [250, 190]], 40),          // east lane to the village
    spline([[90, 90], [140, 140], [195, 190], [140, 262], [70, 318], [24, 340]], 50),           // village: ring - village - blue base
    spline([[0, -335], [-60, -326], [-120, -306], [-160, -298], [-204, -294]], 30),             // red base to the heights' east ramp
    spline([[0, -335], [70, -310], [140, -288], [178, -272], [194, -266]], 30),                 // red base to the outcrop's west ramp
    spline([[0, 345], [-70, 330], [-140, 290], [-190, 250], [-232, 238], [-262, 238], [-300, 240]], 50),   // blue base to the terraces (wooden bridge)
  ];
  // ramps: a (bottom) -> b (top edge), width; heights come from the feature they climb
  L.ramps = [
    { a: [0, -132], b: [0, -50], w: 17, to: 'temple' }, { a: [0, 132], b: [0, 50], w: 17, to: 'temple' },
    { a: [-134, -4], b: [-52, -4], w: 17, to: 'temple' }, { a: [134, -4], b: [52, -4], w: 17, to: 'temple' },
    { a: [-136, -298], b: [-214, -294], w: 17, to: 'heights' }, { a: [-298, -156], b: [-298, -222], w: 16, to: 'heights' },
    { a: [-206, -372], b: [-236, -336], w: 15, to: 'heights' },
    { a: [168, -276], b: [204, -266], w: 15, to: 'outcrop' }, { a: [342, -266], b: [278, -266], w: 15, to: 'outcrop' },
    { a: [-252, 238], b: [-340, 240], w: 14, to: 'terrace' }, { a: [-360, 104], b: [-360, 212], w: 14, to: 'terrace' },   // smooth paths up the paddies
  ];
  // crossings over the river: the terrain under the deck is a causeway the tanks drive on
  L.bridges = [
    { x: 0, z: -158, ang: 0, len: 40, w: 15, arch: 1.6, kind: 'arch' },        // red arched bridge on the north road
    { x: -200, z: -4, ang: Math.PI / 2, len: 38, w: 12, arch: 0.6, kind: 'stone' },
    { x: -233, z: 238, ang: Math.PI / 2, len: 38, w: 10, arch: 0.8, kind: 'wood' },
    { x: 369, z: -210, ang: 0, len: 38, w: 10, arch: 0.8, kind: 'wood' },
  ];
  L.fords = [{ x: -122, z: -130, r: 22 }, { x: 160, z: -182, r: 20 }];
  L.torii = { x: 300, z: -40 };
  L.pool = { x: -249, z: -207 };

  L.roadDist = segGrid(L.roads, 60);
  L.riverDist = segGrid([L.river], 60);
  const streamDist = segGrid([L.stream], 40);

  /** Terrace hill: 2 m steps, flat paddies with short banks between them. */
  const terraceH = (d) => {
    const T = L.TERRACE, raw = T.top * Math.max(0, Math.min(1, (T.r1 - d) / (T.r1 - T.r0)));
    const q = raw / T.step, f = Math.floor(q), fr = q - f;
    return (f + smooth(0.62, 1, fr)) * T.step;
  };
  L.terraceRaw = (x, z) => { const T = L.TERRACE; return T.top * Math.max(0, Math.min(1, (T.r1 - Math.hypot(x - T.x, z - T.z)) / (T.r1 - T.r0))); };

  const rampAt = (r, x, z) => {
    const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], len = Math.hypot(dx, dz);
    const t = ((x - r.a[0]) * dx + (z - r.a[1]) * dz) / (len * len), l = Math.abs(((x - r.a[0]) * dz - (z - r.a[1]) * dx) / len);
    if (t < -0.12 || t > 1.08 || l > r.w / 2 + 12) return null;
    return { k: (1 - smooth(r.w / 2, r.w / 2 + 12, l)) * (t > 1 ? 1 - smooth(1, 1.08, t) : smooth(-0.12, 0, t)), t: Math.max(0, Math.min(1, t)) };
  };
  const topOf = (to) => (to === 'temple' ? L.TEMPLE.top : to === 'heights' ? L.HEIGHTS.top : L.OUTCROP.top);

  /** Final height at (x, z) from the base terrain y0. L.lastZone tells the ground pass what this point is. */
  L.height = (x, z, y0) => {
    let y = Math.max(0.8, L.GROUND + y0 * 0.55);   // no stray ponds: water only where the layout puts it
    let zone = 0;   // 0 land, 1 temple top, 2 heights top, 3 paddy, 4 village, 5 ridge
    // western heights
    const H = L.HEIGHTS, e = Math.hypot((x - H.x) / H.rx, (z - H.z) / H.rz);
    const mh = 1 - smooth(0.8, 1, e);
    if (mh > 0) { y = lerp(y, H.top + world.fbm(x * 0.01 + 4, z * 0.01, 2) * 4, mh); if (mh > 0.9) zone = 2; }
    // north-east outcrop
    const O = L.OUTCROP, mo = 1 - smooth(O.r0, O.r1, Math.hypot(x - O.x, z - O.z));
    if (mo > 0) { y = lerp(y, O.top + world.fbm(x * 0.02, z * 0.02 + 8, 2) * 2, mo); if (mo > 0.9) zone = 2; }
    // eastern ridge with the torii pass
    const R = L.RIDGE, dr = sdBox(x, z, R.cx, R.cz, R.hx, R.hz, 30) + world.fbm(x * 0.02 + 7, z * 0.02 - 3, 2) * 18;
    const mr = sm((12 - dr) / 44);   // a rounded mountain ridge, steep but not a wall
    if (mr > 0) {
      const pass = 1 - smooth(R.passW * 0.5, R.passW * 0.5 + 22, Math.abs(z - R.pass));
      const top = R.top + world.fbm(x * 0.015 - 5, z * 0.015, 3) * 10 + 6 * sm(-dr / 30);
      y = lerp(y, lerp(top, R.passY, pass), mr);
      if (mr > 0.5 && pass < 0.5) zone = 5;
    }
    // terraces
    const T = L.TERRACE, dt = Math.hypot(x - T.x, z - T.z);
    if (dt < T.r1 + 10) {
      const k = 1 - smooth(T.r1, T.r1 + 10, dt);
      y = lerp(y, L.GROUND + terraceH(dt), k);
      if (k > 0.99 && dt < T.r1 - 4) zone = 3;
    }
    // village: a flat riverside terrace
    const V = L.VILLAGE, mv = 1 - smooth(V.r0, V.r1, Math.hypot(x - V.x, z - V.z));
    if (mv > 0) { y = lerp(y, V.y + y0 * 0.1, mv); if (mv > 0.9) zone = 4; }
    // temple hill
    const C = L.TEMPLE, dc = Math.hypot(x - C.x, z - C.z), mc = 1 - smooth(C.r0, C.r1, dc);
    if (mc > 0) { y = lerp(y, C.top, mc); if (mc > 0.95) zone = 1; }
    // ramps up the hills (straight, ~12-15 deg)
    for (const r of L.ramps) {
      const q = rampAt(r, x, z);
      if (!q) continue;
      const yr = r.to === 'terrace' ? L.GROUND + 0.4 + (L.terraceRaw(x, z) - 0.4) * smooth(0, 0.3, q.t) : lerp(L.GROUND + 0.4, topOf(r.to), q.t);
      y = lerp(y, yr, q.k);
    }
    // river channel and the stream
    const dv = L.riverDist(x, z);
    const ds = streamDist(x, z);
    const edge = Math.max(Math.abs(x), Math.abs(z));
    let bed = L.BED;
    for (const f of L.fords) bed = lerp(bed, -1.1, 1 - smooth(f.r * 0.5, f.r, Math.hypot(x - f.x, z - f.z)));
    const kv = 1 - smooth(8, 30, dv), ks = edge < 380 ? 1 - smooth(4, 13, ds) : 0;
    if (kv > 0) y = lerp(y, bed, kv);
    if (ks > 0) y = lerp(y, -1.4, ks);
    const kp = 1 - smooth(8, 15, Math.hypot(x - L.pool.x, z - L.pool.z));   // plunge pool under the waterfall
    if (kp > 0) y = lerp(y, -1.6, kp);
    // bridges: a causeway under the deck, arched along it
    for (const b of L.bridges) {
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
      const u = (x - b.x) * sa + (z - b.z) * -ca, w = (x - b.x) * ca + (z - b.z) * sa;   // u along the bridge, w across
      if (Math.abs(u) > b.len / 2 + 12 || Math.abs(w) > b.w / 2 + 6) continue;
      // full height under the deck, then a wide sloping apron at each end so tanks can't drop off a corner
      const apron = Math.max(0, Math.abs(u) - b.len / 2) / 12, wd = b.w / 2 + 1 + apron * 6;
      const kb = (1 - smooth(wd - 1, wd + 5, Math.abs(w))) * (1 - smooth(b.len / 2, b.len / 2 + 12, Math.abs(u)));
      const deck = L.GROUND + 0.3 + b.arch * Math.max(0, 1 - (u / (b.len / 2)) ** 2);
      y = lerp(y, Math.max(y, deck), kb);
    }
    // a gentle hollow in front of each base (the bases stay flat, as on every map)
    for (const s of spawns) { const k = 1 - smooth(46, 70, Math.hypot(x - s.x, z - s.y)); if (k > 0) y = lerp(y, L.GROUND + 1, k); }
    L.lastZone = zone;
    L.lastRiver = Math.min(dv, ds);
    return y;
  };

  /** River crossings for the AI's grid: 'bridge' over a deck, 'ford' in a shallow ford, else null. */
  L.crossing = (x, z) => {
    for (const b of L.bridges) {
      const ca = Math.cos(b.ang), sa = Math.sin(b.ang), u = (x - b.x) * sa + (z - b.z) * -ca, w = (x - b.x) * ca + (z - b.z) * sa;
      if (Math.abs(u) < b.len / 2 + 6 && Math.abs(w) < b.w / 2 + 1) return 'bridge';
    }
    for (const f of L.fords) if (Math.hypot(x - f.x, z - f.z) < f.r * 0.8) return 'ford';
    return null;
  };
  /** Kept clear of rocks, trees and props: ramps, bridges and their approaches. */
  L.onRamp = (x, z, pad = 0) => L.ramps.some((r) => distPoly([r.a, r.b], x, z) < r.w / 2 + 6 + pad)
    || L.bridges.some((b) => Math.hypot(x - b.x, z - b.z) < b.len / 2 + 12 + pad);
  /** Places the stage 2 buildings use, kept free of random props. */
  L.reserved = (x, z) => Math.hypot(x - cap.x, z - cap.y) < L.TEMPLE.r1 + 4 || Math.hypot(x - L.VILLAGE.x, z - L.VILLAGE.z) < L.VILLAGE.r0 - 8
    || Math.hypot(x - L.torii.x, z - L.torii.z) < 24 || L.onRamp(x, z);
  return L;
}

/** Ground type for the sakura map (see World): stone courtyard on the temple, paddies on the terraces. */
export function sakuraGround(L, t, zone, x, z, roadDist, slopeY) {
  if (t === 2) return 2;
  if (roadDist < 3.6) return 5;
  if (slopeY < 0.76) { const dc = Math.hypot(x - L.cap.x, z - L.cap.y); return dc > L.TEMPLE.r0 - 4 && dc < L.TEMPLE.r1 + 16 ? 0 : 3; }   // the hill's flanks are clad in stone walls (sakura_build)
  if (zone === 1) return Math.hypot(x - L.cap.x, z - L.cap.y) < 30 ? 5 : 0;
  if (zone === 3) return 4;
  if (L.lastRiver < 13) return 1;
  return t === 4 || t === 1 ? 0 : t;
}

export const SAKURA_PINK = ['#f4b8c8', '#efa3b8', '#f8cdd8', '#e98fa8'];
export { THREE };
