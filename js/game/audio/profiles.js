/**
 * Sound profiles derived from vehicle data, so a new tank needs no audio code: the gun sound comes from its
 * calibre and weapon type, the engine from its class, mass and nation.
 */

/** Calibre buckets (mm) that get their own rendered gun report. */
export const GUN_BUCKETS = [40, 65, 80, 95, 110, 125, 145, 170];
export const HOWITZER_BUCKETS = [115, 160, 200];
const nearest = (list, v) => list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));

export function gunProfile(spec) {
  const W = spec.weapon || {}, cal = spec.caliber || 90;
  if (spec.arty) return { key: `how${nearest(HOWITZER_BUCKETS, cal)}`, cal, type: 'howitzer', loud: 1.25 + Math.min(0.5, cal / 400), reverb: 0.55 };
  if (W.type === 'autocannon') return { key: 'ac', cal, type: 'autocannon', loud: 0.85, reverb: 0.2 };
  const b = nearest(GUN_BUCKETS, cal);
  return { key: `gun${b}`, cal, type: W.type || 'cannon', loud: 0.95 + Math.min(0.45, cal / 340), reverb: 0.24 + Math.min(0.1, cal / 1500), light: W.type === 'autoloader' && cal < 80 };
}

/**
 * Engine character: idle pitch (Hz of the firing fundamental), how far it revs, how rough (combustion noise),
 * how dark (filter), a turbine/supercharger whine, gears. Class sets the base; nations add their flavour.
 */
export function engineProfile(spec) {
  const C = {
    light: { idle: 46, rev: 2.6, rough: 0.35, dark: 1.25, whine: 0.25, gears: 5, gain: 0.8 },
    medium: { idle: 36, rev: 2.2, rough: 0.45, dark: 1.0, whine: 0.15, gears: 5, gain: 0.9 },
    heavy: { idle: 27, rev: 1.8, rough: 0.6, dark: 0.75, whine: 0.08, gears: 4, gain: 1.05 },
    td: { idle: 31, rev: 2.0, rough: 0.5, dark: 0.85, whine: 0.1, gears: 4, gain: 0.95 },
    spg: { idle: 33, rev: 1.9, rough: 0.5, dark: 0.9, whine: 0.05, gears: 4, gain: 0.85 },
  }[spec.cls] || {};
  const p = { ...C };
  const N = {
    ussr: { rough: 1.35, dark: 0.9, idle: 0.95 },        // rough, loud diesels
    usa: { rough: 0.75, dark: 1.1, whine: 1.6 },          // smoother, a supercharger whine
    germany: { dark: 0.8, idle: 0.92, rough: 1.05 },      // deep petrol V12 grumble
    france: { idle: 1.12, rev: 1.12, whine: 1.3 },        // revvy, light
    sweden: { whine: 3.2, rough: 0.7, dark: 1.15 },       // gas-turbine whine on top of a diesel
    reward: { whine: 2.4, rough: 0.6, dark: 1.2 },
  }[spec.nation] || {};
  for (const [k, v] of Object.entries(N)) p[k] *= v;
  p.idle *= Math.pow(50 / (spec.mass || 50), 0.15);     // heavier vehicles a little deeper
  return p;
}
