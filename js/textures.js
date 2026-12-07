// textures.js — Generated textures: the moss strands for the fur shells, and the
// environment cube map (a dark room with soft boxes and warm festoon bulbs) that steel
// reflects and glass refracts. The moss and rock color textures are image files.

/** Seeded random numbers in [0, 1). */
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One random value per texel, for the moss strands (sampled NEAREST). */
export function strands(N = 512) {
  const r = rng(7);
  return { size: N, data: Uint8Array.from({ length: N * N * 4 }, (_, i) => (i % 4 === 0 ? r() ** 0.8 : r()) * 255) };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => v.map((c) => c / Math.hypot(v[0], v[1], v[2]));
/** Soft boxes: direction, cos(inner), cos(outer), HDR color */
const PANELS = [
  [norm([0.2, 1, 0.35]), 0.95, 0.9, [5, 4.7, 4.3]], [norm([-1, 0.25, 0.4]), 0.975, 0.955, [3, 3, 3]],
  [norm([1, 0.2, 0.2]), 0.975, 0.955, [3.8, 2.7, 1.5]], [norm([0.3, 0.35, -1]), 0.985, 0.97, [3.2, 3, 2.7]],
].map(([d, a, b, c]) => ({ d: d, a: a, b: b, c: c }));
const BULBS = Array.from({ length: 36 }, (_, i) => { const az = (i / 36) * Math.PI * 2; return norm([Math.cos(az), 0.18 + 0.07 * Math.sin(az * 3), Math.sin(az)]); });

/** HDR radiance of the environment in direction d. */
function envColor(d) {
  const y = d[1], t = Math.max(y, 0) ** 0.45, glow = Math.exp(-Math.abs(y) * 10);
  const strip = Math.exp(-(((y - 0.05) * 60) ** 2)) * (0.5 + 0.5 * Math.sin(Math.atan2(d[2], d[0]) * 4));   // horizon strip
  const c = y > 0 ? [0.045 - 0.039 * t, 0.05 - 0.043 * t, 0.055 - 0.046 * t] : [0.016, 0.016, 0.018];
  const add = (col, k) => col.forEach((v, j) => (c[j] += v * k));
  add([0.1, 0.1, 0.11], glow);
  add([1.2, 1.15, 1.1], strip);
  for (const p of PANELS) add(p.c, smooth(p.b, p.a, dot(d, p.d)));
  if (Math.abs(y - 0.18) < 0.12) for (const b of BULBS) { const k = dot(d, b); if (k > 0.996) add([6.5, 5, 3.2], smooth(0.999, 0.9997, k) + 0.15 * smooth(0.996, 0.9997, k)); }
  return c;
}

/** The environment cube map: HDR radiance as half floats, with mipmaps (blurry steel reflections use them).
 *  Alpha is 1/8 because the shader decodes rgb · a · 8. */
export function createEnvironment(gl, N = 512) {
  gl.getExtension('EXT_color_buffer_float');   // needed to build mipmaps of a half-float texture
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  // the direction through texel (s, t) of each cube face, in the order +x, -x, +y, -y, +z, -z
  const dirs = [(s, t) => [1, -t, -s], (s, t) => [-1, -t, s], (s, t) => [s, 1, t], (s, t) => [s, -1, -t], (s, t) => [s, -t, 1], (s, t) => [-s, -t, -1]];
  const face = new Float32Array(N * N * 4);
  dirs.forEach((dir, f) => {
    for (let i = 0; i < N * N; i++) {
      const c = envColor(norm(dir((2 * ((i % N) + 0.5)) / N - 1, (2 * (Math.floor(i / N) + 0.5)) / N - 1)));
      face[i * 4] = c[0]; face[i * 4 + 1] = c[1]; face[i * 4 + 2] = c[2]; face[i * 4 + 3] = 0.125;
    }
    gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA16F, N, N, 0, gl.RGBA, gl.FLOAT, face);
  });
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return tex;
}
