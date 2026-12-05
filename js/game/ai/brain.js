/**
 * One AI tank. Three clocks:
 *  - tactics (every 0.8-2.5 s by difficulty, staggered): score each behaviour, keep the current one unless a
 *    better one wins by a margin or something urgent happens (no flip-flopping);
 *  - perception (every 0.25-0.6 s): which visible enemy to shoot, where on it, with what, and the lead;
 *  - every frame (cheap): steering, aim tracking, the fire check.
 * Behaviours: scout / observe (lights), advance, overwatch (TDs, second-line heavies), engage, flank,
 * protect, retreat, defend / capture (the flag), hunt (last known positions), artillery.
 * The class decides the base preferences (ROLE below); vehicle traits refine them (armour rating: weak
 * heavies play second line, armoured TDs may push); the difficulty table (difficulty.js) decides how well.
 * Fair play: only spotted enemies, only shots with a clear line of sight, the vehicle's own reload, aim time
 * and dispersion; leading uses observed speed.
 */
import * as THREE from 'three';
import { MAP, CAP, CAP_R } from '../world.js';
import { findCover, standable, canSee } from './cover.js';
import { scoreTarget, chooseShot, aimWorld } from './perception.js';
import { difficulty } from './difficulty.js';
import { TeamAI } from './team.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const V = () => new THREE.Vector3();

/** Front armour rating (mm-ish): sloped upper plate, turret front and sides. */
export function armourRating(spec) {
  const A = spec.armor, ufpEff = A.ufp / Math.sin(((spec.dims.ufp || 30) * Math.PI) / 180);
  return 0.35 * Math.min(ufpEff, 450) + 0.35 * A.tfront + 0.3 * A.side * 2;
}
/** Tactical role from class and traits. */
export function roleKind(spec) {
  if (spec.arty) return 'arty';
  if (spec.cls === 'light') return 'scout';
  if (spec.cls === 'heavy') return armourRating(spec) < 235 ? 'second' : 'front';
  if (spec.cls === 'td') return armourRating(spec) >= 280 ? 'assault' : 'sniper';
  return 'flex';
}
/** Base preference for each behaviour by role (situations and jobs add to these). */
const ROLE = {
  scout: { scout: 0.55, observe: 0.5, engage: 0.32, hunt: 0.35 },
  flex: { advance: 0.5, engage: 0.58, hunt: 0.4 },
  front: { advance: 0.55, engage: 0.62, hunt: 0.35 },
  second: { overwatch: 0.55, engage: 0.5, advance: 0.3, hunt: 0.3 },
  sniper: { overwatch: 0.6, engage: 0.3, hunt: 0.28 },
  assault: { advance: 0.52, engage: 0.58, overwatch: 0.45, hunt: 0.3 },
};
const RANGE = { scout: 140, flex: 110, front: 75, second: 160, sniper: 260, assault: 110 };
const ROLE_NAME = { scout: 'scout', flex: 'medium', front: 'frontline heavy', second: 'second-line heavy', sniper: 'tank destroyer', assault: 'assault TD', arty: 'artillery' };

export class AI {
  constructor(game, v) {
    this.g = game; this.v = v;
    this.cfg = game.aiConfig ? game.aiConfig(v.team) : difficulty(game.difficulty);
    game.aiTeams ||= [];
    this.team = game.aiTeams[v.team] ||= new TeamAI(game, v.team, this.cfg);
    this.rng = game.aiRng || Math.random;
    game.aiRng ||= Math.random;
    this.kind = roleKind(v.spec);
    this.role = { arty: 'arty', scout: 'scout', sniper: 'sniper' }[this.kind] || 'fight';   // legacy name
    this.laneX = this.team.lane(v.cls);
    this.range = RANGE[this.kind] * ({ ussr: 0.8, germany: 1.2 }[v.spec.nation] || 1);
    this.strafe = this.rng() < 0.5 ? -1 : 1; this.strafeT = 4 + this.rng() * 5;
    this.jitter = V(); this.jitterT = 0;
    this.target = null; this.los = false; this.lastSeen = null; this.lastLosT = -99;
    this.stuck = 0; this.unstick = 0; this.progressT = 0; this.progressD = Infinity;
    const a = this.rng() * Math.PI * 2, r = this.rng() * CAP_R * 0.55;
    this.capSpot = new THREE.Vector3(CAP.x + Math.cos(a) * r, 0, CAP.y + Math.sin(a) * r);
    const fs = this.cfg.firstShot;
    this.firstShot = game.time + fs[0] + this.rng() * (fs[1] - fs[0]);
    this.capper = this.kind !== 'scout' && this.kind !== 'arty' && this.rng() < 0.35;   // Easy: some go for the flag on their own
    this.patience = ((this.kind === 'sniper' ? 45 : 30) + this.rng() * 20) / (this.cfg.aggression || 1);
    this.beh = { kind: 'start', since: -99 };
    this.tPerc = this.rng() * this.cfg.perceptionEvery; this.tTac = 0.2 + this.rng() * this.cfg.tacticsEvery;
    this.lastHp = v.hp; this.hitT = -99; this.lastActionT = game.time;
    this.acqReady = 0; this.leadMul = this.cfg.lead.quality; this.avoid = new Map(); this.noise = new Map();
    this.switches = []; this.behSwitches = []; this.shotsHere = 0;
    if (this.kind === 'arty') this.beh = { kind: 'artillery', since: game.time, why: 'indirect fire' };
  }
  log(type, msg) { this.g.aiLog?.(type, this, msg); }

  // ================================================================ perception
  perceive() {
    const v = this.v, g = this.g, now = g.time;
    this.spotted = v.spottedBy[1 - v.team] > now;
    const cands = [];
    for (const T of g.vehicles) {
      if (!T.alive || T.team === v.team || !(T.spottedBy[v.team] > now)) continue;
      const d = T.pos.distanceTo(v.pos);
      if (d > 480) continue;
      let s = scoreTarget(this, T, this.team.contact(T), d);
      if ((this.avoid.get(T) || 0) > now) s -= 60;
      cands.push([T, s]);
    }
    cands.sort((a, b) => b[1] - a[1]);
    this.visible = cands.length;
    let found = null;
    for (const [T] of cands.slice(0, 3)) if (g.lineOfSight(v, T)) { found = T; break; }
    // keep the current target through a brief loss of sight (it drove behind a tree) unless clearly worse
    const cur = this.target, curC = cur?.alive && cands.find((c) => c[0] === cur);
    if (found && cur && found !== cur && curC && now - this.lastLosT < 1.5) {
      const fs = cands.find((c) => c[0] === found)[1];
      if (fs < curC[1] + 35) { this.los = false; return; }
    }
    if (found) {
      if (found !== this.target) this.newTarget(found, cands[0][1]);
      this.target = found; this.los = true; this.lastLosT = now; this.lastActionT = now;
      this.lastSeen = found.pos.clone();
    } else {
      this.los = false;
      if (this.target && !this.target.alive) this.target = null;
    }
    this.leadMul = this.cfg.lead.quality * (1 + randn(this.rng) * this.cfg.lead.error);
  }
  newTarget(T, score) {
    const now = this.g.time, R = this.cfg.reaction;
    this.acqReady = now + R[0] + this.rng() * (R[1] - R[0]);
    this.shot = null; this.badSince = 0;
    this.targetScore = score;
    const reasons = [], c = this.team.contact(T), alpha = this.v.spec.ammo.AP.dmg;
    if (this.cfg.targetModel === 'nearest') reasons.push('nearest');
    else {
      if (T.hp <= alpha * 1.05) reasons.push('one-shot');
      if (this.team.focus === T) reasons.push('focus');
      if (this.team.job(this)?.enemy === T) reasons.push('job');
      if (c && this.team.aimingAt(c) === this.v) reasons.push('aiming at me');
      if (T.cls === 'spg') reasons.push('artillery');
      if (Math.hypot(T.pos.x - CAP.x, T.pos.z - CAP.y) < CAP_R) reasons.push('capturing');
      if (!reasons.length) reasons.push('best score');
    }
    this.targetWhy = reasons.join(', ');
    const prev = this.target;   // only count real dithering: leaving a target that is still alive and spotted
    if (!(prev?.alive && prev.spottedBy[this.v.team] > now)) return;
    this.switches.push(now);
    this.switches = this.switches.filter((t) => now - t < 10);
    if (this.switches.length > 4) { this.log('target-flap', `${this.switches.length} target switches in 10 s`); this.switches.length = 0; }
  }

  // ================================================================ tactics
  plan() {
    const v = this.v, g = this.g, cfg = this.cfg, now = g.time, team = this.team;
    const S = team.sit || team.situation(), job = team.job(this), hpF = v.hp / v.spec.hp;
    const fresh = team.known(4), near = fresh.filter((c) => c.pos.distanceTo(v.pos) < 230);
    let alliesNear = 0;
    for (const a of g.vehicles) if (a.alive && a.team === v.team && a !== v && a.pos.distanceTo(v.pos) < 130) alliesNear++;
    const threat = near.filter((c) => team.aimingAt(c) === v || c.pos.distanceTo(v.pos) < 120).length;
    const U = { ...ROLE[this.kind] };
    const fighting = this.target?.alive && (this.los || now - this.lastLosT < 6);
    if (!fighting) delete U.engage;
    else if (U.advance && this.kind !== 'scout') U.advance -= 0.2;      // a target in sight: fight it rather than keep driving
    const idle = now - this.lastActionT;
    if (idle > this.patience) {             // nothing to shoot for a long time: go and look for it
      U.hunt = (U.hunt || 0.3) + 0.35;
      for (const k of ['overwatch', 'observe', 'scout']) if (U[k]) U[k] -= 0.2;
    }
    if (this.kind === 'scout' && (hpF < 0.4 || now - (this.retreatT || -99) < 30)) { U.scout -= 0.3; U.observe += 0.2; }   // hurt or just chased off: spot passively
    if (team.pushing() && (this.kind === 'front' || this.kind === 'flex' || this.kind === 'assault')) U.advance = (U.advance || 0.4) + 0.25;
    // the flag
    const dCap = Math.hypot(v.pos.x - CAP.x, v.pos.z - CAP.y);
    if (job?.kind === 'defend') U.defend = 0.95;
    else if (S.enemyCapping && !cfg.objective.jobs && this.kind !== 'scout' && (dCap < 220 || (S.enemyProgress > 15 && dCap < 480)) && this.rng() < cfg.objective.awareness) U.defend = 0.85;
    if (job?.kind === 'capture') U.capture = 0.75;
    else if (this.capper && !cfg.objective.jobs && !fresh.length) U.capture = 0.56;
    if (job?.kind === 'flank') U.flank = 0.6 + 0.3 * cfg.flank.weight;
    if (job?.kind === 'protect') U.protect = 0.7 + 0.2 * cfg.team.protect;
    // survival
    const clsMul = { scout: 1.4, sniper: 1.2, flex: 1, front: 0.8, second: 1, assault: 0.85 }[this.kind] || 1;
    let ret = 0, why = '';
    if (hpF < cfg.retreat.hp * clsMul && (threat || now - this.hitT < 8)) { ret = 0.9; why = `low HP (${Math.round(hpF * 100)}%) under fire`; }
    const engagedBy = near.filter((c) => team.aimingAt(c) === v || c.pos.distanceTo(v.pos) < 150).length;
    if (cfg.retreat.odds && engagedBy >= alliesNear + 2 && hpF < 0.6) { const r = 0.7 + (engagedBy - alliesNear) * 0.04; if (r > ret) { ret = r; why = `outnumbered ${engagedBy} v ${alliesNear + 1}`; } }
    if (this.kind === 'scout' && this.spotted && threat >= 2 && cfg.retreat.odds) { if (0.8 > ret) { ret = 0.8; why = 'scout spotted by several enemies'; } }
    if (ret) U.retreat = ret;
    // an enemy close and on us: stand and fight it (front toward it) rather than relocating or wandering off
    const closeThreat = near.find((c) => c.pos.distanceTo(v.pos) < 170 && (team.aimingAt(c) === v || team.lastHitBy(v) === c.v || c.pos.distanceTo(v.pos) < 110));
    if (closeThreat && fighting && this.kind !== 'scout') { U.engage = Math.max(U.engage || 0, 0.93); why ||= `close threat: ${closeThreat.v.name.split(' · ')[0]}`; }
    // TDs and second-line heavies: spotted with enemies closing in, or hit -> move to another firing position
    this.relocate = false;
    // ...but not while it has a loaded shot at a visible target, and not again within 15 s (moving gets it spotted)
    const goodShot = this.los && this.target?.alive && v.reloadLeft < 1.5;
    // (only from a distant threat: a close one is fought, see above)
    if ((this.kind === 'sniper' || this.kind === 'second') && !closeThreat && this.spotted && !goodShot && now - (this.relocT || -99) > 15 && now - this.hitT < 4 && cfg.cover.use > 0.3) {
      this.relocT = now;
      U.overwatch = Math.max(U.overwatch || 0, 0.82); this.relocate = this.beh.kind === 'overwatch' && now - this.beh.since > 4;
      why ||= this.hitT > now - 4 ? 'hit in position' : 'spotted, enemies approaching';
    }
    if (U.defend && (hpF < 0.2 || (hpF < 0.35 && engagedBy >= 2 && S.enemyProgress < 60))) U.defend -= 0.35;   // nearly dead under fire: live to fight
    // choose, with a bonus for the current behaviour and a minimum commitment
    const ranked = Object.entries(U).map(([k, s]) => [k, s + (k === this.beh.kind ? 0.12 : 0)]).sort((a, b) => b[1] - a[1]);
    let pick = ranked[0][0];
    this.sloppy = false;
    if (ranked.length > 1 && this.rng() < cfg.mistakes && pick !== 'defend') { pick = ranked[1][0]; this.sloppy = true; }
    const current = this.beh.kind, currentValid = U[current] !== undefined;
    const urgent = pick === 'retreat' || pick === 'defend' || !currentValid || this.relocate || this.beh.done;
    if (pick === current && !this.relocate && !this.beh.done) return;
    if (pick !== current && !urgent && now - this.beh.since < cfg.commit) return;
    this.enter(pick, why || job?.why || '');
    this.utilities = ranked;
  }

  enter(kind, why = '') {
    const v = this.v, g = this.g, now = g.time, team = this.team, cfg = this.cfg;
    if (kind !== this.beh.kind) {
      this.behSwitches.push(now);
      this.behSwitches = this.behSwitches.filter((t) => now - t < 20);
      if (this.behSwitches.length > 6) { this.log('state-flap', `${this.behSwitches.length} behaviour changes in 20 s`); this.behSwitches.length = 0; }
    }
    const prev = this.beh;
    const b = this.beh = { kind, since: now, why, dest: null };
    const fresh = team.known(6), threats = fresh.filter((c) => c.pos.distanceTo(v.pos) < 320).map((c) => c.pos);
    const ref = team.front(this.laneX), useCover = !this.sloppy && this.rng() < cfg.cover.use;
    const samples = cfg.cover.samples;
    if (kind === 'retreat') {
      this.retreatT = now;
      if (this.hitFrom && now - this.hitT < 6) threats.push(this.hitFrom);
      b.why = why || 'retreat';
      if (cfg.retreat.toCover) {
        // the nearest cover that hides us from the shooters (fight on from there), further out only if needed
        const sh = this.shooters().map((c) => c.pos), from = sh.length ? sh : threats;
        const c = from.length && (findCover(this, { threats: from, mode: 'hidden', radius: 60, home: team.home, samples: samples + 2, soft: false }) || findCover(this, { threats: from, mode: 'hidden', radius: 120, home: team.home, samples: samples + 2 }));
        b.dest = c?.p || this.homeward(55);
        b.why += c ? ` → ${c.hard ? 'hard' : 'soft'} cover, fighting from there` : ' → backing off toward base';
      } else { b.reverseT = 3; b.dest = this.homeward(60); }
    } else if (kind === 'defend' || kind === 'capture') {
      b.dest = this.capSpot;
      // map knowledge (Sakura): meet attackers at the temple approach they use, from the rim wall, while none is on the flag
      const K = g.world.mapAI;
      if (K && kind === 'defend' && cfg.objective.jobs) {
        const near = fresh.filter((c) => Math.hypot(c.pos.x - CAP.x, c.pos.z - CAP.y) < 260).sort((a, c) => Math.hypot(a.pos.x - CAP.x, a.pos.z - CAP.y) - Math.hypot(c.pos.x - CAP.x, c.pos.z - CAP.y));
        if (near.length && Math.hypot(near[0].pos.x - CAP.x, near[0].pos.z - CAP.y) > CAP_R + 6) {
          const ap = K.approach(near[0].pos), mid = ap.clone().lerp(new THREE.Vector3(CAP.x, 0, CAP.y), 0.4);
          const c = findCover(this, { threats: near.map((q) => q.pos), aimAt: ap, mode: 'firing', around: mid, radius: 28, samples });
          if (c) { b.holdSpot = c.p; b.why = 'holding the temple approach'; }
        }
      }
    }
    else if (kind === 'advance') {
      let p;
      if (this.kind === 'second') {
        const tank = g.vehicles.filter((a) => a.alive && a.team === v.team && a !== v && a.cls === 'heavy' && roleKind(a.spec) === 'front').sort((a, b2) => a.pos.distanceTo(v.pos) - b2.pos.distanceTo(v.pos))[0];
        p = tank ? tank.pos.clone().addScaledVector(new THREE.Vector3(0, 0, team.dirHome), 80).add(new THREE.Vector3(this.strafe * 20, 0, 0)) : new THREE.Vector3(this.laneX, 0, CAP.y + team.dirHome * 110);
      } else {
        const depth = { front: 25, flex: 55, assault: 45, scout: -30 }[this.kind] ?? 50;
        if (fresh.length) {        // stand off from the nearest known enemy at our fighting range, on our lane's side
          const from = new THREE.Vector3(this.laneX, 0, ref.z + team.dirHome * this.range);
          const dir = from.sub(ref).setY(0).normalize();
          p = ref.clone().addScaledVector(dir, this.range * (team.pushing() ? 0.7 : 1));
        } else p = new THREE.Vector3(this.laneX, 0, CAP.y + team.dirHome * depth);
      }
      if (useCover) {
        const c = findCover(this, { threats: fresh.length ? threats.length ? threats : [ref] : [], aimAt: ref, mode: 'firing', around: p, radius: 60, samples });
        if (c) { p = c.p; b.why = (b.why ? b.why + ', ' : '') + `${c.hard ? 'hard' : 'soft'} cover at the front`; }
      }
      b.dest = this.snap(p);
    } else if (kind === 'overwatch') {
      const band = { sniper: [170, 380, 260], second: [120, 280, 180], assault: [100, 260, 160] }[this.kind] || [150, 320, 220];
      const aim = ref.clone();
      const around = this.relocate ? v.pos.clone().addScaledVector(new THREE.Vector3(0, 0, team.dirHome), 30) : new THREE.Vector3(this.laneX * 0.8, 0, aim.z + team.dirHome * band[2]);
      const c = findCover(this, { threats: threats.length ? threats : [], aimAt: aim, mode: 'firing', around, radius: 130, minD: band[0], maxD: band[1], preferD: band[2], samples: samples + 3, home: this.relocate ? team.home : null });
      let p = c?.p;
      if (p && this.relocate && p.distanceTo(v.pos) < 35) p = null;
      if (!p) p = this.pickBush(160, 330) || this.snap(around);
      b.dest = p; b.why = why || (c ? `firing position (${c.kind})` : 'firing position');
      this.shotsHere = 0;
    } else if (kind === 'scout' || kind === 'observe') {
      const fwd = kind === 'scout' ? -team.dirHome * (20 + this.rng() * 70) : team.dirHome * (40 + this.rng() * 80);
      const x = this.laneX + (this.rng() - 0.5) * 120 * (prev.kind === 'scout' ? 1.6 : 1);
      const around = new THREE.Vector3(Math.max(-MAP / 2 + 60, Math.min(MAP / 2 - 60, x)), 0, CAP.y + fwd);
      if (fresh.some((c) => c.pos.distanceTo(around) < 150)) around.z += team.dirHome * 90;   // known enemies there: look from further back
      const look = new THREE.Vector3(this.laneX, 0, CAP.y - team.dirHome * 220);
      const heavies = fresh.filter((c) => c.cls === 'heavy' || c.cls === 'td').map((c) => c.pos);
      const c = findCover(this, { threats: heavies, aimAt: look, mode: 'firing', around, radius: 90, samples, soft: true });
      b.dest = this.snap(c?.p || around);
      b.hold = kind === 'scout' ? 5 + this.rng() * 6 : 25 + this.rng() * 20;
      b.why = why || (kind === 'scout' ? 'active scouting' : 'passive scouting in a bush');
    } else if (kind === 'hunt') {
      const old = [...team.contacts.values()].sort((a, b2) => b2.t - a.t)[0];
      b.dest = this.snap(old ? old.pos.clone() : new THREE.Vector3(this.laneX, 0, CAP.y - team.dirHome * 150));
      b.why = old ? `last seen ${Math.round(now - old.t)} s ago` : 'search the enemy side';
      this.lastActionT = now;   // patience restarts
    } else if (kind === 'engage') {
      b.why = why || this.targetWhy || '';
    }
    if (b.dest && !standable(g, b.dest)) {
      const s = this.snap(b.dest);
      if (!s) { this.log('invalid-destination', `${kind} → ${b.dest.x.toFixed(0)},${b.dest.z.toFixed(0)}`); b.dest = null; }
      else b.dest = s;
    }
    team.claim(this, b.dest);
    this.path = null;
  }
  /** A point `d` metres toward our own base, on open ground. */
  homeward(d) {
    const v = this.v, h = this.team.home, dir = h.clone().sub(v.pos).setY(0).normalize();
    return this.snap(v.pos.clone().addScaledVector(dir, d).setY(0));
  }
  /** Nearest drivable point (open-map grid, city/canyon cover spots), or the point itself. */
  snap(p) {
    if (!p) return null;
    const g = this.g, lim = MAP / 2 - 25;
    p = new THREE.Vector3(Math.max(-lim, Math.min(lim, p.x)), 0, Math.max(-lim, Math.min(lim, p.z)));
    if (g.nav?.active) return g.nav.nearestFree(p) || p;
    if (standable(g, p)) return p;
    let best = null, bd = Infinity;
    for (const q of g.world.coverSpots || []) { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; best = q; } }
    return best ? new THREE.Vector3(best.x, 0, best.z) : p;
  }
  /** A bush on the forward edge of our half, to sit in and spot from (also the artillery's fallback spots). */
  pickBush(near, far) {
    const v = this.v, dirZ = v.team === 0 ? -1 : 1;
    const cover = this.g.world.coverSpots?.length ? this.g.world.coverSpots : null;
    const pool = cover && this.rng() < 0.7 ? cover : this.g.world.bushes;
    const cands = pool.filter((b) => (b.z - CAP.y) * -dirZ > near && (b.z - CAP.y) * -dirZ < far && Math.abs(b.x) < 320 && !this.team.claimed(b, 10, this));
    if (!cands.length) return null;
    const b = cands[Math.floor(this.rng() * cands.length)];
    return new THREE.Vector3(b.x, 0, b.z);
  }

  // ================================================================ per frame
  update(dt) {
    const v = this.v, g = this.g, now = g.time;
    if (!v.alive) { this.team.claim(this, null); return; }
    if (v.immobile) { this.kitT = (this.kitT || 0) + dt; if (this.kitT > 1.5) { v.useKit(); this.kitT = 0; } } else this.kitT = 0;
    if (v.hp < this.lastHp - 0.5) { this.hitT = now; this.lastActionT = now; this.hitFrom = this.guessShooter(); if (this.beh.kind !== 'retreat') this.tTac = Math.min(this.tTac, 0.15); }
    this.lastHp = v.hp;
    if ((this.tPerc -= dt) <= 0) { this.tPerc = this.cfg.perceptionEvery; this.perceive(); }
    if (this.kind !== 'arty' && (this.tTac -= dt) <= 0) {
      if ((g.aiPlanBudget ?? 1) > 0) { g.aiPlanBudget = (g.aiPlanBudget ?? 1) - 1; this.tTac = this.cfg.tacticsEvery * (0.85 + 0.3 * this.rng()); this.plan(); }
      else this.tTac = 0;                       // spread re-plans over frames: try again next frame
    }
    if (this.kind === 'arty') this.artyAimFire(dt); else this.aimFire(dt);
    const m = this.kind === 'arty' ? this.artyMove(dt) : this.execute(dt);
    this.drive(dt, m);
  }
  /** Known enemies shooting at us right now: the one that just hit us, and fresh contacts aiming at us. */
  shooters() {
    const v = this.v, out = [], hb = this.team.lastHitBy(v, 8);
    for (const c of this.team.known(3)) if (c.v === hb || (this.team.aimingAt(c) === v && c.pos.distanceTo(v.pos) < 450)) out.push(c);
    if (hb && !out.some((c) => c.v === hb)) { const c = this.team.contact(hb); if (c) out.push(c); }
    // we're spotted: any enemy we know of that is close and has a line to us may be the one shooting
    if (!out.length && this.spotted) {
      for (const c of this.team.known(2)) if (c.pos.distanceTo(v.pos) < 300 && canSee(this.g, c.pos, v.pos)) { out.push(c); if (out.length >= 2) break; }
    }
    return out.sort((a, b) => a.pos.distanceTo(v.pos) - b.pos.distanceTo(v.pos));
  }
  /** Where a hit came from: the enemy the team saw aiming at us, else the nearest known one. */
  guessShooter() {
    const v = this.v, cs = this.team.known(3);
    const aiming = cs.find((c) => this.team.aimingAt(c) === v);
    if (aiming) return aiming.pos.clone();
    let best = null, bd = 450;
    for (const c of cs) { const d = c.pos.distanceTo(v.pos); if (d < bd) { bd = d; best = c; } }
    return best ? best.pos.clone() : null;
  }

  aimFire(dt) {
    const v = this.v, g = this.g, cfg = this.cfg, now = g.time;
    const T = this.los && this.target?.alive ? this.target : null;
    const dist = T ? T.pos.distanceTo(v.pos) : Infinity;
    if (T) {
      // aim point: re-chosen when the target turns to show another face, or the predicted shot went bad
      const to = v.pos.clone().sub(T.pos).setY(0).normalize(), fr = T.forward().dot(to), face = fr > 0.45 ? 'front' : fr < -0.45 ? 'rear' : 'side';
      if (!this.shot || face !== this.shotFace || (now > this.shotT && (this.shot.state === 'bad' || this.shot.state === 'blocked' || this.shot.state === 'maybe')) || now > this.shotT + 4) {
        this.shot = chooseShot(this, T); this.shotT = now + 1.2; this.shotFace = face;
      }
      const p = aimWorld(T, this.shot.local), c = this.team.contact(T);
      const am = v.spec.ammo[this.shot.ammo] || v.spec.ammo.AP;
      if (c && dist < cfg.lead.maxRange) p.addScaledVector(c.vel, (dist / am.speed) * this.leadMul);
      this.jitterT -= dt;
      if (this.jitterT <= 0) {
        const e = (0.25 + dist * 0.01) * cfg.aimWander;
        this.jitter.set(randn(this.rng) * e, randn(this.rng) * e * 0.5, randn(this.rng) * e);
        this.jitterT = 1 + this.rng() * 1.2;
      }
      p.add(this.jitter);
      // glide to the wanted point (a jumpy aim swings the turret, and turret movement blooms the gun)
      if (!this.aimP || this.aimFor !== T) { this.aimP = p.clone(); this.aimFor = T; }
      else this.aimP.lerp(p, 1 - Math.exp(-dt * 7));
      v.input.aim = this.aimP.clone();
    } else {
      this.aimFor = null;
      // no shot: point the gun where trouble is expected (last known enemy, else down the lane)
      const c = this.target && this.team.contact(this.target);
      const look = c && now - c.t < 12 ? c.pos.clone() : this.team.front(this.laneX);
      look.y = g.world.heightAt(look.x, look.z) + 1.5;
      if (look.distanceTo(v.pos) < 15) { const f = v.forward(); look.set(v.pos.x + f.x * 60, v.pos.y + 2, v.pos.z + f.z * 60); }
      v.input.aim = look;
    }
    // the fire check, in order; `hold` names the first thing stopping the shot (debug overlay, tuning)
    const auto = v.weapon.type === 'autocannon';
    let hold = null;
    if (!T) hold = 'no target';
    else if (v.reloadLeft > 0) hold = 'reloading';
    else if (now < this.acqReady || now <= this.firstShot) hold = 'reacting';
    else if ((v.aimError ?? 1) > (auto ? 0.045 : 0.025)) hold = 'turning gun';
    else if (auto ? !(v.dispersion < v.spec.disp * 3.2 && dist < 300 && (T.spec.armor.side < (v.spec.ammo.SP?.pen || v.spec.ammo.AP.pen) * 1.1 || dist < 110)) : !(v.dispersion < v.spec.disp * this.settleNeed(T, dist))) hold = 'aiming';
    else if (v.spec.hydro?.mode === 'siege' && v.hydro.state !== 'on' && dist >= 60) hold = 'siege mode';
    else if (!this.allowFire(T, dist)) hold = `discipline (${this.shot.state})`;
    else if (!(T.spottedBy[v.team] > now) || !g.lineOfSight(v, T)) hold = 'lost sight';     // still spotted and in sight now
    else if (v.elevNeed) hold = 'gun at elevation stop';                                    // the shell would miss
    else if (!this.gunOnTarget()) hold = 'hull rocking';                                    // wait for the barrel to steady
    else if (!g.clearShot(v, T)) { hold = 'ally in the way'; this.friendBlockT = (this.friendBlockT || 0) + dt; }
    if (hold !== 'ally in the way') this.friendBlockT = 0;
    this.hold = hold;   // (see settleNeed for the aim judgement)
    if (T && hold && hold !== 'reloading' && this.g.aiHoldStats) {
      const H = this.g.aiHoldStats[this.cfg.key] ||= {}; H[hold] = (H[hold] || 0) + dt;
      if (hold === 'aiming') { const A = this.g.aiHoldStats[this.cfg.key + ':aiming'] ||= { n: 0, spd: 0, yaw: 0, tur: 0, disp: 0, need: 0, beh: {} }; A.n++; A.spd += Math.abs(v.speed); A.yaw += Math.abs(v.yawRate); A.tur += Math.abs(v.turretRate); A.disp += v.dispersion / v.spec.disp; A.need += this.settleNeed(T, dist); A.beh[this.beh.kind] = (A.beh[this.beh.kind] || 0) + 1; }
    }
    if (!hold) {
      v.ammo = this.shot.ammo;
      if (g.fire(v)) { this.peekPos = v.pos.clone(); this.shotsHere++; this.lastActionT = now; this.shotT = 0; }
    }
    if (v.magazine && !this.los && v.magLeft <= v.weapon.mag * 0.5) v.topUp();
  }
  /**
   * Is the barrel steady? The turret may have reached its aim while the hull is still pitching from braking or
   * a bump, which throws the shell into the ground; a player waits for the reticle to stop bouncing. Measured as
   * how fast the barrel's world direction is still moving (rad/s), against the difficulty's tolerance.
   */
  gunOnTarget() {
    const v = this.v, now = this.g.time, { origin, dir } = v.muzzleRay(), prev = this.barrelDir, prevL = this.lineDir, pt = this.barrelT;
    const line = v.input.aim.clone().sub(origin).normalize();         // where the gun should be going (it may be tracking)
    this.barrelDir = dir; this.lineDir = line; this.barrelT = now;
    if (!prev || now - pt > 0.2 || now === pt) return false;           // need two recent samples
    // the barrel's own motion minus the motion of the line to the target: what's left is the hull bouncing
    const wobble = dir.clone().sub(prev).sub(line.clone().sub(prevL)).length() / (now - pt);
    return wobble < (this.cfg.aimTolerance ?? 0.04);
  }
  /**
   * How settled the aim must be before firing (x the gun's best dispersion): the difficulty's standard, relaxed
   * point-blank, and relaxed after waiting aimWaitMax with a loaded gun on target (the shot may not get better).
   */
  settleNeed(T, dist) {
    const cfg = this.cfg, now = this.g.time, v = this.v;
    if (v.reloadLeft > 0 || (v.aimError ?? 1) > 0.03) { this.readySince = 0; this.dispBest = 0; return cfg.aimSettle; }
    this.readySince ||= now;
    if (dist < 80) {   // point-blank: the circle is far smaller than the tank, take the shot (moving or not)
      const half = Math.min(T.spec.dims.W, T.spec.dims.H + T.spec.dims.th) * 0.5, perUnit = (v.spec.disp * dist) / 100;
      return Math.max(cfg.aimSettle, Math.min(6, (half * 0.85) / Math.max(1e-3, perUnit)), dist < 60 ? 2.2 : 0);
    }
    // judged: fire as soon as the aiming circle at this range fits inside the target (a good player doesn't wait
    // for a perfect aim on a big, close tank); aimFit < 1 demands a comfortable fit
    if (cfg.aimFit) {
      const half = Math.min(T.spec.dims.W, T.spec.dims.H + T.spec.dims.th) * 0.5, perUnit = (v.spec.disp * dist) / 100;
      const fits = (half * cfg.aimFit) / Math.max(1e-3, perUnit);
      if (fits > cfg.aimSettle) return Math.min(3, fits);
    }
    if (now - this.readySince > cfg.aimWaitMax) return Math.max(cfg.aimSettle, 2.4);
    // tracking a moving target keeps the circle open: once it has stopped shrinking, that is as good as it gets
    const d = v.dispersion / v.spec.disp;
    if (!this.dispBest || d < this.dispBest - 0.03) { this.dispBest = d; this.dispBestT = now; }
    if (cfg.aimSettle < 1.6 && now - this.dispBestT > 0.35 && d < 2.4) return Math.max(cfg.aimSettle, d + 0.02);
    return cfg.aimSettle;
  }
  /** Fire discipline: skip shots that will bounce when a better one is coming; don't give away a hidden scout. */
  allowFire(T, dist) {
    const cfg = this.cfg, now = this.g.time, st = this.shot.state, v = this.v;
    if (st === 'blocked' && cfg.fireDiscipline >= 1) { this.groundBlockT = (this.groundBlockT || 0) + 0.05; return false; }
    this.groundBlockT = 0;
    if (st === 'bad' && cfg.fireDiscipline >= 1) {
      this.badSince ||= now;
      if (this.visible > 1 && now - this.badSince < 3) { this.avoid.set(T, now + 4); this.tPerc = 0; return false; }   // switch to a target we can hurt
      if (cfg.fireDiscipline >= 2 && now - this.badSince < 2.5) return false;                                   // wait for it to turn
    } else this.badSince = 0;
    if (this.beh.kind === 'observe' && cfg.fireDiscipline >= 1 && !this.spotted && T.cls !== 'spg' && T.hp > v.spec.ammo.AP.dmg * 1.05 && dist > 110) return false;
    return true;
  }

  /** Where to drive for the current behaviour: { target, throttle, faceDir, danger }. */
  execute(dt) {
    const v = this.v, g = this.g, b = this.beh, now = g.time, team = this.team;
    const T = this.target?.alive ? this.target : null;
    const arrived = (p, r = 6) => p && Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < r;
    // the front (thickest armour) toward whoever is actually shooting at us, else our target, else the front line
    const faceThreat = () => {
      const sh = this.shooters()[0], c = T && team.contact(T);
      const p = sh ? sh.pos : this.los && T ? T.pos : c ? c.pos : team.front(this.laneX);
      return p.clone().sub(v.pos).setY(0).normalize();
    };
    switch (b.kind) {
      case 'engage': return this.engageMove(T);
      case 'retreat': {
        // fighting retreat: get out of the shooters' sight, front armour toward them, firing back when it pays
        if (b.reverseT > 0) { b.reverseT -= dt; return { throttle: -0.8, faceDir: faceThreat() }; }
        const sh = this.shooters()[0];
        if (b.dest && !b.arrivedT && !arrived(b.dest, 7)) {
          if (!sh || !this.cfg.retreat.toCover) return { target: b.dest, throttle: 1, noStop: true };   // nobody on us: just go
          // under fire: return fire while the shooter reloads, otherwise back up into cover with the front toward it
          const shooterReloading = now - sh.lastShotT < (sh.v.spec.reload || 8) * 0.6;
          if (T && this.los && v.reloadLeft < 0.3 && shooterReloading) return { throttle: 0, faceDir: sh.pos.clone().sub(v.pos).setY(0).normalize() };
          return { target: b.dest, throttle: -0.85, reverse: true, noStop: true };
        }
        // in cover: peek out to fire when loaded, back in to reload; stay until it has been quiet for a while
        b.arrivedT ||= now;
        if (now - b.arrivedT > 10 && now - this.hitT > 8) { b.done = true; this.tTac = 0; }
        const look = sh || (T && team.contact(T));
        if (look && v.reloadLeft < 0.5 && this.cfg.cover.reloadInCover) {
          b.peek ||= this.snap(b.dest.clone().add(look.pos.clone().sub(b.dest).setY(0).normalize().multiplyScalar(9)));
          if (!this.los && !arrived(b.peek, 3)) return { target: b.peek, throttle: 0.6 };
          return { throttle: 0, faceDir: look.pos.clone().sub(v.pos).setY(0).normalize() };
        }
        if (b.dest && !arrived(b.dest, 4)) return { target: b.dest, throttle: -0.7, reverse: true, noStop: true };
        return { throttle: 0, faceDir: faceThreat() };
      }
      case 'defend': case 'capture': {
        const dCap = Math.hypot(v.pos.x - CAP.x, v.pos.z - CAP.y);
        if (b.holdSpot && !(g.cap.team !== v.team && g.cap.progress[1 - v.team] > 0)) {   // hold the approach until they reach the flag
          if (v.pos.distanceTo(b.holdSpot) < 6) return { throttle: 0, faceDir: faceThreat() };
          return { target: b.holdSpot, throttle: 1 };
        }
        if (dCap < CAP_R * 0.7) return { throttle: 0, faceDir: faceThreat() };
        return { target: this.capSpot, throttle: 1 };
      }
      case 'flank': {
        const job = team.job(this), E = job?.kind === 'flank' ? job.enemy : null, c = E && team.contact(E);
        if (!c || now - c.t > 12) { b.done = true; this.tTac = 0; return { throttle: 0 }; }
        const f = new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading)), r = new THREE.Vector3(Math.sin(c.heading), 0, Math.cos(c.heading));
        const R = this.kind === 'scout' ? 90 : 105;
        // in position: the flanked enemy (or any enemy in sight) shows us its side or rear -> stop and shoot
        if (T && this.los && T.pos.distanceTo(v.pos) < 260) {
          const to = v.pos.clone().sub(T.pos).setY(0).normalize(), tf = T.forward().dot(to);
          if (Math.abs(tf) < 0.6 || tf < -0.4) return { throttle: 0, faceDir: to.negate() };
        }
        const p = this.snap(c.pos.clone().addScaledVector(r, job.side * R * 0.9).addScaledVector(f, -R * 0.35));
        return { target: p, throttle: 1, noStop: true, danger: this.cfg.flank.safeRoute ? this.dangerFn(E) : null };
      }
      case 'protect': {
        const job = team.job(this);
        if (job?.kind !== 'protect' || !job.ally.alive) { b.done = true; this.tTac = 0; return { throttle: 0 }; }
        const c = team.contact(job.enemy), ally = job.ally;
        if (T === job.enemy && this.los && T.pos.distanceTo(v.pos) < this.range * 1.6) return this.engageMove(T);
        const toE = c ? c.pos.clone().sub(ally.pos).setY(0).normalize() : new THREE.Vector3(0, 0, -team.dirHome);
        const p = this.snap(ally.pos.clone().addScaledVector(toE, 12).add(new THREE.Vector3(-toE.z, 0, toE.x).multiplyScalar(this.strafe * 22)));
        return { target: p, throttle: 1 };
      }
      default: {   // advance, overwatch, scout, observe, hunt
        if (!b.dest) { b.done = true; return { throttle: 0 }; }
        if (arrived(b.dest, b.kind === 'hunt' ? 14 : 5)) {
          b.arrivedT ||= now;
          if (b.kind === 'hunt') { b.done = true; this.lastSeen = null; }
          if ((b.kind === 'scout' || b.kind === 'observe') && now - b.arrivedT > b.hold) b.done = true;
          if (b.kind === 'scout' && this.spotted && now - b.arrivedT > 2) b.done = true;   // seen: relocate
          if (b.done) this.tTac = 0;
          // TDs in position with a target: casemate swings onto it
          const face = T && this.los ? T.pos.clone().sub(v.pos).setY(0).normalize() : faceThreat();
          return { throttle: 0, faceDir: face, hold: true };
        }
        return { target: b.dest, throttle: 1 };
      }
    }
  }
  /** Danger map for a flanking route: keep out of known enemies' gun arcs and away from them. */
  dangerFn(E) {
    const cs = this.team.known(15).map((c) => ({ x: c.pos.x, z: c.pos.z, fx: Math.cos(c.aimYaw ?? c.heading), fz: -Math.sin(c.aimYaw ?? c.heading), me: c.v === E }));
    return (x, z) => {
      let d = 0;
      for (const c of cs) {
        const dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz);
        if (l > 320 || l < 1) continue;
        const front = (dx * c.fx + dz * c.fz) / l;
        d += (front > 0.5 ? 7 : 1.2) * (1 - l / 320);
      }
      return d;
    };
  }
  /** Positioning while fighting a target, by role. Includes reloading behind cover and peeking back out. */
  engageMove(T) {
    const v = this.v, g = this.g, cfg = this.cfg, now = g.time, b = this.beh;
    if (!T) return { throttle: 0 };
    const c = this.team.contact(T), tp = this.los ? T.pos : c ? c.pos : T.pos;   // never the live position of an unseen tank
    const to = tp.clone().sub(v.pos).setY(0), dist = to.length(), dirTo = to.clone().normalize(), perp = new THREE.Vector3(-dirTo.z, 0, dirTo.x);
    const k = this.kind;
    // empty magazine and a long refill: pull back (scouts break contact)
    const dry = v.magazine && v.magReloading && v.reloadLeft > 3 && dist < 320;
    if (dry && k === 'scout') return { target: v.pos.clone().addScaledVector(dirTo, -45).addScaledVector(perp, this.strafe * 30), throttle: 1 };
    if (dry) return { throttle: -0.7, faceDir: dirTo };
    // reload behind hard cover, peek out when (nearly) loaded
    if (cfg.cover.reloadInCover && !this.sloppy && k !== 'scout' && k !== 'sniper' && !(v.magazine && !v.magReloading)) {
      if (v.reloadLeft > 3.2 && dist < 380) {
        if (!b.cover || now > b.coverT) {
          const threats = this.team.known(4).filter((x) => x.pos.distanceTo(v.pos) < 380).map((x) => x.pos);
          b.cover = findCover(this, { threats: threats.length ? threats : [tp], mode: 'hidden', radius: 32, samples: cfg.cover.samples, soft: false })?.p || null;
          b.coverT = now + 5;
        }
        if (b.cover) { b.peeking = false; return { target: b.cover, throttle: 1, faceDir: Math.hypot(b.cover.x - v.pos.x, b.cover.z - v.pos.z) < 4 ? dirTo : null }; }
      } else if (b.cover && this.peekPos && !this.los) {
        if (cfg.cover.peek === 'timed' && c) {   // wait in cover while it is loaded and aiming at us; go as soon as it fires
          const loaded = now - c.lastShotT > (T.spec.reload || 8) * 0.85;
          if (loaded && this.team.aimingAt(c) === v && now - (b.waitT ||= now) < 3) return { throttle: 0, faceDir: dirTo };
        }
        if (v.reloadLeft < (cfg.cover.peek === 'timed' ? 0.7 : 0.3)) {
          b.waitT = 0;
          if (Math.hypot(this.peekPos.x - v.pos.x, this.peekPos.z - v.pos.z) < 6) { b.cover = null; this.peekPos = null; }   // back out and still no sight: fight normally
          else return { target: this.peekPos, throttle: 1, noStop: true };
        }
        return { throttle: 0, faceDir: dirTo };
      }
    }
    const facing = c ? new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading)).dot(dirTo.clone().negate()) : 0;   // >0: it faces us
    if ((k === 'sniper') || (v.spec.traverse && k !== 'assault')) return { throttle: dist < 40 ? -0.5 : 0, faceDir: dirTo };
    if (k === 'assault') {
      if (dist > this.range + 30 && dist > 170) return { target: tp, throttle: 1 };
      return { throttle: dist < this.range - 45 ? -0.6 : 0, faceDir: dirTo };
    }
    if (k === 'scout') {
      // never trade head-on with a heavy gun: slide sideways out of its arc; otherwise circle at range
      if ((T.cls === 'heavy' || T.cls === 'td') && facing > 0.6 && dist < 200 && cfg.retreat.odds) return { target: v.pos.clone().addScaledVector(perp, this.strafe * 40).addScaledVector(dirTo, -30), throttle: 1 };
      return { target: tp.clone().addScaledVector(perp, this.strafe * 55).addScaledVector(dirTo, -this.range * 0.6), throttle: 1 };
    }
    if (k === 'second') {
      if (dist < 120 && dist > 60 && !this.shooters().some((c) => c.v === T)) return { throttle: -0.7, faceDir: dirTo, angle: true };
      if (dist <= 120) return { throttle: 0, faceDir: dirTo, angle: true };
      if (dist > this.range + 40) return { target: tp, throttle: 1 };
      return { throttle: 0, faceDir: dirTo, angle: true };
    }
    if (k === 'front') {
      if (dist > this.range + 25 && !(T.cls === 'light' && dist > 120)) return { target: tp, throttle: 1 };   // don't chase lights
      if (dist < this.range - 35) return { throttle: -0.7, faceDir: dirTo, angle: true };
      return { throttle: 0, faceDir: dirTo, angle: true };
    }
    // medium
    if (dist > this.range + 25) {
      const off = T.cls === 'heavy' && facing > 0.5 && cfg.flank.weight > 0 ? 45 : 0;       // approach a heavy off its nose
      return { target: tp.clone().addScaledVector(perp, this.strafe * off), throttle: 1 };
    }
    if (dist < this.range - 30) return { throttle: -0.7, faceDir: dirTo };
    const w = T.cls === 'heavy' && facing > 0.5 && cfg.flank.weight > 0 ? 45 : 30;
    return { target: v.pos.clone().addScaledVector(perp, this.strafe * w), throttle: 0.6 };
  }

  // ================================================================ driving (steering, avoidance, routes, stuck)
  route(dest, danger, dt) {
    const v = this.v, g = this.g, now = g.time, nav = g.nav;
    if (!nav?.active) {          // city streets / canyon ramps
      if (!g.world.city && !g.world.canyon) return dest;
      this.wpT = (this.wpT || 0) - dt;
      if (this.wpT <= 0 || !this.wp || this.wpGoal?.distanceToSquared(dest) > 25) { this.wp = g.world.waypoint(v.pos, dest); this.wpGoal = dest.clone(); this.wpT = 0.5; }
      return this.wp;
    }
    const dk = danger ? `d${Math.floor(now / 4)}` : '';
    if (!this.path || this.pathGoal.distanceToSquared(dest) > 144 || now > this.pathT || this.pathDk !== dk) {
      const r = nav.find(v.pos, dest, danger, dk, g.world.mapAI?.layer(this));
      if (r.path) { this.path = r.path; this.pi = 0; this.pathGoal = dest.clone(); this.pathT = now + 6; this.pathDk = dk; }
      else if (!r.ok) {
        this.log('path-fail', `no route to ${dest.x.toFixed(0)},${dest.z.toFixed(0)}`);
        this.path = null; this.beh.done = true; this.tTac = 0;
        return dest;
      }
    }
    if (this.path?.length) {
      while (this.pi < this.path.length - 1 && Math.hypot(this.path[this.pi].x - v.pos.x, this.path[this.pi].z - v.pos.z) < 8) this.pi++;
      return this.path[this.pi];
    }
    return dest;
  }
  drive(dt, m) {
    const v = this.v, g = this.g, cfg = this.cfg;
    let { target = null, throttle = 1, faceDir = null } = m;
    const T = this.target?.alive && this.los ? this.target : null;
    const to = T ? T.pos.clone().sub(v.pos).setY(0) : null;
    this.strafeT -= dt;
    if (this.strafeT <= 0) { this.strafe *= -1; this.strafeT = 5 + this.rng() * 5; }
    const holding = this.beh.kind === 'defend' || this.beh.kind === 'capture' || this.beh.kind === 'retreat';
    // gun can't reach the target (depression/elevation): drive to a better firing position
    if (T && v.elevNeed && !holding && this.kind !== 'arty') {
      this.elevT = (this.elevT || 0) + dt;
      // target below the gun: roll forward onto a crest, except point-blank where backing off gives the angle
      const toward = v.elevNeed < 0 ? (to.length() < 30 ? -1 : 1) : -1;
      faceDir = null;
      target = this.elevT > 4 ? v.pos.clone().add(new THREE.Vector3(-to.z, 0, to.x).normalize().multiplyScalar(this.strafe * 25)) : null;
      if (!target) {
        const want = Math.atan2(-to.z, to.x), diff = wrap(want - v.heading), facing = Math.abs(diff) < Math.PI / 2;
        throttle = 0.65 * toward * (facing ? 1 : -1);
        faceDir = facing ? to.clone().normalize() : to.clone().normalize().negate();
      }
      if (this.elevT > 8) this.elevT = 0;
    } else this.elevT = 0;
    // detour around something we got stuck on
    if (this.detour) {
      if (!target || this.detourT <= 0 || Math.hypot(this.detour.x - v.pos.x, this.detour.z - v.pos.z) < 5) { this.detour = null; this.lastDetourSide = this.detourSide; }
      else { this.detourT -= dt; target = this.detour; faceDir = null; throttle = 1; }
    }
    // loaded with a target in sight: freeze (no driving, no hull turning) until the shot is off, so the aim settles
    let freeze = false;
    if (T && cfg.fireDiscipline >= 1 && !this.detour && this.unstick <= 0 && this.kind !== 'scout' && v.reloadLeft < 0.4 && !m.noStop && !(v.magazine && v.magReloading)) {
      const urgentCap = this.beh.kind === 'defend' && g.cap.progress[1 - v.team] > 45;
      const dist = to.length();
      if (!urgentCap && dist > 12 && dist < 420 && this.g.time > this.firstShot) {
        this.stopT = (this.stopT || 0) + dt;
        if (this.stopT < cfg.aimWaitMax + 1.5) { throttle = 0; target = null; freeze = true; }
      }
    } else if (v.reloadLeft > 1) this.stopT = 0;
    // we see it but our gun can't clear the ground in between: roll forward onto the crest
    if (T && (this.groundBlockT || 0) > 1 && !this.detour && this.unstick <= 0 && v.reloadLeft < 1) {
      target = v.pos.clone().add(to.clone().normalize().multiplyScalar(12)); throttle = 0.6; faceDir = null;
      if (this.groundBlockT > 6) this.groundBlockT = 0;
    }
    // an ally blocks the shot: sidestep to clear the line (instead of waiting behind it)
    if (T && (this.friendBlockT || 0) > 1 && !this.detour && this.unstick <= 0) {
      const d = to.clone().normalize();
      target = v.pos.clone().add(new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(this.strafe * 14)); throttle = 0.7; faceDir = null;
      if (this.friendBlockT > 5) { this.friendBlockT = 0; this.strafe *= -1; }
    }
    if (target && !this.detour && (throttle > 0 || m.reverse)) target = this.route(target, m.danger, dt);
    this.drivingTo = target;
    let steer = 0;
    if (faceDir) {
      let ang = 0;
      if (m.angle || (v.cls === 'heavy' && !v.elevNeed && T)) ang = 0.42 * cfg.angling * this.angleSide();   // armour angled at the threat
      const want = Math.atan2(-faceDir.z, faceDir.x) + ang, err = wrap(want - v.heading);
      // dead zone: don't chase small bearing changes (turning the hull blooms the aim); casemates need it tighter;
      // frozen for a shot: only turn if the gun can't otherwise reach the target
      const dead = v.spec.traverse ? Math.min(0.12, v.spec.traverse * 0.5) : 0.2;   // a casemate must get the target inside its arc
      if ((Math.abs(err) < dead && !v.arcNeed) || (freeze && !v.arcNeed && Math.abs(err) < 0.9)) faceDir = null;
      else { steer = Math.max(-1, Math.min(1, -err * 2.5)); if (Math.abs(steer) < 0.15) steer = 0; }
    }
    if (!faceDir && target && m.reverse && throttle < 0) {
      // backing up: point the tail at the target so the front stays toward the enemy
      if (Math.hypot(target.x - v.pos.x, target.z - v.pos.z) < 4) throttle = 0;
      else {
        const want = Math.atan2(-(target.z - v.pos.z), target.x - v.pos.x) + Math.PI, diff = wrap(want - v.heading);
        steer = Math.max(-1, Math.min(1, -diff * 2.2));
        if (Math.abs(diff) > 1.3) throttle = Math.max(throttle, -0.2);
      }
    } else if (!faceDir && target) {
      if (Math.hypot(target.x - v.pos.x, target.z - v.pos.z) < 6) throttle = 0;
      else {
        const want = Math.atan2(-(target.z - v.pos.z), target.x - v.pos.x), diff = wrap(want - v.heading);
        steer = Math.max(-1, Math.min(1, -diff * 2.2));
        if (Math.abs(diff) > 1.3) throttle = Math.min(throttle, 0.15);
      }
    }
    // obstacle and teammate avoidance
    if (throttle > 0.2) {
      const f = v.forward(), ax = v.pos.x + f.x * 9, az = v.pos.z + f.z * 9;
      for (const c of g.world.near(ax, az)) {
        if (c.kind === 'tree' && (c.ref.fallen || v.cls === 'heavy')) continue;
        if (c.h !== undefined && c.h <= v.climb) continue;
        if ((ax - c.x) ** 2 + (az - c.z) ** 2 < (c.r + v.radius + 1) ** 2) { steer = this.strafe; throttle = 0.45; break; }
      }
      for (const o of g.vehicles) {
        if (o === v || !o.alive) continue;
        if ((ax - o.pos.x) ** 2 + (az - o.pos.z) ** 2 < (o.radius + v.radius + 1) ** 2) { steer = this.strafe; throttle = 0.4; break; }
      }
    }
    // Swedish tank destroyer: siege mode while holding a firing spot, travel mode before moving off
    if (v.spec.hydro?.mode === 'siege') {
      const h = v.hydro;
      if (T && !holding && this.unstick <= 0 && v.pos.distanceTo(T.pos) > 60 && this.beh.kind !== 'flank') throttle = 0;
      if (Math.abs(throttle) > 0.25 || this.unstick > 0) { this.stillT = 0; if (h.want && h.k >= 1) v.toggleSiege(); }
      else { this.stillT = (this.stillT || 0) + dt; if (!h.want && h.k <= 0 && this.stillT > 1.2 && T) v.toggleSiege(); }
    }
    // stuck: not moving, or driving without getting closer to the goal
    if (Math.abs(throttle) > 0.3 && Math.abs(v.speed) < 0.4 && !v.hydro?.busy) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt);
    if (target && !this.detour) {
      const d = Math.hypot(target.x - v.pos.x, target.z - v.pos.z);
      this.progressT += dt;
      if (this.progressT > 5) { if (d > 15 && d > this.progressD - 4 && throttle > 0.3) this.stuck = 2; this.progressD = d; this.progressT = 0; }
    }
    if (this.stuck > 1.8) {
      this.stuck = 0; this.unstick = 1.0;
      const goal = target || this.capSpot;
      this.detour = this.planDetour(goal);
      this.detourT = 7; this.path = null;
      if (!this.detour) this.strafe *= -1;
      const now = g.time;
      this.stuckEvents = (this.stuckEvents || []).filter((t) => now - t < 12); this.stuckEvents.push(now);
      if (this.stuckEvents.length >= 3) { if (cfg.mapLearn) g.world.mapAI?.hurt(v.team, v.pos.x, v.pos.z, 2.5, 1); this.log('stuck', `stuck ${this.stuckEvents.length}× in 12 s at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}`); this.stuckEvents.length = 0; this.beh.done = true; this.tTac = 0; }
    }
    if (this.unstick > 0) { this.unstick -= dt; throttle = -0.8; steer = -(this.detourSide || this.strafe); }
    v.input.throttle = throttle;
    v.input.steer = steer;
  }
  /**
   * Which way to angle the hull: kept per target (flipping it swings the hull and blooms the aim). Hard turns
   * the front toward a second known threat, so neither enemy sees the side.
   */
  angleSide() {
    const T = this.target, now = this.g.time;
    if (this.angleFor === T && now < this.angleUntil) return this.angleS;
    let s = this.rng() < 0.5 ? -1 : 1;
    if (this.cfg.angling >= 1 && T) {
      const v = this.v, other = this.team.known(4).find((c) => c.v !== T && c.pos.distanceTo(v.pos) < 400);
      if (other) { const a = T.pos.clone().sub(v.pos), b = other.pos.clone().sub(v.pos); s = a.x * b.z - a.z * b.x > 0 ? -1 : 1; }
    }
    this.angleFor = T; this.angleUntil = now + 12; this.angleS = s;
    return s;
  }
  /** Is the straight drive from (ax, az) to (bx, bz) clear of solid obstacles? */
  pathClear(ax, az, bx, bz) {
    const v = this.v, w = this.g.world, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 2.5));
    if (!w.drivable(ax, az, bx, bz)) return false;
    for (let i = 1; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
      if (Math.abs(x) > MAP / 2 - 15 || Math.abs(z) > MAP / 2 - 15 || w.groundAt(x, z) === 2) return false;
      if (w.city?.inBuilding(x, z, v.radius * 0.8)) return false;
      for (const c of w.near(x, z)) {
        if ((c.kind === 'tree' && (c.ref.fallen || v.cls === 'heavy')) || (c.h !== undefined && c.h <= v.climb)) continue;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + v.radius * 0.9) ** 2) return false;
      }
    }
    return true;
  }
  /** Stuck: pick a detour point to the side that is clear and still heads roughly toward the goal. */
  planDetour(goal) {
    const v = this.v, base = Math.atan2(-(goal.z - v.pos.z), goal.x - v.pos.x);
    let best = null, bs = -Infinity;
    for (const off of [0.6, -0.6, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
      for (const dist of [18, 30]) {
        const a = base + off, x = v.pos.x + Math.cos(a) * dist, z = v.pos.z - Math.sin(a) * dist;
        if (!this.pathClear(v.pos.x, v.pos.z, x, z)) continue;
        const score = -Math.hypot(goal.x - x, goal.z - z) - Math.abs(off) * 4 + (Math.sign(off) === this.lastDetourSide ? 6 : 0);
        if (score > bs) { bs = score; best = new THREE.Vector3(x, 0, z); this.detourSide = Math.sign(off); }
      }
    }
    return best;
  }

  // ================================================================ artillery
  /**
   * Artillery targeting: only enemies the team has spotted, inside the gun's range, that a real shell can
   * reach (same shell simulation as the player's aiming line); blocked lanes are skipped for a few seconds.
   * Nations pick differently; Normal/Hard also weigh threats (capturing, shooting an ally, the focus target)
   * and avoid shelling the same tank again and again when better shots exist.
   */
  artyChoose() {
    const v = this.v, g = this.g, A = v.spec.arty, now = g.time, nat = v.spec.nation, C = this.cfg.artillery;
    const keep = this.artyShot?.T;
    if (nat === 'france' && keep?.alive && keep.spottedBy[v.team] > now && v.magLeft < v.weapon.mag && v.magLeft > 0) return;
    const W = { light: 1, medium: 2, heavy: 3, td: 3, spg: 2.5 };
    const cands = [];
    for (const T of g.vehicles) {
      if (!T.alive || T.team === v.team || !(T.spottedBy[v.team] > now)) continue;
      if ((this.blocked?.get(T) || 0) > now) continue;
      const d = Math.hypot(T.pos.x - v.pos.x, T.pos.z - v.pos.z);
      if (d < A.minRange + 10 || d > A.maxRange * 0.97) continue;
      const slow = Math.abs(T.speed) < 2, dmgd = 1 - T.hp / T.spec.hp;
      let sc;
      if (nat === 'usa') sc = W[T.cls] * 120 + dmgd * 150 + (slow ? 220 : 0) - d * 0.3;
      else if (nat === 'ussr') sc = -d * 0.6 + (slow ? 90 : 0) + dmgd * 120;
      else sc = -d + dmgd * 160 + (slow ? 60 : 0) + W[T.cls] * 20;
      if (C.threatAware) {
        const c = this.team.contact(T);
        if (Math.hypot(T.pos.x - CAP.x, T.pos.z - CAP.y) < CAP_R && g.cap.team === T.team) sc += 160;
        if (c && this.team.aimingAt(c)) sc += 60;
        if (this.team.focus === T) sc += 50;
      }
      // self-defence first: an enemy closing on us is the target, if a shell can reach it (min range 45 m)
      if (d < 320) sc += 350 + (320 - d) * 2;
      const prev = this.shotsAt?.get(T);
      if (C.repeatPenalty && prev && now - prev.t < 40) sc -= C.repeatPenalty * Math.min(3, prev.n);
      cands.push([T, sc]);
    }
    cands.sort((a, b) => b[1] - a[1]);
    for (const [T] of cands.slice(0, 4)) {
      if (this.reachable(T, T.pos.clone().setY(T.pos.y + 0.6))) {
        const L = C.leadSpread, e = C.aimErr;
        this.artyShot = { T, err: new THREE.Vector3((this.rng() - 0.5) * e, 0, (this.rng() - 0.5) * e), lead: L[0] + this.rng() * (L[1] - L[0]) };
        this.targetWhy = 'best artillery target';
        return;
      }
      (this.blocked ||= new Map()).set(T, now + 6);
    }
    this.artyShot = null;
  }
  reachable(T, point) {
    const v = this.v, A = v.spec.arty, o = v.pos.clone().setY(v.pos.y + v.spec.dims.H + v.spec.dims.th * 0.5);
    const sol = v.artySolve(o, point);
    if (sol.status !== 'ok') return false;
    const h = Math.atan2(-(point.z - o.z), point.x - o.x);
    const dir = new THREE.Vector3(Math.cos(h) * Math.cos(A.angle), Math.sin(A.angle), -Math.sin(h) * Math.cos(A.angle));
    const tr = this.g.traceArty(o, dir.multiplyScalar(sol.v), A.g, v, 1 / 15);
    return this.goodImpact(tr, T, point);
  }
  goodImpact(tr, T, point) {
    const v = this.v, A = v.spec.arty;
    if (tr.kind === 'tank' && tr.vehicle?.team === v.team) return false;
    const near = Math.hypot(tr.point.x - point.x, tr.point.z - point.z) < Math.max(5, A.splash * 0.9);
    if (!(near || (tr.kind === 'tank' && tr.vehicle === T))) return false;
    return !this.g.vehicles.some((o) => o.alive && o.team === v.team && o !== v && o.pos.distanceTo(tr.point) < A.splash + 2);
  }
  artyAimFire(dt) {
    const v = this.v, g = this.g, A = v.spec.arty;
    this.artyT = (this.artyT ?? 0) - dt;
    if (this.artyT <= 0) { this.artyT = 0.7; this.artyChoose(); }
    const S = this.artyShot;
    if (!S || !S.T.alive || !(S.T.spottedBy[v.team] > g.time)) {
      const f = v.forward();
      v.input.aim = new THREE.Vector3(v.pos.x + f.x * 200, v.pos.y, v.pos.z + f.z * 200);
      this.target = null;
      return;
    }
    this.target = S.T;
    // lead by the speed the team observed x the flight time (with an error, like a player's judgement)
    const T = S.T, fl = v.artySol?.t ?? 4, c = this.team.contact(T);
    const tv = c ? c.vel.clone().multiplyScalar(fl * S.lead) : V();
    const point = T.pos.clone().add(tv).add(S.err).setY(T.pos.y + 0.6);
    v.input.aim = point;
    const nat = v.spec.nation, sol = v.artySol;
    const settled = v.dispersion < v.spec.disp * (nat === 'usa' ? 1.5 : nat === 'france' ? 2.6 : 2.1);
    if (nat === 'usa' && Math.abs(T.speed) > 3 && T.cls !== 'heavy' && T.pos.distanceTo(v.pos) > 320) return;   // waits for a sure shot, unless it's coming for us
    if (v.reloadLeft > 0 || v.shellsLeft <= 0 || !sol || sol.status !== 'ok' || v.arcNeed || (v.aimError ?? 1) > 0.02 || !settled || g.time < this.firstShot) return;
    const { origin, dir } = v.muzzleRay();
    const tr = g.traceArty(origin, dir.multiplyScalar(sol.v), A.g, v, 1 / 15);
    if (!this.goodImpact(tr, T, point)) { (this.blocked ||= new Map()).set(T, g.time + 6); this.artyT = 0; return; }
    if (g.fire(v)) {
      this.shotsHere = (this.shotsHere || 0) + 1;
      const m = (this.shotsAt ||= new Map()), p = m.get(T);
      m.set(T, { n: p && g.time - p.t < 40 ? p.n + 1 : 1, t: g.time });
    }
  }
  /**
   * Artillery positioning. Normally: firing positions well behind our lines near cover, moving after a few shots.
   * Threatened (a spotted enemy closing in, or hit): first choice is to fight - the threat becomes the target
   * while a shell can reach it. It relocates only when it can really get away (the threat is still far and a
   * hidden spot further from it is close), then stops there and keeps firing. Too close to outrun: it stays and
   * shoots; inside the gun's minimum range it backs away facing the threat to get its shot back. Destinations
   * stay well inside the map (no running into the edge).
   */
  artyMove(dt) {
    const v = this.v, g = this.g, nat = v.spec.nation, now = g.time, A = v.spec.arty, edge = MAP / 2 - 60;
    let threat = null, td = this.cfg.artillery.flee;
    for (const c of this.team.known(4)) { const d = c.pos.distanceTo(v.pos); if (d < td) { td = d; threat = c; } }
    const hurt = v.hp < (this.artyHp ?? v.hp) - 1; this.artyHp = v.hp;
    if (hurt) this.hurtT = now;
    const shooter = this.team.lastHitBy(v, 6), sh = shooter && this.team.contact(shooter);
    if (!threat && sh) { threat = sh; td = sh.pos.distanceTo(v.pos); }
    const clamp = (p) => (p ? new THREE.Vector3(Math.max(-edge, Math.min(edge, p.x)), 0, Math.max(-edge, Math.min(edge, p.z))) : p);
    const setBeh = (why, dest) => { this.beh = { kind: 'artillery', since: this.beh.since, why, dest }; };
    if (threat) {
      const away = v.pos.clone().sub(threat.pos).setY(0).normalize(), toThreat = away.clone().negate();
      const canShoot = this.artyShot?.T === threat.v;
      // inside (or about to be inside) the minimum range: back away facing it, to get the shot back
      if (td < A.minRange + 12) { setBeh('too close to shell: backing off'); return { target: clamp(v.pos.clone().addScaledVector(away, 25)), throttle: -0.9, reverse: true }; }
      // can we get away? the threat is still far and a hidden spot further from it is close
      if (!this.escape || now > this.escapeT) {
        this.escapeT = now + 3;
        const c = td > 120 ? findCover(this, { threats: [threat.pos], mode: 'hidden', radius: 90, samples: 6 }) : null;
        this.escape = c && c.p.distanceTo(threat.pos) > td + 10 && Math.abs(c.p.x) < edge - 20 && Math.abs(c.p.z) < edge - 20 ? c.p : null;
      }
      // the sweet spot: loaded (or nearly) with a shell that reaches it -> shoot; during the long reload -> get out of sight
      const loadedSoon = v.reloadLeft < 3 && v.shellsLeft > 0;
      if (this.escape && !(canShoot && loadedSoon)) {
        this.spot = this.escape.clone();                            // the escape point is the new firing spot (never drive back)
        if (Math.hypot(this.escape.x - v.pos.x, this.escape.z - v.pos.z) > 6) { setBeh('relocating out of sight', this.escape); return { target: this.escape, throttle: 1, faceDir: null }; }
        this.spot = this.escape.clone(); this.escape = null;       // made it: this is the new firing spot
      } else {
        // can't get away (or it is our best target): stand and fight, hull toward it if the gun needs it
        setBeh(canShoot ? `self-defence: shelling ${threat.v.name.split(' · ')[0]}` : 'holding: no shot on the threat yet');
        const aimP = canShoot && v.input.aim ? v.input.aim : threat.pos;   // the gun's aim point (with lead), not the tank
        const faceDir = v.arcNeed || !canShoot ? aimP.clone().sub(v.pos).setY(0).normalize() : null;
        return { target: null, throttle: 0, faceDir };
      }
    }
    const foesInRange = this.team.known(1).some((c) => c.pos.distanceTo(v.pos) < v.spec.arty.maxRange);
    this.noLaneT = foesInRange && !this.artyShot ? (this.noLaneT || 0) + dt : 0;
    if (this.noLaneT > 12) { this.noLaneT = 0; this.spot = null; }
    const relocN = { usa: 3, ussr: 6, germany: 4, france: 3 }[nat] || 4;
    const moveNow = this.shotsHere >= relocN && (v.weapon.type !== 'autoloader' || v.magReloading) && v.reloadLeft > 3;
    if (!this.spot || moveNow) {
      this.spot = clamp(this.pickBush(230, 380) || this.snap(new THREE.Vector3(v.pos.x + (this.rng() - 0.5) * 120, 0, (v.team === 0 ? 1 : -1) * (330 + this.rng() * 40))));
      this.shotsHere = 0;
      this.team.claim(this, this.spot);
    }
    setBeh(this.artyShot ? `shelling ${this.artyShot.T.name.split(' · ')[0]}` : 'waiting for spotted targets', this.spot);
    if (Math.hypot(this.spot.x - v.pos.x, this.spot.z - v.pos.z) > 5) return { target: this.spot, throttle: 1, faceDir: null };
    const aim = this.artyShot && v.input.aim;
    const faceDir = aim && v.arcNeed ? aim.clone().sub(v.pos).setY(0).normalize() : null;
    return { target: null, throttle: 0, faceDir };
  }

  /** Debug summary (debug overlay and logs only). */
  debugInfo() {
    const v = this.v, b = this.beh, job = this.team.job(this), T = this.target?.alive ? this.target : null;
    return {
      name: v.name.split(' · ')[0], role: ROLE_NAME[this.kind], difficulty: this.cfg.label,
      behaviour: b.kind + (this.sloppy ? ' (mistake)' : ''), why: b.why || '',
      target: T ? `${T.name.split(' · ')[0]}${this.los ? '' : ' (lost)'} · ${Math.round(this.targetScore || 0)} · ${this.targetWhy || ''}` : '—',
      shot: this.shot && T && this.los ? `${this.shot.name} ${this.shot.ammo} ${this.shot.state}${this.hold && this.hold !== 'reloading' ? ' · holding: ' + this.hold : ''}` : '',
      dest: b.dest ? `${b.dest.x.toFixed(0)}, ${b.dest.z.toFixed(0)}` : '—',
      job: job ? `${job.kind}${job.why ? ': ' + job.why : ''}` : '—',
      hp: `${Math.round((v.hp / v.spec.hp) * 100)}%`, spotted: !!this.spotted,
    };
  }
}

function randn(rng = Math.random) { return (rng() + rng() + rng() - 1.5) / 1.5; }
