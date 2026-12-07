import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies:
 * - vfx_realistic/lib/09_jet_afterburner_mach_diamonds.glsl（驻波马赫激波钻石与蓝紫湍流尾焰）
 * - thermal/lib/02_steel_heat_tempering_oxide_band.glsl（铁氧化薄膜干涉回火色带）
 */

const PLUME_VERT = /* glsl */ `
out vec3 vLocalPos;

void main() {
  vLocalPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const PLUME_FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uThrottle; // 0..1 运转加力强度
uniform vec3 uLocalCam;  // 相机在圆柱局部坐标系中的位置

in vec3 vLocalPos;
out vec4 fragColor;

${GLSL_HASH_AND_NOISE}

// 单位圆柱解析求交: z in [0, 1], length(xy) <= 1.0
vec2 intersectUnitCylinder(vec3 ro, vec3 rd) {
  float invZ = 1.0 / (abs(rd.z) < 1e-5 ? 1e-5 : rd.z);
  float tz0 = (0.0 - ro.z) * invZ;
  float tz1 = (1.0 - ro.z) * invZ;
  float tMinZ = min(tz0, tz1);
  float tMaxZ = max(tz0, tz1);

  float a = dot(rd.xy, rd.xy);
  float b = dot(ro.xy, rd.xy);
  float c = dot(ro.xy, ro.xy) - 1.0;

  float tMinC = -1e5;
  float tMaxC = 1e5;
  if (a > 1e-6) {
    float disc = b * b - a * c;
    if (disc < 0.0) return vec2(1.0, -1.0);
    float s = sqrt(disc);
    tMinC = (-b - s) / a;
    tMaxC = (-b + s) / a;
  } else if (c > 0.0) {
    return vec2(1.0, -1.0);
  }

  float tNear = max(max(tMinZ, tMinC), 0.0);
  float tFar = min(tMaxZ, tMaxC);
  return vec2(tNear, tFar);
}

vec3 sampleAfterburner(vec3 p, float t, float throttle) {
  float dx = p.z * 2.55;
  if (dx < 0.0 || dx > 2.55) return vec3(0.0);

  float r = length(p.xy);
  float ang = atan(p.y, p.x);

  float pulse = 1.0 + 0.025 * sin(t * 16.0) + 0.015 * sin(t * 31.0 + 1.2);
  float slowBreath = 1.0 + 0.03 * sin(t * TAU / 3.0);
  float activeLen = mix(0.42, 1.0, throttle);
  float dxScaled = dx / max(activeLen, 0.2);

  // 4~5 个驻波马赫激波胞
  float cellLen = 0.44 * mix(0.88, 1.06, throttle) * slowBreath;
  float phase = dxScaled / cellLen + 0.024 * dxScaled * dxScaled;
  float cellIdx = floor(phase);
  float u = fract(phase);

  float rJet = 0.56 * mix(1.0, 0.80, clamp(dxScaled / 2.5, 0.0, 1.0))
             * (1.0 + 0.025 * sin(u * TAU) * exp(-dxScaled * 0.5));
  float rShear = rJet * (1.05 + 0.25 * pow(clamp(dxScaled / 2.4, 0.0, 1.0), 1.05));
  if (r > rShear * 1.45) return vec3(0.0);

  // 向下游高速平流的 K-H 剪切湍流
  vec3 flowLow = vec3(p.xy * 3.4, dx * 2.1 - t * 9.5);
  float nLow = fbm3(flowLow);
  vec3 flowHigh = vec3(p.xy * 7.2 + (nLow - 0.5) * 1.3, dx * 4.8 - t * 18.0);
  float nHigh = fbm3(flowHigh);
  float turb = nLow * 0.58 + nHigh * 0.42;

  float edgeWarp = (turb - 0.48) * 0.14 * smoothstep(0.0, 0.4, dxScaled);
  float slip = 0.5 + 0.5 * sin(ang * 14.0 + nLow * 2.4);

  float entryFade = smoothstep(0.0, 0.05, dxScaled);
  float exitFade = exp(-pow(max(dxScaled - 0.25, 0.0) / 1.95, 1.95));
  float env = entryFade * exitFade;

  // 马赫钻石核与激波盘
  float cellFade = exp(-cellIdx * 0.26) * smoothstep(5.2, 3.8, cellIdx);
  float cellFlicker = 0.93 + 0.07 * sin(t * 32.0 + cellIdx * 2.3) * cos(t * 20.0 - cellIdx * 1.7);

  float du = u - 0.50;
  float axScale = (du < 0.0) ? 0.135 : 0.215;
  float radCore = mix(0.20, 0.13, clamp(cellIdx / 4.2, 0.0, 1.0));
  float dDiamond = abs(du) / axScale + r / (radCore * (1.0 + 0.07 * (nHigh - 0.5)));

  float diamondCore = exp(-pow(dDiamond * 1.65, 2.3)) * cellFade * cellFlicker;
  float machDisk = exp(-pow(du / 0.045, 2.0) - pow(r / (radCore * 0.48), 2.0)) * cellFade * cellFlicker;

  float duTip = u - 0.535;
  float dTip = abs(duTip) / 0.16 + r / (radCore * 0.94);
  float orangeTip = exp(-pow(dTip * 1.25, 1.9)) * cellFade * (0.86 + 0.28 * smoothstep(0.0, 2.5, cellIdx));

  float rCone = mix(radCore * 0.45, rJet * 0.86, clamp(abs(du) * 2.15, 0.0, 1.0));
  float shockCone = exp(-pow((r - rCone) / (0.025 + 0.008 * cellIdx), 2.0));
  shockCone *= smoothstep(rJet * 0.96, rJet * 0.52, r) * cellFade * entryFade;

  // 蓝紫湍流外剪切层
  float rNorm = r / max(rShear + edgeWarp, 0.08);
  float shearEdge = exp(-pow((rNorm - 0.78) / 0.28, 2.0));
  float shearCore = exp(-pow(rNorm, 2.4));
  float wispDetail = smoothstep(0.26, 0.80, turb);
  float shearPlume = (shearEdge * 0.92 + shearCore * 0.28) * (0.42 + 0.88 * wispDetail) * env;
  shearPlume *= mix(0.76 + 0.36 * slip, 1.0, clamp(dxScaled / 1.4, 0.0, 1.0));

  float throatSpill = exp(-dxScaled * 5.8) * exp(-pow(r / (rJet * 0.92), 2.6)) * smoothstep(-0.02, 0.04, dxScaled);

  vec3 colBlueCH    = vec3(0.12, 0.46, 1.00);
  vec3 colViolet    = vec3(0.54, 0.20, 0.98);
  vec3 colCyanShock = vec3(0.50, 0.84, 1.00);
  vec3 colWhiteHot  = vec3(1.00, 0.97, 0.92);
  vec3 colOrangeTip = vec3(1.00, 0.50, 0.08);

  float violetMix = smoothstep(0.25, 1.75, dxScaled) * 0.68 + 0.32 * smoothstep(0.60, 1.10, rNorm);
  vec3 shearCol = mix(colBlueCH, colViolet, clamp(violetMix, 0.0, 1.0));

  vec3 emit = vec3(0.0);
  emit += shearCol * shearPlume * 0.95;
  emit += mix(colCyanShock, colViolet, 0.25) * shockCone * 1.40;
  emit += colWhiteHot * (diamondCore * 2.85 + machDisk * 3.40);
  emit += colOrangeTip * (orangeTip * 2.15 + throatSpill * 2.30);

  return emit * pulse * throttle;
}

void main() {
  if (uThrottle <= 0.005) discard;

  vec3 ro = uLocalCam;
  vec3 rd = normalize(vLocalPos - uLocalCam);
  vec2 span = intersectUnitCylinder(ro, rd);
  if (span.y <= span.x) discard;

  const int STEPS = 20;
  float totalDist = span.y - span.x;
  float ds = totalDist / float(STEPS);
  float jitter = ign(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0);

  vec3 accum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float t = span.x + (float(i) + jitter) * ds;
    vec3 p = ro + rd * t;
    accum += sampleAfterburner(p, uTime, uThrottle) * ds;
  }

  // 保持线性 HDR 输出交由场景 ACESFilmicToneMapping 统一编码
  float lum = max(accum.r, max(accum.g, accum.b));
  if (lum < 0.004) discard;
  fragColor = vec4(accum * 1.35, clamp(lum * 1.1, 0.0, 1.0));
}
`;

export type AfterburnerPlumeHandle = {
  mesh: THREE.Mesh;
  update: (timeSec: number, throttle: number) => void;
  dispose: () => void;
};

/**
 * 创建可挂载到涡喷尾喷口的局部马赫环体积尾焰网格。
 * 局部坐标 z in [0, 1] 沿 +Z 延伸；挂载到喷口后旋转绕 Y 轴 180° 即向 -Z 喷射。
 */
export function createAfterburnerPlume(radius: number, length: number): AfterburnerPlumeHandle {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false);
  // 将圆柱默认 Y 轴 [-0.5, 0.5] 映射为 Z 轴 [0, 1]
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, 0.5);

  const invMat = new THREE.Matrix4();
  const localCam = new THREE.Vector3();

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: PLUME_VERT,
    fragmentShader: PLUME_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
      uLocalCam: { value: new THREE.Vector3(0, 0, 3) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'turbojet-afterburner-plume';
  mesh.scale.set(radius, radius, length);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.userData.pickable = false;

  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    invMat.copy(mesh.matrixWorld).invert();
    localCam.copy(camera.position).applyMatrix4(invMat);
    (material.uniforms.uLocalCam.value as THREE.Vector3).copy(localCam);
  };

  return {
    mesh,
    update: (timeSec: number, throttle: number) => {
      const clamped = Math.max(0, Math.min(1.2, throttle));
      mesh.visible = clamped > 0.01;
      material.uniforms.uTime.value = timeSec;
      material.uniforms.uThrottle.value = clamped;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}

export type HeatTemperingHandle = {
  setHeat: (heatLevel: number) => void;
  syncRootTransform: () => void;
};

/**
 * 为涡喷尾喷管/燃烧室/排气部件注入铁氧化薄膜干涉回火色带 Shader
 * (源自 glsl-studies thermal/lib/02_steel_heat_tempering_oxide_band.glsl)
 */
export function attachHeatTemperingToMaterials(
  root: THREE.Object3D,
  materials: THREE.MeshStandardMaterial[],
  zMin: number,
  zMax: number,
): HeatTemperingHandle {
  const sharedHeat = { value: 0 };
  const sharedInvRoot = { value: new THREE.Matrix4() };
  const span = Math.max(0.05, zMax - zMin);

  const syncRootTransform = () => {
    root.updateMatrixWorld(true);
    sharedInvRoot.value.copy(root.matrixWorld).invert();
  };
  syncRootTransform();

  for (const mat of materials) {
    if (mat.userData.__heatTemperingInjected) continue;
    mat.userData.__heatTemperingInjected = true;

    const prevOnBeforeCompile = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => 'turbojet-heat-tempering-v2';

    mat.onBeforeCompile = (shader, renderer) => {
      if (prevOnBeforeCompile) prevOnBeforeCompile(shader, renderer);

      shader.uniforms.uHeatProgress = sharedHeat;
      shader.uniforms.uHeatZMin = { value: zMin };
      shader.uniforms.uHeatZSpan = { value: span };
      shader.uniforms.uInvRootMatrix = sharedInvRoot;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform mat4 uInvRootMatrix;
          varying vec3 vHeatLocalPos;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vHeatLocalPos = (uInvRootMatrix * modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uHeatProgress;
          uniform float uHeatZMin;
          uniform float uHeatZSpan;
          varying vec3 vHeatLocalPos;

          vec3 evalOxideSpectrum(float heatCoord) {
            float s = clamp(heatCoord, 0.0, 1.0);
            vec3 cSilver  = vec3(0.76, 0.78, 0.81);
            vec3 cStraw   = vec3(0.84, 0.74, 0.44);
            vec3 cBronze  = vec3(0.68, 0.37, 0.12);
            vec3 cCrimson = vec3(0.46, 0.11, 0.28);
            vec3 cPeacock = vec3(0.11, 0.24, 0.62);
            vec3 cSlate   = vec3(0.28, 0.33, 0.39);
            vec3 col = cSilver;
            col = mix(col, cStraw,   smoothstep(0.08, 0.24, s));
            col = mix(col, cBronze,  smoothstep(0.24, 0.42, s));
            col = mix(col, cCrimson, smoothstep(0.42, 0.58, s));
            col = mix(col, cPeacock, smoothstep(0.58, 0.76, s));
            col = mix(col, cSlate,   smoothstep(0.76, 0.95, s));
            return col;
          }
          `,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          float heatGrad = 1.0 - clamp((vHeatLocalPos.z - uHeatZMin) / uHeatZSpan, 0.0, 1.0);
          float temperWave = 0.04 * sin(vHeatLocalPos.x * 24.0 + vHeatLocalPos.y * 18.0);
          float heatCoord = clamp((heatGrad + temperWave) * uHeatProgress, 0.0, 1.0);
          if (uHeatProgress > 0.02) {
            vec3 oxideCol = evalOxideSpectrum(heatCoord);
            float tintMask = smoothstep(0.04, 0.22, heatCoord) * clamp(uHeatProgress, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * oxideCol * 1.25, tintMask * 0.88);
          }
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
          #include <emissivemap_fragment>
          if (uHeatProgress > 0.15) {
            float hotEnd = 1.0 - clamp((vHeatLocalPos.z - uHeatZMin) / (uHeatZSpan * 0.65), 0.0, 1.0);
            float incand = pow(hotEnd, 2.2) * smoothstep(0.15, 1.0, uHeatProgress);
            totalEmissiveRadiance += vec3(1.0, 0.28, 0.04) * incand * 1.15;
          }
          `,
        );
    };
    mat.needsUpdate = true;
  }

  return {
    setHeat: (heatLevel: number) => {
      sharedHeat.value = Math.max(0, Math.min(1, heatLevel));
    },
    syncRootTransform,
  };
}
