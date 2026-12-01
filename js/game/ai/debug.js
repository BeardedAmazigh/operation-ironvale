/**
 * AI debugging, off in normal play. Available only with `?debug&ai` in the URL; F8 toggles the overlay.
 *  - a label over every AI tank: role, behaviour and why, target (score, reason), shot (aim point, round,
 *    predicted result), destination, team job, HP, difficulty;
 *  - routes and destinations drawn on the minimap;
 *  - a log (window.__aiLog, and console warnings) of stuck tanks, target and behaviour flip-flopping,
 *    failed routes and invalid destinations.
 */
import * as THREE from 'three';

export class AIDebug {
  constructor(game) {
    this.g = game; this.on = false; this.entries = [];
    this.root = document.createElement('div');
    this.root.className = 'g-aidebug';
    this.root.hidden = true;
    game.shell.appendChild(this.root);
    this.labels = new Map();
    this.v3 = new THREE.Vector3();
    window.__aiLog = this.entries;
  }
  log(type, ai, msg) {
    const e = { t: +this.g.time.toFixed(1), type, tank: ai?.v.name.split(' · ')[0], team: ai?.v.team, msg };
    this.entries.push(e);
    if (this.entries.length > 400) this.entries.shift();
    if (this.verbose !== false) console.warn(`[AI] ${e.t}s ${type} · ${e.tank} (team ${e.team}): ${msg}`);
  }
  toggle(on = !this.on) { this.on = on; this.root.hidden = !on; if (!on) { this.root.innerHTML = ''; this.labels.clear(); } }
  update() {
    if (!this.on) return;
    const g = this.g, cam = g.camera, W = g.canvas.clientWidth, H = g.canvas.clientHeight;
    const seen = new Set(), placed = [];
    const order = [...g.ais].sort((a, b) => a.v.pos.distanceTo(cam.position) - b.v.pos.distanceTo(cam.position));
    for (const ai of order) {
      const v = ai.v;
      let el = this.labels.get(ai);
      if (!v.alive) { if (el) { el.remove(); this.labels.delete(ai); } continue; }
      if (!el) { el = document.createElement('div'); el.className = `g-ailabel t${v.team}`; this.root.appendChild(el); this.labels.set(ai, el); }
      seen.add(ai);
      this.v3.set(v.pos.x, v.pos.y + v.spec.dims.H + 3.2, v.pos.z).project(cam);
      const vis = this.v3.z < 1 && Math.abs(this.v3.x) < 1.05 && Math.abs(this.v3.y) < 1.05 && v.pos.distanceTo(cam.position) < 420;
      el.style.display = vis ? '' : 'none';
      if (!vis) continue;
      const d = ai.debugInfo();
      el.innerHTML = `<b>${d.name}</b> <i>${d.role} · ${d.hp}${d.spotted ? ' · SPOTTED' : ''}</i><br>${d.behaviour}${d.why ? ` <i>(${d.why})</i>` : ''}<br>▸ ${d.target}${d.shot ? `<br>⌖ ${d.shot}` : ''}<br>→ ${d.dest} · job ${d.job}<br><i>${d.difficulty}</i>`;
      // stack labels that would overlap (nearest tanks keep their place)
      const x = ((this.v3.x + 1) / 2) * W, w = el.offsetWidth, h = el.offsetHeight;
      let y = ((1 - this.v3.y) / 2) * H - h;
      for (let k = 0; k < 12; k++) {
        const hit = placed.find((r) => Math.abs(r.x - x) < (r.w + w) / 2 && y < r.y + r.h && y + h > r.y);
        if (!hit) break;
        y = hit.y - h - 2;
      }
      placed.push({ x, y, w, h });
      el.style.transform = `translate(${x - w / 2}px, ${y}px)`;
    }
    for (const [ai, el] of this.labels) if (!seen.has(ai)) { el.remove(); this.labels.delete(ai); }
  }
  /** Routes on the minimap (called from drawMinimap with its context and transform). */
  drawMinimap(ctx, toMap) {
    if (!this.on) return;
    for (const ai of this.g.ais) {
      if (!ai.v.alive) continue;
      ctx.strokeStyle = ai.v.team === 0 ? 'rgba(120,255,140,0.8)' : 'rgba(255,120,100,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath();
      const [x0, y0] = toMap(ai.v.pos.x, ai.v.pos.z); ctx.moveTo(x0, y0);
      const pts = ai.path?.length ? ai.path.slice(ai.pi || 0) : ai.beh.dest ? [ai.beh.dest] : [];
      for (const p of pts) { const [x, y] = toMap(p.x, p.z); ctx.lineTo(x, y); }
      ctx.stroke();
      if (ai.beh.dest) { const [x, y] = toMap(ai.beh.dest.x, ai.beh.dest.z); ctx.strokeRect(x - 2, y - 2, 4, 4); }
    }
  }
}
