import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP } from './world.js';
import { paperMaterial, paperize, chamferBox, decalMaterial, trackTexture } from './paper.js';
import { RunningGear } from './trackgear.js';
import * as HABICHT from './models/habicht.js';
import * as GREIF from './models/greif.js';
import * as BOLLWERK from './models/bollwerk.js';
import * as SPEER from './models/speer.js';
import * as DONNER from './models/donner.js';
import * as VOLKOV from './models/volkov.js';
import * as KOLOS from './models/kolos.js';
import * as MOLOT from './models/molot.js';
import * as ZARNITSA from './models/zarnitsa.js';
import * as STRIZH from './models/strizh.js';
import * as LIBERTY from './models/liberty.js';
import * as GOLIATH from './models/goliath.js';
import * as LONGBOW from './models/longbow.js';
import * as AVALANCHE from './models/avalanche.js';
import * as UDD from './models/udd.js';
import * as VARG from './models/varg.js';
import * as FJALL from './models/fjall.js';
import * as SPARV from './models/sparv.js';
import * as BOURRASQUE from './models/bourrasque.js';
import * as COLOSSE from './models/colosse.js';
import * as FAUCHEUR from './models/faucheur.js';
import * as ECLAIR from './models/eclair.js';
/** Tanks with their own hand-built model (spec.dims.model): hull/turret/gun fittings, materials, turret outline. */
const MODELS = { habicht: HABICHT, greif: GREIF, bollwerk: BOLLWERK, speer: SPEER, donner: DONNER, volkov: VOLKOV, kolos: KOLOS, molot: MOLOT, zarnitsa: ZARNITSA, strizh: STRIZH, liberty: LIBERTY, goliath: GOLIATH, longbow: LONGBOW, avalanche: AVALANCHE, udd: UDD, varg: VARG, fjall: FJALL, sparv: SPARV, bourrasque: BOURRASQUE, colosse: COLOSSE, faucheur: FAUCHEUR, eclair: ECLAIR };

import { SPECS } from './nations.js';
export { SPECS };

const TURRETS = {
  casemate: [[-0.55, -0.5], [0.42, -0.5], [0.55, -0.38], [0.55, 0.38], [0.42, 0.5], [-0.55, 0.5]],
  wedge: [[-0.62, -0.42], [0.18, -0.52], [0.62, -0.12], [0.5, 0], [0.62, 0.12], [0.18, 0.52], [-0.62, 0.42]],
  box: [[-0.5, -0.42], [0.32, -0.45], [0.5, -0.22], [0.5, 0.22], [0.32, 0.45], [-0.5, 0.42]],
  round: [[-0.5, -0.33], [-0.15, -0.5], [0.3, -0.45], [0.5, -0.17], [0.5, 0.17], [0.3, 0.45], [-0.15, 0.5], [-0.5, 0.33]],
  // Soviet low dome, US cast turret with a rear bustle, German flat-faced slab
  dome: Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return [Math.cos(a) * (Math.cos(a) > 0 ? 0.5 : 0.46), Math.sin(a) * 0.48]; }),
  cast: [[-0.56, -0.34], [-0.32, -0.5], [0.12, -0.5], [0.4, -0.38], [0.52, -0.14], [0.52, 0.14], [0.4, 0.38], [0.12, 0.5], [-0.32, 0.5], [-0.56, 0.34]],
  // French oscillating turret: tapered nose, long bustle that carries the magazine
  osc: [[-0.6, -0.34], [-0.28, -0.46], [0.12, -0.5], [0.4, -0.4], [0.55, -0.16], [0.55, 0.16], [0.4, 0.4], [0.12, 0.5], [-0.28, 0.46], [-0.6, 0.34]],
  // French artillery: angular modern turret with a long bustle that houses the three-shell autoloader
  spgfr: [[-0.7, -0.38], [-0.3, -0.5], [0.22, -0.5], [0.5, -0.3], [0.55, -0.12], [0.55, 0.12], [0.5, 0.3], [0.22, 0.5], [-0.3, 0.5], [-0.7, 0.38]],
  // Swedish: low faceted turret with a long bustle (the light tank's 10-shell magazine lives in it)
  swe: [[-0.74, -0.34], [-0.36, -0.47], [0.16, -0.5], [0.46, -0.34], [0.58, -0.12], [0.58, 0.12], [0.46, 0.34], [0.16, 0.5], [-0.36, 0.47], [-0.74, 0.34]],
  slab: [[-0.55, -0.5], [0.44, -0.5], [0.52, -0.43], [0.52, 0.43], [0.44, 0.5], [-0.55, 0.5]],
  // own models: sloped walls from this ring outline up to the module's TOP outline (js/game/models/)
  habicht: HABICHT.BOTTOM,
  greif: GREIF.BOTTOM,
  bollwerk: BOLLWERK.BOTTOM,
  volkov: VOLKOV.BOTTOM,
  kolos: KOLOS.BOTTOM,
};
const BEVEL = { round: [0.14, 0.12, 4], cast: [0.15, 0.13, 4], dome: [0.24, 0.2, 5] };

// ---------------------------------------------------------------- paper materials
let SHADOW = null;
function contactShadowMat() {
  if (SHADOW) return SHADOW;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  SHADOW = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return SHADOW;
}

let MATS = null;
export function materials() {
  if (MATS) return MATS;
  MATS = {
    steel: paperMaterial('#8e8f89'),
    dark: paperMaterial('#3c3a37', { ink: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffc46a, emissiveIntensity: 2.4, roughness: 0.35, vertexColors: true }),
    mark: paperMaterial('#d0372c', { emissive: 0x3a0603 }),
    markAlly: paperMaterial('#41a645', { emissive: 0x06300a }),
    wreck: paperMaterial('#2c2926', { grain: 1.8 }),
    eye: new THREE.MeshStandardMaterial({ color: 0xff2a10, emissive: 0xff1a00, emissiveIntensity: 4, roughness: 0.4, vertexColors: true }),
    dragon: paperMaterial('#2c2824', { ink: 0 }),
    wing: paperMaterial('#6a1410', { side: THREE.DoubleSide, emissive: 0x2a0402, ink: 0 }),
    proxy: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false }),
    trackTex: trackTexture(),
  };
  return MATS;
}
/** Per-nation paper: body colour, a darker shade for hatches and hubs, track colour. */
const NATION = {};
function nationMaterials(spec) {
  const P = spec.paper || { body: '#8a8f7a', track: '#4a4642' }, key = spec.dims?.model || spec.nation;
  if (NATION[key]) return NATION[key];
  if (MODELS[spec.dims?.model]) { const H = MODELS[spec.dims.model].materials(); return (NATION[key] = { paint: H.paint, shade: H.shade, trackPlain: H.trackPlain, track: '#4a4541' }); }
  const body = new THREE.Color(P.body);
  return (NATION[key] = {
    paint: paperMaterial(body),
    shade: paperMaterial(body.clone().multiplyScalar(0.62)),
    trackPlain: paperMaterial(P.track),
    track: P.track,
  });
}

const cylX = (r1, r2, len, seg = 10) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
const cylY = (r1, r2, h, seg = 10) => new THREE.CylinderGeometry(r1, r2, h, seg);

/** Keep the part of a polygon above a horizontal line (Sutherland-Hodgman against y >= yc). */
function clipAbove(pts, yc) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ia = a[1] >= yc, ib = b[1] >= yc;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (yc - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, yc]); }
  }
  return out;
}
/** Prism from a side profile (x forward, y up), `half` wide each side, edges chamfered by c. */
function profilePrism(pts, half, c) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 2 * (half - c), bevelEnabled: c > 0, bevelThickness: c, bevelSize: c, bevelSegments: 1 });
  g.translate(0, 0, -(half - c));
  return g;
}

/** Decorative dragon perched on the reward tank's turret (no armour, purely visual). */
function addDragon(add, M, parent, at, scale) {
  const g = new THREE.Group();
  g.position.set(...at); g.scale.setScalar(scale);
  parent.add(g);
  const o = { lines: false, strokes: false };
  const path = new THREE.CatmullRomCurve3([[-0.95, 0.04, 0.32], [-0.8, 0.03, 0.05], [-0.55, 0.06, -0.12], [-0.3, 0.1, -0.05], [-0.05, 0.16, 0], [0.15, 0.24, 0], [0.28, 0.42, 0], [0.36, 0.56, 0]].map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i <= 34; i++) {
    const t = i / 34, p = path.getPoint(t);
    const r = t < 0.55 ? 0.018 + 0.1 * (t / 0.55) ** 1.4 : t < 0.7 ? 0.118 : 0.118 - 0.05 * ((t - 0.7) / 0.3);
    add(new THREE.IcosahedronGeometry(r, 1), M.dragon, g, [p.x, p.y, p.z], o);
    if (i % 3 === 0 && t > 0.2 && t < 0.92) add(new THREE.ConeGeometry(r * 0.35, r * 1.1, 4), M.dragon, g, [p.x, p.y + r * 1.1, p.z], o).rotation.z = 0.5;
  }
  const h = new THREE.Group(); h.position.set(0.4, 0.6, 0); h.rotation.z = -0.25; g.add(h);
  add(new THREE.BoxGeometry(0.2, 0.1, 0.12), M.dragon, h, [0.04, 0, 0], o);
  add(new THREE.ConeGeometry(0.06, 0.2, 5).rotateZ(-Math.PI / 2), M.dragon, h, [0.22, -0.01, 0], o);
  add(new THREE.BoxGeometry(0.22, 0.03, 0.09), M.dragon, h, [0.12, -0.07, 0], o).rotation.z = -0.25;
  for (const sz of [-1, 1]) {
    add(new THREE.ConeGeometry(0.025, 0.2, 4), M.dragon, h, [-0.08, 0.08, sz * 0.045], o).rotation.set(sz * 0.3, 0, 1.1);
    add(new THREE.IcosahedronGeometry(0.022, 0), M.eye, h, [0.1, 0.035, sz * 0.055], o);
  }
  for (const sz of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0.02, 0.24, sz * 0.09); w.rotation.set(sz * -0.85, 0, 0.35); g.add(w);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.08, 0.62); sh.lineTo(-0.2, 0.52); sh.lineTo(-0.42, 0.38); sh.lineTo(-0.55, 0.16); sh.lineTo(0, 0);
    add(new THREE.ShapeGeometry(sh), M.wing, w, null, o);
    for (const [x, y] of [[0.08, 0.62], [-0.2, 0.52], [-0.42, 0.38], [-0.55, 0.16]]) add(new THREE.CylinderGeometry(0.008, 0.016, Math.hypot(x, y), 4), M.dragon, w, [x / 2, y / 2, 0], o).rotation.z = -Math.atan2(x, y);
  }
  for (const [x, z] of [[0.08, 0.08], [0.08, -0.08], [-0.38, 0.09], [-0.38, -0.09]]) add(new THREE.CylinderGeometry(0.02, 0.03, 0.16, 5), M.dragon, g, [x, 0.06, z], o).rotation.x = z > 0 ? -0.3 : 0.3;
  return g;
}

function buildModel(spec, team) {
  const M = materials(), N = nationMaterials(spec), d = spec.dims, A = spec.armor, paint = N.paint;
  const markMat = team === 0 ? M.markAlly : M.mark;
  const MD = MODELS[d.model], custom = !!MD, HM = custom ? MD.materials() : null;
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  // hydropneumatic tanks: tracks, wheels and fenders in their own group, so the hull can kneel and tilt over them
  const gear = spec.hydro ? new THREE.Group() : null, rg = gear || body;
  if (gear) root.add(gear);
  const proxies = [], visuals = [];
  /** Add a visual part. opts: { lines, strokes } for the paper shader (defaults: on for paper materials). */
  const add = (geo, mat, parent, pos, opts = {}) => {
    const isPaper = !!mat.userData?.paper;
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();                       // flat facets: the low-poly paper look
    g = paperize(g, { lines: isPaper && opts.lines !== false, strokes: isPaper && opts.strokes !== false });
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    if (pos) m.position.set(...pos);
    parent.add(m);
    visuals.push(m);
    return m;
  };
  const smooth = { lines: false, strokes: false };
  const proxy = (geo, zone, parent, spaced = false) => {
    const m = new THREE.Mesh(geo, M.proxy);
    m.userData = { zone, armor: A[zone], spaced };
    parent.add(m);
    proxies.push(m);
    return m;
  };
  const quad = (a, b, c, e) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3));
    g.computeVertexNormals();
    return g;
  };

  // ---- armour plates (hit detection only; unchanged so penetration and balance stay identical)
  const L = d.L, H = d.H, hz = d.W * 0.47;
  const noseY = 0.42 + (H - 0.42) * 0.38;
  const run = Math.min(L * 0.45, (H - noseY) / Math.tan((d.ufp * Math.PI) / 180));
  const P = [[-L / 2 + 0.25, 0.42], [L / 2 - 0.55, 0.42], [L / 2, noseY], [L / 2 - run, H], [-L / 2 + 0.12, H], [-L / 2, H - 0.32]];
  const zones = ['belly', 'lfp', 'ufp', 'roof', 'rear', 'rear'];
  const shape = new THREE.Shape(P.map(([x, y]) => new THREE.Vector2(x, y)));
  // Soviet "pike nose": the front plates fold back into a V seen from above
  const pikeFrom = L / 2 - run - 0.15, pikeK = d.pike ? 0.32 : 0;
  const pk = (x, z) => (x >= pikeFrom ? x - pikeK * Math.abs(z) : x);
  const pikeGeo = (g) => { if (!pikeK) return g; const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, pk(p.getX(i), p.getZ(i))); g.computeVertexNormals(); return g; };
  const ownHull = !!MD?.HULL;   // the model builds its whole hull shell and hull armour plates (MD.hull)
  if (!ownHull) P.forEach((a, i) => {
    const b = P[(i + 1) % P.length];
    for (const [z0, z1] of [[-hz, 0], [0, hz]]) proxy(pikeGeo(quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1])), zones[i], body);
  });
  if (!ownHull) for (const s of [-1, 1]) { const g = new THREE.ShapeGeometry(shape); g.translate(0, 0, s * hz); proxy(pikeGeo(g), 'side', body); }

  // ---- running gear layout
  const tw = d.trackW, R = d.wheelR + 0.1, band = 0.14;
  const tx0 = -L / 2 + R + 0.05, tx1 = L / 2 - R - 0.25, span = tx1 - tx0;
  const trackTop = 2 * R, deck = trackTop + 0.02;
  const innerHalf = d.W / 2 - tw - 0.02;
  const glacisA = Math.atan2(H - noseY, run);                       // glacis slope (rad)
  const onGlacis = (f, z, out = 0) => [pk(L / 2 - run * f, z) + Math.sin(glacisA) * out, noseY + (H - noseY) * f + Math.cos(glacisA) * out, z];

  // ---- hull: narrow lower hull between the tracks, wide upper hull over them
  if (!ownHull) {
  add(pikeGeo(profilePrism(P, innerHalf, 0.03)), paint, body);
  const upper = clipAbove(P, deck);
  add(pikeGeo(profilePrism(upper, hz, 0.09)), paint, body);
  // raised armour panels on the roof and glacis, rivet rows along the hull sides
  const roofFrom = L / 2 - run - 0.1, roofTo = -L / 2 + 0.35 + Math.min(L * 0.3, L / 2 - 0.3) + 0.1;
  if (roofFrom - roofTo > 0.8) for (const sg of [-1, 1]) add(chamferBox(roofFrom - roofTo - 0.2, 0.03, hz * 0.62, 0.012), paint, body, [(roofFrom + roofTo) / 2, H + 0.015, sg * hz * 0.5]);
  { const gp = add(chamferBox(run * 0.42, 0.03, hz * 1.1, 0.012), paint, body, onGlacis(0.4, 0, 0.012)); gp.rotation.z = -glacisA; }
  const decalW = (H - deck) * 1.2;
  for (const sg of [-1, 1]) for (let k = 0; k < 10; k++) { const rx = -L / 2 + 0.55 + k * (L / 2 - run - 0.2 - (-L / 2 + 0.55)) / 9; if (Math.abs(rx - L * 0.05) > decalW / 2 + 0.12) add(cylZ(0.045, 0.04, 6), N.shade, body, [rx, H - 0.08, sg * (hz + 0.016)], smooth); }
  }
  // engine deck: raised plate with a louvred grille and filler caps
  const edL = Math.min(L * 0.3, L / 2 - 0.3), edX = -L / 2 + 0.35 + edL / 2;
  if (!custom) {
  add(chamferBox(edL, 0.12, hz * 1.5, 0.03), paint, body, [edX, H + 0.06, 0]);
  for (let k = 0; k < 7; k++) add(chamferBox(0.07, 0.05, hz * 0.62, 0.01), M.dark, body, [edX - edL * 0.38 + (k * edL * 0.76) / 6, H + 0.135, -hz * 0.32]);
  for (let k = 0; k < 4; k++) add(chamferBox(edL * 0.18, 0.04, hz * 0.5, 0.01), N.shade, body, [edX - edL * 0.3 + (k * edL * 0.6) / 3, H + 0.13, hz * 0.4]);
  for (const sg of [-1, 1]) add(cylY(0.09, 0.1, 0.06, 8), N.shade, body, [edX + edL * 0.42, H + 0.15, sg * hz * 0.55], smooth);
  }
  // driver's hatch, vision block and spare track links on the glacis
  if (!spec.reward && !ownHull) {
    const dh = add(chamferBox(0.55, 0.06, 0.6, 0.02), N.shade, body, onGlacis(0.82, hz * 0.38, 0.03)); dh.rotation.z = -glacisA;
    const vb = add(chamferBox(0.12, 0.1, 0.34, 0.015), M.dark, body, onGlacis(0.93, hz * 0.38, 0.07)); vb.rotation.z = -glacisA;
  }
  if (d.turret !== 'wedge' && !custom) for (let k = 0; k < 3; k++) {
    const z = (k - 1) * 0.5 - hz * 0.25, lk = add(chamferBox(0.24, 0.07, 0.44, 0.015), N.trackPlain, body, onGlacis(0.45, z, 0.035)); lk.rotation.z = -glacisA;
  }
  // rear plate: exhausts and a tow hook; front tow hooks
  for (const sg of [-1, 1]) {
    if (!custom) {
      add(cylX(0.08, 0.09, 0.36, 8), M.dark, body, [-L / 2 - 0.08, H - 0.3, sg * hz * 0.5], smooth);
      add(cylX(0.1, 0.1, 0.08, 8), M.steel, body, [-L / 2 + 0.06, H - 0.3, sg * hz * 0.5], smooth);
    }
    if (!ownHull) add(chamferBox(0.16, 0.12, 0.14, 0.02), M.steel, body, [pk(L / 2 + 0.02, sg * innerHalf * 0.6), noseY - 0.08, sg * innerHalf * 0.6]);
    if (!ownHull) add(chamferBox(0.14, 0.12, 0.14, 0.02), M.steel, body, [-L / 2 + 0.2, 0.55, sg * innerHalf * 0.6]);
  }
  // hull sides: tow cable with eyes, nation emblem and vehicle number
  const decal = decalMaterial(spec.nation, ((spec.name.charCodeAt(0) * 7 + spec.name.length * 31) % 900) + 100);
  for (const sg of [-1, 1]) {
    if (!ownHull) add(cylX(0.026, 0.026, L * 0.55, 5), M.steel, body, [-L * 0.05, deck + 0.07, sg * (hz + 0.02)], smooth);
    if (!ownHull) for (const ex of [-L * 0.32, L * 0.22]) add(new THREE.TorusGeometry(0.07, 0.026, 4, 8), M.steel, body, [ex, deck + 0.07, sg * (hz + 0.02)], smooth);
    const dh = (H - deck) * 0.6, dp = new THREE.PlaneGeometry(dh * 2, dh);
    if (sg < 0) dp.rotateY(Math.PI);
    if (!custom) add(dp, decal, body, [L * 0.05, (H + deck) / 2 + 0.02, sg * (hz + 0.006)], smooth);
  }

  // ---- fenders, stowage, lights
  [-1, 1].forEach((s) => {
    const zc = s * (d.W / 2 - tw / 2), fw = tw + 0.12, fz = s * (d.W / 2 - fw / 2 + 0.06);
    const fl = span + R * 1.4;
    if (ownHull) return;   // the model's own hull covers the fenders
    add(chamferBox(fl, 0.1, fw, 0.035), paint, rg, [(tx0 + tx1) / 2 + R * 0.2, trackTop + 0.04, fz]);
    // bent front mudguard and rear flap
    const fg = add(chamferBox(0.5, 0.05, fw, 0.02), paint, rg, [tx1 + R * 0.75, trackTop - 0.02, fz]); fg.rotation.z = -0.4;
    add(chamferBox(0.06, 0.32, fw, 0.02), paint, rg, [tx0 - R * 0.55, trackTop - 0.1, fz]);
    // toolbox and a pioneer tool on the fender (not on models whose hull or skirts cover the fenders)
    if (!MD?.NO_FENDER_KIT) add(chamferBox(L * 0.16, 0.26, fw * 0.62, 0.03), N.shade, rg, [-L * 0.27, trackTop + 0.21, s * (d.W / 2 - fw * 0.36 + 0.06)]);
    if (!MD?.NO_FENDER_KIT) add(chamferBox(L * 0.2, 0.05, 0.1, 0.012), M.steel, rg, [L * 0.04, trackTop + 0.11, s * (d.W / 2 + 0.0)]);
    if (!MD?.NO_FENDER_KIT) add(chamferBox(0.16, 0.05, 0.16, 0.012), M.dark, rg, [L * 0.04 + L * 0.1 + 0.06, trackTop + 0.11, s * (d.W / 2 + 0.0)]);
    if (spec.nation === 'ussr') for (const xx of [-L * 0.4, -L * 0.3 - 0.1]) { // external fuel drums
      add(cylX(0.2, 0.2, 0.55, 10), N.shade, rg, [xx + 0.95, trackTop + 0.28, s * (d.W / 2 - 0.26)], smooth);
      for (const e of [-0.2, 0.2]) add(cylX(0.215, 0.215, 0.04, 10), paint, rg, [xx + 0.95 + e, trackTop + 0.28, s * (d.W / 2 - 0.26)], smooth);
    }
    // headlight: housing, warm lens and a guard
    const hx = tx1 + R * 0.15, hy = trackTop + 0.24, hzz = s * (d.W / 2 - tw * 0.55);
    if (MD?.NO_FENDER_KIT) { /* the model places its own lights */ } else if (spec.reward) add(chamferBox(0.08, 0.06, 0.4, 0.01), M.eye, rg, [hx + 0.12, hy - 0.06, hzz], smooth);
    else {
      add(cylX(0.16, 0.13, 0.26, 10), M.dark, rg, [hx, hy, hzz], smooth);
      add(cylX(0.135, 0.135, 0.03, 10), M.glass, rg, [hx + 0.14, hy, hzz], smooth);
      add(chamferBox(0.04, 0.3, 0.04, 0.01), M.steel, rg, [hx + 0.16, hy - 0.02, hzz + s * 0.14]);
    }
    if (!MD?.NO_FENDER_KIT) add(chamferBox(0.06, 0.2, 0.06, 0.01), M.steel, rg, [hx - 0.02, hy - 0.2, hzz]);
    // German side skirts
    if (d.skirts) {
      const segs = Math.max(4, Math.round(fl / 1.1)), sl = fl / segs;
      for (let k = 0; k < segs; k++) add(chamferBox(sl - 0.05, 0.62, 0.07, 0.02), paint, rg, [(tx0 + tx1) / 2 + R * 0.2 - fl / 2 + sl * (k + 0.5), trackTop - 0.28, s * (d.W / 2 + 0.07)]);
    }
  });

  if (custom) MD.hull({ add, smooth, proxy, M, HM, d, L, H, hz, innerHalf, noseY, glacisA, onGlacis, body, rg, trackTop, tx0, tx1, R });

  // ---- tracks: individual links round sprocket, road wheels and idler; road wheels on their own suspension
  // (the moving parts are instanced: see RunningGear; the idler, hubs and return rollers stay as plain parts)
  const wheels = [[], []];
  const rw = Math.min((2 * R - 2 * band) / 2 - 0.005, R * 0.9);
  // as many road wheels as fit the span (up to 8), or exactly d.wheels for a model that sets wheelsExact (spaced-out big wheels)
  const nW = d.wheelsExact ? d.wheels : Math.max(d.wheels, Math.min(8, Math.floor((span - 0.1) / (2 * rw + 0.07)))), wy = band + rw;
  const zcs = [-1, 1].map((s) => s * (d.W / 2 - tw / 2));
  const runGear = new RunningGear(rg, {
    tx0, tx1, R, band, tw, rw, wy, zc: zcs,
    wheelX: Array.from({ length: nW }, (_, i) => tx0 + (span * (i + 0.5)) / nW),
    rollerX: [1, 2, 3].map((k) => tx0 + (span * k) / 4),
  }, { track: N.trackPlain, paint: custom ? HM.wheel : paint, shade: N.shade, steel: M.steel, dark: M.dark });
  [-1, 1].forEach((s, side) => {
    const zc = zcs[side];
    add(cylZ(R * 0.52, tw * 0.78, 10), paint, rg, [tx0, R, zc], smooth);                    // sprocket hub
    add(cylZ(R * 0.22, tw * 0.9, 6), M.steel, rg, [tx0, R, zc], smooth);
    add(cylZ(R - band - 0.02, tw * 0.7, 14), custom ? HM.wheel : paint, rg, [tx1, R, zc], smooth);              // idler
    add(cylZ(R * 0.28, tw * 0.85, 8), N.shade, rg, [tx1, R, zc], smooth);
    for (let k = 1; k <= 3; k++) add(cylZ(0.075, tw * 0.5, 8), N.shade, rg, [tx0 + (span * k) / 4, 2 * R - band - 0.08, zc], smooth);   // return rollers
    proxy(new THREE.BoxGeometry(span + 2 * R, 2 * R, tw), 'track', rg, true).position.set((tx0 + tx1) / 2, R, zc);
  });

  // ---- hydropneumatic suspension: a housing between the tracks and stretching struts above them, visible when the
  // hull lifts or tilts over its running gear
  const struts = [];
  if (gear) {
    const hh = MD?.HULL ? Math.min(H - 0.35, 0.5) : H - 0.35;   // a model's own hull may have a low nose: keep the housing under it
    add(chamferBox(span - 0.2, hh, innerHalf * 2 - 0.08, 0.04), N.shade, gear, [(tx0 + tx1) / 2, 0.3 + hh / 2, 0]);
    const sg = new THREE.Group(); gear.add(sg);
    for (const sx of [-1, 1]) for (const fx of [-0.36, -0.06, 0.24]) {
      const x = (tx0 + tx1) / 2 + fx * span * 1.1, z = sx * (d.W / 2 - tw * 0.5);
      const g = new THREE.Group(); g.position.set(x, trackTop + 0.06, z); sg.add(g);
      const rod = new THREE.Mesh(cylY(0.05, 0.05, 1, 8).translate(0, 0.5, 0), M.steel), cyl = new THREE.Mesh(cylY(0.09, 0.09, 1, 8).translate(0, 0.5, 0), M.dark);
      for (const m of [rod, cyl]) { m.castShadow = true; g.add(m); }
      struts.push({ x, rod, cyl, g });
    }
  }
  // ---- turret (tank destroyers: fixed casemate with a small traversing gun mount)
  const casemate = d.turret === 'casemate';   // fixed superstructure: tank destroyers and most artillery
  const turret = new THREE.Group();
  turret.position.set(d.tx, H, 0);
  body.add(turret);
  const housing = casemate ? new THREE.Group() : turret;
  if (casemate) { housing.position.set(d.tx, H, 0); body.add(housing); }
  // oscillating turret: a low collar stays on the ring, the whole oscTop turret pivots with the gun on trunnions
  const osc = d.turret === 'osc', collar = osc ? d.th * 0.24 : 0;
  const pivot = osc ? new THREE.Group() : null, oscTop = osc ? new THREE.Group() : housing;
  if (osc) { turret.add(pivot); pivot.add(oscTop); }
  const poly = (MD?.BOTTOM || TURRETS[d.turret]).map(   // own models give their outline (a casemate model keeps turret 'casemate')
    ([x, z]) => [x * d.tl, z * d.tw]);
  const tShape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const front = Math.max(...poly.map((p) => p[0])), back = Math.min(...poly.map((p) => p[0]));
  // distance from the turret centre to its outline in direction a (ray vs. footprint polygon)
  const polyR = (a) => {
    const dx = Math.cos(a), dz = Math.sin(a);
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % poly.length], ex = x2 - x1, ez = z2 - z1;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (x1 * ez - z1 * ex) / den, u = (x1 * dz - z1 * dx) / den;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
    }
    return best === Infinity ? Math.min(d.tl, d.tw) / 2 : best;
  };
  // rounded turrets: profile of (relative radius, relative height) from the rim to the top centre
  const PROFILES = {
    dome: [[1, 0], [1, 0.18], [0.94, 0.42], [0.8, 0.66], [0.58, 0.86], [0.3, 0.98], [0, 1]],
    cast: [[1, 0], [1, 0.32], [0.96, 0.6], [0.86, 0.84], [0.64, 0.97], [0.32, 1], [0, 1]],
    round: [[1, 0], [1, 0.32], [0.96, 0.6], [0.86, 0.84], [0.64, 0.97], [0.32, 1], [0, 1]],
  };
  const PROF = PROFILES[d.turret];
  if (PROF) {
    const prof = PROF.slice().reverse().map(([r, h]) => new THREE.Vector2(r, h * d.th)).reverse();
    const lg = new THREE.LatheGeometry(prof.map((v) => new THREE.Vector2(Math.max(v.x, 1e-4), v.y)), d.turret === 'dome' ? 12 : 20);
    const p = lg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rn = Math.hypot(x, z), a = Math.atan2(z, x), R0 = polyR(a);
      p.setXYZ(i, Math.cos(a) * rn * R0, p.getY(i), Math.sin(a) * rn * R0);
    }
    add(lg, paint, oscTop, null, smooth);
    // turret ring following the footprint
    const ring = new THREE.LatheGeometry([new THREE.Vector2(1.03, 0), new THREE.Vector2(1.03, 0.07)], d.turret === 'dome' ? 12 : 20), rp = ring.attributes.position;
    for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), z = rp.getZ(i), rn = Math.hypot(x, z), a = Math.atan2(z, x), R0 = polyR(a); rp.setXYZ(i, Math.cos(a) * rn * R0, rp.getY(i), Math.sin(a) * rn * R0); }
    add(ring, N.shade, oscTop, [0, -0.005, 0], smooth);
  } else if (custom) {
    MD.turret({ add, smooth, M, HM, d, oscTop, housing, collar, markDecal: decal });
  } else {
    const tGeo = new THREE.ExtrudeGeometry(tShape, { depth: d.th - 0.08 - collar, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 6 });
    tGeo.rotateX(-Math.PI / 2); tGeo.translate(0, 0.04 + collar, 0);
    add(tGeo, paint, oscTop);
    if (osc) { // collar: a drum on the turret ring that the upper turret rocks on, trunnions either side
      const cr = Math.min(d.tl, d.tw) * 0.47;
      add(cylY(cr, cr + 0.05, collar + 0.04, 16), N.shade, housing, [0, collar / 2, 0], smooth);
      for (const sg of [-1, 1]) add(cylZ(0.17, 0.12, 10), N.shade, oscTop, [0, collar + 0.12, sg * (polyR(sg * Math.PI / 2) + 0.02)], smooth);
    } else add(cylY(Math.min(d.tl, d.tw) * 0.44, Math.min(d.tl, d.tw) * 0.46, 0.07, 12), N.shade, oscTop, [0, 0.03, 0], smooth);
    if (d.open) { // open-topped fighting compartment: dark well inside a thin rim, crew seat and shell racks visible
      const inset = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x * 0.86, -z * 0.86)))).rotateX(-Math.PI / 2);
      add(inset, M.dark, oscTop, [0, d.th + 0.005, 0], { lines: false });
      for (const sg of [-1, 1]) add(chamferBox(d.tl * 0.42, 0.22, 0.14, 0.02), N.shade, oscTop, [back * 0.4, d.th + 0.08, sg * d.tw * 0.36]);
    }
  }
  // team stripe around the turret ring (readable from every side)
  if (d.noTurret) {   // no turret to wrap: the stripe runs along the hull's upper sides and across the rear
    for (const sg of [-1, 1]) add(chamferBox(L * 0.55, 0.07, 0.03, 0.01), markMat, body, [-L * 0.12, H - 0.22, sg * (d.W / 2 + 0.06)]);
    add(chamferBox(0.03, 0.07, d.W * 0.7, 0.01), markMat, body, [-L / 2 - 0.04, H - 0.18, 0]);
  } else { const st = new THREE.LatheGeometry([new THREE.Vector2(1.015, 0), new THREE.Vector2(1.015, 0.06)], 20), sp = st.attributes.position;
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i), rn = Math.hypot(x, z), a = Math.atan2(z, x), R0 = polyR(a); sp.setXYZ(i, Math.cos(a) * rn * R0, sp.getY(i), Math.sin(a) * rn * R0); }
    add(st, markMat, osc ? housing : oscTop, [0, osc ? collar * 0.5 : 0.1, 0], smooth); }
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  const polyTop = custom ? MD.TOP.map(([x, z]) => [x * d.tl, z * d.tw]) : poly;   // sloped walls: plates lean in to the roof outline
  // noTurret: the gun goes straight through the hull (Udd), so there are no turret or mantlet plates to hit
  if (!d.noTurret) poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], at = polyTop[i], bt = polyTop[(i + 1) % poly.length];
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2;
    if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
    const len = Math.hypot(nx, nz);
    const zone = nx / len > 0.6 ? 'tfront' : nx / len < -0.6 ? 'trear' : 'tside';
    proxy(quad([a[0], 0, a[1]], [b[0], 0, b[1]], [bt[0], d.th, bt[1]], [at[0], d.th, at[1]]), zone, housing);
  });
  const roof = new THREE.ShapeGeometry(custom ? new THREE.Shape(polyTop.map(([x, z]) => new THREE.Vector2(x, -z))) : tShape).rotateX(-Math.PI / 2);
  roof.translate(0, d.th, 0);
  if (!d.noTurret) proxy(roof, 'troof', housing);
  if (casemate) turret.position.set(d.tx + front, H, 0);
  const tf = casemate ? 0 : front;
  const mant = osc ? oscTop : turret;        // the mantlet belongs to the moving top
  const gr = d.gunR * 1.25, gl = d.gunLen * 0.86;
  // chunky mantlet with a gun collar
  if (!custom) add(chamferBox(0.42, d.th * 0.74, Math.max(d.tw * 0.34, gr * 5.5), 0.07), paint, mant, [tf - 0.02, d.th * (d.gunH ?? 0.45), 0]);
  if (!custom) add(cylX(gr * 2.05, gr * 2.2, 0.26, 10), N.shade, mant, [tf + 0.24, d.th * (d.gunH ?? 0.45), 0], smooth);
  if (!custom) for (const sg of [-1, 1]) add(chamferBox(0.08, 0.08, 0.08, 0.015), M.steel, mant, [tf + 0.17, d.th * (d.gunH ?? 0.45) + sg * d.th * 0.24, sg * gr * 2.4]);
  if (!d.noTurret) proxy(new THREE.BoxGeometry(0.46, d.th * 0.66, d.tw * 0.28), 'mantlet', turret).position.set(tf - 0.13 + (d.gunX ?? 0.1), d.th * (d.gunH ?? 0.45), 0);
  // commander's cupola with an open hatch and vision blocks; loader's hatch; periscopes
  // roof height of the turret at (x, z): parts sit ON the surface (the dome curves down toward its edge)
  const profH = (rn) => { if (rn >= 1) return 0; for (let i = PROF.length - 1; i > 0; i--) { const [r0, h0] = PROF[i], [r1, h1] = PROF[i - 1]; if (rn <= r1) return d.th * (h0 + ((rn - r0) / (r1 - r0)) * (h1 - h0)); } return d.th; };
  const roofY = (x, z) => (PROF ? profH(Math.hypot(x, z) / polyR(Math.atan2(z, x))) : d.th);
  /** Base height for a part of radius r at (x, z): the lowest roof point under its footprint, so no edge floats. */
  const seat = (x, z, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => roofY(x + dx, z + dz))) - 0.015;
  // commander's cupola: drum standing on the roof, vision blocks, open hatch on a hinge
  if (!d.open && !custom) {
  const cupX = back * 0.32, cupZ = -d.tw * 0.18, cupR = 0.3, cupH = 0.24;
  const cupB = seat(cupX, cupZ, cupR), cupTop = roofY(cupX, cupZ) + cupH;
  add(cylY(cupR, cupR + 0.04, cupTop - cupB, 10), paint, oscTop, [cupX, (cupTop + cupB) / 2, cupZ], smooth);
  add(cylY(cupR + 0.05, cupR + 0.05, 0.05, 10), N.shade, oscTop, [cupX, cupTop - 0.02, cupZ], smooth);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.3; add(chamferBox(0.1, 0.09, 0.14, 0.02), M.dark, oscTop, [cupX + Math.cos(a) * (cupR + 0.01), cupTop - 0.11, cupZ + Math.sin(a) * (cupR + 0.01)]).rotation.y = -a; }
  const hinge = new THREE.Group(); hinge.position.set(cupX - cupR + 0.02, cupTop + 0.01, cupZ); hinge.rotation.z = 1.85; oscTop.add(hinge);
  add(cylY(cupR - 0.03, cupR - 0.03, 0.06, 10), N.shade, hinge, [cupR - 0.03, 0.03, 0], smooth);
  // loader's hatch and periscopes, seated on the roof
  { const hx = cupX + 0.2, hzz = d.tw * 0.2, hr = 0.24, hb = seat(hx, hzz, hr); add(cylY(hr, hr + 0.02, roofY(hx, hzz) + 0.07 - hb, 10), N.shade, oscTop, [hx, (roofY(hx, hzz) + 0.07 + hb) / 2, hzz], smooth); }
  for (const sg of [-1, 1]) { const px = front * 0.42, pz = sg * d.tw * 0.13, pb = seat(px, pz, 0.12); add(chamferBox(0.18, roofY(px, pz) + 0.12 - pb, 0.22, 0.025), M.dark, oscTop, [px, (roofY(px, pz) + 0.12 + pb) / 2, pz]); }
  // roof machine gun on a post planted in the roof
  const mgX = cupX + 0.36, mgZ = d.tw * 0.02, mgBase = seat(mgX, mgZ, 0.06);
  const mg = new THREE.Group(); mg.position.set(mgX, roofY(mgX, mgZ) + 0.3, mgZ); oscTop.add(mg);
  add(chamferBox(0.38, 0.12, 0.12, 0.025), M.dark, mg, [0.1, 0, 0]);
  add(cylX(0.035, 0.035, 0.62, 6), M.dark, mg, [0.58, 0.02, 0], smooth);
  add(chamferBox(0.08, mg.position.y - mgBase, 0.08, 0.015), M.dark, oscTop, [mgX, (mg.position.y + mgBase) / 2, mgZ]);
  }
  // handrail: follows the turret wall a hand's width out, on brackets that reach the surface
  if (!casemate && !custom) {
    const railY = d.th * 0.5, pts = [], wall = [];
    const wallAt = (a) => {                                          // turret surface point at height railY in direction a
      let lo = 0, hi = 1.05;
      if (PROF) for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; profH(m) >= railY ? (lo = m) : (hi = m); } else lo = 1;
      const r = lo * polyR(a);
      return new THREE.Vector3(Math.cos(a) * r, railY, Math.sin(a) * r);
    };
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI * 0.34 + (k / 8) * Math.PI * 1.32, w = wallAt(a), out = new THREE.Vector3(w.x, 0, w.z).normalize().multiplyScalar(0.1);
      wall.push(w); pts.push(w.clone().add(out));
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b) + 0.04;
      add(cylX(0.035, 0.035, len, 5), M.steel, oscTop, [mid.x, mid.y, mid.z], smooth).rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    }
    for (const k of [0, 2, 4, 6, 8]) { // brackets from the rail back into the wall
      const a = wall[k].clone().sub(new THREE.Vector3(wall[k].x, 0, wall[k].z).normalize().multiplyScalar(0.05)), b = pts[k], mid = a.clone().add(b).multiplyScalar(0.5);
      add(cylX(0.03, 0.03, a.distanceTo(b) + 0.03, 4), M.steel, oscTop, [mid.x, mid.y, mid.z], smooth).rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    }
  }
  // rear stowage basket (box-type turrets) or smoke dischargers
  if (!PROF && !casemate && !custom) for (const sg of [-1, 1]) {
    const rx = front - d.tl * 0.3, rz = sg * (polyR(sg * Math.PI / 2) + 0.07);
    add(chamferBox(0.5, 0.16, 0.16, 0.03), N.shade, oscTop, [rx, d.th * 0.72, rz]);
    for (let k = 0; k < 3; k++) { const tube = add(cylY(0.055, 0.055, 0.2, 8), M.dark, oscTop, [rx - 0.15 + k * 0.15, d.th * 0.72 + 0.14, rz + sg * 0.02], smooth); tube.rotation.set(sg * 0.35, 0, -0.35); }
  }
  if (custom) { /* bustle in the model's turret() */ } else if (d.turret !== 'dome' && d.turret !== 'round') {
    const bx = back - 0.3, bw = d.tw * 0.8;
    add(chamferBox(0.56, d.th * 0.42, bw, 0.03), N.shade, oscTop, [bx + 0.22, d.th * 0.3, 0]);
    for (const [y] of [[d.th * 0.55]]) add(chamferBox(0.06, 0.06, bw + 0.06, 0.015), M.steel, oscTop, [bx - 0.02, y, 0]);
  } else {
    add(chamferBox(0.36, d.th * 0.32, d.tw * 0.55, 0.03), N.shade, oscTop, [back - 0.05, d.th * 0.28, 0]);
  }
  if (osc) {
    const bl = Math.min(0.9, d.tl * 0.3), bx = back + bl / 2 + 0.05;
    add(chamferBox(bl, d.th * 0.2, d.tw * 0.62, 0.03), N.shade, oscTop, [bx, d.th + d.th * 0.1 - 0.02, 0]);
    add(chamferBox(bl * 0.6, 0.05, d.tw * 0.3, 0.015), M.dark, oscTop, [bx, d.th + d.th * 0.2, 0]);
  }
  if (spec.reward) addDragon(add, M, oscTop, [-d.tl * 0.16, d.th + 0.02, d.tw * 0.04], 1.3);
  // ---- artillery fittings: recoil spade, ammunition, autoloader drum
  if (d.spg && !custom) {
    // folded recoil spade on the hull rear (digs in when firing on real guns)
    const sw = d.W * 0.62;
    const spade = add(chamferBox(0.12, 0.75, sw, 0.03), N.shade, body, [-L / 2 - 0.12, H * 0.62, 0]);
    spade.rotation.z = -0.35;
    for (const sg of [-1, 1]) add(chamferBox(0.6, 0.1, 0.1, 0.02), M.steel, body, [-L / 2 + 0.12, H * 0.5, sg * sw * 0.42]);
    for (let k = 0; k < 5; k++) add(chamferBox(0.06, 0.6, 0.04, 0.01), M.dark, body, [-L / 2 - 0.2 + k * 0.004, H * 0.62, -sw / 2 + 0.15 + k * (sw - 0.3) / 4]).rotation.z = -0.35;
    if (d.spg === 'france') {
      // three-shell autoloader drum across the bustle, shell bases showing at the end
      const dx = back + 0.42, dy = d.th * 0.62;
      add(cylZ(0.42, d.tw * 0.7, 12), N.shade, oscTop, [dx, dy, 0], smooth);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; add(cylZ(0.11, 0.06, 10), M.steel, oscTop, [dx + Math.cos(a) * 0.22, dy + Math.sin(a) * 0.22, d.tw * 0.35 + 0.02], smooth); }
      add(chamferBox(0.5, 0.06, d.tw * 0.5, 0.015), M.dark, oscTop, [front * 0.3, d.th + 0.03, 0]);
    } else if (!d.open) {
      // closed casemate: ammunition lockers on the engine deck
      for (const sg of [-1, 1]) add(chamferBox(0.9, 0.34, 0.6, 0.03), N.shade, body, [-L * 0.3, H + 0.17, sg * d.W * 0.27]);
    } else {
      // shells racked upright along the open compartment walls
      const n = d.spg === 'usa' ? 4 : 6, sx = back * 0.1;
      for (let k = 0; k < n; k++) for (const sg of [-1, 1]) {
        const z = sg * d.tw * 0.33, x = sx + (k - (n - 1) / 2) * (d.spg === 'usa' ? 0.38 : 0.26);
        add(cylY(d.spg === 'usa' ? 0.12 : 0.08, d.spg === 'usa' ? 0.12 : 0.08, d.spg === 'usa' ? 0.5 : 0.38, 8), M.steel, oscTop, [x, d.th - 0.1, z], smooth);
      }
    }
  }
  // ---- Swedish fittings: the light tank's magazine bustle, the tank destroyer's dozer blade and ribbed glacis
  if (spec.nation === 'sweden') {
    if (spec.cls === 'light') {
      const bl = d.tl * 0.34, bx = back + bl * 0.42;
      add(chamferBox(bl, d.th * 0.5, d.tw * 0.66, 0.04), N.shade, oscTop, [bx, d.th * 0.52, 0]);
      for (let k = 0; k < 5; k++) add(cylZ(0.07, d.tw * 0.68, 8), M.steel, oscTop, [bx - bl * 0.36 + k * bl * 0.18, d.th * 0.52, 0], smooth);   // shell bases in the magazine
    }
    if (d.blade) {
      const bw = d.W * 0.9, bladeX = L / 2 + 0.12;
      const bladeM = add(chamferBox(0.12, 0.55, bw, 0.03), N.shade, body, [bladeX, noseY - 0.18, 0]); bladeM.rotation.z = 0.25;
      for (const sg of [-1, 1]) add(chamferBox(0.6, 0.08, 0.08, 0.015), M.steel, body, [bladeX - 0.3, noseY - 0.1, sg * bw * 0.35]);
      // raised ribs across the thin, steep glacis (they make it read as one long sloped plate)
      for (let k = 0; k < 4; k++) { const rb = add(chamferBox(0.08, 0.05, hz * 1.7, 0.012), N.shade, body, onGlacis(0.18 + k * 0.2, 0, 0.02)); rb.rotation.z = -glacisA; }
    }
  }
  // antenna with a base
  if (!custom) { const ax = back * 0.62, az = d.tw * 0.24, ab = seat(ax, az, 0.08), at = roofY(ax, az) + 0.1;
    add(cylY(0.07, 0.09, at - ab, 6), M.dark, oscTop, [ax, (at + ab) / 2, az], smooth);
    add(cylY(0.016, 0.024, 2.0, 4), M.dark, oscTop, [ax, at + 1.0, az], smooth); }

  // ---- gun: elevation pivot -> recoiling barrel (faceted tubes, evacuator, nation muzzle brake)
  // oscillating turrets pivot near the middle of the turret: the barrel starts further forward of its pivot
  const gun = new THREE.Group();
  const trunX = osc ? front * 0.1 : tf + (d.gunX ?? 0.1),   // gunX/gunH: a model can seat its trunnions elsewhere
    trunY = osc ? collar + 0.12 : d.th * (d.gunH ?? 0.45), bo = osc ? tf + 0.1 - trunX : 0;
  gun.position.set(trunX, trunY, 0);
  turret.add(gun);
  if (osc) { pivot.position.set(trunX, trunY, 0); oscTop.position.set(-trunX, -trunY, 0); }
  const barrel = new THREE.Group();
  gun.add(barrel);
  const muzzles = [];
  const W = spec.weapon || {};
  if (W.type === 'autocannon') {
    // twin autocannons: slim tubes with perforated muzzle brakes, fed from the bustle magazine
    const own = custom && MD.autocannon;   // a model can draw its own guns (and their mantlet) and set their spacing
    const n = W.barrels || 1, gz = n > 1 ? (own && MD.TWIN_GAP) || gr * 3.2 : 0, ay = (d.th * (d.gunH ?? 0.45)) - trunY;
    if (own) {
      MD.gun({ add, smooth, M, HM, d, turret, mant, gun, barrel, gr, gl, tf, bo, trunX, ay, gz });
      for (let i = 0; i < n; i++) {
        const z = n > 1 ? (i ? 1 : -1) * gz : 0;
        const mx = MD.autocannon({ add, smooth, M, HM, d, barrel, gr, gl, bo, trunX, ay, z });
        const mz = new THREE.Object3D(); mz.position.set(mx, ay, z); barrel.add(mz); muzzles.push(mz);
      }
    } else {
    for (let i = 0; i < n; i++) {
      const z = n > 1 ? (i ? 1 : -1) * gz : 0;
      add(cylX(gr * 1.6, gr * 1.8, gl * 0.22, 8), N.shade, barrel, [bo + gl * 0.11, ay, z], smooth);
      add(cylX(gr * 0.95, gr * 1.05, gl * 0.82, 8), paint, barrel, [bo + gl * 0.58, ay, z], smooth);
      add(cylX(gr * 1.45, gr * 1.45, gl * 0.12, 8), M.dark, barrel, [bo + gl * 0.94, ay, z], smooth);
      for (let k = 0; k < 3; k++) add(cylX(gr * 1.6, gr * 1.6, 0.03, 8), N.shade, barrel, [bo + gl * 0.9 + k * gl * 0.04, ay, z], smooth);
      const mz = new THREE.Object3D(); mz.position.set(bo + gl + 0.05, ay, z); barrel.add(mz); muzzles.push(mz);
    }
    add(chamferBox(0.3, gr * 3, gz * 2 + gr * 3, 0.02), N.shade, barrel, [bo + 0.08, ay, 0]);   // cradle joining the guns
    }
  } else if (custom) {
    const ay0 = (d.th * (d.gunH ?? 0.45)) - trunY;
    const mx = MD.gun({ add, smooth, M, HM, d, turret, mant, gun, barrel, gr, gl, tf, bo, trunX, ay: ay0 });
    const muzzle = new THREE.Object3D(); muzzle.position.set(mx ?? gl + 0.1, ay0, 0); barrel.add(muzzle); muzzles.push(muzzle);
  } else {
  add(cylX(gr * 1.35, gr * 1.45, gl * 0.3, 10), paint, barrel, [bo + gl * 0.15, (d.th * (d.gunH ?? 0.45)) - trunY, 0], smooth);
  const ay0 = (d.th * (d.gunH ?? 0.45)) - trunY;
  add(cylX(gr * 1.12, gr * 1.22, gl * 0.66, 10), paint, barrel, [bo + gl * 0.63, ay0, 0], smooth);
  add(cylX(gr * 1.7, gr * 1.7, gl * 0.1, 10), N.shade, barrel, [bo + gl * 0.5, ay0, 0], smooth);         // bore evacuator
  for (const xx of [gl * 0.44, gl * 0.56]) add(cylX(gr * 1.78, gr * 1.78, 0.04, 10), paint, barrel, [bo + xx, ay0, 0], smooth);
  if (spec.nation === 'usa' || d.turret === 'wedge' || (spec.nation === 'sweden' && spec.cls !== 'light')) {
    add(cylX(gr * 1.4, gr * 1.4, gl * 0.06, 10), N.shade, barrel, [bo + gl * 0.97, ay0, 0], smooth);
  } else if (spec.nation === 'germany') { // double-baffle brake
    add(chamferBox(gr * 2.2, gr * 2.4, gr * 3.4, 0.02), N.shade, barrel, [bo + gl - gr * 2.2, ay0, 0]);
    add(chamferBox(gr * 2.2, gr * 2.4, gr * 3.4, 0.02), N.shade, barrel, [bo + gl - gr * 0.3, ay0, 0]);
    add(cylX(gr * 1.1, gr * 1.1, gr * 1.6, 8), paint, barrel, [bo + gl - gr * 1.25, ay0, 0], smooth);
  } else { // slotted block brake
    add(chamferBox(gr * 3.6, gr * 2.5, gr * 2.7, 0.025), N.shade, barrel, [bo + gl - gr * 1.0, ay0, 0]);
    for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) add(chamferBox(gr * 0.45, gr * 1.6, 0.02, 0.005), M.dark, barrel, [bo + gl - gr * 2.2 + k * gr * 0.9, ay0, sg * gr * 1.36]);
  }
  add(cylX(gr * 0.75, gr * 0.75, 0.02, 10), M.dark, barrel, [bo + gl + 0.005, ay0, 0], smooth);   // bore
  if (d.spg) {   // howitzer cradle: recoil and recuperator cylinders over and under the tube
    for (const yy of [gr * 1.9, -gr * 1.8]) add(cylX(gr * 0.6, gr * 0.6, gl * 0.36, 8), N.shade, barrel, [bo + gl * 0.2, ay0 + yy, 0], smooth);
    add(chamferBox(gl * 0.12, gr * 4.4, gr * 3.4, 0.02), N.shade, barrel, [bo + gl * 0.06, ay0, 0]);
  }
  if (d.spg === 'usa' || d.spg === 'germany') { // gun shield on the mount
    add(chamferBox(0.1, d.th * 1.1, d.tw * 0.7, 0.02), paint, turret, [tf - 0.05, d.th * 0.5, 0]);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(bo + gl + 0.05, ay0, 0);
  barrel.add(muzzle);
  muzzles.push(muzzle);
  }

  // soft contact shadow so the tank sits on the ground
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.25, d.W * 1.35).rotateX(-Math.PI / 2), contactShadowMat());
  blob.position.y = 0.06;
  blob.renderOrder = 2;
  root.add(blob);

  // fewer draw calls: merge the static parts of each moving group by material
  const merged = [...mergeGroup(barrel, [], H + d.th * (d.gunH ?? 0.45)), ...(custom ? mergeGroup(gun, [barrel], H + d.th * (d.gunH ?? 0.45)) : []), ...(osc ? mergeGroup(pivot, [], H) : []), ...mergeGroup(turret, [gun, pivot].filter(Boolean), H), ...mergeGroup(body, [turret], 0)];
  if (gear) merged.push(...mergeGroup(gear, struts.length ? [struts[0].g.parent] : [], 0));
  if (casemate) merged.push(...mergeGroup(housing, [], H));
  const trackMeshes = runGear.links;
  return { root, body, gear: gear || body, struts, deckY: deck, turret, gun, barrel, muzzle: muzzles[0], muzzles, osc: pivot, proxies, visuals: merged, runGear, trackMeshes, wheels, paint, trackEnds: [tx0, tx1, R] };
}

const KEEP_ATTRS = ['position', 'normal', 'uv', 'faceUv', 'faceSize'];
function mergeGroup(group, keep, yOff = 0) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), victims = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.zone || o.material === contactShadowMat()) return;
    for (let p = o.parent; p && p !== group; p = p.parent) if (keep.includes(p)) return;
    if (o.parent !== group && keep.includes(o)) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!KEEP_ATTRS.includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.faceUv) { g.setAttribute('faceUv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('faceSize', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    // gentle contact darkening toward the ground (paper models in a diorama)
    const p = g.attributes.position, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = 0.8 + 0.2 * Math.min(1, Math.max(0, (p.getY(i) + yOff - 0.1) / 0.9)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    victims.push(o);
  });
  victims.forEach((o) => { o.parent?.remove(o); o.geometry.dispose(); });
  const out = [];
  for (const [mat, geos] of buckets) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = mesh.receiveShadow = !mat.transparent;
    group.add(mesh);
    out.push(mesh);
    geos.forEach((g) => g.dispose());
  }
  return out;
}

/** A tank's model on its own (no simulation), for the menu's hangar view. */
export function previewModel(key, team = 0) { return buildModel(SPECS[key], team); }

// ---------------------------------------------------------------- vehicle simulation
const G = 9.81;
// hull suspension (per unit mass): ~1.4 Hz natural frequency and ~45% of critical damping, like torsion bars with
// dampers on the front and rear wheels. Preloaded to carry the hull's weight at rest; it can push but never pull.
// engine power to weight (hp per tonne, like real tanks of each class); about 65% of it reaches the tracks
const POWER = { light: 24, medium: 19, heavy: 14, td: 17, spg: 16 }, DRIVE_EFF = 0.65;
const SUS_K = 80, SUS_C = 8, SUS_DROOP = 0.2, SUS_BUMP = 0.2;   // droop: hull rise before the wheels leave the ground; bump: travel to the stops
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GROUND = { 0: [1, 1], 4: [1, 1], 1: [0.62, 0.7], 2: [0.45, 0.55], 3: [0.85, 0.9], 5: [1.08, 1.05] }; // [speed factor, traction]
const ICE = [0.92, 0.42]; // frozen river: fast but slippery
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
const TRAVEL_UP = 0.2, TRAVEL_DOWN = 0.14;      // road wheel travel (m), see RunningGear

/** Repair kit cooldown (s). */
export const KIT_COOLDOWN = 30;

export class Vehicle {
  constructor(game, specKey, { x, z, heading = 0, team, name }) {
    this.game = game;
    this.world = game.world;
    this.key = specKey;
    this.spec = SPECS[specKey];
    this.team = team ?? this.spec.team;
    this.name = name || this.spec.name;
    const m = buildModel(this.spec, this.team === (game.myTeam ?? 0) ? 0 : 1, game.world.theme);   // your team wears the ally marking
    Object.assign(this, m);
    this.proxies.forEach((p) => (p.userData.vehicle = this));
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(x, this.world.heightAt(x, z), z);
    this.heading = heading;
    this.vL = 0; this.vR = 0; this.vSide = 0; this.trackSlip = 0; this.speed = 0; this.yawRate = 0;
    this.pitch = 0; this.roll = 0; this.pitchV = 0; this.rollV = 0; this.prevSpeed = 0;
    this.vy = 0; this.riseF = 0; this.air = false; this.airT = 0; this.flip = null;   // jumps and roll-overs
    this.turretYaw = 0; this.gunPitch = 0; this.turretRate = 0;
    this.hp = this.spec.hp;
    this.stats = { damage: 0, kills: 0, blocked: 0, hits: 0, shots: 0, received: 0 };
    this.lastFire = -99;
    this.tracksBroken = [false, false];
    this.trackRepairAt = 0;
    this.kitReadyAt = 0;
    this.spottedBy = [0, 0]; // time until which each team sees this vehicle
    this.alive = true;
    this.reloadLeft = 0; this.spare = 0;
    // weapon cycle (see nations.js applyWeapon): every tank starts the battle with a full magazine
    this.weapon = this.spec.weapon || { type: 'cannon', mag: 1, reload: this.spec.reload };
    this.magLeft = this.weapon.mag;
    this.magAmmo = 'AP';               // the round type loaded in the magazine (selection changes the next load)
    this.magReloading = false;
    this.reloadTotal = this.spec.reload; // length of the current wait, for reload rings
    this.barrelIdx = 0;
    this.dispersion = this.spec.disp * 2;
    this.ammo = 'AP';
    this.input = { throttle: 0, steer: 0, aim: null };
    this.radius = this.spec.dims.L * 0.46;
    this.cls = this.spec.cls;
    this.mass = this.spec.mass || 50;
    this.spLeft = this.spec.ammo.SP?.count || 0;
    this.shellsLeft = this.spec.arty ? this.spec.arty.shells : Infinity;   // artillery carries a limited load
    this.climb = 0.95 + 0.6 * (this.mass / 70);              // tallest obstacle the tank can crawl over (m)
    this.diag = Math.hypot(this.spec.dims.L / 2, this.spec.dims.W / 2);
    this.recoil = 9;
    this.trackPhase = [0, 0];
    this.markDist = [0, 0];
    // hydropneumatic suspension: k = deploy progress 0..1, posture = hull pitch it adds (rad, + nose up)
    this.hydro = this.spec.hydro ? { want: false, k: 0, posture: 0, state: 'off', busy: false } : null;
    this.update(0.001);
  }

  get center() { return tmpV.set(this.pos.x, this.pos.y + this.spec.dims.H * 0.75, this.pos.z).clone(); }
  forward(out = new THREE.Vector3()) { return out.set(Math.cos(this.heading), 0, -Math.sin(this.heading)); }
  right(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  update(dt) {
    const s = this.spec, w = this.world, d = s.dims;
    const fwd = this.forward(), rgt = this.right();
    const gk = w.groundAt(this.pos.x, this.pos.z), gt = gk === 2 && w.theme?.water === 'ice' ? ICE : GROUND[gk] || GROUND[0];
    let { throttle: th, steer } = this.alive && !this.flip ? this.input : { throttle: 0, steer: 0 };
    const air = this.air;                                       // airborne: no traction, no steering
    // car-like reverse: backing up while steering left swings the tank toward its left
    if (this.input.carReverse && (th < 0 || (th === 0 && this.speed < -1))) steer = -steer;
    const immobile = this.tracksBroken[0] || this.tracksBroken[1];
    if (immobile) { th = 0; steer = 0; if (this.game.time >= this.trackRepairAt) this.repairTracks(); }
    // hull-fixed gun: with no steering input the hull turns onto the aim point (proportional, so it settles)
    const hy = this.hydro, H = s.hydro, siegeK = hy && H.mode === 'siege' ? hy.k : 0;
    if (s.fixedGun && this.alive && this.input.aim && Math.abs(steer) < 0.05 && this.hullYawErr !== undefined) {
      const ymax = s.yaw * (1 + (H.siegeYaw - 1) * siegeK);
      steer = Math.abs(this.hullYawErr) < 0.0015 ? 0 : Math.max(-1, Math.min(1, (-this.hullYawErr * 3.2) / ymax));
    }
    if (hy?.busy && H.mode === 'siege') { th = 0; steer = 0; }   // changing mode: the vehicle is locked in place

    // --- forward speed has inertia (engine, brakes, slope, ground)
    // ground under each end of both tracks, including low rocks the tracks ride up on
    let bump = 0;
    const samp = (u, v) => {
      const x = this.pos.x + fwd.x * u + rgt.x * v, z = this.pos.z + fwd.z * u + rgt.z * v;
      const b = w.bumpAt(x, z, this.climb);
      if (b > bump) bump = b;
      return w.heightAt(x, z) + b;
    };
    const L2 = d.L * 0.45, W2 = d.W * 0.42;
    const fl = samp(L2, -W2), fr = samp(L2, W2), bl = samp(-L2, -W2), br = samp(-L2, W2), ml = samp(0, -W2), mr = samp(0, W2);
    const hf = (fl + fr) / 2, hb = (bl + br) / 2, hl = (fl + ml + bl) / 3, hr = (fr + mr + br) / 3;
    const belly = w.bumpAt(this.pos.x, this.pos.z, this.climb) - 0.45; // rock caught between the tracks scrapes the hull
    if (belly > 0 && belly + 0.45 > bump) bump = belly + 0.45;
    const slopeSin = (hf - hb) / (d.L * 0.9), sideSin = (hl - hr) / (d.W * 0.9);
    const wMob = this.game?.weatherMobility ?? 1;                // a blizzard: everyone drives slower
    const mobK = (siegeK ? 1 + (H.siegeSpeed - 1) * siegeK : 1) * wMob;   // siege mode: crawling speed only
    let want = th > 0 ? th * s.maxF * mobK * gt[0] : th * s.maxR * mobK * gt[0];
    if (air) want = this.speed;                                 // tracks spin in the air: speed is just carried
    want *= 1 - 0.3 * Math.abs(steer);                         // turning bleeds speed
    const speeding = Math.abs(want) > Math.abs(this.speed) && Math.sign(want || 1) === Math.sign(this.speed || want || 1);
    const grip = air ? 0 : Math.min(1, this.load ?? 1);         // a hull gone light over a crest has less grip
    // pulling force (per kg): the engine's power (P = F·v) at speed, in low gear the tracks' grip (~0.7 g: a real
    // tank climbs ~30°, slowly). The class's acceleration (s.accel) caps the net gain, on top of holding the slope
    const pw = ((s.power || POWER[s.cls] || 18) * 745.7 * DRIVE_EFF) / 1000 * mobK;     // W per kg at the tracks
    const uphill = Math.max(0, G * slopeSin * Math.sign(want || this.speed || 1));
    const pullA = Math.min(0.7 * G * gt[1], pw / Math.max(1, Math.abs(this.speed)), s.accel * gt[1] * wMob + uphill);
    const rate = (speeding ? pullA : 8 * gt[1]) * dt * (air ? 1 : 0.25 + 0.75 * grip);
    // wheelspin: pulling away hard on loose or slippery ground the tracks run faster than the tank moves
    const pull = speeding && !air ? Math.min(6, Math.abs(want - this.speed)) * Math.sign(want) : 0;
    // in the air the unloaded tracks run free: they spin up to what the throttle asks (and scrub it off on landing)
    const free = air ? (th ? th * (th > 0 ? s.maxF : s.maxR) * mobK - this.speed : 0) : pull * Math.max(0, 1.05 - gt[1]) * 1.6;
    this.trackSlip += (free - this.trackSlip) * Math.min(1, dt * (air ? 2.5 : 6));
    this.speed += Math.max(-rate, Math.min(rate, want - this.speed));
    // canyon cliffs (over ~45 deg): the tracks can't climb them, the tank stalls and slides back
    // (Paradise Island is harder still: tracks give up at ~30 deg, so its mountains are only climbed on their ramps)
    const stall = w.island ? 0.5 : 0.7;
    if ((w.canyon || w.sakura || w.island) && !air && Math.abs(slopeSin) > stall && this.speed * slopeSin > 0) { this.speed *= Math.exp(-dt * 9); this.speed -= Math.sign(slopeSin) * 1.5 * dt; }
    const gAlong = -G * slopeSin;                               // gravity along the slope, in full: climbs cost the engine real power
    if (!air && (Math.abs(gAlong) > 0.6 || Math.abs(this.speed) > 0.2)) this.speed += gAlong * dt;
    if (this.flip) this.speed *= Math.exp(-dt * 3);             // on its side or roof: scrapes to a stop
    // crawling over rocks: the hull's weight grinds on them; lighter tanks get bounced around more
    if (bump > 0.05) {
      this.speed *= Math.exp(-dt * (0.5 + 1.6 * bump) * (0.7 + 0.3 * this.mass / 60));
      if (bump > this.lastBump + 0.04 && Math.abs(this.speed) > 1.5) this.pitchV += (Math.random() - 0.5) * Math.abs(this.speed) * 0.05 * (50 / this.mass);
    }
    this.lastBump = bump;

    // --- steering: direct and linear; turns only while the key is held
    const yawMax = s.yaw * gt[1] * (Math.abs(this.speed) > 2 ? 0.85 : 1) * (siegeK ? 1 + (H.siegeYaw - 1) * siegeK : 1);
    const yawTarget = air || this.flip ? 0 : steer * yawMax;
    this.yawRate += (yawTarget - this.yawRate) * Math.min(1, dt * 12);
    if (!steer && Math.abs(this.yawRate) < 0.02) this.yawRate = 0;
    this.heading -= this.yawRate * dt;
    // track speeds (for animation, sound and marks)
    const half = (d.W * 0.85) / 2;
    this.vL = this.speed + this.yawRate * half;
    this.vR = this.speed - this.yawRate * half;
    // side slip on steep cross-slopes
    if (Math.abs(sideSin) > 0.42) this.vSide += G * sideSin * 0.45 * dt;
    // tracks skid sideways in a fast turn: the hull drifts toward the outside of the turn, more on slippery ground
    // (ice, mud, sand), and the tracks' lateral grip pulls it back in line
    if (!air) this.vSide += -this.speed * this.yawRate * (0.05 + 0.3 * Math.max(0, 1.05 - gt[1])) * dt;
    this.vSide *= Math.exp(-(1.2 + 2.6 * gt[1]) * dt);

    const nx = this.pos.x + fwd.x * this.speed * dt + rgt.x * this.vSide * dt;
    const nz = this.pos.z + fwd.z * this.speed * dt + rgt.z * this.vSide * dt;
    this.pos.x = nx; this.pos.z = nz;
    this.collide(dt);
    const lim = MAP / 2 - 12;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));

    // --- vertical motion: the hull rides on its suspension (spring + damper, preloaded for its weight) and gravity
    // (9.81 m/s²) pulls it down. Over a crest the wheels drop and the hull goes light; a fast enough tank leaves the
    // ground and flies until it lands, where the suspension compresses (and can bottom out on its stops).
    const ground = Math.max((hf + hb) / 2, (ml + mr) / 2 - 0.1, w.heightAt(this.pos.x, this.pos.z) + belly);
    // terrain under the whole hull (front, middle, back; rocks excluded): its climb rate is what launches the tank
    const gT = (w.heightAt(this.pos.x + fwd.x * L2, this.pos.z + fwd.z * L2) + w.heightAt(this.pos.x, this.pos.z) + w.heightAt(this.pos.x - fwd.x * L2, this.pos.z - fwd.z * L2)) / 3;
    const rise = dt > 0 && this.lastGT !== undefined ? (gT - this.lastGT) / dt : 0;
    this.lastGT = gT;
    this.riseF += (Math.max(-40, Math.min(40, rise)) - this.riseF) * Math.min(1, dt * 16);   // terrain climb rate under the hull (rocks excluded)
    const a = dt > 0 ? (this.speed - this.prevSpeed) / dt : 0;
    this.prevSpeed = this.speed;
    const pT = Math.atan2(hf - hb, d.L * 0.9) + Math.max(-0.05, Math.min(0.05, a * 0.006));
    const rT = Math.atan2(hl - hr, d.W * 0.9) + Math.max(-0.03, Math.min(0.03, this.yawRate * this.speed * 0.004));
    if (this.flip) this.updateFlip(dt, ground, pT, rT);
    else {
      // the ground the suspension stands on: a rock or a step rises no faster than the track can wrap over it and
      // lift the hull (about the driving speed up a 50° face), so the springs don't fire the hull off a boulder;
      // where the ground falls away there's no such limit (the hull falls under gravity)
      const gPrev = this.gRef, lift = (Math.abs(this.speed) * 1.2 + 0.6) * dt;
      this.gRef = gPrev === undefined || ground < gPrev || ground - gPrev > 3 ? ground : Math.min(ground, gPrev + lift);   // (> 3 m: placed or righted)
      const gap = this.pos.y - this.gRef;                         // + hull above its rest height over this ground
      // how fast that ground moves up under the hull: the damper works against it
      const gr = dt > 0 && gPrev !== undefined ? (this.gRef - gPrev) / dt : 0;
      this.groundV = (this.groundV || 0) + (Math.max(-20, Math.min(20, gr)) - (this.groundV || 0)) * Math.min(1, dt * 20);
      if (gap < SUS_DROOP) {                                      // wheels on the ground: the suspension carries the hull
        if (this.air) this.land(this.groundV - this.vy, pT, rT);
        const acc = Math.max(0, G - SUS_K * gap + SUS_C * (this.groundV - this.vy));   // spring + damper, push only
        this.load = acc / G;
        this.vy += (acc - G) * dt;
      } else {                                                    // wheels off the ground: free flight
        this.load = 0;
        this.vy -= G * dt;
        if (!this.air) {
          // takeoff: the suspension can't hand the hull all of its spin; most of the nose-dip over a crest is lost
          this.air = true; this.airT = 0;
          this.pitchV = Math.max(-1.1, Math.min(1.1, this.pitchV * 0.75));
          this.rollV = Math.max(-1.6, Math.min(1.6, this.rollV));
        }
      }
      this.pos.y += this.vy * dt;
      if (this.pos.y < this.gRef - SUS_BUMP) {                   // bottomed out on the bump stops: a hard, dead stop
        const impact = this.groundV - this.vy;
        this.pos.y = this.gRef - SUS_BUMP;
        if (impact > 0) { this.vy = this.groundV; if (impact > 3) this.game.onLand?.(this, impact); }
      }
      if (this.air) this.airT += dt;
      if (!this.air) {                                            // suspension: hull follows the ground's slope
        this.pitchV += ((pT - this.pitch) * 70 - this.pitchV * 10) * dt;
        this.rollV += ((rT - this.roll) * 80 - this.rollV * 11) * dt;
      } else {
        // in the air nothing turns the hull: it keeps the spin it took off with
      }
      this.pitch += this.pitchV * dt;
      this.roll += this.rollV * dt;
    }
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.roll, this.heading, this.pitch, 'YZX');
    this.root.updateMatrixWorld(true);

    // --- turret and gun follow the aim point at limited speed
    if (this.alive && this.input.aim) this.aimAt(this.input.aim, dt);
    if (hy) this.updateHydro(dt);
    if (this.rock) this.updateRecoil(dt);
    this.turret.rotation.y = this.turretYaw;
    this.gun.rotation.z = this.gunPitch;

    // --- dispersion: blooms with movement/turret rotation, shrinks while holding still
    // plus a moving-fire penalty that grows with the gun (s.moveDisp, from its damage): small guns stay usable on the
    // move, big ones scatter; zero when the hull is still, so standing accuracy is unchanged
    const moving = Math.min(1.1, Math.abs(this.speed) / 11) + Math.min(0.6, Math.abs(this.yawRate) * 0.8);
    const sk = hy && H.mode === 'siege' && hy.k === 1 && hy.want;            // full siege mode: steadier gun
    const disp0 = s.disp * (sk ? H.siegeDisp : 1), aimT = s.aimTime * (sk ? H.siegeAim : 1);
    const target = disp0 * (1 + (s.bloom || 1) * (0.11 * Math.abs(this.speed) + 1.1 * (Math.abs(this.turretRate) + Math.abs(hy?.rate || 0)) + 0.6 * Math.abs(this.yawRate))) + (s.moveDisp || 0) * moving;
    if (target > this.dispersion) this.dispersion += (target - this.dispersion) * Math.min(1, dt * 10);
    else this.dispersion += (target - this.dispersion) * (1 - Math.exp((-dt * 2.3) / aimT));
    this.spare = 0;
    if (this.reloadLeft > 0) {
      const r = this.reloadLeft - dt;
      this.reloadLeft = Math.max(0, r);
      this.spare = r < 0 ? -r : 0;            // part of this frame already past the reload: keeps the rate of fire exact
      if (this.reloadLeft === 0 && this.magReloading) this.loadMag();
    }
    if (this.osc) this.osc.rotation.z = Math.max(this.spec.elev[0], Math.min(0.2, this.gunPitch));   // oscillating turret tilts with the gun

    // --- running gear: links, road wheels on their suspension, sprockets
    this.updateGear(dt);
    this.recoil += dt;
    const rec = this.weapon.type === 'autocannon' ? 0.1 : 0.6;
    const k = this.recoil < 0.03 ? this.recoil / 0.03 : Math.max(0, 1 - (this.recoil - 0.03) / rec) ** 2;
    this.barrel.position.x = -0.5 * k * (this.spec.blast || 1);
  }

  /**
   * Private battle, on a player's screen: another tank's pose comes from the host (pos, heading, pitch, roll,
   * turretYaw, gunPitch, speed, yawRate already set, smoothed): no physics here, only what the model shows.
   */
  netPose(dt) {
    const half = (this.spec.dims.W * 0.85) / 2;
    this.vL = this.speed + this.yawRate * half;
    this.vR = this.speed - this.yawRate * half;
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.roll, this.heading, this.pitch, 'YZX');
    this.root.updateMatrixWorld(true);
    if (this.hydro) this.updateHydro(0);          // hull posture and struts at the host's deploy state and tilt (dt 0: nothing moves)
    if (this.rock) this.updateRecoil(dt);
    this.turret.rotation.y = this.turretYaw;
    this.gun.rotation.z = this.gunPitch;
    if (this.osc) this.osc.rotation.z = Math.max(this.spec.elev[0], Math.min(0.2, this.gunPitch));
    this.updateGear(dt);
    this.recoil += dt;
    const rec = this.weapon.type === 'autocannon' ? 0.1 : 0.6;
    const k = this.recoil < 0.03 ? this.recoil / 0.03 : Math.max(0, 1 - (this.recoil - 0.03) / rec) ** 2;
    this.barrel.position.x = -0.5 * k * (this.spec.blast || 1);
  }

  /**
   * Running gear: each road wheel rides up over the ground under it (or hangs down where the ground falls away, and
   * in the air), the links run round at the track's speed (plus any wheelspin), the sprockets turn. Only tanks near
   * the camera move it (the rest keep their last pose); the track marks are counted for all.
   */
  updateGear(dt) {
    const slip = this.trackSlip || 0, run = [(this.vL + slip) * dt, (this.vR + slip) * dt];
    this.markDist[0] += Math.abs(this.vL * dt); this.markDist[1] += Math.abs(this.vR * dt);
    const G = this.runGear, cam = this.game.camera?.position;
    if (!G || dt <= 0) return;
    if (!this.root.visible || (cam && (cam.x - this.pos.x) ** 2 + (cam.z - this.pos.z) ** 2 > 170 * 170)) { G.phase[0] -= run[0]; G.phase[1] -= run[1]; return; }
    const par = (this.gear || this.body), M = par.matrixWorld, w = this.world, k = Math.min(1, dt * 22);
    for (let side = 0; side < 2; side++) {
      const dy = G.dy[side];
      for (let i = 0; i < G.nW; i++) {
        // each wheel reaches for the ground under it: in the air (or over a dip) it hangs at full droop
        tmpV.set(G.wheelX[i], 0, G.zc[side]).applyMatrix4(M);         // where the wheel's track would touch at rest
        const target = Math.max(-TRAVEL_DOWN, Math.min(TRAVEL_UP, w.heightAt(tmpV.x, tmpV.z) - tmpV.y));
        dy[i] += (target - dy[i]) * k;
      }
    }
    G.update(dt, run);
  }

  /**
   * Touchdown after a jump. Landing close to level with the ground: a hard jolt. Landing too tilted (more than
   * ~60° of roll or ~70° of pitch against the ground): the tank goes over onto its side or roof.
   */
  land(impact, pT, rT) {
    this.air = false;
    const dr = this.roll - rT, dp = this.pitch - pT;
    if (Math.abs(dr) > 1.05 || Math.abs(dp) > 1.22) { this.startFlip(dr, dp); return; }
    this.pitchV -= Math.min(2.5, impact * 0.12) * Math.sign(this.pitch || 1);
    this.speed *= Math.max(0.78, 1 - impact * 0.018);
    this.speed += (this.trackSlip || 0) * 0.3;                  // tracks spinning free bite on touchdown and push (or drag) the hull
    this.game.onLand?.(this, impact);
  }
  /** Over on the side (or roof): no driving or firing; the crew rights it after 5 s. */
  startFlip(dr, dp) {
    const d = this.spec.dims, rollFlip = Math.abs(dr) / 1.05 >= Math.abs(dp) / 1.22;
    const roof = rollFlip ? Math.abs(this.roll) > 2.2 : true;
    const f = { t: 0, roll: 0, pitch: 0, lift: 0 };
    if (rollFlip) { f.roll = Math.sign(this.roll || 1) * (roof ? Math.PI : Math.PI / 2); f.lift = roof ? d.H + d.th : d.W / 2; }
    else { f.pitch = Math.sign(this.pitch || 1) * Math.PI; f.lift = d.H + d.th; }
    this.flip = f; this.air = false; this.vy = 0; this.gRef = undefined;
    this.game.onFlip?.(this);
  }
  updateFlip(dt, ground, pT, rT) {
    const f = this.flip;
    f.t += dt;
    if (f.t < 5 || !this.alive) {                                // tip over and lie there (wrecks stay where they fell)
      const k = Math.min(1, dt * 3.5);
      this.roll += (f.roll - this.roll) * k; this.pitch += (f.pitch - this.pitch) * k;
      this.pos.y += (ground + f.lift - this.pos.y) * k;
    } else {                                                      // the crew rights it: back onto its tracks over 1.2 s
      const k = Math.min(1, (f.t - 5) / 1.2), e = k * k * (3 - 2 * k);
      if (!f.from) f.from = { roll: this.roll, pitch: this.pitch, y: this.pos.y - ground };
      this.roll = f.from.roll + (rT - f.from.roll) * e;
      this.pitch = f.from.pitch + (pT - f.from.pitch) * e;
      this.pos.y = ground + f.from.y * (1 - e) + Math.sin(e * Math.PI) * 1.2;
      if (k >= 1) { this.flip = null; this.pitchV = this.rollV = 0; this.vy = 0; this.roll = rT; this.pitch = pT; this.game.onFlip?.(this, true); }
    }
  }

  collide() {
    const d = this.spec.dims, hl = d.L / 2, hw = d.W / 2, f = this.forward(), rg = this.right();
    this.world.breakables?.crush(this);                                // fences, poles and lamps under the hull break
    // static obstacles: the hull is a rectangle, each obstacle a circle around its solid core
    for (const c of this.world.near(this.pos.x, this.pos.z)) {
      if (c.h !== undefined && c.h <= this.climb) continue;           // low enough to drive over
      if (c.kind === 'tree' && c.ref.fallen) continue;
      const dx = c.x - this.pos.x, dz = c.z - this.pos.z;
      if (dx * dx + dz * dz > (this.diag + c.r) ** 2) continue;
      const u = dx * f.x + dz * f.z, v = dx * rg.x + dz * rg.z;
      let nu = u - Math.max(-hl, Math.min(hl, u)), nv = v - Math.max(-hw, Math.min(hw, v));
      const dist = Math.hypot(nu, nv);
      if (dist >= c.r) continue;
      let pen;
      if (dist < 1e-4) { // obstacle centre inside the hull: leave by the shallowest side
        const pu = hl - Math.abs(u), pv = hw - Math.abs(v);
        if (pu < pv) { nu = Math.sign(u) || 1; nv = 0; pen = pu + c.r; } else { nu = 0; nv = Math.sign(v) || 1; pen = pv + c.r; }
      } else { nu /= dist; nv /= dist; pen = c.r - dist; }
      if (c.kind === 'tree') {
        if (Math.abs(this.speed) > 2.5 || d.L > 6) {
          this.world.knockTree(c.ref, f.x * Math.sign(this.speed || 1), f.z * Math.sign(this.speed || 1));
          this.speed *= 0.85;
          this.game.onTreeKnocked?.(c.ref, this);
          continue;
        }
      }
      // push out along the contact normal; only the part of the motion heading into the obstacle is lost
      this.pos.x -= (f.x * nu + rg.x * nv) * pen;
      this.pos.z -= (f.z * nu + rg.z * nv) * pen;
      const into = nu * Math.sign(this.speed);
      if (into > 0) {
        const impact = Math.abs(this.speed) * into;
        this.speed *= 1 - 0.9 * into;
        if (impact > 4) this.game.onCrash?.(this, impact);
      }
    }
    // other tanks: two circles along each hull; momentum exchange, and ram damage between enemies
    const mine = this.hullCircles(), rg2 = this.right(), now = this.game.time;
    for (const o of this.game.vehicles) {
      if (o === this) continue;
      if ((this.pos.x - o.pos.x) ** 2 + (this.pos.z - o.pos.z) ** 2 > (this.diag + o.diag) ** 2) continue;
      const theirs = o.hullCircles();
      let contact = null, deepest = 0;
      for (const a of mine) for (const b of theirs) {
        const dx = a.x - b.x, dz = a.z - b.z, rr = a.r + b.r, dd = Math.hypot(dx, dz);
        if (dd >= rr || dd < 1e-3) continue;
        const share = o.alive ? this.mass / (this.mass + o.mass) : 0; // heavier tank shoves the lighter one
        const push = (rr - dd) / dd;
        this.pos.x += dx * push * (1 - share); this.pos.z += dz * push * (1 - share);
        if (o.alive) { o.pos.x -= dx * push * share; o.pos.z -= dz * push * share; }
        if (rr - dd > deepest) { deepest = rr - dd; contact = { a, b, dx, dz, dd }; }
      }
      if (contact) ((contact) => {                                     // one impulse per pair: the deepest contact
        const { a, b, dx, dz, dd } = contact;
        // closing speed along the contact normal n (points from the other tank to this one)
        const nx = dx / dd, nz = dz / dd, of = o.forward(), or = o.right();
        const vAx = f.x * this.speed + rg2.x * this.vSide, vAz = f.z * this.speed + rg2.z * this.vSide;
        const vBx = o.alive ? of.x * o.speed + or.x * o.vSide : 0, vBz = o.alive ? of.z * o.speed + or.z * o.vSide : 0;
        const vc = (vBx - vAx) * nx + (vBz - vAz) * nz;
        if (vc <= 0) return;
        // slightly inelastic impulse; wrecks are treated as very heavy and don't move
        const mA = this.mass, mB = o.alive ? o.mass : o.mass * 4, mu = (mA * mB) / (mA + mB), J = 1.15 * mu * vc;
        const dA = J / mA, dB = o.alive ? J / mB : 0;
        this.speed += dA * (nx * f.x + nz * f.z); this.vSide += dA * (nx * rg2.x + nz * rg2.z);
        if (dB) { o.speed -= dB * (nx * of.x + nz * of.z); o.vSide -= dB * (nx * or.x + nz * or.z); }
        // ram damage: only a real hit between enemies, once per collision
        if (vc < 2.5 || !o.alive || !this.alive || o.team === this.team) return;
        if ((this.ramCd?.get(o) ?? 0) > now || (o.ramCd?.get(this) ?? 0) > now) return;
        (this.ramCd ||= new Map()).set(o, now + 0.8); (o.ramCd ||= new Map()).set(this, now + 0.8);
        const px = (a.x + b.x) / 2, pz = (a.z + b.z) / 2;
        const E = 0.5 * mu * vc * vc;                                  // collision energy (tonnes, m/s -> kJ)
        const armA = this.contactArmor(px, pz), armB = o.contactArmor(px, pz);
        const K = 0.17, clampF = (x) => Math.max(0.5, Math.min(2, x));
        // each tank's share falls with its own weight; hitting thin armour with thick armour hurts the thin side more
        const dmgToO = Math.min(o.spec.hp * 0.45, 700, E * K * (mA / (mA + mB)) * clampF(Math.sqrt(armA / armB)));
        const dmgToMe = Math.min(this.spec.hp * 0.45, 700, E * K * (mB / (mA + mB)) * clampF(Math.sqrt(armB / armA)));
        this.game.onRam?.(this, o, dmgToMe, dmgToO, new THREE.Vector3(px, (this.pos.y + o.pos.y) / 2 + 0.9, pz), vc);
      })(contact);
    }
  }
  /** Armour thickness on the hull face nearest to point (x, z): front, side or rear. */
  contactArmor(x, z) {
    const f = this.forward(), r = this.right(), d = this.spec.dims, A = this.spec.armor;
    const u = (x - this.pos.x) * f.x + (z - this.pos.z) * f.z, w = (x - this.pos.x) * r.x + (z - this.pos.z) * r.z;
    const fu = u / (d.L / 2), fw = Math.abs(w) / (d.W / 2);
    if (fu > fw) return (A.ufp + A.lfp) / 2;
    if (-fu > fw) return A.rear;
    return A.side;
  }
  hullCircles() {
    const d = this.spec.dims, r = d.W * 0.52, off = Math.max(0, d.L / 2 - r), f = this.forward();
    return [{ x: this.pos.x + f.x * off, z: this.pos.z + f.z * off, r }, { x: this.pos.x - f.x * off, z: this.pos.z - f.z * off, r }];
  }

  /** Ballistic aim: choose the launch angle that lands the shell on the aim point. */
  aimAt(point, dt) {
    const s = this.spec;
    const pivot = this.turret.getWorldPosition(tmpV).clone();
    pivot.y += s.dims.th * 0.45;
    const dx = point.x - pivot.x, dz = point.z - pivot.z, dy = point.y - pivot.y;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    const v = s.ammo[this.ammo]?.speed || 300;
    const disc = v ** 4 - G * (G * dist * dist + 2 * dy * v * v);
    let ang = disc >= 0 ? Math.atan((v * v - Math.sqrt(disc)) / (G * dist)) : Math.PI / 4;
    if (s.arty) { this.artySol = this.artySolve(this.muzzles[0].getWorldPosition(new THREE.Vector3()), point); this.artyAim = point.clone(); ang = s.arty.angle; }
    const dir = new THREE.Vector3((dx / dist) * Math.cos(ang), Math.sin(ang), (dz / dist) * Math.cos(ang));
    // into hull space
    this.body.getWorldQuaternion(tmpQ);
    dir.applyQuaternion(tmpQ.invert());
    const yaw = Math.atan2(-dir.z, dir.x);
    const rawPitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    const pitch = Math.max(s.elev[0], Math.min(s.elev[1], rawPitch));
    this.elevNeed = rawPitch < s.elev[0] - 0.005 ? -1 : rawPitch > s.elev[1] + 0.005 ? 1 : 0; // -1: needs more depression
    let wantYaw = yaw;
    this.arcNeed = 0;
    if (s.traverse) { if (yaw > s.traverse) { wantYaw = s.traverse; this.arcNeed = 1; } else if (yaw < -s.traverse) { wantYaw = -s.traverse; this.arcNeed = -1; } }
    let dYaw = Math.atan2(Math.sin(wantYaw - this.turretYaw), Math.cos(wantYaw - this.turretYaw));
    // big swings while the hull is turning: go whichever way reaches the target first. The hull's turn carries the
    // turret with it; turning the shortest way relative to the hull can mean chasing a target the hull keeps
    // turning away (turret and hull cancel out and the gun barely moves). Kept until close, so it never dithers.
    if (!s.traverse && Math.abs(dYaw) > 1.2) {
      const w = s.turretSpeed, r = this.yawRate || 0, dPos = dYaw > 0 ? dYaw : dYaw + 2 * Math.PI, dNeg = 2 * Math.PI - dPos;
      const tPos = w - r > 0.05 ? dPos / (w - r) : Infinity, tNeg = w + r > 0.05 ? dNeg / (w + r) : Infinity;
      // re-judged every frame (the hull may start or stop turning), switching only when the other way is clearly faster
      if (!this.swingDir) this.swingDir = tPos <= tNeg ? 1 : -1;
      else if (this.swingDir > 0 ? tPos > tNeg * 1.3 : tNeg > tPos * 1.3) this.swingDir = -this.swingDir;
      dYaw = this.swingDir > 0 ? dPos : -dNeg;
    } else this.swingDir = 0;
    const stepY = s.turretSpeed * dt;
    const prev = this.turretYaw;
    this.turretYaw += Math.max(-stepY, Math.min(stepY, dYaw));
    this.turretRate = dt > 0 ? (this.turretYaw - prev) / dt : 0;
    const stepP = s.elevSpeed * dt;
    this.gunPitch += Math.max(-stepP, Math.min(stepP, pitch - this.gunPitch));
    this.aimError = Math.abs(wrapA(yaw - this.turretYaw)) + Math.abs(pitch - this.gunPitch);
    this.elevLimited = pitch === s.elev[0] || pitch === s.elev[1];
    this.hullYawErr = yaw;
    if (this.hydro) {
      // the suspension pitches the hull so the gun stays inside its own limits, as close to level as it can:
      // moving the posture by x moves the gun's hull-relative pitch by -x
      const h = this.hydro, x = Math.max(rawPitch - s.elev[1], Math.min(rawPitch - s.elev[0], -h.posture));
      h.target = h.posture + x;
      this.elevNeed = 0; this.elevLimited = false;          // set by updateHydro once the posture range is known
    }
  }

  /** Suspension state machine and hull posture (medium/heavy: automatic by speed; tank destroyer: siege mode). */
  updateHydro(dt) {
    const s = this.spec, H = s.hydro, h = this.hydro, kmh = Math.abs(this.speed) * 3.6;
    if (H.mode === 'auto' && this.alive) {
      if (!h.want && kmh < H.on) h.want = true;            // hysteresis: deploy below 15 km/h, retract above 17
      else if (h.want && kmh > H.off) h.want = false;
    }
    if (!this.alive) h.want = false;
    h.k = h.want ? Math.min(1, h.k + dt / H.time) : Math.max(0, h.k - dt / H.time);
    h.busy = h.want ? h.k < 1 : h.k > 0;
    h.state = h.k >= 1 ? 'on' : h.k <= 0 ? 'off' : h.want ? 'deploying' : 'retracting';
    // posture range available now
    let down, up;
    if (H.mode === 'auto') { down = H.down * h.k; up = H.up * h.k; }
    else { down = H.travel.down + (H.siege.down - H.travel.down) * h.k; up = H.travel.up + (H.siege.up - H.travel.up) * h.k; }
    const want = Math.max(-down, Math.min(up, h.target ?? 0));
    const rate = s.elevSpeed * (H.mode === 'auto' ? (s.cls === 'heavy' ? 0.45 : 0.6) : 0.8) * dt;
    const before = h.posture;
    h.posture += Math.max(-rate, Math.min(rate, want - h.posture));
    h.rate = dt > 0 ? (h.posture - before) / dt : 0;
    if (h.target !== undefined) {
      const t = h.target;
      this.elevNeed = t < -down - 0.004 ? -1 : t > up + 0.004 ? 1 : 0;
      this.elevLimited = this.elevNeed !== 0 && (this.gunPitch <= s.elev[0] + 1e-4 || this.gunPitch >= s.elev[1] - 1e-4);
      this.aimError = (this.aimError || 0) + Math.abs(want - h.posture);
    }
    // hull over the running gear: tilt about the middle, never dipping more than a hand's width at the low end,
    // and kneel a little when deployed
    const L2 = s.dims.L / 2, kneel = (H.mode === 'auto' ? 0.08 : 0.1) * h.k;
    this.body.rotation.z = h.posture;
    this.body.position.y = -kneel + Math.max(0, L2 * Math.abs(Math.sin(h.posture)) - 0.12);
    // struts: from the fender up to the hull's deck at their station; hidden while the hull sits on them
    const sn = Math.sin(h.posture), cs = Math.cos(h.posture);
    for (const st of this.struts) {
      const top = this.body.position.y + st.x * sn + this.deckY * cs, len = top - st.g.position.y;
      const show = len > 0.05;
      st.g.visible = show;
      if (show) { st.rod.scale.y = len; st.cyl.scale.y = len * 0.55; }
    }
  }
  /** Tank destroyer: X toggles siege mode (takes spec.hydro.time; no moving or firing meanwhile). */
  toggleSiege() {
    if (!this.alive || this.spec.hydro?.mode !== 'siege') return false;
    this.hydro.want = !this.hydro.want;
    this.hydro.busy = true;                 // from this instant: no firing until the change completes
    return true;
  }

  /**
   * Artillery fire control: the gun fires at its fixed elevation and picks the charge (muzzle speed) that
   * lands the shell on `point` under artillery gravity. Exact for a parabola:
   *   dy = dx tan(a) - g dx² / (2 v² cos²(a))   ->   v² = g dx² / (2 cos²(a) (dx tan(a) - dy))
   * status: ok | range (needs more than the top charge) | min (too close for the arc).
   */
  artySolve(from, point) {
    const A = this.spec.arty, dx = Math.max(0.1, Math.hypot(point.x - from.x, point.z - from.z)), dy = point.y - from.y;
    const c = Math.cos(A.angle), den = 2 * c * c * (dx * Math.tan(A.angle) - dy);
    const need = den > 0 ? Math.sqrt((A.g * dx * dx) / den) : Infinity;
    const v = Math.min(need, A.vmax);
    const status = dx < A.minRange ? 'min' : need > A.vmax ? 'range' : 'ok';
    return { v, dx, status, t: dx / (v * c) };
  }

  muzzleRay() {
    this.root.updateMatrixWorld(true);
    const mz = this.muzzles[this.barrelIdx % this.muzzles.length];   // twin guns fire alternately
    const o = mz.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3(1, 0, 0).transformDirection(mz.matrixWorld).normalize();
    return { origin: o, dir: d };
  }

  get magazine() { return this.weapon.type !== 'cannon'; }
  /** Refill the magazine with the selected round type (special rounds: as many as are left). */
  loadMag() {
    this.magReloading = false;
    if (this.ammo === 'SP' && this.spLeft <= 0) this.ammo = 'AP';
    this.magAmmo = this.ammo;
    this.magLeft = this.ammo === 'SP' ? Math.min(this.weapon.mag, this.spLeft) : this.weapon.mag;
  }
  /**
   * Manual reload (magazine weapons): refill a part-used magazine now. Rounds still loaded are kept, so it
   * takes the missing share of the magazine reload (at least 30% of it). Returns false when there is nothing to do.
   */
  topUp() {
    const W = this.weapon;
    if (!this.alive || !this.magazine || this.magReloading || this.magLeft >= W.mag) return false;
    this.magReloading = true;
    this.reloadLeft = this.reloadTotal = W.reload * Math.max(0.3, (W.mag - this.magLeft) / W.mag);
    return true;
  }
  /** Start a full magazine reload now (magazine empty, or unloaded to change round type). */
  startMagReload() {
    this.magLeft = 0;
    this.magReloading = true;
    this.reloadLeft = this.reloadTotal = this.weapon.reload;
  }
  /**
   * Select a round type. Cannon: the next shell, after a partial reload. Magazine weapons: the magazine holds
   * one type, so changing it unloads the magazine (full reload); during a magazine reload it is free.
   */
  selectAmmo(a) {
    if (a === this.ammo && (!this.magazine || this.magReloading || a === this.magAmmo)) return false;
    this.ammo = a;
    if (!this.magazine) {
      if (this.reloadLeft < this.spec.reload * 0.6) this.reloadLeft = this.reloadTotal = this.spec.reload * 0.6;
    } else if (!this.magReloading && a !== this.magAmmo) this.startMagReload();
    return true;
  }

  /** Returns a shell launch (origin + velocity) with dispersion applied, or null while reloading. */
  fire() {
    if (!this.alive || this.reloadLeft > 0 || this.flip) return null;
    if (this.hydro?.busy && this.spec.hydro.mode === 'siege') return null;   // mid mode change
    const W = this.weapon, mag = this.magazine;
    if (mag && this.magLeft <= 0) { if (!this.magReloading) this.startMagReload(); return null; }
    const A = this.spec.arty;
    if (A && (this.shellsLeft <= 0 || !this.artySol || this.artySol.status === 'min')) return null;
    let type = mag ? this.magAmmo : this.ammo;
    if (type === 'SP' && this.spLeft <= 0) type = this.ammo = 'AP';
    const am = this.spec.ammo[type];
    if (type === 'SP') this.spLeft--;
    const { origin, dir } = this.muzzleRay();
    if (A) return this.fireArty(origin, dir, am, type, W, mag);
    const a = Math.atan(this.dispersion / 100) * Math.sqrt(Math.random()), t = Math.random() * Math.PI * 2;
    const u = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(u, dir).normalize();
    dir.addScaledVector(u, Math.tan(a) * Math.cos(t)).addScaledVector(v, Math.tan(a) * Math.sin(t)).normalize();
    if (!mag) this.reloadLeft = this.reloadTotal = this.spec.reload;
    else if (--this.magLeft > 0) { this.reloadTotal = W.intra; this.reloadLeft = Math.max(0.01, W.intra - this.spare); }   // next shell from the magazine
    else this.startMagReload();                                                  // empty: refill automatically
    this.barrelIdx++;
    this.lastFire = this.game.time;
    this.recoil = 0;
    // bloom: a cannon shot throws the aim off; an autoloader's rammer less; an autocannon walks it a little per round
    if (W.type === 'autocannon') this.dispersion = Math.min(this.spec.disp * 3, this.dispersion + this.spec.disp * 0.3);
    else this.dispersion *= W.type === 'autoloader' ? 1.6 : 1.9;
    this.recoilKick(W.type === 'autocannon' ? 0.12 : W.type === 'autoloader' ? 0.85 : 1);
    return { origin, dir: dir.clone(), vel: dir.multiplyScalar(am.speed), ammoType: type, ammo: am, owner: this, rapid: W.type === 'autocannon' };
  }

  /**
   * Firing recoil on the hull. The shot shoves the hull opposite to the gun: fired forward, the nose rocks up and
   * back; fired backward, the other way; fired to a side, the hull rolls away from it (more than it pitches: a
   * tank is narrower than long); gun elevation adds pitch (part of the recoil pushes down). The size of the rock
   * comes from the calibre (blast), the weight (heavy hulls barely move, a big gun on a light hull rocks hard)
   * and how high the gun sits. Visual springs on the hull mesh (the terrain suspension stays untouched); the gun
   * rides on the hull, so a shot fired while it still rocks is really thrown off.
   */
  recoilKick(power = 1) {
    const s = this.spec, d = s.dims, m = this.mass || 50, R = (this.rock ||= { p: 0, pv: 0, r: 0, rv: 0, sx: 0, sxv: 0, sz: 0, szv: 0 });
    const blast = s.blast || 1, light = Math.pow(50 / m, 0.7), tall = 0.8 + 0.4 * Math.min(1.5, (d.H + (d.th || 0.6)) / 1.9);
    const peak = Math.min(0.13, 0.06 * Math.pow(blast, 1.35) * light * tall * power);    // rad: about 3.5° for a 105 mm on a 50 t tank
    const w = this.rockW = 2 * Math.PI * 1.9 * Math.pow(50 / m, 0.22), v0 = (peak * w) / 0.78;
    const yaw = this.turretYaw, el = Math.max(-0.2, Math.min(0.8, this.gunPitch || 0));
    R.pv += v0 * (Math.cos(yaw) * Math.cos(el) + 0.35 * Math.sin(el));            // nose up when firing forward
    R.rv += v0 * 1.3 * Math.sin(yaw) * Math.cos(el);                               // roll away from a side shot (firing side lifts)
    const slide = 1.6 * peak * w;                                                   // hull shoved back on its suspension
    R.sxv -= slide * Math.cos(yaw); R.szv += slide * Math.sin(yaw);
  }
  /** Recoil springs: a couple of fading rocks (low damping), the slide settles without bouncing. */
  updateRecoil(dt) {
    const R = this.rock;
    if (!R) return;
    const w = this.rockW || 12, k = w * w, cRock = 2 * 0.26 * w, cSlide = 2 * 0.7 * w;
    R.pv += (-k * R.p - cRock * R.pv) * dt; R.p += R.pv * dt;
    R.rv += (-k * R.r - cRock * R.rv) * dt; R.r += R.rv * dt;
    R.sxv += (-k * R.sx - cSlide * R.sxv) * dt; R.sx += R.sxv * dt;
    R.szv += (-k * R.sz - cSlide * R.szv) * dt; R.sz += R.szv * dt;
    const hy = this.hydro, base = hy ? hy.posture : 0;
    this.body.rotation.z = base + R.p;
    this.body.rotation.x = R.r;
    this.body.position.x = R.sx; this.body.position.z = R.sz;
    if (Math.abs(R.p) + Math.abs(R.r) + Math.abs(R.pv) + Math.abs(R.rv) + Math.abs(R.sx) + Math.abs(R.sz) < 1e-4 && !hy) {
      this.rock = null; this.body.rotation.set(0, 0, 0); this.body.position.x = this.body.position.z = 0;
    }
  }

  /**
   * Artillery shot: launched along the gun at the fire-control charge. Accuracy is a circle on the ground
   * (radius = dispersion x range / 100): a random point in it becomes a small yaw error (sideways) and a
   * charge error (range, since range ~ v² at a fixed elevation).
   */
  fireArty(origin, dir, am, type, W, mag) {
    const sol = this.artySol, R = (this.dispersion * sol.dx) / 100, r = R * Math.sqrt(Math.random()), t = Math.random() * Math.PI * 2;
    const side = (r * Math.cos(t)) / sol.dx, along = (r * Math.sin(t)) / sol.dx;
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), side);
    const speed = sol.v * (1 + along / 2);
    this.shellsLeft--;
    if (!mag) this.reloadLeft = this.reloadTotal = this.spec.reload;
    else if (--this.magLeft > 0) { this.reloadTotal = W.intra; this.reloadLeft = Math.max(0.01, W.intra - this.spare); }
    else this.startMagReload();
    this.barrelIdx++;
    this.lastFire = this.game.time;
    this.recoil = 0;
    this.dispersion *= 1.8;
    this.recoilKick(1.15);                                   // howitzer: a big, high-angle shove
    return { origin, dir: dir.clone(), vel: dir.multiplyScalar(speed), ammoType: type, ammo: am, owner: this, arty: this.spec.arty };
  }

  /** A hit on the drive sprocket or idler knocks the track off: the hull can't move until repaired. */
  breakTrack(side) {
    if (!this.alive) return;
    const fresh = !this.tracksBroken[side];
    this.tracksBroken[side] = true;
    this.trackRepairAt = this.game.time + 15;   // crew repairs it on their own after 15 s
    this.runGear.setBroken(side, true);
    if (fresh) this.game.onDetrack?.(this, side);
  }
  repairTracks() {
    this.tracksBroken = [false, false];
    this.trackedBy = null;
    this.runGear.setBroken(0, false); this.runGear.setBroken(1, false);
  }
  get immobile() { return this.tracksBroken[0] || this.tracksBroken[1]; }
  /** Repair kit: instant fix, then a 30 s cooldown. */
  useKit() {
    if (!this.alive || !this.immobile || this.game.time < this.kitReadyAt) return false;
    this.repairTracks();
    this.kitReadyAt = this.game.time + KIT_COOLDOWN;
    return true;
  }

  damage(amount) {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) { this.destroy(); return true; }
    return false;
  }

  destroy() {
    this.alive = false;
    this.input = { throttle: 0, steer: 0, aim: null };
    const wreck = materials().wreck;
    for (const m of this.visuals) if (!m.material.transparent) m.material = wreck;
    this.runGear.wreck(wreck);
  }

  dispose() {
    this.root.parent?.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.runGear.dispose();
  }
}
