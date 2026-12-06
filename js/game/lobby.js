/**
 * Private battles screens: Host a game, Join a game, and the room (code, invitation link, teams, battlefield, tanks,
 * Ready / Start). The room logic lives in net/room.js and the battle sync in net/battle.js; this file draws the screens,
 * forwards button presses, and moves between the room and the battle.
 */
import { RoomHost, RoomClient } from './net/room.js';
import { NET } from './net/netconfig.js';
import { parseRoomCode, showCode, inviteLink, cleanName } from './net/transport.js';
import { BattleHost, BattleClient, buildSetup, startProblem } from './net/battle.js';
import { SPECS } from './vehicle.js';
import { NATIONS, NATION_KEYS, CLASS_KEYS, CLASSES } from './nations.js';
import { THEMES, THEME_KEYS } from './themes.js';
import { DIFFICULTY, DIFFICULTY_KEYS } from './ai/difficulty.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameStore = {
  get() { try { return cleanName(localStorage.getItem('ti:mp:name')) || ''; } catch { return ''; } },
  set(n) { try { localStorage.setItem('ti:mp:name', n); } catch { /* ignore */ } },
};
const STEPS = { loading: 'Loading the network library', signalling: 'Contacting the matchmaking server', connecting: 'Connecting to the host', joined: 'Joined' };
const STATUS = { ok: 'Connected', unstable: 'Unstable', lost: 'Reconnecting' };
const SETTINGS_KEY = 'ti:mp:settings';
const DEFAULTS = { map: 'valley', arty: false, fill: true, diff: 'normal' };
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { /* ignore */ }
  return { map: THEME_KEYS.includes(s.map) ? s.map : DEFAULTS.map, arty: s.arty === true, fill: s.fill !== false, diff: DIFFICULTY_KEYS.includes(s.diff) ? s.diff : DEFAULTS.diff };
}
/** Tanks allowed in a private battle: every nation's tanks (artillery only when it is on); not the reward tank. */
const tankOk = (settings) => (k) => typeof k === 'string' && Object.hasOwn(SPECS, k) && !SPECS[k].reward && (!SPECS[k].arty || !!settings.arty);

export class PrivateBattles {
  constructor(game) {
    this.game = game;
    this.room = null;
    this.battle = null;
    this.el = null;
  }

  build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'g-mp';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Private battles');
    el.innerHTML = `
      <header class="g-ihead">
        <h3 class="stencil">Private battle</h3>
        <span class="g-mpchip" hidden></span>
        <button type="button" class="g-iclose" aria-label="Close">✕</button>
      </header>
      <div class="g-mpbody"></div>`;
    document.body.appendChild(el);
    this.body = el.querySelector('.g-mpbody');
    this.chip = el.querySelector('.g-mpchip');
    el.querySelector('.g-iclose').addEventListener('click', () => this.close());
    el.addEventListener('click', (e) => this.onClick(e));
    el.addEventListener('change', (e) => this.onChangeSetting(e));
    this.onKey = (e) => { if (e.key === 'Escape' && !this.el.hidden && !this.room) { e.stopPropagation(); this.close(); } };
    this.mounted = true;
  }

  show() {
    if (!this.el) this.build();
    this.el.hidden = false;
    document.documentElement.classList.add('g-inspecting');
    addEventListener('keydown', this.onKey, true);
  }
  /** The battle takes the screen: the room stays open behind it. */
  hide() {
    if (!this.el) return;
    this.el.hidden = true;
    document.documentElement.classList.remove('g-inspecting');
    removeEventListener('keydown', this.onKey, true);
  }
  /** Close the screen; an open room is closed (host) or left (player) after a confirmation. */
  close() {
    if (this.active()) {
      const host = this.room instanceof RoomHost;
      if (!confirm(host ? 'Close the room for everyone?' : 'Leave the room?')) return;
    }
    this.dropRoom();
    this.el.hidden = true;
    this.chip.hidden = true;
    document.documentElement.classList.remove('g-inspecting');
    removeEventListener('keydown', this.onKey, true);
    this.setJoinParam(null);   // a closed room is spent: a reload shouldn't try it again
  }

  /** A room is open (hosting) or joined (or on its way). */
  active() { return !!this.room && this.room.state !== 'closed' && this.room.state !== 'error'; }
  /** Close (host) or leave (player) the current room without asking: a room never outlives its screen. */
  dropRoom() {
    const r = this.room;
    this.room = null;
    if (this.battle) { const b = this.battle; this.battle = null; if (this.game.net === b) this.game.exit(); else b.detach(); }
    if (r && r.state !== 'closed' && r.state !== 'error') (r instanceof RoomHost ? r.close() : r.leave());
  }

  // ---------------------------------------------------------------- entry screens
  openHost() {
    this.dropRoom();
    this.show();
    this.mode = 'host';
    this.body.innerHTML = `
      <section class="g-mpcard g-mpentry">
        <h4>Host a private battle</h4>
        <p>You create a room and invite up to 7 friends with a code or a link. Your browser runs the battle for everyone.</p>
        <label class="g-mpfield"><span>Your name</span><input class="g-mpname" maxlength="${NET.maxName}" autocomplete="nickname" value="${esc(nameStore.get())}" placeholder="Commander"></label>
        <button type="button" class="btn primary" data-a="create">Create room</button>
        ${this.limitsHtml(true)}
      </section>`;
    this.body.querySelector('.g-mpname').focus();
  }
  /** Keep ?join=<code> in the address while in a room, so reloading the tab rejoins it (other parameters are kept). */
  setJoinParam(code) {
    const q = new URLSearchParams(location.search);
    if (code) q.set('join', showCode(code)); else if (q.has('join')) q.delete('join'); else return;
    const s = q.toString().replace(/=(?=&|$)/g, '');
    history.replaceState(null, '', location.pathname + (s ? `?${s}` : '') + location.hash);
  }
  /** This tab was in room `code` (it holds the room's session token): it may rejoin without asking again. */
  wasIn(code) { try { return !!sessionStorage.getItem(`ti:mp:tok:${code}`); } catch { return false; } }

  openJoin(code = '') {
    this.dropRoom();
    this.show();
    this.mode = 'join';
    const c = parseRoomCode(code);
    if (c && this.wasIn(c) && nameStore.get()) { this.startJoin(c, nameStore.get()); return; }   // reloaded mid-room: straight back in
    this.body.innerHTML = `
      <section class="g-mpcard g-mpentry">
        <h4>Join a private battle</h4>
        <p>Type the invitation code your host sent you, or paste their invitation link.</p>
        <label class="g-mpfield"><span>Your name</span><input class="g-mpname" maxlength="${NET.maxName}" autocomplete="nickname" value="${esc(nameStore.get())}" placeholder="Commander"></label>
        <label class="g-mpfield"><span>Invitation code</span><input class="g-mpcode" maxlength="200" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="IRON-XXXXXX" value="${c ? showCode(c) : ''}"></label>
        <p class="g-mperr" hidden></p>
        <button type="button" class="btn primary" data-a="join">Join room</button>
        ${this.limitsHtml(false)}
      </section>`;
    this.body.querySelector(c ? '.g-mpname' : '.g-mpcode').focus();
    this.body.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.onClick({ target: this.body.querySelector('[data-a="join"]') }); }));
  }
  limitsHtml(host) {
    return `<ul class="g-mpnotes">
      ${host ? '<li><b>Keep this tab open and in front.</b> If you close it, lose your connection or put the device to sleep, the battle ends for everyone. Hosting from a computer is best.</li>' : '<li>The battle runs in the host\'s browser. If the host leaves, the battle ends.</li>'}
      <li>Connections go directly between browsers. Some strict networks (offices, schools, some mobile carriers) block them; a free public relay is tried, but it isn't guaranteed.</li>
      <li>This is a private game between friends, not a cheat-proof competitive server.</li>
    </ul>`;
  }

  readName() {
    const n = cleanName(this.body.querySelector('.g-mpname')?.value);
    if (n) nameStore.set(n);
    return n || 'Commander';
  }

  // ---------------------------------------------------------------- actions
  onClick(e) {
    const b = e.target.closest?.('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'create') {
      this.dropRoom();
      const name = this.readName();
      const settings = loadSettings(), ok = tankOk(settings), sel = this.game.selectedKey;
      const room = new RoomHost({
        name, settings, tank: ok(sel) ? sel : `${SPECS[sel]?.nation || 'ussr'}_medium`,
        onChange: (w) => this.onRoomChange(w),
        onMessage: (p, o) => this.battle?.onMsg(p, o),
        validTank: (k) => tankOk(room.settings)(k),
      });
      this.room = room;
      this.nation = SPECS[room.me.tank]?.nation;
      this.room.open();
      this.render();
    } else if (a === 'join') {
      const code = parseRoomCode(this.body.querySelector('.g-mpcode')?.value);
      const err = this.body.querySelector('.g-mperr');
      if (!code) { err.hidden = false; err.textContent = 'That code doesn\'t look right: it is IRON- followed by 6 letters and numbers.'; return; }
      this.startJoin(code, this.readName());
    } else if (a === 'copycode') this.copy(showCode(this.room.code), b);
    else if (a === 'copylink') this.copy(inviteLink(this.room.code), b);
    else if (a === 'kick') {
      const id = +b.dataset.id, p = this.room.players.find((q) => q.id === id);
      if (p && confirm(`Remove ${p.name} from the room? They won't be able to rejoin it.`)) this.room.kick(id);
    } else if (a === 'lock') this.room.setLocked(!this.room.locked);
    else if (a === 'leave') this.close();
    else if (a === 'team') this.room.setTeam(+b.dataset.id, b.dataset.t === 'bench' ? null : +b.dataset.t);
    else if (a === 'autoteams') this.room.autoTeams();
    else if (a === 'nation') { this.nation = b.dataset.n; this.render(); }
    else if (a === 'tank') {
      const k = b.dataset.k;
      if (this.room instanceof RoomHost) this.room.setMyTank(k); else { this.room.send({ t: 'tank', key: k }); this.pickedTank = true; }
      this.game.audio?.click?.();
    } else if (a === 'ready') { const me = this.view().mine; if (me) this.room.send({ t: 'ready', on: !me.ready }); }
    else if (a === 'start') this.startBattle();
    else if (a === 'back') { const m = this.mode, code = this.room?.code; this.room = null; m === 'host' ? this.openHost() : this.openJoin(code ? showCode(code) : ''); }
  }
  startJoin(code, name) {
    this.dropRoom();
    this.mode = 'join';
    this.pickedTank = false;
    this.room = new RoomClient({ code, name, onChange: (w) => this.onRoomChange(w), onMessage: (o) => this.fromHost(o) });
    this.room.join();
    this.render();
  }
  onChangeSetting(e) {
    const k = e.target.dataset?.s;
    if (!k || !(this.room instanceof RoomHost)) return;
    const raw = e.target.value, v = raw === 'true' ? true : raw === 'false' ? false : raw;
    if (k === 'map' && !THEME_KEYS.includes(v)) return;
    if (k === 'diff' && !DIFFICULTY_KEYS.includes(v)) return;
    this.room.setSetting(k, v);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.room.settings)); } catch { /* ignore */ }
    if (!tankOk(this.room.settings)(this.room.me.tank)) this.room.setMyTank(`${SPECS[this.room.me.tank]?.nation || 'ussr'}_medium`);
  }
  /** A player who just joined starts with the tank they picked in the garage (if the room allows it). */
  autoTank() {
    const r = this.room, me = this.view().mine;
    if (this.pickedTank || !me || me.tank || r.state !== 'joined') return;
    const sel = this.game.selectedKey, s = r.room?.settings || {};
    this.pickedTank = true;
    this.nation = SPECS[sel]?.nation;
    r.send({ t: 'tank', key: tankOk(s)(sel) ? sel : `${SPECS[sel]?.nation || 'ussr'}_medium` });
  }

  // ---------------------------------------------------------------- room ⇄ battle
  onRoomChange() {
    const r = this.room;
    // the host is gone during a battle: it ends on this screen (the result screen then leads back here)
    if (r && !(r instanceof RoomHost) && (r.state === 'closed' || r.state === 'error') && this.battle?.live) this.battle.hostLost();
    if (this.el && !this.el.hidden) this.render();
  }
  async startBattle() {
    const r = this.room;
    if (!(r instanceof RoomHost) || startProblem(r) || this.battle) return;
    this.battle = new BattleHost(this.game, r, (w) => this.battleEvent(w));
    const setup = buildSetup(r);
    this.render();
    await this.battle.start(setup);
    if (this.battle?.live) this.hide();
  }
  /** Battle messages from the host (player side). */
  fromHost(o) {
    if (o.t === 'load' && !this.battle) this.battle = new BattleClient(this.game, this.room, (w) => this.battleEvent(w));
    this.battle?.onMsg(o);
  }
  battleEvent(w) {
    const g = this.game;
    if (w === 'loading') { this.show(); this.render(); return; }
    if (w === 'battle') { this.hide(); return; }
    if (w === 'map') { this.battle = null; this.show(); this.render(); alert('Your copy of the battlefield did not match the host\'s, so you could not join this battle. Reloading the page usually fixes it.'); return; }
    // back from a battle (its result screen, or leaving it)
    const b = this.battle;
    this.battle = null;
    if (g.net === b) g.exit(); else b?.detach();
    if (w === 'leave') { this.show(); this.dropRoom(); this.close(); return; }
    this.show();
    this.render();
  }

  async copy(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch { /* ignore */ }
      t.remove();
    }
    const old = btn.textContent;
    btn.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { btn.textContent = old; }, 1400);
  }

  // ---------------------------------------------------------------- room screen
  render() {
    const r = this.room;
    if (!r || !this.el || this.el.hidden) return;
    const host = r instanceof RoomHost;
    const st = r.state;
    if (st === 'error' || st === 'closed') {
      this.chip.hidden = true;
      if (r.error === 'You left the room.') return;
      this.body.innerHTML = `<section class="g-mpcard g-mpentry"><h4>${host ? 'Could not create the room' : 'Not connected'}</h4><p class="g-mperr">${esc(r.error || 'The room closed.')}</p>
        <div class="g-mpbtns"><button type="button" class="btn primary" data-a="back">${host ? 'Try again' : 'Back'}</button><button type="button" class="btn" data-a="leave">Close</button></div></section>`;
      return;
    }
    const inRoom = host ? st === 'open' : st === 'joined' || st === 'reconnecting';
    if (!inRoom) {
      const order = host ? ['loading', 'signalling'] : ['loading', 'signalling', 'connecting'];
      const cur = order.indexOf(st);
      this.body.innerHTML = `<section class="g-mpcard g-mpentry"><h4>${host ? 'Creating the room' : `Joining ${esc(showCode(r.code))}`}</h4>
        <ol class="g-mpsteps">${order.map((k, i) => `<li class="${i < cur ? 'done' : i === cur ? 'now' : ''}">${STEPS[k]}</li>`).join('')}</ol>
        <div class="g-mpbtns"><button type="button" class="btn" data-a="leave">Cancel</button></div></section>`;
      return;
    }
    if (!host && st === 'joined') { this.setJoinParam(r.code); this.autoTank(); }
    const S = this.view();
    const sig = host && r.signal !== 'ok';
    this.chip.hidden = false;
    this.chip.className = `g-mpchip ${st === 'reconnecting' ? 'warn' : sig ? 'warn' : 'ok'}`;
    this.chip.textContent = st === 'reconnecting' ? 'Reconnecting…' : sig ? 'Matchmaking server lost · retrying' : host ? 'Hosting' : `Connected · ${r.ping} ms`;
    if (S.phase === 'loading' || (S.phase === 'battle' && !this.battle?.live)) {
      const mine = this.battle && (host || this.battle.setup);
      this.body.innerHTML = `<section class="g-mpcard g-mpentry"><h4>${mine ? 'Loading the battle' : 'A battle is under way'}</h4>
        ${mine ? '<ol class="g-mpsteps"><li class="now">Building the battlefield and waiting for every player</li></ol>' : '<p>You will be in the next one: the room comes back here when this battle ends.</p>'}
        <div class="g-mpbtns"><button type="button" class="btn" data-a="leave">${host ? 'Close room' : 'Leave room'}</button></div></section>`;
      return;
    }
    let shown = this.body.querySelector('.g-mproom');
    if (!shown || shown.dataset.code !== r.code) {
      this.body.innerHTML = `
        <section class="g-mpcard g-mproom" data-code="${esc(r.code)}">
          <div class="g-mpcode2"><small>Invitation code</small><b>${esc(showCode(r.code))}</b></div>
          <div class="g-mpbtns">
            <button type="button" class="btn" data-a="copycode">Copy code</button>
            <button type="button" class="btn" data-a="copylink">Copy invitation link</button>
            ${host ? '<button type="button" class="btn" data-a="lock">Lock room</button>' : ''}
          </div>
          <p class="g-mpsub">${host ? 'Send the code or the link to your friends. Players appear in the teams below as they join.' : 'You are in the room. The host picks the battlefield and the teams; you pick your tank and press Ready.'}</p>
        </section>
        <section class="g-mpcard g-mpset"></section>
        <section class="g-mpcard g-mpteams"></section>
        <section class="g-mpcard g-mptank"></section>
        <section class="g-mpcard g-mpgo"></section>`;
      shown = this.body.querySelector('.g-mproom');
    }
    const put = (sel, html) => { const n = this.body.querySelector(sel); if (n && n.innerHTML !== html) n.innerHTML = html; };
    const lk = this.body.querySelector('[data-a="lock"]');
    if (lk) { lk.textContent = r.locked ? 'Unlock room' : 'Lock room'; lk.classList.toggle('on', !!r.locked); }
    put('.g-mpteams', this.teamsHtml(S, host));
    put('.g-mpset', this.settingsHtml(S, host));
    put('.g-mptank', this.tankHtml(S));
    put('.g-mpgo', this.goHtml(S, host));
  }

  /** What the screen shows, the same shape for the host and a player. */
  view() {
    const r = this.room, host = r instanceof RoomHost;
    const R = host ? r.roomState() : r.room || { players: [], settings: {}, phase: 'lobby' };
    const me = host ? 0 : r.you;
    return { ...R, me, mine: R.players.find((p) => p.id === me), settings: R.settings || {} };
  }

  teamsHtml(S, host) {
    const col = (team, title) => {
      const ps = S.players.filter((p) => (team === null ? p.team === null || p.team === undefined : p.team === team));
      if (team === null && !ps.length) return '';
      const rows = ps.map((p) => {
        const sp = SPECS[p.tank];
        const badge = p.host ? '<em class="g-mprd host">Host</em>' : p.ready ? '<em class="g-mprd ok">Ready</em>' : '<em class="g-mprd">Not ready</em>';
        const ctl = host ? `<span class="g-mpctl">${[0, 1].filter((t) => t !== p.team).map((t) => `<button type="button" data-a="team" data-id="${p.id}" data-t="${t}" title="Move to team ${'AB'[t]}">${'AB'[t]}</button>`).join('')}${!p.host && p.team !== null && p.team !== undefined ? `<button type="button" data-a="team" data-id="${p.id}" data-t="bench" title="Bench: stays in the room, doesn't play">Bench</button>` : ''}${!p.host ? `<button type="button" class="g-mpkick" data-a="kick" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}</span>` : '';
        return `<li class="${p.status || 'ok'}${p.id === S.me ? ' me' : ''}"><span><b>${esc(p.name)}</b>${p.id === S.me ? ' <em>you</em>' : ''}<small>${sp ? `${esc(sp.name)} · ${esc(sp.arty ? 'Artillery' : CLASSES[sp.cls]?.label || '')}` : 'No tank yet'}</small></span>
          ${badge}<small class="g-mpst" title="${esc(STATUS[p.status] || '')}"><u></u>${p.host ? '' : p.status === 'lost' ? '–' : `${p.ping} ms`}</small>${ctl}</li>`;
      });
      const n = ps.length, ai = team !== null && S.settings.fill;
      return `<div class="g-mpteam t${team ?? 'b'}"><h5>${title} <span>${team === null ? n : `${n} / ${NET.maxPerTeam}`}</span></h5><ul class="g-mplist">${rows.join('')}${team !== null && !n && !ai ? '<li class="empty"><span>Nobody yet</span></li>' : ''}</ul>${ai ? '<p class="g-mpai">AI tanks fill the rest of the team</p>' : ''}</div>`;
    };
    return `<h4>Teams <span>${S.players.length} / ${NET.maxPlayers} players</span>${S.locked ? ' <em class="g-mplock">Locked</em>' : ''}${host ? '<button type="button" class="btn small" data-a="autoteams">Balance teams</button>' : ''}</h4>
      <div class="g-mpteamgrid">${col(0, 'Team A')}${col(1, 'Team B')}</div>${col(null, 'Bench')}`;
  }

  settingsHtml(S, host) {
    const s = S.settings;
    if (!host) {
      const T = THEMES[s.map];
      return `<h4>Battle</h4><dl class="g-mpdl"><dt>Battlefield</dt><dd>${esc(T?.name || '–')}</dd><dt>Artillery</dt><dd>${s.arty ? 'On' : 'Off'}</dd>
        <dt>AI fill</dt><dd>${s.fill ? `On · ${esc(DIFFICULTY[s.diff]?.label || '')}` : 'Off'}</dd></dl>`;
    }
    const opt = (k, v, l) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${esc(l)}</option>`;
    return `<h4>Battle</h4>
      <label class="g-mpfield"><span>Battlefield</span><select class="field" data-s="map">${THEME_KEYS.map((k) => opt('map', k, THEMES[k].name)).join('')}</select></label>
      <label class="g-mpfield"><span>AI tanks</span><select class="field" data-s="fill">${opt('fill', true, 'Fill both teams with AI tanks')}${opt('fill', false, 'No AI: players only')}</select></label>
      ${s.fill ? `<label class="g-mpfield"><span>AI difficulty</span><select class="field" data-s="diff">${DIFFICULTY_KEYS.map((k) => opt('diff', k, DIFFICULTY[k].label)).join('')}</select></label>` : ''}
      <label class="g-mpfield"><span>Artillery</span><select class="field" data-s="arty">${opt('arty', false, 'Off')}${opt('arty', true, 'On (8 tanks per team)')}</select></label>`;
  }

  tankHtml(S) {
    const mine = S.mine, locked = S.phase !== 'lobby' || (!!mine?.ready && !mine?.host);
    const nat = this.nation || SPECS[mine?.tank]?.nation || 'ussr';
    const keys = [...CLASS_KEYS.map((c) => `${nat}_${c}`), ...(S.settings.arty && SPECS[`${nat}_spg`] ? [`${nat}_spg`] : [])];
    const cards = keys.map((k) => {
      const sp = SPECS[k], img = this.game?.hangar?.cached(k);
      if (!img) this.game?.hangar?.thumb(k).then(() => { if (this.el && !this.el.hidden) this.render(); });
      return `<button type="button" class="g-mptk${mine?.tank === k ? ' on' : ''}" data-a="tank" data-k="${k}" ${locked ? 'disabled' : ''}>
        <span class="g-mptkimg">${img ? `<img src="${img}" alt="">` : ''}</span><b>${esc(sp.name)}</b><small>${esc(sp.arty ? 'Artillery' : CLASSES[sp.cls].label)} · ${sp.hp} HP</small></button>`;
    });
    return `<h4>Your tank${locked && mine?.ready && !mine.host ? ' <span>press "Not ready" to change</span>' : ''}</h4>
      <div class="g-mpnat" role="tablist">${NATION_KEYS.map((k) => `<button type="button" role="tab" data-a="nation" data-n="${k}" class="${k === nat ? 'on' : ''}" aria-selected="${k === nat}" style="--nc:${NATIONS[k].color}">${esc(NATIONS[k].name)}</button>`).join('')}</div>
      <div class="g-mptks">${cards.join('')}</div>`;
  }

  goHtml(S, host) {
    const mine = S.mine;
    let main, note;
    if (host) {
      const why = startProblem(this.room);
      main = `<button type="button" class="btn primary" data-a="start" ${why ? 'disabled' : ''}>Start battle</button>`;
      note = why || 'Everyone is ready.';
    } else {
      main = mine?.team === null || mine?.team === undefined ? '' : `<button type="button" class="btn ${mine?.ready ? '' : 'primary'}" data-a="ready" ${mine?.tank ? '' : 'disabled'}>${mine?.ready ? 'Not ready' : 'Ready'}</button>`;
      note = mine?.team === null || mine?.team === undefined ? 'You are on the bench: the host can put you in a team.' : !mine?.tank ? 'Pick a tank, then press Ready.' : mine.ready ? 'Waiting for the host to start the battle.' : 'Press Ready when you are set.';
    }
    return `<p class="g-mpnote">${esc(note)}</p><div class="g-mpbtns">${main}<button type="button" class="btn" data-a="leave">${host ? 'Close room' : 'Leave room'}</button></div>`;
  }
}
