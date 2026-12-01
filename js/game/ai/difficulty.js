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
    aimWander: 1.35,               // human aim error on top of the gun's own dispersion
    lead: { quality: 0.5, error: 0.4, maxRange: 100 },   // share of the true lead applied, its random error, range limit
    fireDiscipline: 0,             // 0 fire at anything, 1 skip obvious bounces, 2 hold bad shots for better ones
    ammoSmart: false,              // pick the round from predicted penetration (else rough rules)
    cover: { use: 0.25, samples: 3, peek: 'none', reloadInCover: false },
    flank: { weight: 0, max: 0, safeRoute: false },
    retreat: { hp: 0.2, odds: false, toCover: false },
    team: { focus: 0, protect: 0, push: false },
    objective: { awareness: 0.45, jobs: false, protectLead: false },
    angling: 0.4,                  // how well heavies keep their armour angled at the threat
    mistakes: 0.25,                // chance per re-plan of a positioning mistake (open ground, overextending, lingering)
    firstShot: [5, 8],             // s after the battle starts before AI may fire
    artillery: { leadSpread: [0.5, 1.3], aimErr: 9, threatAware: false, repeatPenalty: 0, flee: 160 },
  },
  normal: {
    key: 'normal', label: 'Normal', blurb: 'Balanced battles against competent AI opponents.',
    reaction: [0.45, 0.7],
    perceptionEvery: 0.4,
    tacticsEvery: 1.5,
    commit: 4,
    targetModel: 'utility',
    targetNoise: 0.18,
    aimPoint: 'mixed',
    aimWander: 0.9,
    lead: { quality: 0.85, error: 0.2, maxRange: 400 },
    fireDiscipline: 1,
    ammoSmart: true,
    cover: { use: 0.6, samples: 6, peek: 'basic', reloadInCover: true },
    flank: { weight: 0.55, max: 1, safeRoute: false },
    retreat: { hp: 0.3, odds: true, toCover: true },
    team: { focus: 0.5, protect: 0.5, push: false },
    objective: { awareness: 0.75, jobs: true, protectLead: false },
    angling: 0.75,
    mistakes: 0.06,
    firstShot: [3, 6],
    artillery: { leadSpread: [0.7, 1.15], aimErr: 5, threatAware: true, repeatPenalty: 60, flee: 200 },
  },
  hard: {
    key: 'hard', label: 'Hard', blurb: 'Challenging battles against tactical AI opponents.',
    reaction: [0.25, 0.4],         // human-fast, never instant
    perceptionEvery: 0.25,
    tacticsEvery: 0.8,
    commit: 3,
    targetModel: 'utility+',
    targetNoise: 0.06,
    aimPoint: 'weak',
    aimWander: 0.6,
    lead: { quality: 1, error: 0.08, maxRange: 480 },
    fireDiscipline: 2,
    ammoSmart: true,
    cover: { use: 0.9, samples: 10, peek: 'timed', reloadInCover: true },
    flank: { weight: 0.85, max: 2, safeRoute: true },
    retreat: { hp: 0.38, odds: true, toCover: true },
    team: { focus: 1, protect: 0.9, push: true },
    objective: { awareness: 1, jobs: true, protectLead: true },
    angling: 1,
    mistakes: 0,
    firstShot: [2, 4],
    artillery: { leadSpread: [0.85, 1.05], aimErr: 3, threatAware: true, repeatPenalty: 120, flee: 240 },
  },
};
export const DIFFICULTY_KEYS = ['easy', 'normal', 'hard'];
export const DEFAULT_DIFFICULTY = 'normal';
export const difficulty = (k) => DIFFICULTY[k] || DIFFICULTY[DEFAULT_DIFFICULTY];
