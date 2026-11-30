import * as THREE from 'three';

let seed = 1234;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function canvasTexture(w, h, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const speckle = (g, w, h, n, dark = 0.12, light = 0.06, size = 2) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * dark})` : `rgba(255,255,255,${rnd() * light})`;
    g.fillRect(rnd() * w, rnd() * h, size, size);
  }
};
const stains = (g, w, h, n, col) => {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = 10 + rnd() * 50;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, col); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
};

export const plaster = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#b9ad94'; g.fillRect(0, 0, w, h);
  stains(g, w, h, 14, 'rgba(90,80,60,0.18)');
  // patches where plaster fell off, exposing brick
  for (let i = 0; i < 5; i++) {
    const x = rnd() * w, y = rnd() * h, pw = 20 + rnd() * 50, ph = 14 + rnd() * 30;
    g.fillStyle = '#8a4e36'; g.fillRect(x, y, pw, ph);
    g.strokeStyle = 'rgba(200,190,170,0.6)'; g.lineWidth = 1;
    for (let yy = y; yy < y + ph; yy += 6) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + pw, yy); g.stroke(); }
  }
  // cracks
  g.strokeStyle = 'rgba(60,50,40,0.45)';
  for (let i = 0; i < 6; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 30; y += rnd() * 22; g.lineTo(x, y); } g.stroke(); }
  // rain streaks
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,60,45,${rnd() * 0.08})`; g.fillRect(rnd() * w, 0, 2 + rnd() * 3, h * rnd()); }
  speckle(g, w, h, 5000);
});

export const brick = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#7a6f62'; g.fillRect(0, 0, w, h);
  const bh = 16, bw = 42;
  for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++) {
    const x = c * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
    const v = 0.75 + rnd() * 0.35;
    g.fillStyle = `rgb(${(140 * v) | 0},${(70 * v) | 0},${(48 * v) | 0})`;
    g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
  }
  stains(g, w, h, 10, 'rgba(20,15,10,0.25)');
  speckle(g, w, h, 4000, 0.18, 0.05);
});

export const roofTiles = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#5a3324'; g.fillRect(0, 0, w, h);
  const th = 22, tw = 26;
  for (let r = 0; r < h / th; r++) for (let c = -1; c < w / tw + 1; c++) {
    const x = c * tw + (r % 2 ? tw / 2 : 0), y = r * th;
    const v = 0.7 + rnd() * 0.4;
    const grd = g.createLinearGradient(0, y, 0, y + th);
    grd.addColorStop(0, `rgb(${(150 * v) | 0},${(70 * v) | 0},${(45 * v) | 0})`);
    grd.addColorStop(1, `rgb(${(95 * v) | 0},${(42 * v) | 0},${(28 * v) | 0})`);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + tw - 1, y); g.lineTo(x + tw - 1, y + th - 4); g.quadraticCurveTo(x + tw / 2, y + th + 2, x + 1, y + th - 4); g.fill();
  }
  stains(g, w, h, 12, 'rgba(40,50,25,0.3)'); // moss
  speckle(g, w, h, 3000);
});

export const wood = () => canvasTexture(128, 128, (g, w, h) => {
  g.fillStyle = '#5b4632'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '30,20,10' : '120,95,70'},${0.2 + rnd() * 0.3})`; g.lineWidth = 1 + rnd() * 2; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 8, w * 0.7, y + (rnd() - 0.5) * 8, w, y); g.stroke(); }
});

export const stone = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#6f6a60'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 22, v = 0.7 + rnd() * 0.45;
    g.fillStyle = `rgb(${(120 * v) | 0},${(114 * v) | 0},${(104 * v) | 0})`;
    g.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283, rr = r * (0.7 + rnd() * 0.4); g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,28,25,0.6)'; g.stroke();
  }
  speckle(g, w, h, 4000, 0.2, 0.08);
});

export const rockDetail = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const v = 150 + rnd() * 105; g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  g.strokeStyle = 'rgba(60,60,60,0.35)';
  for (let i = 0; i < 30; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
});

export const grassBlades = () => canvasTexture(128, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(80,110,45,0.03)'; // keeps mip-mapped edges green instead of black
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    const x = 8 + rnd() * (w - 16), bh = h * (0.45 + rnd() * 0.55), bend = (rnd() - 0.5) * 30, v = 0.7 + rnd() * 0.5;
    g.strokeStyle = `rgb(${(80 * v) | 0},${(110 * v) | 0},${(45 * v) | 0})`;
    g.lineWidth = 2 + rnd() * 2.5;
    g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + bend * 0.4, h - bh * 0.5, x + bend, h - bh); g.stroke();
  }
}, { repeat: false });

export const cloud = () => canvasTexture(256, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 28; i++) {
    const x = w * (0.15 + rnd() * 0.7), y = h * (0.35 + rnd() * 0.35), r = 20 + rnd() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,250,240,0.55)'); grd.addColorStop(1, 'rgba(255,250,240,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}, { repeat: false });

/** Tileable normal map from a value-noise height field (for rippling water). */
export function waterNormals(size = 256) {
  const hgt = new Float32Array(size * size);
  const octs = [[8, 1], [16, 0.5], [32, 0.25]];
  for (const [f, a] of octs) {
    const grid = Array.from({ length: f * f }, () => rnd());
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = (x / size) * f, gy = (y / size) * f, ix = Math.floor(gx), iy = Math.floor(gy), tx = gx - ix, ty = gy - iy;
      const s = (i, j) => grid[((iy + j) % f) * f + ((ix + i) % f)];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      hgt[y * size + x] += a * ((s(0, 0) * (1 - sx) + s(1, 0) * sx) * (1 - sy) + (s(0, 1) * (1 - sx) + s(1, 1) * sx) * sy);
    }
  }
  return canvasTexture(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const hx = hgt[y * size + ((x + 1) % size)] - hgt[y * size + ((x - 1 + size) % size)];
      const hy = hgt[((y + 1) % size) * size + x] - hgt[((y - 1 + size) % size) * size + x];
      const n = new THREE.Vector3(-hx * 6, -hy * 6, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255; img.data[i + 1] = (n.y * 0.5 + 0.5) * 255; img.data[i + 2] = (n.z * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false });
}

export const snowRoof = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#eef3f7'; g.fillRect(0, 0, w, h);
  // a few tile edges and dark gaps poking through the snow
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,60,45,${0.15 + rnd() * 0.35})`; g.fillRect(rnd() * w, rnd() * h, 6 + rnd() * 30, 2 + rnd() * 3); }
  stains(g, w, h, 8, 'rgba(160,180,200,0.25)');
  speckle(g, w, h, 3000, 0.05, 0.1);
});
export const adobe = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#d2b17f'; g.fillRect(0, 0, w, h);
  stains(g, w, h, 18, 'rgba(120,85,50,0.18)');
  for (let i = 0; i < 6; i++) { const x = rnd() * w, y = rnd() * h; g.fillStyle = '#a88356'; g.fillRect(x, y, 20 + rnd() * 40, 10 + rnd() * 20); }
  g.strokeStyle = 'rgba(90,60,35,0.4)';
  for (let i = 0; i < 8; i++) { let x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 24; y += rnd() * 20; g.lineTo(x, y); } g.stroke(); }
  speckle(g, w, h, 6000, 0.1, 0.06);
});
