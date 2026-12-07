// ui.js — the sidebar (shapes, materials, the selected shape) and the level panels.

/** Create an element: h('button', { class: 'x', onclick }, ...children). */
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}
const $ = (id) => document.getElementById(id);
const row = (label, ...kids) => h('label', { class: 'row' }, h('span', { class: 'lbl' }, label), ...kids);

function slider(label, value, min, max, step, set) {
  const out = h('span', { class: 'val' }, value.toFixed(step < 1 ? 2 : 0));
  const input = h('input', { type: 'range', min, max, step, value });
  input.oninput = () => { out.textContent = (+input.value).toFixed(step < 1 ? 2 : 0); set(+input.value); };
  return row(label, input, out);
}
function color(label, value, set) {
  const input = h('input', { type: 'color', value });
  input.oninput = () => set(input.value);
  return row(label, input);
}
function check(label, value, set) {
  const input = h('input', { type: 'checkbox' });
  input.checked = value;
  input.onchange = () => set(input.checked);
  return h('label', { class: 'row check' }, input, h('span', {}, label));
}

function select(label, options, value, set) {
  const s = h('select', {}, ...options.map(([v, name]) => h('option', { value: v }, name)));
  s.value = String(value);
  s.onchange = () => set(+s.value);
  return row(label, s);
}

const TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>';

export function buildUI(app) {
  const { state, installation, TEXTURES, SHAPE_TYPES } = app;
  const UPLOAD = 6;
  let current = 2, hasImage = false;

  // ---- shapes and materials: rendered previews; clicking a material applies it to the selected shape
  $('shapes').append(...SHAPE_TYPES.map((t, i) => h('button', { class: 'tile', title: `Add a ${t.name.toLowerCase()}`, onclick: () => app.addShape(i, current) },
    h('img', { alt: t.name, src: app.thumbs.shapes[i] }))));
  const upload = h('input', { type: 'file', accept: 'image/*', hidden: '' });
  const tiles = TEXTURES.map((name, i) => h('button', {
    class: i === UPLOAD ? 'tile upload' : 'tile', title: i === UPLOAD ? 'Upload an image to use as a texture' : name,
    onclick: () => {
      if (i === UPLOAD && !hasImage) return upload.click();
      current = i;
      tiles.forEach((t, j) => t.classList.toggle('active', j === i));
      const s = state.shapes[state.selected];
      if (s) { s.tex = i; refresh(); }
    },
  }, i === UPLOAD ? h('span', { class: 'plus' }, '+') : h('img', { alt: name, src: app.thumbs.textures[i] })));
  tiles[current].classList.add('active');
  $('materials').append(...tiles.slice(1), upload);   // Clay (0) is only the base for the shape previews
  upload.onchange = async () => {
    const file = upload.files?.[0];
    if (!file) return;
    tiles[UPLOAD].replaceChildren(h('img', { alt: 'Your image', src: await app.setUserImage(file) }));
    hasImage = true;
    tiles[UPLOAD].click();
  };

  // ---- the selected shape, and Duplicate / Delete at the bottom of the sidebar
  const sel = $('selection'), actions = $('actions');
  actions.append(h('button', { title: 'Duplicate (D)', onclick: app.duplicate }, 'Duplicate'),
    h('button', { class: 'delete', title: 'Delete (Delete key)', onclick: app.remove, html: `${TRASH}<span>Delete</span>` }));
  $('scene').append(h('button', { class: 'ghost', title: 'Reset the shapes and the camera', onclick: app.reset }, 'Reset'), h('button', { class: 'ghost', onclick: app.clear }, 'Clear'));
  function refresh() {
    const s = state.shapes[state.selected];
    actions.hidden = !s;
    if (!s) return sel.replaceChildren(h('p', { class: 'hint' }, 'Nothing selected. Click a shape on the stage.'));

    const names = TEXTURES.map((n, i) => [i, n]).filter(([i]) => i > 0 && (i !== UPLOAD || hasImage));
    sel.replaceChildren(
      select('Texture A', names, s.tex, (v) => (s.tex = v)),
      select('Texture B', names, s.tex2, (v) => (s.tex2 = v)),
      slider('Blend A → B', s.blend, 0, 1, 0.01, (v) => (s.blend = v)),
      slider('Size', s.size, 0.4, 1.8, 0.01, (v) => { s.size = v; app.markDirty(); }),
    );
  }

  // ---- level panels over the stage: Light (1-2), Effects (3), Installation (4); a second click closes
  const panel = $('panel'), tabs = [...document.querySelectorAll('#modes button')];

  let mode = null;

  let light = 'dir';
  const title = (name, level) => h('div', { class: 'ptitle' }, name, h('span', {}, level));
  const chips = (items, cls = 'chips') =>
    h('div', { class: cls }, ...items.map(([name, on, click]) => h('button', { class: on ? 'active' : '', onclick: () => { click(); render(); } }, name)));

  function render() {
    tabs.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    panel.hidden = !mode;
    const L = state.lights;
    switch (mode) {
      case 'light': {
        const l = L[light];
        const names = [['dir', 'Key'], ['point', 'Point'], ['spot', 'Spot'], ['ambient', 'Ambient']];
        panel.replaceChildren(title('Light', 'Levels 1–2'), chips(names.map(([k, n]) => [n, k === light, () => (light = k)]), 'seg'),
          color('Color', l.color, (v) => (l.color = v)),
          slider('Intensity', l.intensity, 0, { dir: 3, point: 15, spot: 30, ambient: 3 }[light], 0.01, (v) => (l.intensity = v)));
        if (light === 'dir') panel.append(slider('Direction°', L.dir.az, -180, 180, 1, (v) => (L.dir.az = v)), slider('Height°', L.dir.el, -10, 90, 1, (v) => (L.dir.el = v)));
        if (light === 'point' || light === 'spot') { const p = L[light].pos; panel.append(...['x', 'y', 'z'].map((a, j) => slider(`Position ${a}`, p[j], -6, 6, 0.05, (v) => (p[j] = v)))); }
        if (light === 'spot') panel.append(slider('Cone°', L.spot.angle, 3, 60, 1, (v) => (L.spot.angle = v)));
        panel.append(h('div', { class: 'sub' }, 'Material'), slider('Shininess', state.shininess, 0.05, 4, 0.01, (v) => (state.shininess = v)));
        break;
      }
      case 'effects': {
        const kinds = [['none', 'None'], ['lattice', 'Barycentric Lattice'], ['shadow', 'Shadow Color']];
        panel.replaceChildren(title('Effects', 'Level 3'), chips(kinds.map(([k, n]) => [n, state.effect === k, () => (state.effect = k)])));
        const { lattice: lat, shadow } = state;
        if (state.effect === 'lattice') panel.append(
          h('p', { class: 'hint' }, 'Each triangle corner carries a barycentric coordinate. Fragments where one coordinate is near zero lie on a triangle edge and are drawn as the lattice.'),
          color('Lattice color', lat.color, (v) => (lat.color = v)), check('Lattice only (hide textures)', lat.only, (v) => (lat.only = v)));
        if (state.effect === 'shadow') panel.append(
          h('p', { class: 'hint' }, 'Lights the scene normally, then draws every fragment darker than the threshold in your chosen color.'),
          color('Shadow color', shadow.color, (v) => (shadow.color = v)), slider('Darkness threshold', shadow.threshold, 0.01, 0.8, 0.01, (v) => (shadow.threshold = v)));
        break;
      }
      case 'installation':
        panel.replaceChildren(title('Installation', 'Level 4'),
          h('button', { class: installation.active ? 'primary on' : 'primary', onclick: () => { if (installation.active) installation.stop(); else installation.start(); app.markDirty(); refresh(); render(); } },
            installation.active ? 'Stop' : 'Start the installation'),
          h('p', { class: 'hint' }, 'The Earth show: a small glass planet with drifting moss continents. Move the mouse over it: the land slides away like a magnet, and the sun follows. Esc stops.'));
    }
  }
  tabs.forEach((b) => (b.onclick = () => { const m = b.dataset.mode; mode = mode === m ? null : m; render(); }));
  app.onSelect = () => { refresh(); if (mode === 'installation') render(); };
  refresh();
}
