/**
 * Papercraft look: matte cardstock materials with a fine fibre grain, drawn panel lines on flat faces and
 * darker "fold" strokes on chamfered edges. Geometry is tagged per planar face (paperize), so the same
 * material works on tanks, buildings and props, and survives merging.
 */
import * as THREE from 'three';

/**
 * Tag a geometry's flat faces for the paper shader.
 *  faceUv   : position inside its planar face, in metres (from the face's corner)
 *  faceSize : the face's size in metres; (-1,-1) marks a narrow fold/chamfer strip; (0,0) means "no lines"
 * Options: lines (panel outline + inset line on big rectangular faces), strokes (darken narrow strips).
 */
export function paperize(geo, { lines = true, strokes = true } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = p.count;
  const fu = new Float32Array(n * 2), fs = new Float32Array(n * 2);
  if (lines || strokes) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nr = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const groups = new Map();
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      nr.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      const area = nr.length() / 2;
      if (area < 1e-9) continue;
      nr.normalize();
      const key = `${Math.round(nr.x * 25)},${Math.round(nr.y * 25)},${Math.round(nr.z * 25)},${Math.round(nr.dot(a) * 40)}`;
      let G = groups.get(key);
      if (!G) groups.set(key, (G = { n: nr.clone(), tris: [], area: 0 }));
      G.tris.push(i); G.area += area;
    }
    const t = new THREE.Vector3(), bt = new THREE.Vector3(), v = new THREE.Vector3();
    for (const G of groups.values()) {
      t.crossVectors(Math.abs(G.n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), G.n).normalize();
      bt.crossVectors(G.n, t).normalize();
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const i of G.tris) for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(p, i + k);
        const u = v.dot(t), w = v.dot(bt);
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w);
      }
      const W = u1 - u0, H = v1 - v0, lo = Math.min(W, H), hi = Math.max(W, H);
      let sx = 0, sy = 0;
      if (strokes && lo < 0.075 && hi > lo * 3) { sx = -1; sy = -1; }                    // chamfer / fold strip
      else if (lines && lo > 0.12 && G.area / (W * H) > 0.9) { sx = W; sy = H; }          // rectangular panel
      for (const i of G.tris) for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(p, i + k);
        fu[(i + k) * 2] = v.dot(t) - u0; fu[(i + k) * 2 + 1] = v.dot(bt) - v0;
        fs[(i + k) * 2] = sx; fs[(i + k) * 2 + 1] = sy;
      }
    }
  }
  g.setAttribute('faceUv', new THREE.BufferAttribute(fu, 2));
  g.setAttribute('faceSize', new THREE.BufferAttribute(fs, 2));
  return g;
}

const SHADER_HEAD = `
  varying vec2 vFU; varying vec2 vFS; varying vec3 vOP;
  float pHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float pNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

/**
 * Matte cardstock material. `grain` scales the fibre texture, `ink` the strength of drawn lines,
 * `fold` how much darker chamfer strips are (a light "folded edge").
 */
export function paperMaterial(color, { map = null, emissive = 0x000000, emissiveIntensity = 1, grain = 1, ink = 1, fold = 0.74, roughness = 1, side = THREE.FrontSide, vertexColors = true, scale = 1, camo = null } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, map, emissive, emissiveIntensity, roughness, metalness: 0, vertexColors, side });
  m.userData.paper = { grain, ink, fold, scale };
  m.onBeforeCompile = (sh) => {
    if (camo) { sh.uniforms.pCamoA = { value: new THREE.Color(camo[0]) }; sh.uniforms.pCamoB = { value: new THREE.Color(camo[1]) }; sh.uniforms.pCamoS = { value: camo[2] ?? 0.8 }; }
    sh.uniforms.pGrain = { value: grain }; sh.uniforms.pInk = { value: ink }; sh.uniforms.pFold = { value: fold }; sh.uniforms.pScale = { value: scale };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 faceUv; attribute vec2 faceSize; varying vec2 vFU; varying vec2 vFS; varying vec3 vOP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFU = faceUv; vFS = faceSize; vOP = position;
        #ifdef USE_INSTANCING
          vOP = (instanceMatrix * vec4(position, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float pGrain; uniform float pInk; uniform float pFold; uniform float pScale;` + (camo ? 'uniform vec3 pCamoA; uniform vec3 pCamoB; uniform float pCamoS;' : '') + SHADER_HEAD)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${camo && camo[3] === 'stripes' ? `{
          // diagonal band camo: wide slanted stripes with slightly wavy edges
          float sb = (vOP.x * 0.62 + vOP.y * 1.0 - vOP.z * 0.18) * pCamoS + pNoise(vOP * 0.8) * 0.55;
          float fb = fract(sb * 0.5);
          if (fb > 0.66) diffuseColor.rgb = pCamoB; else if (fb > 0.56) diffuseColor.rgb = pCamoA;
        }` : camo ? `{
          // splinter camo: 3D Voronoi cells cut the paint into angular patches with straight edges
          vec3 cp = vOP * pCamoS, ci = floor(cp), cf = fract(cp); float best = 9.0, id = 0.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 o = vec3(float(x), float(y), float(z)), h = ci + o;
            vec3 r = o + vec3(pHash(h), pHash(h + 17.3), pHash(h + 41.7)) * 0.9 - cf;
            float dd = dot(r, r); if (dd < best) { best = dd; id = pHash(h + 7.1); }
          }
          if (id > 0.72) diffuseColor.rgb = pCamoB; else if (id > 0.4) diffuseColor.rgb = pCamoA;
        }` : ''}
        {
          // fibre grain: soft blotches plus fine streaks, like cardstock
          vec3 q = vOP * pScale;
          float fib = pNoise(q * 4.0) * 0.4 + pNoise(q * vec3(55.0, 31.0, 55.0)) * 0.35 + pNoise(q * 160.0) * 0.25;
          // painted cardboard: chalky, slightly uneven matte paint over fibre
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), 0.12) * (1.0 + (fib - 0.5) * 0.24 * pGrain);
          if (vFS.x < -0.5) diffuseColor.rgb *= pFold;
          else if (vFS.x > 0.0) {
            vec2 e = min(vFU, vFS - vFU);
            float d = min(e.x, e.y), fw = max(fwidth(d), 1e-4);
            float outline = 1.0 - smoothstep(0.018, 0.018 + fw * 1.5, d);
            float inset = min(vFS.x, vFS.y) > 0.45 ? 1.0 - smoothstep(fw * 0.6, fw * 1.6 + 0.006, abs(d - 0.09)) : 0.0;
            diffuseColor.rgb *= 1.0 - pInk * (0.36 * outline + 0.3 * inset);
          }
        }`);
  };
  m.customProgramCacheKey = () => (camo ? `paper-camo-${camo[3] || 'splinter'}` : 'paper');
  return m;
}

/** Box with all twelve edges chamfered (folded card look). Size is the outer size. */
export function chamferBox(w, h, d, c = 0.035) {
  c = Math.min(c, w * 0.25, h * 0.25, d * 0.25);
  const x = w / 2 - c, y = h / 2 - c, k = c * 0.6;
  const s = new THREE.Shape();
  s.moveTo(-x + k, -y); s.lineTo(x - k, -y); s.lineTo(x, -y + k); s.lineTo(x, y - k); s.lineTo(x - k, y); s.lineTo(-x + k, y); s.lineTo(-x, y - k); s.lineTo(-x, -y + k); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * c) / 2);
  return g;
}

/** Ink decal (nation emblem and vehicle number) for turret sides. */
const DECALS = {};
export function decalMaterial(nation, number) {
  const key = `${nation}:${number}`;
  if (DECALS[key]) return DECALS[key];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 128);
  const ink = 'rgba(245,240,226,0.92)';
  g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 7; g.lineJoin = 'round';
  const cx = 64, cy = 64;
  if (nation === 'ussr') { // outlined five-point star
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 19 : 46; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath(); g.stroke();
  } else if (nation === 'usa') { // filled star in a ring
    g.beginPath(); g.arc(cx, cy, 48, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 15 : 38; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath(); g.fill();
  } else if (nation === 'germany') { // outlined cross
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(cx - 12, cy - 46); g.lineTo(cx + 12, cy - 46); g.lineTo(cx + 12, cy - 12); g.lineTo(cx + 46, cy - 12); g.lineTo(cx + 46, cy + 12); g.lineTo(cx + 12, cy + 12);
    g.lineTo(cx + 12, cy + 46); g.lineTo(cx - 12, cy + 46); g.lineTo(cx - 12, cy + 12); g.lineTo(cx - 46, cy + 12); g.lineTo(cx - 46, cy - 12); g.lineTo(cx - 12, cy - 12); g.closePath(); g.stroke();
  } else if (nation === 'france') { // painted roundel: blue, white, red rings in muted paper tones
    for (const [r, col] of [[46, 'rgba(58,84,128,0.95)'], [31, ink], [16, 'rgba(160,62,54,0.95)']]) { g.fillStyle = col; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = ink;
  } else if (nation === 'sweden') { // three small crowns in a ring
    g.beginPath(); g.arc(cx, cy, 48, 0, Math.PI * 2); g.stroke();
    for (const [x, y] of [[cx - 18, cy - 14], [cx + 18, cy - 14], [cx, cy + 18]]) {
      g.beginPath(); g.moveTo(x - 13, y + 8); g.lineTo(x - 13, y - 6); g.lineTo(x - 6, y + 1); g.lineTo(x, y - 9); g.lineTo(x + 6, y + 1); g.lineTo(x + 13, y - 6); g.lineTo(x + 13, y + 8); g.closePath(); g.fill();
    }
  } else { // reward: a flame-like chevron
    g.beginPath(); g.moveTo(cx - 40, cy + 30); g.lineTo(cx, cy - 40); g.lineTo(cx + 40, cy + 30); g.lineTo(cx, cy + 6); g.closePath(); g.stroke();
  }
  g.font = '700 64px Rajdhani, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(number), 186, 68, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return (DECALS[key] = m);
}

/** Scrolling track-link texture drawn as paper: plates, link seams, guide horns. */
export function trackTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 32);
  for (let i = 0; i < 4; i++) {
    const x = i * 32;
    g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(x, 0, 3, 32);            // link seam
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x + 6, 4, 20, 24);       // raised plate shadow
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 6, 4, 20, 3);  // plate highlight
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + 13, 12, 6, 8);        // guide horn
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Paper terrain: each ground type is a flat sheet of coloured paper. Per-vertex type weights (w0: layers 0-3,
 * w1: layers 4-5) pick the top sheet; low-frequency noise makes the borders curve like hand-cut paper, and a thin
 * darker line marks every cut edge.
 */
export function paperTerrainMaterial(palette, opts = null) {
  const strata = opts?.strata?.map((h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); });
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const pal = palette.map((h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pal = { value: pal };
    if (strata) sh.uniforms.strata = { value: strata };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 w0; attribute vec2 w1; varying vec4 vW0; varying vec2 vW1; varying vec3 vWP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vW0 = w0; vW1 = w1; vWP = (modelMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 pal[6]; ${strata ? 'uniform vec3 strata[6];' : ''} varying vec4 vW0; varying vec2 vW1; varying vec3 vWP;` + SHADER_HEAD.replace('varying vec2 vFU; varying vec2 vFS; varying vec3 vOP;', ''))
      .replace('#include <map_fragment>', `
        float lw[6]; lw[0] = vW0.x; lw[1] = vW0.y; lw[2] = vW0.z; lw[3] = vW0.w; lw[4] = vW1.x; lw[5] = vW1.y;
        int top = 0; float m1 = -9.0, m2 = -9.0;
        for (int i = 0; i < 6; i++) {
          float w = lw[i] + (pNoise(vec3(vWP.xz * 0.085, float(i) * 7.13)) - 0.5) * 0.24;   // curvy cut edges
          if (w > m1) { m2 = m1; m1 = w; top = i; } else if (w > m2) m2 = w;
        }
        vec3 base = pal[top];${strata ? `
        if (top == 3) {   // layered sandstone: horizontal bands by height, wobbling a little along the cliff
          float yy = vWP.y + (pNoise(vec3(vWP.xz * 0.05, 4.0)) - 0.5) * 2.4 + 40.0;
          int b = int(mod(floor(yy / 2.6), 6.0));
          for (int i = 0; i < 6; i++) if (i == b) base = strata[i];
          float f = fract(yy / 2.6); base *= 1.0 - 0.18 * smoothstep(0.86, 1.0, f);   // dark seam under each band
        }` : ''}
        float gap = m1 - m2, fw = max(fwidth(gap), 1e-4);
        base *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, fw * 2.0 + 0.012, gap));                  // cut-edge line
        float grain = pNoise(vec3(vWP.xz * 0.7, 1.0)) * 0.5 + pNoise(vec3(vWP.xz * 3.3, 5.0)) * 0.3 + pNoise(vec3(vWP.xz * 15.0, 9.0)) * 0.2;
        float blot = pNoise(vec3(vWP.xz * 0.018, 3.0));
        base *= 1.0 + (grain - 0.5) * 0.08 + (blot - 0.5) * 0.08;
        diffuseColor.rgb *= base;`);
  };
  m.customProgramCacheKey = () => (strata ? 'paper-terrain-strata' : 'paper-terrain');
  return m;
}
