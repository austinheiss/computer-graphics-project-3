#version 300 es
precision highp float;
#include "shading.glsl"
#include "surface.glsl"
// lattice.frag — Level 3 "Barycentric Lattice": every triangle corner carries a
// barycentric coordinate; where one is near zero the fragment lies on an edge.
uniform vec3 uFxColor;
uniform float uFxValue;   // 1 = lattice only: hide textures, plain contrasting surface
void main() {
  vec3 col = shade();
  vec3 a = smoothstep(vec3(0.0), fwidth(vBary) * 0.5, vBary);
  float edge = 1.0 - min(min(a.x, a.y), a.z);
  if (uFxValue > 0.5) {
    float light = 0.35 + 0.65 * max(dot(normalize(vNormal), normalize(vec3(0.3, 1.0, 0.5))), 0.0);
    col = (luma(uFxColor) > 0.25 ? vec3(0.015) : vec3(0.75)) * light;
  }
  outColor = vec4(finish(mix(col, uFxColor * 1.4, edge * 0.9)), 1.0);
}
