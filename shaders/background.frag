#version 300 es
precision highp float;
#include "shading.glsl"
// background.frag — the environment and a dark stage floor, ray-cast per pixel: the
// floor is lit by the same lights (so the spot cone shows) and has soft contact shadows.
in vec2 vNdc;
out vec4 outColor;
uniform mat4 uInvViewProj, uViewProj;
uniform int uShapeCount;
uniform vec4 uShapeSphere[8];   // xyz center, w radius
const float FLOOR_Y = -1.3;
void main() {
  vec4 w = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(w.xyz / w.w - uCamPos);
  vec3 bg = env(dir) * 0.32;
  float t = (FLOOR_Y - uCamPos.y) / dir.y;
  if (dir.y >= 0.0 || t > 60.0) { outColor = vec4(finish(bg), 1.0); gl_FragDepth = 0.9999; return; }
  vec3 P = uCamPos + dir * t, N = vec3(0.0, 1.0, 0.0), V = -dir;
  vec2 g = P.xz * 0.75, fw = fwidth(g);
  vec2 lines = smoothstep(vec2(0.5) - fw * 1.5, vec2(0.5), abs(fract(g) - 0.5));
  vec3 albedo = vec3(0.07, 0.07, 0.072) + max(lines.x, lines.y) * vec3(0.06, 0.06, 0.065);
  float occ = 1.0;
  for (int i = 0; i < 8 && i < uShapeCount; i++) {
    vec4 s = uShapeSphere[i];
    float h = max(s.y - P.y, 0.0), d = length(P.xz - s.xz), spread = s.w * 1.1 + h * 0.4;
    occ *= 1.0 - 0.8 * exp(-d * d / (spread * spread)) * clamp(1.6 - (h - s.w) / 2.5, 0.0, 1.0);
  }
  vec3 diff, spec;
  lightScene(P, N, V, 40.0, diff, spec);
  float F = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
  vec3 col = (albedo * (uAmbient + diff) + spec * 0.2 + env(reflect(-V, N)) * F * 0.25) * occ;
  outColor = vec4(finish(mix(bg, col, 1.0 - smoothstep(9.0, 16.0, length(P.xz)))), 1.0);
  vec4 clip = uViewProj * vec4(P, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;   // so shapes are depth-tested against the floor
}
