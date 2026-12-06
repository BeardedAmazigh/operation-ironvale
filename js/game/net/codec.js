/**
 * Binary messages for a private battle: the host's snapshots (20 per second) and a player's inputs (20 per second).
 * Fixed layouts, little-endian; anything that doesn't decode cleanly is rejected (null), never half-applied.
 * Lobby messages and battle events are small JSON objects on the reliable channel instead (see battle.js).
 */
export const MSG_SNAP = 1, MSG_INPUT = 2;
export const AMMO = ['AP', 'HE', 'SP'];

const I16 = 32767;
const ang = (a) => Math.round((Math.atan2(Math.sin(a), Math.cos(a)) / Math.PI) * I16);      // any angle → int16
const unang = (v) => (v / I16) * Math.PI;
const small = (a, k) => Math.max(-I16, Math.min(I16, Math.round(a * k)));
const fin = (x) => Number.isFinite(x);

// ---------------------------------------------------------------- input (player → host): 22 bytes
// 0 type · 1 sender clock (f64, s) · 9 throttle (i8 %) · 10 steer (i8 %) · 11 flags · 12 fire presses (u8, wraps) ·
// 13/15/17 aim point x, y, z (i16, decimetres) · 19 spare · 20 spare
export const INPUT_BYTES = 22;
/** @param i { t, throttle, steer, aim (Vector3|null), trigger, carReverse, fireSeq } */
export function encodeInput(i) {
  const b = new ArrayBuffer(INPUT_BYTES), d = new DataView(b), a = i.aim;
  d.setUint8(0, MSG_INPUT);
  d.setFloat64(1, i.t, true);
  d.setInt8(9, Math.round(Math.max(-1, Math.min(1, i.throttle || 0)) * 100));
  d.setInt8(10, Math.round(Math.max(-1, Math.min(1, i.steer || 0)) * 100));
  d.setUint8(11, (i.trigger ? 1 : 0) | (i.carReverse ? 2 : 0) | (a ? 4 : 0));
  d.setUint8(12, i.fireSeq & 255);
  d.setInt16(13, a ? small(a.x, 10) : 0, true);
  d.setInt16(15, a ? small(a.y, 10) : 0, true);
  d.setInt16(17, a ? small(a.z, 10) : 0, true);
  return b;
}
export function decodeInput(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength !== INPUT_BYTES) return null;
  const d = new DataView(buf);
  if (d.getUint8(0) !== MSG_INPUT) return null;
  const t = d.getFloat64(1, true);
  if (!fin(t)) return null;
  const f = d.getUint8(11);
  const o = {
    t, throttle: Math.max(-1, Math.min(1, d.getInt8(9) / 100)), steer: Math.max(-1, Math.min(1, d.getInt8(10) / 100)),
    trigger: !!(f & 1), carReverse: !!(f & 2), fireSeq: d.getUint8(12),
    aim: f & 4 ? { x: d.getInt16(13, true) / 10, y: d.getInt16(15, true) / 10, z: d.getInt16(17, true) / 10 } : null,
  };
  return o;
}

// ---------------------------------------------------------------- snapshot (host → player)
const HEAD = 36, OWN = 32, VEH = 32;
/**
 * @param s { seq, time, left, cap:[p0,p1], capTeam, contested, echo, own: {...}|null, list: [{vid, flags, v}] }
 * vehicle flags: 1 alive · 2 seen by the receiver's team · 4 left track off · 8 right track off · 16 siege wanted ·
 * 32 seen by the receiver's enemies (spotted lamp) · 64 overturned
 */
export function encodeSnapshot(s) {
  const n = s.list.length, b = new ArrayBuffer(HEAD + (s.own ? OWN : 0) + n * VEH), d = new DataView(b);
  d.setUint8(0, MSG_SNAP);
  d.setUint16(1, s.seq & 0xffff, true);
  d.setFloat64(3, s.time, true);
  d.setFloat32(11, s.left, true);
  d.setFloat32(15, s.cap[0], true); d.setFloat32(19, s.cap[1], true);
  d.setInt8(23, s.capTeam ?? -1);
  d.setUint8(24, (s.contested ? 1 : 0) | (s.own ? 2 : 0));
  d.setFloat64(25, s.echo ?? -1, true);
  d.setUint8(33, n);
  d.setUint16(34, 0, true);
  let o = HEAD;
  if (s.own) {
    const w = s.own;
    d.setUint8(o, w.vid);
    d.setFloat32(o + 1, w.reloadLeft, true); d.setFloat32(o + 5, w.reloadTotal, true);
    d.setUint8(o + 9, Math.min(255, w.magLeft));
    d.setUint8(o + 10, (w.magReloading ? 1 : 0) | (w.hydroBusy ? 2 : 0));
    d.setUint8(o + 11, Math.max(0, AMMO.indexOf(w.ammo))); d.setUint8(o + 12, Math.max(0, AMMO.indexOf(w.magAmmo)));
    d.setUint8(o + 13, Math.min(255, w.spLeft));
    d.setUint16(o + 14, Math.min(65535, w.shellsLeft === Infinity ? 65535 : w.shellsLeft), true);
    d.setFloat32(o + 16, w.dispersion, true);
    d.setFloat32(o + 20, w.kitReadyAt, true); d.setFloat32(o + 24, w.trackRepairAt, true);
    d.setFloat32(o + 28, w.hydroK, true);
    o += OWN;
  }
  for (const it of s.list) {
    const v = it.v;
    d.setUint8(o, it.vid); d.setUint8(o + 1, it.flags);
    d.setFloat32(o + 2, v.pos.x, true); d.setFloat32(o + 6, v.pos.y, true); d.setFloat32(o + 10, v.pos.z, true);
    d.setInt16(o + 14, ang(v.heading), true); d.setInt16(o + 16, ang(v.pitch), true); d.setInt16(o + 18, ang(v.roll), true);
    d.setInt16(o + 20, ang(v.turretYaw), true); d.setInt16(o + 22, ang(v.gunPitch), true);
    d.setInt16(o + 24, small(v.speed, 100), true); d.setInt16(o + 26, small(v.yawRate, 1000), true);
    d.setUint16(o + 28, Math.max(0, Math.min(65535, Math.ceil(v.hp))), true);
    d.setUint8(o + 30, Math.round(Math.max(0, Math.min(1, v.hydro?.k || 0)) * 255));
    d.setInt8(o + 31, Math.max(-127, Math.min(127, Math.round((v.hydro?.posture || 0) * 200))));
    o += VEH;
  }
  return b;
}
export function decodeSnapshot(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < HEAD) return null;
  const d = new DataView(buf);
  if (d.getUint8(0) !== MSG_SNAP) return null;
  const n = d.getUint8(33), hasOwn = !!(d.getUint8(24) & 2);
  if (buf.byteLength !== HEAD + (hasOwn ? OWN : 0) + n * VEH) return null;
  const s = {
    seq: d.getUint16(1, true), time: d.getFloat64(3, true), left: d.getFloat32(11, true),
    cap: [d.getFloat32(15, true), d.getFloat32(19, true)], capTeam: d.getInt8(23), contested: !!(d.getUint8(24) & 1),
    echo: d.getFloat64(25, true), own: null, list: [],
  };
  if (s.capTeam < 0) s.capTeam = null;
  let o = HEAD;
  if (hasOwn) {
    const f = d.getUint8(o + 10), sh = d.getUint16(o + 14, true);
    s.own = {
      vid: d.getUint8(o), reloadLeft: d.getFloat32(o + 1, true), reloadTotal: d.getFloat32(o + 5, true), magLeft: d.getUint8(o + 9),
      magReloading: !!(f & 1), hydroBusy: !!(f & 2), ammo: AMMO[d.getUint8(o + 11)] || 'AP', magAmmo: AMMO[d.getUint8(o + 12)] || 'AP',
      spLeft: d.getUint8(o + 13), shellsLeft: sh === 65535 ? Infinity : sh, dispersion: d.getFloat32(o + 16, true),
      kitReadyAt: d.getFloat32(o + 20, true), trackRepairAt: d.getFloat32(o + 24, true), hydroK: d.getFloat32(o + 28, true),
    };
    o += OWN;
  }
  for (let i = 0; i < n; i++, o += VEH) {
    s.list.push({
      vid: d.getUint8(o), flags: d.getUint8(o + 1),
      x: d.getFloat32(o + 2, true), y: d.getFloat32(o + 6, true), z: d.getFloat32(o + 10, true),
      heading: unang(d.getInt16(o + 14, true)), pitch: unang(d.getInt16(o + 16, true)), roll: unang(d.getInt16(o + 18, true)),
      turretYaw: unang(d.getInt16(o + 20, true)), gunPitch: unang(d.getInt16(o + 22, true)),
      speed: d.getInt16(o + 24, true) / 100, yawRate: d.getInt16(o + 26, true) / 1000, hp: d.getUint16(o + 28, true), hydroK: d.getUint8(o + 30) / 255, posture: d.getInt8(o + 31) / 200,
    });
  }
  for (const v of s.list) if (![v.x, v.y, v.z].every(fin)) return null;
  return s;
}
