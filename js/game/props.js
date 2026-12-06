import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { paperMaterial, paperize } from './paper.js';

// ---------------------------------------------------------------- helpers
function boxUV(geo, scale = 0.5) {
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
/** Collects transformed geometries per material and merges them into a few meshes. */
class Batch {
  constructor() { this.map = new Map(); }
  add(geo, mat, matrix, uvScale = 0.5, worldUV = true) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(matrix);
    if (worldUV) g = boxUV(g, uvScale);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g = paperize(g, { lines: !!mat.userData?.paper, strokes: !!mat.userData?.paper });   // drawn panel lines on painted card
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }
  build(scene, { shadow = true, blockers = null } = {}) {
    const out = [];
    for (const [mat, geos] of this.map) {
      const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
      m.castShadow = shadow; m.receiveShadow = true;
      scene.add(m);
      if (blockers) blockers.push(m);
      out.push(m);
      geos.forEach((g) => g.dispose());
    }
    return out;
  }
}
const M4 = (x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

const MATSET = {};
export function propMaterials(theme) {
  const key = theme?.key || 'valley';
  if (MATSET[key]) return MATSET[key];
  const P = theme?.paper || { wall: ['#e9dfc8'], roof: '#b06a4e', rock: '#a3a097' };
  const flat = (col, o = {}) => paperMaterial(col, { vertexColors: false, ...o });   // plain painted card
  const tinted = (o = {}) => paperMaterial(0xffffff, { ink: 0, ...o });                // colour from vertex/instance colours
  const MATS = (MATSET[key] = {
    theme,
    plaster: flat(P.wall[0]),
    brick: flat('#a65a43'),
    roof: flat(P.roof),
    wood: flat('#8a6a4c'),
    stone: flat('#aaa49a'),
    dark: flat('#2e2c2a', { ink: 0.4 }),
    rock: tinted({ ink: 0, fold: 1 }),
    sand: flat(theme?.sand ?? 0x8c7d5c),
    steel: flat('#6c6e6b'),
    trunk: tinted(),
    pine: tinted(),
    leaf: tinted(),
    frond: tinted({ side: THREE.DoubleSide }),
    trunkcrown: tinted(),
    grass: paperMaterial(0xffffff, { vertexColors: false, ink: 0 }),
    wire: new THREE.LineBasicMaterial({ color: 0x2a2826 }),
    snowcap: flat('#f1f4f5'),
  });
  return MATS;
}

// ---------------------------------------------------------------- rocks
function rockGeometry(noise, k, R) {
  let g = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, v = new THREE.Vector3(), o = k * 17.3;
  const radius = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = noise(v.x * 1.6 + o, v.y * 1.6) + 0.6 * noise(v.y * 2.3, v.z * 2.3 + o) + 0.3 * noise(v.z * 4.1 + o, v.x * 4.1);
    const r = 1 + n * 0.22;
    radius[i] = r;
    v.multiplyScalar(r);
    v.y *= 0.72;
    if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.25; // flat base
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g = g.toNonIndexed();
  g.computeVertexNormals();                                  // flat facets: chunky paper rock
  const radius2 = new Float32Array(g.attributes.position.count).fill(1);
  const nrm = g.attributes.normal, col = new Float32Array(g.attributes.position.count * 3), uv = new Float32Array(g.attributes.position.count * 2);
  const base = new THREE.Color(), moss = new THREE.Color(R.top);
  const gp = g.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    v.fromBufferAttribute(gp, i);
    const tone = R.base + 0.08 * noise(Math.floor(i / 3) * 0.37 + o, 1.7);
    const crev = 1;
    base.setRGB(Math.min(1, tone * R.tone[0] * crev), Math.min(1, tone * R.tone[1] * crev), Math.min(1, tone * R.tone[2] * crev), THREE.SRGBColorSpace);
    const up = nrm.getY(i);
    if (up > 0.45) base.lerp(moss, Math.min(1, (up - 0.45) * 2.4) * R.topAmount * (0.6 + 0.4 * noise(v.x * 2.2, v.z * 2.2 + o)));
    col.set([base.r, base.g, base.b], i * 3);
    uv[i * 2] = Math.atan2(v.z, v.x) * 0.6; uv[i * 2 + 1] = v.y * 0.9;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function addRocks(world, okSpot, count) {
  const M = propMaterials(world.theme), rng = world.rng;
  const variants = [0, 1, 2].map((k) => ({ geo: rockGeometry((x, y) => world.noise(x, y), k, world.theme.rock), list: [] }));
  for (const vv of variants) { vv.geo.computeBoundingBox(); const bb = vv.geo.boundingBox; vv.top = bb.max.y; vv.rad = (bb.max.x - bb.min.x + bb.max.z - bb.min.z) / 4; }
  for (let tries = 0, clusters = 0; clusters < count && tries < 3000; tries++) {
    const x = (rng() - 0.5) * world.size * 0.9, z = (rng() - 0.5) * world.size * 0.9;
    if (!okSpot(x, z)) continue;
    clusters++;
    const big = 1.6 + rng() * rng() * 4;
    const pieces = [[x, z, big]];
    for (let j = 0, n = 1 + Math.floor(rng() * 4); j < n; j++) {
      const a = rng() * 6.283, d = big * (0.9 + rng() * 0.8);
      pieces.push([x + Math.cos(a) * d, z + Math.sin(a) * d, big * (0.2 + rng() * 0.35)]);
    }
    for (const [px, pz, sc] of pieces) {
      const vv = variants[Math.floor(rng() * 3)];
      const s = new THREE.Vector3(sc * (0.8 + rng() * 0.5), sc * (0.7 + rng() * 0.6), sc * (0.8 + rng() * 0.5));
      const y = world.heightAt(px, pz) + s.y * 0.12;
      vv.list.push(M4(px, y, pz, rng() * 6.283, (rng() - 0.5) * 0.25, (rng() - 0.5) * 0.25, s.x, s.y, s.z));
      // solid core a bit smaller than the visible rock; h = height above the ground (low rocks can be driven over)
      const core = vv.rad * (s.x + s.z) * 0.5;
      if (sc > 0.35) world.colliders.push({ x: px, z: pz, r: core * 0.78, rb: core * 1.15, h: s.y * (0.12 + vv.top) * 0.9, kind: 'rock' });
    }
  }
  for (const vv of variants) {
    const im = new THREE.InstancedMesh(vv.geo, M.rock, vv.list.length);
    vv.list.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = im.receiveShadow = true;
    world.scene.add(im);
    world.blockers.push(im);
  }
}

// ---------------------------------------------------------------- vegetation (faceted low poly)
function tint(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(col, p.getX(i), p.getY(i), p.getZ(i), i); col.convertSRGBToLinear(); c.set([col.r, col.g, col.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/**
 * Faceted low-poly shape: weld the vertices, nudge each shared vertex once (so the surface stays closed),
 * then split into flat triangles so every facet catches the light on its own.
 */
function lowpoly(geo, amt, rng, squash = 0.6) {
  let g = geo.index ? geo : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + (rng() - 0.5) * amt, p.getY(i) + (rng() - 0.5) * amt * squash, p.getZ(i) + (rng() - 0.5) * amt);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
/** Colour per triangle (all three vertices alike), with access to the facet normal — crisp low-poly shading. */
function faceTint(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(d.clone().sub(a)).normalize(); // counter-clockwise winding = outward normal
    fn(col, (a.x + b.x + d.x) / 3, (a.y + b.y + d.y) / 3, (a.z + b.z + d.z) / 3, n);
    col.convertSRGBToLinear();
    for (let k = 0; k < 3; k++) c.set([col.r, col.g, col.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const shade = (c, base, k, hue = 0) => c.setRGB(Math.min(1, base[0] * k * (1 + hue)), Math.min(1, base[1] * k), Math.min(1, base[2] * k * (1 - hue)));
const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
const cyl = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg, 1).translate(0, h / 2, 0);

export function treeSpecies(rng, theme) {
  const P = theme.pine, L = theme.leaf;
  const SNOW = [0.8, 0.84, 0.88];
  const bark = (r0, r1, h, seg, col) => faceTint(lowpoly(cyl(r0, r1, h, seg), 0.04, rng), (c, x, y, z, n) => shade(c, col, 0.8 + 0.25 * Math.max(0, n.x * 0.6 + n.z * 0.4)));
  // conifer: stacked faceted cones; snow settles on the upward facets
  const conifer = ({ tiers, base, top, h, r, col, snow }) => {
    const parts = [];
    for (let i = 0; i < tiers; i++) {
      const f = i / (tiers - 1), y = base + (top - base) * f, rr = r * (1 - f * 0.78), hh = h * (1 - f * 0.35);
      const cone = lowpoly(new THREE.ConeGeometry(rr, hh, 7, 2).rotateY(rng() * 3), 0.28 * rr, rng, 0.35);
      // colour each tier in its own frame: snow lies on its upper half (the part the tier above doesn't shade)
      parts.push(faceTint(cone, (c, x, ly, z, n) => {
        if (snow && n.y > 0.35 && ly > -hh * 0.16) return c.setRGB(...SNOW);
        const lit = 0.72 + 0.3 * Math.max(0, n.y) + 0.12 * Math.max(0, n.x);
        shade(c, col, lit * (0.9 + 0.14 * (i % 2)));
      }).translate((rng() - 0.5) * 0.15, y + hh / 2, (rng() - 0.5) * 0.15));
    }
    return merge(parts);
  };
  // broadleaf: a cluster of faceted blobs, sunlit on top, darker underneath
  const blobs = (list, col, { flat = 1, dry = 0 } = {}) => faceTint(merge(list.map(([x, y, z, r]) => lowpoly(new THREE.IcosahedronGeometry(r, 1).scale(1, flat, 1).translate(x, y, z), r * 0.22, rng))),
    (c, x, y, z, n) => { const k = 0.62 + 0.38 * Math.max(0, n.y) + 0.1 * Math.max(0, n.x); shade(c, col, k, dry * (n.y > 0.5 ? 0.15 : 0)); });
  const make = {
    pine: () => ({ group: 0, trunk: bark(0.14, 0.26, 3.6, 6, [0.55, 0.42, 0.32]), crown: conifer({ tiers: 5, base: 1.6, top: 6.2, h: 2.6, r: 2.3, col: P }), crownMat: 'pine' }),
    fir: () => ({ group: 0, trunk: bark(0.12, 0.22, 3.2, 6, [0.5, 0.4, 0.32]), crown: conifer({ tiers: 7, base: 1.2, top: 8.6, h: 2.4, r: 1.7, col: [P[0] * 0.85, P[1] * 0.95, P[2] * 1.1] }), crownMat: 'pine' }),
    snowpine: () => ({ group: 0, trunk: bark(0.14, 0.26, 3.6, 6, [0.5, 0.42, 0.36]), crown: conifer({ tiers: 5, base: 1.6, top: 6.4, h: 2.6, r: 2.4, col: P, snow: true }), crownMat: 'pine' }),
    snowfir: () => ({ group: 0, trunk: bark(0.12, 0.22, 3.2, 6, [0.5, 0.42, 0.36]), crown: conifer({ tiers: 7, base: 1.2, top: 8.8, h: 2.4, r: 1.8, col: [P[0] * 0.8, P[1] * 0.9, P[2] * 1.1], snow: true }), crownMat: 'pine' }),
    leaf: () => {
      const trunk = merge([bark(0.22, 0.36, 4.2, 6, [0.5, 0.4, 0.3]),
        faceTint(lowpoly(cyl(0.07, 0.14, 2.4, 5).rotateZ(-0.75).translate(0.2, 3.0, 0), 0.02, rng), (c) => c.setRGB(0.48, 0.38, 0.29)),
        faceTint(lowpoly(cyl(0.07, 0.13, 2.1, 5).rotateZ(0.8).rotateY(2.2).translate(-0.1, 3.3, 0.1), 0.02, rng), (c) => c.setRGB(0.48, 0.38, 0.29))]);
      const crown = blobs([[0, 5.6, 0, 2.2], [1.6, 5.0, 0.4, 1.6], [-1.4, 5.3, -0.5, 1.7], [0.3, 6.9, -0.3, 1.5], [-0.4, 4.7, 1.3, 1.4], [0.6, 4.9, -1.3, 1.3]], L);
      return { group: 1, trunk, crown, crownMat: 'leaf' };
    },
    birch: () => {
      const trunk = faceTint(lowpoly(cyl(0.12, 0.2, 6.2, 6), 0.03, rng), (c, x, y) => (Math.sin(y * 7.3) > 0.82 ? c.setRGB(0.16, 0.15, 0.13) : c.setRGB(0.74, 0.72, 0.68)));
      const crown = blobs([[0, 6.4, 0, 1.4], [0.7, 5.4, 0.3, 1.1], [-0.6, 5.7, -0.4, 1.15], [0.1, 7.3, 0.1, 0.95], [-0.2, 4.7, 0.6, 0.9]], [L[0] * 1.25, L[1] * 1.2, L[2] * 0.9], { flat: 1.25 });
      return { group: 1, trunk, crown, crownMat: 'leaf' };
    },
    bare: () => {
      // forked dead tree: trunk plus two levels of branches
      const br = [];
      const branch = (x, y, z, len, r, tilt, yaw, depth) => {
        const g = cyl(r * 0.45, r, len, 4).rotateZ(tilt).rotateY(yaw).translate(x, y, z);
        br.push(lowpoly(g, 0.02, rng));
        if (depth > 0) {
          const ex = x + Math.sin(tilt) * -len * Math.cos(yaw), ey = y + Math.cos(tilt) * len, ez = z + Math.sin(tilt) * len * Math.sin(yaw);
          for (let k = 0; k < 2; k++) branch(ex, ey, ez, len * 0.6, r * 0.5, tilt + (k ? 0.5 : -0.5), yaw + (rng() - 0.5) * 1.6, depth - 1);
        }
      };
      for (let i = 0; i < 4; i++) branch(0, 2.6 + i * 0.7, 0, 1.6 + rng() * 0.8, 0.1, 0.7 + rng() * 0.3, (i / 4) * Math.PI * 2 + rng(), 1);
      const trunk = bark(0.16, 0.32, 5.4, 6, [0.42, 0.37, 0.33]);
      const crown = faceTint(merge(br), (c, x, y, z, n) => (n.y > 0.8 && theme.snowfall ? c.setRGB(...SNOW) : c.setRGB(0.4, 0.35, 0.31)));
      return { group: 1, trunk, crown, crownMat: 'trunkcrown' };
    },
    palm: () => {
      // curved, ringed trunk and drooping, folded fronds
      const seg = [];
      let x = 0;
      for (let i = 0; i < 8; i++) { seg.push(cyl(0.22, 0.27, 0.98, 6).rotateZ(-0.05 - i * 0.025).translate(x, i * 0.92, 0)); x += 0.05 + i * 0.018; }
      const trunk = faceTint(merge(seg), (c, px, y, z, n) => { const r = 0.62 + 0.2 * Math.abs(n.y) + 0.08 * ((y * 1.1) % 1); c.setRGB(r * 0.95, r * 0.78, r * 0.58); });
      const fr = [];
      for (let i = 0; i < 13; i++) {
        const a = (i / 13) * Math.PI * 2 + rng() * 0.3, len = 3.2 + rng() * 0.9;
        const g = new THREE.PlaneGeometry(len, 1.25, 5, 2).translate(len / 2, 0, 0);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const u = p.getX(k) / len, v = p.getY(k); p.setXYZ(k, p.getX(k), -u * u * 1.8 - Math.abs(v) * 0.25, v * (1 - u * 0.7)); }
        fr.push(g.rotateY(a).translate(x, 7.35, 0));
      }
      const crown = faceTint(merge(fr), (c, px, y, z, n) => shade(c, L, 0.7 + 0.35 * Math.abs(n.y), y < 6.6 ? 0.25 : 0));
      return { group: 0, trunk, crown, crownMat: 'frond' };
    },
    acacia: () => {
      const trunk = merge([bark(0.14, 0.24, 3.0, 5, [0.5, 0.4, 0.32]),
        faceTint(lowpoly(cyl(0.07, 0.12, 2.1, 5).rotateZ(0.65).translate(0.15, 2.8, 0), 0.02, rng), (c) => c.setRGB(0.48, 0.38, 0.3)),
        faceTint(lowpoly(cyl(0.07, 0.12, 2.1, 5).rotateZ(-0.65).rotateY(0.6).translate(-0.15, 2.8, 0.05), 0.02, rng), (c) => c.setRGB(0.48, 0.38, 0.3))]);
      // flat umbrella canopy: squashed faceted discs
      const crown = blobs([[0, 4.75, 0, 2.6], [1.7, 4.45, 0.6, 1.7], [-1.6, 4.55, -0.5, 1.8]], L, { flat: 0.28, dry: 1 });
      return { group: 1, trunk, crown, crownMat: 'leaf' };
    },
    cherry: () => {
      // sakura: a short, leaning, forked trunk under a wide, layered cloud of blossom
      const B = [0.42, 0.3, 0.27];
      const trunk = merge([bark(0.2, 0.34, 2.6, 6, B).rotateZ(0.12),
        faceTint(lowpoly(cyl(0.08, 0.17, 2.6, 5).rotateZ(-0.95).translate(0.35, 2.3, 0.1), 0.03, rng), (c) => c.setRGB(...B)),
        faceTint(lowpoly(cyl(0.08, 0.16, 2.4, 5).rotateZ(0.9).rotateY(2.4).translate(-0.2, 2.5, -0.1), 0.03, rng), (c) => c.setRGB(...B)),
        faceTint(lowpoly(cyl(0.06, 0.12, 2.0, 5).rotateZ(0.7).rotateY(-1.1).translate(0, 2.7, 0.3), 0.03, rng), (c) => c.setRGB(...B))]);
      const pink = [0.97, 0.7, 0.78];
      const crown = faceTint(merge([[0, 4.3, 0, 2.3], [2.1, 3.8, 0.5, 1.7], [-2, 4.0, -0.6, 1.8], [0.5, 5.1, -0.4, 1.6], [-0.6, 3.6, 1.8, 1.5], [0.8, 3.7, -1.9, 1.5], [-1.4, 4.9, 1.0, 1.2]]
        .map(([x, y, z, r]) => lowpoly(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.72, 1).translate(x, y, z), r * 0.22, rng))),
      (c, x, y, z, n) => { const k = 0.7 + 0.32 * Math.max(0, n.y) + 0.08 * Math.max(0, n.x), w = n.y > 0.55 ? 0.08 : 0; c.setRGB(Math.min(1, pink[0] * k + w), Math.min(1, pink[1] * k + w), Math.min(1, pink[2] * k + w)); });
      return { group: 1, trunk, crown, crownMat: 'leaf' };
    },
    matsu: () => {
      // garden pine: a leaning, twisting trunk, branches reaching out sideways, each ending in a flat cloud of needles
      const Bk = [0.4, 0.31, 0.26], col = [P[0] * 1.3, P[1] * 1.45, P[2] * 1.05];
      const lean = (rng() - 0.5) * 0.5, wood = [bark(0.2, 0.34, 2.4, 6, Bk).rotateZ(lean)];
      const topX = -Math.sin(lean) * 2.4, pads = [];
      const n = 3 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rng() * 0.8, t = 1.05 + rng() * 0.35, len = 1.7 + rng() * 0.9, y0 = 1.6 + i * 0.55 + rng() * 0.3;
        const sx = topX * (y0 / 2.4);
        wood.push(faceTint(lowpoly(cyl(0.06, 0.13, len, 5).rotateZ(t).rotateY(a).translate(sx, y0, 0), 0.02, rng), (c) => c.setRGB(...Bk)));
        const ex = sx - Math.sin(t) * Math.cos(a) * len, ey = y0 + Math.cos(t) * len, ez = Math.sin(t) * Math.sin(a) * len;
        const r = 1.15 + rng() * 0.55;
        pads.push(lowpoly(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.34, 1).translate(ex, ey + 0.25, ez), r * 0.15, rng));
      }
      pads.push(lowpoly(new THREE.IcosahedronGeometry(1.5, 1).scale(1, 0.38, 1).translate(topX, 3.4, 0), 0.2, rng));
      const crown = faceTint(merge(pads), (c, x, y, z, nn) => shade(c, col, 0.62 + 0.42 * Math.max(0, nn.y) + 0.08 * Math.max(0, nn.x)));
      return { group: 0, trunk: merge(wood), crown, crownMat: 'leaf' };
    },
    cactus: () => {
      // saguaro: ribbed column with two raised arms
      const rib = (r, h) => cyl(r, r * 1.05, h, 8);
      const arms = [];
      for (const [s, y0, h] of [[1, 1.6, 1.4], [-1, 2.3, 1.1]]) {
        arms.push(new THREE.CylinderGeometry(0.2, 0.2, 0.75, 8).rotateZ(Math.PI / 2).translate(s * 0.55, y0, 0));
        arms.push(rib(0.19, h).translate(s * 0.92, y0, 0));
        arms.push(new THREE.SphereGeometry(0.19, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(s * 0.92, y0 + h, 0));
      }
      const col = [0.33, 0.5, 0.26];
      const trunk = faceTint(merge([rib(0.32, 4.1), new THREE.SphereGeometry(0.32, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 4.1, 0)]), (c, x, y, z, n) => shade(c, col, 0.75 + 0.25 * Math.max(0, n.x * 0.7 + n.y * 0.5)));
      const crown = faceTint(merge(arms), (c, x, y, z, n) => shade(c, col, 0.75 + 0.25 * Math.max(0, n.x * 0.7 + n.y * 0.5)));
      return { group: 1, trunk, crown, crownMat: 'leaf' };
    },
  };
  return theme.trees.map((k) => make[k]());
}

/** Bush shapes per map: a few faceted, slightly flattened clumps; snow settles on top on the winter map. */
function bushGeometry(TH, rng) {
  const B = TH.bush;
  const clumps = TH.key === 'desert'
    ? [[0, 0.45, 0, 0.75], [0.65, 0.35, 0.2, 0.55], [-0.55, 0.32, -0.25, 0.6], [0.1, 0.3, 0.7, 0.45]]
    : [[0, 0.55, 0, 0.95], [0.8, 0.42, 0.25, 0.65], [-0.75, 0.4, -0.3, 0.72], [0.15, 0.38, 0.85, 0.55], [-0.2, 0.9, -0.2, 0.55]];
  const g = merge(clumps.map(([x, y, z, r]) => lowpoly(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.8, 1).translate(x, y, z), r * 0.25, rng)));
  return faceTint(g, (c, x, y, z, n) => {
    if (TH.key === 'snow' && n.y > 0.5 && y > 0.88) return c.setRGB(0.88, 0.91, 0.94);
    const k = 0.6 + 0.4 * Math.max(0, n.y) + 0.12 * Math.max(0, n.x);
    shade(c, TH.key === 'snow' ? [0.22, 0.3, 0.24] : B, k, TH.key === 'desert' && n.y > 0.6 ? 0.12 : 0);
  });
}

export function addGrassAndBushes(world, quality, avoid, okSpot) {
  const M = propMaterials(world.theme), rng = world.rng, TH = world.theme;
  // grass tufts: two crossed cards, normals up so they light like the ground
  // folded paper blades: a few thin three-sided spikes leaning outward
  const blades = [];
  for (let i = 0; i < 5; i++) { const ang = (i / 5) * Math.PI * 2 + 0.4; blades.push(new THREE.ConeGeometry(0.09, 0.55 + (i % 2) * 0.25, 3).translate(0, 0.3, 0).rotateZ(0.35).rotateY(ang).translate(Math.cos(ang) * 0.12, 0, -Math.sin(ang) * 0.12).toNonIndexed()); }
  const tuft = mergeGeometries(blades);
  tuft.computeVertexNormals();
  const n = Math.round(TH.grass.count * quality * 0.6);
  const grass = new THREE.InstancedMesh(tuft, M.grass, n);
  const col = new THREE.Color();
  let k = 0;
  for (let tries = 0; k < n && tries < n * 6; tries++) {
    const x = (rng() - 0.5) * world.size * 0.92, z = (rng() - 0.5) * world.size * 0.92;
    const t = world.groundAt(x, z);
    if ((t !== 0 && t !== 4) || world.noise(x * 0.05, z * 0.05) < (TH.key === 'valley' ? -0.15 : 0.15) || avoid(x, z)) continue;
    const s = 0.7 + rng() * 0.7;
    grass.setMatrixAt(k, M4(x, world.heightAt(x, z) - 0.05, z, rng() * 6.283, 0, 0, s, s * (0.8 + rng() * 0.5), s));
    col.setHSL(TH.grass.hue + (t === 4 ? -0.05 : 0) + rng() * 0.04, TH.grass.sat, TH.grass.light + rng() * 0.2, THREE.SRGBColorSpace);
    grass.setColorAt(k++, col);
  }
  grass.count = k;
  grass.receiveShadow = true;
  world.scene.add(grass);

  const bushGeo = bushGeometry(TH, rng);
  // Bushes give camouflage: scattered singles plus bush lines along forest edges and slopes
  const spots = [];
  for (let tries = 0; spots.length < 380 && tries < 20000; tries++) {
    const x = (rng() - 0.5) * world.size * 0.9, z = (rng() - 0.5) * world.size * 0.9;
    if (!okSpot(x, z, 30) || avoid(x, z)) continue;
    const t = world.groundAt(x, z);
    if (t === 2 || t === 5) continue;
    const line = rng() < 0.55, n = line ? 3 + Math.floor(rng() * 5) : 1, a = rng() * Math.PI;
    for (let k = 0; k < n; k++) {
      const bx = x + Math.cos(a) * k * 3.6, bz = z + Math.sin(a) * k * 3.6;
      if (world.groundAt(bx, bz) === 2 || avoid(bx, bz)) continue;
      spots.push([bx, bz, 1.5 + rng() * 1.1]);
    }
  }
  const nb = spots.length;
  const bushes = new THREE.InstancedMesh(bushGeo, M.leaf, Math.max(1, nb));
  const out = [];
  let j = 0;
  for (const [x, z, s] of spots) {
    bushes.setMatrixAt(j, M4(x, world.heightAt(x, z) - 0.25, z, rng() * 6.283, 0, 0, s * 1.15, s * (0.9 + rng() * 0.25), s * 1.15));
    bushes.setColorAt(j++, new THREE.Color().setHSL(0.08 + rng() * 0.06, 0.15, 0.85 + rng() * 0.2));
    out.push({ x, z, r: s * 1.25, i: j - 1 });
  }
  bushes.count = j;
  bushes.castShadow = bushes.receiveShadow = true;
  world.scene.add(bushes);
  world.bushMesh = bushes;
  // see-through stand-ins for the bushes the player sits in (World.seeThroughBushes): same shape, 60% opaque
  world.bushGhosts = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(bushGeo, paperMaterial(0xffffff, { ink: 0 }));
    m.material.transparent = true; m.material.opacity = 0.6; m.material.depthWrite = false;
    m.matrixAutoUpdate = false; m.visible = false; m.castShadow = true; m.renderOrder = 2;
    world.scene.add(m);
    return m;
  });
  return out;
}

// ---------------------------------------------------------------- houses
const HOUSE_COLORS = {
  valley: { walls: ['#f3eee4', '#ecd9b0', '#d9dfe0', '#eccbb6'], shutters: ['#3f5f3a', '#2f4f6f', '#7a3a2a', '#4a4038'] },
  desert: { walls: ['#fff0dc', '#f4dcb8', '#f1d3b0'], shutters: ['#2f6f8f', '#6a4a2a', '#8a3a2a'], awnings: ['#b5442e', '#2e6e8e', '#c8a24a'] },
  snow: { walls: ['#f0ece4', '#e4e0d8', '#eadfcd'], shutters: ['#7a3a2a', '#3f5f3a', '#2f4f6f'] },
  canyon: { walls: ['#9c7a5a', '#8a6a4c', '#a88a64'], shutters: ['#5a3f2c', '#6e4a30', '#4a3a2c'] },
};
/** Extra house materials per map: wall colour variants, painted shutters, trim, glass, doors, awnings. */
function houseMaterials(world) {
  const M = propMaterials(world.theme), T = world.theme;
  if (M.house) return M.house;
  const C = HOUSE_COLORS[T.key] || HOUSE_COLORS.valley;
  const flat = (col, o = {}) => paperMaterial(col, { vertexColors: false, ...o });
  const walls = (T.paper?.wall || C.walls).map((col) => flat(col));
  const painted = (col) => flat(col);
  M.house = {
    walls,
    shutters: C.shutters.map(painted),
    awnings: (C.awnings || ['#b5442e']).map((col) => flat(col, { side: THREE.DoubleSide })),
    trim: flat(T.key === 'desert' ? '#e2cfae' : '#f0ebe0'),
    glass: flat('#2c3a46', { ink: 0, roughness: 0.6 }),
    glassLit: paperMaterial('#ffd08a', { vertexColors: false, ink: 0, emissive: 0xffa94a, emissiveIntensity: 1.6 }),
    door: painted(T.key === 'desert' ? '#6b4a2e' : '#5a3f2c'),
    timber: painted('#8a6a4a'),
    clay: flat('#b4683e'),
  };
  return M.house;
}

export function addHouse(world, x, z, yaw, ruined, style = 'euro') {
  const M = propMaterials(world.theme), HM = houseMaterials(world), rng = world.rng, B = new Batch();
  const adobe = style === 'adobe', alpine = style === 'alpine', shack = style === 'shack';   // shack: weathered plank miners' hut
  const floors = shack ? 1 : adobe ? (rng() < 0.35 ? 2 : 1) : alpine ? (rng() < 0.7 ? 2 : 1) : rng() < 0.3 ? 2 : 1;
  const FH = shack ? 2.6 : 2.9, W = shack ? 5.5 + rng() * 2.5 : 7 + rng() * 3, D = shack ? 4.6 + rng() * 1.6 : 6 + rng() * 2.2, H = FH * floors + 0.2, t = 0.36;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const local = (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
  const ys = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2], [0, 0]].map(([a, b]) => world.heightAt(...local(a, b)));
  const avg = ys.reduce((a, v) => a + v, 0) / ys.length;
  // stand level, a little above the average ground; the stone plinth fills the slope below
  const y0 = Math.max(avg + 0.2, Math.max(...ys) - 1.0), yMin = Math.min(...ys) - 0.4;
  const brick = style === 'euro' && rng() < 0.3;
  const wallMat = brick ? M.brick : HM.walls[Math.floor(rng() * HM.walls.length)];
  const shutterMat = !adobe && rng() < 0.65 ? HM.shutters[Math.floor(rng() * HM.shutters.length)] : null;
  const root = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
  const put = (geo, mat, m, uv) => B.add(geo, mat, root.clone().multiply(m), uv);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  put(box(W + 0.24, y0 - yMin, D + 0.24), M.stone, M4(0, (y0 + yMin) / 2, 0), 0.6);
  // walls: alternating solid and opening columns; openings repeat on every floor (door on the ground floor at the front)
  const walls = [
    { len: W, m: M4(0, 0, D / 2 - t / 2), open: W > 8.6 ? ['w', 'd', 'w', 'w'] : ['w', 'd', 'w'] },
    { len: W, m: M4(0, 0, -D / 2 + t / 2), open: ['w', 'w'] },
    { len: D - 2 * t, m: M4(W / 2 - t / 2, 0, 0, Math.PI / 2), open: ['w'] },
    { len: D - 2 * t, m: M4(-W / 2 + t / 2, 0, 0, Math.PI / 2), open: rng() < 0.6 ? ['w'] : [] },
  ];
  const collapsed = ruined ? Math.floor(rng() * 4) : -1;
  const upperMat = alpine && floors === 2 ? HM.timber : wallMat;
  walls.forEach((wl, wi) => {
    const n = wl.open.length, seg = wl.len / (n * 2 + 1);
    for (let i = 0; i < n * 2 + 1; i++) {
      const cx = -wl.len / 2 + seg * (i + 0.5);
      let top = H;
      if (ruined) top = wi === collapsed ? H * (0.15 + rng() * 0.3) : rng() < 0.45 ? H * (0.45 + rng() * 0.5) : H;
      const piece = (yA, yB) => {
        if (yB - yA < 0.05) return;
        // alpine houses: masonry ground floor, timber above
        if (upperMat !== wallMat && yB > FH && yA < FH) { piece(yA, FH); piece(FH, yB); return; }
        put(box(seg + 0.01, yB - yA, t), yA >= FH - 0.01 ? upperMat : wallMat, wl.m.clone().multiply(M4(cx, y0 + (yA + yB) / 2, 0)), 0.45);
      };
      if (i % 2 === 0) { piece(0, top); continue; }
      const kind = wl.open[(i - 1) / 2];
      let yA = 0;
      for (let f = 0; f < floors; f++) {
        const door = kind === 'd' && f === 0;
        const sill = f * FH + (door ? 0 : 0.95), lintel = f * FH + (door ? 2.2 : 2.15);
        if (top <= sill) break;
        piece(yA, sill);
        yA = Math.min(lintel, top);
        if (top < lintel - 0.3) break;
        const at = (lx, ly, lz) => wl.m.clone().multiply(M4(cx + lx, y0 + ly, lz));
        const ow = seg * 0.92, oh = lintel - sill, ft = 0.09;
        if (door) {
          put(box(ow * 0.9, oh - 0.05, 0.08), HM.door, at(0, sill + oh / 2, 0), 0.5);
          for (const s of [-1, 1]) put(box(ft, oh, t + 0.06), HM.trim, at(s * (ow / 2), sill + oh / 2, 0), 0.5);
          put(box(ow + 0.2, ft, t + 0.06), HM.trim, at(0, lintel, 0), 0.5);
          put(box(ow + 0.4, 0.18, 0.7), M.stone, at(0, -0.09, t / 2 + 0.35), 0.6); // step
        } else {
          if (adobe) {
            put(box(ow, oh, 0.05), M.dark, at(0, sill + oh / 2, -t * 0.25), 0.5);
            put(box(ow + 0.5, 0.16, t + 0.16), M.wood, at(0, lintel + 0.08, 0), 0.5); // wooden lintel beam
          } else {
            put(box(ow, oh, 0.04), !ruined && rng() < 0.45 ? HM.glassLit : HM.glass, at(0, sill + oh / 2, -t * 0.1), 0.5);
            put(box(0.06, oh, 0.08), HM.trim, at(0, sill + oh / 2, -t * 0.05), 0.5);          // mullion
            put(box(ow, 0.06, 0.08), HM.trim, at(0, sill + oh * 0.6, -t * 0.05), 0.5);        // transom
            for (const s of [-1, 1]) put(box(ft, oh, t + 0.05), HM.trim, at(s * (ow / 2 - ft / 2), sill + oh / 2, 0), 0.5);
            put(box(ow, ft, t + 0.05), HM.trim, at(0, lintel - ft / 2, 0), 0.5);
            put(box(ow + 0.25, 0.08, t + 0.22), alpine ? HM.timber : M.stone, at(0, sill, 0.06), 0.5); // sill
            if (shutterMat && !(ruined && rng() < 0.5)) for (const s of [-1, 1]) put(box(ow * 0.5, oh, 0.05), shutterMat, at(s * (ow * 0.75 + 0.04), sill + oh / 2, t / 2 + 0.04), 0.5);
          }
        }
      }
      piece(yA, top);
    }
  });
  if (!adobe && !ruined) {
    // stone quoins on plaster corners and a band between the floors
    if (!brick) for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let k = 0; k * 0.55 < Math.min(H, FH) - 0.2; k++)
      put(box(k % 2 ? 0.55 : 0.4, 0.5, k % 2 ? 0.4 : 0.55), M.stone, M4(cx * (W / 2 - 0.15), y0 + 0.28 + k * 0.55, cz * (D / 2 - 0.15)), 0.6);
    if (floors === 2) put(box(W + 0.12, 0.16, D + 0.12), alpine ? HM.timber : HM.trim, M4(0, y0 + FH, 0), 0.5);
  }
  const roofOn = !ruined || rng() < 0.75;
  if (adobe) {
    if (roofOn) {
      put(box(W + 0.1, 0.3, D + 0.1), wallMat, M4(0, y0 + H + 0.15, 0), 0.45);
      for (const [px, pz, w, d] of [[0, D / 2, W + 0.1, 0.3], [0, -D / 2, W + 0.1, 0.3], [W / 2, 0, 0.3, D], [-W / 2, 0, 0.3, D]])
        if (!ruined || rng() < 0.7) put(box(w, 0.55, d), wallMat, M4(px, y0 + H + 0.55, pz), 0.45);
      for (let k = 0; k <= Math.floor(W / 1.1); k++) for (const sz of [-1, 1]) put(new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6).rotateX(Math.PI / 2), M.wood, M4(-W / 2 + 0.4 + k * 1.1, y0 + H - 0.15, sz * (D / 2 + 0.25)), 0.5);
      if (rng() < 0.4) put(new THREE.SphereGeometry(1.4, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), wallMat, M4(W * 0.2, y0 + H + 0.3, 0), 0.45);
      // outside stair to the roof along one end wall
      const steps = Math.round(H / 0.32), sx = rng() < 0.5 ? 1 : -1;
      for (let k = 0; k < steps; k++) put(box(0.9, 0.32 * (k + 1), 0.42), wallMat, M4(sx * (W / 2 + 0.45), y0 + 0.16 * (k + 1), -D / 2 + 0.5 + k * 0.42), 0.45);
    }
    if (!ruined && rng() < 0.7) { // cloth awning over the door on two poles
      const aw = HM.awnings[Math.floor(rng() * HM.awnings.length)];
      put(new THREE.PlaneGeometry(2.6, 1.6).rotateX(-Math.PI / 2 + 0.28), aw, M4(0, y0 + 2.45, D / 2 + 0.8), 0.5);
      for (const s of [-1, 1]) put(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 5), M.wood, M4(s * 1.25, y0 + 1.15, D / 2 + 1.5), 0.5);
    }
    for (let k = 0; k < 3; k++) put(new THREE.LatheGeometry([[0, 0], [0.24, 0.05], [0.32, 0.3], [0.22, 0.6], [0.14, 0.66]].map(([a, b]) => new THREE.Vector2(a, b)), 7), HM.clay, M4(-W / 2 + 0.7 + k * 0.65, y0, D / 2 + 0.45), 0.5);
  } else if (roofOn) {
    // gable roof with overhangs, fascia and barge boards; alpine roofs are steeper and carry a thick snow layer
    const pitch = alpine ? 0.72 : 0.6, over = 0.55, half = D / 2 + over, slope = half / Math.cos(pitch), rise = half * Math.tan(pitch), RL = W + 0.9;
    const gableMat = alpine ? HM.timber : wallMat;
    for (const s of [-1, 1]) {
      const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, (D / 2) * Math.tan(pitch))]);
      put(new THREE.ExtrudeGeometry(tri, { depth: t, bevelEnabled: false }), gableMat, M4(s * (W / 2 - t / 2), y0 + H, 0, Math.PI / 2).multiply(M4(0, 0, -t / 2)), 0.45);
      const strips = 4;
      for (let k = 0; k < strips; k++) {
        const sx = -RL / 2 + (RL / strips) * (k + 0.5);
        if (ruined && rng() < 0.4) continue;
        put(box(RL / strips + 0.01, alpine ? 0.32 : 0.14, slope), M.roof, M4(sx, y0 + H + rise / 2 - over * Math.tan(pitch) + 0.05, s * (half / 2 - over / 2 + over / 2), 0, s * pitch), 0.35);
      }
      put(box(RL, 0.22, 0.06), M.wood, M4(0, y0 + H - over * Math.tan(pitch) + 0.02, s * (half - 0.02)), 0.5); // fascia
      for (let k = 0; k <= Math.floor(W / 0.9); k++) put(box(0.12, 0.14, slope * 0.98), M.wood, M4(-W / 2 + k * 0.9 + 0.2, y0 + H + rise / 2 - over * Math.tan(pitch) - 0.1, s * half / 2, 0, s * pitch), 0.5);
    }
    for (const e of [-1, 1]) for (const s of [-1, 1]) put(box(0.08, 0.26, slope), M.wood, M4(e * (RL / 2), y0 + H + rise / 2 - over * Math.tan(pitch) + 0.02, s * half / 2, 0, s * pitch), 0.5); // barge boards
    put(box(RL + 0.1, 0.18, 0.3), M.roof, M4(0, y0 + H + rise - over * Math.tan(pitch) + 0.05, 0), 0.4);
    // chimney with a cap
    const chx = W * (rng() < 0.5 ? 0.25 : -0.25), chz = -D * 0.12;
    put(box(0.7, 1.9, 0.7), M.brick, M4(chx, y0 + H + rise * 0.75, chz), 0.45);
    put(box(0.9, 0.12, 0.9), M.stone, M4(chx, y0 + H + rise * 0.75 + 1, chz), 0.6);
    if (alpine && floors === 2 && !ruined) { // wooden balcony on the upper floor
      put(box(W * 0.7, 0.14, 1.1), HM.timber, M4(0, y0 + FH + 0.05, D / 2 + 0.55), 0.5);
      for (let k = 0; k <= 8; k++) put(box(0.07, 0.9, 0.07), HM.timber, M4(-W * 0.35 + (W * 0.7 * k) / 8, y0 + FH + 0.55, D / 2 + 1.05), 0.5);
      put(box(W * 0.7, 0.08, 0.1), HM.timber, M4(0, y0 + FH + 1.0, D / 2 + 1.05), 0.5);
    }
  } else {
    for (let k = 0; k < 5; k++) put(box(0.14, 0.16, D * (0.5 + rng() * 0.5)), M.wood, M4((rng() - 0.5) * W * 0.8, y0 + H * (0.4 + rng() * 0.5), 0, 0, (rng() - 0.5) * 0.9, (rng() - 0.5) * 0.4), 0.5);
  }
  // rubble
  if (ruined) {
    for (let k = 0; k < 26; k++) {
      const inside = rng() < 0.5, a = rng() * 6.283;
      const lx = inside ? (rng() - 0.5) * W * 0.7 : Math.cos(a) * (W / 2 + 0.5 + rng() * 1.5);
      const lz = inside ? (rng() - 0.5) * D * 0.7 : Math.sin(a) * (D / 2 + 0.5 + rng() * 1.5);
      const s = 0.25 + rng() * 0.6;
      const [wx, wz] = local(lx, lz);
      const gy = inside ? y0 : world.heightAt(wx, wz);
      put(rng() < 0.5 ? box(s * 1.4, s * 0.7, s) : new THREE.IcosahedronGeometry(s * 0.7, 0), rng() < 0.6 ? wallMat : M.stone,
        M4(lx, gy + s * 0.25, lz, rng() * 3, rng() * 0.6, rng() * 0.6), 0.45);
    }
  }
  B.build(world.scene, { blockers: world.blockers });
  // colliders along the walls
  const ring = [];
  for (let u = -W / 2; u <= W / 2; u += 1.2) ring.push([u, -D / 2], [u, D / 2]);
  for (let v = -D / 2 + 1.2; v < D / 2; v += 1.2) ring.push([-W / 2, v], [W / 2, v]);
  for (const [lx, lz] of ring) { const [cx, cz] = local(lx, lz); world.colliders.push({ x: cx, z: cz, r: 0.75, kind: 'wall' }); }
  return { x, z, r: Math.hypot(W, D) / 2 };
}

// ---------------------------------------------------------------- battlefield clutter
export function addSandbags(world, cx, cz, radius, angle) {
  const M = propMaterials(world.theme), rng = world.rng, B = new Batch();
  const bag = new THREE.CapsuleGeometry(0.22, 0.42, 3, 8).rotateZ(Math.PI / 2).scale(1, 0.75, 1.05);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
    const a = angle + (i - 4) * 0.075 + (row % 2) * 0.035;
    const x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
    B.add(bag, M.sand, M4(x, world.heightAt(x, z) + 0.16 + row * 0.3, z, -a + Math.PI / 2 + (rng() - 0.5) * 0.15), 0.8);
    if (row === 0 && i % 2 === 0) world.colliders.push({ x, z, r: 0.6, rb: 1.1, h: 0.85, kind: 'bags' });
  }
  B.build(world.scene, { blockers: world.blockers });
}
export function addRoadside(world, pts) {
  const M = propMaterials(world.theme), rng = world.rng, BR = world.breakables;
  const post = new THREE.BoxGeometry(0.14, 1.3, 0.14), rail = new THREE.BoxGeometry(2.6, 0.1, 0.06);
  const pole = new THREE.CylinderGeometry(0.11, 0.15, 7.5, 7), bar = new THREE.BoxGeometry(0.12, 0.12, 1.8);
  const poles = [];
  let fenceOn = false, dist = 0, lastPole = -999;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx, yaw = Math.atan2(-dz, dx);
    for (let s = 0; s < len; s += 2.6) {
      dist += 2.6;
      if (Math.floor(dist / 40) % 3 === 0 !== fenceOn) fenceOn = !fenceOn;
      const px = ax + dx * s, pz = az + dz * s;
      if (fenceOn) for (const side of [-1, 1]) {
        const fx = px + nx * 6.5 * side, fz = pz + nz * 6.5 * side, fy = world.heightAt(fx, fz);
        if (world.groundAt(fx, fz) === 2) continue;
        // one section: a post and the two rails running to the next post
        const it = BR.item({ seg: [fx, fz, fx + dx * 2.6, fz + dz * 2.6], y: fy, color: '#8a6a4c', chips: 6 });
        BR.part(it, post, M.wood, M4(fx, fy + 0.55, fz, yaw + (rng() - 0.5) * 0.2, (rng() - 0.5) * 0.15));
        if (rng() < 0.85) for (const h of [0.45, 0.95]) BR.part(it, rail, M.wood, M4(fx + dx * 1.3, fy + h, fz + dz * 1.3, yaw, 0, (rng() - 0.5) * 0.12));
      }
      if (dist - lastPole >= 32) {
        lastPole = dist;
        const qx = px - nx * 8.5, qz = pz - nz * 8.5, qy = world.heightAt(qx, qz);
        if (world.groundAt(qx, qz) === 2) continue;
        const it = BR.item({ x: qx, z: qz, y: qy, r: 0.2, tall: 7, color: '#8a6a4c', chips: 9, wires: [] });
        BR.part(it, pole, M.wood, M4(qx, qy + 3.6, qz, 0, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08));
        BR.part(it, bar, M.wood, M4(qx, qy + 6.9, qz, yaw));
        it.top = new THREE.Vector3(qx, qy + 6.95, qz);
        poles.push(it);
      }
    }
  }
  // sagging wires between poles: a span drops when either of its poles breaks
  for (let i = 1; i < poles.length; i++) {
    const A = poles[i - 1], Bp = poles[i];
    if (A.top.distanceTo(Bp.top) > 60) continue;
    const wire = [];
    for (const off of [-0.7, 0.7]) {
      const a = A.top.clone(), b = Bp.top.clone();
      const n = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x).normalize().multiplyScalar(off);
      a.add(n); b.add(n);
      for (let k = 0; k < 8; k++) {
        const t0 = k / 8, t1 = (k + 1) / 8;
        const p0 = a.clone().lerp(b, t0), p1 = a.clone().lerp(b, t1);
        p0.y -= Math.sin(t0 * Math.PI) * 0.8; p1.y -= Math.sin(t1 * Math.PI) * 0.8;
        wire.push(p0, p1);
      }
    }
    BR.wire(A, Bp, wire);
    const span = BR.wireSpans[BR.wireSpans.length - 1];
    A.wires.push(span); Bp.wires.push(span);
  }
}

export function addClouds(scene, rng, C = { count: 34, opacity: 0.3, color: 0xffffff }) {
  const tex = TX.cloud(), clouds = [];
  for (let i = 0; i < C.count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: C.color, transparent: true, opacity: C.opacity + rng() * 0.25, fog: false, depthWrite: false }));
    s.scale.set(260 + rng() * 200, 110 + rng() * 60, 1);
    s.position.set((rng() - 0.5) * 2600, 380 + rng() * 220, (rng() - 0.5) * 2600);
    scene.add(s);
    clouds.push(s);
  }
  return clouds;
}
