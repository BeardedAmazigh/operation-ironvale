/**
 * AI difficulty: one table, read by every part of the AI (brain, perception, team commander, cover).
 * Levels differ in what the AI considers and how well it judges, not in vehicle statistics: no level touches
 * HP, armour, damage, reload, speed, dispersion or aim time, and no level sees tanks its team hasn't spotted.
 * Values are tunable here without touching the AI code.
 */
export const DIFFICULTY = {
  easy: {
    key: 'easy', label: 'Easy', blurb: 'Relaxed battles against less experienced AI opponents.',
    reaction: [0.9, 1.4],          // s from seeing a new target until it can be engaged
    perceptionEvery: 0.6,          // s between target re-evaluations
    tacticsEvery: 2.5,             // s between behaviour re-plans
    commit: 6,                     // s a behaviour is kept unless something urgent happens
    targetModel: 'nearest',        // nearest | utility | utility+ (penetration-aware, focus fire)
    targetNoise: 0.35,             // random share mixed into target scores
    aimPoint: 'centre',            // centre | mixed | weak (weak spots the shell can actually penetrate)
    aimWander: 1.2,                // human aim error (m per 100 m, roughly) on top of the gun's own dispersion
    aimSettle: 2.8,                // fires once the aiming circle is within this many times the gun's best
    aimWaitMax: 1.5,               // s it waits for that before firing anyway
    aimTolerance: 0.12,            // rad/s: how fast the barrel may still be moving when firing (hull rocking)
    aimFit: 0,                     // judged aim: fire once the circle x this fits the target (0: fixed aimSettle only)
    lead: { quality: 0.4, error: 0.45, maxRange: 100 },  // share of the true lead applied, its random error, range limit
    fireDiscipline: 0,             // 0 fire at anything, 1 skip obvious bounces, 2 hold bad shots for better ones
    ammoSmart: false,              // pick the round from predicted penetration (else rough rules)
    cover: { use: 0.25, samples: 3, peek: 'none', reloadInCover: false },
    flank: { weight: 0, max: 0, safeRoute: false },
    retreat: { hp: 0.2, odds: false, toCover: false },
    team: { focus: 0, protect: 0, push: false, pushAdv: 1 },
    objective: { awareness: 0.45, jobs: false, protectLead: false },
    aggression: 0.8,               // < 1: waits longer before going hunting; > 1: hunts sooner
    mapSense: 0.3,                 // weight of the map's route knowledge (cover, high ground, chokepoints), maps that have it
    mapLearn: false,               // remembers where the team was hurt or got stuck and routes round it
    angling: 0.4,                  // how well heavies keep their armour angled at the threat
    mistakes: 0.25,                // chance per re-plan of a positioning mistake (open ground, overextending, lingering)
    firstShot: [6, 9],             // s after the battle starts before AI may fire
    artillery: { leadSpread: [0.5, 1.3], aimErr: 9, threatAware: false, repeatPenalty: 0, flee: 220 },
  },
  normal: {
    key: 'normal', label: 'Normal', blurb: 'Balanced battles against competent AI opponents.',
    reaction: [0.4, 0.62],
    perceptionEvery: 0.3,
    tacticsEvery: 1.2,
    commit: 4,
    targetModel: 'utility',
    targetNoise: 0.12,
    aimPoint: 'mixed',
    aimWander: 0.6,
    aimSettle: 1.9,
    aimWaitMax: 2,
    aimTolerance: 0.07,
    aimFit: 1.05,
    lead: { quality: 0.9, error: 0.15, maxRange: 420 },
    fireDiscipline: 1,
    ammoSmart: true,
    cover: { use: 0.7, samples: 7, peek: 'basic', reloadInCover: true },
    flank: { weight: 0.6, max: 1, safeRoute: false },
    retreat: { hp: 0.3, odds: true, toCover: true },
    team: { focus: 0.6, protect: 0.6, push: true, pushAdv: 0.2 },
    objective: { awareness: 0.85, jobs: true, protectLead: false },
    aggression: 1.1,
    mapSense: 0.7,
    mapLearn: true,
    angling: 0.85,
    mistakes: 0.03,
    firstShot: [3, 5],
    artillery: { leadSpread: [0.8, 1.1], aimErr: 4, threatAware: true, repeatPenalty: 80, flee: 280 },
  },
  hard: {
    key: 'hard', label: 'Hard', blurb: 'Challenging battles against tactical AI opponents.',
    reaction: [0.16, 0.26],        // a sharp player's reaction, never instant
    perceptionEvery: 0.2,
    tacticsEvery: 0.7,
    commit: 3,
    targetModel: 'utility+',
    targetNoise: 0.03,
    aimPoint: 'weak',
    aimWander: 0.12,               // a steady hand: almost only the gun's own dispersion remains
    aimSettle: 1.2,               // waits for a fully settled aim, like a good player
    aimWaitMax: 2,
    aimTolerance: 0.045,
    aimFit: 0.8,
    lead: { quality: 1, error: 0.04, maxRange: 500 },
    fireDiscipline: 2,
    ammoSmart: true,
    cover: { use: 1, samples: 12, peek: 'timed', reloadInCover: true },
    flank: { weight: 0.8, max: 1, safeRoute: true },
    retreat: { hp: 0.3, odds: true, toCover: true },
    team: { focus: 1, protect: 1, push: true, pushAdv: -0.05 },
    objective: { awareness: 1, jobs: true, protectLead: false },
    aggression: 1.6,
    mapSense: 1,
    mapLearn: true,
    angling: 1,
    mistakes: 0,
    firstShot: [1, 2],
    artillery: { leadSpread: [0.92, 1.04], aimErr: 1.5, threatAware: true, repeatPenalty: 120, flee: 330 },
  },
};
export const DIFFICULTY_KEYS = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY = 'normal';
export const difficulty = (k) => DIFFICULTY[k] || DIFFICULTY[DEFAULT_DIFFICULTY];
