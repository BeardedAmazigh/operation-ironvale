/**
 * Realistic sound style: recorded sounds (Freesound, CC0, see assets/sfx/real/CREDITS.md) mapped onto the
 * same sound keys the game plays. Each key has one or more variants [file, playback rate]; a random variant
 * plays each time. The rate re-pitches a recording for a different calibre or size, so a handful of real
 * recordings covers every gun in the game. Keys not listed here keep their generated (cartoon) sound.
 */
export const SAMPLE_BASE = new URL('../../../assets/sfx/real/', import.meta.url).href;

const far = (r) => [['gfar1', r], ['gfar2', r * 0.97], ['gfar3', r * 1.02]];
const hfar = (r) => [['hfar1', r], ['hfar2', r], ['hfar3', r]];

export const SAMPLE_KEYS = {
  // gun reports by calibre band (small: 37 mm anti-tank gun; medium: tank gun; large: tank-gun crack + heavy cannon boom) and far versions
  gun40: [['g37a', 1.08], ['g37b', 1.08]], gun65: [['g37c', 0.97], ['g37a', 0.94]],
  gun80: [['gtk1', 1.06], ['gtk2', 1.06]], gun95: [['gtk3', 1], ['gtk1', 0.97]],
  // big guns: a real tank-gun crack at natural speed layered over the heavy cannon's low boom (gbig*), so they
  // keep a sharp attack; slowing a recording down to make it bigger also makes it dull and distant-sounding
  gun110: [['gmix', 1], ['gtk3', 0.94]], gun125: [['gbig1', 1], ['gbig2', 1]],
  gun145: [['gbig2', 0.97], ['gbig3', 1]], gun170: [['gbig3', 0.95], ['gbig1', 0.93]],
  gun40_far: far(1.15), gun65_far: far(1.15), gun80_far: far(1.02), gun95_far: far(1.02),
  gun110_far: far(0.94), gun125_far: far(0.94), gun145_far: far(0.86), gun170_far: far(0.86),
  how115: [['hfield', 1], ['hexc', 1]], how160: [['hgun1', 0.95], ['hgun2', 0.95]], how200: [['hgun3', 0.86], ['hexc', 0.82]],
  how115_far: hfar(1), how160_far: hfar(0.93), how200_far: hfar(0.86),
  ac0: [['ac1', 1]], ac1: [['ac2', 1]], casings: [['case1', 1], ['case2', 1]],
  // reload mechanics
  rammer: [['gate', 1.05]], rammerLight: [['gate', 1.3]], magLoad: [['gateo', 1]], acReload: [['ammo', 1]],
  breech80: [['mdoor', 1.25]], breech110: [['mdoor', 1.05]], breech145: [['mdoor', 0.9]],
  // armour
  clang40: [['mthud', 1], ['mdoor', 1.15]], clang110: [['manvil', 1], ['mdoor', 0.95]], clang200: [['manvil2', 0.85], ['mpipe', 1]],
  pen: [['pbang', 1], ['pclank', 1]],
  rico0: [['rico1', 0.8], ['rico3', 0.8]], rico1: [['rico2', 0.8], ['rico4', 0.75]], rico2: [['rico5', 0.75], ['rico3', 0.7]],
  track: [['trk1', 1], ['trk2', 1]], crash: [['crash', 1], ['pbang', 0.8]],
  // explosions
  expS: [['xs1', 1], ['xs2', 1.1]], expM: [['xm1', 1], ['xm2', 1]], expL: [['xl1', 1], ['xm2', 0.85]], expXL: [['xl1', 0.8], ['xtnt', 0.85]],
  expS_far: [['xf3', 1], ['xf4', 1]], expM_far: [['xf3', 0.9], ['xf4', 0.9]], expL_far: [['xf1', 1], ['xf2', 1]], expXL_far: [['xf1', 0.9], ['xf2', 0.9]],
  // ground per surface: 0 dirt, 1 sand, 2 rock, 3 snow, 4 water, 5 building
  ground0: [['gdeb', 1.1], ['grock3', 1]], ground1: [['gdeb', 1.2], ['gbody', 1]], ground2: [['grock1', 1], ['grock2', 1]],
  ground3: [['gbody', 0.9]], ground4: [['gwater', 1]], ground5: [['grock3', 0.9], ['wcrate', 0.9]],
  splinter: [['wcrate', 1], ['wbranch', 1]], treeFall: [['tree', 1]],
  flyby: [['fly1', 1], ['fly2', 1], ['fly3', 1]], hydro: [['hyd', 1]], hydroLong: [['hydl', 1]], distant: [['dist1', 1], ['dist2', 1]],
  // loops
  trackLoop: [['tracks', 1]], servoT: [['servoT', 1]], servoE: [['servoE', 1]], fire: [['fire', 1]], siren: [['siren', 1]],
  engL: [['engL', 1]], engM: [['engM', 1]], engH: [['engH', 1]],
  amb_valley: [['amb_valley', 1]], amb_desert: [['amb_desert', 1]], amb_snow: [['amb_snow', 1]], amb_city: [['amb_city', 1]], amb_canyon: [['amb_canyon', 1]], amb_sakura: [['amb_valley', 1]], amb_island: [['amb_valley', 1]],
};

/** Recorded engine loop per class (rate follows revs; the nation's engine profile shifts the pitch). */
export const ENGINE_SAMPLE = { light: 'engL', medium: 'engM', heavy: 'engH', td: 'engH', spg: 'engM' };
