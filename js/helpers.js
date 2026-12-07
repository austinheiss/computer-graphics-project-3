// helpers.js — small WebGL utilities (trimmed from the Project 3 starter).

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image "${url}".`));
    img.src = url;
  });
}

/** Fetch a shader file, pasting in any `#include "file"` lines. */
async function loadShader(name) {
  const res = await fetch(`shaders/${name}`, { cache: 'no-store' });   // always the current file, never a stale cached copy
  if (!res.ok) throw new Error(`Could not load shaders/${name} (run a local web server, see README).`);
  let src = await res.text();
  for (const m of src.matchAll(/^#include "(.+)"$/gm)) src = src.replace(m[0], await loadShader(m[1]));
  return src;
}

/** Compile + link a program from two shader files, and look up all its uniforms. */
export async function createProgram(gl, vert, frag) {
  const program = gl.createProgram();
  for (const [type, name] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, await loadShader(name));
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name} failed to compile:\n${gl.getShaderInfoLog(s)}`);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${vert} + ${frag} failed to link:\n${gl.getProgramInfoLog(program)}`);

  const u = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(program, i).name;
    u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
  }
  return { program, u };
}

/** Upload a repeating, mipmapped 2D texture from an image or raw RGBA bytes. Pass `tex` to reuse an existing texture, `nearest` for no filtering (each texel stays a crisp block). */
export function texture2D(gl, src, tex = gl.createTexture(), nearest = false) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if ('size' in src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.size, src.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
  return tex;
}

/** A color+depth framebuffer; `hdr` uses half floats so lights brighter than 1 survive. */
export function createTarget(gl, w, h, hdr = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, w, h, free: () => { gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); gl.deleteRenderbuffer(depth); } };
}

/** "#rrggbb" → linear RGB. */
export function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (c / 255) ** 2.2);
  return [r, g, b];
}

/** gl-matrix is loaded by a plain <script> tag as the global `glMatrix`; these are the parts we use. */
export const { mat4, vec3 } = globalThis.glMatrix;
