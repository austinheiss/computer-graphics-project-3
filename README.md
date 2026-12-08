# computer-graphics-project-3 (Project 3 — Graphics-BLINK)

**Austin Heiss** · WebGL2 + GLSL in plain JavaScript, no graphics frameworks (gl-matrix is used only for matrix math).

- Live app: https://computer-graphics-project-3.vercel.app
- Source code: https://github.com/austinheiss/computer-graphics-project-3

![The app: shape and material tiles on the left, melted glass, steel, moss and rock shapes on the stage](screenshots/overview.jpg)

| Melting shapes together | Spot light (Levels 1–2) |
|---|---|
| ![A glass sphere dragged into a steel box, melting together](screenshots/drag-melted.jpg) | ![A wide spot light lighting the shapes and floor](screenshots/light-spot.jpg) |
| **Barycentric lattice (Level 3)** | **Earth installation (Level 4)** |
| ![The generated triangle mesh drawn as a lattice](screenshots/effect-lattice-only.jpg) | ![The glass planet with moss and rock, pushed by the mouse](screenshots/installation-magnet.jpg) |

Rounded shapes made of liquid glass, stainless steel, moss and rock. Drag one into another and they melt
together: the surfaces merge smoothly and their textures blend across the seam. Built on the course
Project 3 starter code (`js/helpers.js`, `lib/gl-matrix-min.js`, shaders loaded from files at runtime).

## Run it

The page loads shader files with `fetch`, so it needs a local web server (same as the starter):

```sh
python3 -m http.server 8000      # then open http://localhost:8000
```

## Controls

| Input | Action |
|---|---|
| Click a shape | Add it (max 8) |
| Click a material | Apply it to the selected shape |
| Drag a shape | Move it; it melts into anything it touches |
| Drag empty space · right-drag · wheel | Orbit · pan · zoom |
| Delete · D · Esc | Delete · duplicate · deselect (or stop the installation) |

## How it works

| File | What it does |
|---|---|
| `js/sdf.js` | Signed distance functions for 6 rounded shapes, smooth-minimum union, Surface Nets mesher, ray picking |
| `js/textures.js` | Moss strands for the fur, and the environment cube map (generated at load, half-float HDR) |
| `models/` | `bricks.png` (starter), `moss.png` and `rock.png` (RGB color, A bump height), `thumbs/` sidebar pictures |
| `js/main.js` | Scene state, mesh rebuilding, rendering passes, input |
| `js/ui.js` | Sidebar and the level panels |
| `js/installation.js` | Level 4 Earth show: a glass ocean with moss continents and half-sunk rocks drifting on a tilted sphere; the mouse pushes the land away like a magnet and places the sun (day/night) |
| `js/helpers.js` | Shader loading (with `#include`), textures, framebuffers |
| `shaders/shading.glsl` | Blinn-Phong with ambient, directional, point and spot lights; environment; tone mapping |
| `shaders/surface.glsl` | Materials (glass, steel, moss, rock, bricks, user image), triplanar mapping, bump mapping, per-shape blending |
| `shaders/standard.frag` | Levels 1–2 |
| `shaders/lattice.frag`, `shadow.frag` | Level 3: each is its own program, swapped with `useProgram`. The lattice reads the barycentric vertex attribute |
| `shaders/fur.*` | Moss fuzz: 16 shells pushed out along the normal; a random strand height per texel decides what survives on each shell |
| `shaders/background.frag` | Environment and stage floor (ray-cast per pixel, lit by the same lights, with contact shadows) |
| `shaders/marker.*` | Point and spot light markers |

Glass uses two passes: the scene without glass is rendered to an HDR texture, then glass samples it at a
screen position bent by its normal (screen-space refraction), with red/green/blue bent by different amounts
(dispersion) plus a thin-film rainbow at grazing angles.

Vertex layout (one interleaved buffer, 23 floats per vertex): position, normal, barycentric corner,
shape-local position and normal (for texturing), and 8 shape-ownership weights (custom attributes).

Plain JavaScript modules; there is no build step.

## Credits

- Course starter code (helpers, layout): course instructor, CS Computer Graphics.
- Brick texture: University of Utah CS 4600 (Cem Yuksel).
- gl-matrix 3.4.3: Brandon Jones and Colin MacKenzie IV, MIT license.
- Smooth minimum and SDF formulas after Inigo Quilez; tangent-free bump mapping after Morten Mikkelsen (2010).
- Moss/rock textures (made with a noise generator by this project, saved as PNG) and the environment map (generated in code).
- AI disclosure: built with help from Claude Code.
