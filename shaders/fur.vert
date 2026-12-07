#version 300 es
// fur.vert — moss fuzz with "shells": the mesh is drawn again several times, each copy
// pushed a bit further out along the normal, only where the surface belongs to moss.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 3) in vec3 aTex;
layout(location = 4) in vec3 aTexNormal;
layout(location = 5) in vec4 aW0;
layout(location = 6) in vec4 aW1;
uniform mat4 uView, uProjection;
uniform float uShell;                  // 0 = surface ... 1 = fiber tips
uniform vec4 uMoss0, uMoss1;           // how mossy each shape is (0..1)
out vec3 vWorld, vNormal, vTex, vTexNormal;
out float vMoss;
void main() {
  vMoss = dot(aW0, uMoss0) + dot(aW1, uMoss1);
  float h = 0.09 * uShell * vMoss;
  vWorld = aPosition + aNormal * h - vec3(0.0, h * uShell * 0.25, 0.0);   // fibers droop a little
  vNormal = aNormal;
  vTex = aTex + aTexNormal * h;        // strands stay straight through the shells
  vTexNormal = aTexNormal;
  gl_Position = uProjection * uView * vec4(vWorld, 1.0);
}
