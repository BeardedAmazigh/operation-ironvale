import * as THREE from 'three';
import { paperTerrainMaterial, paperMaterial } from './paper.js';
import { addRocks, treeSpecies, addGrassAndBushes, addHouse, addSandbags, addRoadside, addClouds, propMaterials } from './props.js';
import { THEMES } from './themes.js';
import { cityLayout, buildCity, cityWaypoint } from './city.js';
import { makeNightSky } from './lighting.js';
import { Breakables } from './breakables.js';
import { canyonLayout, buildCanyon, canyonWaypoint, canyonDrivable, STRATA } from './canyon.js';
import { sakuraLayout, sakuraGround } from './sakura.js';
import { buildSakura } from './sakura_build.js';
import { islandLayout, buildIsland, ISLAND_CAP } from './island.js';

export const MAP = 900;          // metres, square
const N = 300;                   // terrain grid cells per side (3 m)
const CELL = MAP / N;
export const SPAWN_PLAYER = new THREE.Vector2(0, 345);
export const SPAWN_ENEMY = new THREE.Vector2(0, -335);
export const CAP = new THREE.Vector2(0, -4);
export const CAP_R = 20;

// ---------------------------------------------------------------- noise
function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNoise(rng) {
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const p = new Uint8Array(512);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const g = new Float32Array(256).map(() => rng() * 2 - 1);
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const H = (i, j) => g[p[(p[i & 255] + j) & 255]];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = fade(xf), v = fade(yf);
    const a = H(xi, yi), b = H(xi + 1, yi), c = H(xi, yi + 1), d = H(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- world
export class World {
  constructor(scene, { seed = 7, quality = 1, theme = 'valley' } = {}) {
    this.theme = THEMES[theme] || THEMES.valley;
    const T = this.theme;
    // the flag stands at the centre on every map but Paradise Island (its centre is the volcano); CAP is shared by
    // reference with the game and the AI, so it is set before anything reads it for this map
    CAP.set(...(T.island ? ISLAND_CAP : [0, -4]));
    // everything this map creates lives under one group so maps can be swapped
    this.root = new THREE.Group();
    scene.add(this.root);
    this.parentScene = scene;
    this.scene = this.root;
    const rng = rngFrom(seed);
    this.rng = rng;
    const noise = makeNoise(rng);
    const fbm = (x, y, o) => { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; } return s / n; };
    this.fbm = fbm;
    this.noise = noise;
    // Dirt road from base to base through the flag
    const ctrl = [[0, 385], [30, 300], [-28, 210], [20, 120], [-10, 50], [CAP.x, CAP.y], [14, -70], [-26, -160], [22, -250], [0, -380]];
    const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    this.road = curve.getSpacedPoints(220).map((v) => [v.x, v.z]);
    this.capPos = CAP;
    if (T.city) { // city map: lay out streets and blocks first so the ground can follow them
      this.city = cityLayout(rng, { cap: CAP, spawns: [SPAWN_PLAYER, SPAWN_ENEMY] });
      this.roadDist = (x, z) => this.city.streetDist(x, z);
    }
    if (T.island) { // volcano, mountains with ramps, villages and its own roads: shapes the whole height field
      this.island = islandLayout(this);
      this.road = this.island.roads[0];
      this.roadDist = (x, z) => this.island.roadDist(x, z);
    }
    if (T.canyon) this.canyon = canyonLayout(this, { spawns: [SPAWN_PLAYER, SPAWN_ENEMY], cap: CAP });
    if (T.sakura) { // temple hill, river, terraces, heights: shapes the whole height field and its own road network
      this.sakura = sakuraLayout(this, { spawns: [SPAWN_PLAYER, SPAWN_ENEMY], cap: CAP });
      this.roadDist = (x, z) => this.sakura.roadDist(x, z);
    }

    // Height field
    const S = N + 1;
    const h = new Float32Array(S * S);
    const mesa = this.canyon ? new Float32Array(S * S) : null;   // canyon: 0 on the floor, 1 on the plateaus
    const zone = this.sakura ? new Uint8Array(S * S) : null, riv = this.sakura ? new Float32Array(S * S) : null;
    this.riverZ = (x) => 70 * Math.sin(x * 0.008 + 0.6) + 22 * Math.sin(x * 0.021 + 2.1) + 60;
    let riverMin = Infinity;
    for (let iz = 0; iz < S; iz++) for (let ix = 0; ix < S; ix++) {
      const x = -MAP / 2 + ix * CELL, z = -MAP / 2 + iz * CELL;
      let y = fbm(x * 0.0065, z * 0.0065, 5) * T.terrain.amp;
      y += Math.abs(fbm(x * 0.021 + 50, z * 0.021 + 50, 3)) * T.terrain.bumps;
      if (T.terrain.dunes) { // wind-shaped dune ridges
        const ph = x * 0.016 + z * 0.006 + fbm(x * 0.004, z * 0.004, 2) * 7;
        y += T.terrain.dunes * (Math.pow(1 - Math.abs(Math.sin(ph)), 2.2) - 0.35) * (0.6 + 0.4 * fbm(x * 0.01 + 3, z * 0.01, 2));
      }
      const dr = Math.abs(z - this.riverZ(x));
      y -= T.terrain.river * Math.exp(-((dr / 16) ** 2));
      for (const [sx, sz, base, r0, r1] of [[SPAWN_PLAYER.x, SPAWN_PLAYER.y, 4, 62, 22], [SPAWN_ENEMY.x, SPAWN_ENEMY.y, 5, 62, 22], [CAP.x, CAP.y, 3, 50, 24]]) {
        const k = smooth(r0, r1, Math.hypot(x - sx, z - sz));
        y = y * (1 - k) + base * k;
      }
      if (this.city) y += this.city.moundAt(x, z);              // rubble hills of collapsed buildings
      if (this.canyon) { y = this.canyon.height(x, z, y); mesa[iz * S + ix] = this.canyon.lastMask; }
      if (this.sakura) { y = this.sakura.height(x, z, y); zone[iz * S + ix] = this.sakura.lastZone; riv[iz * S + ix] = this.sakura.lastRiver; }
      if (this.island) y = this.island.height(x, z, y);
      const edge = Math.max(Math.abs(x), Math.abs(z));
      if (!this.island) y += smooth(MAP / 2 - 55, MAP / 2 - 4, edge) * 34;   // the island ends in open sea instead
      h[iz * S + ix] = y;
      if (dr < 5 && edge < MAP / 2 - 60) riverMin = Math.min(riverMin, y);
    }
    this.water = this.sakura ? this.sakura.WATER : this.island ? this.island.WATER : riverMin + T.terrain.waterAbove;
    if (!this.island) for (let i = 0; i < h.length; i++) h[i] = Math.max(h[i], this.water - 1.5); // shallow, fordable water everywhere (the island's sea is deep)
    this.h = h;
    this.S = S;

    // Ground type per vertex: 0 grass, 1 mud, 2 water, 3 rock, 4 dry
    const type = new Uint8Array(S * S);
    const n = new THREE.Vector3();
    for (let iz = 0; iz < S; iz++) for (let ix = 0; ix < S; ix++) {
      const x = -MAP / 2 + ix * CELL, z = -MAP / 2 + iz * CELL, y = h[iz * S + ix];
      this.normalAt(x, z, n);
      let t = 0;
      if (y < this.water) t = 2;
      else if (y < this.water + 0.8) t = 1;
      else if (n.y < 0.76) t = 3;
      else if (fbm(x * 0.03 + 9, z * 0.03 - 4, 2) > 0.22) t = 4;
      if (t !== 2 && this.roadDist(x, z) < 3.4) t = 5;
      if (this.city?.inCity(x, z)) t = this.city.ground(x, z);
      if (this.canyon && t !== 3) {   // pale sand floor, red dust on the plateaus, gravel in the dry riverbed
        const m = mesa[iz * S + ix];
        t = m > 0.5 ? 4 : this.roadDist(x, z) < 5 && m < 0.05 ? 1 : 0;
      }
      if (this.island) t = this.island.ground(t, y, n.y, x, z);
      if (this.sakura) { this.sakura.lastRiver = riv[iz * S + ix]; t = sakuraGround(this.sakura, t, zone[iz * S + ix], x, z, this.roadDist(x, z), n.y); }
      type[iz * S + ix] = t;
    }
    this.type = type;

    this.buildTerrainMesh();
    this.buildWater();
    this.buildSky();
    this.size = MAP;
    this.colliders = [];  // {x, z, r, kind, ref}
    this.blockers = [];   // meshes that stop shells and line of sight
    this.buildProps(quality);
    this.buildMinimap();
  }

  /** AI routing helper: next point to drive to (city streets), or the target itself. */
  waypoint(from, to) { return this.city ? cityWaypoint(this.city, from, to) : this.canyon ? canyonWaypoint(this, from, to) : to; }
  /** Canyon: no cliff on the straight line from a to b (always true on the other maps). */
  drivable(ax, az, bx, bz) { return !(this.canyon || this.sakura) || canyonDrivable(this, ax, az, bx, bz); }

  /**
   * Short hash of everything that changes how a battle plays (colliders, trees, bushes, shell blockers). In a private
   * battle every screen must build the same map: the host compares the players' fingerprints with its own.
   */
  fingerprint() {
    let h = 2166136261 >>> 0;
    const mix = (x) => { h = Math.imul(h ^ (Math.round(x * 8) | 0), 16777619) >>> 0; };
    mix(this.colliders.length); mix(this.trees.length); mix(this.bushes?.length || 0); mix(this.blockers.length);
    for (const c of this.colliders) { mix(c.x); mix(c.z); mix(c.r); mix(c.h || 0); }
    for (const b of this.bushes || []) { mix(b.x); mix(b.z); mix(b.r); }
    for (let i = 0; i < 64; i++) { const x = ((i * 37) % 64 - 32) * 13, z = ((i * 11) % 64 - 32) * 13; mix(this.heightAt(x, z) * 4); mix(this.groundAt(x, z)); }
    return h.toString(16).padStart(8, '0');
  }

  roadDist(x, z) {
    let best = Infinity;
    const r = this.road;
    for (let i = 1; i < r.length; i++) {
      const [ax, az] = r[i - 1], [bx, bz] = r[i];
      if (Math.abs(x - ax) > 30 && Math.abs(x - bx) > 30) continue;
      if (Math.abs(z - az) > 30 && Math.abs(z - bz) > 30) continue;
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  }

  // ---- sampling
  heightAt(x, z) {
    const S = this.S;
    const fx = Math.min(N - 1e-4, Math.max(0, (x + MAP / 2) / CELL)), fz = Math.min(N - 1e-4, Math.max(0, (z + MAP / 2) / CELL));
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.h[iz * S + ix], b = this.h[iz * S + ix + 1], c = this.h[(iz + 1) * S + ix], d = this.h[(iz + 1) * S + ix + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }
  normalAt(x, z, out = new THREE.Vector3()) {
    const e = CELL;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }
  groundAt(x, z) {
    const ix = Math.round((x + MAP / 2) / CELL), iz = Math.round((z + MAP / 2) / CELL);
    if (ix < 0 || iz < 0 || ix > N || iz > N) return 3;
    return this.type[iz * this.S + ix];
  }
  /** First point where segment a->b dips below the terrain, or null. */
  raycastTerrain(a, b) {
    const d = b.clone().sub(a), len = d.length();
    const steps = Math.max(1, Math.ceil(len / 1.2));
    const p = new THREE.Vector3();
    let prevT = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      p.copy(a).addScaledVector(d, t);
      if (p.y <= this.heightAt(p.x, p.z)) {
        let lo = prevT, hi = t;
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2;
          p.copy(a).addScaledVector(d, m);
          if (p.y <= this.heightAt(p.x, p.z)) hi = m; else lo = m;
        }
        p.copy(a).addScaledVector(d, hi);
        return p.clone();
      }
      prevT = t;
    }
    return null;
  }

  // ---- meshes
  buildTerrainMesh() {
    const geo = new THREE.PlaneGeometry(MAP, MAP, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const w0 = new Float32Array(pos.count * 4), w1 = new Float32Array(pos.count * 2), wl = new Float32Array(6);
    const TG = this.theme.ground;
    const C = {
      grass: TG.grass.map((h) => new THREE.Color(h)),
      dry: TG.dry.map((h) => new THREE.Color(h)),
      mud: new THREE.Color(TG.mud), bed: new THREE.Color(TG.bed),
      rock: TG.rock.map((h) => new THREE.Color(h)),
    };
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const ix = Math.round((x + MAP / 2) / CELL), iz = Math.round((z + MAP / 2) / CELL);
      const y = this.h[iz * this.S + ix];
      pos.setY(i, y);
      const v = this.fbm(x * 0.08, z * 0.08, 2) * 0.5 + 0.5;
      switch (this.type[iz * this.S + ix]) {
        case 0: c.copy(C.grass[0]).lerp(C.grass[1], v); break;
        case 4: c.copy(C.dry[0]).lerp(C.dry[1], v); break;
        case 1: c.copy(C.mud).lerp(C.grass[0], v * 0.3); break;
        case 2: c.copy(C.bed); break;
        case 5: c.set(TG.road).lerp(C.mud, 0.25 + 0.3 * v); break;
        default: c.copy(C.rock[0]).lerp(C.rock[1], v);
      }
      c.multiplyScalar(0.85 + 0.3 * v);
      this.flatCols ??= [];
      // brightness variation only: the colour comes from the photo texture layers
      const b = 0.96 + 0.08 * v;
      col.set([b, b, b], i * 3);
      // soft layer weights from the ground types around this vertex
      wl.fill(0);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const jx = Math.min(this.S - 1, Math.max(0, ix + dx)), jz = Math.min(this.S - 1, Math.max(0, iz + dz));
        wl[this.type[jz * this.S + jx]] += dx || dz ? 1 : 3;
      }
      const tot = wl.reduce((a, x) => a + x, 0);
      w0.set([wl[0] / tot, wl[1] / tot, wl[2] / tot, wl[3] / tot], i * 4);
      w1.set([wl[4] / tot, wl[5] / tot], i * 2);
    }
    geo.setAttribute('w0', new THREE.BufferAttribute(w0, 4));
    geo.setAttribute('w1', new THREE.BufferAttribute(w1, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    // paper sheets per ground type, with hand-cut curvy borders
    this.terrain = new THREE.Mesh(geo, paperTerrainMaterial(this.theme.paper.ground, this.canyon ? { strata: STRATA } : null));
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
  }

  buildWater() {
    // a flat sheet of blue (or icy) paper; a faint sheen so it reads as water
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP, MAP).rotateX(-Math.PI / 2),
      paperMaterial(this.theme.paper.water, { vertexColors: false, ink: 0, grain: 0.6, roughness: this.theme.water === 'ice' ? 0.55 : 0.4 }),
    );
    m.position.y = this.water;
    m.receiveShadow = true;
    this.waterMesh = m;
    if (this.canyon) m.visible = false;   // a dry canyon
    this.scene.add(m);
  }

  buildSky() {
    // physically based scattering sky (sun from the theme); the game positions it around the camera
    const T = this.theme;
    this.sky = makeNightSky(T.key, this.rng);
    this.scene.add(this.sky);
  }

  buildProps(quality) {
    const rng = this.rng;
    this.houses = [];
    const nearHouse = (x, z, pad) => this.houses.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + pad);
    const okSpot = (x, z, clear = 26) => {
      if (Math.abs(x) > MAP / 2 - 40 || Math.abs(z) > MAP / 2 - 40) return false;
      if (Math.hypot(x - SPAWN_PLAYER.x, z - SPAWN_PLAYER.y) < clear || Math.hypot(x - SPAWN_ENEMY.x, z - SPAWN_ENEMY.y) < clear) return false;
      if (Math.hypot(x - CAP.x, z - CAP.y) < CAP_R + 8) return false;
      if (this.roadDist(x, z) < 6 || nearHouse(x, z, 4)) return false;
      if (this.city?.inCity(x, z) && !this.city.green(x, z)) return false;
      if (this.canyon?.onRamp(x, z, 4)) return false;
      if (this.sakura && (this.sakura.reserved(x, z) || this.sakura.built?.some(([bx, bz, br]) => Math.abs(x - bx) < br + 4 && Math.hypot(x - bx, z - bz) < br + 4))) return false;
      const t = this.groundAt(x, z);
      return t !== 2 && t !== 1;
    };

    // Village: ruined houses lining the road, plus a few isolated ruins (the city builds its own blocks instead)
    this.breakables = new Breakables(this);   // fences, poles and lamps that tanks flatten
    if (this.city) buildCity(this, rng);
    if (this.canyon) buildCanyon(this, rng);
    if (this.sakura) buildSakura(this, rng);
    if (this.island) buildIsland(this, rng, addHouse);
    const along = this.city || this.canyon || this.sakura || this.island ? [] : [[0.12, 1], [0.15, -1], [0.18, 1], [0.21, -1], [0.38, 1], [0.41, -1], [0.44, 1], [0.6, -1], [0.63, 1], [0.66, -1], [0.82, 1], [0.85, -1], [0.88, 1]];
    for (const [f, side] of along) {
      const i = Math.floor(f * (this.road.length - 2)) + 1;
      const [ax, az] = this.road[i - 1], [bx, bz] = this.road[i];
      const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
      const x = bx + nx * side * 14, z = bz + nz * side * 14;
      if (this.groundAt(x, z) === 2 || Math.hypot(x - CAP.x, z - CAP.y) < CAP_R + 10) continue;
      this.houses.push(addHouse(this, x, z, Math.atan2(-(bz - az), bx - ax) + (rng() - 0.5) * 0.2, rng() < 0.3, this.theme.house));
    }
    for (let k = 0, tries = 0; k < (this.city || this.sakura || this.island ? 0 : 4) && tries < 300; tries++) {
      const x = (rng() - 0.5) * (MAP - 120), z = (rng() - 0.5) * (MAP - 140);
      if (!okSpot(x, z, 45) || this.normalAt(x, z).y < 0.93) continue;
      k++;
      this.houses.push(addHouse(this, x, z, rng() * Math.PI, true, this.theme.house));
    }

    addRocks(this, okSpot, Math.round((this.city ? 30 : 120) * (0.7 + 0.3 * quality)));

    // Forest: pines and broadleaf trees, instanced per species and knockable
    const species = treeSpecies(rng, this.theme), M = propMaterials(this.theme);
    const nTrees = Math.round(this.theme.treeCount * quality);
    const lists = species.map(() => []), self = this;
    const byGroup = [0, 1].map((g) => species.map((sp, k) => (sp.group === g ? k : -1)).filter((k) => k >= 0));
    this.trees = [];
    for (let tries = 0; this.trees.length < nTrees && tries < 30000; tries++) {
      const x = (rng() - 0.5) * MAP, z = (rng() - 0.5) * MAP;
      const urban = this.city?.inCity(x, z);
      if (this.island && rng() > this.island.woods(x, z)) continue;   // island: thick jungle here, open plain there
      if (!okSpot(x, z, 30) || (!urban && !this.island && this.fbm(x * 0.012 + 3, z * 0.012 + 7, 2) < (this.theme.key === 'desert' ? 0.12 : 0.02))) continue;
      // conifers/palms and broadleaf/cacti grow in separate patches; within a patch the species is mixed
      const pick = this.fbm(x * 0.02 - 11, z * 0.02 + 5, 2) > 0 ? 0 : 1, grp = byGroup[pick].length ? pick : 1 - pick;
      const sp = byGroup[grp][Math.floor(rng() * byGroup[grp].length)];
      addTree(x, z, sp);
    }
    // sakura: cherry groves, village and hilltop cherries (spots chosen by buildSakura)
    if (this.sakura) this.sakura.groveTrees.forEach(([x, z], k) => addTree(x, z, species.findIndex((s, i) => this.theme.trees[i] === 'cherry')));
    // city: a row of plane trees down the boulevard's central strip
    if (this.city) for (let z = -this.city.EXTENT + 12; z < this.city.EXTENT - 12; z += 14) {
      if (Math.hypot(z - CAP.y, 0) < 64 || this.city.LINES.some((L) => Math.abs(z - L) < 12)) continue;
      addTree((rng() - 0.5) * 0.6, z, byGroup[1][0] ?? 0);
    }
    function addTree(x, z, sp) {
      const t = { x, z, y: self.heightAt(x, z) - 0.25, s: 0.75 + rng() * 0.55, rot: rng() * 6.28, fallen: false, fall: 0, axis: new THREE.Vector3(1, 0, 0), sp, i: lists[sp].length };
      lists[sp].push(t);
      self.trees.push(t);
      self.colliders.push({ x, z, r: 0.55 * t.s, kind: 'tree', ref: t });
    }
    this.treeMeshes = species.map((spc, k) => {
      const n = Math.max(1, lists[k].length);
      const trunk = new THREE.InstancedMesh(spc.trunk, M.trunk, n), crown = new THREE.InstancedMesh(spc.crown, M[spc.crownMat], n);
      const col = new THREE.Color();
      lists[k].forEach((t, i) => { col.setHSL(0.18 + (rng() - 0.5) * 0.08, 0.18, 0.8 + rng() * 0.2, THREE.SRGBColorSpace); crown.setColorAt(i, col); });
      trunk.count = crown.count = lists[k].length;
      for (const im of [trunk, crown]) { im.castShadow = im.receiveShadow = true; this.scene.add(im); }
      return { trunk, crown };
    });
    this.trees.forEach((t) => this.setTreeMatrix(t));

    // Defensive positions at the flag
    for (let k = 0; k < 4; k++) addSandbags(this, CAP.x, CAP.y, CAP_R - 5, k * Math.PI / 2 + 0.6);
    if (!this.city && !this.sakura) addRoadside(this, this.road);
    this.breakables.build(this.scene, propMaterials(this.theme).wire);
    this.bushes = addGrassAndBushes(this, quality, (x, z) => this.roadDist(x, z) < 4.5 || nearHouse(x, z, 0.5) || Math.hypot(x - CAP.x, z - CAP.y) < 3 || (this.city?.inCity(x, z) && !this.city.green(x, z)), okSpot);
    // spatial hash for camouflage queries
    this.bushGrid = new Map();
    for (const b of this.bushes) {
      const k = `${Math.floor(b.x / 20)},${Math.floor(b.z / 20)}`;
      if (!this.bushGrid.has(k)) this.bushGrid.set(k, []);
      this.bushGrid.get(k).push(b);
    }
    this.clouds = [];   // paper clouds live in the night sky backdrop
    if (this.theme.snowfall) this.buildSnowfall();
    if (this.theme.petals) this.buildSnowfall({ n: 1400, color: 0xf6c2d0, size: 0.24, speed: [0.5, 0.9], drift: 1.6 });
    if (!this.city && this.theme.paper.roadLine) this.buildRoadLine();
    this.buildColliderGrid();
  }

  /** White dashed centre line painted along the road. */
  buildRoadLine() {
    const pos = [];
    let along = 0;
    for (let i = 1; i < this.road.length; i++) {
      const [ax, az] = this.road[i - 1], [bx, bz] = this.road[i], len = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz * 0.14, nz = tx * 0.14;
      for (let s0 = 0; s0 < len; s0 += 0.5) {
        const d = (along + s0) % 7;
        if (d > 3) continue;
        const x0 = ax + tx * s0, z0 = az + tz * s0, s1 = Math.min(len, s0 + 0.5), x1 = ax + tx * s1, z1 = az + tz * s1;
        if (this.groundAt(x0, z0) === 2) continue;
        const y0 = this.heightAt(x0, z0) + 0.04, y1 = this.heightAt(x1, z1) + 0.04;
        pos.push(x0 - nx, y0, z0 - nz, x0 + nx, y0, z0 + nz, x1 + nx, y1, z1 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz);
      }
      along += len;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, paperMaterial('#f2efe6', { vertexColors: false, ink: 0, side: THREE.DoubleSide }));
    m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2;
    m.receiveShadow = true;
    this.scene.add(m);
  }

  // ---------------------------------------------------------------- obstacle queries
  buildColliderGrid() {
    this.colGrid = new Map();
    for (const c of this.colliders) {
      const k = (Math.floor(c.x / 12) + 100) * 1000 + Math.floor(c.z / 12) + 100;
      if (!this.colGrid.has(k)) this.colGrid.set(k, []);
      this.colGrid.get(k).push(c);
    }
    this._near = [];
  }
  /** Obstacles in the 3x3 grid cells around a point (shared array: copy it if you need to keep it). */
  near(x, z) {
    const cx = Math.floor(x / 12) + 100, cz = Math.floor(z / 12) + 100, out = this._near;
    out.length = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.colGrid.get((cx + i) * 1000 + cz + j);
      if (l) for (const c of l) out.push(c);
    }
    return out;
  }
  /** Extra ground height from low obstacles a tank can climb over (rocks, sandbags). */
  bumpAt(x, z, climb) {
    let b = 0;
    for (const c of this.near(x, z)) {
      if (c.h === undefined || c.h > climb) continue;
      const dd = ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.rb * c.rb);
      if (dd < 1) { const v = c.h * (1 - dd * dd); if (v > b) b = v; }
    }
    return b;
  }

  /**
   * Bushes the player's tank is inside turn 40% transparent (so you can see out): the solid instance is hidden
   * and a see-through stand-in takes its place; restored as soon as the tank leaves. At most three at once.
   */
  seeThroughBushes(pos, pad = 1) {
    const M = this.bushMesh, G = this.bushGhosts;
    if (!M || !G) return;
    const inside = [];
    if (pos) {
      const cx = Math.floor(pos.x / 20), cz = Math.floor(pos.z / 20);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const b of this.bushGrid.get(`${cx + i},${cz + j}`) || []) if ((pos.x - b.x) ** 2 + (pos.z - b.z) ** 2 < (b.r + pad) ** 2 && inside.length < G.length) inside.push(b);
      }
    }
    const shown = (this.ghostOf ||= new Map());       // bush -> ghost mesh
    let changed = false;
    for (const [b, g] of shown) {
      if (inside.includes(b)) continue;
      M.setMatrixAt(b.i, b.matrix); g.visible = false; shown.delete(b); changed = true;   // left it: solid again
    }
    for (const b of inside) {
      if (shown.has(b)) continue;
      const g = G.find((x) => ![...shown.values()].includes(x));
      if (!g) break;
      b.matrix ||= new THREE.Matrix4(); M.getMatrixAt(b.i, b.matrix);
      const c = new THREE.Color(); M.getColorAt(b.i, c); g.material.color.copy(c);
      g.matrix.copy(b.matrix); g.matrixWorldNeedsUpdate = true; g.visible = true;
      M.setMatrixAt(b.i, new THREE.Matrix4().makeScale(0, 0, 0)); shown.set(b, g); changed = true;
    }
    if (changed) M.instanceMatrix.needsUpdate = true;
  }

  /** Camouflage bonus from standing inside a bush. */
  bushCamo(x, z) {
    const cx = Math.floor(x / 20), cz = Math.floor(z / 20);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const b of this.bushGrid.get(`${cx + i},${cz + j}`) || []) if ((x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r) return 0.28;
    }
    return 0;
  }
  /** Camouflage bonus from a knocked-down tree lying next to you. */
  fallenCamo(x, z) {
    for (const t of this.fallen || []) {
      const dx = t.axis.z, dz = -t.axis.x; // fall direction
      const len = 7 * t.s, px = x - t.x, pz = z - t.z, u = Math.max(0, Math.min(len, px * dx + pz * dz));
      if ((px - dx * u) ** 2 + (pz - dz * u) ** 2 < 3.2 ** 2 && u > 1.5) return 0.18;
    }
    return 0;
  }

  setTreeMatrix(t) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.rot, 0));
    if (t.fall > 0) q.premultiply(new THREE.Quaternion().setFromAxisAngle(t.axis, t.fall * 1.45));
    m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
    const tm = this.treeMeshes[t.sp];
    tm.trunk.setMatrixAt(t.i, m);
    tm.crown.setMatrixAt(t.i, m);
    tm.trunk.instanceMatrix.needsUpdate = tm.crown.instanceMatrix.needsUpdate = true;
  }
  knockTree(t, dirX, dirZ) {
    if (t.fallen) return;
    t.fallen = true;
    // fall away from the vehicle: rotate about the horizontal axis perpendicular to travel
    t.axis.set(dirZ, 0, -dirX).normalize();
    t.fall = 0.001;
    (this.fallen ||= []).push(t);
  }
  /** Falling flakes round the camera (snow; cherry petals on the sakura map). */
  buildSnowfall({ n = 4500, color = 0xffffff, size = 0.14, speed = [1.2, 1.6], drift = 0.4 } = {}) {
    const pos = new Float32Array(n * 3);
    this.snowSpeed = new Float32Array(n);
    this.snowDrift = drift;
    for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * 160, Math.random() * 70, (Math.random() - 0.5) * 160], i * 3); this.snowSpeed[i] = speed[0] + Math.random() * speed[1]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color, map: new THREE.CanvasTexture(c), size, transparent: true, opacity: 0.8, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }
  update(dt, cam) {
    this.island?.fx?.update(dt);
    if (this.snow && cam) {
      const p = this.snow.geometry.attributes.position, a = p.array, t = performance.now() / 1000;
      this.snow.position.set(Math.floor(cam.x / 160) * 160, 0, Math.floor(cam.z / 160) * 160);
      const ox = this.snow.position.x, oz = this.snow.position.z;
      for (let i = 0; i < p.count; i++) {
        let y = a[i * 3 + 1] - this.snowSpeed[i] * dt;
        if (y < cam.y - 30) y += 70;
        if (y > cam.y + 40) y -= 70;
        a[i * 3 + 1] = y;
        a[i * 3] += Math.sin(t * 0.7 + i) * 0.75 * this.snowDrift * dt + this.snowDrift * dt;
        // keep flakes in a box around the camera
        const wx = a[i * 3] + ox, wz = a[i * 3 + 2] + oz;
        if (wx - cam.x > 80) a[i * 3] -= 160; else if (wx - cam.x < -80) a[i * 3] += 160;
        if (wz - cam.z > 80) a[i * 3 + 2] -= 160; else if (wz - cam.z < -80) a[i * 3 + 2] += 160;
      }
      p.needsUpdate = true;
    }
    for (const c of this.clouds) { c.position.x += dt * 2.5; if (c.position.x > 1300) c.position.x = -1300; }
    this.breakables?.update(dt);
    for (const t of this.trees) if (t.fallen && t.fall < 1) { t.fall = Math.min(1, t.fall + dt * (0.6 + t.fall * 2.2)); this.setTreeMatrix(t); }
  }

  dispose() {
    this.parentScene.remove(this.root);
    this.root.traverse((o) => o.geometry?.dispose?.());
    this.disposed = true;
  }

  buildMinimap() {
    const size = 200, c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size);
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) * 0.85, ((n >> 8) & 255) * 0.85, (n & 255) * 0.85]; };
    const TG = this.theme.ground;
    const cols = { 0: rgb(TG.grass[0]), 4: rgb(TG.dry[0]), 1: rgb(TG.mud), 2: this.theme.water === 'ice' ? [190, 215, 230] : this.island ? [40, 150, 175] : [44, 70, 80], 3: rgb(TG.rock[0]), 5: rgb(TG.road) };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const wx = -MAP / 2 + (x / size) * MAP, wz = -MAP / 2 + (y / size) * MAP;
      const base = cols[this.groundAt(wx, wz)], sh = 0.75 + this.normalAt(wx, wz).x * 0.6 + (this.heightAt(wx, wz) - this.water) * 0.006;
      const i = (y * size + x) * 4;
      img.data[i] = base[0] * sh; img.data[i + 1] = base[1] * sh; img.data[i + 2] = base[2] * sh; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.fillStyle = this.theme.key === 'snow' ? 'rgba(40,60,45,0.6)' : 'rgba(30,40,24,0.55)';
    for (const t of this.trees) g.fillRect(((t.x + MAP / 2) / MAP) * size - 1, ((t.z + MAP / 2) / MAP) * size - 1, 2, 2);
    g.fillStyle = 'rgba(200,190,170,0.8)';
    const px = (v) => ((v + MAP / 2) / MAP) * size;
    if (this.city) { // building footprints
      g.fillStyle = 'rgba(70,62,54,0.95)';
      for (const b of this.city.buildings) g.fillRect(px(b.minx), px(b.minz), px(b.maxx) - px(b.minx), px(b.maxz) - px(b.minz));
    } else for (const o of this.colliders) if (o.kind !== 'tree') g.fillRect(px(o.x) - 1, px(o.z) - 1, 2, 2);
    this.minimap = c;
  }
}
