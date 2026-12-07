// sdf.js — Every shape is a signed distance field (distance to its surface). The
// fields are combined with a smooth minimum, so shapes melt together, sampled on a
// grid, and turned into triangles with Surface Nets each time a shape changes.

/** sphere, rounded box, torus, capsule, pill disc, gem */

export const MAX_SHAPES = 8;
/** pos3 normal3 bary3 tex3 texNormal3 w0(4) w1(4) */
export const FLOATS_PER_VERTEX = 23;
/** Name and bounding-sphere radius (shape size = 1) of each shape type. */
export const SHAPE_TYPES = [
  { name: 'Sphere', bound: 1.02 }, { name: 'Rounded box', bound: 1.42 }, { name: 'Torus', bound: 1.1 },
  { name: 'Capsule', bound: 1.08 }, { name: 'Pill disc', bound: 1.0 }, { name: 'Gem', bound: 1.35 },
];

const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const len2 = (x, y) => Math.sqrt(x * x + y * y);
/** Signed distance to a unit-sized shape, in its local space. */
function sdLocal(type, x, y, z) {
  switch (type) {
    case 0: return len3(x, y, z) - 1;
    case 1: {
      const qx = Math.abs(x) - 0.62, qy = Math.abs(y) - 0.62, qz = Math.abs(z) - 0.62;
      return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.3;
    }
    case 2: return len2(len2(x, z) - 0.74, y) - 0.34;
    case 3: return len3(x, y - Math.max(-0.55, Math.min(0.55, y)), z) - 0.5;
    case 4: {
      const dx = len2(x, z) - 0.6, dy = Math.abs(y) - 0.2;
      return Math.min(Math.max(dx, dy), 0) + len2(Math.max(dx, 0), Math.max(dy, 0)) - 0.25;
    }
    case 5: return (Math.abs(x) + Math.abs(y) + Math.abs(z) - 1) * 0.57735 - 0.16;
  }
}

/** World → shape-local transform: R^T (rotation R = Rz·Ry·Rx) and 1/size. */
function prepare(shapes) {
  return shapes.map((s) => {
    const [cx, sx, cy, sy, cz, sz] = s.rot.flatMap((a) => [Math.cos(a), Math.sin(a)]);
    /** rows of R^T */
    const m = Float64Array.of(cz * cy, sz * cy, -sy, cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx, cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx);
    return { s, m, type: s.type, size: s.size, px: s.pos[0], py: s.pos[1], pz: s.pos[2], r: SHAPE_TYPES[s.type].bound * s.size };
  });
}

/** Shape-local coordinates of a world point (or direction, with `dir`). */
function toLocal(P, x, y, z, dir = false) {
  if (!dir) { x -= P.s.pos[0]; y -= P.s.pos[1]; z -= P.s.pos[2]; }
  const m = P.m;
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
}
/** Distance from a world point to a shape (hot path: no allocations). */
function dist(P, x, y, z) {
  const m = P.m, s = P.size, dx = x - P.px, dy = y - P.py, dz = z - P.pz;
  return sdLocal(P.type, (m[0] * dx + m[1] * dy + m[2] * dz) / s, (m[3] * dx + m[4] * dy + m[5] * dz) / s, (m[6] * dx + m[7] * dy + m[8] * dz) / s) * s;
}
/** Polynomial smooth minimum (Inigo Quilez); k = blend radius ("gooeyness"). */
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
function field(prep, k, x, y, z) {
  let d = 10;
  for (const P of prep) d = smin(d, dist(P, x, y, z), k);
  return d;
}

// Cell corner i: bit0 = +x, bit1 = +y, bit2 = +z
const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** Build the melted mesh as non-indexed triangles (FLOATS_PER_VERTEX each). `k` is the smooth-union radius, `res` the grid cells across one shape. */
export function buildMesh(shapes, k, res) {
  const t0 = performance.now();
  const prep = prepare(shapes);
  if (!prep.length) return { data: new Float32Array(0), count: 0, ms: 0 };

  // 1. Grid around all shapes. The cell size comes from the biggest shape and is snapped
  //    to a few fixed sizes, and the grid to world multiples of it, so shapes that don't
  //    move keep exactly the same triangles while another one is dragged.
  const pad = k + 0.1;
  const lo = [0, 1, 2].map((a) => Math.min(...prep.map((P) => P.s.pos[a] - P.r - pad)));
  const hi = [0, 1, 2].map((a) => Math.max(...prep.map((P) => P.s.pos[a] + P.r + pad)));
  let cell = 2 ** (Math.round(Math.log2((2 * Math.max(...prep.map((P) => P.r)) + 2 * pad) / res) * 8) / 8);
  let n = [0, 0, 0];
  do { n = lo.map((l, a) => Math.ceil((hi[a] - l) / cell) + 3); } while (n[0] * n[1] * n[2] > 1.6e6 && (cell *= 1.15));
  const [nx, ny, nz] = n, sxy = nx * ny;
  const [minx, miny, minz] = lo.map((l) => Math.floor(l / cell) * cell - cell);

  // 2. Sample the smooth union, only in a band around each shape
  const grid = new Float32Array(nx * ny * nz).fill(10);
  for (const P of prep) {
    const R = P.r + k + 2 * cell, [px, py, pz] = P.s.pos;
    const range = (c, min, len) =>
      [Math.max(0, Math.floor((c - R - min) / cell)), Math.min(len - 1, Math.ceil((c + R - min) / cell))];
    const [x0, x1] = range(px, minx, nx), [y0, y1] = range(py, miny, ny), [z0, z1] = range(pz, minz, nz);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0, i = x0 + nx * y + sxy * z; x <= x1; x++, i++)
      grid[i] = smin(grid[i], dist(P, minx + x * cell, miny + y * cell, minz + z * cell), k);
  }

  // 3. Surface Nets: one vertex per cell the surface passes through, at the average of
  //    the points where the surface crosses the cell's edges
  const cnx = nx - 1, cny = ny - 1;
  const cellVert = new Int32Array(cnx * cny * (nz - 1)).fill(-1);
  const vpos = [];
  const vcell = [];
  const off = CORNER.map(([a, b, c]) => a + nx * b + sxy * c), v = new Float32Array(8);
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < cny; y++) for (let x = 0, base = nx * y + sxy * z; x < cnx; x++, base++) {
    if (Math.abs(grid[base]) > 1.8 * cell) continue;   // too far from the surface to straddle it
    for (let c = 0; c < 8; c++) v[c] = grid[base + off[c]];
    let ax = 0, ay = 0, az = 0, cnt = 0;
    for (let e = 0; e < 12; e++) {
      const a = EDGES[e][0], b = EDGES[e][1];
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]), A = CORNER[a], B = CORNER[b];
      ax += A[0] + t * (B[0] - A[0]); ay += A[1] + t * (B[1] - A[1]); az += A[2] + t * (B[2] - A[2]);
      cnt++;
    }
    if (!cnt) continue;
    cellVert[x + cnx * (y + cny * z)] = vpos.length / 3;
    vpos.push(minx + (x + ax / cnt) * cell, miny + (y + ay / cnt) * cell, minz + (z + az / cnt) * cell);
    vcell.push(x, y, z);
  }

  // 4. Quads: each grid edge with a sign change joins the 4 cells around it
  const quads = [];
  const cs = [1, cnx, cnx * cny], AXES = [[1, 1, 2], [nx, 2, 0], [sxy, 0, 1]];   // edges along +x, +y, +z: step, u, w
  for (let i = 0; i < vcell.length / 3; i++) {
    const x = vcell[i * 3], y = vcell[i * 3 + 1], z = vcell[i * 3 + 2], g = x + nx * y + sxy * z, c = x + cnx * (y + cny * z);
    const inside = grid[g] < 0;
    for (const [step, u, w] of AXES) {
      if (!vcell[i * 3 + u] || !vcell[i * 3 + w] || (grid[g + step] < 0) === inside) continue;
      const q0 = cellVert[c - cs[u] - cs[w]], q1 = cellVert[c - cs[w]], q3 = cellVert[c - cs[u]];
      if (q0 < 0 || q1 < 0 || q3 < 0) continue;
      if (inside) quads.push(q0, q1, i, q3); else quads.push(q0, q3, i, q1);
    }
  }

  // 5. Per vertex: normal (field gradient), how much each shape owns it (smooth across
  //    seams), and texture coordinates in the owners' local frames (textures stick to shapes)
  const pos = Float32Array.from(vpos), vcount = pos.length / 3, attrs = new Float32Array(vcount * 17);
  const e = cell * 0.5, kk = Math.max(k, 0.06), w = new Float32Array(prep.length);
  for (let i = 0; i < vcount; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = attrs.subarray(i * 17, i * 17 + 17);
    const f1 = field(prep, k, x + e, y - e, z - e), f2 = field(prep, k, x - e, y - e, z + e);
    const f3 = field(prep, k, x - e, y + e, z - e), f4 = field(prep, k, x + e, y + e, z + e);
    let gx = f1 - f2 - f3 + f4, gy = -f1 - f2 + f3 + f4, gz = -f1 + f2 - f3 + f4;
    const gl = Math.hypot(gx, gy, gz) || 1;
    a[0] = gx /= gl; a[1] = gy /= gl; a[2] = gz /= gl;
    let dmin = Infinity, sum = 0;
    for (let s = 0; s < prep.length; s++) dmin = Math.min(dmin, (w[s] = dist(prep[s], x, y, z)));
    for (let s = 0; s < prep.length; s++) sum += (w[s] = Math.max(1 - (w[s] - dmin) / kk, 0) ** 2);
    for (let s = 0; s < prep.length; s++) {
      const ws = w[s] / sum;
      a[9 + (prep[s].s.slot ?? s)] += ws;   // shapes past the 8th borrow the texture slot of an earlier one
      if (!ws) continue;
      const P = prep[s], t = toLocal(P, x, y, z), n = toLocal(P, gx, gy, gz, true);
      for (let j = 0; j < 3; j++) { a[3 + j] += ws * t[j]; a[6 + j] += ws * n[j]; }
    }
  }

  // 6. Expand quads to triangles; each corner gets its barycentric coordinate
  const data = new Float32Array(quads.length * 1.5 * FLOATS_PER_VERTEX), CORNERS = [0, 1, 2, 0, 2, 3], BARY = [0, 1, 2, 0, 1, 2];
  for (let q = 0, o = 0; q < quads.length; q += 4) for (let j = 0; j < 6; j++, o += FLOATS_PER_VERTEX) {
    const vi = quads[q + CORNERS[j]];
    for (let c = 0; c < 3; c++) { data[o + c] = pos[vi * 3 + c]; data[o + 3 + c] = attrs[vi * 17 + c]; }
    data[o + 6 + BARY[j]] = 1;
    for (let c = 3; c < 17; c++) data[o + 6 + c] = attrs[vi * 17 + c];
  }
  return { data, count: quads.length * 1.5, ms: performance.now() - t0 };
}

/** Sphere-trace a ray against the melted field; returns the index of the shape hit, or -1. */
export function raycast(shapes, k, ro, rd) {
  const prep = prepare(shapes);
  for (let t = 0, i = 0; prep.length && i < 220 && t < 100; i++) {
    const [x, y, z] = [0, 1, 2].map((a) => ro[a] + rd[a] * t);
    const d = field(prep, k, x, y, z);
    if (d < 0.004) {
      const ds = prep.map((P) => dist(P, x, y, z));
      return ds.indexOf(Math.min(...ds));
    }
    t += Math.max(d * 0.8, 0.002);
  }
  return -1;
}
