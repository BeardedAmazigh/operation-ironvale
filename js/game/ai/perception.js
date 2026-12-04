/**
 * What an AI tank looks at and how it shoots: target scoring, aim point, lead and ammunition.
 * Only spotted enemies with a clear line of sight are ever scored for shooting; lead comes from the speed the
 * team has observed (team.js), not the target's internal velocity; aim points are judged with the same
 * penetration prediction the player's reticle uses (game.predictPen), on a tank that is in plain view.
 */
import * as THREE from 'three';
import { CAP, CAP_R } from '../world.js';

const CLASS_VALUE = { spg: 55, td: 28, heavy: 14, medium: 10, light: 0 };

/** Score a visible enemy for this AI (higher is better). */
export function scoreTarget(ai, T, c, dist) {
  const v = ai.v, cfg = ai.cfg, rnd = ai.rng;
  const hpF = T.hp / T.spec.hp;
  let s;
  const hitMe = ai.team.lastHitBy(v) === T;
  if (cfg.targetModel === 'nearest') s = 100 - dist * 0.35 + (1 - hpF) * 25 + (hitMe ? 25 : 0);
  else {
    const alpha = v.weapon.type === 'autoloader' ? v.spec.ammo.AP.dmg * Math.max(1, v.magLeft) : v.spec.ammo.AP.dmg;
    s = 100 - dist * 0.16;
    if (T.hp <= alpha * 1.05) s += 70;                                   // one shot (or one burst) finishes it
    s += (1 - hpF) * 35 + (CLASS_VALUE[T.cls] ?? 10);
    const aim = ai.team.aimingAt(c || { pos: T.pos, aimYaw: T.heading + T.turretYaw });
    if (aim === v) s += 30; else if (aim && aim.hp < aim.spec.hp * 0.4) s += 22; else if (aim) s += 10;
    // the biggest danger to me: the one that just hit me, one close by, one whose shot can finish me
    if (hitMe) s += 45;
    if (dist < 200) s += (200 - dist) * 0.22;
    if (T.spec.ammo.AP.dmg >= v.hp) s += 28;
    if (Math.hypot(T.pos.x - CAP.x, T.pos.z - CAP.y) < CAP_R && ai.g.cap.team === T.team) s += 40;   // knocks the capture back
    if (c) s -= Math.min(25, c.vel.length() * 1.6) * (cfg.lead.quality < 0.9 ? 1 : 0.5);            // fast movers are hard to hit
    const job = ai.team.job(ai);
    if (job?.enemy === T) s += 45;
    if (ai.team.focus === T) s += 40 * cfg.team.focus;
    if (cfg.targetModel === 'utility+') {
      // which face does it show us, and can our gun get through it?
      const to = v.pos.clone().sub(T.pos).setY(0).normalize(), f = T.forward(), front = f.dot(to);
      const pen = v.spec.ammo.AP.pen;
      if (Math.abs(front) < 0.55) s += 28;                               // side exposed
      else if (front < -0.55) s += 35;                                    // rear exposed
      else if (pen < T.spec.armor.ufp * 1.4 && pen < T.spec.armor.tfront) s -= 35;   // its front will bounce us
    }
  }
  if (ai.target === T) s += 25;                                         // don't flip between targets
  // judgement noise: one value per target held for a few seconds (re-rolled noise each tick would flip-flop)
  let n = ai.noise.get(T);
  if (!n || ai.g.time > n.until) { n = { k: (rnd() - 0.5) * 2 * cfg.targetNoise, until: ai.g.time + 4 + rnd() * 3 }; ai.noise.set(T, n); }
  return s * (1 + n.k);
}

/** Candidate aim points on a target, in its own frame, for the face it shows the shooter. */
function aimCandidates(shooter, T) {
  const d = T.spec.dims, f = T.forward(), r = T.right(), up = new THREE.Vector3(0, 1, 0);
  const to = shooter.pos.clone().sub(T.pos).setY(0).normalize(), front = f.dot(to), side = r.dot(to) > 0 ? 1 : -1;
  const P = (fw, sd, h) => T.pos.clone().addScaledVector(f, fw).addScaledVector(r, sd).addScaledVector(up, h);
  const list = [];
  if (front > 0.45) list.push(['lower plate', P(d.L * 0.44, 0, d.H * 0.32)], ['hull front', P(d.L * 0.4, 0, d.H * 0.7)], ['turret', P(d.tx || 0, 0, d.H + d.th * 0.5)]);
  else if (front < -0.45) list.push(['rear', P(-d.L * 0.45, 0, d.H * 0.6)], ['turret rear', P((d.tx || 0) - d.tl * 0.4, 0, d.H + d.th * 0.5)]);
  else list.push(['side', P(-d.L * 0.05, side * d.W * 0.48, d.H * 0.55)], ['side rear', P(-d.L * 0.3, side * d.W * 0.48, d.H * 0.55)], ['turret side', P(d.tx || 0, side * d.tw * 0.45, d.H + d.th * 0.5)]);
  list.push(['centre', P(0, 0, d.H * 0.75)]);
  return list;
}

/**
 * Pick the aim point and round. Returns { name, local: [fw, side, up], ammo, state } where state is the
 * predicted result for that round ('good' | 'maybe' | 'bad' | 'he' | 'blocked' | 'unknown').
 */
export function chooseShot(ai, T) {
  const v = ai.v, cfg = ai.cfg, g = ai.g, sp = v.spec.ammo;
  const toLocal = (p) => { const o = p.clone().sub(T.pos), f = T.forward(), r = T.right(); return [o.dot(f), o.dot(r), o.y]; };
  let cands = aimCandidates(v, T);
  // point-blank: only points the gun can dip to (otherwise it sits at its depression stop); the turret if none
  const dist = T.pos.distanceTo(v.pos);
  if (dist < 35) {
    const gunY = v.pos.y + v.spec.dims.H + (v.spec.dims.th || 0.6) * 0.6, dep = -(v.spec.depTotal ?? -v.spec.elev[0]) + 0.02;
    const reach = cands.filter(([, p]) => Math.atan2(p.y - gunY, Math.max(1, Math.hypot(p.x - v.pos.x, p.z - v.pos.z))) > dep);
    if (reach.length) cands = reach.some(([n]) => n === 'centre') ? reach : [...reach, reach[reach.length - 1]];
    else cands = [['turret', T.pos.clone().setY(T.pos.y + T.spec.dims.H + (T.spec.dims.th || 0.6) * 0.6)]];
  }
  let pick = cands[cands.length - 1], state = 'unknown';
  if (cfg.aimPoint === 'mixed' && v.spec.disp * T.pos.distanceTo(v.pos) / 100 < 0.7) {
    const r = ai.rng();
    pick = r < 0.35 ? cands[0] : r < 0.55 && cands.length > 2 ? cands[cands.length - 2] : cands[cands.length - 1];
  }
  const ammoKeys = v.weapon.type === 'autocannon' || !cfg.ammoSmart ? ['AP'] : ['AP', 'SP', 'HE'].filter((k) => sp[k] && (k !== 'SP' || v.spLeft > 0));
  let best = null;
  const rank = { good: 3, maybe: 2, he: 1, bad: 0, blocked: -1 };
  if (cfg.aimPoint === 'weak') {
    // small weak spots only when the gun's spread at this range fits on them; otherwise the big plates / centre
    // small weak spots only on a (nearly) still target and when the gun's spread at this range is well inside them;
    // otherwise the middle of the face it shows (a miss costs more than a bounce risk)
    const spread = v.spec.disp * T.pos.distanceTo(v.pos) / 100, small = { 'lower plate': 0.3, turret: 0.45, 'turret side': 0.45, 'turret rear': 0.45, 'side rear': 0.8 };
    const still = Math.abs(T.speed) < 2 && Math.abs(T.yawRate) < 0.15;
    for (const [name, p] of cands) {
      if (small[name] && (!still || spread > small[name])) continue;
      const r = g.predictPen(v, T, p, 'AP');
      if (!best || rank[r.state] > rank[best.state]) best = { name, p, state: r.state, ammo: 'AP' };
      if (r.state === 'good') break;
    }
    if (!best) { const [name, p] = cands[cands.length - 1]; best = { name, p, state: g.predictPen(v, T, p, 'AP').state, ammo: 'AP' }; }   // every spot was too small: take what's left
  } else {
    let r = g.predictPen(v, T, pick[1], 'AP');
    if (r.state === 'blocked' && cfg.aimPoint === 'mixed' && pick !== cands[cands.length - 1]) { pick = cands[cands.length - 1]; r = g.predictPen(v, T, pick[1], 'AP'); }
    best = { name: pick[0], p: pick[1], state: r.state, ammo: 'AP' };
  }
  // round: a special round when it gets through and AP doesn't; HE when nothing penetrates (some damage beats none)
  if (cfg.ammoSmart && best.state !== 'good' && best.state !== 'blocked') {
    if (ammoKeys.includes('SP')) {
      const r = g.predictPen(v, T, best.p, 'SP');
      if (rank[r.state] > rank[best.state] || (sp.SP.kind === 'hesh' && T.spec.armor.side < sp.SP.pen && best.state !== 'good')) { best.state = r.state; best.ammo = 'SP'; }
    }
    if (best.state === 'bad' && ammoKeys.includes('HE')) { best.ammo = 'HE'; best.state = 'he'; }
  } else if (!cfg.ammoSmart) {
    // rough rules (Easy): special rounds sometimes against strong fronts or thin sides
    const S = sp.SP;
    if (v.weapon.type === 'autocannon') { if (S && v.spLeft > 0 && T.spec.armor.side > sp.AP.pen * 0.75) best.ammo = 'SP'; }
    else if (S && v.spLeft > 0 && (S.kind === 'hesh' ? T.spec.armor.side < S.pen * 0.9 && ai.rng() < 0.5 : sp.AP.pen < T.spec.armor.ufp * 1.6 && ai.rng() < 0.5)) best.ammo = 'SP';
  }
  return { name: best.name, local: toLocal(best.p), ammo: best.ammo, state: best.state };
}

/** World point for a local aim offset on a (moving, turning) target. */
export function aimWorld(T, local, out = new THREE.Vector3()) {
  const f = T.forward(), r = T.right();
  return out.copy(T.pos).addScaledVector(f, local[0]).addScaledVector(r, local[1]).setY(T.pos.y + local[2]);
}
