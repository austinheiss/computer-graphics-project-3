#version 300 es
precision highp float;
#include "shading.glsl"
#include "surface.glsl"
// standard.frag — Levels 1-2: Blinn-Phong lights, textures, texture blending, reflections.
void main() {
  outColor = vec4(finish(shade()), 1.0);
}
