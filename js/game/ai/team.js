/**
 * Team commander: one per team. It holds what the team legitimately knows and hands out jobs.
 *
 * Knowledge comes only from the spotting system (vehicle.spottedBy, what the minimap shows): a contact keeps
 * the last position, hull/turret direction, observed speed and HP from the moment it was last seen, and goes
 * stale afterwards. Shots are "heard" (reload timing) only when the shooter is spotted or close to an ally.
 * Tank counts, team HP and flag progress are on the HUD for everyone, so they count as public.
 *
 * Jobs (Normal and Hard): defenders / capturers for the flag, flankers for enemies busy with an ally,
 * protectors for allies under fire, a focus target, timed pushes; plus claimed positions so allies don't
 * stack on the same rock or drive the same line.
 */
import * as THREE from 'three';
import { CAP, CAP_R, MAP, SPAWN_PLAYER, SPAWN_ENEMY } from '../world.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export class TeamAI {
  constructor(game, team, cfg) {
    this.g = game; this.team = team; this.cfg = cfg;
    this.contacts = new Map();           // enemy vehicle -> contact
    this.jobs = new Map();               // AI -> job
    this.claims = new Map();             // AI -> Vector3
    this.engaged = [];                   // { ally, enemy, t } recent damage between the two
    this.focus = null; this.pushUntil = 0;
    this.home = team === 0 ? new THREE.Vector3(SPAWN_PLAYER.x, 0, SPAWN_PLAYER.y) : new THREE.Vector3(SPAWN_ENEMY.x, 0, SPAWN_ENEMY.y);
    this.dirHome = team === 0 ? 1 : -1;  // +z toward our spawn for team 0
    this.senseT = 0; this.planT = 0.5 + team * 0.5;
    this.laneN = 0;
  }
  get members() { return this.g.ais.filter((a) => a.v.team === this.team && a.v.alive); }
  // ---------------------------------------------------------------- knowledge
  update(dt) {
    const g = this.g, now = g.time;
    if ((this.senseT -= dt) <= 0) {
      this.senseT = 0.25;
      for (const e of g.vehicles) {
        if (e.team === this.team) continue;
        if (!e.alive) { this.contacts.delete(e); continue; }
        if (!(e.spottedBy[this.team] > now)) continue;
        let c = this.contacts.get(e);
        if (!c) { c = { v: e, pos: e.pos.clone(), vel: new THREE.Vector3(), t: now, firstT: now, prevT: now, lastShotT: -99 }; this.contacts.set(e, c); }
        const dtc = now - c.t;
        if (dtc > 0.05 && dtc < 1.5) {        // observed velocity from successive sightings (not the internal value)
          const nv = e.pos.clone().sub(c.pos).setY(0).multiplyScalar(1 / dtc);
          c.vel.lerp(nv, 0.35);
        } else if (dtc >= 1.5) c.vel.set(0, 0, 0);
        c.pos.copy(e.pos); c.t = now;
        c.heading = e.heading; c.aimYaw = e.heading + e.turretYaw;
        c.hp = e.hp; c.cls = e.cls; c.spec = e.spec;
      }
      for (const [e, c] of this.contacts) if (!e.alive || now - c.t > 60) this.contacts.delete(e);
      this.engaged = this.engaged.filter((x) => now - x.t < 10 && x.ally.alive && x.enemy.alive);
    }
    if ((this.planT -= dt) <= 0) { this.planT = 1; this.plan(); }
  }
  contact(e) { return this.contacts.get(e); }
  /** The enemy that last hit this ally (if the team could tell who), within maxAge seconds. */
  lastHitBy(ally, maxAge = 10) { const h = this.hitBy?.get(ally); return h && this.g.time - h.t <= maxAge && h.enemy.alive ? h.enemy : null; }
  /** Contacts seen within maxAge seconds. */
  known(maxAge = 6) { const now = this.g.time, out = []; for (const c of this.contacts.values()) if (now - c.t <= maxAge) out.push(c); return out; }
  isSpotted(e) { return e.spottedBy[this.team] > this.g.time; }
  /** The ally a contact's gun points at (within ~9°), if any: that enemy is busy, its flanks are open. */
  aimingAt(c) {
    if (c.aimYaw === undefined) return null;
    let best = null, bd = 0.16;
    for (const a of this.g.vehicles) {
      if (a.team !== this.team || !a.alive) continue;
      const b = Math.atan2(-(a.pos.z - c.pos.z), a.pos.x - c.pos.x), d = Math.abs(wrap(b - c.aimYaw));
      if (d < bd && a.pos.distanceTo(c.pos) < 500) { bd = d; best = a; }
    }
    return best;
  }
  onShot(shooter) {
    if (shooter.team === this.team) return;
    const c = this.contacts.get(shooter);
    const heard = this.isSpotted(shooter) || this.g.vehicles.some((a) => a.team === this.team && a.alive && a.pos.distanceTo(shooter.pos) < 160);
    if (c && heard) c.lastShotT = this.g.time;
  }
  onDamage(victim, attacker, dmg = 0, killed = false) {
    if (!attacker || attacker.team === victim.team) return;
    const now = this.g.time;
    if (victim.team === this.team && this.cfg.mapLearn && this.g.world.mapAI)   // remember where it hurt (map knowledge)
      this.g.world.mapAI.hurt(this.team, victim.pos.x, victim.pos.z, (dmg / victim.spec.hp) * 8 + (killed ? 6 : 0));
    if (victim.team === this.team) {
      const known = this.isSpotted(attacker) || attacker.pos.distanceTo(victim.pos) < 150;
      this.engaged.push({ ally: victim, enemy: attacker, t: now, known });
      if (known) (this.hitBy ||= new Map()).set(victim, { enemy: attacker, t: now });
    }
    else this.engaged.push({ ally: attacker, enemy: victim, t: now, known: true });
  }
  // ---------------------------------------------------------------- situation (public information)
  situation() {
    const g = this.g;
    let mine = 0, theirs = 0, hpM = 0, hpT = 0, maxM = 0, maxT = 0;
    for (const v of g.vehicles) {
      if (v.team === this.team) { maxM += v.spec.hp; if (v.alive) { mine++; hpM += v.hp; } } else { maxT += v.spec.hp; if (v.alive) { theirs++; hpT += v.hp; } }
    }
    const adv = (hpM / (maxM || 1)) - (hpT / (maxT || 1)) + (mine - theirs) * 0.06;
    const cap = g.cap, foe = 1 - this.team;
    return { mine, theirs, adv, enemyCapping: cap.team === foe && !cap.contested && cap.progress[foe] > 0, enemyProgress: cap.progress[foe], ourProgress: cap.progress[this.team], timeLeft: g.battleLeft ?? 600 };
  }
  // ---------------------------------------------------------------- positions
  claim(ai, p) { if (p) this.claims.set(ai, p.clone()); else this.claims.delete(ai); }
  claimed(p, r, self) {
    for (const [ai, q] of this.claims) if (ai !== self && ai.v.alive && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < r * r) return true;
    for (const a of this.g.vehicles) if (a.alive && a.team === this.team && a !== self?.v && (a.pos.x - p.x) ** 2 + (a.pos.z - p.z) ** 2 < (r * 0.6) ** 2) return true;
    return false;
  }
  /** Lanes spread the team across the map: an x offset per tank (city/canyon: snapped later to streets/floor). */
  lane(cls) {
    const order = { heavy: [0, -1, 1], medium: [-1, 1, 0, -2, 2], td: [-1, 1, 0], light: [2, -2, 1, -1], spg: [0] }[cls] || [0];
    const k = (this.laneUse ||= {})[cls] = ((this.laneUse[cls] ?? -1) + 1);
    return order[k % order.length] * (MAP * 0.13);
  }
  /** Reference point of the fighting for a lane: the nearest recent contact, else just our side of the middle. */
  front(laneX) {
    const cs = this.known(20);
    if (cs.length) {
      let best = null, bd = Infinity;
      for (const c of cs) { const d = Math.abs(c.pos.x - laneX) + Math.abs(c.pos.z - CAP.y) * 0.5; if (d < bd) { bd = d; best = c; } }
      return best.pos.clone();
    }
    return new THREE.Vector3(laneX, 0, CAP.y - this.dirHome * 60);
  }
  // ---------------------------------------------------------------- jobs
  plan() {
    const g = this.g, cfg = this.cfg, now = g.time, S = this.situation();
    this.sit = S;
    const members = this.members.filter((a) => a.kind !== 'arty');
    // drop finished jobs
    const quietNow = !this.known(8).length;
    for (const [ai, j] of this.jobs) {
      if (!ai.v.alive || now > j.until || (j.enemy && !j.enemy.alive) || (j.ally && !j.ally.alive)) this.jobs.delete(ai);
      // a capture run stops when enemies show up (fight them first), unless it's already in the circle or time is short
      else if (j.kind === 'capture' && !quietNow && this.capDist(ai) > 25 && S.timeLeft > 110) this.jobs.delete(ai);
    }
    // focus target: the spotted enemy most allies can shoot, weighted to low HP and danger
    this.focus = null;
    if (cfg.team.focus > 0) {
      let bs = 0;
      for (const c of this.known(1.5)) {
        const shooters = members.filter((a) => a.target === c.v && a.los).length;
        const s = shooters * 30 + (1 - c.v.hp / c.v.spec.hp) * 40 + (c.cls === 'spg' ? 30 : c.cls === 'td' ? 15 : 0) + (this.aimingAt(c) ? 15 : 0);
        if (shooters >= 1 && s > bs) { bs = s; this.focus = c.v; }
      }
    }
    if (!cfg.objective.jobs) return;
    // the flag: contest an enemy capture with enough tanks, nearest first; heavies preferred
    if (S.enemyCapping && S.enemyProgress > 6) {
      const need = S.enemyProgress > 55 ? 4 : S.enemyProgress > 25 ? 3 : 2;
      const have = [...this.jobs.values()].filter((j) => j.kind === 'defend').length;
      const pool = members.filter((a) => !this.jobs.has(a) && a.kind !== 'scout').sort((a, b) => this.capDist(a) * (a.v.cls === 'heavy' ? 0.7 : 1) - this.capDist(b) * (b.v.cls === 'heavy' ? 0.7 : 1));
      for (const a of pool.slice(0, Math.max(0, need - have))) if (this.capDist(a) < 520) this.jobs.set(a, { kind: 'defend', until: now + 30, why: `enemy capturing ${Math.round(S.enemyProgress)}%` });
    }
    // our own capture: when ahead late, when few enemies remain, or when behind and time is running out
    const quiet = !this.known(12).length, late = S.timeLeft < 200;
    const wantCap = (S.theirs <= 2 && S.mine > S.theirs && quiet) || (late && S.adv > -0.1 && quiet) || (S.timeLeft < 110) || (!cfg.objective.protectLead && S.adv > 0.35 && quiet);
    const capping = [...this.jobs.values()].filter((j) => j.kind === 'capture').length;
    if (wantCap && capping < 3) {
      const pool = members.filter((a) => !this.jobs.has(a) && (a.v.cls === 'medium' || a.v.cls === 'heavy' || (S.timeLeft < 110 && a.v.cls !== 'spg'))).sort((a, b) => this.capDist(a) - this.capDist(b));
      for (const a of pool.slice(0, 3 - capping)) this.jobs.set(a, { kind: 'capture', until: now + 45, why: late ? 'time running out' : S.theirs <= 2 ? 'few enemies left' : 'ahead: take the flag' });
    }
    // flanking: an enemy busy with one of our tanks gets a flanker on its open side
    if (cfg.flank.weight > 0) {
      for (const c of this.known(3)) {
        if (c.cls === 'light') continue;
        const busyWith = this.aimingAt(c) || this.engaged.find((x) => x.enemy === c.v && now - x.t < 6)?.ally;
        if (!busyWith) continue;
        const flankers = [...this.jobs.values()].filter((j) => j.kind === 'flank' && j.enemy === c.v);
        if (flankers.length >= cfg.flank.max) continue;
        // mediums flank; scouts only go for artillery, TDs and tanks with no friend nearby (isolated)
        const isolated = !this.known(5).some((o) => o !== c && o.pos.distanceTo(c.pos) < 90);
        const pool = members.filter((a) => !this.jobs.has(a) && a.v !== busyWith && (a.v.cls === 'medium' || (a.v.cls === 'light' && (c.cls === 'td' || c.cls === 'spg' || (isolated && c.cls !== 'heavy')))) && a.v.hp > a.v.spec.hp * 0.4 && a.v.pos.distanceTo(c.pos) < 260 && a.beh?.kind !== 'retreat' && !(a.los && a.target?.alive && a.target !== c.v) && g.time - (a.lastFlankT || -99) > 25);
        if (!pool.length || g.aiRng() > cfg.flank.weight) continue;
        pool.sort((a, b) => a.v.pos.distanceTo(c.pos) - b.v.pos.distanceTo(c.pos));
        const a = pool[0];
        // the side away from the ally it is fighting
        const f = new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading)), r = new THREE.Vector3(Math.sin(c.heading), 0, Math.cos(c.heading));
        const toAlly = busyWith.pos.clone().sub(c.pos);
        let side = toAlly.dot(r) > 0 ? -1 : 1;
        if (flankers.length && flankers[0].side === side) side = -side;
        a.lastFlankT = now;
        this.jobs.set(a, { kind: 'flank', enemy: c.v, side, ally: busyWith, f, until: now + 20, why: `${c.v.name.split(' · ')[0]} busy with ${busyWith.name.split(' · ')[0]}` });
      }
    }
    // protection: a weak ally taking fire gets the nearest heavy or medium to help
    if (cfg.team.protect > 0) {
      for (const x of this.engaged) {
        if (now - x.t > 5 || x.ally.team !== this.team || x.ally.hp > x.ally.spec.hp * 0.45) continue;
        if ([...this.jobs.values()].some((j) => j.kind === 'protect' && j.ally === x.ally)) continue;
        if (g.aiRng() > cfg.team.protect) continue;
        const pool = members.filter((a) => !this.jobs.has(a) && a.v !== x.ally && (a.v.cls === 'heavy' || a.v.cls === 'medium') && a.v.hp > a.v.spec.hp * 0.45 && a.v.pos.distanceTo(x.ally.pos) < 220);
        if (!pool.length) continue;
        pool.sort((a, b) => a.v.pos.distanceTo(x.ally.pos) - b.v.pos.distanceTo(x.ally.pos));
        this.jobs.set(pool[0], { kind: 'protect', ally: x.ally, enemy: x.enemy, until: now + 18, why: `${x.ally.name.split(' · ')[0]} under fire` });
      }
    }
    // pushes (Hard): ahead, several tanks loaded and close to the fight -> advance together for a while
    if (cfg.team.push && now > this.pushUntil + 20 && S.adv > (cfg.team.pushAdv ?? 0.12) && this.known(4).length) {
      const ready = members.filter((a) => (a.v.cls === 'heavy' || a.v.cls === 'medium') && a.v.reloadLeft < 1 && a.v.hp > a.v.spec.hp * 0.45).length;
      if (ready >= 3) this.pushUntil = now + 15;
    }
  }
  capDist(a) { return Math.hypot(a.v.pos.x - CAP.x, a.v.pos.z - CAP.y); }
  job(ai) { return this.jobs.get(ai); }
  pushing() { return this.g.time < this.pushUntil; }
  get capR() { return CAP_R; }
}
