/**
 * Private battles screens: Host a game, Join a game, and the room (code, invitation link, players, connection state).
 * The room logic lives in net/room.js; this file only draws it and forwards button presses.
 */
import { RoomHost, RoomClient } from './net/room.js';
import { NET } from './net/netconfig.js';
import { parseRoomCode, showCode, inviteLink, cleanName } from './net/transport.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameStore = {
  get() { try { return cleanName(localStorage.getItem('ti:mp:name')) || ''; } catch { return ''; } },
  set(n) { try { localStorage.setItem('ti:mp:name', n); } catch { /* ignore */ } },
};
const STEPS = { loading: 'Loading the network library', signalling: 'Contacting the matchmaking server', connecting: 'Connecting to the host', joined: 'Joined' };
const STATUS = { ok: 'Connected', unstable: 'Unstable', lost: 'Reconnecting' };

export class PrivateBattles {
  constructor() {
    this.room = null;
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
    this.onKey = (e) => { if (e.key === 'Escape' && !this.el.hidden && !this.room) { e.stopPropagation(); this.close(); } };
  }

  show() {
    if (!this.el) this.build();
    this.el.hidden = false;
    document.documentElement.classList.add('g-inspecting');
    addEventListener('keydown', this.onKey, true);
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
      this.room = new RoomHost({ name, onChange: () => this.render() });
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
    else if (a === 'back') { const m = this.mode, code = this.room?.code; this.room = null; m === 'host' ? this.openHost() : this.openJoin(code ? showCode(code) : ''); }
  }
  startJoin(code, name) {
    this.dropRoom();
    this.mode = 'join';
    this.room = new RoomClient({ code, name, onChange: () => this.render() });
    this.room.join();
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
    if (!r || this.el.hidden) return;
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
    if (!host && st === 'joined') this.setJoinParam(r.code);
    const players = host ? r.players : r.room?.players || [];
    const me = host ? 0 : r.you;
    const sig = host && r.signal !== 'ok';
    this.chip.hidden = false;
    this.chip.className = `g-mpchip ${st === 'reconnecting' ? 'warn' : sig ? 'warn' : 'ok'}`;
    this.chip.textContent = st === 'reconnecting' ? 'Reconnecting…' : sig ? 'Matchmaking server lost · retrying' : host ? 'Hosting' : `Connected · ${r.ping} ms`;
    const rows = [];
    for (let i = 0; i < NET.maxPlayers; i++) {
      const p = players[i];
      if (!p) { rows.push(`<li class="empty"><i>${i + 1}</i><span>Open slot</span></li>`); continue; }
      const stTxt = p.host ? 'Host' : STATUS[p.status] || p.status;
      rows.push(`<li class="${p.status || 'ok'}${p.id === me ? ' me' : ''}"><i>${i + 1}</i><span><b>${esc(p.name)}</b>${p.id === me ? ' <em>you</em>' : ''}</span>
        <small class="g-mpst"><u></u>${stTxt}</small><small class="g-mpping">${p.host ? '' : p.status === 'lost' ? '–' : `${p.ping} ms`}</small>
        ${host && !p.host ? `<button type="button" class="g-mpkick" data-a="kick" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">Remove</button>` : ''}</li>`);
    }
    const listHtml = `<h4>Players <span>${players.length} / ${NET.maxPlayers}</span>${r.locked ? ' <em class="g-mplock">Locked</em>' : ''}</h4><ul class="g-mplist">${rows.join('')}</ul>`;
    // already showing this room: refresh only the player list and the lock button (keeps focus and "Copied" feedback)
    const shown = this.body.querySelector('.g-mproom');
    if (shown && shown.dataset.code === r.code) {
      const pl = this.body.querySelector('.g-mpplayers');
      if (pl.innerHTML !== listHtml) pl.innerHTML = listHtml;
      const lk = this.body.querySelector('[data-a="lock"]');
      if (lk) { lk.textContent = r.locked ? 'Unlock room' : 'Lock room'; lk.classList.toggle('on', r.locked); }
      return;
    }
    this.body.innerHTML = `
      <section class="g-mpcard g-mproom" data-code="${esc(r.code)}">
        <div class="g-mpcode2"><small>Invitation code</small><b>${esc(showCode(r.code))}</b></div>
        <div class="g-mpbtns">
          <button type="button" class="btn" data-a="copycode">Copy code</button>
          <button type="button" class="btn" data-a="copylink">Copy invitation link</button>
          ${host ? `<button type="button" class="btn${r.locked ? ' on' : ''}" data-a="lock">${r.locked ? 'Unlock room' : 'Lock room'}</button>` : ''}
        </div>
        <p class="g-mpsub">${host ? 'Send the code or the link to your friends. Players appear below as they join.' : 'You are in the room. The host picks the battlefield and the teams.'}</p>
      </section>
      <section class="g-mpcard g-mpplayers">${listHtml}</section>
      <section class="g-mpcard g-mpsoon">
        <h4>Battle setup</h4>
        <p>Teams, battlefield and tank choice arrive in the next update. For now, a room lets you check that everyone can connect.</p>
        ${this.limitsHtml(host)}
        <div class="g-mpbtns"><button type="button" class="btn" data-a="leave">${host ? 'Close room' : 'Leave room'}</button></div>
      </section>`;
  }
}
