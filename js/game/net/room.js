/**
 * Private rooms: the host's side (RoomHost) and a joining player's side (RoomClient).
 *
 * How a room is found: the host registers on the signalling server under the PeerJS id `ironvale-v1-<code>`.
 * A player who types the code connects to exactly that id, so the code is the address and no room directory or
 * game server is needed. The room exists only while the host's tab is open.
 *
 * The host owns the room: it accepts or refuses players, keeps the player list and tells everyone about changes.
 * A client can only ask (hello, leave) and answer pings; nothing it sends can change another player's slot.
 */
import { NET } from './netconfig.js';
import { loadPeerJS, makePeer, Link, newRoomCode, peerIdFor, sessionToken, cleanName, peerErrorText } from './transport.js';

const now = () => performance.now() / 1000;

export const REFUSE_TEXT = {
  version: 'Your copy of the game is a different version from the host\'s. Reload the page (Ctrl + Shift + R, or Cmd + Shift + R on a Mac) on both sides and try again.',
  full: 'The room is full (8 players).',
  locked: 'The host has locked the room.',
  kicked: 'The host removed you from this room.',
  closed: 'The host closed the room.',
  bad: 'The host could not accept this connection.',
  left: 'You left the room.',
  lost: 'Lost the connection to the host. The room may have closed.',
  started: 'The battle has already started.',
};

class Emitter {
  constructor(onChange) { this.onChange = onChange || (() => {}); }
  changed(what) { try { this.onChange(what); } catch (e) { console.warn(e); } }
}

// ---------------------------------------------------------------- host
export class RoomHost extends Emitter {
  /**
   * @param validTank (key) => bool: may a player bring this tank under the current settings
   * @param settings battle settings the host starts with { map, arty, fill, diff, reward }
   */
  constructor({ name, onChange, onMessage, validTank, settings, tank }) {
    super(onChange);
    this.onMessage = onMessage;           // battle messages from players, after validation of the sender
    this.validTank = validTank || (() => true);
    this.settings = { ...settings };
    this.phase = 'lobby';                 // lobby → loading → battle (→ lobby again after the battle)
    this.state = 'idle';
    this.error = null;
    this.code = null;
    this.locked = false;
    this.nextId = 1;
    this.banned = new Set();
    this.players = [{ id: 0, name: cleanName(name) || 'Host', host: true, status: 'ok', ping: 0, team: 0, tank: tank || null, ready: true }];
    this.signal = 'ok';
  }
  get me() { return this.players[0]; }

  /** Create the room: load PeerJS, claim a free room code on the signalling server. */
  async open() {
    this.state = 'loading'; this.changed('state');
    let lib;
    try { lib = await loadPeerJS(); } catch (e) { return this.fail(e.message); }
    if (this.state === 'closed') return;
    for (let attempt = 0; attempt < 5; attempt++) {
      this.code = newRoomCode();
      this.state = 'signalling'; this.changed('state');
      const r = await this.claim(lib.Peer, this.code);
      if (this.state === 'closed') { this.peer?.destroy(); return; }
      if (r === 'ok') break;
      if (r !== 'unavailable-id') return this.fail(peerErrorText(r));
      if (attempt === 4) return this.fail('Could not find a free room code. Try again.');
    }
    this.state = 'open'; this.changed('state');
    this.peer.on('connection', (c) => this.incoming(c));
    this.peer.on('disconnected', () => { this.signal = 'lost'; this.changed('signal'); this.resignal(); });
    this.peer.on('error', (e) => { if (e?.type === 'network' || e?.type === 'socket-error' || e?.type === 'server-error') { this.signal = 'lost'; this.changed('signal'); this.resignal(); } });
    this.hb = setInterval(() => this.heartbeat(), NET.heartbeat * 1000);
    this.unload = () => this.close(true);
    addEventListener('pagehide', this.unload);
  }
  claim(Peer, code) {
    return new Promise((resolve) => {
      const peer = makePeer(Peer, peerIdFor(code));
      const t = setTimeout(() => { done('server-error'); }, NET.connectTimeout * 1000);
      const done = (r) => {
        clearTimeout(t);
        peer.off('open', onOpen); peer.off('error', onErr);
        if (r === 'ok') this.peer = peer; else peer.destroy();
        resolve(r);
      };
      const onOpen = () => done('ok');
      const onErr = (e) => done(e?.type || 'server-error');
      peer.on('open', onOpen); peer.on('error', onErr);
    });
  }
  /** Lost the signalling server: running connections keep working; reconnect so new and returning players can find the room. */
  resignal() {
    if (this.resignalT || this.state !== 'open') return;
    this.resignalT = setTimeout(() => {
      this.resignalT = null;
      if (this.state !== 'open' || !this.peer || this.peer.destroyed) return;
      if (!this.peer.disconnected) { this.signal = 'ok'; this.changed('signal'); return; }
      try { this.peer.reconnect(); } catch { /* retried below */ }
      setTimeout(() => { if (this.peer && !this.peer.disconnected) { this.signal = 'ok'; this.changed('signal'); } else this.resignal(); }, 2500);
    }, 1500);
  }
  fail(msg) {
    this.state = 'error'; this.error = msg; this.changed('state');
    this.peer?.destroy(); this.peer = null;
  }

  incoming(conn) {
    if (this.state !== 'open' || conn.metadata?.app !== NET.app || conn.serialization !== 'raw') { try { conn.close(); } catch { /* ignore */ } return; }
    const link = new Link(conn, {
      msg: (o) => this.onMsg(link, o),
      bin: (b) => link.player && this.onBin?.(link.player, b),
      close: () => this.onLinkClose(link),
    }, true);
    // a connection that doesn't introduce itself quickly is dropped
    link.helloT = setTimeout(() => { if (!link.player) link.close(); }, 8000);
  }

  refuse(link, why) {
    link.send({ t: 'refuse', why });
    setTimeout(() => link.close(), 300);
  }

  onMsg(link, o) {
    const p = link.player;
    if (!p) {
      if (o.t !== 'hello') return;
      clearTimeout(link.helloT);
      if (o.proto !== NET.proto) return this.refuse(link, 'version');
      const token = typeof o.token === 'string' && /^[0-9a-f]{32}$/.test(o.token) ? o.token : null;
      if (!token) return this.refuse(link, 'bad');
      if (this.banned.has(token)) return this.refuse(link, 'kicked');
      let pl = this.players.find((q) => q.token === token);
      if (pl) {                                    // the same browser tab coming back: give it its slot again
        if (pl.link && pl.link !== link) { pl.link.player = null; pl.link.close(); }
      } else {
        if (this.phase !== 'lobby') return this.refuse(link, 'started');
        if (this.locked) return this.refuse(link, 'locked');
        if (this.players.length >= NET.maxPlayers) return this.refuse(link, 'full');
        if (this.nextId > 250) return this.refuse(link, 'full');
        pl = { id: this.nextId++, name: this.uniqueName(cleanName(o.name) || 'Player'), host: false, token, ping: 0, team: this.openTeam(), tank: null, ready: false };
        this.players.push(pl);
      }
      pl.link = link; pl.status = 'ok'; pl.lostAt = 0;
      link.player = pl;
      link.send({ t: 'welcome', you: pl.id, code: this.code, room: this.roomState() });
      this.broadcastRoster();
      this.changed('players');
      this.onMessage?.(pl, { t: 'joined' });     // the battle may need to bring a returning player back in
      return;
    }
    switch (o.t) {
      case 'tank':
        if (this.phase !== 'lobby' || typeof o.key !== 'string' || !this.validTank(o.key)) break;
        if (p.tank !== o.key) { p.tank = o.key; p.ready = false; this.broadcastRoster(); this.changed('players'); }
        break;
      case 'ready':
        if (this.phase !== 'lobby' || typeof o.on !== 'boolean') break;
        if (o.on && !p.tank) break;
        if (p.ready !== o.on) { p.ready = o.on; this.broadcastRoster(); this.changed('players'); }
        break;
      case 'pong':
        if (typeof o.ts === 'number' && Number.isFinite(o.ts)) { const rtt = performance.now() - o.ts; if (rtt >= 0 && rtt < 60000) p.ping = Math.round(p.ping ? p.ping * 0.6 + rtt * 0.4 : rtt); }
        break;
      case 'bye':
        this.remove(p, false);
        break;
      default:
        this.onMessage?.(p, o);
    }
  }

  uniqueName(n) {
    const taken = new Set(this.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(n.toLowerCase())) return n;
    for (let i = 2; ; i++) { const c = `${n.slice(0, NET.maxName - 2)} ${i}`; if (!taken.has(c.toLowerCase())) return c; }
  }

  onLinkClose(link) {
    const p = link.player;
    if (!p || p.link !== link) return;
    p.link = null;
    if (p.status !== 'lost') { p.status = 'lost'; p.lostAt = now(); this.broadcastRoster(); this.changed('players'); }
  }

  heartbeat() {
    const t = now();
    let dirty = false;
    for (const p of this.players.slice(1)) {
      if (p.link?.open) {
        p.link.send({ t: 'ping', ts: performance.now() });
        const quiet = (performance.now() - p.link.lastHeard) / 1000;
        const st = quiet > NET.lostAfter ? 'lost' : quiet > NET.unstableAfter ? 'unstable' : 'ok';
        if (st !== p.status) { p.status = st; if (st === 'lost') p.lostAt = t; dirty = true; }
      }
      if (p.status === 'lost' && t - p.lostAt > NET.holdSlot) { this.remove(p, false); dirty = false; }
    }
    this.hbN = (this.hbN || 0) + 1;
    if (dirty || this.hbN % 2 === 0) { this.broadcastRoster(); this.changed('players'); }
  }

  roomState() {
    return {
      locked: this.locked, phase: this.phase, settings: this.settings,
      players: this.players.map((p) => ({ id: p.id, name: p.name, host: p.host, status: p.status, ping: p.ping, team: p.team, tank: p.tank, ready: p.ready })),
    };
  }

  // ---------------------------------------------------------------- lobby (host decisions)
  /** Team a newcomer joins: the one with fewer players (A on a tie); the bench (null) when both are full. */
  openTeam() {
    const n = [0, 1].map((t) => this.players.filter((p) => p.team === t).length);
    if (n[0] >= NET.maxPerTeam && n[1] >= NET.maxPerTeam) return null;
    return n[1] < n[0] && n[1] < NET.maxPerTeam ? 1 : n[0] < NET.maxPerTeam ? 0 : 1;
  }
  setTeam(id, team) {
    const p = this.players.find((q) => q.id === id);
    if (!p || this.phase !== 'lobby' || (team !== 0 && team !== 1 && team !== null) || p.team === team) return false;
    if (team !== null && this.players.filter((q) => q.team === team).length >= NET.maxPerTeam) return false;
    p.team = team;
    this.broadcastRoster(); this.changed('players');
    return true;
  }
  /** Spread everyone over the two teams (bench included), keeping the host on its side. */
  autoTeams() {
    if (this.phase !== 'lobby') return;
    const others = this.players.filter((p) => !p.host);
    const hostT = this.me.team ?? 0;
    this.me.team = hostT;
    let n = [0, 0]; n[hostT] = 1;
    for (const p of others) { const t = n[0] <= n[1] ? 0 : 1; p.team = n[t] < NET.maxPerTeam ? t : 1 - t; n[p.team]++; }
    this.broadcastRoster(); this.changed('players');
  }
  setSetting(k, v) {
    if (this.phase !== 'lobby' || !(k in this.settings) || this.settings[k] === v) return;
    this.settings[k] = v;
    // a setting can make a chosen tank unavailable (artillery off, reward tank off): those players pick again
    for (const p of this.players) if (p.tank && !this.validTank(p.tank)) { p.tank = null; p.ready = false; }
    this.broadcastRoster(); this.changed('players');
  }
  setMyTank(key) {
    if (this.phase !== 'lobby' || !this.validTank(key)) return;
    this.me.tank = key;
    this.broadcastRoster(); this.changed('players');
  }
  setPhase(ph) {
    this.phase = ph;
    if (ph === 'lobby') for (const p of this.players) if (!p.host) p.ready = false;
    this.broadcastRoster(); this.changed('players');
  }
  /** Players who are in the room right now (connected or briefly reconnecting). */
  sendTo(id, o) { const p = this.players.find((q) => q.id === id); return p?.link?.open ? p.link.send(o) : false; }
  broadcastRoster() { this.broadcast({ t: 'roster', room: this.roomState() }); }
  broadcast(o) { for (const p of this.players) if (p.link?.open) p.link.send(o); }

  kick(id) {
    const p = this.players.find((q) => q.id === id && !q.host);
    if (!p) return;
    this.banned.add(p.token);
    if (p.link?.open) { p.link.send({ t: 'bye', why: 'kicked' }); p.link.closeAfterSend(); }
    this.remove(p, true);
  }
  remove(p, kicked) {
    const i = this.players.indexOf(p);
    if (i <= 0) return;
    this.players.splice(i, 1);
    if (p.link) { p.link.player = null; if (!kicked) p.link.close(); }
    this.broadcastRoster();
    this.changed('players');
  }
  setLocked(on) { this.locked = !!on; this.broadcastRoster(); this.changed('players'); }

  /** Close the room for everyone. */
  close(unloading = false) {
    if (this.state === 'closed') return;
    for (const p of this.players) if (p.link?.open) p.link.send({ t: 'bye', why: 'closed' });
    this.state = 'closed';
    clearInterval(this.hb); clearTimeout(this.resignalT);
    removeEventListener('pagehide', this.unload);
    const peer = this.peer; this.peer = null;
    const links = this.players.map((p) => p.link).filter(Boolean);
    if (unloading) { for (const l of links) l.close(); try { peer?.destroy(); } catch { /* ignore */ } }
    else {
      // let every goodbye leave before cutting the connections, then leave the matchmaking server
      for (const l of links) l.closeAfterSend();
      setTimeout(() => { for (const l of links) l.close(); try { peer?.destroy(); } catch { /* ignore */ } }, 2000);
    }
    this.changed('state');
  }
}

// ---------------------------------------------------------------- client
export class RoomClient extends Emitter {
  constructor({ code, name, onChange, onMessage }) {
    super(onChange);
    this.onMessage = onMessage;
    this.code = code;
    this.name = cleanName(name) || 'Player';
    this.token = sessionToken(code);
    this.state = 'idle';     // loading → signalling → connecting → joined (→ reconnecting → joined) | closed
    this.error = null;
    this.room = null;
    this.you = null;
    this.ping = 0;
  }

  async join() {
    this.state = 'loading'; this.changed('state');
    let lib;
    try { lib = await loadPeerJS(); } catch (e) { return this.end(e.message); }
    if (this.state === 'closed') return;
    this.state = 'signalling'; this.changed('state');
    this.peer = makePeer(lib.Peer);
    this.peer.on('error', (e) => this.peerError(e));
    this.peer.on('disconnected', () => { if (this.state !== 'closed') setTimeout(() => { try { if (this.peer && !this.peer.destroyed && this.peer.disconnected) this.peer.reconnect(); } catch { /* ignore */ } }, 1500); });
    const opened = await new Promise((res) => {
      const t = setTimeout(() => res(false), NET.connectTimeout * 1000);
      this.peer.once('open', () => { clearTimeout(t); res(true); });
      this.peer.once('error', () => { clearTimeout(t); res(false); });
    });
    if (this.state === 'closed') return;
    if (!opened) return this.end(this.error || peerErrorText('server-error'));
    this.state = 'connecting'; this.changed('state');
    this.connect();
    this.giveUpT = setTimeout(() => {
      if (this.state === 'connecting') this.end('Could not reach the host. One of the two networks may block direct connections (strict firewalls, some mobile or office networks). Try another network, or let someone else host.');
    }, NET.connectTimeout * 1000);
    this.watch = setInterval(() => this.check(), 1000);
    // a tab in the background may have its timers slowed down: look again as soon as it is shown
    this.onVis = () => { if (!document.hidden) this.check(); };
    document.addEventListener('visibilitychange', this.onVis);
    // closing or reloading the tab sends no goodbye: the host keeps the slot for a while, so a reload rejoins it
    this.unload = () => this.end(REFUSE_TEXT.left, true);
    addEventListener('pagehide', this.unload);
  }

  connect() {
    if (this.link) { this.link.h = {}; this.link.close(); }
    const conn = this.peer.connect(peerIdFor(this.code), { reliable: true, serialization: 'raw', metadata: { app: NET.app } });
    const link = (this.link = new Link(conn, {
      open: () => link.send({ t: 'hello', proto: NET.proto, name: this.name, token: this.token }),
      msg: (o) => this.onMsg(o),
      bin: (b) => this.onBin?.(b),
      close: () => { if (this.link === link) this.lostLink(); },
    }));
    this.attemptAt = now();
  }

  peerError(e) {
    const type = e?.type;
    if (this.state === 'closed') return;
    if (type === 'peer-unavailable') {
      if (this.state === 'reconnecting') { this.missed = (this.missed || 0) + 1; if (this.missed >= 3) this.end(REFUSE_TEXT.lost); return; }
      return this.end(peerErrorText(type));
    }
    if (this.state === 'signalling' || this.state === 'loading') { this.error = peerErrorText(type); return; }
    if (type === 'network' || type === 'socket-error' || type === 'server-error') return;   // signalling hiccup: P2P link may still be fine
    if (this.state === 'connecting') this.end(peerErrorText(type));
  }

  onMsg(o) {
    switch (o.t) {
      case 'welcome':
        clearTimeout(this.giveUpT);
        this.you = o.you; this.room = o.room; this.missed = 0;
        this.state = 'joined'; this.changed('state');
        break;
      case 'refuse':
        this.end(REFUSE_TEXT[o.why] || REFUSE_TEXT.bad);
        break;
      case 'roster':
        if (o.room && Array.isArray(o.room.players)) { this.room = o.room; const me = o.room.players.find((p) => p.id === this.you); if (me) this.ping = me.ping; this.changed('players'); }
        break;
      case 'ping':
        this.link.send({ t: 'pong', ts: o.ts });
        break;
      case 'bye':
        this.end(REFUSE_TEXT[o.why] || REFUSE_TEXT.closed);
        break;
      default:
        this.onMessage?.(o);
    }
  }

  /** Every second: notice a silent host, and keep retrying while reconnecting. */
  check() {
    if (this.state === 'joined' && this.link && (performance.now() - this.link.lastHeard) / 1000 > NET.lostAfter) this.lostLink();
    if (this.state === 'reconnecting') {
      if (now() - this.lostAt > NET.holdSlot) return this.end(REFUSE_TEXT.lost);
      if (!this.link?.open && now() - this.attemptAt > Math.max(NET.retryEvery, 4)) this.connect();
    }
  }
  lostLink() {
    if (this.state !== 'joined') { if (this.state === 'connecting') this.end('The connection to the host failed. One of the networks may block direct connections: try another network.'); return; }
    this.state = 'reconnecting'; this.lostAt = now(); this.changed('state');
    this.connect();
  }
  send(o) { return this.link?.send(o); }

  leave(unloading = false) {
    if (this.state === 'closed') return;
    if (this.link?.open) this.link.send({ t: 'bye' });
    this.end(REFUSE_TEXT.left, unloading);
  }
  end(msg, unloading = false) {
    if (this.state === 'closed') return;
    this.state = 'closed'; this.error = msg;
    clearTimeout(this.giveUpT); clearInterval(this.watch);
    removeEventListener('pagehide', this.unload);
    document.removeEventListener('visibilitychange', this.onVis);
    const link = this.link, peer = this.peer;
    this.link = null; this.peer = null;
    const fin = () => { if (link) { link.h = {}; link.close(); } try { peer?.destroy(); } catch { /* ignore */ } };
    if (unloading) fin(); else setTimeout(fin, 200);
    this.changed('state');
  }
}
