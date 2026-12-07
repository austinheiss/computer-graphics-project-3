// shading.glsl — shared by every fragment shader (pasted in by #include):
// Blinn-Phong with ambient, directional, point and spot lights, the HDR
// environment, tone mapping, and helpers.

uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uAmbient;
uniform vec3 uDirDir, uDirColor;                 // direction the light travels
uniform vec3 uPtPos, uPtColor;
uniform vec3 uSpotPos, uSpotDir, uSpotColor;
uniform float uSpotInner, uSpotOuter;            // cos of the cone angles
uniform float uShin;                             // shininess multiplier (UI)
uniform samplerCube uEnv;
uniform bool uRawOut;                            // scene-behind-glass pass: keep linear HDR

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }

// Environment radiance (stored as rgb * a * 8)
vec3 envDecode(vec4 e) { return e.rgb * e.a * 8.0; }
vec3 env(vec3 d) { return envDecode(texture(uEnv, d)); }

void addLight(vec3 N, vec3 V, vec3 L, vec3 c, float shin, inout vec3 diff, inout vec3 spec) {
  float ndl = max(dot(N, L), 0.0);
  diff += c * ndl;
  if (ndl > 0.0) spec += c * pow(max(dot(N, normalize(L + V)), 0.0), shin);   // Blinn: half vector
}
void lightScene(vec3 P, vec3 N, vec3 V, float shin, out vec3 diff, out vec3 spec) {
  diff = vec3(0.0); spec = vec3(0.0);
  addLight(N, V, normalize(-uDirDir), uDirColor, shin, diff, spec);
  vec3 d = uPtPos - P;
  addLight(N, V, normalize(d), uPtColor / (1.0 + dot(d, d) / 12.25), shin, diff, spec);
  d = uSpotPos - P;
  vec3 L = normalize(d);
  float cone = smoothstep(uSpotOuter, uSpotInner, dot(-L, normalize(uSpotDir)));
  addLight(N, V, L, uSpotColor * cone / (1.0 + 0.015 * dot(d, d)), shin, diff, spec);
}

// Filmic tone mapping (ACES fit) + gamma
vec3 finish(vec3 c) {
  if (uRawOut) return c;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(1.0 / 2.2));
}
