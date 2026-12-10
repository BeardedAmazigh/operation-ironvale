import * as THREE from 'three';
import { Eruption } from './eruption.js';
import { HitMarks } from './hitmarks.js';
import { Storm, STORM_VIEW, STORM_CAMO, BLIZZARD_MOBILITY } from './weather.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { paperMaterial } from './paper.js';
import { nightEnvironment, makeGradePass, aoSafe, NIGHT } from './lighting.js';
import { THEMES, THEME_KEYS } from './themes.js';
import { World, MAP, SPAWN_PLAYER, SPAWN_ENEMY, CAP, CAP_R } from './world.js';
/** Seconds a team needs inside the flag circle, uncontested, to capture it. */
const CAP_TIME = 90;
import { Vehicle, SPECS, KIT_COOLDOWN, materials as vehicleMaterials } from './vehicle.js';
import { NATIONS, NATION_KEYS, ARTY_NATIONS, CLASS_KEYS, CLASSES, SHELLS, REWARD } from './nations.js';
import { Effects } from './fx.js';
import { GameAudio, CATEGORIES } from './audio.js';
import { Controls, ACTIONS, LAYOUT_NAMES } from './controls.js';
import { AI } from './ai/brain.js';
import { TeamAI } from './ai/team.js';
import { NavGrid } from './ai/nav.js';
import { coverAnchors } from './ai/cover.js';
import { SakuraKnowledge } from './ai/maps/sakura.js';
import { Hangar } from './hangar.js';
import { Inspector } from './inspector.js';
import { PrivateBattles } from './lobby.js';
import { AIDebug } from './ai/debug.js';
import { DIFFICULTY, DIFFICULTY_KEYS, DEFAULT_DIFFICULTY, difficulty } from './ai/difficulty.js';

const ZONE_NAMES = { ufp: 'upper plate', lfp: 'lower plate', belly: 'belly', roof: 'hull roof', rear: 'rear', side: 'side', track: 'tracks', tfront: 'turret front', tside: 'turret side', trear: 'turret rear', troof: 'turret roof', mantlet: 'gun mantlet' };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** A vector as a short array for network events (centimetres by default). */
const P3 = (v, k = 100) => [Math.round(v.x * k) / k, Math.round(v.y * k) / k, Math.round(v.z * k) / k];
const randn = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
/** Small seeded generator for AI decisions (one per battle), so a battle's AI can be replayed in tests. */
function seededRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('ti:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ti:' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

/** Garage line for the gun: cannon, autoloader burst or autocannon. */
function gunLine(sp) {
  const W = sp.weapon || {};
  if (sp.arty) return `${sp.caliber} mm howitzer · ${W.type === 'autoloader' ? `${W.mag} × ` : ''}${sp.ammo.AP.dmg} dmg · ${sp.arty.splash} m blast · ${W.type === 'autoloader' ? `${W.intra} s / ` : ''}${sp.reload} s · ${sp.arty.maxRange} m`;
  if (W.type === 'autoloader') return `${sp.caliber} mm autoloader · ${W.mag} × ${sp.ammo.AP.dmg} · ${W.intra} s / ${W.reload} s`;
  if (W.type === 'autocannon') return `${W.barrels > 1 ? 'Twin ' : ''}${sp.caliber} mm autocannon · ${W.mag} rds · ${W.rpm} rpm · ${W.reload} s`;
  return `${sp.caliber} mm gun · ${sp.ammo.AP.dmg} dmg · ${sp.reload.toFixed(1)} s`;
}

// sniper magnification levels (index 0 = third-person view)
// top-bar class icons (side silhouettes facing the enemy); order from the centre outward
const CLS_ORDER = ['heavy', 'medium', 'td', 'light', 'spg'];
const clsIcon = (v) => (v.spec.arty ? 'spg' : CLS_ORDER.includes(v.cls) ? v.cls : 'medium');
const clsRank = (v) => CLS_ORDER.indexOf(clsIcon(v));
const TRACK = '<rect x="2" y="10" width="21" height="3.6" rx="1.8"/>';
/** Small flags for the nation tabs (simplified designs, 3:2). */
const FLAGS = {
  ussr: '<rect width="30" height="20" fill="#c3262a"/><path fill="#f4c542" d="M6 1.4l.45 1.3h1.37l-1.1.8.42 1.3L6 4l-1.14.8.42-1.3-1.1-.8h1.37z"/><path d="M4.2 7.4a2.6 2.6 0 1 0 3.9 -.6" fill="none" stroke="#f4c542" stroke-width=".75"/><path d="M3.8 10.4l3.6-3.4M6.6 6.2l1.6 1.6" stroke="#f4c542" stroke-width=".8"/>',
  usa: '<rect y="0.000" width="30" height="2.857" fill="#c62f33"/><rect y="2.857" width="30" height="2.857" fill="#f3efe6"/><rect y="5.714" width="30" height="2.857" fill="#c62f33"/><rect y="8.571" width="30" height="2.857" fill="#f3efe6"/><rect y="11.429" width="30" height="2.857" fill="#c62f33"/><rect y="14.286" width="30" height="2.857" fill="#f3efe6"/><rect y="17.143" width="30" height="2.857" fill="#c62f33"/><rect width="13" height="10.8" fill="#26407e"/><g fill="#f3efe6"><circle cx="1.6" cy="1.5" r="0.45"/><circle cx="3.8" cy="1.5" r="0.45"/><circle cx="6.0" cy="1.5" r="0.45"/><circle cx="8.2" cy="1.5" r="0.45"/><circle cx="10.4" cy="1.5" r="0.45"/><circle cx="2.7" cy="3.5" r="0.45"/><circle cx="4.9" cy="3.5" r="0.45"/><circle cx="7.1" cy="3.5" r="0.45"/><circle cx="9.3" cy="3.5" r="0.45"/><circle cx="1.6" cy="5.5" r="0.45"/><circle cx="3.8" cy="5.5" r="0.45"/><circle cx="6.0" cy="5.5" r="0.45"/><circle cx="8.2" cy="5.5" r="0.45"/><circle cx="10.4" cy="5.5" r="0.45"/><circle cx="2.7" cy="7.5" r="0.45"/><circle cx="4.9" cy="7.5" r="0.45"/><circle cx="7.1" cy="7.5" r="0.45"/><circle cx="9.3" cy="7.5" r="0.45"/><circle cx="1.6" cy="9.5" r="0.45"/><circle cx="3.8" cy="9.5" r="0.45"/><circle cx="6.0" cy="9.5" r="0.45"/><circle cx="8.2" cy="9.5" r="0.45"/><circle cx="10.4" cy="9.5" r="0.45"/></g>',
  germany: '<rect width="30" height="6.67" fill="#1e1d1c"/><rect y="6.67" width="30" height="6.67" fill="#cc2620"/><rect y="13.33" width="30" height="6.67" fill="#f0c02c"/>',
  france: '<rect width="10" height="20" fill="#24489c"/><rect x="10" width="10" height="20" fill="#f3efe6"/><rect x="20" width="10" height="20" fill="#d23338"/>',
  sweden: '<rect width="30" height="20" fill="#1d5c9e"/><rect x="8.5" width="4" height="20" fill="#f3c22e"/><rect y="8" width="30" height="4" fill="#f3c22e"/>',
  reward: '<rect width="30" height="20" fill="#1b1716"/><path d="M0 20 15 9 30 20z" fill="#a3221a"/><path d="M0 20 15 12.5 30 20z" fill="#1b1716"/><path fill="#ffb43a" d="M15.00 2.40L15.85 4.84L18.42 4.89L16.37 6.44L17.12 8.91L15.00 7.44L12.88 8.91L13.63 6.44L11.58 4.89L14.15 4.84z"/>',
};
const flagSvg = (n) => `<svg class="g-flag" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[n] || FLAGS.reward}</svg>`;
const TEAM_ICONS = [
  ['heavy', `${TRACK}<path d="M1 10 3 6h20l2 4z"/><path d="M7 6 8.5 2h9L19 6z"/><rect x="18" y="3" width="8" height="1.9"/>`],
  ['medium', `${TRACK}<path d="M2 10 4 7h17l3 3z"/><path d="M8 7 9.5 3.5h7L18 7z"/><rect x="17" y="4.4" width="9" height="1.4"/>`],
  ['td', `${TRACK}<path d="M1 10 3 5.5h12L23 10z"/><rect x="14" y="6.4" width="12" height="1.6" transform="rotate(-4 14 7)"/>`],
  ['light', `<rect x="4" y="10.4" width="17" height="3.2" rx="1.6"/><path d="M4 10.4 6 8h13l3 2.4z"/><path d="M9 8 10.2 5.4h5L16.4 8z"/><rect x="15.5" y="6" width="6" height="1.2"/>`],
  ['spg', `${TRACK}<path d="M1 10 3 7h20l2 3z"/><path d="M2.5 7V3.5h9V7z"/><rect x="8" y="4" width="13" height="1.8" transform="rotate(-38 8 5)"/>`],
].map(([k, d]) => `<symbol id="tic-${k}" viewBox="0 0 26 14">${d}</symbol>`).join('');

const ZOOMS = [{ x: 1, fov: 60 }, { x: 2, fov: 30 }, { x: 5, fov: 12 }, { x: 12, fov: 5 }];

const NAMES = [
  ['Viper', 'Anvil', 'Rook', 'Halberd', 'Talon', 'Mako', 'Harrier'],
  ['Raven', 'Basilisk', 'Cinder', 'Grizzly', 'Onyx', 'Specter', 'Wolfram', 'Pyre'],
];

/**
 * Battle line-up per team from the battle configuration. Both teams always get the same class mix.
 * This is the single place a future matchmaking queue would read `config.artillery` from: players who
 * turned artillery off must only be matched into battles built with it off.
 */
export function battleComposition(config) {
  const base = ['light', 'medium', 'heavy', 'td', 'medium', 'heavy', 'td'];
  return config.artillery ? [...base, 'spg'] : base;   // with artillery: 8 per team
}
const BATTLE_TIME = 600;
const STORM_CHANCE = 1;      // Sandstorm Basin / Frostbite Pass: every battle gets a storm (at a random moment, minutes 2–7)
const STORM_MAPS = { desert: 'sand', snow: 'snow' };   // map → storm kind (see weather.js)
const ERUPT_CHANCE = 1;      // Paradise Island: every battle gets a volcanic eruption (at a random moment, minutes 2–7)
/** Proximity spotting: an enemy this close (m) is always spotted, even with no line of sight (behind a wall, a rock, a crest). */
const PROXIMITY_SPOT = 50;
/** A tank completely under water (Paradise Island's sea) is lost after this many seconds. */
const DROWN_TIME = 20;
/** …and a tank in the volcano's lava lake after this many. */
const LAVA_TIME = 3;
/** Spawn offsets round each base (team 1 mirrored): the AI lineups of a normal battle. */
const SLOTS = [[[-60, 6], [-36, -8], [-18, 16], [18, 16], [36, -8], [60, 6], [22, 42]], [[-60, 6], [-36, -8], [-14, 14], [16, 14], [38, -8], [62, 6], [0, 24], [-22, 44]]];
export { SLOTS, NAMES, BATTLE_TIME };

// ---------------------------------------------------------------- game
export function mountGame(stage) {
  const g = new Game(stage);
  return { dispose: () => g.dispose() };
}

class Game {
  constructor(stage) {
    this.stage = stage;
    this.touch = matchMedia('(pointer:coarse)').matches;
    this.state = 'preview';
    this.time = 0;
    this.vehicles = [];
    this.myTeam = 0;            // the team this screen plays for (single player: always 0; a private battle may put you on 1)
    this.ais = [];
    this.shells = [];
    this.wrecks = [];
    this.keys = {};
    this.controls = new Controls();
    const savedTank = store.get('game:tank', 'usa_medium');
    this.selectedKey = SPECS[savedTank] && (savedTank !== 'strider' || this.rewardUnlocked()) ? savedTank : 'usa_medium';
    this.selNation = SPECS[this.selectedKey].nation === 'reward' ? store.get('game:nation', 'usa') : SPECS[this.selectedKey].nation;
    this.battleConfig = { artillery: store.get('game:arty', true) !== false };   // ARTILLERY IN BATTLES, default on
    this.difficulty = DIFFICULTY[store.get('game:difficulty', DEFAULT_DIFFICULTY)] ? store.get('game:difficulty', DEFAULT_DIFFICULTY) : DEFAULT_DIFFICULTY;
    this.mapKey = THEMES[store.get('game:map', 'valley')] ? store.get('game:map', 'valley') : 'valley';
    this.camYaw = Math.PI / 2; this.camPitch = -0.1; this.camDist = 13; this.sniper = false; this.zoom = 0;
    this.shake = 0;

    const small = Math.min(innerWidth, innerHeight) < 700;
    this.renderer = new THREE.WebGLRenderer({ antialias: !small, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'g-canvas';
    stage.appendChild(this.canvas);

    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.Fog(0x9a8f7a, 220, 1100);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 4000);
    scene.add((this.hemi = new THREE.HemisphereLight(0xc9d4e0, 0x4a4030, 0.75)));
    const sun = (this.sun = new THREE.DirectionalLight(0xffe2b8, 2.6));
    sun.castShadow = true;
    // shadow box follows the camera's focus; desktop gets a large, sharp map
    const SH = small ? 1024 : 4096, ext = small ? 70 : 110;
    sun.shadow.mapSize.set(SH, SH);
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 500 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    this.sunDir = new THREE.Vector3(-0.55, 0.62, 0.42).normalize();

    this.quality = small ? 0.6 : 1;
    this.world = this.makeWorld(this.mapKey);
    this.fx = new Effects(scene, this.world);
    this.hitMarks = new HitMarks(this);
    this.audio = new GameAudio();
    this.ray = new THREE.Raycaster();

    if (!small) {
      // multisampled HDR target keeps edges anti-aliased through the effects chain
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(scene, this.camera));
      // ambient occlusion: contact shading where tanks meet the ground, under trees, in street corners
      this.ao = aoSafe(new GTAOPass(scene, this.camera, 1, 1), scene);
      this.ao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.5, thickness: 2.5, scale: 1.1, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.85;
      this.composer.addPass(this.ao);
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.5, 1.15));
      this.grade = makeGradePass();
      this.composer.addPass(this.grade);
      this.composer.addPass(new OutputPass());
    }

    this.buildCapture();
    this.buildDom();
    this.setupPreview();
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(stage);
    this.resize();
    this.io = new IntersectionObserver(([e]) => { this.stageVisible = e.isIntersecting; });
    this.io.observe(stage);
    this.stageVisible = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
    if (/[?&]debug\b/.test(location.search)) { window.__game = this; this.AIClass = AI; } // test hook
    if (/[?&]debug\b/.test(location.search) && /[?&]ai\b/.test(location.search)) {        // AI debugging: F8 toggles the overlay
      this.aiDebug = new AIDebug(this);
      this.aiLog = (type, ai, msg) => this.aiDebug.log(type, ai, msg);
    }
  }

  /** AI settings for a team: the chosen difficulty (tests may set a per-team override in aiTeamDifficulty). */
  aiConfig(team) { return difficulty(this.netDiff || this.aiTeamDifficulty?.[team] || this.difficulty); }

  // ---------------------------------------------------------------- maps
  makeWorld(key) {
    const T = THEMES[key], sc = this.scene;
    // a private battle builds the full map on every device (worldQuality = 1), so all screens share the same trees, rocks and bushes
    const w = new World(sc, { seed: { valley: 11, desert: 23, snow: 37, city: 53, canyon: 67, sakura: 79, island: 89 }[key], quality: this.worldQuality ?? this.quality, theme: key });
    w.builtQuality = this.worldQuality ?? this.quality;
    // night: moonlight, soft sky fill and blue fog (see NIGHT in lighting.js)
    const NI = NIGHT[key] || NIGHT.valley;
    sc.fog.color.set(NI.fog); sc.fog.near = NI.fogNear; sc.fog.far = NI.fogFar;
    this.sun.color.set(NI.moon); this.sun.intensity = NI.moonI;
    this.sunDir = new THREE.Vector3(...T.sun.dir).normalize();
    // sky light comes from the sky itself (image-based lighting); the hemisphere light only tops it up
    this.envTex?.dispose();
    this.envTex = sc.environment = nightEnvironment(this.renderer, key, NI.hemiGround);
    sc.environmentIntensity = NI.env;
    this.hemi.color.set(NI.hemiSky); this.hemi.groundColor.set(NI.hemiGround); this.hemi.intensity = NI.hemiI;
    this.renderer.toneMappingExposure = NI.exposure;
    this.nav = new NavGrid(w);                 // AI routes on the open maps (city/canyon use their own graphs)
    w.mapAI = w.sakura ? new SakuraKnowledge({ world: w }) : null;   // map knowledge: route layers, firing positions, learning
    coverAnchors(w);                           // AI cover candidates, built once per map (not mid-battle)
    // the first raycast against the scenery computes every mesh's bounding volumes: do it now, not mid-battle
    for (const m of w.blockers) { m.geometry?.boundingSphere || m.geometry?.computeBoundingSphere(); if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere?.(); }
    return w;
  }
  loadMap(key, { force = false, remember = true } = {}) {
    if (key === this.mapKey && this.world && !force) return;
    this.mapKey = key;
    if (remember) store.set('game:map', key);
    this.endEruption(); this.endStorm();
    this.clearEntities();
    this.world.dispose();
    if (this.capGroup) { this.scene.remove(this.capGroup); this.capGroup.traverse((o) => o.geometry?.dispose()); }
    this.world = this.makeWorld(key);
    this.fx.world = this.world;
    this.buildCapture();
    this.setupPreview();
  }

  // ---------------------------------------------------------------- capture point
  buildCapture() {
    const w = this.world, cx = CAP.x, cz = CAP.y, y0 = w.heightAt(cx, cz);
    const grp = (this.capGroup = new THREE.Group());
    const scene = { add: (...o) => grp.add(...o) };
    this.scene.add(grp);
    this.cap = { team: null, progress: [0, 0], contested: false, inside: [0, 0] };
    // ring that hugs the terrain
    const seg = 128, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      for (const r of [CAP_R - 0.6, CAP_R]) {
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        pos.push(x, w.heightAt(x, z) + 0.12, z);
      }
      if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rg.setIndex(idx);
    this.capRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    scene.add(new THREE.Mesh(rg, this.capRingMat));
    // light beam
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 60, 16, 1, true), this.beamMat);
    beam.position.set(cx, y0 + 30, cz);
    scene.add(beam);
    // flag pole and waving cloth
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 10, 8), paperMaterial('#8a8a84', { vertexColors: false }));
    pole.position.set(cx, y0 + 5, cz);
    pole.castShadow = true;
    scene.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.5, 12), paperMaterial('#7a756c', { vertexColors: false }));
    base.position.set(cx, y0 + 0.2, cz);
    scene.add(base);
    this.clothGeo = new THREE.PlaneGeometry(3.2, 2, 14, 6).translate(1.6, 0, 0);
    this.clothBase = this.clothGeo.attributes.position.array.slice();
    this.flagMat = paperMaterial('#e8e2d0', { vertexColors: false, ink: 0, side: THREE.DoubleSide });
    this.flag = new THREE.Mesh(this.clothGeo, this.flagMat);
    this.flag.position.set(cx, y0 + 8.9, cz);
    this.flag.castShadow = true;
    scene.add(this.flag);
  }

  updateCapture(dt) {
    const cap = this.cap;
    // waving cloth
    const a = this.clothGeo.attributes.position, b = this.clothBase, t = this.time;
    for (let i = 0; i < a.count; i++) {
      const x = b[i * 3], y = b[i * 3 + 1];
      a.setZ(i, Math.sin(x * 2.1 - t * 6 + y * 0.6) * 0.22 * (x / 3.2) + Math.sin(x * 4.3 - t * 9) * 0.05 * (x / 3.2));
    }
    a.needsUpdate = true;
    this.clothGeo.computeVertexNormals();
    this.flag.rotation.y = Math.sin(t * 0.3) * 0.4 + 0.6;
    if (this.state !== 'playing' && this.state !== 'over') { this.capRingMat.color.set(0xffffff); return; }

    const inside = [0, 0];
    if (this.netClient) { /* progress comes from the host's snapshots */ } else {
      for (const v of this.vehicles) if (v.alive && Math.hypot(v.pos.x - CAP.x, v.pos.z - CAP.y) < CAP_R) inside[v.team]++;
      cap.inside = inside;
      cap.contested = inside[0] > 0 && inside[1] > 0;
      if (cap.contested) cap.team = null;
      else if (inside[0] || inside[1]) {
        const tm = inside[0] ? 0 : 1;
        if (cap.progress[1 - tm] > 0) cap.progress[1 - tm] = Math.max(0, cap.progress[1 - tm] - 6 * dt); // push the other team back first
        else cap.progress[tm] = Math.min(100, cap.progress[tm] + (100 / CAP_TIME) * dt);
        cap.team = tm;
      } else {
        cap.team = null;
        cap.progress = cap.progress.map((p) => Math.max(0, p - 4 * dt));
      }
    }
    const col = cap.contested ? 0xffd23f : cap.team === this.myTeam ? 0x4cdb6a : cap.team !== null ? 0xff4d3a : 0xffffff;
    this.capRingMat.color.setHex(col);
    this.capRingMat.opacity = 0.55 + 0.25 * Math.sin(t * 4);
    this.beamMat.color.setHex(col);
    const lead = cap.progress[0] >= cap.progress[1] ? 0 : 1, pr = cap.progress[lead] / 100;
    this.flagMat.color.set(0xe8e2d0).lerp(new THREE.Color(lead === this.myTeam ? 0x3f9a3a : 0xc2321f), pr);
  }

  // ---------------------------------------------------------------- DOM
  buildDom() {
    const best = store.get('game:best', 0);
    this.welcome = document.createElement('div');
    this.welcome.className = 'g-welcome';
    this.welcome.innerHTML = `
      <div class="g-badge">Mini game</div>
      <h2 class="stencil">Operation Ironvale</h2>
      <p>7 vs 7 (8 vs 8 with artillery) on a 900 m battlefield. Spot before you're spotted: bushes and fallen trees hide you, moving and firing give you away. Destroy the enemy team or capture the flag.</p>
      <div class="g-sech"><i>01</i><span>Battlefield</span><em class="g-mapname"></em></div>
      <div class="g-maps" role="radiogroup" aria-label="Choose the battlefield"></div>
      <div class="g-sech"><i>02</i><span>Nation &amp; tank</span></div>
      <div class="g-hangar">
        <div class="g-show">
          <div class="g-stage3d"><span class="g-shint">Drag to turn</span></div>
          <div class="g-sinfo">
            <div class="g-sflag"></div>
            <h3 class="stencil g-sname"></h3>
            <div class="g-sline"></div>
            <div class="g-sbars"></div>
            <button type="button" class="g-inspbtn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"/></svg>Inspect armour &amp; penetration</button>
          </div>
        </div>
        <div class="g-garage">
          <div class="g-nations" role="tablist" aria-label="Choose a nation"></div>
          <div class="g-pick" role="radiogroup" aria-label="Choose your tank"></div>
          <p class="g-nblurb"></p>
        </div>
      </div>
      <div class="g-sech"><i>03</i><span>Battle settings</span></div>
      <div class="g-settings2">
        <div class="g-artyopt"></div>
        <div class="g-diffopt" role="radiogroup" aria-label="AI difficulty"></div>
      </div>
      <div class="g-actions"><button class="btn primary g-play" type="button">▶ Play</button>${this.touch ? '' : '<button class="btn g-ctrl" type="button">⚙ Controls</button>'}</div>
      <div class="g-keys"></div>
      <div class="g-sech"><i>04</i><span>Private battles</span><em>Beta</em></div>
      <div class="g-mprow">
        <p>Play with friends: up to 8 players, 4 per team. One player hosts the room in their browser, the others join with an invitation code or link.</p>
        <div class="g-mpbtnrow"><button class="btn g-mphost" type="button">Host game</button><button class="btn g-mpjoin" type="button">Join game</button></div>
      </div>
      ${best ? `<div class="g-best">Best score <b>${best.toLocaleString('en-US')}</b></div>` : ''}`;
    this.stage.appendChild(this.welcome);
    // class icons, shared by the menu cards, the top bar and the tank labels
    if (!document.querySelector('.g-tdefs')) document.body.insertAdjacentHTML('beforeend', `<svg class="g-tdefs" aria-hidden="true"><defs>${TEAM_ICONS}</defs></svg>`);
    this.hangar = new Hangar();
    this.inspector = new Inspector({ flagSvg, gunLine });
    this.welcome.querySelector('.g-inspbtn').addEventListener('click', () => this.inspector.open(this.selectedKey));
    if (/[?&]inspect\b/.test(location.search)) setTimeout(() => this.inspector.open(this.selectedKey), 300);
    this.welcome.querySelector('.g-play').addEventListener('click', () => this.start());
    this.mp = new PrivateBattles(this);
    this.welcome.querySelector('.g-mphost').addEventListener('click', () => this.mp.openHost());
    this.welcome.querySelector('.g-mpjoin').addEventListener('click', () => this.mp.openJoin());
    const join = new URLSearchParams(location.search).get('join');   // an invitation link opens straight into Join
    if (join) setTimeout(() => this.mp.openJoin(join), 200);
    this.welcome.querySelector('.g-ctrl')?.addEventListener('click', () => this.openControls());
    this.drawPicker();
    this.drawMaps();

    const shell = (this.shell = document.createElement('div'));
    shell.className = 'g-shell';
    shell.hidden = true;
    shell.innerHTML = `
      <div class="g-hud">
        <div class="g-top">
          <div class="g-tside ally"><div class="g-thp"><i class="g"></i><i class="f"></i><b></b></div><div class="g-ticons"></div></div>
          <div class="g-tmid"><span class="g-count ally">7</span><span class="g-timer">8:00</span><span class="g-count foe">7</span></div>
          <div class="g-tside foe"><div class="g-thp"><i class="g"></i><i class="f"></i><b></b></div><div class="g-ticons"></div></div>
        </div>
        <div class="g-cap"><div class="g-capbar"><i class="a"></i><i class="e"></i></div><span class="g-captxt">CAPTURE POINT</span></div>
        <div class="g-roster ally"></div><div class="g-roster foe"></div>
        <div class="g-spec"></div>
        <div class="g-dlog" aria-live="polite"></div>
        <div class="g-dlstats" title="This battle: damage you dealt · damage your armour blocked · damage allies dealt to enemies you spotted or tracked"><span>DAMAGE <b class="s-dmg">0</b></span><span>BLOCKED <b class="s-blk">0</b></span><span>ASSISTED <b class="s-ast">0</b></span></div>
        <div class="g-lamp" title="You have been spotted">SPOTTED!</div>
        <div class="g-drown" hidden></div>
        <button type="button" class="g-grab" hidden><b>Click to take control</b><small>The game captures the mouse so it can't slip onto another screen. Esc gives it back.</small></button>
        <div class="g-camo"></div>
        <div class="g-board" hidden></div>
        <canvas class="g-minimap" width="180" height="180"></canvas>
        <div class="g-tankview"><canvas width="150" height="150"></canvas><div class="g-kit"></div></div>
        <div class="g-lockon" hidden><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><b class="g-lockd"><span></span></b></div>
        <div class="g-xhair"><svg viewBox="-60 -60 120 120"><circle class="g-disp" r="20"/><circle class="g-reload" r="26" transform="rotate(-90)"/><path class="g-tick" d="M-6 0H-2M2 0H6M0 -6V-2M0 2V6"/><path class="g-lockdia" d="M0 -6L6 0L0 6L-6 0Z"/></svg><span class="g-xlock">LOCK</span><span class="g-xinfo"></span><span class="g-xtime"></span><span class="g-xmag"></span></div>
        <div class="g-dot"></div>
        <div class="g-msgs"></div>
        <div class="g-bars"></div>
        <div class="g-dmgdir"></div>
        <div class="g-flash"></div>
        <div class="g-scope"></div>
        <div class="g-zoom"></div>
        <div class="g-status">
          <div class="g-hp"><span>HULL</span><div><i></i></div><b></b></div>
          <div class="g-speed"><b>0</b><span>km/h</span></div>
          <div class="g-ammo"><button data-ammo="AP" class="on"><kbd>1</kbd><span>AP</span><small>270 mm</small></button><button data-ammo="HE"><kbd>2</kbd><span>HE</span><small>splash</small></button><button data-ammo="SP" class="sp"><kbd>3</kbd><span>SP</span><small></small></button></div>
          <button class="g-repair" type="button" title="Repair kit"><kbd>4</kbd><svg viewBox="0 0 24 24"><path d="M21 6.5a5 5 0 0 1-6.6 4.7l-8 8a2 2 0 0 1-2.8-2.8l8-8A5 5 0 0 1 18.3 2l-3.1 3.1.6 2.4 2.4.6L21.3 5c-.2.5-.3 1-.3 1.5z"/></svg><small>READY</small><i class="g-repcd"></i></button>
          <div class="g-susp" hidden><span></span><b></b><i><em></em></i></div>
          <div class="g-rl"><span>READY</span><div class="g-mag" hidden><div class="g-pips"></div><div class="g-acbar"><i></i></div><small></small></div></div>
        </div>
        <button class="g-pausebtn" type="button" aria-label="Pause">❚❚</button>
        <div class="g-banner"></div>
        <div class="g-touch" ${this.touch ? '' : 'hidden'}>
          <div class="g-stick"><i></i></div>
          <button class="g-fire" type="button">FIRE</button>
          <button class="g-scopebtn" type="button">SCOPE</button>
          <button class="g-lockbtn" type="button">LOCK</button>
          <button class="g-repairbtn" type="button">REPAIR</button>
          <button class="g-reloadbtn" type="button" hidden>RELOAD</button>
          <button class="g-siegebtn" type="button" hidden>SIEGE</button>
        </div>
      </div>
      <div class="g-menu" hidden></div>`;
    document.body.appendChild(shell);
    const $ = (s) => shell.querySelector(s);
    this.ui = {
      countA: $('.g-count.ally'), countE: $('.g-count.foe'), timer: $('.g-timer'), capA: $('.g-capbar .a'), capE: $('.g-capbar .e'), capTxt: $('.g-captxt'),
      rosterA: $('.g-roster.ally'), rosterE: $('.g-roster.foe'), spec: $('.g-spec'), dlog: $('.g-dlog'), dlStats: $('.g-dlstats'), board: $('.g-board'), lamp: $('.g-lamp'), drown: $('.g-drown'), grab: $('.g-grab'), camo: $('.g-camo'), tankview: $('.g-tankview canvas'), kit: $('.g-kit'), repair: $('.g-repair'), repairKey: $('.g-repair kbd'), repairTxt: $('.g-repair small'), repairCd: $('.g-repcd'), mini: $('.g-minimap'), xhair: $('.g-xhair'), disp: $('.g-disp'), reload: $('.g-reload'),
      xinfo: $('.g-xinfo'), lockon: $('.g-lockon'), lockd: $('.g-lockd span'), xtime: $('.g-xtime'), xmag: $('.g-xmag'), msgs: $('.g-msgs'), bars: $('.g-bars'), dmgdir: $('.g-dmgdir'), flash: $('.g-flash'), scope: $('.g-scope'), zoom: $('.g-zoom'),
      hp: $('.g-hp i'), hpTxt: $('.g-hp b'), speed: $('.g-speed b'), ammo: [...shell.querySelectorAll('.g-ammo button')], rl: $('.g-rl span'), mag: $('.g-mag'), pips: $('.g-pips'), acbar: $('.g-acbar i'), magTxt: $('.g-mag small'),
      tsides: [0, 1].map((t) => { const e = $(`.g-tside.${t ? 'foe' : 'ally'}`); return { fill: e.querySelector('.g-thp .f'), ghost: e.querySelector('.g-thp .g'), txt: e.querySelector('.g-thp b'), icons: e.querySelector('.g-ticons') }; }),
      susp: $('.g-susp'), suspL: $('.g-susp span'), suspS: $('.g-susp b'), suspBar: $('.g-susp em'), siegeBtn: $('.g-siegebtn'),
      menu: $('.g-menu'), banner: $('.g-banner'), stick: $('.g-stick'), knob: $('.g-stick i'),
    };
    this.ui.ammo.forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.setAmmo(b.dataset.ammo); }));
    this.ui.repair.addEventListener('click', (e) => { e.stopPropagation(); this.playerRepair(); });
    $('.g-pausebtn').addEventListener('click', (e) => { e.stopPropagation(); this.pause(); });
    this.barPool = [];
    this.refreshLabels();
    this.controls.ready.then(() => this.refreshLabels());
  }

  rewardWins() { return store.get('game:wins', {}) || {}; }
  rewardUnlocked() { return /[?&]unlock\b/.test(location.search) || THEME_KEYS.filter((k) => this.rewardWins()[k]).length >= 3; }

  drawPicker() {
    const all = Object.values(SPECS);
    const norm = (f) => { const vals = all.map(f), lo = Math.min(...vals), hi = Math.max(...vals); return (s) => 0.12 + 0.88 * ((f(s) - lo) / (hi - lo || 1)); };
    const armour = norm((s) => s.armor.ufp + s.armor.tfront * 0.8 + s.armor.side * 0.6);
    // firepower: sustained DPM, plus burst (a magazine counts as one big hit) and penetration
    const dpmOf = (s) => (s.weapon?.dpm ?? (s.ammo.AP.dmg * 60) / s.reload), burstOf = (s) => (s.weapon?.burst ?? s.ammo.AP.dmg);
    const fire = norm((s) => dpmOf(s) * 0.5 + Math.min(burstOf(s), 1000) * 1.3 + s.ammo.AP.pen * 3);
    const acc = norm((s) => -s.disp);
    const mob = norm((s) => s.maxF * 0.6 + s.yaw * 8);
    const view = norm((s) => s.view);
    const bar = (l, v) => `<span class="g-pbar"><em>${l}</em><i style="--w:${Math.min(100, v * 100).toFixed(0)}%"></i></span>`;
    const icon = (sp) => (sp.arty ? 'spg' : sp.cls);
    const clsName = (sp) => (sp.reward ? 'Reward tank' : CLASSES[sp.cls].label);
    const hangar = this.hangar;
    const card = (sp, lock = '', locked = false) => {
      const img = hangar.cached(sp.key);
      return `<button type="button" class="g-pcard ${sp.key === this.selectedKey ? 'on' : ''} ${locked ? 'locked' : ''} ${sp.reward ? 'reward' : ''}" data-k="${sp.key}" role="radio" aria-checked="${sp.key === this.selectedKey}" ${locked ? 'aria-disabled="true"' : ''} title="${sp.name} · ${clsName(sp)}">
        <span class="g-pimg">${img ? `<img src="${img}" alt="">` : '<i class="g-pload"></i>'}</span>
        <span class="g-pname"><svg viewBox="0 0 26 14"><use href="#tic-${icon(sp)}"/></svg><b>${sp.name}</b></span>
        <small>${clsName(sp).replace(' tank', '').replace('Tank destroyer', 'Destroyer')} · ${sp.hp} HP</small>${lock}</button>`;
    };
    const nat = this.welcome.querySelector('.g-nations');
    nat.innerHTML = NATION_KEYS.map((k) => { const N = NATIONS[k]; return `<button type="button" class="g-ncard ${k === this.selNation ? 'on' : ''}" data-n="${k}" style="--nc:${N.color}" role="tab" aria-selected="${k === this.selNation}">${flagSvg(k)}<span><b>${N.name}</b><small>${N.style}</small></span></button>`; }).join('');
    const selSpec = SPECS[this.selectedKey];
    this.welcome.querySelector('.g-nblurb').textContent = selSpec.arty ? `${selSpec.name}: ${selSpec.arty.blurb} Shift opens the artillery view: aim over the map, the line shows the real shell path.`
      : selSpec.reward ? REWARD.blurb
      : `${NATIONS[this.selNation].blurb} Special round: ${NATIONS[this.selNation].special.label} (${NATIONS[this.selNation].special.hint.toLowerCase()}).`;
    const unlocked = this.rewardUnlocked(), wins = this.rewardWins(), nWins = THEME_KEYS.filter((k) => wins[k]).length;
    const lockInfo = `<span class="g-lock">🔒 Win on 3 maps · ${Math.min(3, nWins)}/3</span>`;
    const el = this.welcome.querySelector('.g-pick');
    const artyOn = this.battleConfig.artillery, spg = SPECS[`${this.selNation}_spg`];
    el.innerHTML = CLASS_KEYS.map((ck) => card(SPECS[`${this.selNation}_${ck}`])).join('')
      + (spg ? card(spg, artyOn ? '' : '<span class="g-lock">Artillery is off</span>', !artyOn) : '')
      + card(SPECS.strider, unlocked ? '' : lockInfo, !unlocked);
    if (!unlocked) el.querySelector('[data-k="strider"]').title = `Strider: win a battle on 3 different maps to unlock (${THEME_KEYS.map((k) => `${wins[k] ? '✓' : '·'} ${THEMES[k].name}`).join(', ')})`;
    // stills of the tanks: rendered in the background, the selected nation first
    for (const b of el.querySelectorAll('[data-k]')) {
      const k = b.dataset.k;
      if (!hangar.cached(k)) hangar.thumb(k).then((url) => { const im = this.welcome.querySelector(`.g-pcard[data-k="${k}"] .g-pimg`); if (url && im) im.innerHTML = `<img src="${url}" alt="">`; });
    }
    if (!this.thumbsQueued) {
      this.thumbsQueued = true;
      setTimeout(() => { for (const n of NATION_KEYS) for (const c of [...CLASS_KEYS, 'spg']) if (SPECS[`${n}_${c}`]) hangar.thumb(`${n}_${c}`); }, 1500);
    }
    // the showcase: turning 3D model, name, nation, gun and the stat bars
    const show = this.welcome.querySelector('.g-show'), N = NATIONS[selSpec.nation];
    show.style.setProperty('--nc', N?.color || '#ff4a2d');
    show.classList.toggle('reward', !!selSpec.reward);
    hangar.live(show.querySelector('.g-stage3d'), this.selectedKey);
    show.querySelector('.g-sflag').innerHTML = `${flagSvg(selSpec.nation)}<span>${N ? N.name : 'Reward'}</span><svg class="g-scls" viewBox="0 0 26 14"><use href="#tic-${icon(selSpec)}"/></svg><span>${clsName(selSpec)}</span>`;
    show.querySelector('.g-sname').textContent = selSpec.name;
    show.querySelector('.g-sline').innerHTML = `<span><b>${selSpec.hp}</b> HP</span><span><b>−${Math.round(((selSpec.depTotal ?? -selSpec.elev[0]) * 180) / Math.PI)}°</b> gun depression${selSpec.hydro ? (selSpec.hydro.mode === 'siege' ? ' (siege)' : ' (kneeling)') : ''}</span><span class="g-sgun">${gunLine(selSpec)}</span>`;
    show.querySelector('.g-sbars').innerHTML = `${bar('Armour', armour(selSpec))}${bar('Firepower', fire(selSpec))}${bar('Accuracy', acc(selSpec))}${bar('Mobility', mob(selSpec))}${bar('View range', view(selSpec))}`;
    const opt = this.welcome.querySelector('.g-artyopt');
    opt.innerHTML = `<button type="button" class="g-artybtn ${artyOn ? 'on' : ''}" role="switch" aria-checked="${artyOn}"><span>Artillery</span><b>${artyOn ? 'ON' : 'OFF'}</b></button>
      <small>${artyOn ? 'One artillery per team (8 vs 8).' : 'No artillery on either team (7 vs 7).'}</small>`;
    opt.querySelector('button').addEventListener('click', () => {
      this.battleConfig.artillery = !this.battleConfig.artillery;
      store.set('game:arty', this.battleConfig.artillery);
      if (!this.battleConfig.artillery && SPECS[this.selectedKey].cls === 'spg') this.pickTank(`${this.selNation}_medium`); else this.drawPicker();
    });
    const dif = this.welcome.querySelector('.g-diffopt');
    dif.innerHTML = `${DIFFICULTY_KEYS.map((k) => { const D = DIFFICULTY[k]; return `<button type="button" class="g-diffbtn d-${k} ${k === this.difficulty ? 'on' : ''}" data-d="${k}" role="radio" aria-checked="${k === this.difficulty}" title="${D.blurb}"><b>${D.label}</b><small>${D.blurb}</small></button>`; }).join('')}`;
    dif.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
      this.difficulty = b.dataset.d;
      store.set('game:difficulty', this.difficulty);
      this.drawPicker();
    }));
    nat.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
      const cls = SPECS[this.selectedKey].reward ? null : SPECS[this.selectedKey].cls;
      this.selNation = b.dataset.n;
      store.set('game:nation', this.selNation);
      if (cls && SPECS[`${this.selNation}_${cls}`] && !(cls === 'spg' && !this.battleConfig.artillery)) this.pickTank(`${this.selNation}_${cls}`); else if (cls === 'spg') this.pickTank(`${this.selNation}_medium`); else this.drawPicker();
    }));
    el.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
      if (b.classList.contains('locked')) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; }
      this.pickTank(b.dataset.k);
    }));
  }
  pickTank(k) {
    this.selectedKey = k;
    store.set('game:tank', k);
    this.drawPicker();
    if (this.state === 'preview') this.setupPreview();
  }

  drawMaps() {
    const el = this.welcome.querySelector('.g-maps');
    el.innerHTML = THEME_KEYS.map((k) => {
      const T = THEMES[k], url = new URL(`../../assets/thumbs/${k}.webp`, import.meta.url).href;
      return `<button type="button" class="g-mcard m-${k} ${k === this.mapKey ? 'on' : ''}" data-m="${k}" role="radio" aria-checked="${k === this.mapKey}" style="--img:url('${url}')"><b>${T.name}</b><small>${T.blurb}</small></button>`;
    }).join('');
    const nm = this.welcome.querySelector('.g-mapname');
    if (nm) nm.textContent = THEMES[this.mapKey]?.name || '';
    el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.m === this.mapKey) return;
      el.classList.add('busy');
      el.querySelectorAll('.on').forEach((o) => o.classList.remove('on'));
      b.classList.add('on', 'loading');
      // let the button state paint before the (blocking) terrain rebuild
      setTimeout(() => { this.loadMap(b.dataset.m); el.classList.remove('busy'); this.drawMaps(); }, 60);
    }));
  }

  keysHint() {
    if (this.touch) return 'Left stick drives · drag right side to aim · on-screen fire and ammo buttons';
    const c = this.controls;
    return `${c.moveKeys()} drive · Mouse aim · Click fire · ${c.primary('ap')} AP / ${c.primary('he')} HE / ${c.primary('sp')} special · ${c.primary('repair')} repair · ${c.primary('reload')} reload magazine · ${c.primary('sniper')} or wheel: sniper · Esc pause`;
  }
  refreshLabels() {
    const k = this.welcome?.querySelector('.g-keys');
    if (k) k.textContent = this.keysHint();
    this.ui?.ammo.forEach((b) => { const kb = b.querySelector('kbd'); if (kb) kb.textContent = this.controls.primary({ AP: 'ap', HE: 'he', SP: 'sp' }[b.dataset.ammo]); });
  }

  /** Controls settings: keyboard layout, key bindings, mouse sensitivity. */
  openControls() {
    const c = this.controls;
    let el = document.querySelector('.g-settings');
    if (!el) {
      el = document.createElement('div');
      el.className = 'g-settings';
      document.body.appendChild(el);
      el.addEventListener('click', (e) => { if (e.target === el) this.closeControls(); });
    }
    const opt = (v, l) => `<option value="${v}" ${c.layoutPref === v ? 'selected' : ''}>${l}</option>`;
    el.innerHTML = `<div class="g-panel g-ctrl-panel" role="dialog" aria-label="Controls">
      <h3 class="stencil">Controls</h3>
      <label class="g-row"><span>Keyboard layout</span>
        <select class="field g-layout">${opt('auto', `Auto (${LAYOUT_NAMES[c.detected.layout]})`)}${opt('qwerty', 'QWERTY')}${opt('azerty', 'AZERTY (French)')}${opt('qwertz', 'QWERTZ (German)')}</select></label>
      <p class="g-note">Detected: ${c.detectedText()}. Keys are matched by their position, so the defaults sit under your left hand on any layout; the labels below follow your layout.</p>
      <div class="g-binds">${ACTIONS.map(([a, l]) => `<div class="g-bind"><span>${l}</span>
        <button class="g-key ${this.rebinding === a ? 'wait' : ''}" data-bind="${a}" type="button">${this.rebinding === a ? 'Press a key…' : c.primary(a)}</button>
        <small>${(c.binds[a] || []).slice(1).map((k) => c.label(k)).join(' · ')}</small></div>`).join('')}</div>
      <label class="g-row"><span>Mouse sensitivity <b class="g-sensv">${c.sens.toFixed(1)}×</b></span><input class="g-sens" type="range" min="0.3" max="3" step="0.1" value="${c.sens}"></label>
      <label class="g-row g-check"><input class="g-inv" type="checkbox" ${c.invertY ? 'checked' : ''}><span>Invert vertical aim</span></label>
      <label class="g-row g-check"><input class="g-rev" type="checkbox" ${c.carReverse ? 'checked' : ''}><span>Car-style reverse steering (reverse + left backs toward the left)</span></label>
      <div class="g-menu-btns"><button class="btn" data-x="reset" type="button">Reset to defaults</button><button class="btn primary" data-x="close" type="button">Done</button></div>
    </div>`;
    el.hidden = false;
    el.querySelector('.g-layout').addEventListener('change', (e) => { c.layoutPref = e.target.value; c.save(); this.refreshLabels(); this.openControls(); });
    el.querySelectorAll('[data-bind]').forEach((b) => b.addEventListener('click', () => { this.rebinding = b.dataset.bind; this.openControls(); }));
    el.querySelector('.g-sens').addEventListener('input', (e) => { c.sens = +e.target.value; c.save(); el.querySelector('.g-sensv').textContent = `${c.sens.toFixed(1)}×`; });
    el.querySelector('.g-inv').addEventListener('change', (e) => { c.invertY = e.target.checked; c.save(); });
    el.querySelector('.g-rev').addEventListener('change', (e) => { c.carReverse = e.target.checked; c.save(); });
    el.querySelector('[data-x="reset"]').addEventListener('click', () => { c.reset(); this.rebinding = null; this.refreshLabels(); this.openControls(); });
    el.querySelector('[data-x="close"]').addEventListener('click', () => this.closeControls());
  }
  closeControls() {
    this.rebinding = null;
    const el = document.querySelector('.g-settings');
    if (el) el.hidden = true;
    this.refreshLabels();
    if (this.netMenu) this.netPause();
    else if (this.state === 'paused') this.pause(true);
  }

  // ---------------------------------------------------------------- preview (behind the welcome screen)
  setupPreview() {
    this.clearEntities();
    const sx = SPAWN_PLAYER.x, sz = SPAWN_PLAYER.y;
    this.player = this.addVehicle(this.selectedKey, sx, sz - 20, Math.PI / 2 + 0.3, 0);
    const e1 = this.addVehicle(this.selNation === 'germany' ? 'ussr_heavy' : 'germany_heavy', sx - 16, sz - 48, -Math.PI / 2 + 0.5, 1);
    const e2 = this.addVehicle(this.selNation === 'usa' ? 'ussr_medium' : 'usa_medium', sx + 18, sz - 52, -Math.PI / 2 - 0.4, 1);
    this.previewTanks = [this.player, e1, e2];
    this.previewT = 0;
  }

  addVehicle(key, x, z, heading, team, name) {
    const v = new Vehicle(this, key, { x, z, heading, team, name });
    this.vehicles.push(v);
    this.proxies = this.vehicles.flatMap((o) => o.proxies);
    return v;
  }
  clearEntities() {
    this.hitMarks?.clear();
    for (const s of this.shells) this.fx.removeTracer(s);
    this.shells = [];
    for (const v of this.vehicles) { if (v.turret.parent && v.turret.parent !== v.body) v.turret.parent.remove(v.turret); v.dispose(); }
    this.vehicles = []; this.ais = []; this.wrecks = []; this.proxies = [];
    this.fx.clear();
    this.fx.decals.meta.fill(0);
    this.fx.decals.col.fill(0);
    this.fx.decals.mesh.geometry.attributes.color.needsUpdate = true;
    for (const t of this.world.trees) { if (t.fallen) { t.fallen = false; t.fall = 0; this.world.setTreeMatrix(t); } }
    this.world.breakables?.reset();
  }

  // ---------------------------------------------------------------- flow
  start() {
    if (this.mp?.room) this.mp.dropRoom();     // a single-player battle never keeps a private room open behind it
    if (SPECS[this.selectedKey].cls === 'spg' && !this.battleConfig.artillery) this.selectedKey = `${this.selNation}_medium`;   // never ignore the setting
    // equal class mix on both sides (1 light, 2 medium, 2 heavy, 2 TD, + 1 artillery when enabled); random nations
    const COMP = battleComposition(this.battleConfig);
    const mine = COMP.indexOf(SPECS[this.selectedKey].cls);
    const pickNation = () => NATION_KEYS[Math.floor(Math.random() * NATION_KEYS.length)];
    const lineups = [COMP.filter((_, i) => i !== mine), COMP.slice()].map((l) => l.map((c) => `${c === 'spg' ? ARTY_NATIONS[Math.floor(Math.random() * ARTY_NATIONS.length)] : pickNation()}_${c}`));
    const list = [{ key: this.selectedKey, team: 0, x: SPAWN_PLAYER.x, z: SPAWN_PLAYER.y, heading: Math.PI / 2, name: `You · ${SPECS[this.selectedKey].name}`, me: true }];
    for (const team of [0, 1]) {
      const sp = team === 0 ? SPAWN_PLAYER : SPAWN_ENEMY, dir = team === 0 ? 1 : -1;
      lineups[team].forEach((k, i) => {
        const [ox, oz] = SLOTS[team][i];
        list.push({ key: k, team, x: sp.x + ox, z: sp.y + oz * dir, heading: team === 0 ? Math.PI / 2 : -Math.PI / 2, name: `${NAMES[team][i]} · ${SPECS[k].name}`, ai: true });
      });
    }
    this.launch(list);
  }

  /**
   * Start a battle from a vehicle list ({ key, team, x, z, heading, name, me?, ai? }, in spawn order; the entry with
   * `me` is this screen's tank). `net` is set in a private battle: on the host the battle runs here as usual and
   * `net` shares it; on a player's screen (`net.client`) the host's results are shown instead of simulated.
   */
  launch(list, net = null) {
    this.net = net;
    this.netClient = net?.client ? net : null;
    this.unlockTarget();
    this.audio.init();
    this.audio.click();
    this.clearEntities();
    list.forEach((e, i) => { e.vid ??= i; });
    const meE = list.find((e) => e.me);
    this.myTeam = meE.team;                                   // before the tanks are built: your team wears the ally marking
    this.player = this.addVehicle(meE.key, meE.x, meE.z, meE.heading, meE.team, meE.name);
    this.player.vid = meE.vid;
    this.player.owner = meE.owner ?? 0;
    this.ui.ammo.forEach((b) => {
      const am = this.player.spec.ammo[b.dataset.ammo];
      b.hidden = !am;                           // artillery carries one round type
      if (!am) return;
      b.querySelector('span').textContent = am.label;
      b.querySelector('small').textContent = b.dataset.ammo === 'HE' || this.player.spec.arty ? `${am.dmg} dmg` : `${am.pen} mm`;
    });
    this.spShown = -1; this.shellShown = -1; this.plan = null;
    if (this.artyView) this.setSniper(false);
    this.shell.classList.toggle('is-arty', !!this.player.spec.arty);
    this.ui.dlog.innerHTML = '';
    this.player.ammo = 'AP';
    // AI: one commander per team, the chosen difficulty for every AI tank (a test override can set one per team).
    // On a player's screen in a private battle there is no AI: the host runs it.
    this.aiRng = seededRng(this.aiSeed ?? (Date.now() & 0xffffff));
    this.aiTeams = this.netClient ? null : [0, 1].map((t) => new TeamAI(this, t, this.aiConfig(t)));
    if (!this.netClient) this.world.mapAI?.reset();
    this.byVid = [];
    this.byVid[meE.vid] = this.player;
    for (const e of list) {
      if (e.me) continue;
      const v = this.addVehicle(e.key, e.x, e.z, e.heading, e.team, e.name);
      v.vid = e.vid; v.owner = e.owner ?? -1;
      this.byVid[e.vid] = v;
      if (e.ai && !this.netClient) this.ais.push(new AI(this, v));
    }
    this.buildTeamBar();
    this.setMinimapSize(0);
    this.battleLeft = BATTLE_TIME;
    this.endEruption(); this.endStorm();
    // map events, once per battle at a random moment between 2 and 7 minutes in (the host decides):
    // Paradise Island's volcano erupts, a sandstorm sweeps over Sandstorm Basin, a blizzard over Frostbite Pass
    const when = () => BATTLE_TIME - (120 + Math.random() * 300);
    this.eruptAt = this.world.island && !this.netClient && Math.random() < ERUPT_CHANCE ? when() : -1;
    this.stormAt = STORM_MAPS[this.mapKey] && !this.netClient && Math.random() < STORM_CHANCE ? when() : -1;
    this.spectate = null;
    this.outcome = null;
    this.overT = 0;
    this.cap.progress = [0, 0]; this.cap.team = null;
    this.setAmmo('AP', true);
    this.camYaw = meE.heading; this.camPitch = -0.08; this.camDist = 13; this.setSniper(false);
    this.stats = { shots: 0, hits: 0, damage: 0, kills: 0, taken: 0, assist: 0, assistSpot: 0, assistTrack: 0 };
    this.statsShown = null;
    this.state = 'playing';
    this.audio.siren(false); this.audio.stopAll(); this.servoT = this.servoE = null; this.audio.hold(false); this.audio.startAmbience(this.mapKey);
    this.mechState = new WeakMap(); this.hpWarned = false;
    if (this.world.breakables) this.world.breakables.onSmash = (it) => { this.audio.splinter({ x: it.x, y: it.y + 0.5, z: it.z }, !!it.tall); this.net?.smashed?.(it); };
    this.controls.clear();
    this.shell.hidden = false;
    this.ui.menu.hidden = true;
    this.showBoard(false);
    this.shell.prepend(this.canvas);
    document.documentElement.classList.add('g-playing');
    this.resize();
    this.lockPointer();
    this.banner('BATTLE STARTS', net ? 'Private battle · destroy the enemy team or capture the flag' : `Destroy the enemy team or capture the flag · AI ${DIFFICULTY[this.difficulty].label}`);
    // compile every shader now (all tanks, effects, the artillery mushroom cloud) instead of on first use mid-battle
    // (hidden enemies and the wreck material too: they would otherwise compile when first spotted / first destroyed)
    const unwarm = this.fx.prewarm(this.quality < 1, this.player.pos);
    const vis = this.vehicles.map((v) => v.root.visible);
    this.vehicles.forEach((v) => { v.root.visible = true; });
    this.world.bushGhosts?.forEach((m) => { m.visible = true; m.matrix.makeTranslation(this.player.pos.x, this.player.pos.y, this.player.pos.z); m.matrixWorldNeedsUpdate = true; });
    const probe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), vehicleMaterials().wreck);
    probe.position.copy(this.player.pos); this.scene.add(probe);
    try { this.renderer.compile(this.scene, this.camera); } catch { /* best effort */ }
    this.scene.remove(probe); probe.geometry.dispose(); unwarm();
    this.vehicles.forEach((v, i) => { v.root.visible = vis[i]; });
    this.world.bushGhosts?.forEach((m) => { m.visible = false; });
    this.world.seeThroughBushes(null);            // any bush left see-through by the last battle: solid again
  }
  /**
   * Capture the mouse for the battle (pointer lock: it can't leave the window, e.g. onto a second monitor), going
   * fullscreen first when that option is on. Browsers only allow both right after a click or key press, so when it
   * fails (a private battle that started from the network, or just after Esc) the "Click to take control" overlay shows.
   */
  lockPointer() {
    if (this.touch) return;
    const fail = () => this.syncGrab();
    const lock = () => {
      if (document.pointerLockElement) return;
      try {
        const r = this.canvas.requestPointerLock?.({ unadjustedMovement: true });
        r?.catch?.(() => { try { this.canvas.requestPointerLock?.()?.catch?.(fail); } catch { fail(); } });
      } catch { fail(); }
    };
    const D = document.documentElement;
    let fs = null;
    if (this.fullscreenPref && !document.fullscreenElement && D.requestFullscreen) {
      try { fs = D.requestFullscreen({ navigationUI: 'hide' }); } catch { fs = null; }
    }
    // the lock is asked for once the switch to fullscreen is done (asking during it is refused); the click still counts
    if (fs?.then) fs.then(lock, lock); else lock();
  }
  get fullscreenPref() { return store.get('game:fullscreen', true) !== false; }
  /** Show the "Click to take control" overlay while a battle is on and the game doesn't hold the mouse. */
  syncGrab() {
    const show = this.state === 'playing' && !this.touch && !this.netMenu && !document.pointerLockElement;
    if (this.ui.grab.hidden === show) this.ui.grab.hidden = !show;
  }
  pause(rerender = false) {
    if (this.net && this.state === 'playing') return this.netPause();
    if (this.state !== 'playing' && !(rerender && this.state === 'paused')) return;
    this.unlockTarget();
    this.state = 'paused';
    this.controls.clear();
    this.audio.hold(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.menu(`<h3 class="stencil">Paused</h3>
      <div class="g-menu-btns"><button class="btn primary" data-act="resume">Resume</button><button class="btn" data-act="controls">Controls</button><button class="btn" data-act="restart">Restart</button><button class="btn" data-act="quit">Exit game</button></div>
      <label class="g-mute"><input type="checkbox" ${this.audio.muted ? '' : 'checked'}> Sound</label>
      <label class="g-mute g-fs"><input type="checkbox" ${this.fullscreenPref ? 'checked' : ''}> Fullscreen in battle</label>
      <div class="g-sstyle" role="radiogroup" aria-label="Sound style"><span>Sound style</span>${['cartoon', 'realistic'].map((k) => `<button type="button" class="${this.audio.style === k ? 'on' : ''}" data-sstyle="${k}" role="radio" aria-checked="${this.audio.style === k}">${k === 'cartoon' ? 'Cartoon' : 'Realistic'}</button>`).join('')}</div>
      <div class="g-vols">${CATEGORIES.map((c) => `<label><span>${{ master: 'Master', weapons: 'Weapons', engines: 'Engines', impacts: 'Impacts', ambience: 'Ambience', ui: 'Interface' }[c]}</span><input type="range" min="0" max="100" value="${Math.round(this.audio.vol[c] * 100)}" data-vol="${c}"></label>`).join('')}</div>
      <div class="g-menu-help">${this.helpHtml()}</div>`);
  }
  /** Private battle: the menu opens but nothing stops (the battle runs on the host for everyone). */
  netPause() {
    this.netMenu = true;
    this.unlockTarget();
    this.controls.clear();
    this.trigger = false;
    if (document.pointerLockElement) document.exitPointerLock();
    const host = !this.netClient;
    this.menu(`<h3 class="stencil">Battle menu</h3><p class="g-reason">The battle keeps going while this menu is open: your tank stops and waits.</p>
      <div class="g-menu-btns"><button class="btn primary" data-act="resume">Back to battle</button><button class="btn" data-act="controls">Controls</button>${host ? '<button class="btn" data-act="endnet">End battle for everyone</button>' : '<button class="btn" data-act="leavenet">Leave the room</button>'}</div>
      <label class="g-mute"><input type="checkbox" ${this.audio.muted ? '' : 'checked'}> Sound</label>
      <label class="g-mute g-fs"><input type="checkbox" ${this.fullscreenPref ? 'checked' : ''}> Fullscreen in battle</label>
      <div class="g-vols">${CATEGORIES.map((c) => `<label><span>${{ master: 'Master', weapons: 'Weapons', engines: 'Engines', impacts: 'Impacts', ambience: 'Ambience', ui: 'Interface' }[c]}</span><input type="range" min="0" max="100" value="${Math.round(this.audio.vol[c] * 100)}" data-vol="${c}"></label>`).join('')}</div>
      <div class="g-menu-help">${this.helpHtml()}</div>`);
  }
  resume() {
    this.netMenu = false;
    this.controls.clear();
    this.ui.menu.hidden = true;
    this.state = 'playing';
    this.last = performance.now();
    this.audio.hold(false);
    this.lockPointer();
  }
  endBattle(result, reason) {
    if (this.outcome) return;
    this.outcome = { result, reason };
    this.banner(result === 'win' ? 'VICTORY' : result === 'lose' ? 'DEFEAT' : 'DRAW', reason);
    this.overT = 3;
  }
  gameOver() {
    this.state = 'over';
    this.net?.ended?.();                              // private battle: the room goes back to setting up the next one
    this.audio.siren(false); this.audio.stopAll(); this.servoT = this.servoE = null;
    if (document.pointerLockElement) document.exitPointerLock();
    const s = this.stats, o = this.outcome || { result: 'lose', reason: '' }, score = this.score();
    const net = !!this.net;                         // private battles don't change your best score or the reward progress
    const best = net ? store.get('game:best', 0) : Math.max(store.get('game:best', 0), score);
    if (!net) store.set('game:best', best);
    const ps = this.player.stats, acc = ps.shots ? Math.round((Math.min(ps.hits, ps.shots) / ps.shots) * 100) : 0;
    const title = { win: 'Victory', lose: 'Defeat', draw: 'Draw' }[o.result];
    let unlockNote = '';
    if (o.result === 'win' && !net) {
      const before = this.rewardUnlocked(), wins = this.rewardWins();
      if (!wins[this.mapKey]) { wins[this.mapKey] = 1; store.set('game:wins', wins); }
      const left = Math.max(0, 3 - THEME_KEYS.filter((k) => wins[k]).length);
      unlockNote = !before && this.rewardUnlocked() ? '<p class="g-unlock">🐉 Reward unlocked: the <b>Strider</b> is now in your garage!</p>'
        : !before ? `<p class="g-unlock small">Strider reward: win on ${left} more map${left === 1 ? '' : 's'} to unlock.</p>` : '';
      this.drawPicker();
    }
    this.menu(`<h3 class="stencil g-res-${o.result}">${title}</h3><p class="g-reason">${o.reason}</p>${unlockNote}
      <div class="g-result">
        <div><span>Score</span><b>${score.toLocaleString('en-US')}</b></div>${net ? '<div><span>Battle</span><b>Private</b></div>' : `<div><span>Best</span><b>${best.toLocaleString('en-US')}</b></div>`}
        <div><span>Your kills</span><b>${s.kills}</b></div><div><span>Damage dealt</span><b>${Math.round(s.damage).toLocaleString('en-US')}</b></div>
        <div><span>Accuracy</span><b>${acc}%</b></div><div><span>Survived</span><b>${this.player.alive ? 'Yes' : 'No'}</b></div>
        <div><span>Damage blocked</span><b>${Math.round(ps.blocked).toLocaleString('en-US')}</b></div><div><span>Assisted damage</span><b title="Spotting ${Math.round(s.assistSpot).toLocaleString('en-US')} · tracking ${Math.round(s.assistTrack).toLocaleString('en-US')}">${Math.round(s.assist).toLocaleString('en-US')}</b></div>
      </div>
      ${this.scoreboardHtml()}
      ${net ? '<div class="g-menu-btns"><button class="btn primary" data-act="lobby">Back to the room</button></div>' : '<div class="g-menu-btns"><button class="btn primary" data-act="restart">Play again</button><button class="btn" data-act="quit">Exit game</button></div>'}`);
    this.ui.menu.querySelector('.g-panel').classList.add('wide');
  }
  menu(html) {
    const m = this.ui.menu;
    m.innerHTML = `<div class="g-panel">${html}</div>`;
    m.hidden = false;
    m.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.click();
      const a = b.dataset.act;
      if (a === 'resume') this.resume();
      if (a === 'restart') this.start();
      if (a === 'quit') this.exit();
      if (a === 'controls') this.openControls();
      if (a === 'endnet' && confirm('End the battle for everyone? It counts as a draw.')) { this.resume(); this.finish(-1, 'host'); }
      if (a === 'leavenet' && confirm('Leave the room? You can\'t come back into this battle.')) this.net?.leave();
      if (a === 'lobby') this.net?.toLobby();
    }));
    m.querySelector('.g-mute:not(.g-fs) input')?.addEventListener('change', (e) => this.audio.setMuted(!e.target.checked));
    m.querySelector('.g-fs input')?.addEventListener('change', (e) => {
      store.set('game:fullscreen', e.target.checked);
      if (e.target.checked) document.documentElement.requestFullscreen?.()?.catch?.(() => {});
      else if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
    });
    m.querySelectorAll('[data-sstyle]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); this.audio.setStyle(b.dataset.sstyle);
      m.querySelectorAll('[data-sstyle]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    }));
    m.querySelectorAll('[data-vol]').forEach((r) => r.addEventListener('input', (e) => { e.stopPropagation(); this.audio.setVolume(r.dataset.vol, r.value / 100); }));
  }
  exit() {
    this.endEruption(); this.endStorm();
    this.net?.detach?.();
    this.net = this.netClient = null; this.netMenu = false; this.myTeam = 0;
    this.state = 'preview';
    this.audio.siren(false); this.audio.stopAll(); this.servoT = this.servoE = null;
    if (document.pointerLockElement) document.exitPointerLock();
    this.shell.hidden = true;
    this.ui.menu.hidden = true;
    this.ui.grab.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
    document.documentElement.classList.remove('g-playing');
    this.stage.prepend(this.canvas);
    this.setSniper(false);
    this.setupPreview();
    const best = store.get('game:best', 0);
    const b = this.welcome.querySelector('.g-best');
    if (best) { if (b) b.innerHTML = `Best score <b>${best.toLocaleString('en-US')}</b>`; else this.welcome.insertAdjacentHTML('beforeend', `<div class="g-best">Best score <b>${best.toLocaleString('en-US')}</b></div>`); }
    this.resize();
  }
  helpHtml() {
    return this.touch
      ? '<p>Left stick: drive and turn · Drag on the right: aim the turret · FIRE: shoot · AP/HE: switch ammo · SCOPE: sniper view</p>'
      : `<table><tr><td>${this.controls.primary('forward')} / ${this.controls.primary('back')}</td><td>Forward / reverse</td></tr><tr><td>${this.controls.primary('left')} / ${this.controls.primary('right')}</td><td>Turn (on the spot when stopped)</td></tr>
        <tr><td>Mouse</td><td>Aim turret and gun</td></tr><tr><td>Right click</td><td>Auto-aim: lock the gun on the enemy under the reticle (aims at the tank's centre, no weak spots); right click again to release</td></tr><tr><td>Right button (hold)</td><td>Gun hold: the gun stays on the point it aims at while you look around; release to aim with the mouse again</td></tr><tr><td>Left click</td><td>Fire</td></tr><tr><td>${this.controls.primary('ap')} / ${this.controls.primary('he')}</td><td>Armour piercing / high explosive</td></tr>
        <tr><td>${this.controls.primary('sniper')} · wheel</td><td>Sniper view · zoom</td></tr><tr><td>${this.controls.primary('sniper')} (artillery)</td><td>Artillery view: the mouse moves the aim point over the map, the wheel sets the height; the line is the real shell path (red: blocked or out of range)</td></tr><tr><td>${this.controls.primary('reload')}</td><td>Reload the magazine early (autoloaders, autocannon)</td></tr><tr><td>${this.controls.primary('repair')}</td><td>Repair kit (fixes a broken track, 30 s cooldown)</td></tr><tr><td>${this.controls.primary('siege')}</td><td>Siege mode on/off (Swedish tank destroyer: much better accuracy and gun angles, crawling speed; 2 s to switch, no moving or firing meanwhile)</td></tr><tr><td>${this.controls.primary('mapSmaller')} · ${this.controls.primary('mapBigger')}</td><td>Minimap smaller / bigger (remembered)</td></tr><tr><td>Click (when destroyed)</td><td>Watch the next ally</td></tr><tr><td>${this.controls.primary('board')} (hold)</td><td>Scoreboard</td></tr><tr><td>${this.controls.primary('mute')}</td><td>Mute</td></tr><tr><td>Esc · ${this.controls.primary('pause')}</td><td>Pause</td></tr></table>
        <p>Tank destroyers have a fixed casemate: the gun only swings ±12°, so turn the hull to aim. They hit hardest, aim best and hide best, but reload slowly and have weak sides. A hit on a tank's front or rear wheel knocks its track off and immobilises it until repaired (automatically after 15 s, or instantly with the repair kit).</p>
        <p>Spotting: you see enemies inside your view range minus their camouflage, if nothing blocks the line of sight; allies share what they spot. Scouts see furthest and hide best, heavies the least. Standing in a bush (+28%) or beside a tree you knocked down (+18%) boosts camo; moving lowers it for heavier tanks; firing cuts it sharply for 4 s. Deep water: a tank that goes completely under (Paradise Island's sea) floods and is lost after ${DROWN_TIME} s; the volcano's lava lake destroys a tank in ${LAVA_TIME} s. On Sandstorm Basin a sandstorm blows in once every battle (minutes 2–7) for about a minute: view range is halved and camouflage is 20% better for everyone. On Frostbite Pass a blizzard blows through the same way, and every tank drives 30% slower while it lasts. Shell hits leave marks on the tank: a hole for a penetration, a scorched star for a non-penetration, a gouge for a ricochet. The volcano erupts once in every battle, at a random moment between minutes 2 and 7: lava bombs rain down for half a minute, and an orange ring marks where each one lands. Any enemy within ${PROXIMITY_SPOT} m is spotted automatically, even behind a wall or a hill. The SPOTTED! lamp means the enemy can see you.</p>
        <p>AI difficulty (Easy, Normal or Hard) is set on the battle screen: harder AI reacts faster and plays smarter (cover, flanking, focus fire, weak spots), never with better stats or knowledge of tanks its team hasn't spotted.</p>
        <p>Win by destroying all 7 enemies or by holding the flag circle until the capture bar fills (1.5 minutes; enemies inside freeze it; damaging a capturer knocks it back). AP penetrates armour; angled plates are effectively thicker and steep hits ricochet. Lower plates, sides and rear are weaker. HE barely penetrates but its blast damages tanks behind cover. The reticle turns green where your shell should penetrate.</p>`;
  }
  score() { return Math.round(this.stats.damage + this.stats.kills * 400 + (this.outcome?.result === 'win' ? 2000 : this.outcome?.result === 'draw' ? 500 : 0)); }
  setAmmo(a, silent) {
    if (!this.player?.spec.ammo[a]) return;
    if (a === 'SP' && this.player.spLeft <= 0) { if (!silent) this.msg(`NO ${this.player.spec.ammo.SP.label} LEFT`, 'nopen'); return; }
    if (silent) this.player.ammo = a;
    else if (this.player.selectAmmo(a)) {
      this.netClient?.act('ammo', a);
      // cannon: partial reload; magazine weapons: the loaded magazine is emptied and refilled with the new type
      this.audio.click();
      if (this.player.magazine && this.player.magReloading && this.player.magLeft === 0 && this.player.reloadLeft > this.player.weapon.reload - 0.05) this.msg(`UNLOADING · ${this.player.spec.ammo[a].label} MAGAZINE`, 'saved');
    }
    this.ui.ammo.forEach((b) => b.classList.toggle('on', b.dataset.ammo === a));
  }
  setZoom(z) {
    this.zoom = Math.max(1, Math.min(ZOOMS.length - 1, z));
    this.ui.zoom.textContent = `×${ZOOMS[this.zoom].x}`;
    this.ui.zoom.classList.remove('pop'); void this.ui.zoom.offsetWidth; this.ui.zoom.classList.add('pop');
  }
  setSniper(on) {
    if (on && this.player?.spec.arty) {      // artillery: the tactical view over the battlefield instead of a gun sight
      if (!this.artyView) {
        const p = this.player, f = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
        const a = this.aimPoint && this.aimPoint.distanceTo(p.pos) > 60 ? this.aimPoint.clone() : p.pos.clone().addScaledVector(f, 250);
        this.artyTarget = a; this.artyH = this.artyH || 170;
      }
      this.artyView = true; this.sniper = false; this.zoom = 0;
      this.shell.classList.add('artyview');
      return;
    }
    if (this.artyView) { this.artyView = false; this.shell.classList.remove('artyview'); }
    this.sniper = on;
    if (on) this.setZoom(Math.max(this.zoom, 1)); else this.zoom = 0;
    this.shell.classList.toggle('sniping', on);
    if (this.player) this.player.root.visible = !on;
  }
  banner(title, sub = '') {
    const b = this.ui.banner;
    b.innerHTML = `<b class="stencil">${title}</b>${sub ? `<span>${sub}</span>` : ''}`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }
  /** Running battle log of damage dealt (out) and received (in). */
  /** One running line per autocannon burst and target: rounds that hit, total damage. */
  burstReport(dir, kind, who, dmg) {
    const pen = kind === 'pen', key = `${dir}|${who.name}|${pen}`;
    let r = this.burst;
    if (!r || r.key !== key || this.time - r.t > 1.6) r = this.burst = { key, n: 0, dmg: 0, el: null, m: null };
    r.n++; r.dmg += dmg; r.t = this.time;
    const txt = pen ? `AUTOCANNON ×${r.n} −${Math.round(r.dmg)}` : `NO PENETRATION ×${r.n}`;
    if (r.el?.isConnected) r.el.querySelector('.g-dl-what').textContent = txt; else r.el = this.dlog(dir, kind, who, txt, r.dmg);
    if (r.m?.isConnected) r.m.textContent = txt; else r.m = this.msg(txt, dir === 'out' ? kind : pen ? 'hurt' : 'saved');
  }
  dlog(dir, kind, who, text, dmg) {
    if (!this.ui?.dlog || this.state === 'preview') return;
    const el = document.createElement('div');
    el.className = `g-dl ${dir} ${kind}`;
    const name = who ? who.name.replace(' · ', ' <small>') + (who.name.includes(' · ') ? '</small>' : '') : '';
    el.innerHTML = `<span class="g-dl-arrow">${dir === 'out' ? '▶' : '◀'}</span><span class="g-dl-who">${name}</span><span class="g-dl-what">${text}</span>`;
    this.ui.dlog.prepend(el);
    while (this.ui.dlog.children.length > 7) this.ui.dlog.lastChild.remove();
    return el;
  }
  /**
   * Minimap size (keys ) and = by default): steps from 140 to 420 px, capped to 60% of the window height,
   * remembered. The canvas is redrawn at the new size; the damage log and stats sit just above it.
   */
  setMinimapSize(step = 0) {
    const SIZES = [140, 170, 200, 240, 290, 350, 420];
    let i = this.mmIndex ?? Math.max(0, SIZES.indexOf(store.get('game:minimap', 200)));
    if (i < 0) i = 2;
    const cap = Math.max(140, Math.floor((window.innerHeight || 800) * 0.6));
    i = Math.max(0, Math.min(SIZES.length - 1, i + step));
    while (i > 0 && SIZES[i] > cap) i--;
    this.mmIndex = i;
    const size = SIZES[i];
    store.set('game:minimap', size);
    this.shell?.style.setProperty('--mm', `${size}px`);
    const c = this.ui?.mini;
    if (c && c.width !== size) { c.width = size; c.height = size; this.drawMinimap?.(); }
    if (step) this.msg(`MINIMAP ${size} PX`, 'saved');
  }
  /** The three battle stats under the damage log (damage dealt, damage blocked by your armour, assisted). */
  updateDlStats() {
    const el = this.ui?.dlStats;
    if (!el || !this.player) return;
    const v = [this.stats.damage, this.player.stats.blocked, this.stats.assist].map(Math.round), key = v.join('|');
    if (key === this.statsShown) return;
    this.statsShown = key;
    const f = (n) => n.toLocaleString('en-US');
    el.querySelector('.s-dmg').textContent = f(v[0]); el.querySelector('.s-blk').textContent = f(v[1]); el.querySelector('.s-ast').textContent = f(v[2]);
  }
  /** A tank driven by a person in a private battle (the host or a player), not by the AI. */
  isHuman(v) { return !!this.net && v.owner >= 0; }
  vehicleScore(v) { return Math.round(v.stats.damage + v.stats.kills * 400 + v.stats.blocked * 0.3); }
  scoreboardHtml() {
    const all = this.vehicles.filter((v) => v.stats);
    const mvp = all.reduce((a, b) => (this.vehicleScore(b) > this.vehicleScore(a) ? b : a), all[0]);
    const table = (team) => {
      const rows = all.filter((v) => v.team === team).sort((a, b) => this.vehicleScore(b) - this.vehicleScore(a));
      const tot = rows.reduce((a, v) => ({ dmg: a.dmg + v.stats.damage, kills: a.kills + v.stats.kills }), { dmg: 0, kills: 0 });
      return `<table class="g-sb ${team === this.myTeam ? 'ally' : 'foe'}"><caption>${team === this.myTeam ? 'Your team' : 'Enemy team'} <span>${Math.round(tot.dmg).toLocaleString('en-US')} dmg · ${tot.kills} kills</span></caption>
        <thead><tr><th>Commander</th><th>Tank</th><th>Damage</th><th>Blocked</th><th>Kills</th><th>Hits</th><th>Score</th></tr></thead><tbody>
        ${rows.map((v) => `<tr class="${v.alive ? '' : 'dead'} ${v === this.player ? 'me' : ''} ${this.isHuman(v) ? 'human' : ''}">
          <td>${v === mvp ? '<span class="g-mvp">MVP</span> ' : ''}${this.isHuman(v) ? '<span class="g-hum" title="Player">◆</span>' : ''}${v.name.split(' · ')[0]}</td><td>${v.spec.name}</td>
          <td>${Math.round(v.stats.damage).toLocaleString('en-US')}</td><td>${Math.round(v.stats.blocked).toLocaleString('en-US')}</td>
          <td>${v.stats.kills}</td><td>${v.stats.hits}/${v.stats.shots}</td><td><b>${this.vehicleScore(v).toLocaleString('en-US')}</b></td></tr>`).join('')}
        </tbody></table>`;
    };
    return `<div class="g-sbwrap">${table(this.myTeam)}${table(1 - this.myTeam)}</div><p class="g-sbdiff">${this.net ? '<span class="g-hum">◆</span> Player · ' : ''}AI difficulty: <b>${DIFFICULTY[this.netDiff || this.difficulty].label}</b></p>`;
  }
  showBoard(on) {
    const b = this.ui.board;
    if (on) { b.innerHTML = `<div class="g-panel">${this.scoreboardHtml()}</div>`; b.hidden = false; } else b.hidden = true;
    this.ui.bars.style.visibility = on ? 'hidden' : '';     // tank labels would draw over the list
  }

  msg(text, kind) {
    const el = document.createElement('div');
    el.className = `g-msg ${kind}`;
    el.textContent = text;
    this.ui.msgs.prepend(el);
    while (this.ui.msgs.children.length > 4) this.ui.msgs.lastChild.remove();
    setTimeout(() => el.remove(), 2200);
    return el;
  }

  // ---------------------------------------------------------------- input
  bindInput() {
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); (this.unbind ||= []).push(() => t.removeEventListener(ev, fn, opt)); };
    on(window, 'keydown', (e) => {
      if (this.rebinding) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code !== 'Escape' && e.code) this.controls.rebind(this.rebinding, e.code);
        this.rebinding = null;
        this.openControls();
        return;
      }
      if (e.code === 'F8' && this.aiDebug) { e.preventDefault(); this.aiDebug.toggle(); return; }
      if (this.state !== 'playing') return;
      this.controls.press(e);
      const acts = this.controls.actionsFor(e);
      if (acts.length || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (acts.includes('ap')) this.setAmmo('AP');
      if (acts.includes('he')) this.setAmmo('HE');
      if (acts.includes('sp')) this.setAmmo('SP');
      if (acts.includes('sniper')) this.setSniper(this.player?.spec.arty ? !this.artyView : !this.sniper);
      if (acts.includes('mute')) this.audio.setMuted(!this.audio.muted);
      if (acts.includes('pause')) this.pause();
      if (acts.includes('board')) this.showBoard(true);
      if (acts.includes('repair')) this.playerRepair();
      if (acts.includes('reload')) this.playerReload();
      if (acts.includes('siege')) this.playerSiege();
      if (acts.includes('mapSmaller')) this.setMinimapSize(-1);
      if (acts.includes('mapBigger')) this.setMinimapSize(1);
    }, true);
    on(window, 'keyup', (e) => { this.controls.release(e); if (this.controls.actionsFor(e).includes('board')) this.showBoard(false); });
    on(window, 'blur', () => this.controls.clear());
    on(document, 'pointerlockchange', () => {
      if (!document.pointerLockElement && this.state === 'playing' && !this.touch) this.pause();
      this.syncGrab();
    });
    on(document, 'pointerlockerror', () => this.syncGrab());
    on(this.ui.grab, 'mousedown', (e) => { e.stopPropagation(); if (e.button === 0) this.lockPointer(); });
    on(document, 'mousemove', (e) => {
      if (this.state !== 'playing' || this.touch) return;
      if (!document.pointerLockElement && !e.buttons) return;
      this.look(e.movementX, e.movementY);
    });
    on(this.shell, 'mousedown', (e) => {
      // right button: a quick click toggles auto-aim; held, the gun stays on the point it aims at now (look around freely)
      if (this.state === 'playing' && !this.touch && e.button === 2) { this.rmbDown = performance.now(); this.holdAim = null; return; }
      if (this.state !== 'playing' || this.touch || e.button !== 0 || this.netMenu) return;
      if (!document.pointerLockElement) { this.lockPointer(); return; }   // the first click takes the mouse back, it doesn't fire
      this.trigger = true;                       // held: automatic weapons keep firing (see updatePlayer)
      this.holdArmed = true;
      this.playerFire();
    });
    on(window, 'mouseup', (e) => {
      if (e.button === 0) this.trigger = false;
      if (e.button === 2 && this.rmbDown) {
        const held = this.holdAim;
        this.rmbDown = 0; this.holdAim = null; this.shell.classList.remove('gunhold');
        if (!held && this.state === 'playing') this.toggleLock();   // released before the hold began: a click
      }
    });
    on(window, 'blur', () => { this.trigger = false; this.rmbDown = 0; this.holdAim = null; this.shell.classList.remove('gunhold'); });
    on(this.shell, 'contextmenu', (e) => e.preventDefault());
    on(this.shell, 'wheel', (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      // smooth-scrolling mice and touchpads send bursts of small events: one step per notch
      const now = performance.now();
      if (now - (this.wheelAt || 0) > 220) this.wheelAcc = 0;
      this.wheelAcc = (this.wheelAcc || 0) + (e.deltaMode ? e.deltaY * 40 : e.deltaY);
      if (Math.abs(this.wheelAcc) < 40 || now - (this.wheelStep || 0) < 140) { this.wheelAt = now; return; }
      const dir = Math.sign(this.wheelAcc);
      this.wheelAcc = 0; this.wheelAt = this.wheelStep = now;
      if (this.artyView) this.artyH = Math.max(70, Math.min(320, this.artyH + dir * 30));
      else if (this.sniper) {
        if (dir < 0) this.setZoom(this.zoom + 1);
        else if (this.zoom <= 1) this.setSniper(false);
        else this.setZoom(this.zoom - 1);
      } else {
        this.camDist = Math.max(7, Math.min(30, this.camDist + dir * 2));
        if (dir < 0 && this.camDist <= 7) this.setSniper(true);
      }
    }, { passive: false });
    on(document, 'visibilitychange', () => { if (document.hidden) this.pause(); this.audio.hold(document.hidden || this.state === 'paused'); });

    // Touch: left stick, drag-to-aim on the right, buttons
    if (this.touch) {
      this.stick = { id: null, x: 0, y: 0 };
      const stick = this.ui.stick;
      on(stick, 'pointerdown', (e) => { e.preventDefault(); this.stick.id = e.pointerId; stick.setPointerCapture(e.pointerId); this.moveStick(e); });
      on(stick, 'pointermove', (e) => { if (e.pointerId === this.stick.id) this.moveStick(e); });
      const end = (e) => { if (e.pointerId === this.stick.id) { this.stick = { id: null, x: 0, y: 0 }; this.ui.knob.style.transform = ''; } };
      on(stick, 'pointerup', end); on(stick, 'pointercancel', end);
      let aimId = null, lx = 0, ly = 0;
      on(this.shell, 'pointerdown', (e) => {
        if (this.state !== 'playing' || e.target.closest('button,.g-stick,.g-menu')) return;
        aimId = e.pointerId; lx = e.clientX; ly = e.clientY;
      });
      on(this.shell, 'pointermove', (e) => { if (e.pointerId !== aimId) return; this.look((e.clientX - lx) * 1.6, (e.clientY - ly) * 1.6); lx = e.clientX; ly = e.clientY; });
      on(this.shell, 'pointerup', (e) => { if (e.pointerId === aimId) aimId = null; });
      const fb = this.shell.querySelector('.g-fire');
      on(fb, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fb.setPointerCapture?.(e.pointerId); this.trigger = true; this.holdArmed = true; this.playerFire(); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(fb, ev, () => { this.trigger = false; });
      on(this.shell.querySelector('.g-lockbtn'), 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.toggleLock(); });
      on(this.shell.querySelector('.g-reloadbtn'), 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.playerReload(); });
      on(this.shell.querySelector('.g-siegebtn'), 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.playerSiege(); });
      on(this.shell.querySelector('.g-repairbtn'), 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.playerRepair(); });
      on(this.shell.querySelector('.g-scopebtn'), 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.player?.spec.arty) this.setSniper(!this.artyView); else if (!this.sniper) this.setSniper(true); else if (this.zoom < ZOOMS.length - 1) this.setZoom(this.zoom + 1); else this.setSniper(false); });
    }
  }
  moveStick(e) {
    const r = this.ui.stick.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    this.stick.x = x; this.stick.y = y;
    this.ui.knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  }
  /** R: refill the magazine early (autoloaders and autocannon; a single-shot gun always reloads by itself). */
  /** X: Swedish tank destroyer siege mode on/off. */
  playerSiege() {
    const p = this.player;
    if (this.state !== 'playing' || !p.alive) return;
    if (p.spec.hydro?.mode !== 'siege') { this.msg('SIEGE MODE: SWEDISH TANK DESTROYER ONLY', 'nopen'); return; }
    p.toggleSiege();
    this.netClient?.act('siege');
    this.audio.hydro(p.pos, true, true);
    this.msg(p.hydro.want ? `DEPLOYING SIEGE MODE · ${p.spec.hydro.time} s` : `RETRACTING TO TRAVEL MODE · ${p.spec.hydro.time} s`, 'saved');
  }
  playerReload() {
    const p = this.player;
    if (this.state !== 'playing' || !p.alive || !p.magazine) return;
    if (p.topUp()) { this.netClient?.act('reload'); this.msg(`RELOADING MAGAZINE · ${p.reloadLeft.toFixed(1)} s`, 'saved'); this.audio.click(); }
    else if (!p.magReloading) this.msg('MAGAZINE FULL', 'nopen');
  }
  playerRepair() {
    const p = this.player;
    if (!p.alive) return;
    if (p.useKit()) { this.netClient?.act('kit'); this.msg('TRACKS REPAIRED', 'saved'); this.audio.reload(); }
    else if (p.immobile) this.msg(`REPAIR KIT READY IN ${Math.ceil(p.kitReadyAt - this.time)} s`, 'nopen');
  }
  nextSpectate() {
    const allies = this.vehicles.filter((v) => v.team === this.myTeam && v.alive && v !== this.player);
    if (!allies.length) return;
    const i = allies.indexOf(this.spectate);
    this.spectate = allies[(i + 1) % allies.length];
  }
  look(dx, dy) {
    const c = this.controls;
    if (this.artyView && this.artyTarget) {   // artillery view: the mouse slides the aim point over the ground
      const k = this.artyH * 0.0016 * c.sens, f = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)), r = new THREE.Vector3(-f.z, 0, f.x);
      this.artyTarget.addScaledVector(r, dx * k).addScaledVector(f, -dy * k * (c.invertY ? -1 : 1));
      const p = this.player, off = this.artyTarget.clone().sub(p.pos).setY(0), maxR = p.spec.arty.maxRange * 1.08;
      if (off.length() > maxR) this.artyTarget.copy(p.pos).add(off.setLength(maxR));
      const lim = MAP / 2 - 5;
      this.artyTarget.x = Math.max(-lim, Math.min(lim, this.artyTarget.x)); this.artyTarget.z = Math.max(-lim, Math.min(lim, this.artyTarget.z));
      return;
    }
    const k = (this.sniper ? 0.0008 * (ZOOMS[this.zoom].fov / 30) ** 0.8 : 0.0024) * c.sens;
    this.camYaw -= dx * k;
    this.camPitch = Math.max(-0.7, Math.min(0.45, this.camPitch - dy * k * (c.invertY ? -1 : 1)));
  }
  playerFire() {
    if (this.state === 'playing' && !this.player.alive) { this.nextSpectate(); return; }
    if (this.state !== 'playing' || !this.player.alive) return;
    const p = this.player;
    if (p.hydro?.busy && p.spec.hydro.mode === 'siege') { if (this.time > (this.busyMsgT || 0)) { this.busyMsgT = this.time + 1.2; this.msg(p.hydro.want ? 'DEPLOYING SIEGE MODE · CAN\'T FIRE' : 'RETRACTING · CAN\'T FIRE', 'nopen'); } return; }
    if (this.netClient) { this.netClient.firePress(); return; }   // the host fires (or not) and reports the shot
    if (this.fire(this.player)) this.stats.shots++;
  }

  // ---------------------------------------------------------------- combat
  fire(v) {
    if (this.netClient) return false;              // a player's screen never fires: it asks the host (see net/battle.js)
    const shot = v.fire();
    if (!shot) return false;
    if (this.aiTeams) for (const t of this.aiTeams) t.onShot(v);   // heard / seen by the AI commanders
    v.shotsFired = (v.shotsFired || 0) + 1;
    v.stats.shots++;
    const shell = { pos: shot.origin.clone(), start: shot.origin.clone(), vel: shot.vel, ammoType: shot.ammoType, ammo: shot.ammo, owner: v, pen: shot.ammo.pen, age: 0, ignore: new Set(), ricochets: 0 };
    if (shot.arty) Object.assign(shell, { arty: shot.arty, exact: true, g: shot.arty.g, big: Math.min(2.2, shot.ammo.cal / 110) });
    this.shells.push(shell);
    shell.rapid = shot.rapid;
    this.net?.shot?.(v, shell, shot);
    this.shotFx(v, shell, shot.origin, shot.dir, shot.rapid);
    return true;
  }
  /** The visible and audible side of a shot: tracer, muzzle flash and smoke, gun report, screen shake. */
  shotFx(v, shell, origin, dir, rapid) {
    this.fx.tracer(shell);
    const shot = { origin, dir };
    const d = shot.origin.distanceTo(this.camera.position);
    if (rapid) {                                 // autocannon: small flash, sharp crack, light shake
      this.fx.muzzleSmall(shot.origin, shot.dir);
      if (v.barrelIdx % 3 === 0) this.fx.muzzleTrail(v, 0.5, true);   // a wisp from the barrels every few rounds
      if (this.state !== 'preview') this.audio.gunshot(v, shot.origin, v === this.player);
      if (v === this.player) this.shake = Math.max(this.shake, 0.12);
      return true;
    }
    this.fx.muzzle(shot.origin, shot.dir, v.spec.blast || 1);
    this.fx.muzzleTrail(v, v.spec.blast || 1);                   // smoke curling from the barrel afterwards, and a hanging cloud
    if (this.state !== 'preview') this.audio.gunshot(v, shot.origin, v === this.player);
    if (v === this.player) this.shake = Math.max(this.shake, 0.55 * (v.spec.blast || 1));
    else this.shake = Math.max(this.shake, Math.max(0, 0.3 - d / 400));
    return true;
  }

  updateShells(dt) {
    const ray = this.ray;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      const prev = s.pos.clone();
      if (s.exact) {                       // artillery: exact parabola, so the aiming preview is the real path
        s.pos.addScaledVector(s.vel, dt); s.pos.y -= 0.5 * s.g * dt * dt; s.vel.y -= s.g * dt;
      } else { s.vel.y -= 9.81 * dt; s.pos.addScaledVector(s.vel, dt); }
      s.age += dt;
      if (s.arty && !s.whistled && s.vel.y < 0) {   // incoming whistle when it's about to land near the camera
        const gy = this.world.heightAt(s.pos.x, s.pos.z), tl = (s.pos.y - gy) / -s.vel.y, dc = s.pos.distanceTo(this.camera.position);
        if (tl < 1.3 && dc < 160 && this.state !== 'preview') { s.whistled = true; this.audio.whistle(s.pos.clone(), tl); }
      }
      // supersonic crack when someone else's shell passes close to the listener
      if (!s.flew && s.owner !== this.player && this.state === 'playing' && !s.arty) {
        const c = this.camera.position, ab = s.pos.clone().sub(prev), l2 = ab.lengthSq();
        const tt = l2 > 0 ? Math.max(0, Math.min(1, c.clone().sub(prev).dot(ab) / l2)) : 0, cp = prev.clone().addScaledVector(ab, tt);
        if (tt > 0 && tt < 1 && cp.distanceTo(c) < 9) { s.flew = true; this.audio.flyby(cp); }
      }
      const seg = s.pos.clone().sub(prev), len = seg.length();
      ray.set(prev, seg.normalize());
      ray.near = 0; ray.far = len;
      let best = null;
      for (const h of ray.intersectObjects(this.proxies, false)) {
        const v = h.object.userData.vehicle;
        if ((v === s.owner && s.age < 0.4) || s.ignore.has(h.object)) continue;
        best = { d: h.distance, kind: 'armor', h };
        break;
      }
      const bh = ray.intersectObjects(this.world.blockers, false)[0];
      if (bh && (!best || bh.distance < best.d)) best = { d: bh.distance, kind: 'block', point: bh.point };
      const tp = this.world.raycastTerrain(prev, s.pos);
      if (tp) { const d = tp.distanceTo(prev); if (!best || d < best.d) best = { d, kind: 'ground', point: tp }; }
      if (prev.y > this.world.water && s.pos.y <= this.world.water && (!best || best.kind === 'ground')) this.splash(s.pos);
      let keep = true;
      if (best && s.vis) keep = false;               // a player's screen: the tracer stops here, the host reports what happened
      else if (best) keep = this.impact(s, best);
      else if (s.age > (s.arty ? 14 : 6) || Math.abs(s.pos.x) > MAP || Math.abs(s.pos.z) > MAP) keep = false;
      if (!keep) { this.fx.removeTracer(s); this.shells.splice(i, 1); } else this.fx.orientTracer(s);
    }
  }
  splash(p) {
    for (let i = 0; i < 18; i++) this.fx.smoke.emit({ x: p.x, y: this.world.water, z: p.z, vx: (Math.random() - 0.5) * 4, vy: 6 + Math.random() * 8, vz: (Math.random() - 0.5) * 4, life: 1.2, s0: 0.6, s1: 2.5, c0: [0.8, 0.88, 0.92], a0: 0.7, a1: 0, grav: 12 });
  }

  /** A shell hitting the ground or scenery (not exploding): dirt, sparks on walls and rocks, a scar. */
  groundFx(p, block) {
    this.fx.dirt(p);
    if (block) this.fx.sparks(p, 10, null, [0.9, 0.85, 0.7]);
    this.audio.ground(this.world, p, block);
    this.fx.decals.add(this.world, p.x, p.z, 1, 0, 1.4, 1.4, [0.1, 0.08, 0.06], 0.6, 60);
  }
  /**
   * A shell hitting armour: r = 'x' a wreck, 's' through the tracks (spaced armour), 'a' stopped by the tracks,
   * 'r' ricochet, 'p' penetration, 'n' no penetration.
   */
  armorFx(r, p, n, thick, owner, v) {
    this.hitMarks.add(v, r, p, n, owner);         // the mark the shell leaves on the armour (a hole when it went in)
    const snd = { thick, mine: owner === this.player, onMe: v === this.player };
    if (r === 'x') { this.fx.sparks(p, 12, n); this.audio.armor('nopen', p, snd); }
    else if (r === 's' || r === 'a') { this.fx.sparks(p, 10, n); if (r === 'a') this.audio.armor('nopen', p, snd); }
    else if (r === 'r') { this.fx.sparks(p, 30, n, [1, 0.95, 0.7]); this.audio.armor('rico', p, snd); }
    else if (r === 'p') { this.fx.sparks(p, 26, n); this.fx.glow.emit({ x: p.x, y: p.y, z: p.z, life: 0.25, s0: 3, s1: 1, c0: [1, 0.6, 0.2], a0: 1, a1: 0 }); this.audio.armor('pen', p, snd); }
    else if (r === 'n') { this.fx.sparks(p, 18, n); this.audio.armor('nopen', p, snd); }
  }
  /** Hit report for the shooter and the target: the message, the damage log line (bursts for autocannon). */
  presentReport(owner, v, txt, kind, dmg, rapid) {
    const mine = owner === this.player;
    if (rapid && (mine || v === this.player)) this.burstReport(mine ? 'out' : 'in', kind, mine ? v : owner, dmg);
    else if (mine) { this.msg(txt, kind); this.dlog('out', kind, v, txt, dmg); }
    else if (v === this.player) { this.msg(txt, kind === 'pen' ? 'hurt' : 'saved'); this.dlog('in', kind, owner, txt, dmg); }
  }
  /** A track knocked off by a hit on the sprocket or idler. */
  presentTrack(owner, v, p) {
    this.audio.armor('track', p, { thick: 20, mine: owner === this.player, onMe: v === this.player });
    if (owner === this.player) { this.msg('TRACKED!', 'pen'); this.dlog('out', 'pen', v, 'TRACK DESTROYED', 0); }
    else if (v === this.player) { this.msg(`TRACK DESTROYED — PRESS ${this.controls.primary('repair')} TO REPAIR`, 'hurt'); this.dlog('in', 'pen', owner, 'TRACK DESTROYED', 0); }
  }

  impact(s, best) {
    const dist = (best.point || best.h.point).distanceTo(this.camera.position);
    const mine = s.owner === this.player;
    if (best.kind === 'ground' || best.kind === 'block') {
      const p = best.point;
      if (SHELLS[s.ammo.kind]?.explosive) this.explode(p, s, null);
      else { this.groundFx(p, best.kind === 'block'); this.net?.ev?.({ k: 'g', p: P3(p), b: best.kind === 'block' ? 1 : 0 }); }
      return false;
    }
    const h = best.h, proxy = h.object, v = proxy.userData.vehicle, zone = proxy.userData.zone, t = proxy.userData.armor;
    const n = h.face.normal.clone().transformDirection(proxy.matrixWorld).normalize();
    const dir = s.vel.clone().normalize();
    const cos = Math.abs(dir.dot(n)), angle = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
    const eff = t / Math.max(cos, 0.08);
    const p = h.point;
    const afx = (r) => { this.armorFx(r, p, n, t, s.owner, v); this.net?.ev?.({ k: 'a', r, p: P3(p), n: P3(n, 100), t, o: s.owner.vid, v: v.vid }); };
    if (!v.alive) { afx('x'); return false; }
    const report = (txt, kind, dmg = 0) => {
      this.presentReport(s.owner, v, txt, kind, dmg, s.rapid);
      this.net?.ev?.({ k: 'r', o: s.owner.vid, v: v.vid, txt, kind, dmg: Math.round(dmg), rap: s.rapid ? 1 : 0 });
      if (s.owner.team !== v.team && !s.hitCounted) { s.owner.stats.hits++; s.hitCounted = true; }
      if (kind !== 'pen' && s.owner.team !== v.team) v.stats.blocked += s.ammo.dmg;
    };

    // hits on the drive sprocket or idler knock the track off
    if (zone === 'track') {
      const lp = v.gear.worldToLocal(p.clone()), [tx0, tx1, R] = v.trackEnds;
      if (lp.x > tx1 - R * 1.4 || lp.x < tx0 + R * 1.4) {
        const side = lp.z > 0 ? 1 : 0, was = v.tracksBroken[side];
        v.breakTrack(side);
        if (!was) v.trackedBy = s.owner;
        if (!was) { this.presentTrack(s.owner, v, p); this.net?.ev?.({ k: 'trk', o: s.owner.vid, v: v.vid, p: P3(p) }); }
      }
    }
    const SH = SHELLS[s.ammo.kind] || SHELLS.ap, label = s.ammo.label || s.ammoType;
    // sub-calibre rounds lose some penetration over distance
    if (SH.falloff && !s.fell) { s.fell = true; s.pen *= 1 - SH.falloff * Math.min(1, s.start.distanceTo(p) / 500); }
    if (!SH.explosive) {
      // overmatch (AP only): a shell at least 3x the plate's thickness in calibre goes through at any angle
      const overmatch = s.ammo.kind === 'ap' && (s.ammo.cal || 100) >= t * 3;
      if (proxy.userData.spaced) {
        s.pen -= overmatch ? t : eff * (SH.spacedMul || 1);
        s.ignore.add(proxy);
        if (s.pen <= 0) { afx('a'); report('ABSORBED BY TRACKS', 'nopen'); return false; }
        afx('s');
        s.pos.copy(p).addScaledVector(dir, 0.05);
        return true;
      }
      // steep hits skid off unless the shell hugely overmatches the plate
      // overmatch: a shell more than 3x the plate's thickness in calibre bites instead of skidding off
      if (!overmatch && angle > SH.ricochet && s.ricochets < 1 && (s.ammo.cal || 100) < t * 3) {
        s.vel.reflect(n).multiplyScalar(0.55);
        s.pen *= 0.7;
        s.ricochets++;
        s.ignore.add(proxy);
        s.pos.copy(p).addScaledVector(s.vel.clone().normalize(), 0.15);
        afx('r');
        this.net?.ev?.({ k: 'rs', s: s.sid, o: s.owner.vid, p: P3(s.pos), vel: P3(s.vel) });
        report(`RICOCHET · ${ZONE_NAMES[zone]} ${Math.round(angle)}°`, 'rico');
        return true;
      }
      const roll = s.pen * (0.85 + Math.random() * 0.3);
      if (overmatch || roll >= eff) {
        const dmg = s.ammo.dmg * (0.85 + Math.random() * 0.3);
        afx('p');
        report(`${label === 'AP' ? '' : label + ' '}${overmatch && roll < eff ? 'OVERMATCH' : 'PENETRATION'} −${Math.round(dmg)} · ${ZONE_NAMES[zone]}`, 'pen', dmg);
        this.applyDamage(v, dmg, s.owner, p);
      } else {
        afx('n');
        report(`NO PENETRATION · ${ZONE_NAMES[zone]} ${Math.round(eff)} mm`, 'nopen');
        if (mine) this.stats.hits++;
      }
      return false;
    }
    // High explosive: shallow penetration, big blast
    const effHE = proxy.userData.spaced ? eff + v.spec.armor.side : eff;
    const pens = !proxy.userData.spaced && s.pen * (0.85 + Math.random() * 0.3) >= eff;
    const [kd, ka] = s.ammo.kind === 'hesh' ? [0.6, 0.8] : [0.5, 1.1];   // squash head transfers more of its blast through the plate
    const dmg = pens ? s.ammo.dmg * (0.85 + Math.random() * 0.3) : Math.max(0, s.ammo.dmg * kd - effHE * ka);
    report(pens ? `${label} PENETRATION −${Math.round(dmg)}` : dmg > 0 ? `${label} HIT −${Math.round(dmg)} · ${ZONE_NAMES[zone]}` : `${label} BLOCKED BY ARMOUR`, pens || dmg > 0 ? 'pen' : 'nopen', dmg);
    if (dmg > 0) this.applyDamage(v, dmg, s.owner, p);
    else if (mine) this.stats.hits++;
    this.explode(p, s, v);
    return false;
  }

  /**
   * Artillery blast: every vehicle in the radius is checked once; damage falls off linearly from the centre
   * (half the shell's damage at most, so a direct hit always hurts more) and armour soaks a little. Hills
   * and buildings between the blast and a tank shield it completely.
   */
  /** What an explosion looks and sounds like (artillery: the mushroom cloud). */
  explodeFx(p, R, arty) {
    const dist = p.distanceTo(this.camera.position);
    if (arty) {
      const k = Math.min(2.2, R / 6);
      this.fx.mushroom(p, R, this.quality < 1);           // cosmetic: the cartoon paper mushroom cloud
      this.fx.sparks(p, Math.round(14 * k), null, [1, 0.7, 0.35]);
      this.fx.decals.add(this.world, p.x, p.z, 1, 0, 3.2 * k * 1.6, 3.2 * k * 1.6, [0.06, 0.05, 0.045], 0.8, 120);
      this.audio.explosion(p, k);
      this.shake = Math.max(this.shake, Math.max(0, 1 - dist / (70 * k)) * Math.min(1.5, k));
      return;
    }
    const k = Math.min(1, R / 6);                               // autocannon HE: a pop, not a shell burst
    this.fx.explosion(p, 0.85 * Math.max(0.3, k));
    this.fx.decals.add(this.world, p.x, p.z, 1, 0, 4.5 * k, 4.5 * k, [0.07, 0.06, 0.05], 0.75, 90);
    if (k < 0.5) this.audio.ground(this.world, p); else this.audio.explosion(p, 0.6 + 0.5 * k);
    this.shake = Math.max(this.shake, Math.max(0, 0.9 - dist / 90) * k);
  }
  /** Splash damage report (HE or artillery). */
  presentSplash(owner, v, dmg, arty) {
    if (owner === this.player) { this.msg(`SPLASH −${Math.round(dmg)}`, 'pen'); this.dlog('out', 'pen', v, `${arty ? 'ARTILLERY' : 'HE'} SPLASH −${Math.round(dmg)}`, dmg); }
    else if (v === this.player) { this.msg(`${arty ? 'ARTILLERY BLAST' : 'BLAST DAMAGE'} −${Math.round(dmg)}`, 'hurt'); this.dlog('in', 'pen', owner, `${arty ? 'ARTILLERY SPLASH' : 'HE BLAST'} −${Math.round(dmg)}`, dmg); }
  }

  artyExplode(p, s, direct) {
    const R = s.ammo.splash;
    this.explodeFx(p, R, true);
    this.net?.ev?.({ k: 'e', p: P3(p), R, a: 1 });
    const from = p.clone().add(new THREE.Vector3(0, 0.7, 0)), ray = this.ray;
    for (const v of this.vehicles) {
      if (!v.alive || v === direct || v === s.owner) continue;
      const c = v.center, d = Math.max(0, p.distanceTo(c) - v.radius * 0.6);
      if (d >= R) continue;
      // cover: terrain or a building between the blast and the tank stops it
      if (this.world.raycastTerrain(from, c)) continue;
      const dir = c.clone().sub(from), len = dir.length();
      ray.set(from, dir.normalize()); ray.near = 0; ray.far = len;
      if (ray.intersectObjects(this.world.blockers, false).length) continue;
      const armorRef = (v.spec.armor.roof + v.spec.armor.side) / 2;
      const dmg = s.ammo.dmg * 0.5 * (1 - d / R) - armorRef * 0.4;
      if (dmg <= 0) continue;
      this.presentSplash(s.owner, v, dmg, true);
      this.net?.ev?.({ k: 'sp', o: s.owner.vid, v: v.vid, dmg: Math.round(dmg), a: 1 });
      this.applyDamage(v, dmg, s.owner, p);
    }
  }

  explode(p, s, direct) {
    if (s.arty) return this.artyExplode(p, s, direct);
    const R = s.ammo.splash || 6;
    this.explodeFx(p, R, false);
    this.net?.ev?.({ k: 'e', p: P3(p), R, a: 0 });
    for (const v of this.vehicles) {
      if (!v.alive || v === direct || v === s.owner) continue;
      const d = Math.max(0, p.distanceTo(v.center) - v.radius * 0.6);
      if (d >= R) continue;
      const armorRef = (v.spec.armor.roof + v.spec.armor.side) / 2;
      const dmg = s.ammo.dmg * 0.5 * (1 - d / R) - armorRef * 0.5;
      if (dmg <= 0) continue;
      this.presentSplash(s.owner, v, dmg, false);
      this.net?.ev?.({ k: 'sp', o: s.owner.vid, v: v.vid, dmg: Math.round(dmg), a: 0 });
      this.applyDamage(v, dmg, s.owner, p);
    }
  }

  /**
   * Per-frame audio: the listener on the camera, engines of the nearest tanks, reload mechanics heard from the
   * vehicle (breech, autoloader rammer, magazine, autocannon box), the player's turret and gun servos,
   * suspension changes, low-health warning and ambience.
   */
  updateAudio(dt) {
    const A = this.audio, p = this.player;
    if (!A.ctx) return;
    A.setListener(this.camera);
    A.updateEngines(this.vehicles, p, dt, this.world);
    A.ambientTick(dt);
    for (const v of this.vehicles) {
      if (!v.alive || (v !== p && A.dist(v.pos) > 60)) continue;
      const mine = v === p, W = v.weapon, st = this.mechState.get(v) || { rl: v.reloadLeft, mag: v.magReloading, hs: v.hydro?.state };
      const r0 = st.rl, r1 = v.reloadLeft;
      if (W.type === 'autocannon') { if (v.magReloading && r0 > 1.0 && r1 <= 1.0) A.mech('acReload', v, mine); }
      else if (v.magazine) {
        if (v.magReloading && r0 > 1.3 && r1 <= 1.3) A.mech('magLoad', v, mine);                  // ends on the slam as the magazine is ready
        else if (!v.magReloading && r0 > 0.32 && r1 <= 0.32 && r1 > 0) A.mech('rammer', v, mine);     // next shell rammed home
      } else if (r0 > 0.22 && r1 <= 0.22 && r1 > 0) A.mech('breech', v, mine);
      if (v.hydro && st.hs !== v.hydro.state && v.spec.hydro.mode === 'auto' && (v.hydro.state === 'deploying' || v.hydro.state === 'retracting')) A.hydro(v.pos, false, mine);
      this.mechState.set(v, { rl: r1, mag: v.magReloading, hs: v.hydro?.state });
    }
    // turret traverse and gun elevation servos (yours only)
    if (!this.servoT && A.buffers.servoT) { this.servoT = A.loop('servoT', { cat: 'engines' }); this.servoE = A.loop('servoE', { cat: 'engines' }); }
    if (this.servoT) {
      const tr = p.alive ? Math.min(1, Math.abs(p.turretRate) / Math.max(0.2, p.spec.turretSpeed)) : 0;
      this.servoT.set(tr * 0.035, 0.6 + tr * 0.3);   // servoE may be missing (voice limit): guarded below
      this.gpPrev ??= p.gunPitch;
      const er = p.alive ? Math.min(1, Math.abs(p.gunPitch - this.gpPrev) / Math.max(1e-3, dt) / Math.max(0.2, p.spec.elevSpeed) + Math.abs(p.hydro?.rate || 0) * 3) : 0;
      this.gpPrev = p.gunPitch;
      this.servoE?.set(er * 0.018, 0.7 + er * 0.2);
    }
    // flag capture: an air-raid siren from the flag while the enemy is capturing it
    const E = 1 - this.myTeam, cap = this.cap, enemyCapping = cap.team === E && !cap.contested && cap.progress[E] > 0 && cap.progress[E] < 100;
    A.siren(enemyCapping, { x: CAP.x, y: this.world.heightAt(CAP.x, CAP.y) + 6, z: CAP.y }, true);
    // low health: a warning when you drop under a quarter
    if (p.alive && p.hp < p.spec.hp * 0.25 && !this.hpWarned) { this.hpWarned = true; A.ui('lowhp'); }
  }
  onTreeKnocked(t, v) { if (this.state === 'playing') this.audio.splinter({ x: t.x, y: t.y + 1, z: t.z }, true); this.net?.tree?.(t); }

  /** Hard landing after a jump: dust, a thump, a jolt for the player. */
  onLand(v, impact) {
    if (impact < 2.5) return;
    const d = v.pos.distanceTo(this.camera.position);
    for (let i = 0; i < Math.min(24, impact * 3); i++) {
      const a = Math.random() * 6.283, sp = 2 + Math.random() * impact * 0.8;
      this.fx.smoke.emit({ x: v.pos.x + Math.cos(a) * v.radius, y: v.pos.y + 0.3, z: v.pos.z + Math.sin(a) * v.radius, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 2, vz: Math.sin(a) * sp, life: 1.6 + Math.random(), s0: 1, s1: 4, c0: [0.55, 0.5, 0.42], a0: 0.5, a1: 0, drag: 2 });
    }
    if (this.state !== 'preview') this.audio.landing(this.world, v.pos, impact);
    if (v === this.player) this.shake = Math.max(this.shake, Math.min(0.9, impact * 0.08));
  }
  /** A tank went over (or was righted by its crew). */
  onFlip(v, righted) {
    if (v !== this.player || this.state !== 'playing') return;
    if (righted) this.msg('BACK ON THE TRACKS', 'saved');
    else { this.msg('TANK OVERTURNED — THE CREW RIGHTS IT IN 5 s', 'hurt'); this.shake = Math.max(this.shake, 0.8); }
  }

  /** Ram between enemies: both tanks take damage (see Vehicle.collide for the physics). */
  onRam(a, b, dmgToA, dmgToB, p, vc) {
    if (this.netClient) return;                    // rams are judged by the host
    this.net?.ev?.({ k: 'ram', a: a.vid, b: b.vid, da: Math.round(dmgToA), db: Math.round(dmgToB), p: P3(p), vc: +vc.toFixed(2) });
    this.presentRam(a, b, dmgToA, dmgToB, p, vc);
    for (const [v, other, dmg] of [[b, a, dmgToB], [a, b, dmgToA]]) { const d = Math.round(dmg); if (d >= 1) this.applyDamage(v, d, other, p); }
  }
  presentRam(a, b, dmgToA, dmgToB, p, vc) {
    const kmh = Math.round(vc * 3.6);
    this.fx.sparks(p, 20 + Math.round(vc * 3), null, [1, 0.85, 0.55]);
    this.audio.crash(p, a === this.player || b === this.player);
    if (a === this.player || b === this.player) this.shake = Math.max(this.shake, Math.min(1, 0.25 + vc * 0.05));
    for (const [v, other, dmg, mine] of [[b, a, dmgToB, a === this.player], [a, b, dmgToA, b === this.player]]) {
      const d = Math.round(dmg);
      if (d < 1) continue;
      if (mine) { this.msg(`RAM −${d} · ${kmh} km/h`, 'pen'); this.dlog('out', 'pen', v, `RAM −${d} (${kmh} km/h)`, d); }
      else if (v === this.player) { this.msg(`RAMMED −${d}`, 'hurt'); this.dlog('in', 'pen', other, `RAM −${d} (${kmh} km/h)`, d); }
    }
  }

  applyDamage(v, dmg, attacker, point) {
    if (this.netClient) return;                    // damage is decided by the host only
    dmg = Math.min(dmg, v.hp); // only count damage that actually lands
    const killed = v.damage(dmg);
    if (this.net && dmg > 0) this.net.ev({ k: 'd', v: v.vid, o: attacker?.vid ?? -1, dmg: Math.round(dmg * 10) / 10 });
    if (this.aiTeams && attacker) for (const t of this.aiTeams) t.onDamage(v, attacker, dmg, killed);
    if (attacker && attacker.team !== v.team) { attacker.stats.damage += dmg; if (killed) attacker.stats.kills++; }
    // assisted damage: an ally's damage to an enemy you have immobilised (track still off) or are spotting
    const P = this.player;
    if (P && attacker && attacker !== P && attacker.team === P.team && v.team !== P.team && dmg > 0 && this.state !== 'preview') {
      if (v.immobile && v.trackedBy === P) { this.stats.assist += dmg; this.stats.assistTrack += dmg; }
      else if (v.spottedByPlayer > this.time) { this.stats.assist += dmg; this.stats.assistSpot += dmg; }
    }
    v.stats.received += dmg;
    // hitting a capturing tank knocks its team's capture back
    if (this.state === 'playing' && Math.hypot(v.pos.x - CAP.x, v.pos.z - CAP.y) < CAP_R && this.cap.progress[v.team] > 0) {
      this.cap.progress[v.team] = Math.max(0, this.cap.progress[v.team] - Math.min(35, dmg / 12));
    }
    this.presentHit(v, dmg, attacker);
    if (killed) this.onDestroyed(v, attacker);
  }
  /** Your side of a hit: friendly-fire warning, your damage and hit counts, the red flash and damage direction when it's you. */
  presentHit(v, dmg, attacker) {
    if (attacker === this.player && v.team === this.myTeam && v !== this.player) this.msg('FRIENDLY FIRE', 'hurt');
    if (attacker === this.player && this.state !== 'preview' && v.team !== this.myTeam) { this.stats.damage += dmg; this.stats.hits++; }
    if (v === this.player && attacker) {
      this.stats.taken += dmg;
      this.ui.flash.classList.remove('hit'); void this.ui.flash.offsetWidth; this.ui.flash.classList.add('hit');
      const a = Math.atan2(-(attacker.pos.z - v.pos.z), attacker.pos.x - v.pos.x);
      this.ui.dmgdir.style.setProperty('--a', `${(-(a - this.camYaw) * 180) / Math.PI}deg`);
      this.ui.dmgdir.classList.remove('show'); void this.ui.dmgdir.offsetWidth; this.ui.dmgdir.classList.add('show');
      this.shake = Math.max(this.shake, 0.7);
    } else if (v === this.player) this.stats.taken += dmg;
  }

  onDestroyed(v, attacker) {
    this.net?.ev?.({ k: 'kill', v: v.vid, o: attacker?.vid ?? -1 });
    this.presentDestroyed(v, attacker);
    if (this.state === 'playing') this.checkOutcome();
  }
  /**
   * Paradise Island: the volcano erupts (see eruption.js). The host (or a solo game) picks the seed and tells the
   * other players, so every screen sees the same lava bombs; debug: __game.erupt().
   */
  erupt(seed = (Math.random() * 2 ** 31) | 0) {
    this.eruptAt = -1;
    if (!this.world.island || this.eruption) return;
    if (!this.netClient) this.net?.ev?.({ k: 'erupt', s: seed });
    this.eruption = new Eruption(this, seed);
    this.banner('THE VOLCANO RUMBLES', 'An eruption is coming · get clear of the mountain');
  }
  endEruption() { this.eruption?.dispose(); this.eruption = null; this.eruptAt = -1; }
  /**
   * A storm for about a minute (see weather.js): on Sandstorm Basin a sandstorm (view range halved, camouflage ×1.2),
   * on Frostbite Pass a blizzard (mobility −30%). Debug: __game.weatherStorm().
   */
  weatherStorm(seed = (Math.random() * 2 ** 31) | 0) {
    this.stormAt = -1;
    const kind = STORM_MAPS[this.mapKey];
    if (!kind || this.storm) return;
    if (!this.netClient) this.net?.ev?.({ k: 'storm', s: seed });
    this.storm = new Storm(this, kind, seed);
    if (kind === 'sand') this.banner('SANDSTORM', `View range halved · camouflage +${Math.round((STORM_CAMO - 1) * 100)}% · it passes in about a minute`);
    else this.banner('BLIZZARD', `Tanks drive ${Math.round((1 - BLIZZARD_MOBILITY) * 100)}% slower in the snow · it passes in about a minute`);
  }
  endStorm() { this.storm?.dispose(); this.storm = null; this.stormAt = -1; }
  /** View range of a vehicle right now (the sandstorm halves it). */
  viewOf(v) { return this.storm?.active && this.storm.kind === 'sand' ? v.spec.view * STORM_VIEW : v.spec.view; }
  /** Mobility multiplier for every tank right now (the blizzard slows them; see Vehicle.update). */
  get weatherMobility() { return this.storm ? this.storm.mobility : 1; }
  /**
   * Deep water: a tank whose turret roof is under the surface floods; after DROWN_TIME seconds it is lost (the host
   * decides in a private battle; every screen keeps its own count for the warning).
   */
  updateDrowning(dt) {
    const W = this.world.water, I = this.world.island, p = this.player;
    for (const v of this.vehicles) {
      const under = v.alive && W > v.pos.y + v.spec.dims.H + v.spec.dims.th;
      v.underwater = under ? (v.underwater || 0) + dt : 0;
      const lava = v.alive && !!I?.inLava(v.pos.x, v.pos.z, v.pos.y);
      v.inLava = lava ? (v.inLava || 0) + dt : 0;
      if (this.netClient || this.state === 'preview') continue;
      if (under && v.underwater >= DROWN_TIME) { v.drowned = true; this.applyDamage(v, v.hp, null, null); }
      else if (lava && v.inLava >= LAVA_TIME) { v.burned = true; this.applyDamage(v, v.hp, null, null); }
    }
    const el = this.ui.drown;
    if (!el) return;
    const live = p?.alive && this.state !== 'preview', lavaLeft = live && p.inLava > 0 ? Math.max(0, LAVA_TIME - p.inLava) : -1;
    const left = lavaLeft >= 0 ? lavaLeft : live && p.underwater > 0 ? Math.max(0, DROWN_TIME - p.underwater) : -1;
    if (left < 0) { if (!el.hidden) el.hidden = true; return; }
    const txt = lavaLeft >= 0 ? `LAVA · DESTROYED IN ${Math.ceil(left)} s` : `UNDERWATER · FLOODED IN ${Math.ceil(left)} s · GET OUT`;
    if (el.textContent !== txt) el.textContent = txt;
    el.hidden = false;
    el.classList.toggle('urgent', left < 6 || lavaLeft >= 0);
  }
  /** A tank blows up: fireball, turret thrown, wreck; kill messages. */
  presentDestroyed(v, attacker) {
    const c = v.center, drowned = !attacker && v.underwater >= DROWN_TIME - 1.5, burned = !attacker && v.inLava >= LAVA_TIME - 1, bombed = !attacker && v.lavaBombAt > this.time - 1.5;
    this.fx.explosion(c, 1.6);
    this.audio.vehicleDestroyed(c);
    if (attacker === this.player && v.team !== this.player.team) this.audio.ui('kill');
    // turret thrown by the ammunition detonation
    this.scene.attach(v.turret);
    this.fx.debris.push({ obj: v.turret, vel: new THREE.Vector3((Math.random() - 0.5) * 5, 9 + Math.random() * 6, (Math.random() - 0.5) * 5), spin: new THREE.Vector3((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5) });
    v.destroy();
    this.wrecks.push({ v, t: 0 });
    if (attacker === this.player && v !== this.player && v.team !== this.myTeam) {
      this.stats.kills++;
      this.msg(`${v.name.toUpperCase()} DESTROYED`, 'kill');
      this.dlog('out', 'kill', v, 'DESTROYED', 0);
    } else if (this.state === 'playing' && v !== this.player) {
      this.msg(`${v.team === this.myTeam ? 'ALLY' : 'ENEMY'} ${v.name.split(' · ')[0].toUpperCase()} ${drowned ? 'SANK' : burned ? 'BURNED IN THE LAVA' : bombed ? 'HIT BY A LAVA BOMB' : 'DESTROYED'}`, v.team === this.myTeam ? 'hurt' : 'saved');
    }
    if (v === this.player && this.state === 'playing') {
      this.msg(drowned ? 'YOUR TANK FLOODED AND SANK — WATCHING ALLIES' : bombed ? 'A LAVA BOMB DESTROYED YOUR TANK — WATCHING ALLIES' : burned ? 'YOUR TANK BURNED IN THE LAVA — WATCHING ALLIES' : 'YOUR VEHICLE WAS DESTROYED — WATCHING ALLIES', 'hurt');
      this.dlog('in', 'kill', attacker, drowned ? 'FLOODED' : burned || bombed ? 'LAVA' : 'DESTROYED YOU', 0);
      this.setSniper(false);
    }
  }

  checkOutcome() {
    if (this.outcome) return;
    const A = this.myTeam, E = 1 - A, alive = [0, 1].map((t) => this.vehicles.filter((v) => v.team === t && v.alive).length);
    if (!alive[E]) this.finish(A, 'kill');
    else if (!alive[A]) this.finish(E, 'kill');
    else if (this.cap.progress[A] >= 100) this.finish(A, 'cap');
    else if (this.cap.progress[E] >= 100) this.finish(E, 'cap');
    else if (this.battleLeft <= 0) this.finish(-1, 'time');
  }
  /** The battle is decided: `winner` team (-1 a draw), `why` 'kill' | 'cap' | 'time' | 'host' (ended by the host). */
  finish(winner, why) {
    if (this.outcome) return;
    this.net?.ev?.({ k: 'end', w: winner, why });
    const mine = winner === this.myTeam, res = winner < 0 ? 'draw' : mine ? 'win' : 'lose';
    const reason = { kill: mine ? 'All enemy vehicles destroyed' : 'Your team was destroyed', cap: mine ? 'Capture point secured' : 'The enemy captured the flag', time: 'Time ran out', host: 'The host ended the battle' }[why] || '';
    this.endBattle(res, reason);
  }

  /**
   * Predicted result of a shot from `shooter` at `point` on tank `T` with round `ammoKey` (AI aim and ammo
   * choice): the same armour maths as the player's reticle (effective thickness, ricochet, overmatch, spaced
   * armour). 'good' | 'maybe' | 'bad' | 'he' | 'blocked'.
   */
  predictPen(shooter, T, point, ammoKey = 'AP') {
    const am = shooter.spec.ammo[ammoKey] || shooter.spec.ammo.AP, SH = SHELLS[am.kind] || SHELLS.ap;
    const origin = shooter.muzzles?.length ? shooter.muzzles[0].getWorldPosition(new THREE.Vector3()) : shooter.pos.clone().setY(shooter.pos.y + shooter.spec.dims.H + shooter.spec.dims.th * 0.5);
    // the ground first: a crest between gun and aim point eats the shell even when the turret top can see the tank
    const fall = 0.5 * 9.81 * (origin.distanceTo(point) / (am.speed || 300)) ** 2;   // the arc rises above the line by about this much
    if (this.world.raycastTerrain(origin, point.clone().setY(point.y + Math.min(fall, 1.5) * 0.25))) return { state: 'blocked' };
    const d = point.clone().sub(origin), len = d.length() + 3;
    d.normalize();
    this.ray.set(origin, d); this.ray.near = 0; this.ray.far = len;
    const hits = this.ray.intersectObjects(T.proxies, false);
    if (!hits.length) return { state: 'blocked' };
    this.ray.far = hits[0].distance;
    if (this.ray.intersectObjects(this.world.blockers, false).length) return { state: 'blocked' };
    if (SH.explosive) return { state: 'he' };
    let penLeft = am.pen;
    for (const h of hits) {
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize();
      const cos = Math.abs(d.dot(n)), eff = h.object.userData.armor / Math.max(cos, 0.08);
      const ang = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
      const om = am.kind === 'ap' && (am.cal || 100) >= h.object.userData.armor * 3;
      if (h.object.userData.spaced) { penLeft -= om ? h.object.userData.armor : eff * (SH.spacedMul || 1); continue; }
      if (om) return { state: 'good', eff };
      if (ang > SH.ricochet) return { state: 'bad', eff, zone: h.object.userData.zone };
      return { state: penLeft >= eff * 1.12 ? 'good' : penLeft >= eff * 0.88 ? 'maybe' : 'bad', eff, zone: h.object.userData.zone };
    }
    return { state: 'maybe' };
  }
  /** True when nothing friendly is between the shooter and its target. */
  clearShot(v, target) {
    const { origin } = v.muzzleRay(), to = target.center, d = to.clone().sub(origin), len = d.length();
    this.ray.set(origin, d.normalize()); this.ray.near = 0; this.ray.far = len;
    const hit = this.ray.intersectObjects(this.proxies, false).find((h) => h.object.userData.vehicle !== v);
    return !hit || hit.object.userData.vehicle.team !== v.team || !hit.object.userData.vehicle.alive;
  }

  /** Camouflage of a vehicle right now (0..0.9). */
  camoOf(v) {
    const s = v.spec;
    const moving = Math.abs(v.speed) > 0.8 || Math.abs(v.yawRate) > 0.12;
    let c = s.camo * (moving ? s.camoMove : 1);
    const bush = this.world.bushCamo(v.pos.x, v.pos.z), tree = this.world.fallenCamo(v.pos.x, v.pos.z);
    c += bush + tree;
    const fired = this.time - v.lastFire < 4;
    if (fired) c *= s.fireCamo || 0.3;
    const storm = !!this.storm?.active && this.storm.kind === 'sand';
    if (storm) c *= STORM_CAMO;                       // the sandstorm hides everyone a little better
    v.camoInfo = { value: Math.min(0.9, c), moving, bush: bush > 0, tree: tree > 0, fired, storm };
    return v.camoInfo.value;
  }
  sightLine(a, b) {
    const from = a.pos.clone(); from.y += a.spec.dims.H + a.spec.dims.th + 0.6;
    for (const yOff of [0.4, a === b ? 0 : b.spec.dims.H + b.spec.dims.th]) {
      const to = b.pos.clone(); to.y += yOff + 0.3;
      if (this.world.raycastTerrain(from, to)) continue;
      const d = to.clone().sub(from), len = d.length();
      this.ray.set(from, d.normalize()); this.ray.near = 0; this.ray.far = len;
      if (this.ray.intersectObjects(this.world.blockers, false).length === 0) return true;
    }
    return false;
  }
  updateSpotting() {
    const t = this.time, A = this.myTeam, E = 1 - A, wasSpotted = this.player.spottedBy[E] > t;
    if (this.netClient) this.netClient.spotting(t);     // a player's screen: the host decides who is seen
    else for (const target of this.vehicles) {
      if (!target.alive) { target.spottedBy = [Infinity, Infinity]; continue; }
      const camo = this.camoOf(target);
      for (const obs of this.vehicles) {
        if (obs === this.player && obs.alive && obs.team !== target.team) {      // your own spotting (assist credit)
          const view = this.viewOf(obs), spotDist = Math.max(50, view - (view - 50) * camo);
          const d = obs.pos.distanceTo(target.pos);
          if (d <= PROXIMITY_SPOT || (d <= spotDist && this.sightLine(obs, target))) { target.spottedByPlayer = t + 2; target.spottedBy[obs.team] = t + 2; }
          continue;
        }
        if (!obs.alive || obs.team === target.team || target.spottedBy[obs.team] > t + 1.5) continue;
        const d = obs.pos.distanceTo(target.pos), view = this.viewOf(obs);
        const spotDist = Math.max(50, view - (view - 50) * camo);
        if (d <= PROXIMITY_SPOT || (d <= spotDist && this.sightLine(obs, target))) target.spottedBy[obs.team] = t + 2;
      }
    }
    const now = this.player.alive && this.player.spottedBy[E] > t;
    if (now && !wasSpotted && this.state === 'playing') { this.audio.spotted?.(); this.ui.lamp.classList.remove('on'); void this.ui.lamp.offsetWidth; }
    this.ui.lamp.classList.toggle('on', now);
    // enemies the team can't see are hidden from the player
    for (const v of this.vehicles) {
      if (v.team === A || !v.alive) { v.root.visible = !(v === this.player && this.sniper); continue; }
      const seen = v.spottedBy[A] > t || this.state === 'preview';
      v.root.visible = seen;
      if (seen) v.lastSeenAt = v.pos.clone();
    }
  }

  lineOfSight(a, b) {
    const from = a.pos.clone(); from.y += a.spec.dims.H + a.spec.dims.th + 0.3;
    const to = b.center;
    if (this.world.raycastTerrain(from, to)) return false;
    const d = to.clone().sub(from), len = d.length();
    this.ray.set(from, d.normalize());
    this.ray.near = 0; this.ray.far = len;
    return this.ray.intersectObjects(this.world.blockers, false).length === 0;
  }

  // ---------------------------------------------------------------- per-frame
  updatePlayer(dt) {
    const p = this.player, c = this.controls;
    if (!p.alive) return;
    if (this.netMenu) { p.input.throttle = 0; p.input.steer = 0; return; }   // private battle menu open: the battle goes on, your tank waits
    let th = (c.isDown('forward') ? 1 : 0) - (c.isDown('back') ? 1 : 0);
    let st = (c.isDown('right') ? 1 : 0) - (c.isDown('left') ? 1 : 0);
    if (this.stick && this.stick.id !== null) { th = -this.stick.y; st = this.stick.x; if (Math.abs(th) < 0.2) th = 0; }
    p.input.throttle = th;
    p.input.steer = st;
    p.input.carReverse = c.carReverse;
    p.input.aim = this.aimPoint;
    if (this.lock) this.updateLock(dt);
    // gun hold: right button held past a click (0.25 s) keeps the gun on the point it aimed at when the hold began
    if (this.rmbDown && !this.holdAim && performance.now() - this.rmbDown > 250) {
      this.holdAim = (this.lock ? p.input.aim : this.aimPoint).clone();
      if (this.lock) this.unlockTarget();
      this.shell.classList.add('gunhold');
    }
    if (this.holdAim) p.input.aim = this.holdAim;
    // artillery: aiming outside the gun's traverse swings the hull toward the aim point
    if (p.spec.arty && p.spec.traverse && p.arcNeed && st === 0) p.input.steer = p.arcNeed > 0 ? -1 : 1;
    // (private battle: the host does this from the trigger state in your input)
    if (!this.netClient && this.trigger && p.weapon.type === 'autocannon' && p.reloadLeft === 0) this.playerFire();
    // sequential autoloader: holding the trigger fires the next shell as soon as it is rammed (a new press after a full reload)
    if (!this.netClient && this.trigger && p.weapon.hold && this.holdArmed && p.reloadLeft === 0 && p.magLeft > 0 && !p.magReloading) this.playerFire();
    if (p.weapon.hold && p.magLeft <= 0) this.holdArmed = false;
    // mode change: tell the player why the tank won't move
    if (p.hydro?.busy && p.spec.hydro.mode === 'siege' && (c.isDown('forward') || c.isDown('back') || c.isDown('left') || c.isDown('right')) && this.time > (this.busyMsgT || 0)) {
      this.busyMsgT = this.time + 1.2; this.msg(p.hydro.want ? 'DEPLOYING SIEGE MODE · CAN\'T MOVE' : 'RETRACTING · CAN\'T MOVE', 'nopen');
    }
  }

  updateCamera(dt) {
    const p = this.player, cam = this.camera;
    const dir = new THREE.Vector3(Math.cos(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), -Math.sin(this.camYaw) * Math.cos(this.camPitch));
    if (this.state === 'preview') {
      this.previewT += dt;
      const a = this.previewT * 0.07 + 0.6;
      const c = this.previewTanks.reduce((acc, v) => acc.add(v.pos), new THREE.Vector3()).divideScalar(this.previewTanks.length);
      cam.position.set(c.x + Math.cos(a) * 46, c.y + 14 + Math.sin(this.previewT * 0.2) * 2, c.z + Math.sin(a) * 46);
      cam.lookAt(c.x, c.y + 1.5, c.z);
      cam.fov = 45;
      cam.updateProjectionMatrix();
      return;
    }
    if (this.artyView && p.alive && this.artyTarget) {
      // tactical camera: high above and behind the aim point, looking down on it
      const f = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      const t = this.artyTarget;
      t.y = this.surfaceAt(t.x, t.z, p);
      cam.position.copy(t).addScaledVector(f, -this.artyH * 0.5);
      cam.position.y = t.y + this.artyH;
      cam.fov = 50;
      cam.updateProjectionMatrix();
      cam.lookAt(t);
      if (this.shake > 0.01) { cam.position.add(new THREE.Vector3(randn(), randn(), randn()).multiplyScalar(this.shake * 0.3)); this.shake *= Math.exp(-dt * 6); }
      this.aimPoint = t.clone();
      return;
    }
    let follow = p;
    if (!p.alive) {
      if (!this.spectate || !this.spectate.alive) { this.spectate = null; this.nextSpectate(); }
      follow = this.spectate || p;
    }
    if (this.sniper && p.alive) {
      const g = p.gun.getWorldPosition(new THREE.Vector3());
      cam.position.copy(g).add(new THREE.Vector3(0, 0.55, 0)).addScaledVector(dir, -0.6);
      cam.fov = ZOOMS[this.zoom].fov;
    } else {
      const pivot = follow.pos.clone().add(new THREE.Vector3(0, 2.8, 0));
      cam.position.copy(pivot).addScaledVector(dir, -this.camDist);
      cam.position.y += this.camDist * 0.12;
      const gy = this.world.heightAt(cam.position.x, cam.position.z) + 1;
      if (cam.position.y < gy) cam.position.y = gy;
      cam.fov = 60;
    }
    cam.updateProjectionMatrix();
    cam.lookAt(cam.position.clone().add(dir));
    if (this.shake > 0.01) {
      cam.position.add(new THREE.Vector3(randn(), randn(), randn()).multiplyScalar(this.shake * 0.18));
      this.shake *= Math.exp(-dt * 6);
    }
    // Aim point: what the camera centre is looking at
    const far = cam.position.clone().addScaledVector(dir, 700);
    this.ray.set(cam.position, dir);
    this.ray.near = this.sniper ? 0 : this.camDist * 0.8; this.ray.far = 700;
    let best = null;
    const ph = this.ray.intersectObjects(this.proxies.filter((o) => o.userData.vehicle !== p && o.userData.vehicle !== follow), false)[0];
    if (ph) best = ph.point;
    const bh = this.ray.intersectObjects(this.world.blockers, false)[0];
    if (bh && (!best || bh.distance < best.distanceTo(cam.position))) best = bh.point;
    const tp = this.world.raycastTerrain(cam.position.clone().addScaledVector(dir, this.ray.near), far);
    if (tp && (!best || tp.distanceTo(cam.position) < best.distanceTo(cam.position))) best = tp;
    this.aimPoint = best || far;
  }

  // ---------------------------------------------------------------- auto-aim (right mouse button)
  /**
   * Auto-aim keeps the gun on the geometric centre of one enemy tank: no weak spots, no armour logic, no lead.
   * Whether a target may be locked is decided here (alive, enemy, spotted by the shooter's team, in range):
   * in multiplayer the authoritative game would run this same check; shots are settled by the shell physics.
   */
  canLock(shooter, T) {
    if (shooter.spec.arty) return false;                                                // artillery has no auto-aim
    if (!T || !T.alive || T.team === shooter.team || !this.vehicles.includes(T)) return false;
    if (!(T.spottedBy[shooter.team] > this.time)) return false;
    const lim = MAP / 2;
    return T.pos.distanceTo(shooter.pos) < 700 && Math.abs(T.pos.x) < lim && Math.abs(T.pos.z) < lim;
  }
  /** The enemy under the reticle: the tank the camera centre points at, else the closest spotted one within ~40 px, in clear view. */
  lockCandidate() {
    const p = this.player, cam = this.camera, ray = this.ray;
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
    ray.set(cam.position, dir); ray.near = this.artyView ? 0 : this.sniper ? 0 : this.camDist * 0.8; ray.far = 800;
    const hit = ray.intersectObjects(this.proxies.filter((o) => o.userData.vehicle.team !== p.team && o.userData.vehicle.alive), false)[0];
    if (hit) {
      const T = hit.object.userData.vehicle, bh = ray.intersectObjects(this.world.blockers, false)[0];
      const tp = this.world.raycastTerrain(cam.position.clone().addScaledVector(dir, ray.near), hit.point);
      if ((!bh || bh.distance > hit.distance) && !tp && this.canLock(p, T)) return T;
    }
    // otherwise the spotted enemy nearest to the screen centre or to the gun reticle, within ~50 px
    const w = this.shell.clientWidth, h = this.shell.clientHeight, xr = this.xhairAt || [w / 2, h / 2];
    let best = null, bd = Math.max(50, h * 0.07);
    for (const T of this.vehicles) {
      if (!this.canLock(p, T)) continue;
      const sp = T.center.project(cam);
      if (sp.z > 1) continue;
      const sx = (sp.x * 0.5 + 0.5) * w, sy = (-sp.y * 0.5 + 0.5) * h;
      const d = Math.min(Math.hypot(sx - w / 2, sy - h / 2), Math.hypot(sx - xr[0], sy - xr[1]));
      if (d < bd && this.sightLine(p, T)) { bd = d; best = T; }
    }
    return best;
  }
  toggleLock() {
    if (this.state !== 'playing' || !this.player.alive) return;
    const T = this.lockCandidate();
    if (this.lock && (!T || T === this.lock.target)) { this.unlockTarget(); this.audio.ui('unlock', 0.8); return; }
    if (!T) return;
    this.lock = { target: T, blockedT: 0, lostT: 0, checkT: 0, blocked: false };
    this.audio.ui('lock', 0.8);
  }
  unlockTarget(reason) {
    if (!this.lock) return;
    this.lock = null;
    if (this.ui?.lockon) this.ui.lockon.hidden = true;
    this.shell?.classList.remove('locked');
    if (reason && this.state === 'playing') this.msg(reason, 'nopen');
  }
  /** Every frame while locked: aim at the target's centre, or drop the lock when it stops being valid. */
  updateLock(dt) {
    const L = this.lock, p = this.player, T = L.target;
    if (!p.alive) return this.unlockTarget();
    if (!T.alive || !this.vehicles.includes(T)) return this.unlockTarget(T.alive ? 'TARGET LOST' : '');
    if (!this.canLock(p, T) && T.spottedBy[p.team] > this.time) return this.unlockTarget('TARGET LOST');   // out of range or out of bounds
    L.lostT = T.spottedBy[p.team] > this.time ? 0 : L.lostT + dt;          // unseen by the team for 1 s: lost
    if (L.lostT > 1) return this.unlockTarget('TARGET LOST');
    if ((L.checkT -= dt) <= 0) { L.checkT = 0.2; L.blocked = !this.sightLine(p, T); }
    L.blockedT = L.blocked ? L.blockedT + dt : 0;                           // behind solid cover for 2 s: dropped
    if (L.blockedT > 2) return this.unlockTarget('LOCK BLOCKED');
    const c = T.center;                                                     // general centre of the tank, nothing smarter
    p.input.aim = c;
    if (this.artyView && this.artyTarget) this.artyTarget.set(c.x, c.y, c.z);
  }
  /** Lock indicator: corner brackets around the target on screen, a diamond with the range above it. */
  drawLock() {
    const el = this.ui.lockon, L = this.lock;
    this.shell.classList.toggle('locked', !!L);
    if (!L) { if (!el.hidden) el.hidden = true; return; }
    const T = L.target, cam = this.camera, w = this.shell.clientWidth, h = this.shell.clientHeight, d = T.spec.dims;
    const f = T.forward(), r = T.right();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = false;
    for (const sl of [-0.5, 0.5]) for (const sw of [-0.5, 0.5]) for (const hy of [0.2, d.H + d.th]) {
      const q = T.pos.clone().addScaledVector(f, sl * d.L).addScaledVector(r, sw * d.W); q.y += hy;
      const sp = q.project(cam);
      if (sp.z > 1) behind = true;
      const sx = (sp.x * 0.5 + 0.5) * w, sy = (-sp.y * 0.5 + 0.5) * h;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    el.hidden = behind;
    if (behind) return;
    const pad = 6;
    el.style.transform = `translate(${(x0 - pad).toFixed(1)}px, ${(y0 - pad).toFixed(1)}px)`;
    el.style.width = `${Math.max(18, x1 - x0 + pad * 2).toFixed(1)}px`; el.style.height = `${Math.max(14, y1 - y0 + pad * 2).toFixed(1)}px`;
    el.classList.toggle('blocked', L.blocked);
    const txt = `${Math.round(T.pos.distanceTo(this.player.pos))} m${L.blocked ? ' · BLOCKED' : ''}`;
    if (this.ui.lockd.textContent !== txt) this.ui.lockd.textContent = txt;
  }

  /** Top surface under (x, z) for the artillery aim point: a tank's hull or roof, a building, or the ground. */
  surfaceAt(x, z, ignore) {
    const ray = this.ray, o = new THREE.Vector3(x, 400, z);
    ray.set(o, new THREE.Vector3(0, -1, 0)); ray.near = 0; ray.far = 600;
    let y = this.world.heightAt(x, z);
    const hv = ray.intersectObjects(this.proxies.filter((m) => m.userData.vehicle !== ignore), false)[0];
    if (hv) y = Math.max(y, hv.point.y);
    const hb = ray.intersectObjects(this.world.blockers, false)[0];
    if (hb) y = Math.max(y, hb.point.y);
    return y;
  }

  /**
   * Simulate an artillery shell exactly as updateShells moves it (same parabola, same collision tests:
   * tanks, buildings and rocks, terrain). Used for the aiming preview and by the artillery AI.
   */
  traceArty(origin, vel, g, owner, step = 1 / 20, maxT = 14) {
    const ray = this.ray, pos = origin.clone(), v = vel.clone(), prev = new THREE.Vector3(), pts = [origin.clone()];
    const tanks = this.proxies.filter((o) => o.userData.vehicle !== owner);
    for (let t = 0; t < maxT; t += step) {
      prev.copy(pos);
      pos.addScaledVector(v, step); pos.y -= 0.5 * g * step * step; v.y -= g * step;
      const seg = pos.clone().sub(prev), len = seg.length();
      ray.set(prev, seg.normalize()); ray.near = 0; ray.far = len;
      let best = null;
      const hv = ray.intersectObjects(tanks, false)[0];
      if (hv) best = { d: hv.distance, point: hv.point, kind: 'tank', vehicle: hv.object.userData.vehicle };
      const hb = ray.intersectObjects(this.world.blockers, false)[0];
      if (hb && (!best || hb.distance < best.d)) best = { d: hb.distance, point: hb.point, kind: 'block' };
      const tp = this.world.raycastTerrain(prev, pos);
      if (tp) { const d = tp.distanceTo(prev); if (!best || d < best.d) best = { d, point: tp, kind: 'ground' }; }
      if (best) { pts.push(best.point.clone()); return { pts, point: best.point.clone(), kind: best.kind, vehicle: best.vehicle, t: t + (best.d / Math.max(1e-3, len)) * step }; }
      pts.push(pos.clone());
      if (Math.abs(pos.x) > MAP || Math.abs(pos.z) > MAP) break;
    }
    return { pts, point: pos.clone(), kind: 'none', t: maxT };
  }

  /** The player's artillery shot as it would fly right now, and whether it reaches the aim point. */
  artyPlan() {
    const p = this.player, A = p.spec.arty, sol = p.artySol;
    if (!sol || !p.alive) return null;
    const { origin, dir } = p.muzzleRay();
    const tr = this.traceArty(origin, dir.multiplyScalar(sol.v), A.g, p);
    const aim = p.artyAim, miss = aim ? Math.hypot(tr.point.x - aim.x, tr.point.z - aim.z) : 0;
    const short = Math.hypot(tr.point.x - origin.x, tr.point.z - origin.z) < sol.dx - Math.max(6, A.splash * 0.6);
    let warn = '';
    if (p.shellsLeft <= 0) warn = 'NO SHELLS LEFT';
    else if (sol.status === 'min') warn = 'TOO CLOSE';
    else if (sol.status === 'range') warn = `OUT OF RANGE · MAX ${A.maxRange} m`;
    else if (p.arcNeed) warn = 'OUT OF ARC · TURN THE HULL';
    else if (short && (tr.kind === 'block' || tr.kind === 'ground' || (tr.kind === 'tank' && tr.vehicle?.team === p.team))) warn = p.spec.nation === 'ussr' ? 'SHOT BLOCKED · FLAT ARC, FIND A CLEAR LANE' : 'SHOT BLOCKED';
    const aiming = (p.aimError ?? 1) > 0.02 && !warn;
    return { ...tr, sol, warn, aiming, miss, disp: (p.dispersion * sol.dx) / 100 };
  }

  /** 3D aiming aids: trajectory line, splash ring at the impact, accuracy circle at the aim point. */
  drawArtyGfx(plan) {
    let G = this.artyGfx;
    if (!G) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 300), 3));
      // the path as bright dots (one per 1/20 s of flight, so their spacing also shows the shell's speed)
      const line = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x7dff7a, size: 5, sizeAttenuation: false, transparent: true, opacity: 0.95, depthTest: false, fog: false, toneMapped: false }));
      const ring = (inner, color, op, seg = 64) => new THREE.Mesh(new THREE.RingGeometry(inner, 1, seg).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthTest: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      G = this.artyGfx = { line, splash: ring(0.93, 0xffb347, 0.85), fill: ring(0, 0xffb347, 0.12), disp: ring(0.9, 0xffffff, 0.8), range: ring(0.996, 0xff8a4a, 0.35, 160) };
      for (const o of Object.values(G)) { o.renderOrder = 10; o.frustumCulled = false; }
    }
    const show = !!plan;
    for (const o of Object.values(G)) { if (o.parent !== this.scene) this.scene.add(o); o.visible = show; }
    if (!show) return;
    const pos = G.line.geometry.attributes.position, n = Math.min(300, plan.pts.length);
    for (let i = 0; i < n; i++) pos.setXYZ(i, plan.pts[i].x, plan.pts[i].y, plan.pts[i].z);
    pos.needsUpdate = true; G.line.geometry.setDrawRange(0, n);
    const bad = !!plan.warn, col = bad ? 0xff5a3c : plan.aiming ? 0xffd23f : 0x7dff7a;
    G.line.material.color.setHex(col);
    const R = this.player.spec.arty.splash;
    for (const o of [G.splash, G.fill]) { o.position.copy(plan.point).y += 0.3; o.scale.setScalar(R); }
    G.splash.material.color.setHex(bad ? 0xff5a3c : 0xffb347);
    G.range.position.copy(this.player.pos).y += 1; G.range.scale.setScalar(this.player.spec.arty.maxRange);   // maximum range
    const a = this.player.artyAim;
    G.disp.visible = !!a && !bad;
    if (a) { G.disp.position.copy(a).y += 0.35; G.disp.scale.setScalar(Math.max(0.8, plan.disp)); }
  }

  /** Where the gun is pointing right now (simulated trajectory) and what armour it would meet. */
  gunMarker() {
    const p = this.player;
    if (p.spec.arty) { const pl = this.plan; return { point: pl ? pl.point : p.pos.clone(), state: 'he' }; }
    const { origin, dir } = p.muzzleRay();
    const am = p.spec.ammo[p.ammo];
    const pos = origin.clone(), vel = dir.clone().multiplyScalar(am.speed), prev = new THREE.Vector3();
    const others = this.proxies.filter((o) => o.userData.vehicle !== p && o.userData.vehicle.alive);
    for (let i = 0; i < 30; i++) {
      prev.copy(pos);
      vel.y -= 9.81 * 0.1;
      pos.addScaledVector(vel, 0.1);
      const seg = pos.clone().sub(prev), len = seg.length();
      this.ray.set(prev, seg.normalize()); this.ray.near = 0; this.ray.far = len;
      const hits = this.ray.intersectObjects(others, false);
      const bh = this.ray.intersectObjects(this.world.blockers, false)[0];
      const tp = this.world.raycastTerrain(prev, pos);
      const hd = hits[0]?.distance ?? Infinity, bd = bh?.distance ?? Infinity, td = tp ? tp.distanceTo(prev) : Infinity;
      if (hd < bd && hd < td) {
        let penLeft = am.pen, info = null;
        const SH = SHELLS[am.kind] || SHELLS.ap;
        for (const h of hits) {
          const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize();
          const cos = Math.abs(seg.dot(n)), eff = h.object.userData.armor / Math.max(cos, 0.08);
          const ang = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
          const om = am.kind === 'ap' && (am.cal || 100) >= h.object.userData.armor * 3;
          if (h.object.userData.spaced) { penLeft -= om ? h.object.userData.armor : eff * (SH.spacedMul || 1); continue; }
          info = { eff, ang, zone: h.object.userData.zone, armor: h.object.userData.armor };
          break;
        }
        let state = 'neutral';
        if (info) {
          if (am.kind === 'ap' && (am.cal || 100) >= info.armor * 3) state = 'good';             // overmatch
          else if (!SH.explosive && info.ang > SH.ricochet && (am.cal || 100) < info.armor * 3) state = 'bad';
          else state = penLeft >= info.eff * 1.12 ? 'good' : penLeft >= info.eff * 0.88 ? 'maybe' : 'bad';
          if (SH.explosive) state = 'he';
        }
        return { point: hits[0].point, state, info };
      }
      if (bd < Infinity || td < Infinity) return { point: bd < td ? bh.point : tp, state: 'none' };
    }
    return { point: pos, state: 'none' };
  }

  /** Magazine HUD: shell pips (autoloader) or a round counter and bar (autocannon), with reload progress. */
  /** Suspension (medium/heavy) or siege mode (tank destroyer) indicator. */
  updateSuspHud(p) {
    const ui = this.ui, H = p.spec.hydro;
    if (ui.susp.dataset.k !== p.key) {
      ui.susp.dataset.k = p.key; ui.susp.hidden = !H; ui.siegeBtn.hidden = H?.mode !== 'siege';
      ui.suspL.textContent = H?.mode === 'siege' ? 'MODE' : 'SUSPENSION';
    }
    if (!H) return;
    const h = p.hydro, names = H.mode === 'siege' ? { off: 'TRAVEL', deploying: 'DEPLOYING', on: 'SIEGE', retracting: 'RETRACTING' } : { off: 'NORMAL', deploying: 'DEPLOYING', on: 'ACTIVE', retracting: 'RETRACTING' };
    if (ui.susp.dataset.s !== h.state) { ui.susp.dataset.s = h.state; ui.suspS.textContent = names[h.state]; }
    ui.suspBar.style.width = `${Math.round(h.k * 100)}%`;
    const deg = Math.round((-h.posture * 180) / Math.PI);
    ui.susp.title = `Hull pitch ${deg > 0 ? '−' : '+'}${Math.abs(deg)}°`;
  }
  updateMagHud(p) {
    const W = p.weapon, ui = this.ui;
    if (ui.mag.dataset.k !== p.key) { ui.mag.dataset.k = p.key; ui.mag.hidden = !p.magazine; this.shell.querySelector('.g-reloadbtn').hidden = !p.magazine; ui.mag.dataset.t = W.type; ui.pips.innerHTML = W.type === 'autoloader' ? '<i></i>'.repeat(W.mag) : ''; }
    ui.mag.classList.toggle('refill', p.magReloading);
    if (!p.magazine) return;
    const refill = p.magReloading ? 1 - p.reloadLeft / (p.reloadTotal || W.reload) : 0, lbl = p.spec.ammo[p.magReloading ? p.ammo : p.magAmmo].label;
    if (W.type === 'autoloader') {
      // full pips = shells loaded; while the magazine refills, all pips fill together with the reload
      [...ui.pips.children].forEach((el, i) => { el.style.setProperty('--f', p.magReloading ? refill : i < p.magLeft ? 1 : 0); el.classList.toggle('next', !p.magReloading && i === p.magLeft - 1 && p.reloadLeft > 0); });
      ui.magTxt.textContent = p.magReloading ? `${lbl} · 0/${W.mag}` : `${lbl} · ${p.magLeft}/${W.mag} · ${W.intra}s`;
    } else {
      ui.acbar.style.width = `${(p.magReloading ? refill : p.magLeft / W.mag) * 100}%`;
      ui.magTxt.textContent = `${lbl} · ${p.magLeft}/${W.mag} · ${W.rpm} rpm`;
    }
  }
  // top bar: team HP totals + one icon per tank, heavies nearest the centre, then mediums, TDs, lights, artillery
  buildTeamBar() {
    this.teamBar = [0, 1].map((team) => {
      const side = this.ui.tsides[team === this.myTeam ? 0 : 1];
      const tanks = this.vehicles.filter((v) => v.team === team)
        .map((v, i) => ({ v, i })).sort((a, b) => clsRank(a.v) - clsRank(b.v) || a.i - b.i).map((o) => o.v);
      side.icons.innerHTML = tanks.map((v) => `<i class="g-tic${v === this.player ? ' me' : ''}" title="${v.spec.name}"><svg viewBox="0 0 26 14"><use href="#tic-${clsIcon(v)}"/></svg><b></b></i>`).join('');
      const els = [...side.icons.children];
      return { team, side, total: tanks.reduce((a, v) => a + v.spec.hp, 0), shown: -1,
        items: tanks.map((v, k) => ({ v, el: els[k], hpEl: els[k].querySelector('b'), st: '', hp: -1 })) };
    });
  }

  updateTeamBar() {
    if (!this.teamBar) return;
    for (const tb of this.teamBar) {
      let cur = 0;
      for (const it of tb.items) {
        const v = it.v, hp = v.alive ? Math.max(0, v.hp) : 0;
        cur += hp;
        const st = !v.alive ? 'dead' : tb.team !== this.myTeam && !(v.spottedBy[this.myTeam] > this.time) ? 'unseen' : '';
        if (st !== it.st) { it.el.classList.toggle('dead', st === 'dead'); it.el.classList.toggle('unseen', st === 'unseen'); it.st = st; }
        const pct = Math.round((hp / v.spec.hp) * 100);
        if (pct !== it.hp) { it.hpEl.style.width = `${pct}%`; it.hp = pct; }
      }
      cur = Math.ceil(cur);
      if (cur !== tb.shown) {
        tb.shown = cur;
        const w = `${(cur / tb.total) * 100}%`;
        tb.side.fill.style.width = w; tb.side.ghost.style.width = w;
        tb.side.txt.textContent = `${cur.toLocaleString('en-US')} / ${tb.total.toLocaleString('en-US')}`;
      }
    }
  }

  updateHud() {
    const p = this.player, cam = this.camera, w = this.shell.clientWidth, h = this.shell.clientHeight;
    if (this.lock && (this.state !== 'playing' || !p.alive)) this.unlockTarget();
    this.drawLock();
    // artillery: re-simulate the shot every other frame and draw it
    const arty = !!p.spec.arty && p.alive && this.state === 'playing';
    if (arty && ((this.frameN || 0) % 2 === 0 || !this.plan)) this.plan = this.artyPlan();
    if (!arty) this.plan = null;
    if (this.artyGfx || arty) this.drawArtyGfx(arty ? this.plan : null);
    if (p.spec.arty && this.shellShown !== p.shellsLeft) {
      this.shellShown = p.shellsLeft;
      const b = this.ui.ammo[0];
      b.querySelector('small').textContent = `${p.spec.ammo.AP.dmg} dmg · ×${p.shellsLeft}`;
      b.classList.toggle('empty', p.shellsLeft <= 0);
    }
    if (p.spec.ammo.SP && this.spShown !== p.spLeft) {
      this.spShown = p.spLeft;
      const b = this.ui.ammo[2];
      b.querySelector('small').textContent = `${p.spec.ammo.SP.pen} mm · ×${p.spLeft}`;
      b.classList.toggle('empty', p.spLeft <= 0);
      if (p.ammo === 'AP') this.ui.ammo.forEach((x) => x.classList.toggle('on', x.dataset.ammo === 'AP'));
    }
    const m = this.gunMarker();
    const sp = m.point.clone().project(cam);
    const x = (sp.x * 0.5 + 0.5) * w, y = (-sp.y * 0.5 + 0.5) * h;
    const r = (Math.tan(Math.atan(p.dispersion / 100)) / Math.tan(((cam.fov / 2) * Math.PI) / 180)) * (h / 2);
    const R = Math.max(8, Math.min(55, r));
    this.ui.xhair.style.transform = `translate(${x}px, ${y}px)`;
    this.xhairAt = [x, y];
    this.ui.disp.setAttribute('r', R.toFixed(1));
    this.ui.reload.setAttribute('r', (R + 6).toFixed(1));
    const circ = 2 * Math.PI * (R + 6);
    // reload ring and timer: cannons and autoloaders count down to the next shot; the autocannon only shows
    // its magazine reload (the gaps between rounds are too short to be worth a timer)
    const between = p.weapon.type === 'autocannon' && !p.magReloading;
    const rp = between ? 1 : 1 - p.reloadLeft / (p.reloadTotal || p.spec.reload);
    this.ui.reload.style.strokeDasharray = `${circ * rp} ${circ}`;
    const tLeft = between ? 0 : p.reloadLeft;
    this.ui.xtime.textContent = tLeft > 0 ? tLeft.toFixed(1) : '';
    this.ui.xtime.classList.toggle('mag', p.magReloading);
    this.ui.xtime.style.transform = `translate(${-(R + 12)}px, -14px) translateX(-100%)`;
    if (p.magazine) {
      const W = p.weapon, k = `${p.magLeft}|${p.magReloading}`;
      if (this.ui.xmag.dataset.k !== k) {
        this.ui.xmag.dataset.k = k;
        this.ui.xmag.innerHTML = W.type === 'autoloader' ? `<em>${'<i></i>'.repeat(W.mag - p.magLeft)}${'<i class="on"></i>'.repeat(p.magLeft)}</em><b>${p.magLeft}</b>/${W.mag}` : `<b>${p.magLeft}</b>/${W.mag}`;
        this.ui.xmag.classList.toggle('low', p.magLeft <= Math.max(1, W.mag * 0.2));
      }
      this.ui.xmag.style.transform = `translate(${-(R + 12)}px, 9px) translateX(-100%)`;   // under the timer, left of the ring
    } else if (this.ui.xmag.dataset.k) { this.ui.xmag.dataset.k = ''; this.ui.xmag.textContent = ''; }
    this.ui.xhair.dataset.state = m.state;
    if (p.spec.arty) {
      const pl = this.plan;
      if (pl) {
        // accuracy circle on screen: project its world radius at the aim point
        const a = p.artyAim || pl.point, rgt = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
        const e = a.clone().addScaledVector(rgt, pl.disp).project(cam), c0 = a.clone().project(cam);
        this.ui.disp.setAttribute('r', Math.max(6, Math.min(140, Math.hypot((e.x - c0.x) * w / 2, (e.y - c0.y) * h / 2))).toFixed(1));
      }
      const txt = pl ? `${Math.round(pl.sol.dx)} m · ${pl.t.toFixed(1)} s${pl.warn ? `<br><b class="warn">${pl.warn}</b>` : pl.aiming ? '<br><b class="aim">AIMING</b>' : ''}` : '';
      if (this.ui.xinfo.dataset.t !== txt) { this.ui.xinfo.dataset.t = txt; this.ui.xinfo.innerHTML = txt; }
    } else this.ui.xinfo.textContent = m.info && m.state !== 'he' ? `${Math.round(m.info.eff)} mm` : '';
    const ready = p.reloadLeft === 0;
    if (this.ui.rl.dataset.r !== String(ready)) {
      this.ui.rl.dataset.r = String(ready);
      this.ui.rl.textContent = ready ? 'READY' : 'RELOADING';
      this.ui.rl.parentElement.classList.toggle('busy', !ready);
      if (ready && this.state === 'playing' && p.reloadTotal >= 1) this.audio.reload();   // not between autocannon rounds
    }
    if (!ready) this.ui.rl.textContent = !p.magazine ? `RELOADING ${p.reloadLeft.toFixed(1)}s` : p.magReloading ? `MAG RELOAD ${p.reloadLeft.toFixed(1)}s` : `NEXT SHELL ${p.reloadLeft.toFixed(1)}s`;
    this.updateMagHud(p);
    this.updateSuspHud(p);
    const hpPct = p.hp / p.spec.hp;
    this.ui.hp.style.width = `${hpPct * 100}%`;
    this.ui.hp.style.background = hpPct > 0.5 ? 'var(--lime)' : hpPct > 0.25 ? 'var(--pri)' : '#ff4d3a';
    this.ui.hpTxt.textContent = `${Math.ceil(p.hp)} / ${p.spec.hp}`;
    this.ui.speed.textContent = Math.round(Math.abs(p.speed) * 3.6);
    const TA = this.myTeam, TE = 1 - TA;
    const aliveA = this.vehicles.filter((v) => v.team === TA && v.alive).length, aliveE = this.vehicles.filter((v) => v.team === TE && v.alive).length;
    this.ui.countA.textContent = aliveA; this.ui.countE.textContent = aliveE;
    const tl = Math.max(0, this.battleLeft), mm = Math.floor(tl / 60), ss = Math.floor(tl % 60);
    this.ui.timer.textContent = `${mm}:${String(ss).padStart(2, '0')}`;
    const cap = this.cap;
    this.ui.capA.style.width = `${cap.progress[TA]}%`;
    this.ui.capE.style.width = `${cap.progress[TE]}%`;
    this.ui.capTxt.textContent = cap.contested ? 'CONTESTED' : cap.team === TA ? `ALLIES CAPTURING ${Math.floor(cap.progress[TA])}%` : cap.team === TE ? `ENEMY CAPTURING ${Math.floor(cap.progress[TE])}%` : 'CAPTURE POINT';
    this.ui.capTxt.dataset.s = cap.contested ? 'c' : cap.team === TA ? 'a' : cap.team === TE ? 'e' : '';
    if ((this.frameN || 0) % 5 === 0) { this.updateTeamBar(); this.updateDlStats(); }
    if ((this.frameN || 0) % 3 === 0) this.world.seeThroughBushes(this.player?.alive ? this.player.pos : null, this.player?.radius * 0.4);
    if ((this.frameN || 0) % 10 === 0) {
      const row = (v) => `<div class="${v.alive ? '' : 'dead'}${v === this.player ? ' me' : ''}${this.isHuman(v) ? ' human' : ''}${v.team !== this.myTeam && v.alive && !(v.spottedBy[this.myTeam] > this.time) ? ' unseen' : ''}"><span>${v.name.split(' · ')[0]}</span><small>${v.spec.name.split(' ')[0]}</small><i style="width:${(v.hp / v.spec.hp) * 100}%"></i></div>`;
      this.ui.rosterA.innerHTML = this.vehicles.filter((v) => v.team === this.myTeam).map(row).join('');
      this.ui.rosterE.innerHTML = this.vehicles.filter((v) => v.team !== this.myTeam).map(row).join('');
    }
    this.shell.classList.toggle('dead', !p.alive);
    if (p.alive && p.camoInfo && (this.frameN || 0) % 6 === 0) {
      const ci = p.camoInfo, tags = [this.storm?.active && (this.storm.kind === 'sand' ? 'sandstorm' : 'blizzard: −30% speed'), ci.bush && 'in bush', ci.tree && 'fallen tree', ci.moving && 'moving', ci.fired && 'fired'].filter(Boolean);
      this.ui.camo.innerHTML = `<span>VIEW <b>${Math.round(this.viewOf(p))} m</b></span><span>CAMO <b>${Math.round(ci.value * 100)}%</b></span>${tags.length ? `<small>${tags.join(' · ')}</small>` : ''}`;
    }
    this.ui.spec.textContent = !p.alive && this.spectate ? `WATCHING ${this.spectate.name.toUpperCase()} · CLICK FOR NEXT` : '';

    // Tank labels: class icon, tank name, health bar with current / base HP, distance (enemies only while spotted)
    let used = 0;
    for (const v of this.vehicles) {
      if (v === p || !v.alive) continue;
      const d = v.pos.distanceTo(this.camera.position);
      if (d > 500 || (v.team === this.myTeam && d > 300) || (v.team !== this.myTeam && !(v.spottedBy[this.myTeam] > this.time))) continue;
      const q = v.pos.clone(); q.y += v.spec.dims.H + v.spec.dims.th + 1.6;
      q.project(cam);
      if (q.z > 1 || Math.abs(q.x) > 1.05 || Math.abs(q.y) > 1.05) continue;
      let el = this.barPool[used];
      if (!el) {
        el = document.createElement('div'); el.className = 'g-ebar';
        el.innerHTML = '<span class="g-tname"><svg viewBox="0 0 26 14"><use href=""/></svg><b></b></span><div><i></i><em></em></div><small></small>';
        el.parts = { use: el.querySelector('use'), name: el.querySelector('b'), bar: el.querySelector('i'), hp: el.querySelector('em'), dist: el.querySelector('small') };
        this.ui.bars.appendChild(el); this.barPool.push(el);
      }
      const P = el.parts, ic = clsIcon(v), hpK = `${Math.round(v.hp)}/${v.spec.hp}`, dK = Math.round(d / 5) * 5;
      if (el.v !== v) {
        el.v = v; const hu = this.isHuman(v);
        el.classList.toggle('ally', v.team === this.myTeam); el.classList.toggle('human', hu);
        P.use.setAttribute('href', `#tic-${ic}`); P.name.textContent = hu ? v.name.split(' · ')[0] : v.spec.name; el.title = v.name;
      }
      if (el.hpK !== hpK) { el.hpK = hpK; P.hp.textContent = `${Math.round(v.hp)} / ${v.spec.hp}`; P.bar.style.width = `${(v.hp / v.spec.hp) * 100}%`; el.classList.toggle('low', v.hp < v.spec.hp * 0.3); }
      if (el.dK !== dK) { el.dK = dK; P.dist.textContent = `${dK} m`; }
      el.style.display = '';
      const sc = Math.max(0.72, Math.min(1, 1.12 - d / 900));                       // a little smaller far away
      el.style.transform = `translate(${(q.x * 0.5 + 0.5) * w}px, ${(-q.y * 0.5 + 0.5) * h}px) scale(${sc.toFixed(2)})`;
      used++;
    }
    for (let i = used; i < this.barPool.length; i++) this.barPool[i].style.display = 'none';
  }

  drawMinimap() {
    const c = this.ui.mini, g = c.getContext('2d'), S = c.width;
    g.drawImage(this.world.minimap, 0, 0, S, S);
    const toM = (x, z) => [((x + MAP / 2) / MAP) * S, ((z + MAP / 2) / MAP) * S];
    this.aiDebug?.drawMinimap(g, toM);
    const [cxm, czm] = toM(CAP.x, CAP.y);
    g.strokeStyle = this.cap.contested ? '#ffd23f' : this.cap.team === this.myTeam ? '#4cdb6a' : this.cap.team !== null ? '#ff4d3a' : '#ffffff';
    g.lineWidth = 2;
    g.beginPath(); g.arc(cxm, czm, (CAP_R / MAP) * S, 0, 6.283); g.stroke();
    g.lineWidth = 1;
    for (const v of this.vehicles) {
      const [x, y] = toM(v.pos.x, v.pos.z);
      if (v === this.player) continue;
      if (!v.alive) { g.strokeStyle = 'rgba(30,30,30,0.9)'; g.beginPath(); g.moveTo(x - 3, y - 3); g.lineTo(x + 3, y + 3); g.moveTo(x + 3, y - 3); g.lineTo(x - 3, y + 3); g.stroke(); continue; }
      if (v.team !== this.myTeam && !(v.spottedBy[this.myTeam] > this.time)) {
        if (v.lastSeenAt) { const [lx, ly] = toM(v.lastSeenAt.x, v.lastSeenAt.z); g.strokeStyle = 'rgba(255,110,90,0.55)'; g.strokeRect(lx - 2.5, ly - 2.5, 5, 5); }
        continue;
      }
      g.fillStyle = v.team === this.myTeam ? '#4cdb6a' : '#ff4d3a';
      g.beginPath(); g.arc(x, y, 4, 0, 6.283); g.fill();
      if (this.isHuman(v)) { g.strokeStyle = '#ffd23f'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6, 0, 6.283); g.stroke(); g.lineWidth = 1; }
    }
    const p = this.player, [px, py] = toM(p.pos.x, p.pos.z);
    if (p.alive) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([3, 3]); g.beginPath(); g.arc(px, py, (this.viewOf(p) / MAP) * S, 0, 6.283); g.stroke(); g.setLineDash([]); }
    // artillery view: the patch of ground the tactical camera shows (its four screen corners on the ground)
    if (this.artyView && p.alive && this.artyTarget) {
      const cam = this.camera, y0 = this.artyTarget.y, corners = [];
      for (const [nx, ny] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const d = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
        const t = d.y < -0.02 ? (y0 - cam.position.y) / d.y : 900;
        corners.push(toM(cam.position.x + d.x * Math.min(t, 900), cam.position.z + d.z * Math.min(t, 900)));
      }
      g.fillStyle = 'rgba(255,174,26,0.14)'; g.strokeStyle = '#ffae1a'; g.lineWidth = 1.5;
      g.beginPath(); corners.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); g.fill(); g.stroke();
      const [ax, ay] = toM(this.artyTarget.x, this.artyTarget.z);
      g.beginPath(); g.moveTo(ax - 4, ay); g.lineTo(ax + 4, ay); g.moveTo(ax, ay - 4); g.lineTo(ax, ay + 4); g.stroke();
      g.lineWidth = 1;
    }
    // view cone
    g.fillStyle = 'rgba(255,240,200,0.18)';
    g.beginPath(); g.moveTo(px, py);
    g.arc(px, py, 40, -this.camYaw - 0.45, -this.camYaw + 0.45); g.fill();
    g.save(); g.translate(px, py); g.rotate(-p.heading);
    g.fillStyle = '#ffae1a'; g.strokeStyle = '#000';
    g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, 4.5); g.lineTo(-3, 0); g.lineTo(-5, -4.5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  /** Top-down view of your tank: hull always points up; turret, camera and turning shown relative to it. */
  drawTankView() {
    const p = this.player, cv = this.ui.tankview, g = cv.getContext('2d'), S = cv.width, c = S / 2;
    g.clearRect(0, 0, S, S);
    g.fillStyle = 'rgba(10,11,9,0.55)'; g.beginPath(); g.arc(c, c, c - 2, 0, 6.283); g.fill();
    g.strokeStyle = 'rgba(255,174,26,0.35)'; g.lineWidth = 1; g.stroke();
    const d = p.spec.dims, k = (S * 0.36) / d.L, hl = d.L * k, hw = d.W * k;
    g.save(); g.translate(c, c);
    // camera direction cone
    const rel = wrap(this.camYaw - p.heading);
    g.save(); g.rotate(-rel);
    const grd = g.createLinearGradient(0, 0, 0, -c);
    grd.addColorStop(0, 'rgba(255,240,200,0.28)'); grd.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = grd; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, c - 6, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42); g.closePath(); g.fill();
    g.restore();
    // turning arrow
    if (Math.abs(p.yawRate) > 0.05) {
      const cw = p.yawRate > 0, r = hl * 0.72;
      g.strokeStyle = '#ffae1a'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, r, cw ? -2.3 : -0.84, cw ? -0.84 : -2.3, !cw ? true : false); g.stroke();
      const a = cw ? -0.84 : -2.3, ax = Math.cos(a) * r, ay = Math.sin(a) * r, dir = cw ? 1 : -1;
      g.fillStyle = '#ffae1a'; g.beginPath(); g.moveTo(ax + Math.cos(a + dir * 1.57) * 8, ay + Math.sin(a + dir * 1.57) * 8);
      g.lineTo(ax + Math.cos(a) * 6, ay + Math.sin(a) * 6); g.lineTo(ax - Math.cos(a) * 6, ay - Math.sin(a) * 6); g.fill();
    }
    // hull and tracks
    const tw = d.trackW * k;
    [0, 1].forEach((sd) => {
      g.fillStyle = p.tracksBroken[sd] ? '#ff4d3a' : '#3a3d34';
      g.fillRect(sd ? hw / 2 - tw : -hw / 2, -hl / 2, tw, hl);
      if (p.tracksBroken[sd]) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(sd ? hw / 2 - tw : -hw / 2, -hl / 2); g.lineTo(sd ? hw / 2 : -hw / 2 + tw, hl / 2); g.stroke(); }
    });
    g.fillStyle = '#6d7a55'; g.fillRect(-hw / 2 + tw, -hl / 2, hw - 2 * tw, hl);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(-hw / 2 + tw, -hl / 2); g.lineTo(0, -hl / 2 - 6); g.lineTo(hw / 2 - tw, -hl / 2); g.fill();
    // speed arrow
    if (Math.abs(p.speed) > 0.5) { g.fillStyle = '#7dff7a'; const y = p.speed > 0 ? -hl / 2 - 14 : hl / 2 + 14; g.beginPath(); g.moveTo(0, y + (p.speed > 0 ? -6 : 6)); g.lineTo(-6, y); g.lineTo(6, y); g.fill(); }
    // turret / gun mount
    const tx = -d.tx * k;
    g.save(); g.translate(0, d.turret === 'casemate' ? -(d.tx + d.tl * 0.55) * k : tx); g.rotate(-p.turretYaw);
    if (d.turret !== 'casemate') { g.fillStyle = '#8b9868'; g.beginPath(); g.ellipse(0, 0, d.tw * k * 0.48, d.tl * k * 0.42, 0, 0, 6.283); g.fill(); }
    g.strokeStyle = '#d8e2b8'; g.lineWidth = Math.max(2, d.gunR * k * 4); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -d.gunLen * k * 0.95); g.stroke();
    g.restore();
    if (d.turret === 'casemate') { g.fillStyle = '#8b9868'; g.fillRect(-d.tw * k * 0.48, -(d.tx + d.tl * 0.55) * k, d.tw * k * 0.96, d.tl * k); }
    g.restore();
    // repair kit status
    const left = Math.max(0, p.kitReadyAt - this.time), key = this.controls.primary('repair');
    this.ui.kit.className = `g-kit ${p.immobile ? 'need' : ''} ${left > 0 ? 'cool' : ''}`;
    // bottom-bar repair slot: a cooldown sweep and the seconds left; red and blinking when tracked and ready
    const R = this.ui.repair, KIT_CD = KIT_COOLDOWN;
    R.className = `g-repair ${left > 0 ? 'cool' : 'ready'} ${p.immobile ? 'need' : ''}`;
    this.ui.repairKey.textContent = key;
    this.ui.repairTxt.textContent = left > 0 ? `${Math.ceil(left)} s` : p.immobile ? 'REPAIR!' : 'READY';
    this.ui.repairCd.style.setProperty('--cd', `${(left / KIT_CD) * 360}deg`);
    this.ui.kit.textContent = p.immobile ? (left > 0 ? `TRACKED · kit in ${Math.ceil(left)} s · auto ${Math.ceil(Math.max(0, p.trackRepairAt - this.time))} s` : (this.touch ? 'TRACKED · tap REPAIR' : `TRACKED · press ${key}`)) : left > 0 ? `Repair kit ${Math.ceil(left)} s` : (this.touch ? 'Repair kit ready' : `Repair kit ready (${key})`);
  }

  vehicleFx(v, dt) {
    const s = v.spec, d = s.dims, f = v.forward(), r = v.right(), ground = this.world.groundAt(v.pos.x, v.pos.z);
    const TH = this.world.theme, ice = TH.water === 'ice' && ground === 2;
    [-1, 1].forEach((side, i) => {
      if (v.markDist[i] >= 0.55) {
        v.markDist[i] = 0;
        if (ground !== 2 || ice) {
          const off = side * (d.W / 2 - d.trackW / 2);
          this.fx.decals.add(this.world, v.pos.x + r.x * off, v.pos.z + r.z * off, f.x, f.z, 0.62, d.trackW * 0.95, ground === 3 ? [0.3, 0.29, 0.27] : TH.trackMark, ground === 3 ? 0.25 : ice ? 0.3 : 0.5, 45);
        }
      }
    });
    const sp = Math.abs(v.speed);
    if (sp > 2 && Math.random() < sp * 0.05) {
      const back = -Math.sign(v.speed) * d.L * 0.5, side = Math.random() < 0.5 ? -1 : 1, off = side * (d.W / 2 - d.trackW / 2);
      const x = v.pos.x + f.x * back + r.x * off, z = v.pos.z + f.z * back + r.z * off;
      if (ground === 2 && !ice) this.fx.smoke.emit({ x, y: this.world.water + 0.2, z, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.9, s0: 0.5, s1: 2.2, c0: [0.85, 0.9, 0.92], a0: 0.6, a1: 0, grav: 6 });
      else this.fx.smoke.emit({ x, y: v.pos.y + 0.4, z, vx: -f.x * v.speed * 0.15 + (Math.random() - 0.5), vy: 0.6 + Math.random(), vz: -f.z * v.speed * 0.15 + (Math.random() - 0.5), life: 2 + Math.random() * 1.5, s0: 1, s1: 4, c0: ground === 3 ? [0.55, 0.53, 0.5] : ice ? [0.88, 0.92, 0.96] : TH.dust, a0: TH.key === 'valley' ? 0.2 : 0.3, a1: 0, drag: 0.8 });
    }
    // exhaust when the engine works hard
    if ((Math.abs(v.input.throttle) > 0.3 || Math.abs(v.input.steer) > 0.3) && Math.random() < 0.3) {
      const x = v.pos.x - f.x * d.L * 0.48, z = v.pos.z - f.z * d.L * 0.48;
      this.fx.smoke.emit({ x, y: v.pos.y + d.H, z, vx: -f.x * 1.5, vy: 1.2, vz: -f.z * 1.5, life: 1.5, s0: 0.5, s1: 2.4, c0: [0.18, 0.17, 0.16], a0: 0.45, a1: 0, drag: 0.6 });
    }
    if (v.alive && v.hp < s.hp * 0.35 && Math.random() < 0.2) {
      const c = v.center;
      this.fx.smoke.emit({ x: c.x, y: c.y + 0.5, z: c.z, vx: 0.3, vy: 1.6, vz: 0, life: 3, s0: 0.8, s1: 4, c0: [0.2, 0.2, 0.2], a0: 0.5, a1: 0 });
    }
  }

  frame(now) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    if (this.disposed) return;
    const playing = this.state === 'playing' || this.state === 'over';
    if (this.state === 'paused') { this.last = now; return; }
    // menu covered by a full-screen panel (armour inspector, private battles): no need to draw the preview behind it
    if (!playing && (!this.stageVisible || document.hidden || document.documentElement.classList.contains('g-inspecting'))) { this.last = now; return; }
    if (!playing && now - this.last < 33) return; // preview at ~30 fps
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const t0 = performance.now();
    this.tick(dt);
    this.tickMs = performance.now() - t0;
    this.syncGrab();
    this.render();
  }

  /** Debug/test helper: advance the simulation by `sec` seconds with a fixed step. */
  step(sec, h = 1 / 60) {
    for (let t = 0; t < sec; t += h) this.tick(h);
    this.render();
  }

  render() {
    if (this.composer && this.state !== 'preview') this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }

  tick(dt) {
    this.time += dt;

    if (this.state === 'preview') {
      const t = this.time;
      this.previewTanks.forEach((v, i) => {
        const tgt = this.previewTanks[(i + 1) % this.previewTanks.length];
        v.input.aim = tgt.center.add(new THREE.Vector3(Math.sin(t * 0.3 + i) * 6, 0, Math.cos(t * 0.25 + i) * 6));
      });
    } else {
      if (this.state === 'playing') this.updatePlayer(dt);
      if (!this.netClient) {
        this.nav?.newFrame(); this.aiPlanBudget = 2;
        if (this.aiTeams) for (const t of this.aiTeams) t.update(dt);
        this.world.mapAI?.update(dt);
        for (const ai of this.ais) ai.update(dt);
        if (this.aiDebug?.on && (this.frameN || 0) % 4 === 0) this.aiDebug.update();
      }
      this.net?.preTick(dt);                 // host: remote players' inputs; player: send input, follow the host's clock
      if (this.state === 'playing') {
        this.battleLeft -= dt;
        if (!this.netClient) this.checkOutcome();
        if (!this.netClient && this.eruptAt > 0 && this.battleLeft <= this.eruptAt) this.erupt();
        if (!this.netClient && this.stormAt > 0 && this.battleLeft <= this.stormAt) this.weatherStorm();
      }
      if (this.overT > 0) { this.overT -= dt; if (this.overT <= 0) this.gameOver(); }
    }
    for (const v of this.vehicles) {
      if (this.netClient && v !== this.player && v.alive) this.netClient.pose(v, dt);   // other tanks: the host's positions, smoothed (wrecks settle locally)
      else v.update(dt);
      this.vehicleFx(v, dt);
    }
    this.updateDrowning(dt);
    if (this.eruption) { this.eruption.update(dt); if (this.eruption.done) this.eruption = null; }
    if (this.storm) { this.storm.update(dt); if (this.storm.done) this.storm = null; }
    this.updateShells(dt);
    this.updateCapture(dt);
    if (this.state !== 'preview' && (this.spotT = (this.spotT || 0) - dt) <= 0) { this.spotT = 0.25; this.updateSpotting(); }
    for (const w of this.wrecks) { w.t += dt; if (w.t < 40) this.fx.burn(w.v.center, Math.max(0.15, 1 - w.t / 40)); }
    this.world.update(dt, this.camera.position);
    this.fx.update(dt);
    this.hitMarks.update(dt);
    this.updateCamera(dt);

    // sun shadow follows the action
    // centre the shadow box a little ahead of the camera, snapped to shadow texels so edges don't shimmer
    const fwd = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const focus = this.artyView && this.artyTarget ? this.artyTarget.clone() : (this.player.alive || !this.spectate ? this.player : this.spectate).pos.clone().addScaledVector(fwd, this.sniper ? 60 : 30);
    const texel = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x;
    focus.x = Math.round(focus.x / texel) * texel; focus.z = Math.round(focus.z / texel) * texel;
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 220);
    this.world.sky.position.copy(this.camera.position);
    this.fx.setFog(this.scene.fog, this.renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));

    this.net?.postTick(dt);                  // host: snapshots and events out
    if (this.state !== 'preview') {
      const p = this.player;
      if (this.state === 'playing') this.updateAudio(dt);
      this.updateHud();
      if ((this.frameN = (this.frameN || 0) + 1) % 3 === 0) this.drawMinimap();
      if (this.frameN % 2 === 0) this.drawTankView();
    }
  }


  resize() {
    const host = this.state === 'preview' ? this.stage : this.shell;
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.audio.stopAll();
    this.unbind?.forEach((f) => f());
    this.ro.disconnect();
    this.io.disconnect();
    if (document.pointerLockElement) document.exitPointerLock();
    document.documentElement.classList.remove('g-playing');
    this.clearEntities();
    this.scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.map?.dispose?.(); x.dispose?.(); }); });
    this.envTex.dispose();
    this.composer?.dispose?.();
    this.renderer.dispose();
    this.canvas.remove();
    this.shell.remove();
    this.welcome.remove();
    document.querySelector('.g-settings')?.remove();
    try { this.audio.ctx?.close(); } catch { /* ignore */ }
  }
}
