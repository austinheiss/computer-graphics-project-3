// surface.glsl — the materials of the melted mesh: liquid glass, stainless steel,
// moss, rock, bricks and a user image (0 = plain clay, used for the shape previews).
// Each vertex knows how much it belongs to each shape (vW0/vW1), so where shapes
// melt together their materials blend.

in vec3 vWorld, vNormal, vBary, vTex, vTexNormal;   // vTex: shape-local position
in vec4 vW0, vW1;
out vec4 outColor;

uniform sampler2D uTexMoss, uTexRock, uTexBricks, uTexUser, uScene;
uniform int uShapeCount;
uniform int uShapeTex[8], uShapeTex2[8];   // texture A and B of each shape
uniform float uShapeBlend[8];              // 0 = all A, 1 = all B
uniform bool uSkipGlass;                   // pass 1: leave glass out of the scene texture
uniform bool uHaveScene;                   // pass 2: glass refracts the scene texture
uniform mat4 uView;

struct Mat { vec3 albedo; float ks, shin, metal, glass, height, hx, hy; };

// Triplanar mapping: project along x, y and z and blend by the normal (no UVs needed)
vec4 tri(sampler2D t, vec3 p, vec3 n, vec3 dx, vec3 dy, float s) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  p *= s; dx *= s; dy *= s;
  return textureGrad(t, p.yz, dx.yz, dy.yz) * w.x + textureGrad(t, p.zx, dx.zx, dy.zx) * w.y + textureGrad(t, p.xy, dx.xy, dy.xy) * w.z;
}

float heightAt(int id, vec3 T, vec3 N, vec3 dx, vec3 dy) {
  if (id == 1) {                       // gentle liquid ripples
    vec3 p = T * 1.2 + vec3(0.0, uTime * 0.3, uTime * 0.2);
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
    return s * 0.12;
  }
  if (id == 2) {                       // brushed grain, faded out when a pixel spans several lines
    float aa = 1.0 - smoothstep(0.004, 0.012, max(length(dx), length(dy)));
    return (vnoise(vec3(T.y * 140.0, T.xz * 3.0)) * 0.02 + vnoise(vec3(T.y * 50.0, T.xz * 1.5)) * 0.015) * aa;
  }
  if (id == 3) return tri(uTexMoss, T, N, dx, dy, 0.55).a * 1.2;
  if (id == 4) return tri(uTexRock, T, N, dx, dy, 0.7).a * 1.6;
  if (id == 5) return luma(tri(uTexBricks, T, N, dx, dy, 0.3).rgb) * 0.8;
  if (id == 6) return luma(tri(uTexUser, T, N, dx, dy, 0.3).rgb) * 0.4;
  return 0.0;
}

Mat material(int id, vec3 T, vec3 N, vec3 dx, vec3 dy) {
  Mat m = Mat(vec3(1.0), 0.35, 28.0, 0.0, 0.0, 0.0, 0.0, 0.0);                          // 0 clay
  if (id == 1) m = Mat(vec3(1.0), 1.0, 220.0, 0.0, 1.0, 0.0, 0.0, 0.0);                 // glass
  if (id == 2) m = Mat(vec3(0.74, 0.75, 0.77), 0.8, 70.0, 1.0, 0.0, 0.0, 0.0, 0.0);     // steel
  if (id == 3) m = Mat(toLinear(tri(uTexMoss, T, N, dx, dy, 0.55).rgb) * 1.3, 0.05, 6.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (id == 4) m = Mat(toLinear(tri(uTexRock, T, N, dx, dy, 0.7).rgb) * 1.25, 0.3, 24.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (id == 5) m = Mat(toLinear(tri(uTexBricks, T, N, dx, dy, 0.3).rgb), 0.15, 16.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (id == 6) m = Mat(toLinear(tri(uTexUser, T, N, dx, dy, 0.3).rgb), 0.4, 40.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  // bump: height differences one pixel over in x and y (smoother than dFdx on a 2x2 block)
  m.height = heightAt(id, T, N, dx, dy);
  m.hx = heightAt(id, T + dx, N, dx, dy) - m.height;
  m.hy = heightAt(id, T + dy, N, dx, dy) - m.height;
  return m;
}

Mat mixMat(Mat a, Mat b, float t) {
  return Mat(mix(a.albedo, b.albedo, t), mix(a.ks, b.ks, t), mix(a.shin, b.shin, t), mix(a.metal, b.metal, t),
             mix(a.glass, b.glass, t), mix(a.height, b.height, t), mix(a.hx, b.hx, t), mix(a.hy, b.hy, t));
}

Mat surfaceMat() {
  vec3 dx = dFdx(vTex), dy = dFdy(vTex), TN = normalize(vTexNormal + 1e-5);
  Mat acc = Mat(vec3(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  float tot = 0.0;
  for (int i = 0; i < 8 && i < uShapeCount; i++) {
    float w = i < 4 ? vW0[i] : vW1[i - 4];
    if (w <= 0.003) continue;
    Mat m = material(uShapeTex[i], vTex, TN, dx, dy);
    if (uShapeBlend[i] > 0.001) m = mixMat(m, material(uShapeTex2[i], vTex, TN, dx, dy), uShapeBlend[i]);
    acc = mixMat(acc, m, w / (tot + w));   // running weighted average
    tot += w;
  }
  return acc;
}

// Bump mapping without tangents (Mikkelsen 2010): tilt N by the screen-space height gradient
vec3 bump(vec3 P, vec3 N, float hx, float hy) {
  vec3 dpdx = dFdx(P), dpdy = dFdy(P), r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  return abs(det) < 1e-12 ? N : normalize(abs(det) * N - sign(det) * (hx * r1 + hy * r2));
}

// Blinn-Phong for opaque materials, blurred reflections for steel, and refraction
// with rainbow dispersion for glass. Returns linear HDR color.
vec3 shade() {
  vec3 V = normalize(uCamPos - vWorld), Ng = normalize(vNormal);
  Mat m = surfaceMat();
  if (uSkipGlass && m.glass > 0.5) discard;
  float b = 0.045 * smoothstep(0.05, 0.35, abs(dot(Ng, V)));   // no bump at grazing angles (sparkles)
  vec3 N = bump(vWorld, Ng, m.hx * b, m.hy * b);

  vec3 diff, spec;
  lightScene(vWorld, N, V, max(m.shin * uShin, 1.0), diff, spec);
  float NdV = clamp(dot(N, V), 0.0, 1.0), F = 0.04 + 0.96 * pow(1.0 - NdV, 5.0);   // Schlick Fresnel
  vec3 R = reflect(-V, N), envR = env(R);
  vec3 opaque = m.albedo * (uAmbient + diff) + m.ks * spec + envR * F * m.ks * 0.3;
  vec3 metal = m.albedo * (envDecode(textureLod(uEnv, R, 3.5)) * (0.5 + 0.4 * F) + uAmbient * 0.25 + diff * 0.25)
             + spec * mix(m.albedo, vec3(1.0), 0.4);

  // The liquid glass (and the glass orb of the Installation) was made by Claude (Claude Code).
  // Glass bends what is behind it (screen-space refraction); red, green and blue bend
  // by different amounts (dispersion). Thin-film shimmer slides with the view angle.
  vec3 refr;
  if (uHaveScene) {
    vec2 uv = gl_FragCoord.xy / vec2(textureSize(uScene, 0));
    vec2 off = -(mat3(uView) * N).xy * (0.06 + 0.06 * (1.0 - NdV));
    refr = vec3(texture(uScene, uv + off * 0.97).r, texture(uScene, uv + off).g, texture(uScene, uv + off * 1.03).b);
  } else {
    refr = vec3(env(refract(-V, N, 0.66)).r, env(refract(-V, N, 0.68)).g, env(refract(-V, N, 0.70)).b);
  }
  float film = (1.0 - NdV) * 2.2 + m.height * 0.8;
  vec3 irid = hsv2rgb(vec3(0.3 + 0.3 * sin(film * 6.2831), 0.55, 1.0));   // red..blue only, no purple
  vec3 glass = mix(refr * m.albedo, envR, F) + irid * F * 0.36 * (0.3 + luma(envR)) + spec * 1.3;

  return mix(mix(opaque, metal, clamp(m.metal, 0.0, 1.0)), glass, clamp(m.glass, 0.0, 1.0));
}
