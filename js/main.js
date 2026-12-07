// main.js — Project 3: shapes that melt into each other. Scene state, mesh rebuilding,
// rendering and input. Each frame: (installation) animate, rebuild the melted mesh if a shape
// changed, then draw background + floor, the mesh with the active shader program,
// moss fur shells and the light markers. Glass needs the scene behind it first.

import { loadImage, createProgram, texture2D, createTarget, linear, mat4, vec3 } from './helpers.js';
import { SHAPE_TYPES, MAX_SHAPES, FLOATS_PER_VERTEX, buildMesh, raycast } from './sdf.js';
import { strands, createEnvironment } from './textures.js';
import { Installation } from './installation.js';
import { buildUI } from './ui.js';

/** Texture ids as the shaders know them. 0 = plain clay, only for the shape previews. */
export const TEXTURES = ['Clay', 'Liquid glass', 'Stainless steel', 'Moss', 'Rock', 'Bricks', 'Your image'];
const GLASS = 1, MOSS = 3, K = 0.55, FLOOR_Y = -1.3, FOV = Math.PI / 4;

export const state = {
  shapes: [], selected: -1, shininess: 1,
  lights: {
    ambient: { color: '#3c3f44', intensity: 0.5 },
    dir: { color: '#fff1dc', intensity: 1.4, az: -35, el: 50 },
    point: { color: '#ffa44f', intensity: 3, pos: [2.6, 1.6, 2.4] },
    spot: { color: '#fff2e0', intensity: 7, pos: [-3.2, 4.5, 2.5], target: [0, -0.4, 0], angle: 22 },
  },
  effect: 'none',
  lattice: { kind: 'lattice', color: '#39f6ff', only: false },
  shadow: { kind: 'shadow', color: '#ff7a1a', threshold: 0.15 },
  camera: { target: [0.4, -0.1, 0], az: 0.25, el: 0.32, dist: 9.5 },
};

const canvas = document.getElementById('canvas');
const gl = canvas.getContext('webgl2');
const installation = new Installation(state);
let dirty = true;

let drag = null;

// ---------------------------------------------------------------- scene

function defaultScene() {
  /** type, position, size, texture A, texture B, rotation */
  const shapes = [[0, [-1.55, 0, 0.1], 1, 1, 2, [0, 0, 0]], [1, [0.25, -0.05, -0.1], 0.85, 2, 1, [0.35, 0.7, 0]],
    [2, [2.45, -0.1, 0.9], 0.95, 3, 4, [1.15, 0.2, 0]], [5, [2.55, 0, -1.35], 0.9, 4, 3, [0.2, 0.5, 0.1]]];
  state.shapes = shapes.map(([type, pos, size, tex, tex2, rot]) => ({ type, pos, size, tex, tex2, rot, blend: 0 }));
  Object.assign(state.camera, { target: [0.4, -0.1, 0], az: 0.25, el: 0.32, dist: 9.5 });
  select(-1);
}

export const app = {
  state, installation, TEXTURES, SHAPE_TYPES,
  // sidebar pictures, rendered once ahead of time with this app's own shaders (models/thumbs)
  thumbs: {
    shapes: ['sphere', 'rounded-box', 'torus', 'capsule', 'pill-disc', 'gem'].map((n) => `models/thumbs/shape-${n}.png`),
    // (Clay is only the base of the shape pictures; the upload tile shows a + instead)
    textures: ['clay', 'glass', 'steel', 'moss', 'rock', 'bricks', 'clay'].map((n) => `models/thumbs/texture-${n}.png`),
  },
  markDirty: () => { dirty = true; },
  onSelect: () => {},

  addShape(type, tex) {
    if (state.shapes.length >= MAX_SHAPES) return;
    const a = Math.random() * Math.PI * 2, [x, , z] = state.camera.target;
    state.shapes.push({ type, pos: [x + Math.cos(a) * 2.3, 0, z + Math.sin(a) * 1.6], rot: [Math.random() * 0.6, Math.random() * Math.PI, 0], size: 0.9, tex, tex2: GLASS, blend: 0 });
    select(state.shapes.length - 1);
  },
  remove() { state.shapes.splice(state.selected, 1); select(-1); },
  duplicate() {
    const s = state.shapes[state.selected];
    if (!s || state.shapes.length >= MAX_SHAPES) return;
    state.shapes.push({ ...s, pos: [s.pos[0] + 1.2, s.pos[1], s.pos[2] + 0.4], rot: [...s.rot] });
    select(state.shapes.length - 1);
  },
  reset: defaultScene,
  clear() { state.shapes = []; select(-1); },

  async setUserImage(file) {
    const url = URL.createObjectURL(file);
    texture2D(gl, await loadImage(url), tex.user);
    return url;
  },
};
function select(i) { state.selected = i; dirty = true; app.onSelect(); }

// ---------------------------------------------------------------- camera

const camPos = () => {
  const { target: t, az, el, dist } = state.camera;
  return [t[0] + dist * Math.cos(el) * Math.sin(az), t[1] + dist * Math.sin(el), t[2] + dist * Math.cos(el) * Math.cos(az)];
};
const matrices = (aspect) => {
  const view = mat4.lookAt(mat4.create(), camPos(), state.camera.target, [0, 1, 0]);
  const proj = mat4.perspective(mat4.create(), FOV, aspect, 0.1, 200);
  const viewProj = mat4.multiply(mat4.create(), proj, view);
  return { view, proj, viewProj, inv: mat4.invert(mat4.create(), viewProj) };
};
/** Camera ray through a mouse position. */
function ray(e) {
  const r = canvas.getBoundingClientRect(), { inv } = matrices(r.width / r.height);
  const nx = (2 * (e.clientX - r.left)) / r.width - 1, ny = 1 - (2 * (e.clientY - r.top)) / r.height;
  const a = vec3.transformMat4([], [nx, ny, -1], inv), b = vec3.transformMat4([], [nx, ny, 1], inv);
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
  return { ro: [a[0], a[1], a[2]], rd: d.map((c) => c / l) };
}
/** Where the mouse ray meets the camera-facing plane through p. */
function planePoint(e, p) {
  const { ro, rd } = ray(e), c = camPos(), t0 = state.camera.target;
  const n = [c[0] - t0[0], c[1] - t0[1], c[2] - t0[2]];
  const t = (n[0] * (p[0] - ro[0]) + n[1] * (p[1] - ro[1]) + n[2] * (p[2] - ro[2])) / (n[0] * rd[0] + n[1] * rd[1] + n[2] * rd[2]);
  return [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t];
}
const pick = (e) => { const { ro, rd } = ray(e); return raycast(state.shapes, K, ro, rd); };

// ---------------------------------------------------------------- GL resources

const programs = {
  none: await createProgram(gl, 'mesh.vert', 'standard.frag'),
  lattice: await createProgram(gl, 'mesh.vert', 'lattice.frag'),
  shadow: await createProgram(gl, 'mesh.vert', 'shadow.frag'),
  fur: await createProgram(gl, 'fur.vert', 'fur.frag'),
  background: await createProgram(gl, 'screen.vert', 'background.frag'),
  marker: await createProgram(gl, 'marker.vert', 'marker.frag'),
};
const placeholder = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
const tex = {
  moss: texture2D(gl, await loadImage('models/moss.png')), rock: texture2D(gl, await loadImage('models/rock.png')),
  bricks: texture2D(gl, await loadImage('models/bricks.png')), user: texture2D(gl, placeholder),
  strands: texture2D(gl, strands(), undefined, true), env: createEnvironment(gl),
};
const vao = gl.createVertexArray(), vbo = gl.createBuffer();
gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
// pos, normal, bary, tex, texNormal, w0, w1 — locations match mesh.vert
[3, 3, 3, 3, 3, 4, 4].reduce((offset, size, loc) => {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, FLOATS_PER_VERTEX * 4, offset * 4);
  return offset + size;
}, 0);
let meshCount = 0, movingRes = 50;
let behindGlass = null;   // the scene without glass, for glass to refract

/**
 * Rebuild the melted mesh. While shapes move it is rebuilt every frame, at a
 * resolution that adapts to how fast this computer meshes; at rest it uses full detail.
 */
function remesh(moving = false) {
  const m = buildMesh(state.shapes, K, moving ? movingRes : 50);
  if (moving) movingRes = m.ms > 24 ? Math.max(30, movingRes - 4) : m.ms < 12 ? Math.min(50, movingRes + 2) : movingRes;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.DYNAMIC_DRAW);
  meshCount = m.count;
  dirty = moving;   // one more full-detail rebuild once movement stops
}

// ---------------------------------------------------------------- drawing

/** Uniforms shared by every program (a uniform a shader doesn't use is skipped). */
function setUniforms(P, f, pass) {
  const u = P.u, L = state.lights, set = (n, fn) => u[n] && fn(u[n]);
  const v3 = (n, v) => set(n, (l) => gl.uniform3fv(l, v));
  const f1 = (n, v) => set(n, (l) => gl.uniform1f(l, v));
  const i1 = (n, v) => set(n, (l) => gl.uniform1i(l, v));
  const color = (l) => linear(l.color).map((c) => c * l.intensity);
  gl.useProgram(P.program);
  for (const [n, m] of [['uView', f.view], ['uProjection', f.proj], ['uViewProj', f.viewProj], ['uInvViewProj', f.inv]]) set(n, (l) => gl.uniformMatrix4fv(l, false, m));
  v3('uCamPos', f.eye);
  f1('uTime', (performance.now() / 1000) % 1000);
  f1('uShin', state.shininess);
  v3('uAmbient', color(L.ambient));
  const el = (L.dir.el * Math.PI) / 180, az = (L.dir.az * Math.PI) / 180;
  v3('uDirDir', [-Math.cos(el) * Math.sin(az), -Math.sin(el), -Math.cos(el) * Math.cos(az)]);
  v3('uDirColor', color(L.dir));
  v3('uPtPos', L.point.pos); v3('uPtColor', color(L.point));
  v3('uSpotPos', L.spot.pos); v3('uSpotColor', color(L.spot));
  v3('uSpotDir', L.spot.target.map((c, i) => c - L.spot.pos[i]));
  const cone = (L.spot.angle * Math.PI) / 180;
  f1('uSpotOuter', Math.cos(cone)); f1('uSpotInner', Math.cos(cone * 0.65));

  const S = state.shapes;
  i1('uShapeCount', Math.min(8, S.length));
  set('uShapeTex', (l) => gl.uniform1iv(l, Int32Array.from({ length: 8 }, (_, i) => S[i]?.tex ?? 0)));
  set('uShapeTex2', (l) => gl.uniform1iv(l, Int32Array.from({ length: 8 }, (_, i) => S[i]?.tex2 ?? 0)));
  set('uShapeBlend', (l) => gl.uniform1fv(l, Float32Array.from({ length: 8 }, (_, i) => S[i]?.blend ?? 0)));
  set('uShapeSphere', (l) => gl.uniform4fv(l, S.slice(0, 8).flatMap((s) => [...s.pos, SHAPE_TYPES[s.type].bound * s.size * 0.85]).concat(Array(32 - Math.min(8, S.length) * 4).fill(0))));

  const fx = f.effect;
  if (fx.kind !== 'none') v3('uFxColor', linear(fx.color));
  if (fx.kind === 'lattice') f1('uFxValue', fx.only ? 1 : 0);
  if (fx.kind === 'shadow') f1('uFxValue', fx.threshold);

  i1('uRawOut', pass === 1 ? 1 : 0); i1('uSkipGlass', pass === 1 ? 1 : 0); i1('uHaveScene', pass === 2 ? 1 : 0);
  // the scene texture is bound only in pass 2 (reading it while drawing into it would be a feedback loop)
  const sceneTex = pass === 2 && behindGlass ? behindGlass.tex : null;

  const units = [['uTexMoss', gl.TEXTURE_2D, tex.moss], ['uTexRock', gl.TEXTURE_2D, tex.rock], ['uTexBricks', gl.TEXTURE_2D, tex.bricks],
    ['uTexUser', gl.TEXTURE_2D, tex.user], ['uEnv', gl.TEXTURE_CUBE_MAP, tex.env], ['uScene', gl.TEXTURE_2D, sceneTex], ['uStrands', gl.TEXTURE_2D, tex.strands]];
  units.forEach(([name, target, t], unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    i1(name, unit);
  });
}

/** pass 0: normal frame, 1: everything except glass (for glass to refract), 2: final frame with glass */
function drawScene(f, pass) {
  gl.viewport(0, 0, f.w, f.h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  setUniforms(programs.background, f, pass);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (!meshCount) return;
  // the melted shapes with the active program (Level 3: swapped with useProgram)
  setUniforms(programs[f.effect.kind], f, pass);
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, meshCount);

  // moss fuzz: 16 fur shells over the parts that belong to moss
  const moss = Array.from({ length: 8 }, (_, i) => { const s = state.shapes[i]; return s ? (s.tex === MOSS ? 1 - s.blend : 0) + (s.tex2 === MOSS ? s.blend : 0) : 0; });
  if (f.effect.kind === 'none' && moss.some((m) => m > 0)) {
    const P = programs.fur;
    setUniforms(P, f, pass);
    gl.uniform4fv(P.u.uMoss0, moss.slice(0, 4));
    gl.uniform4fv(P.u.uMoss1, moss.slice(4));
    for (let i = 1; i <= 16; i++) {
      gl.uniform1f(P.u.uShell, i / 16);
      gl.drawArrays(gl.TRIANGLES, 0, meshCount);
    }
  }
  // the point and spot lights as glowing dots
  if (pass !== 1 && !installation.active) {
    const P = programs.marker;
    setUniforms(P, f, pass);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const l of [state.lights.point, state.lights.spot]) {
      gl.uniform3fv(P.u.uPos, l.pos);
      gl.uniform3fv(P.u.uColor, linear(l.color).map((c) => c ** (1 / 2.2)));
      gl.uniform1f(P.u.uSize, 260 * devicePixelRatio);
      gl.drawArrays(gl.POINTS, 0, 1);
    }
    gl.disable(gl.BLEND);
  }
}

/** Build this frame's matrices and effect, then draw. Glass first needs the scene behind it. */
function frame(w, h) {
  const { view, proj, viewProj, inv } = matrices(w / h);
  const effect = installation.active ? installation.update() : state.effect === 'none' ? { kind: 'none' } : state[state.effect];
  const f = { view, proj, viewProj, inv, eye: camPos(), w, h, effect };
  const glass = state.shapes.some((s) => s.tex === GLASS || (s.tex2 === GLASS && s.blend > 0));
  if (glass) {   // pass 1: draw everything except glass into an HDR texture
    if (behindGlass?.w !== w || behindGlass?.h !== h) { behindGlass?.free(); behindGlass = createTarget(gl, w, h, !!gl.getExtension('EXT_color_buffer_float')); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, behindGlass.fbo);
    drawScene(f, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  drawScene(f, glass ? 2 : 0);   // pass 2: the real frame; glass samples that texture
}

// ---------------------------------------------------------------- input

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const hit = e.button === 0 && !installation.active ? pick(e) : -1;   // during the installation, drags only orbit
  if (hit >= 0) {
    select(hit);
    const p = state.shapes[hit].pos, q = planePoint(e, p);
    drag = { kind: 'shape', index: hit, offset: [p[0] - q[0], p[1] - q[1], p[2] - q[2]] };
  } else drag = { kind: e.button === 2 || e.shiftKey ? 'pan' : 'orbit', moved: false };
});
canvas.addEventListener('pointermove', (e) => {
  const c = state.camera;
  if (installation.active) {   // the Earth show: the mouse is the sun and a magnet
    const r = canvas.getBoundingClientRect();
    const { ro, rd } = ray(e);
    installation.aim((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height, ro, rd);
  }
  if (!drag) { canvas.style.cursor = installation.active ? 'crosshair' : pick(e) >= 0 ? 'grab' : 'default'; return; }
  switch (drag.kind) {
    case 'orbit':
      c.az -= e.movementX * 0.008;
      c.el = Math.min(1.45, Math.max(-0.15, c.el + e.movementY * 0.008));
      drag.moved ||= Math.abs(e.movementX) + Math.abs(e.movementY) > 3;
      break;
    case 'pan': {
      const eye = camPos(), f = c.target.map((t, i) => t - eye[i]), r = [-f[2], 0, f[0]], rl = Math.hypot(r[0], r[2]), fl = Math.hypot(f[0], f[1], f[2]);
      const s = c.dist * 0.0015, up = [-(f[1] * r[2]) / fl / rl, (f[0] * r[2] - f[2] * r[0]) / fl / rl, (f[1] * r[0]) / fl / rl];
      c.target = c.target.map((t, i) => t - (r[i] / rl) * e.movementX * s + up[i] * e.movementY * s);
      drag.moved = true;
      break;
    }
    case 'shape': {
      const s = state.shapes[drag.index], p = planePoint(e, s.pos);
      s.pos = [p[0] + drag.offset[0], Math.max(p[1] + drag.offset[1], FLOOR_Y - 0.2), p[2] + drag.offset[2]];
      canvas.style.cursor = 'grabbing';
      remesh(true);
    }
  }
});
canvas.addEventListener('pointerup', () => {
  if (drag?.kind === 'orbit' && !drag.moved && !installation.active) select(-1);   // a click on empty space deselects
  drag = null;
});
canvas.addEventListener('pointerleave', () => installation.release());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); state.camera.dist = Math.min(30, Math.max(3, state.camera.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === 'Escape') { if (installation.active) { installation.stop(); dirty = true; app.onSelect(); } else select(-1); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected >= 0) app.remove();
  else if (e.key === 'd' && state.selected >= 0) app.duplicate();
});

// ---------------------------------------------------------------- start

defaultScene();
buildUI(app);
document.getElementById('loading')?.remove();
const hud = document.getElementById('hud'), hint = document.querySelector('.hint-line'), hintText = hint.textContent;
requestAnimationFrame(function render() {
  const dpr = devicePixelRatio, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  if (installation.active || (dirty && drag?.kind !== 'shape')) remesh(installation.active);
  frame(w, h);
  hud.textContent = installation.active ? `${installation.scene.name} · bar ${Math.floor(installation.beat / 4) + 1}` : '';
  document.body.classList.toggle('installation', installation.active);
  hint.textContent = installation.active ? 'Move the mouse over the planet to push the land away. The sun follows the mouse.' : hintText;
  requestAnimationFrame(render);
});
