/**
 * Tier X line-up: four nations x four classes, plus the Strider reward tank.
 * Final stats = class baseline x nation modifiers (+ the nation's hull/turret shape, which changes how armour
 * actually behaves because hits are resolved against the real plate geometry).
 * All vehicle names are original.
 */
const D2R = Math.PI / 180;
const clone = (o) => JSON.parse(JSON.stringify(o));

/**
 * Gun calibre from damage per shot: damage grows with the shell's mass, roughly calibre squared
 * (dmg ~ 0.028 x calibre^2: 80 mm ~ 180, 115 mm ~ 370, 130 mm ~ 470, 145 mm ~ 600, 170 mm ~ 800). Rounded to 5 mm.
 */
export const caliberFor = (dmg) => Math.round(Math.sqrt(dmg / 0.028) / 5) * 5;

/** Everything that follows from the calibre: barrel size, HE blast, overmatch, recoil and blast effects. */
function applyCaliber(s, classDims) {
  const cal = s.calFixed || caliberFor(s.ammo.AP.dmg), classCal = caliberFor(CLASSES[s.cls]?.ammo.AP.dmg ?? s.ammo.AP.dmg);
  s.caliber = cal;
  s.dims.gunR = +(cal / 1000 * 0.95).toFixed(3);                                         // barrel outer radius ~ bore
  s.dims.gunLen = +(classDims.gunLen * (cal / classCal) ** 0.5).toFixed(2);              // bigger guns are longer too
  for (const a of Object.values(s.ammo)) a.cal = cal;
  const heCal = caliberFor(s.ammo.AP.dmg);                                               // a named calibre (calFixed) leaves HE as before
  s.ammo.HE.pen = Math.round(heCal * 0.5);                                               // HE penetration ~ half the calibre
  s.ammo.HE.splash = +(3 + heCal / 28).toFixed(1);
  s.blast = +Math.min(1.7, Math.max(0.6, (cal / 115) ** 0.9)).toFixed(2);               // muzzle flash, smoke, recoil, shake
}

/**
 * Weapon type. Every gun is a cannon by default (one shell, then spec.reload). Magazine weapons keep the
 * same shells, hit resolution and effects; only the firing cycle differs, all from this data:
 *   autoloader  { mag, intra, reload }   shells in the magazine, s between them, s to refill once empty
 *   autocannon  { mag, rpm, reload, barrels }  hold to fire; a stream of small projectiles, then a reload
 * spec.reload stays "time to the next full volley" so older code (AI, garage) keeps working.
 */
function applyWeapon(s, w) {
  if (!w || w.type === 'cannon') { s.weapon = { type: 'cannon', mag: 1, reload: s.reload }; return; }
  const W = (s.weapon = { ...w });
  if (w.pen) s.ammo.AP.pen = w.pen;
  if (s.ammo.SP) s.ammo.SP.pen = Math.round(s.ammo.AP.pen * 1.25);
  if (W.type === 'autocannon') {
    W.intra = 60 / W.rpm;
    for (const a of Object.values(s.ammo)) a.speed = Math.round(a.speed * (w.speed || 1));
    s.ammo.HE.dmg = w.heDmg; s.ammo.HE.splash = w.heSplash;
    s.ammo.SP.count = w.spCount;
    if (w.gunLen) s.dims.gunLen = w.gunLen;
    s.blast = 0.35;
    s.bloom = (s.bloom || 1) * 0.55;          // per-round bloom (see Vehicle.fire): the stream walks, it doesn't jump
  }
  s.reload = W.reload;
  // damage over a full cycle: the magazine fired at the intra-clip rate, then the magazine reload
  W.cycle = (W.mag - 1) * W.intra + W.reload;
  W.burst = W.mag * s.ammo.AP.dmg;
  W.dpm = Math.round((W.burst * 60) / W.cycle);
}

// ---------------------------------------------------------------- class baselines
export const CLASSES = {
  light: {
    label: 'Light tank', role: 'Scout', hp: 800, mass: 34,
    dims: { L: 5.6, W: 2.95, H: 1.3, trackW: 0.5, wheelR: 0.3, wheels: 5, ufp: 34, tl: 2.3, tw: 2.0, th: 0.62, tx: -0.2, gunLen: 3.7, gunR: 0.068 },
    armor: { ufp: 40, lfp: 30, belly: 15, roof: 15, rear: 20, side: 25, track: 15, tfront: 50, tside: 30, trear: 20, troof: 15, mantlet: 60 },
    maxF: 20, maxR: 9, accel: 6.2, turn: 4.4, yaw: 1.25, view: 445, camo: 0.45, camoMove: 1.0, turretSpeed: 1.3, elevSpeed: 0.6, elevUp: 0.36,
    reload: 3.2, aimTime: 1.4, disp: 0.4, bloom: 1,
    ammo: { AP: { dmg: 170, pen: 160, speed: 300 }, HE: { dmg: 240, pen: 40, speed: 220, splash: 5 } },
  },
  medium: {
    label: 'Medium tank', role: 'Flex', hp: 1200, mass: 46,
    dims: { L: 6.5, W: 3.3, H: 1.55, trackW: 0.56, wheelR: 0.38, wheels: 5, ufp: 27, tl: 2.9, tw: 2.4, th: 0.8, tx: 0, gunLen: 4.6, gunR: 0.088 },
    armor: { ufp: 100, lfp: 60, belly: 20, roof: 22, rear: 35, side: 50, track: 20, tfront: 170, tside: 85, trear: 45, troof: 25, mantlet: 170 },
    maxF: 16, maxR: 7, accel: 4.4, turn: 3.6, yaw: 0.92, view: 390, camo: 0.3, camoMove: 0.75, turretSpeed: 0.85, elevSpeed: 0.45, elevUp: 0.33,
    reload: 5, aimTime: 2, disp: 0.34, bloom: 1,
    ammo: { AP: { dmg: 260, pen: 220, speed: 310 }, HE: { dmg: 350, pen: 50, speed: 220, splash: 6.5 } },
  },
  heavy: {
    label: 'Heavy tank', role: 'Frontline', hp: 1750, mass: 68,
    dims: { L: 7.3, W: 3.65, H: 1.85, trackW: 0.66, wheelR: 0.4, wheels: 6, ufp: 34, tl: 3.3, tw: 2.9, th: 1.0, tx: -0.1, gunLen: 5.2, gunR: 0.12 },
    armor: { ufp: 160, lfp: 90, belly: 25, roof: 30, rear: 60, side: 90, track: 30, tfront: 250, tside: 150, trear: 80, troof: 40, mantlet: 260 },
    maxF: 11, maxR: 5, accel: 2.8, turn: 2.8, yaw: 0.62, view: 340, camo: 0.12, camoMove: 0.5, turretSpeed: 0.6, elevSpeed: 0.35, elevUp: 0.3,
    reload: 7, aimTime: 2.4, disp: 0.38, bloom: 1,
    ammo: { AP: { dmg: 380, pen: 250, speed: 290 }, HE: { dmg: 500, pen: 65, speed: 210, splash: 8 } },
  },
  td: {
    label: 'Tank destroyer', role: 'Sniper', hp: 1300, mass: 55,
    dims: { L: 7.0, W: 3.5, H: 1.35, trackW: 0.6, wheelR: 0.36, wheels: 6, ufp: 26, tl: 3.4, tw: 3.0, th: 0.9, tx: 0.55, gunLen: 6.2, gunR: 0.11 },
    armor: { ufp: 200, lfp: 80, belly: 20, roof: 25, rear: 30, side: 55, track: 25, tfront: 240, tside: 70, trear: 35, troof: 25, mantlet: 270 },
    maxF: 13, maxR: 6, accel: 3.4, turn: 3, yaw: 0.7, view: 370, camo: 0.5, camoMove: 0.55, fireCamo: 0.55, turretSpeed: 0.55, elevSpeed: 0.4, elevUp: 0.3, traverse: 0.21,
    reload: 7.5, aimTime: 1.5, disp: 0.24, bloom: 1,
    ammo: { AP: { dmg: 460, pen: 300, speed: 380 }, HE: { dmg: 580, pen: 70, speed: 250, splash: 8.5 } },
  },
};
export const CLASS_KEYS = ['light', 'medium', 'heavy', 'td'];

/**
 * Artillery (self-propelled guns): a separate class, built from its own table below rather than from
 * the tank baselines. Baseline: fragile (HP ~25% under a light tank, 8-35 mm plates everywhere), slow to
 * aim, poor view, and firing gives the position away.
 */
CLASSES.spg = {
  label: 'Artillery', role: 'Indirect fire', hp: 620, mass: 40,
  dims: { L: 6.6, W: 3.2, H: 1.3, trackW: 0.52, wheelR: 0.34, wheels: 6, ufp: 30, tl: 2.9, tw: 2.6, th: 1.1, tx: -1.2, gunLen: 4.6, gunR: 0.12 },
  armor: { ufp: 30, lfp: 20, belly: 10, roof: 10, rear: 12, side: 15, track: 10, tfront: 25, tside: 14, trear: 12, troof: 8, mantlet: 30 },
  maxF: 15, maxR: 6, accel: 3.6, turn: 3.2, yaw: 0.8, view: 330, camo: 0.32, camoMove: 0.4, fireCamo: 0.2, turretSpeed: 0.5, elevSpeed: 0.35, elevUp: 1.2,
  reload: 18, aimTime: 4, disp: 1.4, bloom: 1.3,
  ammo: { AP: { dmg: 600, pen: 75, speed: 165 } },
};
export const ARTY_KEY = 'spg';
/**
 * Artillery game-scale gravity (m/s²), the same for all four guns: ~16x real. At a fixed elevation the flight
 * time goes as 1/sqrt(g), so this keeps every arc's shape and range while shells land in ~0.7-3.4 s.
 */
export const ARTY_G = 156;
/**
 * Per-nation artillery. angle: the gun's firing elevation; the fire control picks the propellant charge
 * (muzzle velocity, up to vmax) that lands the shell on the aim point at that angle, so the arc shape is
 * the nation's identity and vmax sets the range. disp: accuracy circle radius in m per 100 m of range.
 * splash: blast radius (m); direct hits use the normal HE penetration rules.
 */
const ARTY = {
  germany: { name: 'Donner', blurb: 'Balanced: average in everything, the easiest to play.', cal: 150, dmg: 600, splash: 9, reload: 18, angle: 40, vmax: 330, aimTime: 4, disp: 1.4, shells: 30, hp: 620,
    traverse: 15, maxF: 15, elev: [-3, 65], shape: { turret: 'casemate', tx: -1.75, th: 1.35, tl: 3.9, tw: 3.1, gunLen: 5.0,
      // its own model (js/game/models/donner.js): the heavy chassis with a tall closed casemate and a cradled howitzer
      dims: { model: 'donner', skirts: false, L: 7.6, W: 3.4, H: 1.5, trackW: 0.66, wheelR: 0.34, wheels: 7 } } },
  ussr: { name: 'Zarnitsa', blurb: 'Rapid fire on a flat, fast trajectory: needs clear firing lanes, cannot lob over tall cover.', cal: 122, dmg: 420, splash: 6.5, reload: 10.5, angle: 15, vmax: 470, aimTime: 3.2, disp: 1.2, shells: 40, hp: 600,
    traverse: 10, maxF: 16.7, elev: [-4, 40], shape: { turret: 'casemate', tx: -1.85, th: 1.34, tl: 3.9, tw: 2.9, gunLen: 6.2,
      // its own model (js/game/models/zarnitsa.js): the Molot's chassis with a long casemate, the gun high in a bay
      dims: { model: 'zarnitsa', skirts: false, L: 7.6, W: 3.4, H: 1.22, trackW: 0.6, wheelR: 0.32, wheels: 8, gunH: 0.7, gunX: -0.75 } } },
  france: { name: 'Orage', blurb: 'Three-shell autoloader in a fully rotating turret: a burst, then a long magazine reload.', cal: 105, dmg: 420, splash: 9, reload: 26, intra: 3.5, mag: 3, angle: 40, vmax: 310, aimTime: 3.4, disp: 1.3, shells: 24, hp: 580,
    maxF: 16.7, elev: [-5, 65], shape: { turret: 'spgfr', tx: -0.75, th: 0.95, tl: 3.3, tw: 2.5, gunLen: 4.3 } },
  usa: { name: 'Avalanche', blurb: 'The biggest gun: the highest damage and blast of all, a high arc, but a 30 s reload and slow tracks.', cal: 203, dmg: 1000, splash: 13, reload: 30, angle: 55, vmax: 330, aimTime: 5, disp: 1.6, shells: 16, hp: 680,
    traverse: 20, maxF: 11.7, elev: [-3, 70], shape: { turret: 'casemate', open: true, tx: -1.93, th: 0.85, tl: 3.4, tw: 3.25, gunLen: 6.5, L: 1.12, W: 1.06,
      // its own model (js/game/models/avalanche.js): open compartment over the rear, the gun high on a trunnion mount
      dims: { model: 'avalanche', skirts: false, H: 1.2, trackW: 0.52, wheelR: 0.3, wheels: 8, gunH: 1.3, gunX: -1.14 } } },
};
function artillery(nk) {
  const A = ARTY[nk], N = NATIONS[nk], C = CLASSES.spg, s = clone(C), D2 = Math.PI / 180;
  Object.assign(s, { key: `${nk}_spg`, cls: 'spg', nation: nk, name: A.name, label: `${N.name} · Artillery`, hp: A.hp, reload: A.reload, aimTime: A.aimTime, disp: A.disp, maxF: A.maxF });
  if (A.traverse) s.traverse = A.traverse * D2; else s.turretSpeed = 0.6;
  s.elev = [A.elev[0] * D2, A.elev[1] * D2];
  s.mass = Math.round(C.mass * (nk === 'usa' ? 1.35 : nk === 'germany' ? 1 : 0.92));
  if (nk === 'usa') { s.accel *= 0.75; s.yaw *= 0.8; s.armor.ufp = 35; }
  // Zarnitsa's long shallow glacis and steep short lower plate (js/game/models/zarnitsa.js): same effective thickness
  if (nk === 'ussr') { s.armor.ufp = Math.round(s.armor.ufp * 0.62); s.armor.lfp = Math.round(s.armor.lfp * 1.36); }
  // Avalanche's flat glacis and short lower plate, its vertical side plates (js/game/models/avalanche.js): same effective thickness
  if (nk === 'usa') { s.armor.ufp = Math.round(s.armor.ufp * 0.69); s.armor.lfp = Math.round(s.armor.lfp * 1.15); s.armor.side = Math.round(s.armor.side * 0.93); }
  const he = { dmg: A.dmg, pen: Math.round(A.cal * 0.5), speed: A.vmax, splash: A.splash, kind: 'he', label: 'HE', cal: A.cal };
  s.ammo = { AP: he };                                  // one round type: the artillery HE shell (key 1)
  s.arty = { angle: A.angle * D2, vmax: A.vmax, g: ARTY_G, splash: A.splash, shells: A.shells, minRange: 45, blurb: A.blurb };
  s.arty.maxRange = Math.round((A.vmax * A.vmax * Math.sin(2 * s.arty.angle)) / ARTY_G);
  s.caliber = A.cal;
  const sh = A.shape;
  Object.assign(s.dims, { turret: sh.turret, open: !!sh.open, tx: sh.tx, th: sh.th, tl: sh.tl, tw: sh.tw, gunLen: sh.gunLen, pike: false, spg: nk });
  if (sh.L) s.dims.L *= sh.L;
  if (sh.W) s.dims.W *= sh.W;
  if (sh.dims) Object.assign(s.dims, sh.dims);
  s.dims.gunR = +(A.cal / 1000 * 0.95).toFixed(3);
  s.blast = +Math.min(2.2, (A.cal / 115) ** 0.9).toFixed(2);
  s.camoScheme = N.camo; s.paper = N.paper;
  applyWeapon(s, A.mag ? { type: 'autoloader', mag: A.mag, intra: A.intra, reload: A.reload } : null);
  return s;
}

// ---------------------------------------------------------------- nations
export const NATIONS = {
  ussr: {
    paper: { body: '#8f5560', track: '#4d4846' },
    name: 'USSR', style: 'Brawler', color: '#d2402f',
    blurb: 'Thick sloped armour and big damage per shot. Inaccurate guns, poor gun depression, shorter view range.',
    names: { light: 'Strizh', medium: 'Volkov', heavy: 'Kolos', td: 'Molot' },
    depression: { light: 6, medium: 5, heavy: 5, td: 5 },
    mods: { view: 0.96, disp: 1.1, aimTime: 1.08, bloom: 1.12, dmg: 1.18, dmgBig: 1.22, dpm: 0.97, pen: 1, speed: 0.95, camo: 1.1, hp: 1 },
    armor: { ufp: 1.2, lfp: 1.2, tfront: 1.1, mantlet: 1.1, tside: 1.05 },
    mobility: { medium: { maxF: 1.06, yaw: 1.08, accel: 1.05 } },
    massMul: 0.95,
    special: { key: 'SP', label: 'HESH', kind: 'hesh', dmg: 1.3, pen: 0.55, speed: 0.85, splash: 3.5, count: 8, hint: 'Squash head: huge damage on thin plates' },
    shape: { turret: 'dome', pike: true, ufp: 20, td: { turret: 'casemate', tx: -1.0 }, dims: { H: 0.9, th: 0.82, tw: 1.06 } },
    camo: { pattern: 'soviet', valley: ['#4a5a30', '#3b4826', '#57673a'], desert: ['#b9a273', '#8f7a52', '#c9b386'], snow: ['#e4e8e9', '#4a5a30', '#cfd5d6'] },
    perClass: {
      // Strizh: its own model (js/game/models/strizh.js): long low hull on seven road wheels, low wide faceted turret set back
      light(s) {
        Object.assign(s.dims, { model: 'strizh', turret: 'strizh', pike: false, skirts: false, wheels: 7, wheelR: 0.28, trackW: 0.52, tl: 2.5, tw: 1.95, th: 0.5, tx: -0.41, gunH: 0.55 });
        // the long shallow glacis, the tall steep lower plate, the wedge turret front and the vertical side plates:
        // plates rescaled for the same effective thickness as the old shapes
        Object.assign(s.armor, { ufp: Math.round(s.armor.ufp * 0.81), lfp: Math.round(s.armor.lfp * 1.68), tfront: Math.round(s.armor.tfront * 0.78), side: Math.round(s.armor.side * 0.86) });
      },
      // Volkov: its own model (js/game/models/volkov.js): low hull with thin skirts over six road wheels, wide faceted dome
      medium(s) {
        Object.assign(s.dims, { model: 'volkov', turret: 'volkov', pike: false, skirts: false, H: 1.4, wheels: 6, tl: 3.0, tw: 2.7, th: 0.74 });
        // the dome's hit plates now lean with it (front 50°, sides 42°, rear 38°; they were vertical) and the hull lost
        // its pike nose: same effective thickness
        Object.assign(s.armor, { tfront: Math.round(s.armor.tfront * 0.65), tside: Math.round(s.armor.tside * 0.74), trear: Math.round(s.armor.trear * 0.79),
          ufp: Math.round(s.armor.ufp * 1.05), lfp: Math.round(s.armor.lfp * 1.05) });
      },
      // Kolos: its own model (js/game/models/kolos.js): long pike-nosed hull on seven road wheels, long low cast turret
      heavy(s) {
        Object.assign(s.dims, { model: 'kolos', turret: 'kolos', skirts: false, L: 7.8, wheels: 7, tl: 3.75, tw: 2.7, th: 0.8 });
        // the turret's hit plates lean with the low, flat casting and the hull's wide upper sides slope in about 55°:
        // thinner plates for the same effective thickness as the old box shapes. The pike nose and glacis are unchanged.
        Object.assign(s.armor, { tfront: Math.round(s.armor.tfront * 0.74), tside: Math.round(s.armor.tside * 0.82), trear: Math.round(s.armor.trear * 0.88), side: Math.round(s.armor.side * 0.77) });
      },
      // Molot: its own model (js/game/models/molot.js): pike-nosed heavy chassis on seven road wheels, casemate set back
      td(s) {
        Object.assign(s.dims, { model: 'molot', skirts: false, pike: false, L: 7.4, W: 3.5, H: 1.39, trackW: 0.62, wheelR: 0.36, wheels: 7, tl: 3.1, tw: 2.8, th: 1.05, tx: -0.68 });
        // the new slopes (glacis 18° from horizontal with a pike, a steep short lower plate, casemate front ~40°, sides
        // leaning in): plates rescaled for the same effective thickness as the old box shapes
        Object.assign(s.armor, { ufp: Math.round(s.armor.ufp * 0.9), lfp: Math.round(s.armor.lfp * 1.53), tfront: Math.round(s.armor.tfront * 0.835), side: Math.round(s.armor.side * 0.965), tside: Math.round(s.armor.tside * 0.96) });
      },
    },
  },
  usa: {
    paper: { body: '#5f8783', track: '#6b604f' },
    name: 'USA', style: 'Hull-down', color: '#3f7bd6',
    blurb: 'Rock-solid turrets, the best gun depression and damage per minute. Thinner hulls, tall silhouettes.',
    names: { light: 'Pathfinder', medium: 'Liberty', heavy: 'Goliath', td: 'Longbow' },
    depression: { light: 10, medium: 10, heavy: 9, td: 10 },
    mods: { view: 1, disp: 1, dispHeavy: 0.95, aimTime: 1, bloom: 1, dmg: 1, dpm: 1.1, pen: 1, speed: 1, camo: 0.95, hp: 1.04 },
    armor: { tfront: 1.35, mantlet: 1.35, tside: 1.1, ufp: 0.85, lfp: 0.75 },
    mobility: { all: { maxF: 1.03 } },
    massMul: 1.02,
    special: { key: 'SP', label: 'HEAT', kind: 'heat', dmg: 1, pen: 1.3, speed: 0.8, count: 10, hint: 'Shaped charge: high penetration, stopped by spaced armour' },
    shape: { turret: 'cast', pike: false, ufp: 30, td: { turret: 'cast' }, dims: { H: 1.05, th: 1.08, L: 1.04, tl: 1.05 } },
    camo: { pattern: 'bands', valley: ['#5b5c3a', '#2b2b23', '#6f5b3d'], desert: ['#c4a87b', '#6f5b3d', '#2b2b23'], snow: ['#e0e4e5', '#5b5c3a', '#2b2b23'] },
    perClass: {
      // Liberty: its own model (js/game/models/liberty.js): rounded cast hull and turret, wide fenders, six road wheels
      // Longbow: its own model (js/game/models/longbow.js): the Goliath's hull family, a big angular turret set well back
      td(s) {
        Object.assign(s.dims, { model: 'longbow', turret: 'longbow', skirts: false, H: 1.45, wheels: 6, wheelR: 0.37, tl: 3.0, tw: 2.45, th: 0.88, tx: -0.75 });
        // the long glacis at about 20° from horizontal, a shorter, steeper lower plate, the turret's sloped front:
        // plates rescaled for the same effective thickness as the old shapes
        Object.assign(s.armor, { ufp: Math.round(s.armor.ufp * 0.654), lfp: 98 /* the 80 mm floor x 1.23 */, tfront: Math.round(s.armor.tfront * 0.816), side: Math.round(s.armor.side * 0.93) });
      },
      // Goliath: its own model (js/game/models/goliath.js): long low hull on six big road wheels, big rounded turret set back
      heavy(s) {
        Object.assign(s.dims, { model: 'goliath', turret: 'goliath', skirts: false, H: 1.5, wheels: 6, wheelR: 0.4, tl: 3.25, tw: 2.5, th: 0.95, tx: -0.8 });
        // the long glacis now lies at about 19° from horizontal and the turret casting rolls back from the ring:
        // thinner plates for the same effective thickness as the old shapes
        Object.assign(s.armor, { ufp: Math.round(s.armor.ufp * 0.68), tfront: Math.round(s.armor.tfront * 0.85), tside: Math.round(s.armor.tside * 0.92), side: Math.round(s.armor.side * 0.91) });
      },
      medium(s) {
        Object.assign(s.dims, { model: 'liberty', turret: 'liberty', skirts: false, H: 1.42, W: 3.4, wheels: 6, wheelR: 0.36, tl: 3.15, tw: 2.45, th: 0.8, tx: -0.4 });
        // the rounded cast nose and the turret casting rolling back from the ring: thinner plates for the same
        // effective thickness as the old shapes
        Object.assign(s.armor, { ufp: Math.round(s.armor.ufp * 0.8), lfp: Math.round(s.armor.lfp * 0.85), tfront: Math.round(s.armor.tfront * 0.73), tside: Math.round(s.armor.tside * 0.91), side: Math.round(s.armor.side * 0.93) });
      },
    },
  },
  germany: {
    paper: { body: '#bf9a5c', track: '#514c46' },
    name: 'Germany', style: 'Sniper', color: '#c9c9c9',
    blurb: 'The most accurate guns, high penetration and fast shells, good view range. Big, boxy, slower heavies.',
    names: { light: 'Habicht', medium: 'Greif', heavy: 'Bollwerk', td: 'Speer' },
    // big-calibre heavy and tank destroyer: huge damage per shot, long reloads, thick fronts, slow
    alpha: { heavy: 600, td: 800 },
    depression: { light: 8, medium: 8, heavy: 7, td: 8 },
    mods: { view: 1.03, disp: 0.9, dispHeavy: 1.02, aimTime: 0.94, bloom: 0.92, dmg: 0.95, dpm: 0.97, pen: 1.07, speed: 1.15, camo: 1, camoHeavy: 0.92, camoTD: 1.1, hp: 1, hpHeavy: 1.08 },
    armor: { light: 0.9, medium: 0.85, heavy: { ufp: 1.28 * 1.2, lfp: 1.2, side: 1.25, rear: 1.15, tfront: 1.18 * 1.2, tside: 1.22, trear: 1.15, mantlet: 1.15 * 1.2 },
      td: { ufp: 1.3, lfp: 1.15, tfront: 1.3, mantlet: 1.25, side: 1.1 } },
    mobility: { heavy: { maxF: 0.85, accel: 0.85, yaw: 0.85, turretSpeed: 0.85 }, td: { maxF: 0.85, accel: 0.85, yaw: 0.85, turretSpeed: 0.8 } },
    massMul: 1, massHeavy: 1.3, massTD: 1.3,
    special: { key: 'SP', label: 'APCR', kind: 'apcr', dmg: 1, pen: 1.22, speed: 1.3, count: 10, hint: 'Sub-calibre: very fast, high penetration, loses some over distance' },
    shape: { turret: 'slab', pike: false, ufp: 35, ufpHeavy: 62, td: { turret: 'casemate', tx: 0.7 }, dims: {}, heavyDims: { L: 1.12, W: 1.08, H: 1.15, th: 1.15, tl: 1.1, tw: 1.06, wheelR: 1.1 } },
    camo: { pattern: 'ambush', valley: ['#b09a60', '#4c5835', '#6b4a32'], desert: ['#cbb27c', '#8e7046', '#6d5c3c'], snow: ['#e2e5e5', '#8a8f8f', '#b09a60'] },
    perClass: {
      // Habicht: its own model (js/game/models/habicht.js): faceted sloped turret, five big road wheels, no skirts
      light(s) {
        Object.assign(s.dims, { model: 'habicht', turret: 'habicht', skirts: false, H: 1.45, wheelR: 0.4, wheels: 5, tl: 2.8, tw: 2.2, th: 0.76, tx: -0.05 });
        // lofted hull: beak glacis at 62° from vertical (was 55°), steeper turret sides: same effective thickness
        s.armor.ufp = Math.round(s.armor.ufp * 0.82);
        s.armor.tside = Math.round(s.armor.tside * 0.95);
      },
      // Greif: its own model (js/game/models/greif.js): long hull on seven road wheels, wedge turret, thermal-sleeve gun
      // Bollwerk: its own model (js/game/models/bollwerk.js): Maus-sized super-heavy, armoured skirts, box turret
      heavy(s) {
        Object.assign(s.dims, { model: 'bollwerk', turret: 'bollwerk', skirts: false, L: 9.2, W: 4.0, H: 2.0, trackW: 0.78, wheelR: 0.36, wheels: 10, tl: 4.1, tw: 2.95, th: 1.2, tx: -0.85 });
        // its glacis lies back much further (52° from vertical, was 28°): thinner plate, same effective thickness
        s.armor.ufp = Math.round(s.armor.ufp * 0.72);
        s.armor.lfp = 120;
      },
      // Speer: its own model (js/game/models/speer.js): heavy chassis, tall sloped casemate to the rear, pot mantlet
      td(s) {
        Object.assign(s.dims, { model: 'speer', skirts: false, L: 8.4, W: 3.6, H: 1.6, trackW: 0.72, wheelR: 0.36, wheels: 7, tl: 4.6, tw: 3.4, th: 1.3, tx: -1.6 });
        // glacis at 60° from vertical (was 55°), casemate front at 26° (was vertical): same effective thickness
        s.armor.ufp = Math.round(s.armor.ufp * 0.87);
        s.armor.tfront = Math.round(s.armor.tfront * 0.9);
        s.armor.lfp = 140;
      },
      medium(s) {
        Object.assign(s.dims, { model: 'greif', turret: 'greif', skirts: false, L: 6.9, wheelR: 0.36, wheels: 7, tl: 3.2, tw: 2.5, th: 0.82, tx: -0.25 });
        // lofted hull: glacis at 60° from vertical (was 55°), steeper wedge turret: same effective thickness
        s.armor.ufp = Math.round(s.armor.ufp * 0.87);
        s.armor.tfront = Math.round(s.armor.tfront * 0.93);
        s.armor.tside = Math.round(s.armor.tside * 0.93);
      },
    },
  },
  france: {
    paper: { body: '#dcb21e', track: '#4f4a40' },
    name: 'France', style: 'Burst', color: '#e8c840',
    blurb: 'Autoloaders: a magazine of shells fired in a quick burst, then a long reload. Fast, thinly armoured, good gun depression. The light tank carries a rapid-fire autocannon.',
    names: { light: 'Éclair', medium: 'Bourrasque', heavy: 'Colosse', td: 'Faucheur' },
    // damage per shot is set by the weapon (magazine guns trade sustained damage for burst)
    alpha: { light: 30, medium: 240, heavy: 360, td: 420 },
    depression: { light: 9, medium: 9, heavy: 8, td: 10 },
    mods: { view: 1.02, disp: 1.04, aimTime: 1, bloom: 1, dmg: 1, dpm: 1, pen: 1, speed: 1.05, camo: 1.05, hp: 0.95 },
    armor: { light: 0.7, medium: 0.76, heavy: { ufp: 0.82, lfp: 0.75, side: 0.7, rear: 0.75, tfront: 0.8, tside: 0.75, trear: 0.75, mantlet: 0.85 },
      td: { ufp: 1.05, lfp: 0.8, tfront: 1.05, mantlet: 1, side: 0.75, rear: 0.8 } },
    mobility: { all: { maxF: 1.08, accel: 1.1 }, light: { maxF: 1.06, yaw: 1.1, turretSpeed: 1.25 }, heavy: { maxF: 1.15, accel: 1.15, yaw: 1.1 } },
    massMul: 0.82,
    special: { key: 'SP', label: 'APDS', kind: 'apcr', dmg: 1, pen: 1.25, speed: 1.35, count: 9, hint: 'Discarding sabot: very fast, high penetration, loses some over distance' },
    shape: { turret: 'osc', pike: false, pikeHeavy: true, ufp: 24, td: { turret: 'casemate', tx: -1.35 }, dims: { H: 0.92, th: 0.9 },
      lightDims: { L: 0.94, H: 0.9, tl: 0.95 }, heavyDims: { L: 1.06, tl: 1.12, tw: 1.02 } },
    camo: { pattern: 'bands', valley: ['#d4b843', '#4c5835', '#7a5a34'], desert: ['#d9c27a', '#9a7a48', '#6d5c3c'], snow: ['#e6e8e6', '#d4b843', '#8a8f8f'] },
    /**
     * Magazine weapons, configured per class (see Vehicle.fire): cannon (default) | autoloader | autocannon.
     * autoloader: mag shells, intra s between shells, reload s to refill the empty magazine.
     * autocannon: hold the trigger; mag rounds at rpm, each round a real projectile; barrels alternate.
     */
    weapon: {
      light: { type: 'autocannon', mag: 36, rpm: 300, reload: 15, barrels: 2, pen: 75, heDmg: 42, heSplash: 1.6, speed: 1.15, spCount: 72, gunLen: 3.1 },
      medium: { type: 'autoloader', mag: 3, intra: 2.5, reload: 10, pen: 230 },
      heavy: { type: 'autoloader', mag: 4, intra: 3, reload: 20, pen: 250 },
      td: { type: 'autoloader', mag: 3, intra: 3.5, reload: 17, pen: 290 },
    },
    perClass: {
      light(s) {
        // its own model (js/game/models/eclair.js): a compact hull on five road wheels, an angular oscillating turret set
        // back from the middle with a box mantlet carrying the twin autocannons side by side at the same height
        Object.assign(s.dims, { model: 'eclair', pike: false, skirts: false, L: 5.3, W: 2.95, H: 1.1, wheels: 5, wheelsExact: true, wheelR: 0.29, tl: 2.45, tw: 1.85, th: 0.72, tx: -0.45, gunH: 0.5 });
        // values rescaled for the Éclair's shapes so the effective armour is what the old model had (glacis 69, lower
        // plate 51, turret front 41, side 18, turret side 22)
        Object.assign(s.armor, { ufp: 27, lfp: 38, side: 17, tfront: 31, tside: 22 });
      },
      medium(s) {
        // its own model (js/game/models/bourrasque.js): a long hull on four big road wheels, an oscillating turret set well
        // back with the autoloader's magazines on the bustle sides; the turret turns about its middle (tx)
        Object.assign(s.dims, { model: 'bourrasque', skirts: false, H: 1.33, wheels: 4, wheelsExact: true, wheelR: 0.38, tl: 3.24, tw: 2.1, th: 0.7, tx: -0.63, gunH: 0.7 });
        // values rescaled for the Bourrasque's shapes so the effective armour is what the old model had (glacis 187,
        // lower plate 140, turret front 155, side 38, turret side 67); the glacis is kept at 22° so it stays thick
        // enough not to be overmatched
        Object.assign(s.armor, { ufp: 67, lfp: 101, side: 35, tfront: 98 });
      },
      heavy(s) {
        // its own model (js/game/models/colosse.js): a long hull on five road wheels, a big oscillating turret with a long
        // sloped nose, autoloader boxes on the bustle sides and a rail cage behind; the turret turns about its middle (tx)
        Object.assign(s.dims, { model: 'colosse', pike: false, skirts: false, H: 1.57, wheels: 5, wheelsExact: true, wheelR: 0.36, tl: 3.02, tw: 2.3, th: 1.15, tx: -0.56, gunH: 0.46 });
        // values rescaled for the Colosse's shapes so the effective armour is what the old model had (glacis 325, lower plate
        // 154, turret front 283 averaged over the old front and cheeks, side 63, turret side 116)
        Object.assign(s.armor, { ufp: 115, lfp: 116, side: 60, tfront: 184 });
      },
      td(s) {
        // its own model (js/game/models/faucheur.js): a long low hull on six road wheels, a big casemate over the rear
        // two thirds whose front plate carries straight on from the nose plate, the gun in a raised box mantlet low in it
        Object.assign(s.dims, { model: 'faucheur', skirts: false, L: 7, W: 3.5, H: 1.18, wheels: 6, wheelsExact: true, wheelR: 0.33, tl: 6.086, tw: 2.95, th: 0.88, tx: -0.157, gunH: 0.58, gunX: -0.75 });
        // values rescaled for the Faucheur's shapes so the effective armour is what the old model had (nose plate 516,
        // lower plate 162, casemate front 295, side 41, casemate side 70); the mantlet is unchanged
        Object.assign(s.armor, { ufp: 238, lfp: 134, side: 40, tfront: 131, tside: 65 });
      },
    },
  },
};
NATIONS.sweden = {
  paper: { body: '#8fc06a', track: '#454a3e' },
  name: 'Sweden', style: 'Posture', color: '#9be070',
  blurb: 'Hydropneumatic suspension: the medium and heavy kneel and tilt automatically below 15 km/h for the best gun depression; the tank destroyer has a hull-fixed gun aimed by its suspension and a Siege mode (X): out of siege its hull is locked level and the gun is inaccurate. Thin but extremely sloped armour. The light tank carries a 10-shell autoloader, the heavy a 3-shell autoloader.',
  names: { light: 'Sparv', medium: 'Varg', heavy: 'Fjäll', td: 'Udd' },
  alpha: { light: 110, medium: 250, heavy: 420, td: 350 },
  // gun depression of the gun itself; the suspension adds more (see hydro below)
  depression: { light: 10, medium: 8, heavy: 7, td: 0 },
  // average guns; only the tank destroyer is the most accurate in the game
  mods: { view: 1, disp: 1, aimTime: 1, bloom: 1, dmg: 1, dpm: 1, pen: 1.03, speed: 1.05, camo: 1.05, hp: 0.95 },
  armor: { light: 0.8, heavy: { ufp: 0.95, lfp: 0.8, side: 0.85, rear: 0.85, tfront: 1.1, tside: 0.9, mantlet: 1.05 } },
  mobility: { light: { maxF: 1.04, turretSpeed: 1.1 }, heavy: { maxF: 0.97 }, td: { maxF: 1.1, accel: 1.1 } },
  massMul: 0.9,
  special: { key: 'SP', label: 'APFSDS', kind: 'apcr', dmg: 1, pen: 1.26, speed: 1.4, count: 8, hint: 'Fin-stabilised dart: the fastest shell, high penetration, loses some over distance' },
  shape: { turret: 'swe', pike: false, ufp: 26, td: { turret: 'casemate' }, dims: { H: 0.92 } },
  camo: { pattern: 'bands', valley: ['#8fc06a', '#5e8445', '#454a3e'], desert: ['#8fc06a', '#5e8445', '#454a3e'], snow: ['#8fc06a', '#5e8445', '#454a3e'] },
  weapon: {
    // sequential autoloader: hold the trigger for one shell a second, release to stop
    light: { type: 'autoloader', mag: 10, intra: 1, reload: 15, pen: 150, hold: true },
    // three-shell autoloader in the bustle: 3 x 420 in 6 s, then 19 s to refill (about the cannon's old damage per minute)
    heavy: { type: 'autoloader', mag: 3, intra: 3, reload: 19 },
  },
  /** Per-class finishing touches: silhouettes, plate thickness/slope and the suspension systems. */
  perClass: {
    light(s) {
      Object.assign(s.dims, { L: s.dims.L * 0.96, tl: s.dims.tl * 1.12, tx: -0.35 });
      // its own model (js/game/models/sparv.js): a long, low hull on six road wheels, a compact wedge turret with a rail
      // basket behind and a remote weapon station, a long 90 mm gun
      Object.assign(s.dims, { model: 'sparv', turret: 'sparv', skirts: false, L: 5.6, H: 1.18, wheels: 6, wheelsExact: true, wheelR: 0.28, tl: 2.4, tw: 1.95, th: 0.55, tx: -0.21, gunH: 0.5, gunX: -0.15 });
      // values rescaled for the Sparv's shapes so the effective armour is what the old model had (glacis 73, lower plate 51,
      // turret front 47, side 20, turret side 25)
      Object.assign(s.armor, { ufp: 18, lfp: 38, side: 19, tfront: 34, tside: 25 });
      s.calFixed = 90;   // a 90 mm gun firing light, fast shells: it sounds, looks and flashes like a 90 mm, not the 65 mm its damage suggests
    },
    medium(s) {
      // very low, long wedge; flat turret far back; extremely sloped thin glacis (bounces, but weak sides; the lower plate gets the 80 mm floor below)
      Object.assign(s.dims, { L: s.dims.L * 1.07, H: s.dims.H * 0.86, ufp: 12, tx: -1.05, th: s.dims.th * 0.78, tw: s.dims.tw * 1.06, tl: s.dims.tl * 1.08 });
      Object.assign(s.armor, { ufp: 50, lfp: 32, side: 38, rear: 28, roof: 18, tfront: Math.round(175 * 1.5), tside: 80, trear: 40, mantlet: Math.round(175 * 1.5) });
      // its own model (js/game/models/varg.js): a low hull with a long shallow glacis on seven road wheels, an angular
      // wedge-fronted turret set back with a hydraulic-ram frame behind it, a long gun
      Object.assign(s.dims, { model: 'varg', turret: 'varg', skirts: false, H: 1.45, W: 3.4, wheels: 7, wheelsExact: true, wheelR: 0.32, trackW: 0.56, tl: 3.2, tw: 2.3, th: 0.72, tx: -0.7, gunH: 0.45 });
      // values rescaled for the Varg's shapes so the effective armour is what the old model had (glacis 240, lower plate 164,
      // turret front 307, side 38); the turret sides stay 80 mm (now 158 from the front, was 201; 90 from the side, was 83)
      Object.assign(s.armor, { ufp: 51, lfp: 127, side: 31, tfront: 184 });
      s.hydro = { mode: 'auto', on: 15, off: 17, time: 0.8, down: 4, up: 3 };
    },
    heavy(s) {
      Object.assign(s.dims, { L: s.dims.L * 1.05, pike: true, ufp: 30, tl: s.dims.tl * 1.16, tx: -0.25 });
      // its own model (js/game/models/fjall.js): a long hull on six road wheels with box side armour, a large angular
      // turret sloped back at the front, a long autoloader bustle; the turret turns about its main block (tx)
      Object.assign(s.dims, { model: 'fjall', turret: 'fjall', pike: false, skirts: false, H: 1.55, wheels: 6, wheelsExact: true, wheelR: 0.34, tl: 4.0, tw: 2.45, th: 1.2, tx: -0.05, gunH: 0.48, gunX: -0.45 });
      // values rescaled for the Fjäll's shapes so the effective armour is what the old model had (glacis 308, lower plate 154,
      // turret front 329, side 77, turret side 139 from the side; the cheeks now count as turret front)
      Object.assign(s.armor, { ufp: 114, lfp: 111, side: 71, tfront: 231, tside: 139 });
      s.hydro = { mode: 'auto', on: 15, off: 17, time: 1.4, down: 3, up: 2 };
    },
    td(s) {
      // hull-fixed gun: horizontal aim by turning the hull, vertical by the suspension. Very low wedge, thin glacis at 11 deg
      Object.assign(s.dims, { L: s.dims.L * 1.03, H: 1.02, ufp: 11, tl: 1.3, tw: 1.7, th: 0.4, blade: true });
      s.elev = [0, 0];   // the gun never moves in the hull: the suspension pitches the whole vehicle
      s.dims.tx = s.dims.L * 0.05 - 0.2 - 0.55 * s.dims.tl;
      // its own model (js/game/models/udd.js): a long wedge on five road wheels, the gun straight out of the glacis
      // (the 'casemate' only places the gun: front at the hull's x 2.65, the trunnion far back inside the hull; no plates)
      Object.assign(s.dims, { model: 'udd', blade: false, skirts: false, H: 1.6, wheels: 5, wheelsExact: true, wheelR: 0.36, tl: 2.3, tw: 1.0, th: 0.2, gunH: -0.5, gunX: -2.7, noTurret: true });
      s.dims.tx = 2.65 - s.dims.tl / 2;
      // values rescaled for the Udd's shapes so the effective armour is what the old model had (ufp 236, lfp 209, side 35; the turret values are unused now that the ridge is gone)
      Object.assign(s.armor, { ufp: 48, lfp: 176, side: 32, rear: 25, roof: 20, tfront: 135, tside: 54, trear: 30, mantlet: 210 });
      s.traverse = 0.004; s.turretSpeed = 1; s.fixedGun = true;
      // travel mode: the hull is locked on its tracks (no posture, the gun stays level with the hull) and the gun is
      // inaccurate; siege mode: suspension aiming, 0.26 accuracy and 12 km/h. Fast shells, 350 damage every 5.5 s
      s.reload = 5.5;
      for (const a of Object.values(s.ammo)) a.speed = Math.round(a.speed * 1.3);
      s.disp = 0.55;
      s.hydro = { mode: 'siege', time: 2, travel: { down: 0, up: 0 }, siege: { down: 11, up: 14 }, siegeSpeed: +(12 / 3.6 / s.maxF).toFixed(3), siegeYaw: 0.45, siegeDisp: +(0.26 / 0.55).toFixed(4), siegeAim: 0.6 };
    },
  },
};
export const NATION_KEYS = ['ussr', 'usa', 'germany', 'france', 'sweden'];
/** Nations that field artillery (Sweden has none). */
export const ARTY_NATIONS = ['ussr', 'usa', 'germany', 'france'];

// The reward tank: unlocked by winning on every map
export const REWARD = {
  key: 'strider', name: 'Strider', blurb: 'Reward tank: win a battle on every map to unlock.',
  camo: { pattern: 'night', valley: ['#0b0b0d', '#18191c', '#232428'], desert: ['#0b0b0d', '#18191c', '#232428'], snow: ['#0b0b0d', '#18191c', '#232428'] },
};

function build(nk, ck) {
  const N = NATIONS[nk], C = CLASSES[ck], s = clone(C), m = { ...N.mods, ...N.classMods?.[ck] };
  s.key = `${nk}_${ck}`; s.cls = ck; s.nation = nk;
  s.name = N.names[ck]; s.label = `${N.name} · ${C.label}`;
  // fire power
  const big = ck === 'heavy' || ck === 'td';
  const natMul = big && m.dmgBig ? m.dmgBig : m.dmg;
  const dmgMul = N.alpha?.[ck] ? N.alpha[ck] / C.ammo.AP.dmg : natMul;
  // reload follows damage per shot so damage per minute stays in the class's band; bigger shells cost a
  // little DPM (x alpha^-0.12), smaller ones gain a little, so high alpha is a trade, not a free upgrade
  const classDPM = (C.ammo.AP.dmg * 60) / C.reload;
  const dpm = classDPM * m.dpm * dmgMul ** -0.12;
  s.reload = +((C.ammo.AP.dmg * dmgMul * 60) / dpm).toFixed(2);
  for (const a of Object.values(s.ammo)) { a.dmg = Math.round(a.dmg * dmgMul); a.speed = Math.round(a.speed * m.speed); }
  s.ammo.AP.pen = Math.round(C.ammo.AP.pen * m.pen);
  const sp = N.special;
  s.ammo.SP = { dmg: Math.round(s.ammo.AP.dmg * sp.dmg), pen: Math.round(s.ammo.AP.pen * sp.pen), speed: Math.round(s.ammo.AP.speed * sp.speed), kind: sp.kind, label: sp.label, count: sp.count };
  if (sp.splash) s.ammo.SP.splash = sp.splash;
  s.ammo.AP.kind = 'ap'; s.ammo.AP.label = 'AP'; s.ammo.HE.kind = 'he'; s.ammo.HE.label = 'HE';
  // gun handling
  s.disp = +(C.disp * (ck === 'heavy' && m.dispHeavy ? m.dispHeavy : m.disp)).toFixed(3);
  s.aimTime = +(C.aimTime * m.aimTime * (dmgMul / natMul) ** 0.3).toFixed(2); // heavier guns settle slower
  s.bloom = m.bloom;
  s.elev = [-N.depression[ck] * D2R, C.elevUp];
  // scouting
  s.view = Math.round(C.view * m.view);
  s.camo = +(C.camo * (ck === 'heavy' && m.camoHeavy ? m.camoHeavy : ck === 'td' && m.camoTD ? m.camoTD : m.camo)).toFixed(3);
  s.hp = Math.round((C.hp * (ck === 'heavy' && m.hpHeavy ? m.hpHeavy : m.hp)) / 10) * 10;
  // armour
  const am = N.armor[ck] ?? N.armor;
  for (const z of Object.keys(s.armor)) s.armor[z] = Math.round(s.armor[z] * (typeof am === 'number' ? am : am[z] ?? 1));
  // mobility
  for (const grp of [N.mobility.all, N.mobility[ck]]) if (grp) for (const [k, v] of Object.entries(grp)) s[k] = +(s[k] * v).toFixed(3);
  s.mass = Math.round(C.mass * N.massMul * (ck === 'heavy' && N.massHeavy ? N.massHeavy : ck === 'td' && N.massTD ? N.massTD : 1));
  // shape
  const sh = N.shape;
  Object.assign(s.dims, { turret: sh.turret, pike: sh.pike, ufp: ck === 'heavy' && sh.ufpHeavy ? sh.ufpHeavy : sh.ufp });
  for (const [k, v] of Object.entries(sh.dims)) s.dims[k] *= v;
  if (ck === 'heavy' && sh.heavyDims) for (const [k, v] of Object.entries(sh.heavyDims)) s.dims[k] *= v;
  if (ck === 'td') {
    s.dims.turret = sh.td.turret;
    if (sh.td.tx !== undefined) s.dims.tx = sh.td.tx;
    if (sh.td.turret !== 'casemate') { delete s.traverse; s.turretSpeed = 0.45; s.dims.tx = -0.4; s.dims.tl *= 0.85; s.dims.tw *= 0.85; }
  }
  if (ck === 'heavy' && sh.pikeHeavy) s.dims.pike = true;
  if (ck === 'light' && sh.lightDims) for (const [k, v] of Object.entries(sh.lightDims)) s.dims[k] *= v;
  if (nk === 'germany') s.dims.skirts = true;
  s.camoScheme = N.camo;
  s.paper = N.paper;
  N.perClass?.[ck]?.(s);
  applyCaliber(s, C.dims);
  applyWeapon(s, N.weapon?.[ck]);
  if (s.hydro) {   // suspension angles to radians; the garage shows the total depression it reaches
    const H = s.hydro, r = (o) => ({ down: o.down * D2R, up: o.up * D2R });
    if (H.mode === 'auto') Object.assign(H, r(H));
    else { H.travel = r(H.travel); H.siege = r(H.siege); }
    s.depTotal = -s.elev[0] + (H.mode === 'auto' ? H.down : H.siege.down);
  }
  return s;
}

function reward() {
  return {
    key: 'strider', cls: 'medium', nation: 'reward', name: 'Strider', label: 'Reward · Main battle tank', reward: true, hp: 1900, mass: 62,
    dims: { L: 7.4, W: 3.7, H: 1.55, trackW: 0.62, wheelR: 0.34, wheels: 7, ufp: 12, tl: 3.9, tw: 2.9, th: 0.72, tx: 0.15, turret: 'wedge', gunLen: 5.6, gunR: 0.1 },
    armor: { ufp: 130, lfp: 70, belly: 20, roof: 30, rear: 45, side: 75, track: 25, tfront: 270, tside: 110, trear: 55, troof: 35, mantlet: 230 },
    maxF: 19, maxR: 8, accel: 4.6, turn: 3.6, yaw: 0.95, view: 380, camo: 0.2, camoMove: 0.55, turretSpeed: 1.0, elevSpeed: 0.5, elev: [-10 * D2R, 0.36],
    reload: 5.0, aimTime: 1.7, disp: 0.3, bloom: 0.95,
    ammo: {
      AP: { dmg: 360, pen: 270, speed: 330, kind: 'ap', label: 'AP' },
      HE: { dmg: 480, pen: 60, speed: 230, splash: 8, kind: 'he', label: 'HE' },
      SP: { dmg: 360, pen: 330, speed: 440, kind: 'apcr', label: 'APFSDS', count: 12 },
    },
    camoScheme: REWARD.camo,
    paper: { body: '#353438', track: '#242326' },
  };
}

export const SPECS = {};
for (const nk of NATION_KEYS) for (const ck of CLASS_KEYS) SPECS[`${nk}_${ck}`] = build(nk, ck);
for (const nk of ARTY_NATIONS) SPECS[`${nk}_spg`] = artillery(nk);
SPECS.strider = reward();
// lower front plate floor: only light tanks and artillery keep a thin one (mediums and tank destroyers 80 mm, heavies 100 mm)
const LFP_MIN = { medium: 80, td: 80, heavy: 100 };
for (const s of Object.values(SPECS)) { const min = s.arty ? 0 : LFP_MIN[s.cls] || 0; if (s.armor.lfp < min) s.armor.lfp = min; }
// accuracy lost when firing on the move (m per 100 m at 40 km/h and above, added to the aiming circle): grows with the gun's
// damage, so autocannons and small guns stay fair on the move and big guns scatter. Artillery is never fired on the move.
for (const s of Object.values(SPECS)) s.moveDisp = s.arty ? 0 : +(0.3 + 0.0034 * (Math.min(800, s.ammo.AP.dmg) - 30)).toFixed(2);
applyCaliber(SPECS.strider, { gunLen: 5.6 });
applyWeapon(SPECS.strider);
/** Global view range scale (all vehicles; spotting, AI, HUD and garage all read spec.view). */
export const VIEW_SCALE = 0.8;
for (const s of Object.values(SPECS)) s.view = Math.round(s.view * VIEW_SCALE);

/** Shell behaviour by kind, used in hit resolution. */
export const SHELLS = {
  // overmatch: a shell whose calibre is 3x the plate thickness or more can't ricochet off it; AP rounds also
  // penetrate it outright at any angle (sub-calibre, HEAT and explosive rounds don't)
  ap: { ricochet: 70, normal: true },
  apcr: { ricochet: 70, normal: true, falloff: 0.25 },
  heat: { ricochet: 80, normal: false, spacedMul: 3 },
  he: { explosive: true },
  hesh: { explosive: true },
};
