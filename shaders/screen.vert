#version 300 es
// Full-screen triangle from gl_VertexID (no buffers). Shared by the sky and the floor.
out vec2 vNdc;
void main() {
  vNdc = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.9999, 1.0);
}
