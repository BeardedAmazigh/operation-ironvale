/**
 * The menu's hangar: a small studio scene that shows the tank models outside the battle.
 *  - live(host, key): a slowly turning 3D view of the selected tank (drag to turn it).
 *  - thumb(key): a three-quarter still of a tank as an image URL, for the selection cards. Stills are
 *    rendered one per animation frame in the background with the same renderer, so the menu stays responsive.
 * One WebGL context for all of it; rendering stops while the menu is hidden.
 */
import * as THREE from 'three';
import { previewModel, SPECS } from './vehicle.js';

const W = 480, H = 300;

export class Hangar {
  constructor() {
    this.ok = true;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    } catch (e) { this.ok = false; return; }
    const r = this.renderer;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(W, H, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setClearColor(0x000000, 0);
    r.domElement.className = 'g-hcanvas';
    const sc = (this.scene = new THREE.Scene());
    sc.add(new THREE.HemisphereLight(0xdfe8f2, 0x4a3f30, 1.5));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.6);
    key.position.set(6, 9, 7);
    sc.add(key);
    const rim = new THREE.DirectionalLight(0x9cc4ff, 1.4);
    rim.position.set(-7, 4, -8);
    sc.add(rim);
    // a soft round floor shadow
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sc.add(this.floor);
    this.cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 200);
    this.models = new Map();
    this.thumbs = new Map();
    this.queue = [];
    this.waiters = new Map();
    this.cur = null;
    this.yaw = -0.55;
    this.spin = 0.35;
    this.host = null;
    this.drag = null;
    const el = r.domElement;
    el.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, yaw: this.yaw }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (this.drag) { this.yaw = this.drag.yaw + (e.clientX - this.drag.x) * 0.012; this.idle = 0; } });
    const up = () => { this.drag = null; this.idle = 0; };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    this.last = performance.now();
    this.idle = 9;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  model(key) {
    if (this.models.has(key)) return this.models.get(key);
    const m = previewModel(key, 0), root = m.root;
    root.traverse((o) => { if (o.isMesh && o.material?.visible === false) o.visible = false; });
    // aim the gun a little up: it reads better than a gun pointing at the floor
    if (m.osc && !SPECS[key].arty) m.osc.rotation.z = 0.04;
    const box = new THREE.Box3();
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group();
    root.position.set(-ctr.x, 0, -ctr.z);
    holder.add(root);
    const e = { holder, size, ctr, radius: Math.hypot(size.x, size.z) / 2, h: size.y };
    this.models.set(key, e);
    return e;
  }

  frame(key, yaw, wide = false) {
    const e = this.model(key);
    for (const [k, m] of this.models) if (m.holder.parent && k !== key) this.scene.remove(m.holder);
    if (!e.holder.parent) this.scene.add(e.holder);
    e.holder.rotation.y = yaw;
    const R = Math.max(e.radius, e.h * 0.9);
    this.floor.scale.set(e.size.x * 1.5, 1, e.size.x * 1.5);
    const dist = (R * (wide ? 1.75 : 1.5)) / Math.tan((this.cam.fov * Math.PI) / 360) * 0.5;
    this.cam.position.set(0, e.h * 0.5 + dist * 0.36, dist);
    this.cam.lookAt(0, e.h * 0.42, 0);
    this.renderer.render(this.scene, this.cam);
  }

  /** A still of the tank as an image URL (cached). */
  thumb(key) {
    if (!this.ok) return Promise.resolve(null);
    if (this.thumbs.has(key)) return Promise.resolve(this.thumbs.get(key));
    return new Promise((res) => {
      if (!this.waiters.has(key)) { this.waiters.set(key, []); this.queue.push(key); }
      this.waiters.get(key).push(res);
    });
  }
  cached(key) { return this.thumbs.get(key) || null; }

  /** Show the turning view of `key` inside `host` (an element). */
  live(host, key) {
    if (!this.ok) return;
    if (this.host !== host) { host.appendChild(this.renderer.domElement); this.host = host; }
    if (this.cur !== key) { this.cur = key; this.yaw = -0.55; }
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    const shown = this.host && this.host.isConnected && this.host.offsetParent !== null && !document.hidden && !document.documentElement.classList.contains('g-inspecting');
    if (!shown && this.host && !this.queue.length) return;   // nothing to draw during a battle (stills asked for by other screens still get made)
    if (dt < 1 / 40 && !this.queue.length) return;     // the turning view runs at ~40 fps at most
    this.last = now;
    // one still per frame
    const k = this.queue.shift();
    if (k) {
      try { this.frame(k, -0.62, false); this.thumbs.set(k, this.renderer.domElement.toDataURL('image/png')); }
      catch (e) { this.thumbs.set(k, null); }
      for (const res of this.waiters.get(k) || []) res(this.thumbs.get(k));
      this.waiters.delete(k);
    }
    if (!this.cur || !shown) return;
    if (!this.drag && (this.idle += dt) > 2.5) this.yaw += dt * this.spin;
    this.frame(this.cur, this.yaw, true);
  }
}
