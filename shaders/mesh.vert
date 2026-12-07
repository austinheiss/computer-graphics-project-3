#version 300 es
// mesh.vert — the melted mesh; shared by the standard shader and the Level 3 effects.
// Attribute locations match ATTRIBS in main.js.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aBary;       // (1,0,0)/(0,1,0)/(0,0,1) per triangle corner
layout(location = 3) in vec3 aTex;        // shape-local position, for texturing
layout(location = 4) in vec3 aTexNormal;  // normal in the same shape-local frame
layout(location = 5) in vec4 aW0;         // custom attribute: how much the vertex belongs to shapes 0-3
layout(location = 6) in vec4 aW1;         // ... and to shapes 4-7
uniform mat4 uView, uProjection;
out vec3 vWorld, vNormal, vBary, vTex, vTexNormal;
out vec4 vW0, vW1;
void main() {
  vWorld = aPosition; vNormal = aNormal; vBary = aBary; vTex = aTex; vTexNormal = aTexNormal; vW0 = aW0; vW1 = aW1;
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}
