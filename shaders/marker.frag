#version 300 es
precision highp float;
uniform vec3 uColor;
out vec4 outColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(0.35, 0.2, d);
  outColor = vec4(mix(uColor, vec3(1.0), core), max(core, smoothstep(1.0, 0.0, d) * 0.6));
}
