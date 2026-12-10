/**
 * Armour inspector: every tank's armour plates in 3D, its full stats, and a penetration test.
 *
 *  - Armour mode: the real hit plates the battle uses (the invisible armour meshes of each model), coloured
 *    by thickness, either nominal or effective as seen from the camera. Hover a plate for its zone, thickness,
 *    impact angle and effective thickness; click a row of the armour table to flash that zone.
 *  - Penetration mode: pick a gun (any tank), a round and a range, then aim with the mouse: the camera is the
 *    gun's line of fire. The whole model is coloured by the chance to penetrate from this angle, the cursor
 *    shows the detailed result, a click fires one shell (with the battle's random roll) and leaves a marker.
 *
 * The armour maths (`shotThrough`) follows Game.onHit: effective thickness t / cos, ricochet above the round's
 * ricochet angle unless the calibre overmatches the plate (3x), AP overmatch going straight through, spaced
 * armour (tracks) eating penetration, sub-calibre rounds losing penetration over distance, HE blast damage.
 */
import * as THREE from 'three';
import { previewModel, SPECS } from './vehicle.js';
import { NATIONS, NATION_KEYS, ARTY_NATIONS, CLASS_KEYS, CLASSES, SHELLS, caliberFor } from './nations.js';

export const ZONE_NAMES = { ufp: 'Upper plate', lfp: 'Lower plate', belly: 'Belly', roof: 'Hull roof', rear: 'Hull rear', side: 'Hull side', track: 'Tracks (spaced)', tfront: 'Turret front', tside: 'Turret side', trear: 'Turret rear', troof: 'Turret roof', mantlet: 'Gun mantlet' };
const HULL = ['ufp', 'lfp', 'side', 'rear', 'roof', 'belly', 'track'], TURRET = ['mantlet', 'tfront', 'tside', 'trear', 'troof'];
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Chance that pen × U(0.85, 1.15) ≥ eff (the battle's roll). */
const penChance = (pen, eff) => clamp01((pen * 1.15 - eff) / (pen * 0.3));

/**
 * Result of a shell travelling along `dir` through the plates `hits` (raycast hits sorted by distance, on
 * meshes whose userData holds { zone, armor, spaced }). `am` is the round, `dist` the range in metres,
 * `sideArmor` the target's hull side (HE on spaced armour). `roll` (0..1 or null) fires one shot.
 */
export function shotThrough(hits, dir, am, dist, sideArmor, roll = null) {
  const SH = SHELLS[am.kind] || SHELLS.ap, cal = am.cal || 100;
  let pen = am.pen;
  if (SH.falloff) pen *= 1 - SH.falloff * Math.min(1, dist / 500);
  const layers = [], seen = new Set();
  for (const h of hits) {
    const o = h.object;
    if (seen.has(o)) continue;
    seen.add(o);
    const t = o.userData.armor, zone = o.userData.zone;
    const n = h.face.normal.clone().transformDirection(o.matrixWorld).normalize();
    const cos = Math.abs(dir.dot(n)), angle = (Math.acos(Math.min(1, cos)) * 180) / Math.PI, eff = t / Math.max(cos, 0.08);
    const base = { zone, t, angle, eff, pen, point: h.point, layers };
    if (SH.explosive) {
      const spaced = !!o.userData.spaced, effHE = spaced ? eff + sideArmor : eff;
      const [kd, ka] = am.kind === 'hesh' ? [0.6, 0.8] : [0.5, 1.1];
      const blast = Math.max(0, am.dmg * kd - effHE * ka), chance = spaced ? 0 : penChance(pen, eff);
      const r = { ...base, he: true, chance, blast, dmg: am.dmg, state: chance > 0 ? 'he-pen' : blast > 0 ? 'he-blast' : 'he-none' };
      if (roll !== null) { const pens = !spaced && pen * (0.85 + roll * 0.3) >= eff; r.fired = pens ? { kind: 'pen', dmg: am.dmg * (0.85 + Math.random() * 0.3) } : { kind: blast > 0 ? 'pen' : 'nopen', dmg: blast, he: true }; }
      return r;
    }
    const overmatch = am.kind === 'ap' && cal >= t * 3;
    if (o.userData.spaced) {
      const lost = overmatch ? t : eff * (SH.spacedMul || 1);
      layers.push({ zone, t, angle, eff, lost: Math.min(lost, pen) });
      pen -= lost;
      if (pen <= 0) { const r = { ...base, state: 'absorbed', chance: 0, pen: 0 }; if (roll !== null) r.fired = { kind: 'nopen', dmg: 0 }; return r; }
      continue;
    }
    if (!overmatch && angle > SH.ricochet && cal < t * 3) {
      const r = { ...base, pen, state: 'rico', chance: 0, ricochet: SH.ricochet };
      if (roll !== null) r.fired = { kind: 'rico', dmg: 0 };
      return r;
    }
    const chance = overmatch ? 1 : penChance(pen, eff);
    const r = { ...base, pen, overmatch, chance, state: 'ap' };
    if (roll !== null) { const ok = overmatch || pen * (0.85 + roll * 0.3) >= eff; r.fired = ok ? { kind: 'pen', dmg: am.dmg * (0.85 + Math.random() * 0.3) } : { kind: 'nopen', dmg: 0 }; }
    return r;
  }
  return null;
}

// ---------------------------------------------------------------- colours
const RAMP = [[0, '#5ec8f2'], [30, '#58d36c'], [80, '#e8d64a'], [150, '#f2963a'], [230, '#e2453c'], [330, '#9a2f8e']].map(([t, c]) => [t, new THREE.Color(c)]);
const thickColor = (t, out = new THREE.Color()) => {
  if (t <= RAMP[0][0]) return out.copy(RAMP[0][1]);
  for (let i = 1; i < RAMP.length; i++) if (t <= RAMP[i][0]) return out.copy(RAMP[i - 1][1]).lerp(RAMP[i][1], (t - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]));
  return out.copy(RAMP[RAMP.length - 1][1]);
};
const C_RED = new THREE.Color('#e0403a'), C_YEL = new THREE.Color('#ecc53e'), C_GRN = new THREE.Color('#39d45a'), C_RICO = new THREE.Color('#7f8ea6'), C_ABS = new THREE.Color('#4b5a86');
const resultColor = (r, out = new THREE.Color()) => {
  if (!r) return out.set('#555');
  if (r.state === 'rico') return out.copy(C_RICO);
  if (r.state === 'absorbed') return out.copy(C_ABS);
  if (r.he) return r.chance > 0 ? out.copy(C_YEL).lerp(C_GRN, r.chance) : r.blast > 0 ? out.copy(C_RED).lerp(C_YEL, clamp01(r.blast / r.dmg / 0.5)) : out.copy(C_RED);
  return r.chance < 0.5 ? out.copy(C_RED).lerp(C_YEL, r.chance * 2) : out.copy(C_YEL).lerp(C_GRN, (r.chance - 0.5) * 2);
};
const cssColor = (c) => `#${c.getHexString()}`;

/**
 * Ray tracer over every armour triangle of the inspected tank: a bounding-volume tree (median splits, a few
 * triangles per leaf) and Möller–Trumbore tests on flat arrays. The penetration view casts one ray per coloured
 * triangle (tens of thousands): this is ~50x faster than three's raycaster over the plate meshes. Hits come back
 * like three's ({ object, distance, point, face: { normal } }), sorted by distance; `object` is the plate's mesh.
 */
class PlateBVH {
  constructor(objects) {
    const T = [];
    objects.forEach((o, oi) => {
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) T.push([oi, ...[0, 1, 2].flatMap((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)])]);
    });
    this.objects = objects;
    const n = T.length;
    this.tri = new Float32Array(n * 9); this.obj = new Uint16Array(n);
    const order = T.map((_, i) => i), cen = T.map((t) => [(t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3, (t[3] + t[6] + t[9]) / 3]);
    const nodes = [];   // [minx,miny,minz,maxx,maxy,maxz, left|start, right|count, leaf]
    const build = (lo, hi) => {
      const id = nodes.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = lo; i < hi; i++) { const t = T[order[i]]; for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = t[1 + k * 3 + a]; if (v < b[a]) b[a] = v; if (v > b[3 + a]) b[3 + a] = v; } }
      nodes.push(b);
      if (hi - lo <= 4) { b.push(lo, hi - lo, 1); return id; }
      const ax = [0, 1, 2].reduce((m, a) => (b[3 + a] - b[a] > b[3 + m] - b[m] ? a : m), 0), sub = order.slice(lo, hi).sort((x, y) => cen[x][ax] - cen[y][ax]);
      for (let i = lo; i < hi; i++) order[i] = sub[i - lo];
      const mid = (lo + hi) >> 1, l = build(lo, mid), r = build(mid, hi);
      b.push(l, r, 0);
      return id;
    };
    if (n) build(0, n);
    order.forEach((ti, i) => { const t = T[ti]; this.obj[i] = t[0]; for (let k = 0; k < 9; k++) this.tri[i * 9 + k] = t[1 + k]; });
    this.node = new Float32Array(nodes.length * 9);
    nodes.forEach((b, i) => this.node.set(b, i * 9));
  }

  /** All hits of the ray (origin o, unit direction d) up to `far`, sorted by distance. */
  cast(o, d, far = Infinity) {
    const N = this.node, Tr = this.tri, ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz, out = [], stack = [0];
    if (!N.length) return out;
    while (stack.length) {
      const j = stack.pop() * 9;
      let t0 = (N[j] - ox) * ix, t1 = (N[j + 3] - ox) * ix; if (t0 > t1) [t0, t1] = [t1, t0];
      let u0 = (N[j + 1] - oy) * iy, u1 = (N[j + 4] - oy) * iy; if (u0 > u1) [u0, u1] = [u1, u0];
      let w0 = (N[j + 2] - oz) * iz, w1 = (N[j + 5] - oz) * iz; if (w0 > w1) [w0, w1] = [w1, w0];
      const tn = Math.max(t0, u0, w0, 0), tf = Math.min(t1, u1, w1, far);
      if (tn > tf) continue;
      if (!N[j + 8]) { stack.push(N[j + 6], N[j + 7]); continue; }
      for (let i = N[j + 6], e = i + N[j + 7]; i < e; i++) {
        const k = i * 9, ax = Tr[k], ay = Tr[k + 1], az = Tr[k + 2];
        const e1x = Tr[k + 3] - ax, e1y = Tr[k + 4] - ay, e1z = Tr[k + 5] - az, e2x = Tr[k + 6] - ax, e2y = Tr[k + 7] - ay, e2z = Tr[k + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t < 0 || t > far) continue;
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, nl = Math.hypot(nx, ny, nz) || 1;
        out.push({ object: this.objects[this.obj[i]], distance: t, point: new THREE.Vector3(ox + dx * t, oy + dy * t, oz + dz * t), face: { normal: new THREE.Vector3(nx / nl, ny / nl, nz / nl) } });
      }
    }
    return out.sort((a, b) => a.distance - b.distance);
  }
}

/*
 * The plates are coloured per pixel on the GPU, like the shot test itself: each fragment knows its plate's
 * armour, its exact flat normal (from screen derivatives) and the line of fire (eye to fragment), so the
 * effective thickness and the penetration result cost nothing on the CPU and the view never lags.
 *
 * Spaced armour (tracks) needs what lies behind or in front of a fragment, so the penetration view renders two
 * small prepasses of the plates into float targets first: M holds the nearest main plate (armour, cos) per
 * pixel, S the nearest spaced plate in front of the main armour. A main plate reads S (penetration lost to the
 * tracks first), a spaced plate reads M (what the shell meets after it). Same rules as `shotThrough`.
 */
const PLATE_VERT = /* glsl */ `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const PLATE_FRAG = /* glsl */ `
varying vec3 vW;
uniform vec3 uEye;
uniform float uT, uSpaced, uMode, uPrepass, uHi, uAlpha;
uniform float uPen, uCal, uRico, uSpMul, uDmg, uSide, uKd, uKa, uHE, uAP;
uniform sampler2D uOther;
uniform float uRampT[6];
uniform vec3 uRampC[6], cRed, cYel, cGrn, cRico, cAbs, cNone;
vec3 ramp(float t) {
  vec3 c = uRampC[0];
  for (int i = 1; i < 6; i++) c = mix(c, uRampC[i], clamp((t - uRampT[i - 1]) / (uRampT[i] - uRampT[i - 1]), 0.0, 1.0));
  return c;
}
float chanceOf(float pen, float eff) { return clamp((pen * 1.15 - eff) / (pen * 0.3), 0.0, 1.0); }
vec3 chanceColor(float ch) { return ch < 0.5 ? mix(cRed, cYel, ch * 2.0) : mix(cYel, cGrn, (ch - 0.5) * 2.0); }
vec3 blastColor(float blast) { return blast > 0.0 ? mix(cRed, cYel, clamp(blast / uDmg / 0.5, 0.0, 1.0)) : cRed; }
// a kinetic round with \`pen\` left meeting a main plate
vec3 mainPlate(float t, float c, float pen) {
  bool om = uAP > 0.5 && uCal >= t * 3.0;
  float ang = degrees(acos(min(1.0, c)));
  if (!om && ang > uRico && uCal < t * 3.0) return cRico;
  return chanceColor(om ? 1.0 : chanceOf(pen, t / max(c, 0.08)));
}
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  float c = abs(dot(n, normalize(uEye - vW)));
  if (uPrepass > 0.5) { gl_FragColor = vec4(uT, c, 1.0, 1.0); return; }
  float eff = uT / max(c, 0.08);
  vec3 col;
  if (uMode < 0.5) col = ramp(uT);
  else if (uMode < 1.5) col = ramp(eff);
  else {
    vec4 o = texelFetch(uOther, ivec2(gl_FragCoord.xy), 0);
    float pen = uPen;
    if (uSpaced < 0.5) {
      if (uHE > 0.5) {
        if (o.b > 0.5) col = blastColor(max(0.0, uDmg * uKd - (o.r / max(o.g, 0.08) + uSide) * uKa));
        else { float ch = chanceOf(pen, eff); col = ch > 0.0 ? mix(cYel, cGrn, ch) : blastColor(max(0.0, uDmg * uKd - eff * uKa)); }
      } else {
        if (o.b > 0.5) pen -= (uAP > 0.5 && uCal >= o.r * 3.0) ? o.r : o.r / max(o.g, 0.08) * uSpMul;
        col = pen <= 0.0 ? cAbs : mainPlate(uT, c, pen);
      }
    } else {
      if (uHE > 0.5) col = blastColor(max(0.0, uDmg * uKd - (eff + uSide) * uKa));
      else {
        pen -= (uAP > 0.5 && uCal >= uT * 3.0) ? uT : eff * uSpMul;
        col = pen <= 0.0 ? cAbs : o.b > 0.5 ? mainPlate(o.r, o.g, pen) : cNone;
      }
    }
  }
  col *= 0.74 + 0.26 * abs(dot(n, normalize(vec3(0.45, 0.8, 0.5))));
  if (uHi > 0.0) col = mix(col, vec3(1.0), uHi); else if (uHi < 0.0) col *= 0.35;
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- the inspector
export class Inspector {
  /** opts: { flagSvg(nation), gunLine(spec), onClose() } */
  constructor(opts) {
    this.opts = opts;
    this.mode = 'armor';
    this.thick = 'nominal';
    this.ghost = true;
    this.key = null;
    this.shooterKey = 'usa_medium';
    this.ammoKey = 'AP';
    this.dist = 150;
    this.marks = [];
    this.highlight = null;
    this.yaw = 0.75; this.pitch = 0.32; this.zoom = 1;
    this.ray = new THREE.Raycaster();
    this.dirty = true;
  }

  // ---------------------------------------------------------------- DOM
  build() {
    const el = (this.el = document.createElement('div'));
    el.className = 'g-insp';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Armour inspector');
    el.innerHTML = `
      <header class="g-ihead">
        <h3 class="stencil">Armour inspector</h3>
        <div class="g-imodes" role="tablist">
          <button type="button" data-mode="armor" role="tab">Armour</button>
          <button type="button" data-mode="pen" role="tab">Penetration test</button>
        </div>
        <button type="button" class="g-iclose" aria-label="Close">✕</button>
      </header>
      <aside class="g-ilist"></aside>
      <div class="g-iview">
        <div class="g-itools">
          <span class="g-iviews"><button type="button" data-v="front">Front</button><button type="button" data-v="q">¾</button><button type="button" data-v="side">Side</button><button type="button" data-v="rear">Rear</button><button type="button" data-v="top">Top</button></span>
          <span class="g-iopts"></span>
        </div>
        <div class="g-itip" hidden></div>
        <div class="g-icross" hidden></div>
        <div class="g-imarks"></div>
        <div class="g-ilegend"></div>
        <div class="g-ihint"></div>
      </div>
      <section class="g-ipanel"><div class="g-igun"></div><div class="g-istats"></div></section>`;
    document.body.appendChild(el);
    this.view = el.querySelector('.g-iview');
    el.querySelector('.g-iclose').addEventListener('click', () => this.close());
    el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.mode)));
    el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => this.preset(b.dataset.v)));
    this.onKey = (e) => { if (e.key === 'Escape' && !this.el.hidden) { e.stopPropagation(); this.close(); } };
    window.addEventListener('keydown', this.onKey, true);
    this.drawList();
  }

  initGL() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setClearColor(0x15171a, 1);
    r.domElement.className = 'g-icanvas';
    this.view.prepend(r.domElement);
    const sc = (this.scene = new THREE.Scene());
    sc.add(new THREE.HemisphereLight(0xffffff, 0x5a5a66, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 1.4);
    d.position.set(5, 9, 6);
    sc.add(d);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.6);
    d2.position.set(-6, 3, -5);
    sc.add(d2);
    const grid = new THREE.GridHelper(24, 24, 0x3a3f47, 0x262a30);
    sc.add(grid);
    this.grid = grid;
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
    this.holder = new THREE.Group();
    sc.add(this.holder);
    this.markGroup = new THREE.Group();
    sc.add(this.markGroup);
    const U = (this.U = {
      uEye: { value: new THREE.Vector3() }, uMode: { value: 0 }, uPrepass: { value: 0 },
      uPen: { value: 0 }, uCal: { value: 100 }, uRico: { value: 70 }, uSpMul: { value: 1 }, uDmg: { value: 1 }, uSide: { value: 0 }, uKd: { value: 0.5 }, uKa: { value: 1.1 }, uHE: { value: 0 }, uAP: { value: 1 },
      uRampT: { value: RAMP.map((r) => r[0]) }, uRampC: { value: RAMP.map((r) => r[1]) },
      cRed: { value: C_RED }, cYel: { value: C_YEL }, cGrn: { value: C_GRN }, cRico: { value: C_RICO }, cAbs: { value: C_ABS }, cNone: { value: new THREE.Color('#555') },
    });
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtMain = rt(); this.rtSpaced = rt();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.view);
    this.resize();
    // orbit: drag; zoom: wheel / pinch; click fires in the penetration mode
    const cv = r.domElement, ptrs = new Map();
    let drag = null, pinch = null;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom }; drag = null; }
      else drag = { x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch, moved: false };
    });
    cv.addEventListener('pointermove', (e) => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; this.zoom = Math.max(0.45, Math.min(2.6, pinch.z * pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)))); this.dirty = true; return; }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 5) drag.moved = true;
        if (drag.moved) { this.yaw = drag.yaw - dx * 0.009; this.pitch = Math.max(-0.12, Math.min(1.45, drag.pitch + dy * 0.007)); this.dirty = true; }
      }
      this.mouse = this.localPoint(e);
      this.hoverDirty = true;
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !drag.moved && e.type === 'pointerup') { this.mouse = this.localPoint(e); this.hoverDirty = true; if (this.mode === 'pen') this.fire(); }
      drag = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => { if (!drag) { this.mouse = null; this.hoverDirty = true; } });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.45, Math.min(2.6, this.zoom * Math.exp(e.deltaY * 0.0012))); this.dirty = true; }, { passive: false });
    this.loop = this.loop.bind(this);
  }

  localPoint(e) { const b = this.renderer.domElement.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, h: b.height }; }
  resize() {
    if (!this.renderer) return;
    const w = Math.max(10, this.view.clientWidth), h = Math.max(10, this.view.clientHeight);
    this.renderer.setSize(w, h, false);
    const px = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rtMain.setSize(px.x, px.y); this.rtSpaced.setSize(px.x, px.y);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.dirty = true;
  }

  open(key) {
    if (!this.el) { this.build(); this.initGL(); }
    this.el.hidden = false;
    document.documentElement.classList.add('g-inspecting');
    if (!SPECS[this.shooterKey]) this.shooterKey = 'usa_medium';
    this.setTarget(key || this.key || 'usa_medium');
    this.setMode(this.mode);
    this.resize();
    if (!this.running) { this.running = true; requestAnimationFrame(this.loop); }
  }
  close() {
    if (!this.el || this.el.hidden) return;
    this.el.hidden = true;
    this.running = false;
    document.documentElement.classList.remove('g-inspecting');
    this.opts.onClose?.();
  }
  get isOpen() { return !!this.el && !this.el.hidden; }

  // ---------------------------------------------------------------- tank list, stats, gun
  drawList() {
    const icon = (sp) => (sp.arty ? 'spg' : sp.cls), f = this.opts.flagSvg;
    const btn = (k) => { const sp = SPECS[k]; return `<button type="button" data-k="${k}" class="${k === this.key ? 'on' : ''}"><svg viewBox="0 0 26 14"><use href="#tic-${icon(sp)}"/></svg><b>${sp.name}</b><small>${sp.reward ? 'Reward' : CLASSES[sp.cls].label.replace(' tank', '').replace('Tank destroyer', 'TD')}</small></button>`; };
    const groups = NATION_KEYS.map((n) => `<div class="g-igrp"><h4>${f(n)}<span>${NATIONS[n].name}</span></h4>${[...CLASS_KEYS, 'spg'].map((c) => `${n}_${c}`).filter((k) => SPECS[k]).map(btn).join('')}</div>`).join('')
      + `<div class="g-igrp"><h4>${f('reward')}<span>Reward</span></h4>${btn('strider')}</div>`;
    const L = this.el.querySelector('.g-ilist');
    L.innerHTML = groups;
    L.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => this.setTarget(b.dataset.k)));
  }

  drawStats() {
    const sp = SPECS[this.key], N = NATIONS[sp.nation], A = sp.armor;
    const deg = (r) => Math.round((r * 180) / Math.PI);
    const dpm = sp.weapon?.dpm ?? (sp.ammo.AP.dmg * 60) / sp.reload;
    const ammoRow = (k) => { const a = sp.ammo[k]; if (!a) return ''; const lab = a.label || (k === 'AP' ? (sp.arty ? 'HE shell' : 'AP') : k);
      return `<tr><td>${lab}${a.count ? ` <small>×${a.count}</small>` : ''}</td><td>${a.pen} mm</td><td>${a.dmg}</td><td>${a.speed} m/s</td></tr>`; };
    const row = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`;
    const zrow = (z) => (A[z] == null ? '' : `<button type="button" class="g-izone ${this.highlight === z ? 'on' : ''}" data-z="${z}"><i style="background:${cssColor(thickColor(A[z]))}"></i><span>${ZONE_NAMES[z]}</span><b>${A[z]} mm</b></button>`);
    const S = this.el.querySelector('.g-istats');
    S.innerHTML = `
      <div class="g-ititle">${this.opts.flagSvg(sp.nation)}<div><h3 class="stencil">${sp.name}</h3><small>${N ? N.name : 'Reward'} · ${sp.label?.split('·').pop().trim() || CLASSES[sp.cls].label}${N ? ` · ${N.style}` : ''}</small></div></div>
      <h4>Armour</h4>
      <div class="g-izones"><em>Hull</em>${HULL.map(zrow).join('')}${sp.dims?.noTurret ? '' : `<em>Turret</em>${TURRET.map(zrow).join('')}`}</div>
      <h4>Firepower</h4>
      <p class="g-igunl">${this.opts.gunLine(sp)}</p>
      <table class="g-iammo"><tr><th>Round</th><th>Pen</th><th>Dmg</th><th>Speed</th></tr>${ammoRow('AP')}${ammoRow('HE')}${ammoRow('SP')}</table>
      <div class="g-igrid">${row('Reload', `${sp.reload.toFixed(1)} s${sp.weapon?.mag > 1 ? ` · ${sp.weapon.mag}-shot mag` : ''}`)}${row('Damage / min', Math.round(dpm))}${row('Aim time', `${sp.aimTime.toFixed(1)} s`)}${row('Dispersion', sp.disp.toFixed(2))}${row('Gun depression', `−${deg(sp.depTotal ?? -sp.elev[0])}°`)}${row('Gun elevation', `+${deg(sp.elev[1])}°`)}</div>
      <h4>Mobility & survival</h4>
      <div class="g-igrid">${row('Hit points', sp.hp)}${row('Weight', `${sp.mass || '—'} t`)}${row('Top speed', `${Math.round(sp.maxF * 3.6)} km/h`)}${row('Reverse', `${Math.round((sp.maxR || 0) * 3.6)} km/h`)}${row('Hull traverse', `${deg(sp.yaw)}°/s`)}${row('Turret traverse', sp.turretSpeed ? `${deg(sp.turretSpeed)}°/s` : '—')}</div>
      <h4>Spotting</h4>
      <div class="g-igrid">${row('View range', `${Math.round(sp.view)} m`)}${row('Camouflage', `${Math.round(sp.camo * 100)}%`)}${row('Camo moving', `${Math.round(sp.camo * (sp.camoMove ?? 1) * 100)}%`)}</div>`;
    S.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', () => { this.highlight = this.highlight === b.dataset.z ? null : b.dataset.z; this.flashT = 0; this.dirty = true; this.drawStats(); }));
  }

  drawGun() {
    const G = this.el.querySelector('.g-igun');
    if (this.mode !== 'pen') { G.innerHTML = ''; G.hidden = true; return; }
    G.hidden = false;
    const s = SPECS[this.shooterKey];
    const opts = NATION_KEYS.map((n) => `<optgroup label="${NATIONS[n].name}">${[...CLASS_KEYS, 'spg'].map((c) => `${n}_${c}`).filter((k) => SPECS[k]).map((k) => `<option value="${k}" ${k === this.shooterKey ? 'selected' : ''}>${SPECS[k].name} (${SPECS[k].arty ? 'artillery' : CLASSES[SPECS[k].cls].label.toLowerCase()})</option>`).join('')}</optgroup>`).join('')
      + `<optgroup label="Reward"><option value="strider" ${this.shooterKey === 'strider' ? 'selected' : ''}>Strider</option></optgroup>`;
    if (!s.ammo[this.ammoKey]) this.ammoKey = 'AP';
    const am = s.ammo[this.ammoKey], SH = SHELLS[am.kind] || SHELLS.ap;
    const penAt = SH.falloff ? Math.round(am.pen * (1 - SH.falloff * Math.min(1, this.dist / 500))) : am.pen;
    G.innerHTML = `<h4>Your gun</h4>
      <select class="field g-ishooter" aria-label="Shooting tank">${opts}</select>
      <div class="g-iammobtns">${['AP', 'HE', 'SP'].filter((k) => s.ammo[k]).map((k) => { const a = s.ammo[k]; return `<button type="button" data-a="${k}" class="${k === this.ammoKey ? 'on' : ''}"><b>${a.label || (s.arty ? 'HE' : k)}</b><small>${a.pen} mm · ${a.dmg}</small></button>`; }).join('')}</div>
      <label class="g-irange"><span>Range <b>${this.dist} m</b></span><input type="range" min="25" max="550" step="25" value="${this.dist}"></label>
      <p class="g-inote">${SH.explosive ? 'Explosive round: a low penetration, but the blast damages through the armour (less on thick plates, little through tracks).' : SH.falloff ? `Sub-calibre round: ${penAt} mm at this range (−${Math.round(SH.falloff * 100)}% at 500 m).` : `${am.pen} mm at any range. ${am.kind === 'heat' ? 'HEAT: tracks and spaced armour stop much of the jet (×3).' : `Overmatch: plates of ${Math.floor((am.cal || 100) / 3)} mm or less are penetrated at any angle.`}`} Ricochet above ${SH.ricochet ?? '—'}°.</p>
      <div class="g-iresult"></div>
      <button type="button" class="btn g-iclear">Clear shots</button>`;
    G.querySelector('.g-ishooter').addEventListener('change', (e) => { this.shooterKey = e.target.value; this.ammoKey = 'AP'; this.drawGun(); this.dirty = true; this.hoverDirty = true; });
    G.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { this.ammoKey = b.dataset.a; this.drawGun(); this.dirty = true; this.hoverDirty = true; }));
    G.querySelector('input[type=range]').addEventListener('input', (e) => { this.dist = +e.target.value; G.querySelector('.g-irange b').textContent = `${this.dist} m`; this.dirty = true; this.hoverDirty = true; clearTimeout(this.gunT); this.gunT = setTimeout(() => this.drawGun(), 250); });
    G.querySelector('.g-iclear').addEventListener('click', () => this.clearMarks());
  }

  setMode(m) {
    this.mode = m;
    this.el.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-selected', b.dataset.mode === m); });
    this.el.classList.toggle('pen', m === 'pen');
    const O = this.el.querySelector('.g-iopts');
    O.innerHTML = (m === 'armor' ? `<span class="g-iseg"><button type="button" data-t="nominal" class="${this.thick === 'nominal' ? 'on' : ''}">Nominal</button><button type="button" data-t="effective" class="${this.thick === 'effective' ? 'on' : ''}">Effective</button></span>` : '')
      + `<button type="button" class="g-ighost ${this.ghost ? 'on' : ''}">Model</button>`;
    O.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { this.thick = b.dataset.t; this.setMode(this.mode); this.dirty = true; }));
    O.querySelector('.g-ighost').addEventListener('click', () => { this.ghost = !this.ghost; this.applyGhost(); this.setMode(this.mode); });
    this.el.querySelector('.g-ihint').textContent = m === 'pen'
      ? 'You fire along your line of sight: drag to change the angle, aim with the cursor, click to fire. Colours: chance to penetrate from this angle.'
      : 'Drag to turn · wheel or pinch to zoom · hover a plate for its thickness and angle.';
    this.drawLegend();
    this.drawGun();
    if (m !== 'pen') this.clearMarks();
    this.dirty = true;
    this.hoverDirty = true;
  }

  drawLegend() {
    const L = this.el.querySelector('.g-ilegend');
    if (this.mode === 'pen') {
      L.innerHTML = `<span><i style="background:${cssColor(C_GRN)}"></i>Penetrates</span><span><i style="background:${cssColor(C_YEL)}"></i>50 / 50</span><span><i style="background:${cssColor(C_RED)}"></i>Bounces off</span><span><i style="background:${cssColor(C_RICO)}"></i>Ricochet</span><span><i style="background:${cssColor(C_ABS)}"></i>Absorbed</span>`;
    } else {
      const stops = RAMP.map(([t, c]) => `${cssColor(c)} ${(t / 330) * 100}%`).join(', ');
      L.innerHTML = `<div class="g-iramp" style="background:linear-gradient(90deg, ${stops})"></div><div class="g-iticks">${[0, 50, 100, 150, 200, 250, 300].map((t) => `<span style="left:${(t / 330) * 100}%">${t}</span>`).join('')}</div><small>${this.thick === 'effective' ? 'Effective thickness from this angle (mm)' : 'Nominal thickness (mm)'}</small>`;
    }
  }

  // ---------------------------------------------------------------- the 3D model
  setTarget(key) {
    this.key = key;
    this.highlight = null;
    this.clearMarks();
    this.el.querySelectorAll('.g-ilist [data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === key));
    this.el.querySelector(`.g-ilist [data-k="${key}"]`)?.scrollIntoView({ block: 'nearest' });
    // a fresh model: its armour plates become coloured meshes, the rest a ghost
    while (this.holder.children.length) this.holder.remove(this.holder.children[0]);
    this.plates?.forEach((p) => { p.raw.geometry.dispose(); p.edges?.geometry.dispose(); ['mat', 'pre', 'depth'].forEach((k) => p.mesh.userData[k].dispose()); });
    const m = previewModel(key, 0), root = m.root;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const p of m.proxies) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrixWorld)); }
    const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const off = new THREE.Matrix4().makeTranslation(-ctr.x, -box.min.y, -ctr.z);
    this.size = size;
    const ghostMat = (this.ghostMat ||= new THREE.MeshStandardMaterial({ color: 0xb8c0cc, transparent: true, opacity: 0.16, depthWrite: false, roughness: 0.8 }));
    const vis = new THREE.Group();
    root.traverse((o) => {
      if (!o.isMesh || o.userData.zone || o.material?.visible === false) return;
      if (o.material?.isMeshBasicMaterial) { o.visible = false; return; }     // the contact shadow
      o.material = ghostMat; o.castShadow = o.receiveShadow = false;
    });
    root.applyMatrix4(off);
    vis.add(root);
    this.ghostGroup = vis;
    this.holder.add(vis);
    this.plates = [];
    const rawGroup = new THREE.Group();
    for (const p of m.proxies) {
      const zone = p.userData.zone, t = p.userData.armor, spaced = !!p.userData.spaced;
      let g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(off, p.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.computeVertexNormals();
      const raw = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
      raw.userData = { zone, armor: t, spaced };
      rawGroup.add(raw);
      const own = { uOther: { value: spaced ? this.rtMain.texture : this.rtSpaced.texture }, uT: { value: t }, uSpaced: { value: spaced ? 1 : 0 }, uHi: { value: 0 }, uAlpha: { value: spaced ? 0.55 : 1 } };
      // (the prepass materials sample a dummy: a target can't be read while it is being drawn into)
      const shader = (o, other) => new THREE.ShaderMaterial({ vertexShader: PLATE_VERT, fragmentShader: PLATE_FRAG, uniforms: { ...this.U, ...own, ...(other && { uOther: { value: other } }) }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...o });
      const mat = shader({ transparent: spaced, depthWrite: !spaced });
      // prepasses: the plate's armour and cos per pixel (float target, no blending); a main plate only fills depth in S
      const nul = (this.nulTex ||= new THREE.DataTexture(new Uint8Array(4), 1, 1)), pre = shader({ blending: THREE.NoBlending }, nul), depth = shader({ colorWrite: false }, nul);
      const mesh = new THREE.Mesh(g, mat);
      mesh.layers.enable(1);
      mesh.renderOrder = spaced ? 2 : 0;
      mesh.userData = { ...raw.userData, mat, pre, depth };
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), new THREE.LineBasicMaterial({ color: 0x0b0c0e, transparent: true, opacity: 0.55 }));
      this.holder.add(mesh, edges);
      this.plates.push({ mesh, raw, edges, zone, t, spaced });
    }
    rawGroup.updateMatrixWorld(true);
    this.raws = this.plates.map((p) => p.raw);
    this.bvh = new PlateBVH(this.raws);   // the plates' geometry is already in the inspector's frame (identity matrices)
    this.rawGroup = rawGroup;
    this.holder.add(rawGroup);
    this.holder.updateMatrixWorld(true);
    this.applyGhost();
    this.drawStats();
    this.radius = Math.max(size.x, size.z, size.y * 1.6);
    this.grid.scale.setScalar(Math.max(0.6, this.radius / 9));
    this.dirty = true;
    this.hoverDirty = true;
  }
  applyGhost() { if (this.ghostGroup) this.ghostGroup.visible = this.ghost; }

  preset(v) {
    const P = { front: [Math.PI / 2, 0.08], q: [0.75, 0.32], side: [0, 0.06], rear: [-Math.PI / 2, 0.08], top: [Math.PI / 2, 1.42] }[v];
    // the model's front is +x: yaw 0 looks at its right side
    [this.yaw, this.pitch] = P;
    this.dirty = true;
    this.hoverDirty = true;
  }

  placeCamera() {
    const R = this.radius * 2.25 * this.zoom, h = this.size.y * 0.45;
    const cp = Math.cos(this.pitch);
    this.cam.position.set(Math.sin(this.yaw) * cp * R, h + Math.sin(this.pitch) * R, Math.cos(this.yaw) * cp * R);
    this.cam.lookAt(0, h, 0);
    this.cam.updateMatrixWorld();
  }

  /** Colour every plate triangle: thickness (nominal or effective) or the shot result from the camera. */
  /** Uniforms of the plate shaders: the mode, the eye, the chosen round and the flashing zone. */
  shade() {
    const U = this.U, s = SPECS[this.shooterKey], am = s.ammo[this.ammoKey] || s.ammo.AP, SH = SHELLS[am.kind] || SHELLS.ap;
    U.uMode.value = this.mode === 'pen' ? 2 : this.thick === 'effective' ? 1 : 0;
    U.uEye.value.copy(this.cam.position);
    U.uPen.value = am.pen * (SH.falloff ? 1 - SH.falloff * Math.min(1, this.dist / 500) : 1);
    U.uCal.value = am.cal || 100; U.uRico.value = SH.ricochet ?? 90; U.uSpMul.value = SH.spacedMul || 1;
    U.uDmg.value = am.dmg; U.uSide.value = SPECS[this.key].armor.side;
    [U.uKd.value, U.uKa.value] = am.kind === 'hesh' ? [0.6, 0.8] : [0.5, 1.1];
    U.uHE.value = SH.explosive ? 1 : 0; U.uAP.value = am.kind === 'ap' ? 1 : 0;
    const flash = this.highlight ? 0.5 + 0.5 * Math.sin((this.flashT || 0) * 7) : 0;
    for (const P of this.plates) P.mesh.userData.mat.uniforms.uHi.value = !this.highlight ? 0 : P.zone === this.highlight ? 0.25 + flash * 0.45 : -1;
  }

  /** The frame: in the penetration view, the two plate prepasses (see PLATE_FRAG) and then the scene. */
  draw() {
    const r = this.renderer, cam = this.cam, U = this.U;
    this.shade();
    if (this.mode === 'pen') {
      const clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
      r.setClearColor(0x000000, 0);
      cam.layers.set(1);
      U.uPrepass.value = 1;
      const pass = (target, pick) => { for (const P of this.plates) { const m = pick(P); P.mesh.visible = !!m; if (m) P.mesh.material = m; } r.setRenderTarget(target); r.clear(); r.render(this.scene, cam); };
      pass(this.rtMain, (P) => (P.spaced ? null : P.mesh.userData.pre));
      pass(this.rtSpaced, (P) => (P.spaced ? P.mesh.userData.pre : P.mesh.userData.depth));
      r.setRenderTarget(null);
      r.setClearColor(clear, alpha);
      U.uPrepass.value = 0;
      cam.layers.enableAll();
    }
    for (const P of this.plates) { P.mesh.visible = true; P.mesh.material = P.mesh.userData.mat; }
    r.render(this.scene, cam);
  }

  /** The plates under the cursor, the shot result and the tooltip. */
  hover() {
    const tip = this.el.querySelector('.g-itip'), cross = this.el.querySelector('.g-icross'), res = this.el.querySelector('.g-iresult');
    this.aim = null;
    if (!this.mouse) { tip.hidden = true; cross.hidden = true; if (res) res.innerHTML = '<p class="g-inote">Aim at the tank.</p>'; return; }
    const { x, y, w, h } = this.mouse;
    this.ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.cam);
    this.ray.near = 0; this.ray.far = 500;
    const dir = this.ray.ray.direction.clone(), hits = this.bvh.cast(this.ray.ray.origin, dir, 500);
    cross.hidden = this.mode !== 'pen';
    cross.style.transform = `translate(${x}px, ${y}px)`;
    if (!hits.length) { tip.hidden = true; cross.className = 'g-icross'; if (res) res.innerHTML = '<p class="g-inote">Aim at the tank.</p>'; return; }
    const first = hits[0], ud = first.object.userData;
    const nrm = first.face.normal.clone().transformDirection(first.object.matrixWorld).normalize();
    const cos = Math.abs(dir.dot(nrm)), ang = (Math.acos(Math.min(1, cos)) * 180) / Math.PI, eff = ud.armor / Math.max(cos, 0.08);
    let html;
    if (this.mode === 'pen') {
      const s = SPECS[this.shooterKey], am = s.ammo[this.ammoKey] || s.ammo.AP;
      const r = shotThrough(hits, dir, am, this.dist, SPECS[this.key].armor.side);
      this.aim = { hits, dir, am, r };
      cross.className = `g-icross ${r ? r.state : ''}`;
      cross.style.setProperty('--c', cssColor(resultColor(r)));
      html = this.describe(r, am);
      if (res) res.innerHTML = html;
      tip.innerHTML = `<b>${this.headline(r)}</b><span>${ZONE_NAMES[r?.zone] || ''}</span>`;
    } else {
      html = `<b>${ZONE_NAMES[ud.zone]}</b><span>${ud.armor} mm${ud.spaced ? ' (spaced)' : ''}</span><span>Angle ${Math.round(ang)}° → <b>${Math.round(eff)} mm</b> effective</span>`;
      tip.innerHTML = html;
    }
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.transform = `translate(${Math.min(w - tw - 6, x + 16)}px, ${Math.max(6, y - th - 12)}px)`;
  }

  headline(r) {
    if (!r) return '—';
    if (r.state === 'rico') return 'RICOCHET';
    if (r.state === 'absorbed') return 'ABSORBED';
    if (r.he) return r.chance > 0 ? `PEN ${Math.round(r.chance * 100)}% · else −${Math.round(r.blast)}` : r.blast > 0 ? `BLAST −${Math.round(r.blast)}` : 'NO DAMAGE';
    if (r.overmatch) return 'OVERMATCH';
    return r.chance >= 0.995 ? 'PENETRATES' : r.chance <= 0.005 ? 'NO PENETRATION' : `PENETRATION ${Math.round(r.chance * 100)}%`;
  }

  describe(r, am) {
    if (!r) return '<p class="g-inote">Aim at the tank.</p>';
    const cls = r.state === 'rico' ? 'rico' : r.state === 'absorbed' ? 'abs' : r.chance >= 0.5 ? 'pen' : r.he && r.blast > 0 ? 'he' : 'nopen';
    const lay = r.layers.map((l) => `<li>${ZONE_NAMES[l.zone]}: ${l.t} mm at ${Math.round(l.angle)}° → −${Math.round(l.lost)} mm of penetration</li>`).join('');
    let why;
    if (r.state === 'rico') why = `The plate is hit at ${Math.round(r.angle)}°, steeper than the ${r.ricochet}° this round can bite: it skids off (a ${am.cal || caliberFor(am.dmg)} mm shell would need a plate of ${Math.floor((am.cal || 100) / 3)} mm or less to overmatch it).`;
    else if (r.state === 'absorbed') why = 'The spaced armour (tracks) eats all of the penetration.';
    else if (r.he) why = r.chance > 0 ? `${Math.round(r.chance * 100)}% to penetrate (full ${am.dmg} damage); otherwise the blast does about ${Math.round(r.blast)} through ${Math.round(r.eff)} mm.` : r.blast > 0 ? `No penetration, but the blast does about ${Math.round(r.blast)} damage through ${Math.round(r.eff)} mm.` : `${Math.round(r.eff)} mm stops the blast completely.`;
    else if (r.overmatch) why = `The calibre is more than 3× the plate's ${r.t} mm: it goes through at any angle.`;
    else why = `${Math.round(r.pen)} mm of penetration (±15% per shot) against ${Math.round(r.eff)} mm effective.`;
    return `<div class="g-ires ${cls}"><b>${this.headline(r)}</b>
      <div class="g-igrid"><div><span>Plate</span><b>${ZONE_NAMES[r.zone]}</b></div><div><span>Thickness</span><b>${r.t} mm</b></div><div><span>Impact angle</span><b>${Math.round(r.angle)}°</b></div><div><span>Effective</span><b>${Math.round(r.eff)} mm</b></div></div>
      ${lay ? `<ul>${lay}</ul>` : ''}<p>${why}</p></div>`;
  }

  fire() {
    this.hover();
    if (!this.aim?.r) return;
    const { hits, dir, am } = this.aim;
    const r = shotThrough(hits, dir, am, this.dist, SPECS[this.key].armor.side, Math.random());
    if (!r?.fired) return;
    const f = r.fired, kind = f.kind;
    const txt = kind === 'rico' ? 'RICOCHET' : r.state === 'absorbed' ? 'ABSORBED' : kind === 'pen' ? `${f.he && !r.chance ? 'BLAST' : r.overmatch ? 'OVERMATCH' : 'PEN'} −${Math.round(f.dmg)}` : 'NO PEN';
    const at = hits[0].point.clone();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.05, this.radius * 0.008), 10, 8), new THREE.MeshBasicMaterial({ color: kind === 'pen' ? 0x39d45a : kind === 'rico' ? 0x9fb0cc : 0xe0403a, depthTest: false }));
    dot.position.copy(at);
    dot.renderOrder = 5;
    const tracer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([at.clone().addScaledVector(dir, -this.radius * 0.6), at]), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8, depthTest: false }));
    tracer.renderOrder = 5;
    this.markGroup.add(dot, tracer);
    const el = document.createElement('span');
    el.className = `g-imark ${kind}`;
    el.textContent = txt;
    this.el.querySelector('.g-imarks').appendChild(el);
    this.marks.push({ at, el, objs: [dot, tracer], born: performance.now() });
    if (this.marks.length > 12) { const m = this.marks.shift(); m.el.remove(); m.objs.forEach((o) => { this.markGroup.remove(o); o.geometry.dispose(); }); }
  }
  clearMarks() {
    for (const m of this.marks) { m.el.remove(); m.objs.forEach((o) => { this.markGroup?.remove(o); o.geometry.dispose(); }); }
    this.marks = [];
  }

  loop(now) {
    if (!this.running) return;
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - (this.lastT || now)) / 1000);
    this.lastT = now;
    if (this.highlight) { this.flashT = (this.flashT || 0) + dt; if (this.flashT > 2.4) { this.highlight = null; this.drawStats(); } this.dirty = true; }
    if (this.dirty) { this.placeCamera(); this.dirty = false; this.hoverDirty = true; }
    if (this.hoverDirty) { this.hoverDirty = false; this.hover(); }
    this.draw();
    // shot markers follow the model on screen
    const w = this.view.clientWidth, h = this.view.clientHeight, v = new THREE.Vector3();
    for (const m of this.marks) {
      v.copy(m.at).project(this.cam);
      m.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -150%)`;
      m.el.style.opacity = v.z > 1 ? 0 : 1;
    }
  }
}
