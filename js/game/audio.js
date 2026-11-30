/**
 * Game sound events on top of the AudioManager (js/game/audio/). Every call takes a world position, so the
 * sound is placed in 3D, delayed by the speed of sound and dulled by distance. Weapon sounds come from the
 * vehicle's data (calibre, weapon type), engines from its class and nation (see audio/profiles.js).
 */
import { AudioManager, CATEGORIES } from './audio/manager.js';
import { gunProfile } from './audio/profiles.js';

export { CATEGORIES };
const jitter = (a = 0.06) => 1 - a / 2 + Math.random() * a;

export class GameAudio extends AudioManager {
  /** Surface code for impact sounds: 0 dirt, 1 sand, 2 rock, 3 snow, 4 water, 5 wood/building. */
  surface(world, p, block = false) {
    if (block) return 5;
    const g = world.groundAt(p.x, p.z), k = world.theme?.key;
    if (g === 2) return 4;
    if (g === 3 || (k === 'city' && g === 5)) return 2;
    if (k === 'snow') return 3;
    if (k === 'desert' || k === 'canyon') return 1;
    return 0;
  }

  // ---------------------------------------------------------------- weapons
  gunshot(v, origin, mine) {
    const P = gunProfile(v.spec);
    if (P.type === 'autocannon') {
      this.play(`ac${v.barrelIdx % 2}`, { pos: origin, cat: 'weapons', gain: P.loud, ref: 16, prio: mine ? 3 : 1, send: P.reverb, rate: jitter(0.05) });
      if (Math.random() < 0.3) this.play('casings', { pos: origin, cat: 'weapons', gain: 0.7, ref: 5, prio: 0, send: 0, rate: jitter(0.2) });
      return;
    }
    this.play(P.key, { pos: origin, cat: 'weapons', gain: P.loud, ref: 24 + P.cal * 0.18, prio: mine ? 3 : 2, send: P.reverb, rate: jitter(0.07), far: `${P.key}_far`, farFrom: 150 });
    if (mine) this.duckFor(Math.min(0.45, 0.12 + P.cal / 450), 0.45);   // your own shot dominates the mix for a moment
  }
  /** Reload mechanics, heard from the vehicle (yours loud and clear, others only up close). */
  mech(kind, v, mine) {
    const P = gunProfile(v.spec), pos = v.pos;
    const key = kind === 'breech' ? `breech${P.cal < 95 ? 80 : P.cal < 128 ? 110 : 145}` : kind === 'rammer' && P.light ? 'rammerLight' : kind;
    this.play(key, { pos, cat: 'weapons', gain: mine ? 0.8 : 0.6, ref: mine ? 12 : 5, prio: mine ? 3 : 0, send: 0.05, rate: jitter(0.04) });
  }
  /** Incoming artillery shell: a falling whistle that ends as it lands (live synth: length varies). */
  whistle(pos, dur = 1) {
    if (!this.ctx || this.held) return;
    const ctx = this.ctx, t = ctx.currentTime, d = Math.max(0.3, dur), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(650, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.14, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    const pn = this.panner(pos, 40);
    o.connect(g).connect(pn).connect(this.bus.weapons); o.start(t); o.stop(t + d + 0.05);
  }
  flyby(pos) { this.play('flyby', { pos, cat: 'weapons', gain: 0.9, ref: 6, prio: 2, send: 0.05, rate: jitter(0.15) }); }

  // ---------------------------------------------------------------- impacts
  /** Shell on armour. kind: 'pen' | 'nopen' | 'rico' | 'track'; thick: plate thickness (mm), for the clang. */
  armor(kind, pos, { thick = 100, mine = false, onMe = false } = {}) {
    const prio = mine || onMe ? 3 : 1, ref = onMe ? 20 : 14;
    if (kind === 'rico') this.play(`rico${Math.floor(Math.random() * 3)}`, { pos, gain: 0.8, ref, prio, send: 0.2, rate: jitter(0.12) });
    else if (kind === 'pen') this.play('pen', { pos, gain: 1, ref, prio, send: 0.15, rate: jitter(0.08) });
    else this.play(`clang${thick < 75 ? 40 : thick < 150 ? 110 : 200}`, { pos, gain: 0.9, ref, prio, send: 0.2, rate: jitter(0.08) });
    if (kind === 'track') this.play('track', { pos, gain: 0.9, ref, prio, send: 0.1 });
    if (onMe && kind === 'pen') this.play('ui_hurt', { cat: 'ui', gain: 0.9, prio: 3 });
  }
  ground(world, pos, block = false) {
    const s = this.surface(world, pos, block);
    this.play(`ground${s}`, { pos, gain: 0.85, ref: 10, prio: 0, send: 0.15, rate: jitter(0.12) });
  }
  /** Explosions: size 0.5 small HE ... 2.2 the biggest artillery. Close big blasts duck the mix. */
  explosion(pos, size = 1) {
    const key = size < 0.8 ? 'expS' : size < 1.3 ? 'expM' : size < 1.9 ? 'expL' : 'expXL';
    this.play(key, { pos, gain: 0.9 + 0.2 * size, ref: 16 + size * 14, prio: 2, send: 0.35, rate: jitter(0.08), far: `${key}_far`, farFrom: 180 });
    const d = this.dist(pos);
    if (d < 25 * size + 15) this.duckFor(Math.min(0.6, 0.25 * size), 1.2);
  }
  /** A tank destroyed: the blast, then its ammunition cooking off, then a fire that burns down. */
  vehicleDestroyed(pos) {
    this.explosion(pos, 1.6);
    this.play('cookoff', { pos, gain: 0.8, ref: 14, prio: 1, send: 0.2, delay: 1.2 + Math.random() });
    if (this.dist(pos) < 220) {
      const L = this.loop('fire', { pos, cat: 'impacts', gain: 0, ref: 7 });
      if (L) { L.set(0.5); setTimeout(() => L.set(0.25), 15000); setTimeout(() => L.stop(), 38000); }
    }
  }
  splinter(pos, big = false) { this.play(big ? 'treeFall' : 'splinter', { pos, gain: big ? 0.9 : 0.7, ref: 8, prio: 0, send: 0.1, rate: jitter(0.2) }); }
  crash(pos, mine) { this.play('crash', { pos, gain: 1, ref: 12, prio: mine ? 3 : 1, send: 0.15, rate: jitter(0.1) }); }
  landing(world, pos, impact) { this.play(`ground${this.surface(world, pos)}`, { pos, gain: Math.min(1, impact * 0.1), ref: 10, prio: 1, rate: 0.7 }); }
  hydro(pos, long, mine) { this.play(long ? 'hydroLong' : 'hydro', { pos, cat: 'engines', gain: mine ? 0.7 : 0.5, ref: mine ? 10 : 6, prio: mine ? 3 : 0, send: 0 }); }

  // ---------------------------------------------------------------- interface
  /** Flag capture siren: winds up while a team is capturing, winds down when it stops. */
  siren(on, pos, enemy) {
    if (!this.ctx) return;
    if (on && !this.sirenL && this.buffers.siren) { this.sirenL = this.loop('siren', { pos, cat: 'ui', gain: 0, ref: 160 }); this.loops.delete(this.sirenL); }
    if (this.sirenL) {
      this.sirenL.set(on ? (enemy ? 0.5 : 0.32) : 0, on ? 1 : 0.85);
      if (!on) { const L = this.sirenL; this.sirenL = null; setTimeout(() => L.stop(), 1500); }
    }
  }
  ui(kind, gain = 1) { this.play(`ui_${kind}`, { cat: 'ui', gain, prio: 3, send: 0 }); }
  click() { this.ui('click', 0.9); }
  spotted() { this.ui('spotted'); }
  reload() { this.ui('ready', 0.8); }
  /** Live tone for small UI cues that need a custom pitch (kept from the first version). */
  tone({ type = 'sine', f0 = 100, f1 = 40, dur = 0.4, gain = 0.4 }) {
    if (!this.ctx || this.held) return;
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.bus.ui); o.start(t); o.stop(t + dur + 0.05);
  }
}
