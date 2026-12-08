/**
 * Paradise Island: a tropical island in open sea. Two jungle-covered mountains fill its middle, with a low pass
 * between them where the flag stands and the road runs from beach to beach. Around the island a shallow sandy shelf
 * drops into deep water: a tank that goes under completely is lost after 20 s (see Game.updateDrowning).
 */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const ISLAND_WATER = 0;

export function islandLayout(world, { cap }) {
  const fbm = world.fbm, road = world.road;
  /** Distance to the road (no shortcut: the mountains fade smoothly up to 70 m from it). */
  const roadDist = (x, z) => {
    let best = Infinity;
    for (let i = 1; i < road.length; i += 2) { const [ax, az] = road[i]; const d = (x - ax) ** 2 + (z - az) ** 2; if (d < best) best = d; }
    return Math.sqrt(best);
  };
  // the two mountains (x, z, radius, height) and a lower spur on each, east and west of the pass
  const PEAKS = [[-165, -30, 120, 78], [170, 20, 125, 84], [-110, 120, 70, 34], [120, -130, 75, 38]];
  return {
    WATER: ISLAND_WATER,
    /** 0 deep inside the island … 1 at the waterline … more out at sea. */
    shore(x, z) {
      const a = Math.atan2(z, x);
      const k = 0.35 + 0.65 * Math.abs(Math.cos(a));     // a calmer coast behind the two bases (north and south)
      const wob = 1 + k * (0.06 * fbm(Math.cos(a) * 1.6 + 7, Math.sin(a) * 1.6 - 3, 3) + 0.035 * Math.sin(a * 5 + 1.3));
      return Math.hypot(x / 372, z / 410) / wob;
    },
    height(x, z, y) {
      const s = this.shore(x, z);
      // inland: low rolling jungle ground (the base terrain), rising gently from the beaches
      let h = 3.2 + y * 0.7 + 2.5 * smooth(0.95, 0.6, s);
      // mountains: rounded masses with ridged flanks, kept clear of the flag and the beach-to-beach road
      let m = 0;
      for (const [px, pz, r, H] of PEAKS) {
        const d = Math.hypot(x - px, z - pz) / r;
        if (d > 2.2) continue;
        const ridge = 1 - Math.abs(fbm(x * 0.018 + px, z * 0.018 + pz, 3));
        m = Math.max(m, H * Math.exp(-d * d * 1.6) * (0.72 + 0.4 * ridge));
      }
      if (m > 0.3) m *= smooth(42, 95, Math.hypot(x - cap.x, z - cap.y)) * smooth(16, 70, roadDist(x, z));
      h += m;
      // beach: down to the waterline, then a shallow sandy shelf and the drop into deep water
      const beach = smooth(0.86, 1.0, s);
      h = h * (1 - beach) + (ISLAND_WATER + 0.4) * beach;
      if (s > 1) h = ISLAND_WATER + 0.4 - 3.2 * smooth(1.0, 1.035, s) - 14 * smooth(1.03, 1.13, s);
      this.lastShore = s;
      return h;
    },
    /** Ground type: 4 dry sand on the beaches, 1 wet sand at the water's edge, 3 rock high on the peaks. */
    ground(t, y, ny) {
      if (t === 2) return t;
      if (y < ISLAND_WATER + 0.9) return 1;
      if (y < ISLAND_WATER + 2.6 && t !== 5) return 4;
      if (y > 40 && ny < 0.9) return 3;
      return t === 4 ? 0 : t;   // no dry patches inland: jungle green
    },
  };
}
