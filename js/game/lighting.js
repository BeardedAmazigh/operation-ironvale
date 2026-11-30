/**
 * Lighting and post-processing: physically based sky (Preetham scattering) that also lights the scene through
 * an image-based environment map, sun glare, ambient occlusion and a light colour grade.
 */
import * as THREE from 'three';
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
