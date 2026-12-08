/**
 * AI navigation for the open maps (Valley, Desert, Snow, Sakura, Island): a 10 m grid built once per map from the same
 * blocking rules the AI's obstacle checks use (water, map edge, houses and big rocks, very steep ground),
 * searched with A*. Old Town and Crimson Canyon keep their own street / ramp graphs (world.waypoint).
 *
 * Paths are cached (per start cell, goal cell and danger profile) and at most `budget` searches run per
 * frame, so many tanks asking at once never stall a frame: a caller that gets no path this frame keeps
 * driving its previous route (or straight) and asks again next frame.
 */
import * as THREE from 'three';
import { MAP } from '../world.js';

const C = 10, N = MAP / C;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export class NavGrid {
  constructor(world) {
    this.w = world;
    this.active = !world.city && !world.canyon;     // those maps route on their own graphs
    this.block = new Uint8Array(N * N);
    this.cost = new Float32Array(N * N).fill(1);
    this.g = new Float32Array(N * N); this.from = new Int32Array(N * N); this.stamp = new Uint32Array(N * N); this.closed = new Uint32Array(N * N);
    this.run = 0; this.budget = 3; this.cache = new Map(); this.fails = 0;
    if (this.active) this.build();
  }
  idx(x, z) { const ix = Math.floor((x + MAP / 2) / C), iz = Math.floor((z + MAP / 2) / C); return ix < 0 || iz < 0 || ix >= N || iz >= N ? -1 : iz * N + ix; }
  cx(i) { return -MAP / 2 + ((i % N) + 0.5) * C; }
  cz(i) { return -MAP / 2 + (Math.floor(i / N) + 0.5) * C; }
  build() {
    const w = this.w, lim = MAP / 2 - 15;
    for (let i = 0; i < N * N; i++) {
      const x = this.cx(i), z = this.cz(i);
      if (Math.abs(x) > lim || Math.abs(z) > lim) { this.block[i] = 1; continue; }
      let wet = 0;
      for (const [dx, dz] of [[0, 0], [-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) if (w.groundAt(x + dx, z + dz) === 2) wet++;
      const cross = w.sakura?.crossing(x, z);
      if (cross === 'bridge') { this.cost[i] += 0.5; continue; }      // sakura: the deck is open whatever the river under it
      if (wet >= 2 && cross === 'ford') { this.cost[i] += 3; continue; }
      if (wet >= 2) { this.block[i] = 1; continue; }
      if (wet) this.cost[i] += 2;                                    // fords are slow: avoid when there's a way round
      const ny = w.normalAt(x, z).y;
      if (ny < (w.island ? 0.87 : w.sakura ? 0.84 : 0.72)) { this.block[i] = 1; continue; }   // sakura: its hill and ridge flanks are too steep to climb
      if (ny < 0.85) this.cost[i] += 1.5;
    }
    // solid obstacles: houses (rings of wall colliders) and rocks too tall to crawl over
    for (const c of w.colliders) {
      if (c.kind === 'tree') continue;
      const solid = c.h === undefined || c.h > 1.9;
      if (!solid) continue;
      if (w.sakura && c.kind === 'post' && c.r < 1.3) { const i = this.idx(c.x, c.z); if (i >= 0) this.cost[i] += 1; continue; }   // torii and lantern posts: steer past them
      const R = c.r + 2.2, i0 = this.idx(c.x - R, c.z - R), i1 = this.idx(c.x + R, c.z + R);
      if (i0 < 0 || i1 < 0) continue;
      for (let iz = Math.floor(i0 / N); iz <= Math.floor(i1 / N); iz++) for (let ix = i0 % N; ix <= i1 % N; ix++) {
        const i = iz * N + ix, x = this.cx(i), z = this.cz(i);
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < R * R) this.block[i] = 1; else this.cost[i] += 0.3;
      }
    }
    // dense woods are passable but slow and risky to get stuck in
    for (const c of w.colliders) if (c.kind === 'tree') { const i = this.idx(c.x, c.z); if (i >= 0) this.cost[i] += 0.12; }
  }
  free(x, z) { const i = this.idx(x, z); return i >= 0 && !this.block[i]; }
  /** Nearest open cell centre to a point (spiral up to `max` cells), or null. */
  nearestFree(p, max = 8) {
    const i0 = this.idx(p.x, p.z);
    if (i0 >= 0 && !this.block[i0]) return p;
    const ix0 = Math.floor((p.x + MAP / 2) / C), iz0 = Math.floor((p.z + MAP / 2) / C);
    for (let r = 1; r <= max; r++) {
      let best = -1, bd = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const ix = ix0 + dx, iz = iz0 + dz;
        if (ix < 0 || iz < 0 || ix >= N || iz >= N) continue;
        const i = iz * N + ix;
        if (this.block[i]) continue;
        const d = (this.cx(i) - p.x) ** 2 + (this.cz(i) - p.z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0) return new THREE.Vector3(this.cx(best), 0, this.cz(best));
    }
    return null;
  }
  /** Straight drive between two points stays on open cells (3 m steps). */
  lineFree(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 3));
    for (let k = 1; k <= n; k++) { const i = this.idx(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n); if (i < 0 || this.block[i]) return false; }
    return true;
  }
  newFrame() { this.budget = 3; }
  /**
   * Path from a to b as a list of points (string-pulled), or null when out of budget this frame / no route.
   * danger(x, z) -> extra cost per cell (e.g. inside a known enemy's gun arc); dangerKey names it for the cache.
   * Returns { path, ok } where ok=false means "no route exists" (the caller should give up on that goal).
   */
  find(a, b, danger = null, dangerKey = '', layer = null) {
    let si = this.idx(a.x, a.z), gi = this.idx(b.x, b.z);
    if (si < 0 || gi < 0) return { path: null, ok: false };
    if (this.block[gi]) { const f = this.nearestFree(b); if (!f) return { path: null, ok: false }; gi = this.idx(f.x, f.z); }
    if (this.block[si]) { const f = this.nearestFree(a, 3); if (f) si = this.idx(f.x, f.z); }
    const key = `${si}|${gi}|${dangerKey}|${layer?.key || ''}`, hit = this.cache.get(key), now = performance.now();
    if (hit && now - hit.t < 8000) return { path: hit.path.map((p) => p.clone()), ok: !!hit.path.length || si === gi };
    if (this.budget <= 0 || (danger && this.budget < 2)) return { path: null, ok: true };
    this.budget -= danger ? 2 : 1;                     // a danger-weighted search costs more: at most one per frame
    let path = this.astar(si, gi, danger, layer);
    if (!path && danger) path = this.astar(si, gi, null, layer);   // the careful route ran out of search: take the plain one
    if (!path) this.fails++;
    const out = path ? this.smooth(a, path, b) : [];
    if (this.cache.size > 300) this.cache.clear();
    this.cache.set(key, { path: out, t: now });
    return { path: out.map((p) => p.clone()), ok: !!path };
  }
  astar(si, gi, danger, layer = null) {
    const LA = layer?.arr, LP = layer?.pain, LK = layer?.k ?? 0;
    const run = ++this.run, g = this.g, from = this.from, stamp = this.stamp, closed = this.closed;
    const heap = [], gx = gi % N, gz = Math.floor(gi / N);
    const hw = danger ? 1.6 : 1;                       // greedier toward the goal when costs are inflated by danger
    const h = (i) => { const dx = Math.abs((i % N) - gx), dz = Math.abs(Math.floor(i / N) - gz); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * hw; };
    const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    g[si] = 0; stamp[si] = run; from[si] = -1; push(si, h(si));
    const dcache = danger ? new Map() : null;
    let expanded = 0;
    while (heap.length) {
      const [, i] = pop();
      if (closed[i] === run) continue;
      closed[i] = run;
      if (i === gi) break;
      if (++expanded > (danger ? 2500 : 5000)) return null;
      const ix = i % N, iz = Math.floor(i / N);
      for (const [dx, dz, m] of DIRS) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= N || jz >= N) continue;
        const j = jz * N + jx;
        if (this.block[j] || closed[j] === run) continue;
        if (dx && dz && (this.block[iz * N + jx] || this.block[jz * N + ix])) continue;   // no corner cutting
        let c = this.cost[j];
        if (LA) c += LK * (LA[j] + (LP ? LP[j] * 0.5 : 0));            // map knowledge: class preferences, learned danger
        if (danger) { let d = dcache.get(j); if (d === undefined) { d = danger(this.cx(j), this.cz(j)); dcache.set(j, d); } c += d; }
        const ng = g[i] + m * c;
        if (stamp[j] !== run || ng < g[j]) { g[j] = ng; stamp[j] = run; from[j] = i; push(j, ng + h(j)); }
      }
    }
    if (closed[gi] !== run) return null;
    const cells = [];
    for (let i = gi; i !== -1; i = from[i]) cells.push(i);
    return cells.reverse();
  }
  /** Cells -> points, dropping every point the tank can reach in a straight open line. */
  smooth(a, cells, b) {
    const pts = cells.map((i) => new THREE.Vector3(this.cx(i), 0, this.cz(i)));
    pts[pts.length - 1] = this.free(b.x, b.z) ? new THREE.Vector3(b.x, 0, b.z) : pts[pts.length - 1];
    const out = [];
    let cur = new THREE.Vector3(a.x, 0, a.z), k = 0;
    while (k < pts.length - 1) {
      let far = k + 1;
      for (let j = pts.length - 1; j > k + 1; j--) if (this.lineFree(cur.x, cur.z, pts[j].x, pts[j].z)) { far = j; break; }
      out.push(pts[far]); cur = pts[far]; k = far;
    }
    if (!out.length) out.push(pts[pts.length - 1]);
    return out;
  }
}
