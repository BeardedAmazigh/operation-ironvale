/**
 * Poly Haven (polyhaven.com, CC0) textures, served from site/textures/ph/ (see tools/fetch_polyhaven.py).
 * Everything here loads asynchronously: the game starts with its procedural fallbacks and swaps
 * the photo textures in as they arrive, so a slow or failed download never blocks a battle.
 */
import * as THREE from 'three';

const BASE = new URL('../../textures/ph/', import.meta.url).href;
const SMALL = Math.min(innerWidth, innerHeight) < 700;
const imgCache = new Map();

export const phUrl = (name, kind) => `${BASE}${name}_${kind}.jpg`;

function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res, rej) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => res(im);
      im.onerror = () => rej(new Error(`texture failed: ${url}`));
      im.src = url;
    }));
  }
  return imgCache.get(url);
}

const texCache = new Map();
/** A regular repeating texture (diffuse or normal map) for props; resolves to null if it can't load. */
export function phTexture(name, kind, repeat = 1) {
  const key = `${name}:${kind}:${repeat}`;
  if (!texCache.has(key)) {
    texCache.set(key, loadImage(phUrl(name, kind)).then((im) => {
      const t = new THREE.Texture(im);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.anisotropy = 8;
      if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }).catch(() => null));
  }
  return texCache.get(key);
}

/** Swap a material's map/normal map for the Poly Haven versions once they've loaded. */
export function upgradeMaterial(mat, name, { repeat = 1, normalScale = 1, color, normal = true } = {}) {
  Promise.all([phTexture(name, 'diff', repeat), normal ? phTexture(name, 'nor', repeat) : null]).then(([d, n]) => {
    if (!d) return;
    mat.map = d;
    if (n) { mat.normalMap = n; mat.normalScale = new THREE.Vector2(normalScale, normalScale); }
    if (color !== undefined) mat.color.set(color);
    mat.needsUpdate = true;
  });
}

const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function layerData(images, size, fallback, averages) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(size * size * 4 * images.length);
  images.forEach((im, i) => {
    if (im) g.drawImage(im, 0, 0, size, size);
    else { g.fillStyle = fallback[i]; g.fillRect(0, 0, size, size); }
    const px = g.getImageData(0, 0, size, size).data;
    data.set(px, i * size * size * 4);
    if (averages) { // mean linear colour of the layer, used to tint it toward the map's palette
      let r = 0, gg = 0, b = 0, n = 0;
      for (let k = 0; k < px.length; k += 4 * 61) { r += toLin(px[k]); gg += toLin(px[k + 1]); b += toLin(px[k + 2]); n++; }
      averages[i] = [r / n, gg / n, b / n];
    }
  });
  return data;
}
function arrayTexture(data, size, layers, srgb) {
  const t = new THREE.DataArrayTexture(data, size, size, layers);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = size > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = size > 1;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Terrain layer stack: one texture array for colour and one for normals, indexed by ground type.
 * Returns flat-colour placeholders right away and fills `uniforms` with the real arrays when ready.
 */
export function terrainLayers(names, fallbackColors, uniforms, { paletteMatch = 0.85, brightness = 1.15 } = {}) {
  const n = names.length;
  uniforms.tLayers.value = arrayTexture(layerData(new Array(n).fill(null), 1, fallbackColors), 1, n, true);
  uniforms.tNormals.value = arrayTexture(layerData(new Array(n).fill(null), 1, new Array(n).fill('#8080ff')), 1, n, false);
  const settle = (p) => p.catch(() => null);
  const size = SMALL ? 512 : 1024;
  Promise.all(names.map((nm) => settle(loadImage(phUrl(nm, 'diff'))))).then((ims) => {
    if (ims.every((x) => !x)) return;
    const old = uniforms.tLayers.value, avg = [];
    uniforms.tLayers.value = arrayTexture(layerData(ims, size, fallbackColors, avg), size, n, true);
    old.dispose();
    // keep the map's art direction: shift each photo's average colour toward the theme colour for that ground
    const base = uniforms.layerTint.value.map((v) => v.clone());
    avg.forEach((a, i) => {
      if (!ims[i]) return;
      const want = new THREE.Color(fallbackColors[i]); // sRGB hex -> linear
      const k = [want.r / Math.max(a[0], 1e-3), want.g / Math.max(a[1], 1e-3), want.b / Math.max(a[2], 1e-3)].map((x) => (1 - paletteMatch + paletteMatch * x) * brightness);
      uniforms.layerTint.value[i].set(base[i].x * k[0], base[i].y * k[1], base[i].z * k[2]);
    });
  });
  Promise.all(names.map((nm) => settle(loadImage(phUrl(nm, 'nor'))))).then((ims) => {
    if (ims.every((x) => !x)) return;
    const old = uniforms.tNormals.value;
    uniforms.tNormals.value = arrayTexture(layerData(ims, 512, new Array(n).fill('#8080ff')), 512, n, false);
    old.dispose();
  });
}

/** Patch a MeshStandardMaterial so it blends the terrain layers by per-vertex weights (w0 = layers 0-3, w1 = 4-5). */
export function terrainMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 w0; attribute vec2 w1;
        varying vec4 vW0; varying vec2 vW1; varying vec3 vWP; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vW0 = w0; vW1 = w1;
        vWP = (modelMatrix * vec4(position, 1.0)).xyz;
        vWN = normalize(mat3(modelMatrix) * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tLayers; uniform sampler2DArray tNormals;
        uniform vec3 layerTint[6]; uniform float layerScale[6]; uniform float normalStrength;
        varying vec4 vW0; varying vec2 vW1; varying vec3 vWP; varying vec3 vWN;
        // two differently scaled and offset samples hide the tiling of a single photo texture
        vec4 layerSample(sampler2DArray t, vec2 p, float i, float sc) {
          vec2 uv = p / sc;
          vec4 a = texture(t, vec3(uv, i));
          vec4 b = texture(t, vec3(mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.27 + vec2(0.37, 0.71), i));
          return mix(a, b, 0.4);
        }`)
      .replace('#include <map_fragment>', `
        float lw[6]; lw[0] = vW0.x; lw[1] = vW0.y; lw[2] = vW0.z; lw[3] = vW0.w; lw[4] = vW1.x; lw[5] = vW1.y;
        vec3 terrAlb = vec3(0.0), terrN = vec3(0.0); float terrTot = 0.0;
        for (int i = 0; i < 6; i++) {
          float w = lw[i];
          if (w < 0.02) continue;
          terrAlb += layerSample(tLayers, vWP.xz, float(i), layerScale[i]).rgb * layerTint[i] * w;
          terrN += (layerSample(tNormals, vWP.xz, float(i), layerScale[i]).xyz * 2.0 - 1.0) * w;
          terrTot += w;
        }
        terrAlb /= max(terrTot, 1e-3); terrN /= max(terrTot, 1e-3);
        diffuseColor.rgb *= terrAlb;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 Nw = normalize(vWN);
          vec3 Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x);
          vec3 Bw = normalize(cross(Tw, Nw));
          vec3 tn = normalize(vec3(terrN.xy * normalStrength, max(terrN.z, 0.25)));
          normal = normalize((viewMatrix * vec4(normalize(Tw * tn.x + Bw * tn.y + Nw * tn.z), 0.0)).xyz);
        }`);
  };
  mat.customProgramCacheKey = () => 'ph-terrain';
  return mat;
}

/** Triplanar photo texture for rocks (object space, so instanced rocks of any shape have no seams). */
export function triplanarRock(mat, name, scale = 0.9, brightness = 1.6) {
  phTexture(name, 'diff', 1).then((d) => {
    if (!d) return;
    mat.map = d;
    mat.color.setScalar(brightness);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.triScale = { value: scale };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position; vObjN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjP; varying vec3 vObjN; uniform float triScale;')
        .replace('#include <map_fragment>', `
          vec3 bw = pow(abs(normalize(vObjN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          vec3 tp = vObjP * triScale;
          vec4 tx = texture2D(map, tp.zy) * bw.x + texture2D(map, tp.xz) * bw.y + texture2D(map, tp.xy) * bw.z;
          diffuseColor *= tx;`);
    };
    mat.customProgramCacheKey = () => 'ph-rock-tri';
    mat.needsUpdate = true;
  });
}
