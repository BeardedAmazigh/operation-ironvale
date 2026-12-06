/**
 * Map knowledge for Sakura Highlands: what an experienced player knows about the map before the battle, and
 * what a team learns during it. Nothing here reads hidden state: the static part comes from the map itself,
 * the learned part only from the team's own losses, damage taken and tanks that got stuck.
 *
 *  - Route cost layers per class (10 m nav cells): open ground without cover nearby, low ground the enemy's
 *    high ground looks down on (the river valley under the western heights, the fields under the terraces),
 *    the bridges (narrow chokepoints: a small cost, more once the team gets hurt there), and the brawl round the temple hill for the tank destroyers
 *    and artillery. Heavies care least, tank destroyers and artillery most; lights mainly avoid the hill.
 *  - Firing positions: the rims of the western heights, the north-east outcrop and the terrace top, the
 *    shoulders of the torii pass and the edge of the village, added to the cover spots the AI chooses from.
 *  - Chokepoints and the temple approaches (ramps, south gate) for defending the flag.
 *  - Learning: every hit on an ally, every loss and every stuck tank adds "pain" round that spot; routes
 *    through painful ground cost more for the rest of the battle (it fades slowly). Easy doesn't learn.
 */
import * as THREE from 'three';
import { MAP, CAP } from '../../world.js';

const C = 10, N = MAP / C;
const CLASS_W = {              // open ground, dominated low ground, bridges, temple brawl
  light: [0.35, 0.35, 0.3, 0.6],
  medium: [0.5, 0.5, 0.15, 0.1],
  heavy: [0.15, 0.3, 0.05, -0.15],
  td: [0.9, 0.7, 0.4, 0.9],
  spg: [1.0, 0.8, 0.6, 1.6],
};

export class SakuraKnowledge {
  constructor(game) {
    this.g = game;
    const w = game.world, L = w.sakura;
    this.L = L;
    const cx = (i) => -MAP / 2 + ((i % N) + 0.5) * C, cz = (i) => -MAP / 2 + (Math.floor(i / N) + 0.5) * C;
    // cover density per cell: trees, buildings, rocks and bushes within ~25 m
    const dens = new Float32Array(N * N);
    const bump = (x, z, k) => {
      const ix = Math.floor((x + MAP / 2) / C), iz = Math.floor((z + MAP / 2) / C);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= N || jz >= N) continue;
        dens[jz * N + jx] += k * (dx * dx + dz * dz <= 2 ? 1 : 0.5);
      }
    };
    for (const c of w.colliders) bump(c.x, c.z, c.kind === 'tree' ? 0.4 : c.kind === 'wall' ? 0.25 : 0.6);
    for (const b of w.bushes || []) bump(b.x, b.z, 0.5);
    // high ground each side holds (as the enemy of team t sees it): red holds the heights and the outcrop,
    // blue the terraces; the temple hill belongs to whoever is on it, so it doesn't count here
    const high = [
      [[L.HEIGHTS.x + 60, L.HEIGHTS.z + 50], [L.OUTCROP.x, L.OUTCROP.z]],          // red's
      [[L.TERRACE.x + 30, L.TERRACE.z - 30]],                                       // blue's
    ];
    this.layers = [0, 1].map(() => ({}));
    const open = new Float32Array(N * N), lowUnder = [new Float32Array(N * N), new Float32Array(N * N)], bridge = new Float32Array(N * N), brawl = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) {
      const x = cx(i), z = cz(i), y = w.heightAt(x, z);
      open[i] = Math.max(0, 1 - dens[i] / 3);
      for (let t = 0; t < 2; t++) {
        let k = 0;
        for (const [hx, hz] of high[1 - t]) { const d = Math.hypot(x - hx, z - hz); if (d < 330 && y < 6) k = Math.max(k, 1 - d / 330); }
        lowUnder[t][i] = k;
      }
      bridge[i] = L.crossing(x, z) ? 1 : 0;
      const dc = Math.hypot(x - CAP.x, z - CAP.y);
      brawl[i] = dc < 150 ? 1 - dc / 150 : 0;
    }
    for (let t = 0; t < 2; t++) for (const [cls, [wo, wl, wb, wt]] of Object.entries(CLASS_W)) {
      const a = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) a[i] = Math.max(0, wo * open[i] * 0.8 + wl * lowUnder[t][i] * 1.2 + wb * bridge[i] * 1.5 + wt * brawl[i]);
      this.layers[t][cls] = a;
    }
    this.pain = [new Float32Array(N * N), new Float32Array(N * N)];
    this.painVer = [0, 0];
    this.decayT = 0;
    this.addFiringPositions(w, L);
  }

  /** Rim positions on the high ground, the pass shoulders and the village edge: hard 'spot' cover candidates. */
  addFiringPositions(w, L) {
    const spots = w.coverSpots || (w.coverSpots = []);
    const add = (x, z) => { if (w.normalAt(x, z).y > 0.9 && w.groundAt(x, z) !== 2 && !L.onRamp(x, z)) spots.push(new THREE.Vector3(x, 0, z)); };
    const H = L.HEIGHTS, O = L.OUTCROP, T = L.TERRACE, V = L.VILLAGE;
    for (let a = 0; a < Math.PI * 2; a += 0.12) {
      add(H.x + Math.cos(a) * H.rx * 0.74, H.z + Math.sin(a) * H.rz * 0.74);
      if (a % 0.36 < 0.12) add(O.x + Math.cos(a) * (O.r0 - 6), O.z + Math.sin(a) * (O.r0 - 6));
      if (a % 0.24 < 0.12) add(T.x + Math.cos(a) * (T.r0 - 4), T.z + Math.sin(a) * (T.r0 - 4));
      if (a % 0.24 < 0.12) add(V.x + Math.cos(a) * (V.r0 + 6), V.z + Math.sin(a) * (V.r0 + 6));
    }
    for (const s of [-1, 1]) for (const dx of [-40, -20, 0]) add(L.torii.x + dx, L.torii.z + s * 34);
    this.spots = spots;
  }

  reset() { for (const P of this.pain) P.fill(0); this.painVer = [0, 0]; this.dirty = false; }
  /** Cost layer for this AI's class and team, and the team's learned pain (null on Easy). */
  layer(ai) {
    const t = ai.v.team, cls = ai.v.cls, k = ai.cfg.mapSense ?? 1;
    if (k <= 0) return null;
    return { arr: this.layers[t][cls] || this.layers[t].medium, pain: ai.cfg.mapLearn ? this.pain[t] : null, k, key: `m${t}${cls}${ai.cfg.mapLearn ? this.painVer[t] : ''}` };
  }

  /** Learn from the battle: hurt at (x, z) for team t, `amount` 0..10. */
  hurt(t, x, z, amount, r = 3) {
    const ix = Math.floor((x + MAP / 2) / C), iz = Math.floor((z + MAP / 2) / C), P = this.pain[t];
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const jx = ix + dx, jz = iz + dz, d2 = dx * dx + dz * dz;
      if (jx < 0 || jz < 0 || jx >= N || jz >= N || d2 > r * r) continue;
      P[jz * N + jx] = Math.min(12, P[jz * N + jx] + amount * (1 - d2 / (r * r + 1)));
    }
    this.dirty = true;
  }
  update(dt) {
    // fade the pain slowly; publish a new version (re-plan routes) at most every 6 s
    if ((this.decayT -= dt) > 0) return;
    this.decayT = 6;
    for (const P of this.pain) for (let i = 0; i < P.length; i++) if (P[i]) P[i] = P[i] < 0.05 ? 0 : P[i] * 0.94;
    if (this.dirty) { this.painVer[0]++; this.painVer[1]++; this.dirty = false; }
  }

  /** The temple approach an enemy at p is most likely using (ramp top or the south gate). */
  approach(p) {
    const tops = [[0, -50], [0, 50], [-52, -4], [52, -4]];
    let best = tops[0], bd = Infinity;
    for (const q of tops) { const d = Math.hypot(p.x - q[0], p.z - q[1]); if (d < bd) { bd = d; best = q; } }
    return new THREE.Vector3(best[0], 0, best[1]);
  }
}
