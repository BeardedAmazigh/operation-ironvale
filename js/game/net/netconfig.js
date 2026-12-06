/**
 * Private multiplayer: every network setting in one place, so the signalling server, the relay (TURN) servers and the
 * timing can change without touching the game code.
 *
 * Services used (no account, no cost, no guarantee):
 *  - PeerJS cloud signalling (0.peerjs.com): only introduces two browsers to each other; game traffic never goes through it.
 *  - Google STUN: lets a browser learn its public address so the two browsers can connect directly.
 *  - PeerJS TURN (eu-0 / us-0.turn.peerjs.com): a shared, best-effort relay for networks that block direct connections.
 * To use your own servers later, change `signalling` and `iceServers` here (e.g. a self-hosted PeerJS server and coturn).
 */
const q = new URLSearchParams(typeof location === 'object' ? location.search : '');
const debug = q.has('debug');

export const NET = {
  proto: 1,                            // message format version: a client with another version is refused (stale cache)
  app: 'ironvale',
  idPrefix: 'ironvale-v1-',            // PeerJS id of a room = prefix + lower-case room code
  maxPlayers: 8,                       // humans, host included
  maxPerTeam: 4,

  signalling: { host: '0.peerjs.com', port: 443, path: '/', secure: true, key: 'peerjs' },
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
  ],

  heartbeat: 1,                        // s between pings
  unstableAfter: 4,                    // s of silence before a player shows as unstable
  lostAfter: 8,                        // s of silence before a player counts as disconnected
  holdSlot: 60,                        // s a disconnected player's slot is kept for a reconnect
  connectTimeout: 15,                  // s to reach the host before giving up
  retryEvery: 2,                       // s between reconnect attempts

  snapshotHz: 20,                      // authoritative state updates per second (battle, phase 3)
  inputHz: 20,                         // max input messages per second from a client (battle, phase 3)

  maxReliable: 16384,                  // bytes: a bigger reliable message is dropped unread
  maxUnreliable: 1500,                 // bytes
  rate: { perSec: 60, burst: 120 },    // messages a peer may send (token bucket); extra ones are dropped
  maxName: 16,
};

// tests and debugging only: ?debug&peer=127.0.0.1:9000 (a local PeerJS server), ?debug&ice=none (no STUN/TURN)
if (debug && q.get('peer')) {
  const [host, port] = q.get('peer').split(':');
  NET.signalling = { host, port: +port || 9000, path: '/', secure: false, key: 'peerjs' };
}
if (debug && q.get('ice') === 'none') NET.iceServers = [];

/**
 * Simulated network conditions for testing (?netsim=lat:120,jit:30,loss:5): each side delays what it receives by
 * lat ± jit ms and drops loss % of the unreliable messages. Reliable messages keep their order and are never dropped.
 */
export const NETSIM = (() => {
  const s = q.get('netsim');
  if (!s) return null;
  const o = { lat: 0, jit: 0, loss: 0 };
  for (const kv of s.split(',')) { const [k, v] = kv.split(':'); if (k in o) o[k] = Math.max(0, +v || 0); }
  return o;
})();
