import { BufferGeometry, BufferAttribute, Sphere, Vector3 } from 'three';

// 角の丸い板。面取りも丸く、法線は式で出す(点の数を少なく保つ)
export function slabGeometry(w, h, r, t, bevel, nc = 10, nb = 5) {
  const out = [], cx = w / 2 - r, cy = h / 2 - r;
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= nc; i++) { const a = (a0 + 90 * i / nc) * Math.PI / 180; out.push([sx * cx + Math.cos(a) * r, sy * cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
  const prof = [];
  for (let i = 0; i <= nb; i++) { const a = Math.PI / 2 * i / nb; prof.push([bevel * (1 - Math.cos(a)), t / 2 - bevel + Math.sin(a) * bevel, Math.cos(a), Math.sin(a)]); }
  const ring = [...prof].reverse().concat(prof.map(([d, z, a, b]) => [d, -z, a, -b]));
  const P = [], N = [], I = [], n = out.length, m = ring.length;
  for (const [d, z, nr, nz] of ring) for (const [x, y, nx, ny] of out) { P.push(x - nx * d, y - ny * d, z); N.push(nx * nr, ny * nr, nz); }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; I.push(a, a + n, b, b, a + n, b + n); }
  for (const [z, s, j] of [[t / 2, 1, 0], [-t / 2, -1, m - 1]]) {
    const c = P.length / 3; P.push(0, 0, z); N.push(0, 0, s);
    for (let i = 0; i < n; i++) { P.push(P[(j * n + i) * 3], P[(j * n + i) * 3 + 1], z); N.push(0, 0, s); }
    for (let i = 0; i < n; i++) { const a = c + 1 + i, b = c + 1 + (i + 1) % n; if (s > 0) I.push(c, a, b); else I.push(c, b, a); }
  }
  return geo(P, N, I);
}
export function plateGeometry(w, h, r, nc = 12) {
  const P = [0, 0, 0], N = [0, 0, 1], I = [], cx = w / 2 - r, cy = h / 2 - r;
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= nc; i++) { const a = (a0 + 90 * i / nc) * Math.PI / 180; P.push(sx * cx + Math.cos(a) * r, sy * cy + Math.sin(a) * r, 0); N.push(0, 0, 1); }
  const n = P.length / 3 - 1; for (let i = 0; i < n; i++) I.push(0, 1 + i, 1 + (i + 1) % n);
  return geo(P, N, I);
}
function geo(P, N, I) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setIndex(I); return g;
}
export function gridGeometry(nx = 24, ny = 24) {
  const P = [], I = [];
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) P.push(x / nx - .5, y / ny - .5);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x, b = a + nx + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 2)); g.setIndex(I); g.boundingSphere = new Sphere(new Vector3(), 99); return g;
}
