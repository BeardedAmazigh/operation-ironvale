/**
 * Network transport for private battles: loads PeerJS on demand, wraps one browser-to-browser connection (`Link`)
 * and makes room codes. Nothing here knows about the game.
 *
 * A Link has two channels over the same WebRTC connection:
 *  - reliable, ordered (the PeerJS data connection): JSON text for the lobby and for battle events;
 *  - unreliable, unordered (a second, pre-agreed data channel, no retransmits): binary inputs and snapshots, where a
 *    late message is worthless. If that channel can't open, binary messages fall back to the reliable one.
 * Everything received is size-checked, rate-limited and parsed defensively before the game sees it.
 */
import { NET, NETSIM } from './netconfig.js';

let lib = null;
/** Load the PeerJS library (vendor/peerjs.min.js) the first time multiplayer is used. Single player never loads it. */
export function loadPeerJS() {
  if (window.peerjs?.Peer) return Promise.resolve(window.peerjs);
  return (lib ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../../../vendor/peerjs.min.js', import.meta.url).href;
    s.onload = () => (window.peerjs?.Peer ? resolve(window.peerjs) : reject(new Error('The network library did not start.')));
    s.onerror = () => { lib = null; s.remove(); reject(new Error('Could not load the network library. Check your connection.')); };
    document.head.appendChild(s);
  }));
}

/** A new PeerJS peer with the configured signalling and ICE servers (id: undefined = let the server pick one). */
export function makePeer(Peer, id) {
  const S = NET.signalling;
  return new Peer(id, { host: S.host, port: S.port, path: S.path, secure: S.secure, key: S.key, debug: 0, config: { iceServers: NET.iceServers } });
}

// ---------------------------------------------------------------- room codes
/** No look-alikes (0/O, 1/I/L): a code can be read out loud or typed from a phone screen. */
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRoomCode() {
  const out = [];
  const b = new Uint8Array(16);
  while (out.length < 6) {
    crypto.getRandomValues(b);
    for (const x of b) if (x < 248 && out.length < 6) out.push(ALPHA[x % 31]);   // 248 = 8 × 31: no bias
  }
  return out.join('');
}
/** Room code from what a player typed or pasted: "IRON-K7QM4X", "k7qm4x" or a whole invitation link. Null if invalid. */
export function parseRoomCode(text) {
  let s = String(text || '').trim();
  const m = s.match(/[?&#]join=([A-Za-z0-9-]+)/);
  if (m) s = m[1];
  s = s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^IRON/, '');
  return s.length === 6 && [...s].every((c) => ALPHA.includes(c)) ? s : null;
}
export const showCode = (code) => `IRON-${code}`;
export const peerIdFor = (code) => NET.idPrefix + code.toLowerCase();
export const inviteLink = (code) => `${location.origin}${location.pathname}?join=IRON-${code}`;

/** A random secret that identifies this browser tab in one room, so it can reconnect to its own slot (kept per tab). */
export function sessionToken(code) {
  const k = `ti:mp:tok:${code}`;
  try { const t = sessionStorage.getItem(k); if (t && /^[0-9a-f]{32}$/.test(t)) return t; } catch { /* private mode */ }
  const t = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem(k, t); } catch { /* ignore */ }
  return t;
}

/** A player name safe to show anywhere: no markup or control characters, trimmed, at most NET.maxName characters. */
export function cleanName(s) {
  const n = String(s ?? '').replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, NET.maxName);
  return n || null;
}

// ---------------------------------------------------------------- link
const UCH_ID = 512;   // id of the pre-agreed unreliable channel (PeerJS's own channel takes 0 or 1)

export class Link {
  /**
   * @param conn an open-or-opening PeerJS DataConnection (serialization 'raw')
   * @param h { msg(obj), bin(ArrayBuffer), open(), close(why) }
   * @param limit rate-limit what this peer sends (the host limits its clients)
   */
  constructor(conn, h, limit = false) {
    this.conn = conn; this.h = h; this.limit = limit;
    this.open = false; this.closed = false;
    this.u = null;
    this.bucket = NET.rate.burst; this.bucketT = performance.now();
    this.lastHeard = performance.now();
    this.simT = 0;
    this.bytesIn = 0; this.bytesOut = 0;
    conn.on('open', () => this.onOpen());
    conn.on('data', (d) => this.recv(d, true));
    conn.on('close', () => this.onClose('closed'));
    conn.on('error', () => this.onClose('error'));
    conn.on('iceStateChanged', (s) => { if (s === 'failed') this.onClose('ice-failed'); });
    if (conn.open) this.onOpen();
  }
  onOpen() {
    if (this.open || this.closed) return;
    this.open = true;
    try {
      const pc = this.conn.peerConnection;
      const u = pc.createDataChannel('u', { negotiated: true, id: UCH_ID, ordered: false, maxRetransmits: 0 });
      u.binaryType = 'arraybuffer';
      u.onmessage = (e) => this.recv(e.data, false);
      u.onclose = () => { if (this.u === u) this.u = null; };
      this.uch = u;
      u.onopen = () => { this.u = u; };
    } catch { /* falls back to the reliable channel */ }
    this.h.open?.();
  }
  onClose(why) {
    if (this.closed) return;
    this.closed = true; this.open = false;
    try { this.uch?.close(); } catch { /* ignore */ }
    try { this.conn.close(); } catch { /* ignore */ }
    this.h.close?.(why);
  }
  close() { this.onClose('local'); }
  /** Close once everything already sent has left this browser (at most `max` ms), so a goodbye isn't cut off. */
  closeAfterSend(max = 1500) {
    const t0 = performance.now();
    const wait = () => {
      if (this.closed) return;
      const dc = this.conn.dataChannel;
      const pending = (this.conn.bufferSize || 0) + (dc && dc.readyState === 'open' ? dc.bufferedAmount : 0);
      if (pending > 0 && performance.now() - t0 < max) { setTimeout(wait, 40); return; }
      setTimeout(() => this.close(), 200);   // a little longer for the last packets to arrive
    };
    wait();
  }

  /** Reliable, ordered: a small JSON object. */
  send(obj) {
    if (!this.open) return false;
    const s = JSON.stringify(obj);
    this.bytesOut += s.length;
    try { this.conn.send(s); return true; } catch { return false; }
  }
  /** Unreliable (falls back to reliable): an ArrayBuffer. */
  sendBin(buf) {
    if (!this.open) return false;
    this.bytesOut += buf.byteLength;
    try {
      if (this.u && this.u.readyState === 'open') { if (this.u.bufferedAmount < 65536) this.u.send(buf); return true; }
      this.conn.send(buf); return true;
    } catch { return false; }
  }

  recv(d, reliable) {
    if (this.closed) return;
    // rate limit (token bucket): a flood is dropped, not processed
    const now = performance.now();
    if (this.limit) {
      this.bucket = Math.min(NET.rate.burst, this.bucket + ((now - this.bucketT) / 1000) * NET.rate.perSec);
      this.bucketT = now;
      if (this.bucket < 1) { this.dropped = (this.dropped || 0) + 1; return; }
      this.bucket--;
    }
    if (NETSIM) {
      if (!reliable && Math.random() * 100 < NETSIM.loss) return;
      const at = now + NETSIM.lat + Math.random() * NETSIM.jit;
      const t = reliable ? (this.simT = Math.max(this.simT, at)) : at;   // reliable stays in order
      setTimeout(() => this.deliver(d), Math.max(0, t - now));
      return;
    }
    this.deliver(d);
  }
  deliver(d) {
    if (this.closed) return;
    this.lastHeard = performance.now();
    if (typeof d === 'string') {
      this.bytesIn += d.length;
      if (d.length > NET.maxReliable) return;
      let o;
      try { o = JSON.parse(d); } catch { return; }
      if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.t !== 'string') return;
      try { this.h.msg?.(o); } catch (e) { console.warn('net: message handler failed', o.t, e); }
    } else {
      const buf = d instanceof ArrayBuffer ? d : ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : null;
      if (!buf) return;
      this.bytesIn += buf.byteLength;
      if (buf.byteLength > NET.maxUnreliable * 4) return;
      try { this.h.bin?.(buf); } catch (e) { console.warn('net: binary handler failed', e); }
    }
  }
}

/** Readable text for a PeerJS error type. */
export function peerErrorText(type) {
  return {
    'browser-incompatible': 'This browser does not support WebRTC connections.',
    'peer-unavailable': 'No room with this code is open. Check the code, or ask the host whether the room is still open.',
    'network': 'Lost the connection to the matchmaking server. Check your internet connection.',
    'server-error': 'The matchmaking server could not be reached. It is a free public service and may be busy: try again in a minute.',
    'socket-error': 'The matchmaking server could not be reached. Check your internet connection.',
    'socket-closed': 'The connection to the matchmaking server closed.',
    'unavailable-id': 'This room code is already in use.',
    'webrtc': 'The browser could not set up the connection.',
    'ssl-unavailable': 'A secure connection to the matchmaking server is not available.',
  }[type] || 'The connection failed.';
}
