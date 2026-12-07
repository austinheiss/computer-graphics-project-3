#version 300 es
// Draws a light's position as a glowing point sprite
uniform mat4 uView, uProjection;
uniform vec3 uPos;
uniform float uSize;
void main() {
  vec4 v = uView * vec4(uPos, 1.0);
  gl_Position = uProjection * v;
  gl_PointSize = uSize / max(-v.z, 0.5);
}
