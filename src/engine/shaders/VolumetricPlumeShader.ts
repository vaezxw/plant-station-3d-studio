import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE, GLSL_SHARED_WIND } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies:
 * - volumes/lib/02_self_shadowed_plume.glsl（自阴影卷云密度场与散射）
 * - common/wind.glsl（世界空间阵风速度场驱动羽流飘散）
 */

const VERT = /* glsl */ `
out vec3 vLocalPos;

void main() {
  vLocalPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uIntensity; // 0..1 泄漏浓度与可见度
uniform vec3 uLocalCam;   // 相机在体积盒局部坐标系的坐标
uniform vec3 uWindDir;    // 局部 XZ 水平风向矢量
uniform vec3 uPlumeColor; // 烟羽基础色

in vec3 vLocalPos;
out vec4 fragColor;

${GLSL_HASH_AND_NOISE}
${GLSL_SHARED_WIND}

// 与局部体积盒 [-0.5, 0, -0.5] ~ [0.5, 1, 0.5] 求交
vec2 intersectUnitPlumeBox(vec3 ro, vec3 rd) {
  vec3 boxMin = vec3(-0.5, 0.0, -0.5);
  vec3 boxMax = vec3( 0.5, 1.0,  0.5);
  vec3 invD = 1.0 / (abs(rd) + vec3(1e-6)) * sign(rd + vec3(1e-7));
  vec3 t0 = (boxMin - ro) * invD;
  vec3 t1 = (boxMax - ro) * invD;
  vec3 tSmall = min(t0, t1);
  vec3 tBig = max(t0, t1);
  float tNear = max(max(tSmall.x, max(tSmall.y, tSmall.z)), 0.0);
  float tFar = min(tBig.x, min(tBig.y, tBig.z));
  return vec2(tNear, tFar);
}

float billowNoise(vec3 p) {
  float n = fbm3(p);
  return 1.0 - abs(n * 2.0 - 1.0);
}

float samplePlumeDensity(vec3 p, float t) {
  float h = clamp(p.y, 0.0, 1.0);

  // 调用共享阵风速度场对羽流轴线进行平流偏移
  WindField wf = WindField(
    vec3(uWindDir.x, 0.08, uWindDir.z) * 1.4,
    vec3(0.0, 1.0, 0.0),
    4.5,
    3.2,
    0.75,
    0.55
  );
  vec3 wv = windVelocity(wf, p * 2.2, t);

  vec2 drift = wv.xz * (h * 0.24) + vec2(0.04 * sin(h * 5.0 - t * 1.4), 0.03 * cos(h * 6.0));
  float width = 0.07 + 0.30 * pow(h, 0.78);
  vec2 section = (p.xz - drift) / width;

  float roll = 1.9 * sin(7.0 * h - 1.3 * t);
  section += 0.18 * h * vec2(sin(3.0 * section.y + roll), cos(3.0 * section.x - roll));
  float radialDist = length(section);

  float turb = billowNoise(p * 4.8 - vec3(wv.x * 0.35, 1.35 * t, wv.z * 0.35));
  float d = (1.0 - smoothstep(0.68, 1.0, h))
          * smoothstep(0.0, 0.08, h)
          * smoothstep(-0.15, 0.42, 1.0 - radialDist + 1.15 * (turb - 0.5))
          * (1.0 - 0.38 * h);
  return clamp(d * 2.8 * uIntensity, 0.0, 4.0);
}

void main() {
  if (uIntensity <= 0.01) discard;

  vec3 ro = uLocalCam;
  vec3 rd = normalize(vLocalPos - uLocalCam);
  vec2 hit = intersectUnitPlumeBox(ro, rd);
  if (hit.y <= hit.x) discard;

  const int STEPS = 18;
  float ds = (hit.y - hit.x) / float(STEPS);
  float jitter = ign(gl_FragCoord.xy + fract(uTime * 13.7) * 80.0);

  vec3 lightDir = normalize(vec3(0.55, 0.80, 0.45));
  float cosTheta = dot(rd, lightDir);
  float phase = 0.72 + 0.38 * clamp(cosTheta, 0.0, 1.0);

  float transmittance = 1.0;
  vec3 accumCol = vec3(0.0);

  for (int i = 0; i < STEPS; i++) {
    float t = hit.x + (float(i) + jitter) * ds;
    vec3 p = ro + rd * t;
    float dens = samplePlumeDensity(p, uTime);
    if (dens > 0.005) {
      // 单步估算朝向顶光源的局域自阴影遮蔽
      float shadowDens = samplePlumeDensity(p + lightDir * 0.14, uTime);
      float lightTrans = exp(-shadowDens * 0.85);
      vec3 scatter = uPlumeColor * (0.38 + 0.78 * lightTrans * phase);

      float segTrans = exp(-dens * ds * 3.4);
      accumCol += transmittance * scatter * (1.0 - segTrans);
      transmittance *= segTrans;
      if (transmittance < 0.02) break;
    }
  }

  float alpha = clamp(1.0 - transmittance, 0.0, 0.92);
  if (alpha < 0.01) discard;
  fragColor = vec4(accumCol, alpha);
}
`;

export type VolumetricPlumeHandle = {
  mesh: THREE.Mesh;
  setConfig: (params: {
    active: boolean;
    windAngleDeg?: number;
    colorHex?: number;
    scaleXZ?: number;
    height?: number;
    originY?: number;
  }) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
};

export function createVolumetricLeakPlume(): VolumetricPlumeHandle {
  // 单位体积盒：x/z in [-0.5, 0.5], y in [0, 1]
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);

  const invMat = new THREE.Matrix4();
  const localCam = new THREE.Vector3();

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uLocalCam: { value: new THREE.Vector3(0, 0.5, 2) },
      uWindDir: { value: new THREE.Vector3(0.82, 0, 0.57) },
      uPlumeColor: { value: new THREE.Color(0xfbbf24) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'volumetric-leak-plume';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.userData.pickable = false;

  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    invMat.copy(mesh.matrixWorld).invert();
    localCam.copy(camera.position).applyMatrix4(invMat);
    (material.uniforms.uLocalCam.value as THREE.Vector3).copy(localCam);
  };

  return {
    mesh,
    setConfig: ({ active, windAngleDeg = 35, colorHex = 0xfde68a, scaleXZ = 1.6, height = 2.1, originY = 0.4 }) => {
      mesh.visible = active;
      material.uniforms.uIntensity.value = active ? 1.0 : 0.0;
      const rad = THREE.MathUtils.degToRad(windAngleDeg);
      (material.uniforms.uWindDir.value as THREE.Vector3).set(Math.cos(rad), 0, Math.sin(rad));
      (material.uniforms.uPlumeColor.value as THREE.Color).setHex(colorHex);
      mesh.scale.set(scaleXZ, height, scaleXZ);
      mesh.position.set(0, originY, 0);
    },
    update: (timeSec: number) => {
      if (mesh.visible) {
        material.uniforms.uTime.value = timeSec;
      }
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
