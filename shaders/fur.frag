#version 300 es
precision highp float;
#include "shading.glsl"
// fur.frag — one moss shell. Each texel of the strand texture is one strand with a
// random height; it shows on this shell only if it is taller, so strands taper to points.
in vec3 vWorld, vNormal, vTex, vTexNormal;
in float vMoss;
out vec4 outColor;
uniform sampler2D uTexMoss, uStrands;
uniform float uShell;
void main() {
  if (vMoss < 0.35) discard;
  vec3 n = abs(vTexNormal);   // dominant axis only: strands must stay crisp
  vec2 uv = n.x > n.y && n.x > n.z ? vTex.yz : n.y > n.z ? vTex.zx : vTex.xy;
  vec4 st = texture(uStrands, uv * 3.2);
  if (st.r < mix(0.2, 1.0, uShell) + (1.0 - vMoss) * 0.5) discard;
  vec3 albedo = toLinear(texture(uTexMoss, uv * 0.55).rgb) * mix(0.45, 1.35, uShell) * (0.8 + 0.4 * st.g)  // dark roots, bright tips
              + vec3(0.05, 0.12, 0.01) * uShell * uShell * st.b;
  vec3 N = normalize(vNormal), V = normalize(uCamPos - vWorld), diff, spec;
  lightScene(vWorld, N, V, 10.0, diff, spec);
  float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  vec3 col = albedo * (uAmbient + diff * 0.8 + 0.2 * length(diff))   // soft wrap-around light
           + albedo * rim * 0.6 * uShell * (uAmbient + diff) + spec * 0.04;
  outColor = vec4(finish(col), 1.0);
}
