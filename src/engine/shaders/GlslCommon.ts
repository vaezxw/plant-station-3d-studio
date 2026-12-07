/**
 * 源自开源项目 gokayfem/glsl-studies (MIT License) 的通用 GLSL ES 3.00 数学、噪声与风场函数片段。
 * - Hash without Sine (David Hoskins, MIT)
 * - Quintic value noise / 3D FBM / Exact-border Voronoi / Shared wind field
 * - Interleaved Gradient Noise (Jorge Jimenez)
 */

export const GLSL_HASH_AND_NOISE = /* glsl */ `
const float PI  = 3.14159265359;
const float TAU = 6.28318530718;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float hash13(vec3 q) {
  q = fract(q * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

vec2 hash22(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm2(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  const mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p);
    p = m * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return s;
}

float fbm3(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(13.7, 29.3, 7.1);
    a *= 0.5;
  }
  return s;
}

float ign(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy)));
}
`;

export const GLSL_TILEABLE_NOISE = /* glsl */ `
float pnoise2(vec2 p, vec2 period) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 i00 = mod(i, period);
  vec2 i10 = mod(i + vec2(1.0, 0.0), period);
  vec2 i01 = mod(i + vec2(0.0, 1.0), period);
  vec2 i11 = mod(i + vec2(1.0, 1.0), period);
  return mix(
    mix(hash12(i00), hash12(i10), u.x),
    mix(hash12(i01), hash12(i11), u.x),
    u.y
  );
}

float pfbm2(vec2 uv, float basePeriod) {
  float s = 0.0;
  float a = 0.5;
  float freq = basePeriod;
  for (int i = 0; i < 4; i++) {
    s += a * pnoise2(uv * freq + float(i) * 3.17, vec2(freq));
    freq *= 2.0;
    a *= 0.5;
  }
  return s;
}

// 周期可平铺 2D Voronoi，返回 (到晶界距离, F1, cellId)
vec3 pvoronoi2(vec2 x, float period, float jitter) {
  vec2 n = floor(x);
  vec2 f = x - n;
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 cell = mod(n + g, vec2(period));
      vec2 r = g + 0.5 + jitter * (hash22(cell) - 0.5) - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }
  float me = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) continue;
      vec2 g = mg + vec2(float(i), float(j));
      vec2 cell = mod(n + g, vec2(period));
      vec2 r = g + 0.5 + jitter * (hash22(cell) - 0.5) - f;
      vec2 dr = r - mr;
      float dr2 = dot(dr, dr);
      if (dr2 > 1e-5) {
        me = min(me, 0.5 * (dot(r, r) - md) * inversesqrt(dr2));
      }
    }
  }
  vec2 winCell = mod(n + mg, vec2(period));
  return vec3(me, sqrt(md), hash12(winCell));
}
`;

export const GLSL_HEX_GRID = /* glsl */ `
// 精确六边形晶格划分（源自 gokayfem/glsl-studies vfx_animated/07）
vec4 hexGrid(vec2 p, out float edgeDist, out float vertexDist) {
  const vec2 s = vec2(1.0, 1.7320508);
  const vec2 h = s * 0.5;
  vec2 a = mod(p, s) - h;
  vec2 b = mod(p - h, s) - h;
  vec2 gv = (dot(a, a) < dot(b, b)) ? a : b;
  vec2 id = floor((p - gv) / h + 0.5);

  vec2 ap = abs(gv);
  float hd = max(ap.x, ap.x * 0.5 + ap.y * 0.8660254);
  edgeDist = 0.5 - hd;

  float dv1 = length(ap - vec2(0.0, 0.57735027));
  float dv2 = length(ap - vec2(0.5, 0.28867513));
  vertexDist = min(dv1, dv2);
  return vec4(gv, id);
}
`;

export const GLSL_SHARED_WIND = /* glsl */ `
// 共享世界空间阵风速度场（源自 gokayfem/glsl-studies common/wind.glsl）
mat3 windFrame(vec3 axis, vec3 direction) {
  float axisLength = length(axis);
  vec3 z = axisLength > 0.0 ? axis / axisLength : vec3(0.0, 0.0, 1.0);
  vec3 y = direction - z * dot(direction, z);
  if (dot(y, y) <= 1e-10 * dot(direction, direction)) {
    vec3 ref = abs(z.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    y = ref - z * dot(ref, z);
  }
  y = normalize(y);
  return mat3(cross(y, z), y, z);
}

struct WindField {
  vec3 meanVelocity;
  vec3 up;
  float period;
  float wavelength;
  float gustiness;
  float eddies;
};

vec3 windVelocity(WindField field, vec3 worldPoint, float seconds) {
  float speed = length(field.meanVelocity);
  if (speed <= 1e-5 || field.period <= 0.0 || field.wavelength <= 0.0) {
    return field.meanVelocity;
  }
  mat3 basis = windFrame(field.meanVelocity, field.up);
  vec3 position = transpose(basis) * worldPoint / field.wavelength;
  float t = mod(seconds, 3.0 * field.period) / field.period;
  float front = 6.28318530718 * (t - position.z);
  float crest = 0.5 - 0.5 * cos(front);
  crest *= crest;
  crest *= crest;
  float along = 1.0 + clamp(field.gustiness, 0.0, 1.0) * (crest - 35.0 / 128.0);
  float lateral = 0.32 * sin(front / 3.0 + 6.28318530718 * 0.45 * position.y)
                + 0.13 * sin(2.0 * front + 6.28318530718 * 1.7 * position.y);
  float lift = 0.12 * sin(2.0 * front / 3.0 + 6.28318530718 * 0.8 * position.x)
             + 0.05 * sin(3.0 * front - 6.28318530718 * 1.4 * position.x);
  return field.meanVelocity * along + speed * clamp(field.eddies, 0.0, 1.0)
         * (basis[0] * lateral + basis[1] * lift);
}
`;
