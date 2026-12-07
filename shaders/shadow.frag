#version 300 es
precision highp float;
#include "shading.glsl"
#include "surface.glsl"
// shadow.frag — Level 3 "Shadow Color": lit normally, then every fragment darker
// than the threshold is drawn in the user's color.
uniform vec3 uFxColor;
uniform float uFxValue;   // darkness threshold
void main() {
  vec3 col = shade();
  float dark = 1.0 - smoothstep(uFxValue * 0.5, uFxValue, luma(col));
  outColor = vec4(finish(mix(col, uFxColor * 1.2, dark)), 1.0);
}
