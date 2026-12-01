/**
 * Cover for the AI. Three kinds of ground, as a player reads them:
 *  - hard cover: something that stops shells and sight (rocks too big to drive over, house ruins, city
 *    walls and buildings, canyon rocks, ridges of terrain). Found as "anchors"; the place to stand is on the
 *    far side of the anchor from the threat.
 *  - soft cover: bushes. They hide (camouflage) but stop nothing.
 *  - open ground: neither.
 * Candidates are scored cheaply first, then only the best few are checked with real sight-line raycasts
 * from where the enemy was last seen (never from where an unspotted enemy actually is).
 */
import * as THREE from 'three';
import { MAP } from '../world.js';

const BUCKET = 40;
/** Build (once per map) the anchor lists and a coarse spatial index. */
export function coverAnchors(world) {
  if (world.aiAnchors) return world.aiAnchors;
  const list = [];
  for (const c of world.colliders) {
    if (c.kind === 'rock' && (c.h === undefined || c.h > 2.1) && c.r > 1.3) list.push({ x: c.x, z: c.z, r: c.r, hard: true, kind: 'rock' });
    else if (c.kind === 'post' && c.r >= 2) list.push({ x: c.x, z: c.z, r: c.r, hard: true, kind: 'rock' });
  }
  // house ruins and city walls: clusters of small wall colliders -> one anchor per cluster
  const walls = world.colliders.filter((c) => c.kind === 'wall'), used = new Uint8Array(walls.length);
  for (let i = 0; i < walls.length; i++) {
    if (used[i]) continue;
    const group = [walls[i]]; used[i] = 1;
    for (let j = i + 1; j < walls.length; j++) if (!used[j] && Math.hypot(walls[j].x - walls[i].x, walls[j].z - walls[i].z) < 9) { used[j] = 1; group.push(walls[j]); }
    const x = group.reduce((s, c) => s + c.x, 0) / group.length, z = group.reduce((s, c) => s + c.z, 0) / group.length;
    const r = Math.max(1.5, ...group.map((c) => Math.hypot(c.x - x, c.z - z) + c.r));
    if (group.length >= 3 || r > 2.5) list.push({ x, z, r, hard: true, kind: 'wall' });
  }
  // designed firing positions (city ruins, canyon floor and rims): the point itself is where to stand
  for (const p of world.coverSpots || []) list.push({ x: p.x, z: p.z, r: 0, hard: true, kind: 'spot' });
  for (const b of world.bushes || []) list.push({ x: b.x, z: b.z, r: b.r, hard: false, kind: 'bush' });
  const grid = new Map();
  for (const a of list) {
    const k = `${Math.floor(a.x / BUCKET)},${Math.floor(a.z / BUCKET)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(a);
  }
  world.aiAnchors = { list, grid };
  return world.aiAnchors;
}
export function anchorsNear(world, x, z, R) {
  const A = coverAnchors(world), out = [], n = Math.ceil(R / BUCKET);
  const bx = Math.floor(x / BUCKET), bz = Math.floor(z / BUCKET);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    for (const a of A.grid.get(`${bx + i},${bz + j}`) || []) if ((a.x - x) ** 2 + (a.z - z) ** 2 < R * R) out.push(a);
  }
  return out;
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
/**
 * Can an observer at `from` (ground point, eye ~2.6 m up) see a tank standing at `p`? For planning only (the
 * real shot check is game.lineOfSight): terrain, then the footprints of solid obstacles (rocks too big to
 * cross, ruins, city buildings) along the line. Much cheaper than raycasting every mesh, so many candidate
 * positions can be compared per decision.
 */
export function canSee(game, from, p, eye = 2.6, tgt = 1.6) {
  const w = game.world;
  tmpA.set(from.x, w.heightAt(from.x, from.z) + eye, from.z);
  tmpB.set(p.x, w.heightAt(p.x, p.z) + tgt, p.z);
  if (w.raycastTerrain(tmpA, tmpB)) return false;
  const dx = p.x - from.x, dz = p.z - from.z, len = Math.hypot(dx, dz), n = Math.ceil(len / 6);
  const seen = new Set();
  for (let i = 1; i < n; i++) {
    const t = i / n, x = from.x + dx * t, z = from.z + dz * t;
    if (w.city?.inBuilding(x, z, 0)) return false;
    for (const c of w.near(x, z)) {
      if (seen.has(c) || c.kind === 'tree' || (c.h !== undefined && c.h < 2.2) || c.r < 0.5) continue;
      seen.add(c);
      // distance from the obstacle centre to the sight line (2D); ignore the two ends (the tanks themselves)
      const u = ((c.x - from.x) * dx + (c.z - from.z) * dz) / (len * len);
      if (u < 0.02 || u > 0.98) continue;
      const qx = from.x + dx * u - c.x, qz = from.z + dz * u - c.z;
      if (qx * qx + qz * qz < c.r * c.r * 0.8) return false;
    }
  }
  return true;
}

/** Can a tank stand and drive here (not water, not inside a building, inside the map)? */
export function standable(game, p) {
  const w = game.world, lim = MAP / 2 - 18;
  if (Math.abs(p.x) > lim || Math.abs(p.z) > lim || w.groundAt(p.x, p.z) === 2) return false;
  if (w.city?.inBuilding(p.x, p.z, 3)) return false;
  if (game.nav?.active && !game.nav.free(p.x, p.z)) return false;
  for (const c of w.near(p.x, p.z)) if (c.kind !== 'tree' && (c.h === undefined || c.h > 1.9) && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (c.r + 2.4) ** 2) return false;
  return true;
}

/**
 * Best place to stand. opts:
 *  threats: [Vector3] last-known enemy positions to hide from (or to shoot at, mode 'firing')
 *  mode: 'hidden' (reload / retreat: blocked from every threat) | 'firing' (sight on `aimAt`, hidden from the rest)
 *  aimAt: Vector3 the position must see (firing mode), around: search centre, radius,
 *  minD / maxD: distance band to the nearest threat, home: Vector3 to bias toward (retreat),
 *  samples: how many candidates get the real (raycast) check, soft: allow bushes, self: the AI (claims)
 */
export function findCover(ai, opts) {
  const g = ai.g, v = ai.v, w = g.world;
  const { threats = [], mode = 'hidden', aimAt = null, around = v.pos, radius = 90, minD = 0, maxD = 1e9, home = null, samples = 6, soft = true, hardOnly = false } = opts;
  const cen = threats.length ? threats.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / threats.length) : aimAt;
  const cands = [];
  for (const a of anchorsNear(w, around.x, around.z, radius)) {
    if (!a.hard && (!soft || hardOnly)) continue;
    let p;
    if (a.kind === 'spot' || a.kind === 'bush' || !cen) p = new THREE.Vector3(a.x, 0, a.z);
    else {   // stand on the far side of the rock / ruin from the threat
      const dx = a.x - cen.x, dz = a.z - cen.z, l = Math.hypot(dx, dz) || 1, off = a.r + v.radius + 1.4;
      p = new THREE.Vector3(a.x + (dx / l) * off, 0, a.z + (dz / l) * off);
    }
    if (!standable(g, p)) continue;
    let dn = Infinity;
    for (const t of threats) dn = Math.min(dn, Math.hypot(t.x - p.x, t.z - p.z));
    if (aimAt && !threats.length) dn = Math.hypot(aimAt.x - p.x, aimAt.z - p.z);
    if (dn < minD || dn > maxD) continue;
    if (ai.team?.claimed(p, 11, ai)) continue;
    let s = -Math.hypot(p.x - v.pos.x, p.z - v.pos.z) * 0.35 + (a.hard ? 22 : 8) + (a.kind === 'spot' ? 6 : 0);
    if (home) s += (Math.hypot(v.pos.x - home.x, v.pos.z - home.z) - Math.hypot(p.x - home.x, p.z - home.z)) * 0.25;
    if (opts.preferD) s -= Math.abs(dn - opts.preferD) * 0.12;
    cands.push({ p, s, hard: a.hard, kind: a.kind });
  }
  cands.sort((a, b) => b.s - a.s);
  let best = null;
  const checks = threats.slice(0, 3);
  for (const c of cands.slice(0, samples)) {
    let seen = 0;
    for (const t of checks) if (canSee(g, t, c.p)) seen++;
    let s = c.s;
    if (mode === 'firing') {
      const sees = aimAt ? canSee(g, c.p, aimAt, 2.4, 1.4) : true;
      if (!sees) s -= 60;
      s -= Math.max(0, seen - 1) * 25;               // visible to the one it shoots at is fine, others not
      if (!c.hard && seen === 0) s += 8;
    } else s -= seen * 45;
    c.score = s; c.seen = seen;
    if (!best || s > best.score) best = c;
  }
  return best && (mode === 'firing' || best.seen === 0 || !checks.length) ? best : best && best.score > -30 ? best : null;
}
