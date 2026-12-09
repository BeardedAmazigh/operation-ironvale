/**
 * Paradise Island: a tropical island with an irregular coast of bays and capes, in open sea.
 *
 * - The middle is one massive active volcano: a smoking crater with a lava lake, and a flat rim you can drive round.
 * - Two smaller mountains stand next to it on the west side, with a thick jungle valley between them.
 * - Each mountain has balconies: flat ledges cut into the flank at about mid height, reached by ramps that wind up
 *   from the foot (~17°). Above them the flanks are far too steep for tracks: the summits can't be reached.
 * - The east is a coastal plain with complete villages; the flag stands in the main village's square.
 * - The beaches slope into a sandy shelf, then deep water: a tank fully under water floods (see Game.updateDrowning);
 *   a tank in the lava lake is lost too.
 *
 * North/south in this file: +z is the Allied base side, −z the enemy side; the layout is mirrored between them.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const ISLAND_WATER = 0;
/** The flag: in the square of the eastern village (both bases are the same distance away). */
export const ISLAND_CAP = [250, 0];

const GRADE = 0.3;      // ramp climb per metre (about 17°): the only way up onto a balcony
/**
 * Mountains: centre, rim radius (the top), foot radius, height above the lowland, crater radius, and the balconies.
 * A balcony is a flat ledge cut into the flank at about mid height (hb: fraction of H), spanning the angles a ± w
 * (degrees; +z is the Allied side). A ramp leaves from each listed end (+1: from a + w, turning on; −1: from a − w)
 * and winds down to the foot. Above the balconies the flank is far too steep for tracks.
 */
const MOUNTS = [
  { x: -25, z: 0, rim: 36, R: 185, H: 92, crater: 26, hb: 0.42,           // the volcano
    balconies: [{ a: 0, w: 20, roads: [1, -1] }, { a: 105, w: 20, roads: [1] }, { a: -105, w: 20, roads: [-1] }] },
  { x: -230, z: 150, rim: 16, R: 95, H: 50, hb: 0.45, balconies: [{ a: -15, w: 40, roads: [-1] }, { a: 120, w: 34, roads: [1] }] },
  { x: -230, z: -150, rim: 16, R: 95, H: 50, hb: 0.45, balconies: [{ a: 15, w: 40, roads: [1] }, { a: -120, w: 34, roads: [-1] }] },
];
export const VOLCANO = MOUNTS[0];
const EXP = 2.1;
/** Height of a mountain above the lowland at distance r from its centre (no gullies, no crater, no ledges). */
const profile = (M, r) => (r <= M.rim ? M.H : r >= M.R ? 0 : M.H * (1 - (r - M.rim) / (M.R - M.rim)) ** EXP);
/** Radius at which the bare flank reaches the balcony height. */
const balconyR = (M) => M.rim + (M.R - M.rim) * (1 - M.hb ** (1 / EXP));
const BW = 11;          // half the balcony's depth (m)
const RAD = Math.PI / 180;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/**
 * A balcony ramp: from one end of the ledge it winds down the flank at a steady GRADE (across the slope where the
 * flank is steep, straight down where it is gentle) to the foot.
 */
function balconyRamp(M, startDeg, dir) {
  const pts = [];
  let r = balconyR(M), a = startDeg * RAD;
  pts.push([M.x + Math.cos(a) * r, M.z + Math.sin(a) * r, profile(M, r)]);
  for (let i = 0; i < 2000 && profile(M, r) > 0.3; i++) {
    const slope = (EXP * M.H) / (M.R - M.rim) * Math.max(0, 1 - (r - M.rim) / (M.R - M.rim)) ** (EXP - 1);
    const f = Math.min(1, GRADE / Math.max(1e-3, slope)), ds = 2;
    r += ds * f; a += (dir * ds * Math.sqrt(1 - f * f)) / r;
    pts.push([M.x + Math.cos(a) * r, M.z + Math.sin(a) * r, profile(M, r)]);
  }
  return pts;
}
/** Villages: centre, radius of the flat village ground, number of huts. The first one is round the flag. */
export const VILLAGES = [
  { x: ISLAND_CAP[0], z: ISLAND_CAP[1], r: 62, huts: 11, plaza: 30 },
  { x: 185, z: 235, r: 40, huts: 7, plaza: 12 },
  { x: 185, z: -235, r: 40, huts: 7, plaza: 12 },
  { x: -300, z: 0, r: 34, huts: 5, plaza: 10 },
];

export function islandLayout(world) {
  const fbm = world.fbm;
  // roads: the main road from base to base through the flag village, and a jungle track along the west side
  const line = (pts, n) => new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))).getSpacedPoints(n).map((v) => [v.x, v.z]);
  const ROADS = [
    line([[0, 385], [60, 310], [150, 225], [215, 120], [250, 45], [250, 0], [250, -45], [215, -120], [150, -225], [60, -300], [0, -380]], 220),
    line([[-15, 360], [-110, 290], [-135, 215], [-140, 120], [-200, 40], [-205, 0], [-200, -40], [-140, -120], [-135, -215], [-110, -290], [-15, -355]], 200),
  ];
  const segs = ROADS.flatMap((r) => r.slice(1).map((b, i) => [r[i], b]));
  const roadDist = (x, z) => {
    let best = Infinity;
    for (const [[ax, az], [bx, bz]] of segs) {
      if ((x < ax - 40 && x < bx - 40) || (x > ax + 40 && x > bx + 40) || (z < az - 40 && z < bz - 40) || (z > az + 40 && z > bz + 40)) continue;
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };

  /** Coast: irregular bays and capes; the coast behind the two bases stays well clear of them. */
  const coastR = (a) => {
    // only even terms in the angle: the coast is the same on both teams' sides (mirrored north / south)
    let r = 382 * (1 + 0.1 * Math.cos(3 * a) + 0.07 * Math.cos(5 * a + Math.PI) * Math.sin(a) ** 2 + 0.045 * Math.cos(7 * a) + 0.05 * fbm(Math.cos(a) * 1.4 + 7, Math.abs(Math.sin(a)) * 1.4 - 3, 3));
    for (const b of [Math.PI / 2, -Math.PI / 2]) { const d = Math.atan2(Math.sin(a - b), Math.cos(a - b)); r = Math.max(r, 418 * Math.exp(-(d * d) / 0.09) + r * (1 - Math.exp(-(d * d) / 0.09))); }
    return r;
  };
  const shore = (x, z) => Math.hypot(x, z) / coastR(Math.atan2(z, x));

  const mroads = MOUNTS.map((M) => M.balconies.flatMap((B) => B.roads.map((d) => balconyRamp(M, B.a + d * B.w, d))));
  /** Mountain height above the lowland at (x, z), the track band (0..1) on a ramp or balcony, and the mountain's weight. */
  const mount = (x, z) => {
    let best = 0, ramp = 0, under = 0;
    for (const [mi, M] of MOUNTS.entries()) {
      const dx = x - M.x, dz = z - M.z, r = Math.hypot(dx, dz);
      if (r > M.R + 16) continue;
      under = Math.max(under, smooth(M.R, M.R * 0.55, r));
      let h = profile(M, r);                                                   // steep near the top, gentle foothills
      if (r > M.rim + 4 && r < M.R) h *= 0.93 + 0.14 * Math.abs(fbm(x * 0.03 + M.x, z * 0.03 + M.z, 2));   // gullies on the flanks
      if (M.crater && r < M.crater + 2) h = M.H - 24 * smooth(M.crater + 2, M.crater - 9, r);           // the crater bowl
      // the balconies: a flat ledge cut into the flank (a sheer wall above, a steep drop below)
      const rb = balconyR(M), hb = M.H * M.hb, ang = Math.atan2(dz, dx);
      for (const B of M.balconies) {
        const k = smooth(B.w * RAD + 0.1, B.w * RAD, Math.abs(angDiff(ang, B.a * RAD))) * smooth(BW + 4, BW, Math.abs(r - rb));
        if (k <= 0) continue;
        h = h * (1 - k) + hb * k;
        ramp = Math.max(ramp, k);
      }
      // the ramps up to the balconies: a shelf cut into the flank (cut on the uphill side, filled on the downhill side)
      for (const road of mroads[mi]) {
        let bd = Infinity, by = 0;
        for (let i = 1; i < road.length; i++) {
          const [ax, az, ay] = road[i - 1], [bx, bz, bY] = road[i];
          if (Math.abs(x - ax) > 16 || Math.abs(z - az) > 16) continue;
          const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L));
          const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
          if (d < bd) { bd = d; by = ay + (bY - ay) * t; }
        }
        if (bd > 12) continue;
        const band = smooth(12, 5, bd);
        h = h * (1 - band) + by * band;
        ramp = Math.max(ramp, band);
      }
      best = Math.max(best, h);
    }
    return { h: best, ramp, under };
  };

  const isl = {
    WATER: ISLAND_WATER,
    roadDist,
    roads: ROADS,
    mountainRoads: mroads,
    balconies: MOUNTS.flatMap((M) => M.balconies.map((B) => ({ x: M.x + Math.cos(B.a * RAD) * balconyR(M), z: M.z + Math.sin(B.a * RAD) * balconyR(M), y: M.H * M.hb }))),
    shore,
    mount,
    height(x, z, y) {
      const s = shore(x, z);
      let low = 3.2 + y * 0.7 + 2.5 * smooth(0.95, 0.6, s);
      for (const V of VILLAGES) { const k = smooth(V.r + 30, V.r, Math.hypot(x - V.x, z - V.z)); low = low * (1 - k) + 6 * k; }   // flat village ground
      const m = mount(x, z);
      low = low * (1 - m.under) + 7 * m.under;          // an even base under the mountains, so their roads climb evenly
      let h = low + m.h;
      // beach: down to the waterline, then a shallow sandy shelf and the drop into deep water
      const beach = smooth(0.88, 1.0, s);
      h = h * (1 - beach) + (ISLAND_WATER + 0.4) * beach;
      if (s > 1) h = ISLAND_WATER + 0.4 - 3.2 * smooth(1.0, 1.03, s) - 15 * smooth(1.025, 1.12, s);
      return h;
    },
    /** Ground type: sand on the beaches, tracks on the ramps, dark rock high on the mountains and in the crater. */
    ground(t, y, ny, x, z) {
      if (t === 2) return t;
      if (y < ISLAND_WATER + 0.9) return 1;
      if (y < ISLAND_WATER + 2.6 && t !== 5) return 4;
      const m = mount(x, z);
      if (m.ramp > 0.6) return ny > 0.9 ? 5 : 3;   // the track surface; its cut and fill faces are bare rock
      if (Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < VOLCANO.crater + 6) return 3;
      if (m.h > 26 && ny < 0.93) return 3;
      return t === 4 ? 0 : t;   // no dry patches inland: jungle green
    },
    /** How thickly trees grow here (0..1): thick jungle in the west valley and on the lower slopes, open plain in the east. */
    woods(x, z) {
      if (VILLAGES.some((V) => Math.hypot(x - V.x, z - V.z) < V.r + 6)) return 0;
      const m = mount(x, z);
      if (m.ramp > 0.2 || m.h > 40) return 0.04;
      const west = smooth(-40, -160, x), patch = smooth(0.0, 0.25, fbm(x * 0.011 + 21, z * 0.011 - 4, 3));
      return Math.min(1, 0.07 + 0.9 * Math.max(west, patch * 0.8) + (m.h > 4 ? 0.35 : 0));
    },
    /** Lava: inside the crater, at the lava lake's level. */
    lavaY: 0,
    inLava(x, z, y) { return Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < VOLCANO.crater - 4 && y < this.lavaY + 1.2; },
  };
  return isl;
}

/** Villages: huts round a square (the flag square in the main one), each facing in; a well-kept, complete hamlet. */
export function buildIsland(world, rng, addHouse) {
  const I = world.island;
  for (const [vi, V] of VILLAGES.entries()) {
    let placed = 0;
    for (let tries = 0; placed < V.huts && tries < 200; tries++) {
      const a = (placed / V.huts) * Math.PI * 2 + (rng() - 0.5) * 0.35 + vi;
      const rr = V.plaza + 4 + rng() * (V.r - V.plaza - 6);
      const x = V.x + Math.cos(a) * rr, z = V.z + Math.sin(a) * rr;
      if (I.roadDist(x, z) < 9 || world.groundAt(x, z) === 2 || world.houses.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + 7.5)) continue;
      world.houses.push(addHouse(world, x, z, Math.atan2(-(V.z - z), V.x - x) + Math.PI / 2, false, 'shack'));
      placed++;
    }
  }
  // tiki torches round each village square and at its edge: small warm lights in the night
  const posts = [], flames = [];
  const postG = new THREE.CylinderGeometry(0.12, 0.16, 2.6, 5), flameG = new THREE.OctahedronGeometry(0.42, 0);
  for (const V of VILLAGES) {
    const n = Math.round(V.plaza / 3.2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2, rr = V.plaza * 0.8;
      const x = V.x + Math.cos(a) * rr, z = V.z + Math.sin(a) * rr;
      if (I.roadDist(x, z) < 5) continue;
      const y = world.heightAt(x, z);
      posts.push(postG.clone().translate(x, y + 1.3, z));
      flames.push(flameG.clone().scale(1, 1.6, 1).translate(x, y + 2.9, z));
    }
  }
  const addAll = (gs, mat) => { if (gs.length) world.scene.add(new THREE.Mesh(mergeGeometries(gs, false), mat)); };
  addAll(posts, new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }));
  addAll(flames, new THREE.MeshBasicMaterial({ color: 0xffb04a, toneMapped: false }));
  // the lava lake and the crater's glow (the smoke and embers move every frame: see VolcanoFx)
  const C = VOLCANO, floor = world.heightAt(C.x, C.z);
  I.lavaY = floor + 1.2;
  const lava = new THREE.Mesh(new THREE.CircleGeometry(C.crater - 3, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a12, toneMapped: false }));
  lava.position.set(C.x, I.lavaY, C.z);
  world.scene.add(lava);
  const glow = new THREE.PointLight(0xff6a20, 2200, 260, 1.4);
  glow.position.set(C.x, I.lavaY + 6, C.z);
  world.scene.add(glow);
  I.fx = new VolcanoFx(world.scene, new THREE.Vector3(C.x, I.lavaY, C.z), lava, glow, rng);
}

/** The volcano's smoke plume (soft puffs rising, spreading and drifting downwind), embers, and the lava's flicker. */
class VolcanoFx {
  constructor(scene, at, lava, glow, rng) {
    this.at = at; this.lava = lava; this.glow = glow; this.t = 0;
    this.activity = 0;     // 0 calm .. 1 erupting (see Eruption): a thicker, darker, faster plume and a hotter glow
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.puffs = [];
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x6e6a66, transparent: true, depthWrite: false, opacity: 0 }));
      m.userData = { life: rng() * 26, seed: rng() * 100 };
      scene.add(m); this.puffs.push(m);
    }
    const N = 140, pos = new Float32Array(N * 3);
    this.ember = { v: new Float32Array(N * 3), life: new Float32Array(N) };
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffa040, size: 0.9, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    this.embers.frustumCulled = false;
    scene.add(this.embers);
    for (let i = 0; i < N; i++) this.spark(i, rng);
  }
  spark(i, rng = Math.random) {
    const p = this.embers.geometry.attributes.position.array, v = this.ember.v, a = rng() * 6.28, r = rng() * 10;
    p.set([this.at.x + Math.cos(a) * r, this.at.y + 1, this.at.z + Math.sin(a) * r], i * 3);
    const A = 1 + (this.activity || 0) * 1.6;
    v.set([(rng() - 0.5) * 7 * A, (10 + rng() * 22) * A, (rng() - 0.5) * 7 * A], i * 3);
    this.ember.life[i] = 1.5 + rng() * 3;
  }
  update(dt) {
    this.t += dt;
    const T = 26, wind = [3.2, 0, 1.4];
    // a stronger burst every ~30 s
    const burst = Math.max(0, Math.sin(this.t * 0.21)) ** 12;
    for (const m of this.puffs) {
      const u = m.userData;
      const act = this.activity;
      u.life += dt * (1 + burst * 1.5 + act * 2.2);
      if (u.life > T) { u.life -= T; u.seed = Math.random() * 100; }
      const k = u.life / T, h = k * 230, sp = 6 + k * 70;
      m.position.set(this.at.x + wind[0] * u.life * 2.2 + Math.sin(u.seed) * k * 26, this.at.y + 4 + h, this.at.z + wind[2] * u.life * 2.2 + Math.cos(u.seed) * k * 26);
      m.scale.setScalar(sp * (1 + act * 0.9));
      m.material.opacity = Math.min(1, Math.min(1, k * 8) * (1 - k) * 0.78 * (1 + act * 0.4));
      m.material.color.setScalar((0.24 + k * 0.42) * (1 - 0.55 * act));                    // dark ash low, paler higher up
    }
    const p = this.embers.geometry.attributes.position, a = p.array, v = this.ember.v;
    for (let i = 0; i < this.ember.life.length; i++) {
      this.ember.life[i] -= dt;
      if (this.ember.life[i] <= 0) { this.spark(i); continue; }
      v[i * 3 + 1] -= 9.8 * dt;
      a[i * 3] += v[i * 3] * dt; a[i * 3 + 1] += v[i * 3 + 1] * dt; a[i * 3 + 2] += v[i * 3 + 2] * dt;
    }
    p.needsUpdate = true;
    const f = 0.85 + 0.15 * Math.sin(this.t * 7.3) * Math.sin(this.t * 3.1) + burst * 0.5;
    this.glow.intensity = 900 * f * (1 + this.activity * 4);
    this.lava.material.color.setRGB(1, 0.32 + 0.1 * f, 0.06);
  }
}
