// installation.js — Level 4: the Earth show, on a silent beat clock (120 BPM). The shapes become
// a small planet: a glass ocean with moss continents and rocks melted onto it.
// The planet turns on its tilted axis, and the pieces also drift around it and wander
// north and south on slow sine waves. The mouse is a magnet: land and rock near the cursor slide away from it across
// the surface, then drift back home when it leaves. The mouse also places the sun, so
// day and night follow it (while the mouse is off the canvas, the sun circles on its own).

const GLASS = 1, MOSS = 3, ROCK = 4;
const DAY_BEATS = 32;          // one full day and night when the sun circles on its own
const TILT = 0.4;              // axial tilt, radians
const SPIN = 0.12;             // the whole planet turns on its axis (radians per beat, ~26 s a turn)
const R = 1.9;                 // radius the mouse ray is tested against
const REACH = Math.cos(1.0);   // the magnet acts within 1 radian of the cursor
const PUSH = 3, PULL = 1.2;    // magnet strength and the pull back home (per beat)

// The planet's pieces: shape type, texture, size, height above the center, latitude,
// longitude and drift speed (radians per beat). Rocks sit mostly sunk, their centers
// just above the glass surface. The renderer textures at most eight shapes, so pieces
// past the 8th share the texture slot of the first piece with the same texture.
const OCEAN = { type: 0, tex: GLASS, size: 1.7 };   // the glass orb, made by Claude (Claude Code)
const ROCK_COUNT = 3, MOSS_COUNT = 10;
/** Spread n points evenly over the sphere (golden-angle spiral); returns [lat, lon]. */
const spiral = (i, n, turn) => [Math.asin(1 - (2 * (i + 0.5)) / n) * 0.85, i * 2.39996 + turn];
const PIECES = [
  ...Array.from({ length: ROCK_COUNT }, (_, i) => [5, ROCK, 0.42 + 0.06 * Math.sin(i * 1.9), OCEAN.size + 0.15, ...spiral(i, ROCK_COUNT, 1.2), 0.045 + 0.01 * (i % 2)]),
  ...Array.from({ length: MOSS_COUNT }, (_, i) => [i % 4 === 2 ? 3 : 0, MOSS, 0.46 + 0.06 * Math.sin(i * 2.3), 1.5, ...spiral(i, MOSS_COUNT, 0), 0.04 + 0.01 * (i % 3)]),
];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((c) => c / l); };
const fromLatLon = (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
const tilt = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
const spin = (v, a) => [v[0] * Math.cos(a) - v[2] * Math.sin(a), v[1], v[0] * Math.sin(a) + v[2] * Math.cos(a)];

export class Installation {
  active = false;
  beat = 0;
  scene = { name: 'Earth' };
  sun = null;       // the mouse position on the canvas, -1..1, while it is over it
  ray = null;       // the mouse ray, while the mouse is over the canvas
  dirs = [];        // each piece's current direction from the center (untilted)
  center = [0, 0, 0];   // the planet floats here; the camera looks straight at it
  #saved = '';
  #start = 0;

  constructor(state) { this.state = state; }

  start() {
    const st = this.state;
    this.#saved = JSON.stringify({ shapes: st.shapes, lights: st.lights, selected: st.selected, target: st.camera.target });
    const [tx, ty, tz] = st.camera.target;
    this.center = [tx, ty + 1.0, tz];   // high enough to clear the floor
    st.camera.target = [...this.center];   // so the planet sits in the middle of the view
    const all = [[OCEAN.type, OCEAN.tex, OCEAN.size], ...PIECES];
    st.shapes = all.map(([type, tex, size], i) => ({ type, tex, size, pos: [0, 0, 0], rot: [0, 0, 0], tex2: 0, blend: 0,
      slot: i < 8 ? i : all.findIndex((p) => p[1] === tex) }));
    this.dirs = PIECES.map(([, , , , lat, lon]) => fromLatLon(lat, lon));
    st.selected = -1;
    this.sun = this.ray = null;
    this.beat = 0;
    this.#start = performance.now();
    this.active = true;
  }

  stop() {
    if (!this.active) return;
    const { target, ...saved } = JSON.parse(this.#saved);
    Object.assign(this.state, saved);
    this.state.camera.target = target;
    this.active = false;
  }

  /** Mouse moved over the canvas: x, y in -1..1 (up is +y) and the camera ray. */
  aim(x, y, ro, rd) { this.sun = [x, y]; this.ray = { ro, rd }; }

  /** Mouse left the canvas: the magnet lets go and the sun circles on its own again. */
  release() { this.ray = this.sun = null; }

  /** Where the mouse ray meets the planet, in the planet's own (untilted, unspun) frame, or null. */
  cursor(c, turn) {
    if (!this.ray) return null;
    const { ro, rd } = this.ray, o = [ro[0] - c[0], ro[1] - c[1], ro[2] - c[2]];
    const b = dot(o, rd), disc = b * b - (dot(o, o) - R * R);
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return spin(tilt(unit(o.map((oi, i) => oi + rd[i] * t)), -TILT), -turn);
  }

  /** Advance the show; returns the effect program for this frame. */
  update() {
    const st = this.state, L = st.lights;
    const last = this.beat, beat = (this.beat = ((performance.now() - this.#start) / 1000) * 2);   // 120 BPM
    const dt = Math.min(0.5, Math.max(0, beat - last));
    const c = this.center, turn = beat * SPIN, h = this.cursor(c, turn);

    Object.assign(st.shapes[0], { pos: c, rot: [0, -turn, TILT] });
    PIECES.forEach(([, , , r, lat0, lon0, speed], i) => {
      const home = fromLatLon(lat0 + 0.2 * Math.sin(beat * 0.15 + i * 1.7), lon0 + beat * speed);
      let p = this.dirs[i].map((pi, j) => pi + (home[j] - pi) * Math.min(1, PULL * dt));   // drift back home
      const k = h ? dot(p, h) : -1;
      if (k > REACH) {   // magnet: slide away from the cursor along the surface
        let away = p.map((pi, j) => pi - h[j] * k);
        if (Math.hypot(...away) < 1e-3) away = [h[1], -h[0], 0];
        const f = (PUSH * dt * (k - REACH)) / (1 - REACH);
        p = p.map((pi, j) => pi + unit(away)[j] * f);
      }
      p = this.dirs[i] = unit(p);
      const w = tilt(spin(p, turn), TILT), s = st.shapes[i + 1];
      s.pos = [c[0] + w[0] * r, c[1] + w[1] * r, c[2] + w[2] * r];
      s.rot = [0, -Math.atan2(p[2], p[0]) - turn, TILT];
    });

    // sun: follows the mouse (left/right swings it around the planet as seen from the
    // camera, up/down raises it), or circles on its own; warm by day, faint cool night
    const az = this.sun ? st.camera.az + this.sun[0] * Math.PI * 0.9 : ((beat % DAY_BEATS) / DAY_BEATS) * Math.PI * 2 - Math.PI / 2;
    const el = this.sun ? Math.max(-0.4, Math.min(1.3, this.sun[1] * 1.3)) : 0.35;
    Object.assign(L.dir, { color: '#fff1dc', intensity: 1.8, az: (az * 180) / Math.PI, el: (el * 180) / Math.PI });
    Object.assign(L.ambient, { color: '#20262c', intensity: 0.35 });
    L.point.intensity = 0;
    L.spot.intensity = 0;
    return { kind: 'none' };
  }
}
