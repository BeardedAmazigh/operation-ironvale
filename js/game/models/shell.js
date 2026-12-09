/**
 * Lofted hull shells for the custom tank models (Bollwerk, Greif, Habicht).
 * A cross-section (right half, from the belly up, as [z, y]) is mirrored and swept along x; every vertex is clamped
 * between a bottom line (belly rising into the lower front plate and the rear) and a top line (roof falling into the
 * glacis and the rear slope), so the glacis, the cut front corners and the sloped rear come out of one closed shape.
 * Options: half, noseY (where glacis and lower plate meet), runG (glacis length along x), lfpRun (lower plate length),
 * rearTopRun/rearTopDrop (rear deck slope), rearBotRun/rearBotRise (rear lower plate), belly (default 0.42),
 * pike (optional V nose: fold-back per metre of |z|), round (a nose rounded in plan), curve (glacis/lower plate exponent). The result's px(x, z) gives the folded x of a point on the front.
 */
import * as THREE from 'three';

/**
 * Hull solid lofted along x through cross-sections. Each vertex is clamped between the hull's bottom line (belly rising
 * into the lower front plate and the rear) and its top line (roof falling into the glacis and the rear slope), so the
 * glacis, the cut front corners, the skirt fronts and the sloped rear all come out of one shape.
 */
export function shellGeometry(d, o) {
  const L = d.L, H = d.H, x1 = L / 2, x0 = -L / 2, { half, noseY, runG, lfpRun, rearTopRun, rearTopDrop, rearBotRun, rearBotRise } = o, belly = o.belly ?? 0.42;
  const k = o.curve ?? 1;   // curve > 1: a rounded nose, the glacis and lower plate steepen toward the nose line
  const yTop = (x) => (x > x1 - runG ? H - ((x - (x1 - runG)) / runG) ** k * (H - noseY) : x < x0 + rearTopRun ? H - ((x0 + rearTopRun - x) / rearTopRun) * rearTopDrop : H);
  const yBot = (x) => (x > x1 - lfpRun ? belly + ((x - (x1 - lfpRun)) / lfpRun) ** k * (noseY - belly) : x < x0 + rearBotRun ? belly + ((x0 + rearBotRun - x) / rearBotRun) * rearBotRise : belly);
  const mirror = half.slice().reverse().map(([z, y]) => [-z, y]);
  // a pike nose needs a vertex on the centre line (top and bottom) for the ridge between its two plates
  const ring = o.pike ? [[0, half[0][1]], ...half, [0, half[half.length - 1][1]], ...mirror] : [...half, ...mirror];
  const xs = [x0, x0 + rearTopRun / 3, x0 + rearBotRun, x0 + rearTopRun, x0 + (rearTopRun * 2) / 3];
  for (let i = 0; i <= 10; i++) xs.push(x1 - runG + (i / 10) * runG);
  xs.push(x1 - lfpRun);
  if (k !== 1) for (let i = 1; i < 6; i++) xs.push(x1 - lfpRun + (i / 6) * lfpRun);
  xs.sort((a, b) => a - b);
  for (let i = xs.length - 1; i > 0; i--) if (xs[i] - xs[i - 1] < 1e-3) xs.splice(i, 1);
  // pike nose (o.pike = fold-back per metre of |z|): the front folds back into a V seen from above, 
  // two flat plates either side of a centre ridge: every point of the glacis and lower plate moves back by pike·|z|
  // o.round instead: a nose rounded in plan, folding back o.round metres at the hull's full half-width (|z| = W/2)
  const pikeA = x1 - runG - 1e-6, pikeShift = (x, z) => (x < pikeA ? 0 : o.pike ? o.pike * Math.abs(z) : o.round ? o.round * (z / (d.W / 2)) ** 2 : 0);
  const px = (x, z) => x - pikeShift(x, z);
  // each ring edge gets a middle vertex, put where the edge crosses the top (or bottom) line of that section: the
  // glacis then meets a sloped side along one straight seam instead of a staircase of slivers between sections
  const secs = xs.map((x) => {
    const yt = yTop(x), yb = yBot(x), P = (z, y) => new THREE.Vector3(px(x, z), Math.min(Math.max(y, yb), yt), z), out = [];
    ring.forEach(([z, y], i) => {
      const [z2, y2] = ring[(i + 1) % ring.length], cross = (lim) => ((y - lim) * (y2 - lim) < 0 ? (lim - y) / (y2 - y) : null);
      // no crossing here: sit on the end nearest a clamp line, where the seam starts in the next sections
      const near = (v) => Math.min(Math.abs(v - yt), Math.abs(v - yb)), t = cross(yt) ?? cross(yb) ?? (near(y2) < near(y) ? 1 : 0);
      out.push(P(z, y), P(z + (z2 - z) * t, y + (y2 - y) * t));
    });
    return out;
  });
  const ringN = ring.length * 2;
  const pos = [];
  const tri = (a, b, c) => {
    const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-10) return;
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  let roofTri = -1;
  const roofI = (half.length - 1) * 2, midK = Math.floor(secs.length / 3);
  for (let k = 0; k < secs.length - 1; k++) {
    const A = secs[k], B = secs[k + 1];
    for (let i = 0; i < ringN; i++) {
      const j = (i + 1) % ringN;
      if (k === midK && i === roofI) roofTri = pos.length;
      tri(A[i], B[i], B[j]); tri(A[i], B[j], A[j]);
    }
  }
  // the roof strip must face up: otherwise every side triangle is wound inward, flip them all
  const flip = (from, to) => { for (let i = from; i < to; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; } };
  { const i = roofTri, ny = (pos[i + 5] - pos[i + 2]) * (pos[i + 6] - pos[i]) - (pos[i + 3] - pos[i]) * (pos[i + 8] - pos[i + 2]); if (ny < 0) flip(0, pos.length); }
  // rear cap (the front collapses to the nose line, no cap needed), facing back
  const cap = secs[0].filter((v, i, a) => v.distanceTo(a[(i + 1) % a.length]) > 1e-4);   // clamping merges points: drop repeats
  const idx = THREE.ShapeUtils.triangulateShape(cap.map((v) => new THREE.Vector2(v.z, v.y)), []);
  const from = pos.length;
  for (const [a, b, c] of idx) tri(cap[a], cap[b], cap[c]);
  for (let i = from; i < pos.length; i += 9) {
    const nx = (pos[i + 4] - pos[i + 1]) * (pos[i + 8] - pos[i + 2]) - (pos[i + 5] - pos[i + 2]) * (pos[i + 7] - pos[i + 1]);
    if (nx > 0) flip(i, i + 9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return { geo: g, noseY, runG, yTop, yBot, half, px };
}

/** Armour plates from the shell's own faces, grouped by zone from each face's outward normal. */
export function shellPlates(geo, noseY) {
  const p = geo.attributes.position, byZone = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.crossVectors(new THREE.Vector3().subVectors(b, a), new THREE.Vector3().subVectors(c, a)).normalize();
    const cy = (a.y + b.y + c.y) / 3;
    // facing forward wins over facing down: the lower front plate leans forward and down, it is not belly
    // any face tilted forward is a front plate, however shallow the glacis (20° from horizontal on the Soviet tanks)
    // a face leaning out to the side (more than ~25°) is side armour, however flat: the Kolos's wide upper sides
    const zone = n.x > 0.15 ? (cy > noseY ? 'ufp' : 'lfp') : n.x < -0.45 ? 'rear' : n.y < -0.6 ? 'belly' : n.y > 0.75 && Math.abs(n.z) < 0.42 ? 'roof' : 'side';
    (byZone[zone] ||= []).push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  return Object.entries(byZone).map(([zone, arr]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return [zone, g]; });
}

