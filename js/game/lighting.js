/**
 * Lighting and post-processing: physically based sky (Preetham scattering) that also lights the scene through
 * an image-based environment map, sun glare, ambient occlusion and a light colour grade.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * Scattering sky. `gain` scales its brightness; `env: true` builds the variant used for lighting
 * (no sun disc, since the sun itself is a directional light, and a ground-coloured lower half for bounce light).
 */
export function makeSky(A, sunDir, groundColor, { gain = 1, env = false } = {}) {
  const sky = new Sky();
  const m = sky.material;
  m.uniforms.skyGain = { value: gain };
  m.uniforms.groundCol = { value: new THREE.Color(groundColor) };
  m.fragmentShader = m.fragmentShader
    .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float skyGain;\nuniform vec3 groundCol;')
    .replace('float sundisk = smoothstep( sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta );', env ? 'float sundisk = 0.0;' : 'float sundisk = smoothstep( sunAngularDiameterCos, sunAngularDiameterCos + 0.00002, cosTheta );')
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `retColor *= skyGain;
			// below the horizon fade to the ground's colour (bounce light / hidden by terrain anyway)
			retColor = mix( retColor, groundCol * skyGain * 0.6, smoothstep( 0.0, -0.12, direction.y ) );
			gl_FragColor = vec4( retColor, 1.0 );`);
  const U = m.uniforms;
  U.turbidity.value = A.turbidity; U.rayleigh.value = A.rayleigh;
  U.mieCoefficient.value = A.mie; U.mieDirectionalG.value = A.mieG;
  U.sunPosition.value.copy(sunDir).normalize();
  sky.scale.setScalar(env ? 400 : 3000);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

/** Image-based lighting from the sky: diffuse ambient and reflections that match the sky's colour. */
export function skyEnvironment(renderer, A, sunDir, groundColor) {
  const pm = new THREE.PMREMGenerator(renderer);
  const sc = new THREE.Scene();
  sc.add(makeSky(A, sunDir, groundColor, { gain: A.envGain, env: true }));
  const tex = pm.fromScene(sc, 0.02, 0.1, 1000).texture;
  pm.dispose();
  sc.children[0].geometry.dispose(); sc.children[0].material.dispose();
  return tex;
}

/** Sun glare: a soft halo and a few lens ghosts, hidden automatically when the sun is behind something. */
function flareTex(size, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function makeSunFlare(strength = 1) {
  const light = new THREE.PointLight(0xffffff, 0, 1);  // carrier only (no lighting)
  const lf = new Lensflare();
  const glow = flareTex(256, [[0, 'rgba(255,250,235,1)'], [0.12, 'rgba(255,236,200,0.75)'], [0.45, 'rgba(255,210,150,0.12)'], [1, 'rgba(255,200,140,0)']]);
  const ghost = flareTex(64, [[0, 'rgba(255,255,255,0.0)'], [0.55, 'rgba(200,220,255,0.10)'], [0.8, 'rgba(255,230,200,0.16)'], [1, 'rgba(255,255,255,0)']]);
  const col = new THREE.Color(1, 0.96, 0.88).multiplyScalar(strength);
  lf.addElement(new LensflareElement(glow, 420 * strength, 0, col));
  for (const [s, d] of [[70, 0.35], [110, 0.6], [55, 0.75], [160, 1.0]]) lf.addElement(new LensflareElement(ghost, s, d, new THREE.Color(0.8, 0.85, 1).multiplyScalar(strength)));
  light.add(lf);
  return light;
}

/** Gentle colour grade before tone mapping: a touch of contrast and saturation, warm highlights, vignette. */
export function makeGradePass({ saturation = 1.12, contrast = 1.1, vignette = 0.3, warmth = 0.03 } = {}) {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, saturation: { value: saturation }, contrast: { value: contrast }, vignette: { value: vignette }, warmth: { value: warmth } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float saturation, contrast, vignette, warmth; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        c.rgb = mix(vec3(l), c.rgb, saturation);
        // contrast around mid-grey in a log-ish space so highlights aren't clipped
        c.rgb = max(vec3(0.0), (c.rgb - 0.18) * contrast + 0.18);
        c.rgb *= vec3(1.0 + warmth, 1.0, 1.0 - warmth) ;
        vec2 d = vUv - 0.5;
        c.rgb *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
        gl_FragColor = c;
      }`,
  });
}

/**
 * While an ambient-occlusion pass renders its depth/normal buffer, hide things that shouldn't occlude:
 * alpha-cut grass cards, particles, sprites, lines and transparent surfaces (water, decals, beams).
 */
export function aoSafe(pass, scene) {
  const render = pass.render.bind(pass);
  const hidden = [];
  pass.render = (...args) => {
    scene.traverseVisible((o) => {
      const m = o.material;
      if (o.isPoints || o.isSprite || o.isLine || (m && !Array.isArray(m) && (m.transparent || m.alphaTest > 0)) || o.userData.noAO) { o.visible = false; hidden.push(o); }
    });
    render(...args);
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
  };
  return pass;
}

// ---------------------------------------------------------------- night diorama sky
/** Night setup per map: sky gradient, moonlight, sky fill, fog and exposure (keeps each map's character). */
export const NIGHT = {
  valley: { top: '#0f1834', horizon: '#33476e', fog: '#2c3c5e', fogNear: 260, fogFar: 1300, moon: '#d6defa', moonI: 2.3, hemiSky: '#8fa3d6', hemiGround: '#5d6a52', hemiI: 1.25, env: 0.55, exposure: 1.05, cloud: '#6f7a98' },
  desert: { top: '#141a38', horizon: '#4a4a6e', fog: '#3e4064', fogNear: 280, fogFar: 1400, moon: '#e6e0f2', moonI: 2.4, hemiSky: '#a2a6d4', hemiGround: '#7a6a52', hemiI: 1.25, env: 0.55, exposure: 1.05, cloud: '#7a7894' },
  snow: { top: '#101a36', horizon: '#3b5078', fog: '#34466a', fogNear: 220, fogFar: 1150, moon: '#d2def8', moonI: 2.0, hemiSky: '#9ab0dc', hemiGround: '#8a96a8', hemiI: 1.2, env: 0.5, exposure: 1.0, cloud: '#7a87a6' },
  canyon: { top: '#16163a', horizon: '#5a3f62', fog: '#4a3552', fogNear: 280, fogFar: 1400, moon: '#f2e0d6', moonI: 2.4, hemiSky: '#a99ad0', hemiGround: '#7a4a3c', hemiI: 1.25, env: 0.55, exposure: 1.05, cloud: '#86728e' },
  // Sakura Highlands is the daytime map: blue sky, warm sun, white clouds (day: true switches the sky backdrop)
  sakura: { day: true, top: '#2f86e6', horizon: '#bfe0f7', fog: '#b4d2ec', fogNear: 480, fogFar: 2100, moon: '#fff0d6', moonI: 2.7, hemiSky: '#cfe2ff', hemiGround: '#6a7a48', hemiI: 1.05, env: 0.6, exposure: 0.86, cloud: '#ffffff' },
  // Paradise Island: a warm tropical night under a bright moon; the volcano's lava glows across the island
  island: { top: '#0b1a3c', horizon: '#2d5478', fog: '#264a6a', fogNear: 300, fogFar: 1450, moon: '#dce8ff', moonI: 2.2, hemiSky: '#86a6d6', hemiGround: '#3e5a48', hemiI: 1.2, env: 0.5, exposure: 1.02, cloud: '#6c7c9c' },
  city: { top: '#0f1630', horizon: '#3a4266', fog: '#30395a', fogNear: 240, fogFar: 1200, moon: '#d8dcf2', moonI: 2.2, hemiSky: '#8f9ccc', hemiGround: '#5e5a52', hemiI: 1.2, env: 0.55, exposure: 1.05, cloud: '#727a96' },
};

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Folded paper star (five points, light and dark facets). */
function starTexture() {
  return canvasTex(64, 64, (g) => {
    const pt = (i, r) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; return [32 + Math.cos(a) * r, 32 + Math.sin(a) * r]; };
    for (let i = 0; i < 10; i++) {
      g.beginPath(); g.moveTo(32, 32); g.lineTo(...pt(i, i % 2 ? 11 : 28)); g.lineTo(...pt(i + 1, (i + 1) % 2 ? 11 : 28)); g.closePath();
      g.fillStyle = i % 2 ? '#d8dbe4' : '#f6f6f2'; g.fill();
    }
  });
}
/** Paper cut-out cloud: bumpy top, flat bottom with a little tail, like the references' paper clouds. */
function cloudShape(rng) {
  const s = new THREE.Shape(), W = 1, bumps = 2 + Math.floor(rng() * 3);
  s.moveTo(-W, 0);
  let x = -W;
  for (let i = 0; i < bumps; i++) {
    const w = (2 * W) / bumps, r = w / 2 * (0.8 + rng() * 0.5);
    s.absarc(x + w / 2, r * 0.35, r, Math.PI, 0, true);
    x += w;
  }
  s.lineTo(W + 0.35, -0.05); s.lineTo(W * 0.2, 0); s.lineTo(-W, 0);
  return new THREE.ShapeGeometry(s, 6);
}

/**
 * The night sky as a paper diorama backdrop: a navy gradient dome with paper grain, folded stars,
 * a crescent moon and flat cut-out clouds. Everything is unlit and ignores fog; the group follows the camera.
 */
export function makeNightSky(key, rng = Math.random) {
  const C = NIGHT[key] || NIGHT.valley, grp = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(C.top) }, hor: { value: new THREE.Color(C.horizon) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `#define NIGHTK ${C.day ? '0.0' : '1.0'}
      uniform vec3 top; uniform vec3 hor; varying vec3 vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        float y = vD.y, k = smoothstep(-0.05, 0.55, y);
        vec3 c = mix(hor, top, k);
        vec2 q = vec2(atan(vD.z, vD.x) * 260.0, y * 260.0);
        c *= 0.96 + 0.06 * h(floor(q));                       // paper grain
        float dot2 = step(0.9985, h(floor(q * 0.5) + 3.1)) * smoothstep(0.05, 0.3, y);   // tiny dust stars
        c += vec3(0.6, 0.55, 0.45) * dot2 * 0.35 * NIGHTK;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  grp.add(dome);
  if (C.day) addDaySky(grp, rng);
  else {
    // folded stars
    const starMat = new THREE.SpriteMaterial({ map: starTexture(), fog: false, depthWrite: false, transparent: true });
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2, el = 0.25 + rng() * 0.9, d = 1700;
      const s = new THREE.Sprite(starMat);
      s.position.set(Math.cos(a) * Math.cos(el) * d, Math.sin(el) * d, Math.sin(a) * Math.cos(el) * d);
      s.scale.setScalar(28 + rng() * 46); s.material.rotation = rng();
      grp.add(s);
    }
    // crescent moon
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, depthWrite: false, transparent: true, map: canvasTex(128, 128, (g) => {
      g.fillStyle = '#f3efe2'; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(88, 50, 46, 0, Math.PI * 2); g.fill();
    }) }));
    moon.position.set(-900, 980, -900); moon.scale.setScalar(260);
    grp.add(moon);
  }
  // flat paper clouds on a ring around the map
  const cloudMat = new THREE.MeshBasicMaterial({ color: C.cloud, fog: false, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < (C.day ? 0 : 16); i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.3, d = 1500 + rng() * 250, y = 260 + rng() * 520, sc = 160 + rng() * 200;
    const m = new THREE.Mesh(cloudShape(rng), cloudMat);
    m.position.set(Math.cos(a) * d, y, Math.sin(a) * d); m.scale.set(sc, sc, 1);
    m.lookAt(0, y, 0);
    m.renderOrder = -9;
    grp.add(m);
  }
  grp.traverse((o) => { o.frustumCulled = false; });
  return grp;
}

/** Daytime backdrop: a sun disc and puffy low-poly clouds (white tops, blue-grey undersides). */
function addDaySky(grp, rng) {
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, depthWrite: false, transparent: true, map: canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,252,236,1)'); gr.addColorStop(0.32, 'rgba(255,246,214,1)'); gr.addColorStop(0.36, 'rgba(255,240,200,0.45)'); gr.addColorStop(1, 'rgba(255,236,200,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }) }));
  sun.position.set(-760, 1240, -720); sun.scale.setScalar(520);
  grp.add(sun);
  const top = new THREE.Color('#ffffff'), side = new THREE.Color('#eef3fa'), under = new THREE.Color('#c3d2e6');
  const parts = [];
  for (let i = 0; i < 34; i++) {
    const a = rng() * Math.PI * 2, d = 900 + rng() * 800, y = 240 + rng() * 520, S = 34 + rng() * 60, n = 4 + Math.floor(rng() * 5);
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d, tx = -Math.sin(a), tz = Math.cos(a);
    for (let k = 0; k < n; k++) {
      const u = (k - (n - 1) / 2) * S * 0.9 + (rng() - 0.5) * S * 0.4, r = S * (0.55 + rng() * 0.6) * (1 - Math.abs(k - (n - 1) / 2) / n * 0.6);
      const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed();
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) p.setY(v, Math.max(p.getY(v), -r * 0.3));   // flat undersides
      g.translate(cx + tx * u, y + r * 0.3 + (rng() - 0.3) * S * 0.3, cz + tz * u + (rng() - 0.5) * S * 0.5);
      g.computeVertexNormals();
      const nn = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
      for (let v = 0; v < p.count; v += 3) {
        const ny = (nn.getY(v) + nn.getY(v + 1) + nn.getY(v + 2)) / 3;
        if (ny < -0.5) c.copy(under); else c.copy(side).lerp(top, Math.max(0, ny)).lerp(under, Math.max(0, -ny) * 0.6);
        for (let q = 0; q < 3; q++) col.set([c.r, c.g, c.b], (v + q) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(g);
    }
  }
  const merged = mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }));
  const clouds = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  clouds.renderOrder = -9;
  grp.add(clouds);
}

/** Soft night ambient: gradient sky above, the map's ground colour below (image-based light at low strength). */
export function nightEnvironment(renderer, key, ground) {
  const C = NIGHT[key] || NIGHT.valley, pm = new THREE.PMREMGenerator(renderer), sc = new THREE.Scene();
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide,
    uniforms: { top: { value: new THREE.Color(C.hemiSky) }, bot: { value: new THREE.Color(ground) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.3, 0.4, vD.y)), 1.0); }' })));
  const t = pm.fromScene(sc, 0.04).texture;
  pm.dispose();
  return t;
}
