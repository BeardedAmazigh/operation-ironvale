import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP } from './world.js';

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
  slab: [[-0.55, -0.5], [0.44, -0.5], [0.52, -0.43], [0.52, 0.43], [0.44, 0.5], [-0.55, 0.5]],
};
const BEVEL = { round: [0.14, 0.12, 4], cast: [0.15, 0.13, 4], dome: [0.24, 0.2, 5] };

// ---------------------------------------------------------------- textures and materials
function camo(colors, seed, pattern = 'blotch') {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 256, 256);
  const wrap = (fn) => { for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) fn(ox, oy); };
  const blob = (x, y, rad, sx, pts = 9) => wrap((ox, oy) => {
    g.beginPath();
    for (let k = 0; k < pts; k++) { const a = (k / pts) * 6.283, rr = rad * (0.55 + r() * 0.6); g[k ? 'lineTo' : 'moveTo'](x + ox + Math.cos(a) * rr * sx, y + oy + Math.sin(a) * rr); }
    g.fill();
  });
  if (pattern === 'soviet') {
    // mostly solid paint with a few large, soft-edged patches
    g.filter = 'blur(6px)';
    g.fillStyle = colors[1]; for (let i = 0; i < 5; i++) blob(r() * 256, r() * 256, 30 + r() * 30, 1.6, 12);
    g.fillStyle = colors[2]; for (let i = 0; i < 4; i++) blob(r() * 256, r() * 256, 18 + r() * 20, 1.4, 10);
    g.filter = 'none';
  } else if (pattern === 'bands') {
    // wide wavy diagonal bands
    for (const [col, n] of [[colors[1], 3], [colors[2], 3]]) {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) {
        const y0 = r() * 256, w = 14 + r() * 18, ph = r() * 6;
        wrap((ox, oy) => {
          g.beginPath();
          for (let x = -20; x <= 276; x += 12) g.lineTo(x + ox, y0 + oy + x * 0.45 + Math.sin(x / 30 + ph) * 12);
          for (let x = 276; x >= -20; x -= 12) g.lineTo(x + ox, y0 + oy + x * 0.45 + w + Math.sin(x / 26 + ph) * 10);
          g.fill();
        });
      }
    }
  } else if (pattern === 'ambush') {
    // hard-edged three-tone stripes with "ambush" dots of the base colour
    for (const col of colors.slice(1)) { g.fillStyle = col; for (let i = 0; i < 7; i++) blob(r() * 256, r() * 256, 12 + r() * 20, 2.6, 7); }
    g.fillStyle = colors[0];
    for (let i = 0; i < 160; i++) { const x = r() * 256, y = r() * 256; g.beginPath(); g.arc(x, y, 1.5 + r() * 2, 0, 6.283); g.fill(); }
  } else if (pattern === 'night') {
    // black with a charcoal digital pattern
    for (let i = 0; i < 420; i++) { g.fillStyle = colors[1 + (i % 2)]; const sz = 8 * (1 + Math.floor(r() * 3)); g.fillRect(Math.floor(r() * 32) * 8, Math.floor(r() * 32) * 8, sz, 8 * (1 + Math.floor(r() * 2))); }
  } else {
    for (const col of colors.slice(1)) { g.fillStyle = col; for (let i = 0; i < 9; i++) blob(r() * 256, r() * 256, 14 + r() * 30, 1.5); }
  }
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.08})`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let SHADOW = null;
function contactShadowMat() {
  if (SHADOW) return SHADOW;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.6)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  SHADOW = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return SHADOW;
}

let MATS = null;
function materials() {
  if (MATS) return MATS;
  const track = document.createElement('canvas');
  track.width = 128; track.height = 32;
  const g = track.getContext('2d');
  g.fillStyle = '#161614'; g.fillRect(0, 0, 128, 32);
  for (let i = 0; i < 4; i++) {
    const x = i * 32;
    const grd = g.createLinearGradient(x, 0, x + 24, 0);
    grd.addColorStop(0, '#2c2b27'); grd.addColorStop(0.5, '#4a4842'); grd.addColorStop(1, '#262521');
    g.fillStyle = grd; g.fillRect(x + 3, 2, 22, 28);
    g.fillStyle = '#5a564c'; g.fillRect(x + 11, 12, 6, 8);        // guide horn
    g.fillStyle = 'rgba(90,70,45,0.45)'; g.fillRect(x + 3, 24, 22, 6); // caked mud
  }
  const trackTex = new THREE.CanvasTexture(track);
  trackTex.wrapS = trackTex.wrapT = THREE.RepeatWrapping;
  trackTex.repeat.set(1 / 1.2, 1);
  MATS = {
    nato: new THREE.MeshStandardMaterial({ map: camo(['#4a5636', '#5b4a32', '#20241a'], 11), roughness: 0.8, metalness: 0.2, vertexColors: true }),
    enemy: new THREE.MeshStandardMaterial({ map: camo(['#6b675c', '#4b4840', '#857c66'], 29), roughness: 0.8, metalness: 0.2, vertexColors: true }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d1f1a, roughness: 0.9, metalness: 0.25, vertexColors: true }),
    steel: new THREE.MeshStandardMaterial({ color: 0x55584d, roughness: 0.5, metalness: 0.75, vertexColors: true }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1a18, roughness: 1, vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ color: 0x06141a, emissive: 0x1f9fbf, emissiveIntensity: 0.8 }),
    mark: new THREE.MeshStandardMaterial({ color: 0x8a1c14, emissive: 0x5a0a04, roughness: 0.7 }),
    markAlly: new THREE.MeshStandardMaterial({ color: 0x2f7a2a, emissive: 0x1a5a10, roughness: 0.7 }),
    wreck: new THREE.MeshStandardMaterial({ color: 0x1a1714, roughness: 1, metalness: 0.1 }),
    eye: new THREE.MeshStandardMaterial({ color: 0xff2a10, emissive: 0xff1a00, emissiveIntensity: 4, roughness: 0.4 }),
    dragon: new THREE.MeshStandardMaterial({ color: 0x2a2622, metalness: 0.85, roughness: 0.32, vertexColors: true }),
    wing: new THREE.MeshStandardMaterial({ color: 0x5a0d0a, emissive: 0x2a0402, metalness: 0.3, roughness: 0.6, side: THREE.DoubleSide, vertexColors: true }),
    proxy: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, visible: false }),
    trackTex,
  };
  return MATS;
}

function boxUV(geo, scale = 0.3) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const cylX = (r1, r2, len, seg = 16) => new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2);
const cylZ = (r, len, seg = 18) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

// ---------------------------------------------------------------- model with armour proxies
const PAINTS = {};
function paintFor(theme, spec) {
  const tk = theme?.key || 'valley', key = `${tk}:${spec.nation}`;
  if (PAINTS[key]) return PAINTS[key];
  const C = spec.camoScheme, seed = { ussr: 11, usa: 29, germany: 47, reward: 71 }[spec.nation] || 5;
  const night = spec.nation === 'reward';
  return (PAINTS[key] = new THREE.MeshStandardMaterial({ map: camo(C[tk] || C.valley, seed, C.pattern), roughness: night ? 0.55 : 0.8, metalness: night ? 0.45 : 0.2, vertexColors: true }));
}

/** Decorative dragon perched on the reward tank's turret (no armour, purely visual). */
function addDragon(add, M, parent, at, scale) {
  const g = new THREE.Group();
  g.position.set(...at); g.scale.setScalar(scale);
  parent.add(g);
  // body: tapering chain from the curled tail to the raised neck
  const path = new THREE.CatmullRomCurve3([[-0.95, 0.04, 0.32], [-0.8, 0.03, 0.05], [-0.55, 0.06, -0.12], [-0.3, 0.1, -0.05], [-0.05, 0.16, 0], [0.15, 0.24, 0], [0.28, 0.42, 0], [0.36, 0.56, 0]].map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i <= 34; i++) {
    const t = i / 34, p = path.getPoint(t);
    const r = t < 0.55 ? 0.018 + 0.1 * (t / 0.55) ** 1.4 : t < 0.7 ? 0.118 : 0.118 - 0.05 * ((t - 0.7) / 0.3);
    add(new THREE.SphereGeometry(r, 9, 7), M.dragon, g, [p.x, p.y, p.z], false);
    if (i % 3 === 0 && t > 0.2 && t < 0.92) { // spinal spikes
      const sp = add(new THREE.ConeGeometry(r * 0.35, r * 1.1, 4), M.dragon, g, [p.x, p.y + r * 1.1, p.z], false);
      sp.rotation.z = 0.5;
    }
  }
  // head: snout, jaw, horns and glowing eyes
  const h = new THREE.Group(); h.position.set(0.4, 0.6, 0); h.rotation.z = -0.25; g.add(h);
  add(new THREE.BoxGeometry(0.2, 0.1, 0.12), M.dragon, h, [0.04, 0, 0], false);
  add(new THREE.ConeGeometry(0.06, 0.2, 6).rotateZ(-Math.PI / 2), M.dragon, h, [0.22, -0.01, 0], false);
  const jaw = add(new THREE.BoxGeometry(0.22, 0.03, 0.09), M.dragon, h, [0.12, -0.07, 0], false); jaw.rotation.z = -0.25;
  for (const sz of [-1, 1]) {
    const horn = add(new THREE.ConeGeometry(0.025, 0.2, 5), M.dragon, h, [-0.08, 0.08, sz * 0.045], false);
    horn.rotation.set(sz * 0.3, 0, 1.1);
    add(new THREE.SphereGeometry(0.022, 8, 6), M.eye, h, [0.1, 0.035, sz * 0.055], false);
  }
  // wings: ribbed membranes raised and swept back
  for (const sz of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0.02, 0.24, sz * 0.09); w.rotation.set(sz * -0.85, 0, 0.35); g.add(w);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.08, 0.62); sh.quadraticCurveTo(-0.08, 0.5, -0.2, 0.52); sh.quadraticCurveTo(-0.25, 0.36, -0.42, 0.38); sh.quadraticCurveTo(-0.42, 0.2, -0.55, 0.16); sh.lineTo(0, 0);
    const mem = new THREE.ShapeGeometry(sh);
    add(mem, M.wing, w, null, false);
    for (const [x, y] of [[0.08, 0.62], [-0.2, 0.52], [-0.42, 0.38], [-0.55, 0.16]]) {
      const len = Math.hypot(x, y), bone = add(new THREE.CylinderGeometry(0.008, 0.016, len, 5), M.dragon, w, [x / 2, y / 2, 0], false);
      bone.rotation.z = -Math.atan2(x, y);
    }
  }
  // legs gripping the turret roof
  for (const [x, z] of [[0.08, 0.08], [0.08, -0.08], [-0.38, 0.09], [-0.38, -0.09]]) {
    const leg = add(new THREE.CylinderGeometry(0.02, 0.03, 0.16, 6), M.dragon, g, [x, 0.06, z], false); leg.rotation.x = z > 0 ? -0.3 : 0.3;
    add(new THREE.BoxGeometry(0.07, 0.02, 0.05), M.dragon, g, [x + 0.02, -0.01, z * 1.25], false);
  }
  return g;
}

function buildModel(spec, team, theme) {
  const M = materials(), d = spec.dims, A = spec.armor;
  const paint = paintFor(theme, spec);
  const markMat = team === 0 ? M.markAlly : M.mark;
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const proxies = [], visuals = [];
  const add = (geo, mat, parent, pos, uv = mat === paint) => {
    const m = new THREE.Mesh(uv ? boxUV(geo) : geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    if (pos) m.position.set(...pos);
    parent.add(m);
    visuals.push(m);
    return m;
  };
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

  // Hull side profile (x forward, y up)
  const L = d.L, H = d.H, hz = d.W * 0.47;
  const noseY = 0.42 + (H - 0.42) * 0.38;
  const run = Math.min(L * 0.45, (H - noseY) / Math.tan((d.ufp * Math.PI) / 180));
  const P = [[-L / 2 + 0.25, 0.42], [L / 2 - 0.55, 0.42], [L / 2, noseY], [L / 2 - run, H], [-L / 2 + 0.12, H], [-L / 2, H - 0.32]];
  const zones = ['belly', 'lfp', 'ufp', 'roof', 'rear', 'rear'];
  const shape = new THREE.Shape(P.map(([x, y]) => new THREE.Vector2(x, y)));
  // Soviet "pike nose": the front plates fold back into a V seen from above, so frontal hits strike them at an angle
  const pikeFrom = L / 2 - run - 0.15, pikeK = d.pike ? 0.32 : 0;
  const pk = (x, z) => (x >= pikeFrom ? x - pikeK * Math.abs(z) : x);
  const pikeGeo = (g) => { if (!pikeK) return g; const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, pk(p.getX(i), p.getZ(i))); g.computeVertexNormals(); return g; };
  const hull = new THREE.ExtrudeGeometry(shape, { depth: hz * 2, bevelEnabled: false, steps: 2 });
  hull.translate(0, 0, -hz);
  add(pikeGeo(hull), paint, body);
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length];
    for (const [z0, z1] of [[-hz, 0], [0, hz]]) proxy(pikeGeo(quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1])), zones[i], body);
  });
  for (const s of [-1, 1]) { const g = new THREE.ShapeGeometry(shape); g.translate(0, 0, s * hz); proxy(pikeGeo(g), 'side', body); }
  // deck details
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.1, 0.04, hz * 1.1), M.dark, body, [-L / 2 + 0.45 + i * 0.2, H + 0.02, 0]);
  const lampX = (z) => pk(L / 2 - run * 0.15, z);
  if (spec.reward) {
    // glowing red "eyes" on the glacis
    for (const s of [-1, 1]) {
      const e = add(new THREE.BoxGeometry(0.08, 0.06, 0.42), M.eye, body, [L / 2 - run * 0.3 + 0.02, noseY + (H - noseY) * 0.3 + 0.04, s * hz * 0.5], false);
      e.rotation.set(s * 0.22, 0, Math.atan2(H - noseY, run));
    }
  } else for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.12, 0.12, 0.2), M.glass, body, [lampX(s * hz * 0.82), noseY + (H - noseY) * 0.15 + 0.08, s * hz * 0.82]);

  for (const sg of [-1, 1]) {
    add(new THREE.BoxGeometry(L * 0.22, 0.22, 0.26), M.dark, body, [-L * 0.18, H + 0.11, sg * (hz - 0.18)]);       // stowage bin
    add(new THREE.TorusGeometry(0.16, 0.025, 6, 12), M.steel, body, [-L * 0.33, H - 0.15, sg * (hz + 0.01)], false); // tow cable loop
    add(new THREE.CylinderGeometry(0.02, 0.02, L * 0.42, 5).rotateZ(Math.PI / 2), M.steel, body, [0, H - 0.12, sg * (hz + 0.012)], false);
    add(new THREE.BoxGeometry(0.16, 0.12, 0.12), M.steel, body, [pk(L / 2 + 0.02, sg * hz * 0.55), 0.5, sg * hz * 0.55], false);          // tow hook
    if (!spec.reward) add(new THREE.BoxGeometry(0.04, 0.2, 0.26), M.steel, body, [lampX(sg * hz * 0.82) + 0.1, noseY + (H - noseY) * 0.15 + 0.1, sg * hz * 0.82], false); // light guard
  }
  if (spec.dims.turret !== 'wedge') {
    for (const sg of [-1, 1]) add(new THREE.CylinderGeometry(0.09, 0.11, 0.42, 10).rotateZ(Math.PI / 2), M.dark, body, [-L / 2 - 0.12, H - 0.42, sg * hz * 0.5]);
    for (let k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.3, 0.1, 0.5), M.steel, body, [pk(L / 2 - run * 0.55, (k - 1) * 0.55) - (d.pike ? 0.12 : 0), noseY + (H - noseY) * 0.55 + 0.05, (k - 1) * 0.55], false); // spare track links
  }

  // Running gear: stadium track loops, wheels, sprocket, idler
  const tw = d.trackW, R = d.wheelR + 0.1;
  const tx0 = -L / 2 + R + 0.05, tx1 = L / 2 - R - 0.25;
  const tracks = [], wheels = [[], []];
  [-1, 1].forEach((s, side) => {
    const outer = new THREE.Shape();
    outer.moveTo(tx0, 0); outer.lineTo(tx1, 0);
    outer.absarc(tx1, R, R, -Math.PI / 2, Math.PI / 2, false);
    outer.lineTo(tx0, 2 * R);
    outer.absarc(tx0, R, R, Math.PI / 2, Math.PI * 1.5, false);
    const hole = new THREE.Path();
    hole.moveTo(tx0, 0.08);
    hole.absarc(tx0, R, R - 0.08, Math.PI * 1.5, Math.PI / 2, true);
    hole.lineTo(tx1, 2 * R - 0.08);
    hole.absarc(tx1, R, R - 0.08, Math.PI / 2, -Math.PI / 2, true);
    outer.holes.push(hole);
    const tg = new THREE.ExtrudeGeometry(outer, { depth: tw, bevelEnabled: false, curveSegments: 10 });
    const zc = s * (d.W / 2 - tw / 2);
    tg.translate(0, 0, zc - tw / 2);
    const tm = new THREE.MeshStandardMaterial({ map: M.trackTex.clone(), roughness: 0.95, metalness: 0.3, vertexColors: true });
    tm.map.needsUpdate = true;
    tracks.push(tm);
    add(tg, tm, body, null, false);
    const n = d.wheels, span = tx1 - tx0;
    for (let i = 0; i < n; i++) {
      const wx = tx0 + (span * (i + 0.5)) / n, wy = d.wheelR + 0.04;
      for (const off of [-tw * 0.22, tw * 0.22]) {
        add(cylZ(d.wheelR, tw * 0.3, 20), M.rubber, body, [wx, wy, zc + off], false);
        add(cylZ(d.wheelR * 0.78, tw * 0.33, 16), paint, body, [wx, wy, zc + off]);
      }
      add(cylZ(d.wheelR * 0.28, tw * 0.9, 8), M.steel, body, [wx, wy, zc], false);
    }
    // drive sprocket with teeth (rear) and idler (front)
    const gear = new THREE.Shape(), teeth = 11, ro = R - 0.01, ri = R - 0.09;
    for (let k = 0; k <= teeth * 2; k++) { const a = (k / (teeth * 2)) * Math.PI * 2, r = k % 2 ? ri : ro; k ? gear.lineTo(Math.cos(a) * r, Math.sin(a) * r) : gear.moveTo(r, 0); }
    for (const off of [-tw * 0.3, tw * 0.3]) {
      const gg = new THREE.ExtrudeGeometry(gear, { depth: 0.08, bevelEnabled: false });
      gg.translate(0, 0, -0.04);
      add(gg, M.steel, body, [tx0, R, zc + off], false);
    }
    add(cylZ(R * 0.55, tw * 0.75, 12), paint, body, [tx0, R, zc]);
    add(cylZ(R - 0.06, tw * 0.7, 18), M.steel, body, [tx1, R, zc], false);
    add(cylZ(R * 0.4, tw * 0.75, 10), paint, body, [tx1, R, zc]);
    for (let k = 1; k <= 3; k++) add(cylZ(0.09, tw * 0.5, 8), M.steel, body, [tx0 + (span * k) / 4, 2 * R - 0.14, zc], false);
    // fenders front and rear
    add(new THREE.BoxGeometry(0.7, 0.04, tw + 0.08), paint, body, [L / 2 - 0.28, noseY + 0.02, zc]).rotation.z = -0.35;
    add(new THREE.BoxGeometry(0.45, 0.04, tw + 0.08), paint, body, [-L / 2 + 0.15, H - 0.38, zc]);
    // segmented side skirts
    const segs = Math.max(4, Math.round((L * 0.86) / 1.05)), sl = (L * 0.86) / segs;
    const skH = d.skirts ? 0.62 : 0.36;
    for (let k = 0; k < segs; k++) add(new THREE.BoxGeometry(sl - 0.04, skH, d.skirts ? 0.07 : 0.05), paint, body, [-L * 0.43 + 0.1 + sl * (k + 0.5), 2 * R - 0.07 - (skH - 0.36) / 2 + 0.04, s * (d.W / 2 + 0.03)]);
    proxy(new THREE.BoxGeometry(span + 2 * R, 2 * R, tw), 'track', body, true).position.set((tx0 + tx1) / 2, R, zc);
  });

  // Turret (or, for tank destroyers, a fixed casemate with a small traversing gun mount)
  const casemate = d.turret === 'casemate';
  const turret = new THREE.Group();
  turret.position.set(d.tx, H, 0);
  body.add(turret);
  const housing = casemate ? new THREE.Group() : turret;
  if (casemate) { housing.position.set(d.tx, H, 0); body.add(housing); }
  const poly = TURRETS[d.turret].map(([x, z]) => [x * d.tl, z * d.tw]);
  const tShape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const bv = BEVEL[d.turret] || [0.05, 0.05, 1];
  const tGeo = new THREE.ExtrudeGeometry(tShape, { depth: d.th, bevelEnabled: true, bevelThickness: bv[0], bevelSize: bv[1], bevelSegments: bv[2], curveSegments: 6 });
  tGeo.rotateX(-Math.PI / 2);
  add(tGeo, paint, housing);
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    let nx = b[1] - a[1], nz = -(b[0] - a[0]);
    const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2;
    if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
    const len = Math.hypot(nx, nz);
    const zone = nx / len > 0.6 ? 'tfront' : nx / len < -0.6 ? 'trear' : 'tside';
    proxy(quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], d.th, b[1]], [a[0], d.th, a[1]]), zone, housing);
  });
  const roof = new THREE.ShapeGeometry(tShape).rotateX(-Math.PI / 2);
  roof.translate(0, d.th, 0);
  proxy(roof, 'troof', housing);
  const front = Math.max(...poly.map((p) => p[0]));
  if (casemate) turret.position.set(d.tx + front, H, 0);
  const tf = casemate ? 0 : front;
  add(new THREE.BoxGeometry(0.42, d.th * 0.62, d.tw * 0.26), paint, turret, [tf - 0.05, d.th * 0.45, 0]);
  proxy(new THREE.BoxGeometry(0.46, d.th * 0.66, d.tw * 0.28), 'mantlet', turret).position.set(tf - 0.03, d.th * 0.45, 0);
  const cup = add(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 12), paint, housing, [-d.tl * 0.15, d.th + 0.1, -d.tw * 0.2]);
  add(new THREE.BoxGeometry(0.1, 0.08, 0.18), M.glass, cup, [0.2, 0.02, 0]);
  add(new THREE.BoxGeometry(0.36, 0.22, 0.3), paint, housing, [d.tl * 0.2, d.th + 0.08, d.tw * 0.28]);
  for (const sgn of [-1, 1]) add(new THREE.BoxGeometry(d.tl * 0.5, 0.08, 0.03), markMat, housing, [-d.tl * 0.1, d.th * 0.6, sgn * (d.tw * 0.5 + 0.02)]);
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; add(new THREE.BoxGeometry(0.07, 0.07, 0.09), M.glass, cup, [Math.cos(a) * 0.23, 0.07, Math.sin(a) * 0.23], false); }
  const mg = new THREE.Group(); mg.position.set(-d.tl * 0.15, d.th + 0.26, d.tw * 0.04); housing.add(mg);
  add(new THREE.BoxGeometry(0.34, 0.1, 0.1), M.dark, mg, [0.1, 0, 0]);
  add(cylX(0.022, 0.022, 0.75, 6), M.steel, mg, [0.62, 0.02, 0], false);
  if (!['round', 'dome', 'cast'].includes(d.turret) && !casemate) for (const sg of [-1, 1]) for (let k = 0; k < 4; k++) {
    const tube = add(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 8), M.dark, housing, [front - d.tl * 0.38 - k * 0.11, d.th * 0.75, sg * (d.tw * 0.5 + 0.02)]);
    tube.rotation.set(sg * 0.7, 0, -0.45);
  }
  if (d.turret !== 'round') {
    const bx = Math.min(...poly.map((p) => p[0])) - 0.3, bw = d.tw * 0.8;
    for (const [x, y, z, w, h, dd] of [[bx, d.th * 0.5, 0, 0.05, 0.05, bw], [bx, d.th * 0.05, 0, 0.05, 0.05, bw], [bx + 0.3, d.th * 0.05, bw / 2, 0.6, 0.05, 0.05], [bx + 0.3, d.th * 0.05, -bw / 2, 0.6, 0.05, 0.05],
      [bx + 0.3, d.th * 0.5, bw / 2, 0.6, 0.05, 0.05], [bx + 0.3, d.th * 0.5, -bw / 2, 0.6, 0.05, 0.05], [bx, d.th * 0.27, bw / 2, 0.05, d.th * 0.45, 0.05], [bx, d.th * 0.27, -bw / 2, 0.05, d.th * 0.45, 0.05]])
      add(new THREE.BoxGeometry(w, h, dd), M.dark, housing, [x, y, z]);
    add(new THREE.BoxGeometry(0.5, d.th * 0.3, bw * 0.7), M.dark, housing, [bx + 0.3, d.th * 0.2, 0]); // stowed kit
  }
  if (spec.reward) addDragon(add, M, housing, [-d.tl * 0.16, d.th + 0.02, d.tw * 0.04], 1.3);
  if (spec.cls === 'light' || d.gunR < 0.07) add(new THREE.BoxGeometry(0.42, 0.05, 0.42), paint, housing, [d.tl * 0.05, d.th + 0.22, -d.tw * 0.22]).rotation.x = -0.9;
  const ant = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-d.tl * 0.45, d.th, d.tw * 0.3), new THREE.Vector3(-d.tl * 0.5, d.th + 1.8, d.tw * 0.3)]), new THREE.LineBasicMaterial({ color: 0x222222 }));
  housing.add(ant);

  // Gun: elevation pivot -> recoiling barrel
  const gun = new THREE.Group();
  gun.position.set(tf + 0.1, d.th * 0.45, 0);
  turret.add(gun);
  const barrel = new THREE.Group();
  gun.add(barrel);
  const gl = d.gunLen, gr = d.gunR;
  add(cylX(gr * 1.2, gr * 1.3, gl * 0.32), paint, barrel, [gl * 0.16, 0, 0], false);
  add(cylX(gr * 1.6, gr * 1.6, gl * 0.1, 18), paint, barrel, [gl * 0.38, 0, 0], false);
  add(cylX(gr, gr * 1.1, gl * 0.58), paint, barrel, [gl * 0.72, 0, 0], false);
  if (d.turret === 'wedge') add(cylX(gr * 1.15, gr * 1.15, gl * 0.05), M.steel, barrel, [gl * 0.995, 0, 0], false);
  else {
    add(new THREE.BoxGeometry(gr * 3.2, gr * 2.4, gr * 2.6), M.dark, barrel, [gl - gr * 0.6, 0, 0]);
    for (const sg of [-1, 1]) add(new THREE.BoxGeometry(gr * 0.6, gr * 2.2, gr * 3.2), M.dark, barrel, [gl - gr * 1.1 + sg * gr * 0.9, 0, 0]);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(gl + 0.05, 0, 0);
  barrel.add(muzzle);

  // Soft contact shadow so the tank sits on the ground
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.25, d.W * 1.35).rotateX(-Math.PI / 2), contactShadowMat());
  blob.position.y = 0.06;
  blob.renderOrder = 2;
  root.add(blob);

  // Fewer draw calls: merge the static parts of each moving group by material.
  const merged = [...mergeGroup(barrel, [], H + d.th * 0.45), ...mergeGroup(turret, [gun], H), ...mergeGroup(body, [turret], 0)];
  const trackMeshes = tracks.map((tm) => merged.find((m) => m.material === tm));
  return { root, body, turret, gun, barrel, muzzle, proxies, visuals: merged, tracks, trackMeshes, wheels, paint, trackEnds: [tx0, tx1, R] };
}

function mergeGroup(group, keep, yOff = 0) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), victims = [];
  group.traverse((o) => {
    if (!o.isMesh || o.userData.zone) return;
    for (let p = o.parent; p && p !== group; p = p.parent) if (keep.includes(p)) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + yOff, h = Math.sin(p.getX(i) * 3.1 + p.getZ(i) * 2.3) * 0.08;
      const k = Math.min(1, Math.max(0, (y - 0.15) / 1.1 + h));      // 0 = muddy bottom, 1 = clean
      col[i * 3] = 0.62 + 0.38 * k; col[i * 3 + 1] = 0.55 + 0.45 * k; col[i * 3 + 2] = 0.45 + 0.55 * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    victims.push(o);
  });
  victims.forEach((o) => { o.parent?.remove(o); o.geometry.dispose(); });
  const out = [];
  for (const [mat, geos] of buckets) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    out.push(mesh);
    geos.forEach((g) => g.dispose());
  }
  return out;
}

// ---------------------------------------------------------------- vehicle simulation
const G = 9.81;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const GROUND = { 0: [1, 1], 4: [1, 1], 1: [0.62, 0.7], 2: [0.45, 0.55], 3: [0.85, 0.9], 5: [1.08, 1.05] }; // [speed factor, traction]
const ICE = [0.92, 0.42]; // frozen river: fast but slippery
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

export class Vehicle {
  constructor(game, specKey, { x, z, heading = 0, team, name }) {
    this.game = game;
    this.world = game.world;
    this.key = specKey;
    this.spec = SPECS[specKey];
    this.team = team ?? this.spec.team;
    this.name = name || this.spec.name;
    const m = buildModel(this.spec, this.team, game.world.theme);
    Object.assign(this, m);
    this.proxies.forEach((p) => (p.userData.vehicle = this));
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(x, this.world.heightAt(x, z), z);
    this.heading = heading;
    this.vL = 0; this.vR = 0; this.vSide = 0; this.speed = 0; this.yawRate = 0;
    this.pitch = 0; this.roll = 0; this.pitchV = 0; this.rollV = 0; this.prevSpeed = 0;
    this.turretYaw = 0; this.gunPitch = 0; this.turretRate = 0;
    this.hp = this.spec.hp;
    this.stats = { damage: 0, kills: 0, blocked: 0, hits: 0, shots: 0, received: 0 };
    this.lastFire = -99;
    this.tracksBroken = [false, false];
    this.trackRepairAt = 0;
    this.kitReadyAt = 0;
    this.spottedBy = [0, 0]; // time until which each team sees this vehicle
    this.alive = true;
    this.reloadLeft = 0;
    this.dispersion = this.spec.disp * 2;
    this.ammo = 'AP';
    this.input = { throttle: 0, steer: 0, aim: null };
    this.radius = this.spec.dims.L * 0.46;
    this.cls = this.spec.cls;
    this.mass = this.spec.mass || 50;
    this.spLeft = this.spec.ammo.SP?.count || 0;
    this.climb = 0.95 + 0.6 * (this.mass / 70);              // tallest obstacle the tank can crawl over (m)
    this.diag = Math.hypot(this.spec.dims.L / 2, this.spec.dims.W / 2);
    this.recoil = 9;
    this.trackPhase = [0, 0];
    this.markDist = [0, 0];
    this.update(0.001);
  }

  get center() { return tmpV.set(this.pos.x, this.pos.y + this.spec.dims.H * 0.75, this.pos.z).clone(); }
  forward(out = new THREE.Vector3()) { return out.set(Math.cos(this.heading), 0, -Math.sin(this.heading)); }
  right(out = new THREE.Vector3()) { return out.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  update(dt) {
    const s = this.spec, w = this.world, d = s.dims;
    const fwd = this.forward(), rgt = this.right();
    const gk = w.groundAt(this.pos.x, this.pos.z), gt = gk === 2 && w.theme?.water === 'ice' ? ICE : GROUND[gk] || GROUND[0];
    let { throttle: th, steer } = this.alive ? this.input : { throttle: 0, steer: 0 };
    // car-like reverse: backing up while steering left swings the tank toward its left
    if (this.input.carReverse && (th < 0 || (th === 0 && this.speed < -1))) steer = -steer;
    const immobile = this.tracksBroken[0] || this.tracksBroken[1];
    if (immobile) { th = 0; steer = 0; if (this.game.time >= this.trackRepairAt) this.repairTracks(); }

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
    let want = th > 0 ? th * s.maxF * gt[0] : th * s.maxR * gt[0];
    want *= 1 - 0.3 * Math.abs(steer);                         // turning bleeds speed
    const speeding = Math.abs(want) > Math.abs(this.speed) && Math.sign(want || 1) === Math.sign(this.speed || want || 1);
    const rate = (speeding ? s.accel * gt[1] : 8 * gt[1]) * dt;
    this.speed += Math.max(-rate, Math.min(rate, want - this.speed));
    const gAlong = -G * slopeSin * 0.55;                        // gravity along the slope
    if (Math.abs(gAlong) > 0.6 || Math.abs(this.speed) > 0.2) this.speed += gAlong * dt;
    // crawling over rocks: the hull's weight grinds on them; lighter tanks get bounced around more
    if (bump > 0.05) {
      this.speed *= Math.exp(-dt * (0.5 + 1.6 * bump) * (0.7 + 0.3 * this.mass / 60));
      if (bump > this.lastBump + 0.04 && Math.abs(this.speed) > 1.5) this.pitchV += (Math.random() - 0.5) * Math.abs(this.speed) * 0.05 * (50 / this.mass);
    }
    this.lastBump = bump;

    // --- steering: direct and linear; turns only while the key is held
    const yawMax = s.yaw * gt[1] * (Math.abs(this.speed) > 2 ? 0.85 : 1);
    const yawTarget = steer * yawMax;
    this.yawRate += (yawTarget - this.yawRate) * Math.min(1, dt * 16);
    if (!steer && Math.abs(this.yawRate) < 0.02) this.yawRate = 0;
    this.heading -= this.yawRate * dt;
    // track speeds (for animation, sound and marks)
    const half = (d.W * 0.85) / 2;
    this.vL = this.speed + this.yawRate * half;
    this.vR = this.speed - this.yawRate * half;
    // side slip on steep cross-slopes
    if (Math.abs(sideSin) > 0.42) this.vSide += G * sideSin * 0.45 * dt;
    this.vSide *= Math.exp(-3.5 * dt);

    const nx = this.pos.x + fwd.x * this.speed * dt + rgt.x * this.vSide * dt;
    const nz = this.pos.z + fwd.z * this.speed * dt + rgt.z * this.vSide * dt;
    this.pos.x = nx; this.pos.z = nz;
    this.collide(dt);
    const lim = MAP / 2 - 12;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));

    // --- suspension: settle on the terrain, squat on acceleration, dive on braking
    const ground = Math.max((hf + hb) / 2, (ml + mr) / 2 - 0.1, w.heightAt(this.pos.x, this.pos.z) + belly);
    this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 12);
    const a = dt > 0 ? (this.speed - this.prevSpeed) / dt : 0;
    this.prevSpeed = this.speed;
    const pT = Math.atan2(hf - hb, d.L * 0.9) + Math.max(-0.05, Math.min(0.05, a * 0.006));
    const rT = Math.atan2(hl - hr, d.W * 0.9) + Math.max(-0.03, Math.min(0.03, this.yawRate * this.speed * 0.004));
    this.pitchV += ((pT - this.pitch) * 70 - this.pitchV * 10) * dt;
    this.rollV += ((rT - this.roll) * 80 - this.rollV * 11) * dt;
    this.pitch += this.pitchV * dt;
    this.roll += this.rollV * dt;
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.roll, this.heading, this.pitch, 'YZX');
    this.root.updateMatrixWorld(true);

    // --- turret and gun follow the aim point at limited speed
    if (this.alive && this.input.aim) this.aimAt(this.input.aim, dt);
    this.turret.rotation.y = this.turretYaw;
    this.gun.rotation.z = this.gunPitch;

    // --- dispersion: blooms with movement/turret rotation, shrinks while holding still
    const target = s.disp * (1 + (s.bloom || 1) * (0.11 * Math.abs(this.speed) + 1.1 * Math.abs(this.turretRate) + 0.6 * Math.abs(this.yawRate)));
    if (target > this.dispersion) this.dispersion += (target - this.dispersion) * Math.min(1, dt * 10);
    else this.dispersion += (target - this.dispersion) * (1 - Math.exp((-dt * 2.3) / s.aimTime));
    if (this.reloadLeft > 0) this.reloadLeft = Math.max(0, this.reloadLeft - dt);

    // --- running gear visuals
    [this.vL, this.vR].forEach((v, i) => {
      const dist = v * dt;
      this.tracks[i].map.offset.x -= dist / 1.2;
      this.markDist[i] += Math.abs(dist);
    });
    this.recoil += dt;
    const k = this.recoil < 0.05 ? this.recoil / 0.05 : Math.max(0, 1 - (this.recoil - 0.05) / 0.6) ** 2;
    this.barrel.position.x = -0.5 * k * (this.spec.blast || 1);
  }

  collide() {
    const d = this.spec.dims, hl = d.L / 2, hw = d.W / 2, f = this.forward(), rg = this.right();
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
    // other tanks: two circles along each hull
    const mine = this.hullCircles();
    for (const o of this.game.vehicles) {
      if (o === this) continue;
      if ((this.pos.x - o.pos.x) ** 2 + (this.pos.z - o.pos.z) ** 2 > (this.diag + o.diag) ** 2) continue;
      const theirs = o.hullCircles();
      for (const a of mine) for (const b of theirs) {
        const dx = a.x - b.x, dz = a.z - b.z, rr = a.r + b.r, dd = Math.hypot(dx, dz);
        if (dd >= rr || dd < 1e-3) continue;
        const share = o.alive ? this.mass / (this.mass + o.mass) : 0; // heavier tank shoves the lighter one
        const push = (rr - dd) / dd;
        this.pos.x += dx * push * (1 - share); this.pos.z += dz * push * (1 - share);
        if (o.alive) { o.pos.x -= dx * push * share; o.pos.z -= dz * push * share; }
        const into = -((dx * f.x + dz * f.z) / dd) * Math.sign(this.speed);
        if (into > 0) this.speed *= 1 - 0.5 * into;
      }
    }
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
    const ang = disc >= 0 ? Math.atan((v * v - Math.sqrt(disc)) / (G * dist)) : Math.PI / 4;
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
    const dYaw = Math.atan2(Math.sin(wantYaw - this.turretYaw), Math.cos(wantYaw - this.turretYaw));
    const stepY = s.turretSpeed * dt;
    const prev = this.turretYaw;
    this.turretYaw += Math.max(-stepY, Math.min(stepY, dYaw));
    this.turretRate = dt > 0 ? (this.turretYaw - prev) / dt : 0;
    const stepP = s.elevSpeed * dt;
    this.gunPitch += Math.max(-stepP, Math.min(stepP, pitch - this.gunPitch));
    this.aimError = Math.abs(wrapA(yaw - this.turretYaw)) + Math.abs(pitch - this.gunPitch);
    this.elevLimited = pitch === s.elev[0] || pitch === s.elev[1];
  }

  muzzleRay() {
    this.root.updateMatrixWorld(true);
    const o = this.muzzle.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3(1, 0, 0).transformDirection(this.muzzle.matrixWorld).normalize();
    return { origin: o, dir: d };
  }

  /** Returns a shell launch (origin + velocity) with dispersion applied, or null while reloading. */
  fire() {
    if (!this.alive || this.reloadLeft > 0) return null;
    if (this.ammo === 'SP' && this.spLeft <= 0) this.ammo = 'AP';
    const am = this.spec.ammo[this.ammo];
    if (this.ammo === 'SP') this.spLeft--;
    const { origin, dir } = this.muzzleRay();
    const a = Math.atan(this.dispersion / 100) * Math.sqrt(Math.random()), t = Math.random() * Math.PI * 2;
    const u = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const v = new THREE.Vector3().crossVectors(u, dir).normalize();
    dir.addScaledVector(u, Math.tan(a) * Math.cos(t)).addScaledVector(v, Math.tan(a) * Math.sin(t)).normalize();
    this.reloadLeft = this.spec.reload;
    this.lastFire = this.game.time;
    this.recoil = 0;
    this.dispersion *= 1.9;
    const kick = 0.6 * (this.spec.blast || 1) * Math.sqrt(55 / (this.mass || 55)); // big guns rock light hulls hardest
    this.pitchV += kick * Math.cos(this.turretYaw);
    this.rollV -= kick * Math.sin(this.turretYaw);
    return { origin, dir: dir.clone(), vel: dir.multiplyScalar(am.speed), ammoType: this.ammo, ammo: am, owner: this };
  }

  /** A hit on the drive sprocket or idler knocks the track off: the hull can't move until repaired. */
  breakTrack(side) {
    if (!this.alive) return;
    const fresh = !this.tracksBroken[side];
    this.tracksBroken[side] = true;
    this.trackRepairAt = this.game.time + 15;   // crew repairs it on their own after 15 s
    if (this.trackMeshes[side]) this.trackMeshes[side].visible = false;
    if (fresh) this.game.onDetrack?.(this, side);
  }
  repairTracks() {
    this.tracksBroken = [false, false];
    this.trackMeshes.forEach((m) => m && (m.visible = true));
  }
  get immobile() { return this.tracksBroken[0] || this.tracksBroken[1]; }
  /** Repair kit: instant fix, then a 30 s cooldown. */
  useKit() {
    if (!this.alive || !this.immobile || this.game.time < this.kitReadyAt) return false;
    this.repairTracks();
    this.kitReadyAt = this.game.time + 30;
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
    for (const m of this.visuals) if (m.material !== materials().glass) m.material = wreck;
    for (const t of this.tracks) t.color?.set?.(0x222222);
  }

  dispose() {
    this.root.parent?.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.tracks.forEach((t) => { t.map.dispose(); t.dispose(); });
  }
}
