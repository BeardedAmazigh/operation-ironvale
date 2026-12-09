/**
 * Private battle over the network.
 *
 * BattleHost runs in the host's browser next to the normal game: the battle is simulated there exactly as in single
 * player (physics, shells, armour, damage, AI, spotting, capture). It feeds the other players' inputs to their tanks,
 * and sends them 20 snapshots a second (only the tanks their team can see) plus the battle's events (shots, hits,
 * kills, trees, the result).
 *
 * BattleClient runs on every other player's screen: it never decides anything. It sends its input, shows the other
 * tanks where the host says they are (smoothed: ~0.1 s behind, interpolated), drives its own tank locally for instant
 * response and pulls it toward the host's position, and replays the host's events through the game's normal effects.
 */
import * as THREE from 'three';
import { NET } from './netconfig.js';
import { encodeInput, decodeInput, encodeSnapshot, decodeSnapshot } from './codec.js';
import { SPECS } from '../vehicle.js';
import { NATION_KEYS, ARTY_NATIONS } from '../nations.js';
import { battleComposition, SLOTS, NAMES, BATTLE_TIME } from '../game.js';
import { SPAWN_PLAYER, SPAWN_ENEMY, MAP } from '../world.js';
import { AI } from '../ai/brain.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const P3 = (v, k = 100) => [Math.round(v.x * k) / k, Math.round(v.y * k) / k, Math.round(v.z * k) / k];
const lerpA = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Spawn spots of a private battle, per team: the base centre, then the usual lineup offsets (8 in all). */
function spots(team) {
  const sp = team === 0 ? SPAWN_PLAYER : SPAWN_ENEMY, dir = team === 0 ? 1 : -1;
  return [[0, 0], ...SLOTS[0]].map(([ox, oz]) => ({ x: sp.x + ox, z: sp.y + oz * dir, heading: team === 0 ? Math.PI / 2 : -Math.PI / 2 }));
}

/**
 * The battle's vehicle list, decided once by the host: the players' tanks (in team order), then AI tanks filling each
 * team up to a normal battle's size (7, or 8 with artillery) with the usual class mix, if AI fill is on.
 */
export function buildSetup(room) {
  const S = room.settings, COMP = battleComposition({ artillery: S.arty });
  const list = [];
  for (const team of [0, 1]) {
    const humans = room.players.filter((p) => p.team === team && p.tank);
    const at = spots(team);
    let k = 0;
    for (const p of humans) list.push({ key: p.tank, team, owner: p.id, name: `${p.name} · ${SPECS[p.tank].name}`, ...at[k++] });
    if (S.fill) {
      const pool = COMP.slice();
      for (const p of humans) { const i = pool.indexOf(SPECS[p.tank].cls); if (i >= 0) pool.splice(i, 1); else pool.splice(pool.findLastIndex((c) => c !== 'spg'), 1); }
      const names = [...NAMES[team], ...NAMES[1 - team]];
      pool.forEach((c, i) => {
        const nat = c === 'spg' ? ARTY_NATIONS[Math.floor(Math.random() * ARTY_NATIONS.length)] : NATION_KEYS[Math.floor(Math.random() * NATION_KEYS.length)];
        const key = `${nat}_${c}`;
        list.push({ key, team, owner: -1, ai: true, name: `${names[i % names.length]} · ${SPECS[key].name}`, ...at[k++ % at.length] });
      });
    }
  }
  list.forEach((e, i) => { e.vid = i; e.x = Math.round(e.x * 100) / 100; e.z = Math.round(e.z * 100) / 100; });
  return { bid: Math.floor(Math.random() * 1e9), map: S.map, arty: !!S.arty, diff: S.diff, fill: !!S.fill, seed: Math.floor(Math.random() * 0xffffff), time: BATTLE_TIME, list };
}

/** Why the host can't start yet ('' = ready). */
export function startProblem(room) {
  const P = room.players;
  if (P.some((p) => p.team === null || p.team === undefined)) return 'Put every player on a team (or remove them) first.';
  if (P.some((p) => !p.tank)) return 'Every player needs to pick a tank.';
  if (P.some((p) => !p.host && !p.ready)) return 'Waiting for every player to be ready.';
  if (P.some((p) => p.status === 'lost')) return 'A player is reconnecting.';
  for (const t of [0, 1]) if (P.filter((p) => p.team === t).length > NET.maxPerTeam) return 'At most 4 players per team.';
  if (!room.settings.fill && (!P.some((p) => p.team === 0) || !P.some((p) => p.team === 1))) return 'With AI fill off, each team needs at least one player.';
  return '';
}

/** Build the map exactly as every other screen does (full content on every device), without changing your menu map. */
export function loadBattleMap(game, setup) {
  game.worldQuality = 1;
  game.loadMap(setup.map, { force: game.world?.builtQuality !== 1, remember: false });
  return game.world.fingerprint();
}

/** Give a battle's vehicle list "me" (this screen's tank) and turn it into launch() entries. */
function launchList(setup, myId) {
  return setup.list.map((e) => ({ ...e, me: e.owner === myId, ai: !!e.ai }));
}

// ================================================================ host
export class BattleHost {
  constructor(game, room, onEnd) {
    this.game = game; this.room = room; this.onEnd = onEnd;
    this.ctl = new Map();          // vid → remote control state
    this.evq = [];
    this.sid = 0;
    this.snapT = 0; this.statT = 0; this.seq = 0;
    this.bytes = 0; this.bytesT = performance.now();
  }

  /** Called by the lobby when the host presses Start: tell everyone to load, load here, wait for them, go. */
  async start(setup) {
    const R = this.room;
    this.setup = setup;
    R.setPhase('loading');
    this.loaded = new Map();
    const want = R.players.filter((p) => !p.host);
    R.broadcast({ t: 'load', setup });
    await new Promise((r) => setTimeout(r, 50));      // let the message leave before this tab is busy building the map
    this.fp = loadBattleMap(this.game, setup);
    const t0 = performance.now();
    await new Promise((res) => {
      const check = () => {
        const done = want.every((p) => this.loaded.has(p.id) || !R.players.includes(p));
        if (done || performance.now() - t0 > 60000) res(); else setTimeout(check, 100);
      };
      check();
    });
    // players who didn't load in time or built a different map: an AI drives their tank
    this.absent = [];
    for (const e of setup.list) {
      if (e.owner <= 0) continue;
      const fp = this.loaded.get(e.owner);
      if (fp === this.fp) continue;
      e.ai = true; this.absent.push(e.owner);
      if (fp) R.sendTo(e.owner, { t: 'kicked-battle', why: 'map' });
    }
    R.setPhase('battle');
    this.go();
  }
  go() {
    const g = this.game, setup = this.setup;
    g.netDiff = setup.diff;
    for (const p of this.room.players) if (!p.host && !this.absent.includes(p.id)) this.room.sendTo(p.id, { t: 'go', bid: setup.bid });
    g.launch(launchList(setup, 0), this);
    g.battleLeft = setup.time;
    for (const v of g.vehicles) if (v.owner > 0 && !this.absent.includes(v.owner)) this.ctl.set(v.vid, { v, owner: v.owner, inp: null, recvAt: 0, t: 0, seq: -1, pending: 0, holdArmed: false, aim: new THREE.Vector3() });
    this.room.onBin = (p, b) => this.onBin(p, b);
    this.startWorker();
    this.live = true;
  }

  // ---------------------------------------------------------------- from players
  onMsg(p, o) {
    if (o.t === 'loaded') {
      if (typeof o.fp === 'string' && o.fp.length <= 16 && o.bid === this.setup?.bid) this.loaded.set(p.id, o.fp);
      if (this.live && o.fp === this.fp) this.rejoin(p);
      return;
    }
    if (o.t === 'joined') {                       // a player came back (reconnect or reload) during the battle
      if (this.live && this.setup.list.some((e) => e.owner === p.id)) this.room.sendTo(p.id, { t: 'load', setup: this.setup, rejoin: true });
      return;
    }
    if (o.t === 'act' && this.live) {
      const c = [...this.ctl.values()].find((q) => q.owner === p.id), v = c?.v;
      if (!v || !v.alive) return;
      if (o.a === 'ammo' && typeof o.v === 'string' && v.spec.ammo[o.v] && !(o.v === 'SP' && v.spLeft <= 0)) v.selectAmmo(o.v);
      else if (o.a === 'siege') v.toggleSiege();
      else if (o.a === 'reload') v.topUp();
      else if (o.a === 'kit') v.useKit();
    }
  }
  /** A returning player: everything they need to pick the battle up where it is. */
  rejoin(p) {
    const g = this.game;
    const c = [...this.ctl.values()].find((q) => q.owner === p.id);
    if (!c) return;
    const fallen = g.world.trees.map((t, i) => (t.fallen ? i : -1)).filter((i) => i >= 0);
    const smashed = (g.world.breakables?.items || []).map((it, i) => (it.broken ? i : -1)).filter((i) => i >= 0);
    this.room.sendTo(p.id, { t: 'go', bid: this.setup.bid, rejoin: true, time: g.time, left: g.battleLeft, fallen, smashed, dead: g.vehicles.filter((v) => !v.alive).map((v) => v.vid), stats: this.statsRows() });
  }
  onBin(p, buf) {
    if (!this.live) return;
    const inp = decodeInput(buf);
    if (!inp) return;
    const c = [...this.ctl.values()].find((q) => q.owner === p.id);
    if (!c || inp.t <= c.t) return;                                         // late or repeated: ignore
    if (inp.aim && (Math.abs(inp.aim.x) > MAP || Math.abs(inp.aim.z) > MAP || inp.aim.y < -200 || inp.aim.y > 1200)) inp.aim = null;
    if (c.inp && ((inp.fireSeq - c.inp.fireSeq) & 255) > 0 && ((inp.fireSeq - c.inp.fireSeq) & 255) < 16) { c.pending = this.game.time; c.holdArmed = true; }
    c.inp = inp; c.t = inp.t; c.recvAt = performance.now();
  }

  // ---------------------------------------------------------------- every frame
  preTick() {
    const g = this.game;
    for (const c of this.ctl.values()) {
      const v = c.v, i = c.inp;
      if (!v.alive || c.ai) continue;
      const fresh = i && performance.now() - c.recvAt < 1000;
      v.input.throttle = fresh ? i.throttle : 0;
      v.input.steer = fresh ? i.steer : 0;
      v.input.carReverse = !!i?.carReverse;
      v.input.aim = i?.aim ? c.aim.set(i.aim.x, i.aim.y, i.aim.z) : v.input.aim;
      if (v.spec.arty && v.spec.traverse && v.arcNeed && v.input.steer === 0 && fresh) v.input.steer = v.arcNeed > 0 ? -1 : 1;
      if (!fresh) { c.pending = 0; continue; }
      // a trigger press can arrive a little before the host's reload ends: keep it for 0.35 s
      if (c.pending) { if (g.fire(v)) c.pending = 0; else if (g.time - c.pending > 0.35) c.pending = 0; }
      if (i.trigger && v.weapon.type === 'autocannon' && v.reloadLeft === 0) g.fire(v);
      if (i.trigger && v.weapon.hold && c.holdArmed && v.reloadLeft === 0 && v.magLeft > 0 && !v.magReloading) g.fire(v);
      if (v.weapon.hold && v.magLeft <= 0) c.holdArmed = false;
    }
    // a player who left the room for good: the AI takes their tank
    for (const c of this.ctl.values()) {
      if (c.ai || this.room.players.some((p) => p.id === c.owner)) continue;
      c.ai = true;
      if (c.v.alive) g.ais.push(new AI(g, c.v));
    }
  }
  postTick(dt) {
    const g = this.game;
    if (!this.live) return;
    this.snapT -= dt; this.statT -= dt;
    if (this.snapT > 0) return;
    this.snapT += 1 / NET.snapshotHz;
    if (this.snapT < 0) this.snapT = 0;
    // events first (in order, reliable), then each player's snapshot
    const msgs = [];
    if (this.evq.length) { msgs.push({ t: 'ev', e: this.evq }); this.evq = []; }
    if (this.statT <= 0) { this.statT = 1; msgs.push({ t: 'st', s: this.statsRows(), left: Math.round(g.battleLeft * 10) / 10 }); }
    this.seq++;
    for (const p of this.room.players) {
      if (p.host || !p.link?.open || this.absent.includes(p.id)) continue;
      for (const m of msgs) p.link.send(m);
      const buf = this.snapshotFor(p);
      if (buf) { p.link.sendBin(buf); this.bytes += buf.byteLength; }
    }
  }
  snapshotFor(p) {
    const g = this.game, t = g.time;
    const c = [...this.ctl.values()].find((q) => q.owner === p.id), own = c?.v;
    const T = own ? own.team : 0, list = [];
    for (const v of g.vehicles) {
      const seen = v.team === T || v.spottedBy[T] > t;
      if (!seen && v.alive) continue;
      list.push({ vid: v.vid, v, flags: (v.alive ? 1 : 0) | (seen ? 2 : 0) | (v.tracksBroken[0] ? 4 : 0) | (v.tracksBroken[1] ? 8 : 0) | (v.hydro?.want ? 16 : 0) | (v.spottedBy[1 - T] > t ? 32 : 0) | (v.flip ? 64 : 0) });
      if (list.length >= 250) break;
    }
    const cap = g.cap;
    const echo = c?.inp ? c.t + (performance.now() - c.recvAt) / 1000 : -1;
    return encodeSnapshot({
      seq: this.seq, time: t, left: g.battleLeft, cap: cap.progress, capTeam: cap.team, contested: cap.contested, echo,
      own: own && {
        vid: own.vid, reloadLeft: own.reloadLeft, reloadTotal: own.reloadTotal, magLeft: own.magLeft, magReloading: own.magReloading,
        hydroBusy: !!own.hydro?.busy, ammo: own.ammo, magAmmo: own.magAmmo, spLeft: own.spLeft, shellsLeft: own.shellsLeft,
        dispersion: own.dispersion, kitReadyAt: own.kitReadyAt, trackRepairAt: own.trackRepairAt, hydroK: own.hydro?.k || 0,
      },
      list,
    });
  }
  statsRows() { return this.game.vehicles.map((v) => [v.vid, Math.round(v.stats.damage), v.stats.kills, Math.round(v.stats.blocked), v.stats.hits, v.stats.shots]); }

  // ---------------------------------------------------------------- game hooks (see game.js)
  ev(e) { if (this.live) this.evq.push(e); }
  shot(v, shell, shot) {
    shell.sid = ++this.sid;
    this.ev({ k: 'shot', s: shell.sid, v: v.vid, o: P3(shot.origin), d: P3(shot.dir, 10000), vel: P3(shot.vel), a: shot.ammoType, r: shot.rapid ? 1 : 0, g: shell.exact ? shell.g : 0 });
  }
  tree(t) { const i = this.game.world.trees.indexOf(t); if (i >= 0) this.ev({ k: 'tree', i, ax: +t.axis.x.toFixed(3), az: +t.axis.z.toFixed(3) }); }
  smashed(it) { const i = this.game.world.breakables?.items.indexOf(it); if (i >= 0) this.ev({ k: 'sm', i }); }

  /** The battle is over (result screen): back to the lobby phase so the room can set up the next one. */
  ended() {
    if (!this.live) return;
    this.postTick(1);                               // the last events (the result) go out now
    this.live = false;
    this.room.setPhase('lobby');
  }
  toLobby() { this.onEnd?.('lobby'); }
  leave() { this.onEnd?.('lobby'); }
  detach() {
    this.live = false;
    this.stopWorker();
    this.room.onBin = null;
    this.game.netDiff = null; this.game.worldQuality = undefined;
    if (this.room.phase !== 'lobby') this.room.setPhase('lobby');
  }

  /**
   * A browser stops animation frames in a background tab, which would freeze the battle for everyone. While this tab
   * is hidden a worker's clock keeps the simulation going (20 steps a second, no drawing).
   */
  startWorker() {
    try {
      const src = 'setInterval(() => postMessage(0), 50);';
      this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.worker.onmessage = () => {
        const g = this.game;
        if (!document.hidden || (g.state !== 'playing' && g.state !== 'over')) return;
        const now = performance.now(), dt = Math.min(0.1, (now - g.last) / 1000);
        g.last = now;
        if (dt > 0) g.tick(dt);
      };
    } catch { /* no workers: the battle pauses while this tab is hidden */ }
  }
  stopWorker() { try { this.worker?.terminate(); } catch { /* ignore */ } this.worker = null; }
}

// ================================================================ player
export class BattleClient {
  constructor(game, room, onEnd) {
    this.client = true;
    this.game = game; this.room = room; this.onEnd = onEnd;
    this.buf = new Map();          // vid → recent states [{t, ...}]
    this.hist = [];                // own tank: [{t (own clock), x, z, heading}]
    this.inputT = 0; this.fireSeq = 0;
    this.offset = null;            // host clock − local clock (s)
    this.delay = 0.1;              // interpolation delay (s)
    this.shellById = new Map();
    this.live = false;
  }
  get rtt() { return (this.room.ping || 60) / 1000; }

  // ---------------------------------------------------------------- from the host
  onMsg(o) {
    if (o.t === 'load' && o.setup && Array.isArray(o.setup.list)) return this.load(o.setup, o.rejoin);
    if (o.t === 'go' && o.bid === this.setup?.bid) return this.go(o);
    if (o.t === 'kicked-battle') { this.onEnd?.('map'); return; }
    if (!this.live) return;
    if (o.t === 'ev' && Array.isArray(o.e)) for (const e of o.e) { try { this.event(e); } catch (err) { console.warn('net event', e?.k, err); } }
    else if (o.t === 'st' && Array.isArray(o.s)) {
      const g = this.game;
      for (const r of o.s) {
        const v = g.byVid?.[r?.[0]];
        if (!v || !Array.isArray(r) || !r.every(isNum)) continue;
        Object.assign(v.stats, { damage: r[1], kills: r[2], blocked: r[3], hits: r[4], shots: r[5] });
        if (v === g.player) Object.assign(g.stats, { damage: r[1], kills: r[2], hits: r[4], shots: r[5] });
      }
      if (isNum(o.left)) g.battleLeft = o.left;
    }
  }
  load(setup, rejoin) {
    const g = this.game;
    if (rejoin && this.live && this.setup?.bid === setup.bid) { this.room.send({ t: 'loaded', bid: setup.bid, fp: this.fp }); return; }
    if (!setup.list.every((e) => SPECS[e.key] && isNum(e.x) && isNum(e.z) && isNum(e.vid))) return;
    this.setup = setup;
    this.onEnd?.('loading');
    setTimeout(() => {                                       // let the "loading" screen paint before the map is built
      this.fp = loadBattleMap(g, setup);
      this.room.send({ t: 'loaded', bid: setup.bid, fp: this.fp });
    }, 30);
  }
  go(o) {
    const g = this.game, me = this.room.you;
    if (this.live && o.rejoin) { this.applyState(o); return; }
    if (!this.setup.list.some((e) => e.owner === me)) return;
    this.onEnd?.('battle');
    g.launch(launchList(this.setup, me), this);
    g.battleLeft = this.setup.time;
    this.live = true;
    if (o.rejoin) this.applyState(o);
    this.room.onBin = (b) => this.onSnap(b);
  }
  /** Joining a battle already under way: fallen trees, smashed props, wrecks, scores. */
  applyState(o) {
    const g = this.game, W = g.world;
    if (isNum(o.time)) g.time = o.time;
    if (isNum(o.left)) g.battleLeft = o.left;
    for (const i of o.fallen || []) { const t = W.trees[i]; if (t && !t.fallen) { W.knockTree(t, 1, 0); t.fall = 1; W.setTreeMatrix(t); } }
    for (const i of o.smashed || []) { const it = W.breakables?.items[i]; if (it && !it.broken) W.breakables.smash(it, 0, 0); }
    for (const vid of o.dead || []) { const v = g.byVid[vid]; if (v?.alive) { v.hp = 0; g.scene.attach(v.turret); v.destroy(); g.wrecks.push({ v, t: 40 }); } }
    if (Array.isArray(o.stats)) this.onMsg({ t: 'st', s: o.stats });
  }

  onSnap(buf) {
    const s = decodeSnapshot(buf);
    if (!s || !this.live) return;
    if (this.lastSeq !== undefined && ((s.seq - this.lastSeq) & 0xffff) > 0x8000) return;   // older than one already shown
    this.lastSeq = s.seq;
    const g = this.game, now = performance.now() / 1000;
    // host clock: follow the arrival times, smoothed (jitter is absorbed by the interpolation delay)
    const off = s.time - now;
    if (this.offset === null || Math.abs(off - this.offset) > 0.5) this.offset = off; else this.offset += (off - this.offset) * 0.08;
    for (const e of s.list) {
      let b = this.buf.get(e.vid);
      if (!b) this.buf.set(e.vid, (b = []));
      e.t = s.time;
      b.push(e);
      if (b.length > 12) b.shift();
    }
    this.seen = new Set(s.list.filter((e) => e.flags & 2).map((e) => e.vid));
    this.spottedMe = s.list.find((e) => e.vid === g.player?.vid)?.flags & 32;
    // flag, timer
    g.cap.progress = s.cap.slice(); g.cap.team = s.capTeam; g.cap.contested = s.contested;
    g.battleLeft = s.left;
    if (s.own) this.own(s, now);
  }
  /** Your own tank: the host's word on everything except where it is right now (that is predicted here). */
  own(s, now) {
    const p = this.game.player, w = s.own, me = s.list.find((e) => e.vid === p.vid);
    if (!me) return;
    const lat = this.rtt / 2;
    p.hp = me.hp;
    if (!(me.flags & 1) && p.alive) { /* the kill event brings the explosion */ }
    p.reloadLeft = Math.max(0, w.reloadLeft - lat); p.reloadTotal = w.reloadTotal;
    p.magLeft = w.magLeft; p.magReloading = w.magReloading; p.magAmmo = w.magAmmo;
    p.spLeft = w.spLeft; p.shellsLeft = w.shellsLeft;
    if (performance.now() - (this.ammoAt || 0) > 1500 && p.ammo !== w.ammo) { p.ammo = w.ammo; this.game.ui.ammo.forEach((b) => b.classList.toggle('on', b.dataset.ammo === w.ammo)); }
    p.dispersion += (w.dispersion - p.dispersion) * 0.35;
    p.kitReadyAt = w.kitReadyAt; p.trackRepairAt = w.trackRepairAt;
    this.tracks(p, me.flags);
    if (p.hydro) { p.hydro.k = w.hydroK; p.hydro.want = !!(me.flags & 16); p.hydro.busy = w.hydroBusy; }
    // where the host had your tank at the moment matching your input `echo`: compare with where you had it then
    if (s.echo > 0 && this.hist.length > 1 && p.alive) {
      const h = this.at(s.echo);
      if (h) {
        const ex = me.x - h.x, ez = me.z - h.z, err = Math.hypot(ex, ez);
        if (err > 6) { p.pos.x = me.x; p.pos.z = me.z; p.heading = me.heading; p.speed = me.speed; this.hist.length = 0; }
        else { p.pos.x += ex * 0.3; p.pos.z += ez * 0.3; p.heading = lerpA(p.heading, p.heading + Math.atan2(Math.sin(me.heading - h.heading), Math.cos(me.heading - h.heading)), 0.3); }
      }
    }
  }
  at(t) {
    const H = this.hist;
    if (t < H[0].t || t > H[H.length - 1].t + 0.1) return null;
    for (let i = H.length - 1; i > 0; i--) if (H[i - 1].t <= t) { const a = H[i - 1], b = H[i], k = b.t > a.t ? Math.min(1, (t - a.t) / (b.t - a.t)) : 0; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: lerpA(a.heading, b.heading, k) }; }
    return H[0];
  }
  tracks(v, flags) {
    for (const side of [0, 1]) {
      const off = !!(flags & (side ? 8 : 4));
      if (off && !v.tracksBroken[side]) v.breakTrack(side);
      else if (!off && v.tracksBroken[side]) { v.tracksBroken[side] = false; v.trackMeshes[side] && (v.trackMeshes[side].visible = true); }
    }
  }

  // ---------------------------------------------------------------- every frame
  preTick(dt) {
    const g = this.game, p = g.player, now = performance.now() / 1000;
    if (!this.live) return;
    if (this.offset !== null) {                                             // keep the battle clock on the host's
      const target = now + this.offset + this.rtt / 2;
      if (Math.abs(target - g.time) > 1) g.time = target; else g.time += (target - g.time) * Math.min(1, dt * 2);
    }
    this.hist.push({ t: now, x: p.pos.x, z: p.pos.z, heading: p.heading });
    while (this.hist.length > 90) this.hist.shift();
    if ((this.inputT -= dt) <= 0) {
      this.inputT = 1 / NET.inputHz;
      const buf = encodeInput({ t: now, throttle: p.input.throttle, steer: p.input.steer, aim: p.alive ? p.input.aim : null, trigger: !!g.trigger && !g.netMenu, carReverse: !!p.input.carReverse, fireSeq: this.fireSeq });
      this.room.link?.sendBin(buf);
    }
  }
  postTick() {}
  /** Another tank, drawn where the host had it ~0.1 s ago (interpolated between snapshots, briefly extrapolated). */
  pose(v, dt) {
    const b = this.buf.get(v.vid);
    if (b?.length) {
      const rt = performance.now() / 1000 + (this.offset ?? 0) - this.delay - Math.min(0.15, this.rtt * 0.25);
      let a = b[0], c = b[b.length - 1], k = 0;
      if (rt <= a.t) c = a;
      else if (rt >= c.t) { a = c; k = Math.min(0.25, rt - c.t); }
      else for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= rt) { a = b[i - 1]; c = b[i]; k = (rt - a.t) / Math.max(1e-4, c.t - a.t); break; }
      if (a === c) {                       // past the newest state: keep moving along it for a moment
        const f = Math.cos(a.heading), z = -Math.sin(a.heading);
        v.pos.set(a.x + f * a.speed * k, a.y, a.z + z * a.speed * k);
        v.heading = a.heading - a.yawRate * k;
        Object.assign(v, { pitch: a.pitch, roll: a.roll, turretYaw: a.turretYaw, gunPitch: a.gunPitch, speed: a.speed, yawRate: a.yawRate });
      } else {
        v.pos.set(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k, a.z + (c.z - a.z) * k);
        v.heading = lerpA(a.heading, c.heading, k); v.pitch = lerpA(a.pitch, c.pitch, k); v.roll = lerpA(a.roll, c.roll, k);
        v.turretYaw = lerpA(a.turretYaw, c.turretYaw, k); v.gunPitch = lerpA(a.gunPitch, c.gunPitch, k);
        v.speed = a.speed + (c.speed - a.speed) * k; v.yawRate = a.yawRate + (c.yawRate - a.yawRate) * k;
      }
      const last = b[b.length - 1];
      if (v.alive) v.hp = last.hp;
      this.tracks(v, last.flags);
      if (v.hydro) { v.hydro.k = last.hydroK; v.hydro.want = !!(last.flags & 16); v.hydro.posture = last.posture; }
    }
    v.netPose(dt);
  }
  spotting(t) {
    const g = this.game, A = g.myTeam;
    for (const v of g.vehicles) {
      if (v.team === A || !v.alive) continue;
      if (this.seen?.has(v.vid)) v.spottedBy[A] = t + 0.35;
    }
    if (this.seen) this.seen = null;
    if (this.spottedMe !== undefined) { g.player.spottedBy[1 - A] = this.spottedMe ? t + 0.35 : 0; this.spottedMe = undefined; }
  }

  // ---------------------------------------------------------------- your actions → host
  firePress() { this.fireSeq = (this.fireSeq + 1) & 255; this.inputT = 0; }
  act(a, v) { if (a === 'ammo') this.ammoAt = performance.now(); this.room.send({ t: 'act', a, v }); }

  // ---------------------------------------------------------------- the host's events, shown here
  event(e) {
    const g = this.game, V = (i) => g.byVid[i], v = V(e.v), o = V(e.o);
    switch (e.k) {
      case 'shot': {
        if (!v) return;
        const am = v.spec.ammo[e.a] || v.spec.ammo.AP, origin = V3(e.o), dir = V3(e.d).normalize();
        const shell = { pos: origin.clone(), start: origin.clone(), vel: V3(e.vel), ammoType: e.a, ammo: am, owner: v, pen: am.pen, age: 0, ignore: new Set(), ricochets: 0, vis: true, sid: e.s, rapid: !!e.r };
        if (e.g) Object.assign(shell, { arty: v.spec.arty, exact: true, g: e.g, big: Math.min(2.2, am.cal / 110) });
        g.shells.push(shell);
        this.shellById.set(e.s, shell);
        if (this.shellById.size > 200) this.shellById.delete(this.shellById.keys().next().value);
        v.barrelIdx++; v.lastFire = g.time; v.recoil = 0;
        v.recoilKick(v.weapon.type === 'autocannon' ? 0.12 : v.weapon.type === 'autoloader' ? 0.85 : 1);
        if (v === g.player) g.stats.shots++;
        g.shotFx(v, shell, origin, dir, !!e.r);
        break;
      }
      case 'rs': {                                   // ricochet: the shell flies on from the plate
        const src = this.shellById.get(e.s), owner = o || src?.owner;
        if (!owner) return;
        const am = src?.ammo || owner.spec.ammo.AP;
        const shell = { pos: V3(e.p), start: V3(e.p), vel: V3(e.vel), ammoType: src?.ammoType || 'AP', ammo: am, owner, pen: 0, age: 0, ignore: new Set(), ricochets: 1, vis: true, sid: e.s };
        if (src) { const i = g.shells.indexOf(src); if (i >= 0) { g.fx.removeTracer(src); g.shells.splice(i, 1); } }
        g.shells.push(shell); this.shellById.set(e.s, shell);
        g.fx.tracer(shell);
        break;
      }
      case 'g': g.groundFx(V3(e.p), !!e.b); break;
      case 'a': if (v) g.armorFx(e.r, V3(e.p), V3(e.n).normalize(), e.t, o, v); break;
      case 'r':
        if (!v || !o) return;
        g.presentReport(o, v, String(e.txt).slice(0, 80), e.kind, +e.dmg || 0, !!e.rap);
        if (o === g.player && e.kind === 'nopen' && v.team !== g.myTeam) g.stats.hits++;
        break;
      case 'trk': if (v && o) g.presentTrack(o, v, V3(e.p)); break;
      case 'erupt': g.erupt(+e.s | 0); break;
      case 'storm': g.weatherStorm(+e.s | 0); break;
      case 'e': g.explodeFx(V3(e.p), +e.R || 6, !!e.a); break;
      case 'sp': if (v && o) g.presentSplash(o, v, +e.dmg || 0, !!e.a); break;
      case 'd': if (v) g.presentHit(v, +e.dmg || 0, o); break;
      case 'kill': if (v?.alive) { v.hp = 0; g.presentDestroyed(v, o); } break;
      case 'ram': { const a = V(e.a), b = V(e.b); if (a && b) g.presentRam(a, b, +e.da || 0, +e.db || 0, V3(e.p), +e.vc || 0); break; }
      case 'tree': { const t = g.world.trees[e.i]; if (t && !t.fallen) { g.world.knockTree(t, -e.az, e.ax); g.audio.splinter({ x: t.x, y: t.y + 1, z: t.z }, true); } break; }
      case 'sm': { const B = g.world.breakables, it = B?.items[e.i]; if (it && !it.broken) B.smash(it, 0, 0); break; }
      case 'end': g.finish(isNum(e.w) ? e.w : -1, String(e.why)); break;     // snapshots keep coming until the result screen
    }
  }

  /** The host is gone (left, crashed, or the connection died for good): the battle ends here. */
  hostLost() {
    if (!this.live) return;
    this.live = false;
    this.game.endBattle('draw', 'The host left: the battle ended');
  }
  ended() { this.live = false; }
  toLobby() { this.onEnd?.('lobby'); }
  leave() { this.onEnd?.('leave'); }
  detach() {
    this.live = false;
    this.room.onBin = null;
    this.game.worldQuality = undefined;
    for (const s of this.game.shells) this.game.fx.removeTracer(s);
  }
  ev() {}
  shot() {}
  tree() {}
  smashed() {}
}
