import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies:
 * - vfx_realistic/lib/11_bent_duct_smoke.glsl（管道速度流线与剪切涡旋纹理）
 * - interfaces/lib/03_entrained_bubbles.glsl（挟带微气泡折射高光）
 */

const VERT = /* glsl */ `
out vec2 vUv;
out vec3 vNormalView;
out vec3 vViewPos;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewPos = -mvPos.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPos;
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform float uPhase;      // 沿管道弧长累积相位
uniform float uTime;       // 连续时间（用于微气泡浮游与脉动）
uniform float uRepeatU;    // 沿管长重复次数
uniform float uFlowFactor; // 0 = 停流, >0 = 流动倍率
uniform vec3 uColor;       // 流体主色

in vec2 vUv;
in vec3 vNormalView;
in vec3 vViewPos;

out vec4 fragColor;

${GLSL_HASH_AND_NOISE}

void main() {
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewPos);
  float ndv = abs(dot(N, V));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.2);

  // 沿管轴展开坐标 (u 沿流向, v 环向)
  float uFlow = vUv.x * uRepeatU - uPhase;
  float vCirc = vUv.y * 6.0;

  // 速度流线带 (弯管流线剪切层表现)
  float warp = fbm2(vec2(uFlow * 1.35, vCirc * 0.85)) * 1.4;
  float stream1 = smoothstep(0.32, 0.92, sin((vCirc + warp) * TAU * 0.45) * 0.5 + 0.5);
  float stream2 = smoothstep(0.45, 0.96, sin((uFlow * 2.2 - warp * 0.8) * TAU) * 0.5 + 0.5);
  float streamlines = stream1 * 0.65 + stream2 * stream1 * 0.55;

  // 挟带微气泡晶胞（在液流中闪现高光点）
  vec2 bCoord = vec2(uFlow * 3.8, vCirc * 2.4 + uTime * 0.15);
  vec2 bCell = floor(bCoord);
  vec2 bFrac = fract(bCoord) - 0.5;
  float bSeed = hash12(bCell);
  vec2 bOffset = vec2(bSeed - 0.5, fract(bSeed * 17.3) - 0.5) * 0.48;
  float bDist = length(bFrac - bOffset);
  float bRadius = mix(0.06, 0.16, fract(bSeed * 31.7));
  float bubble = smoothstep(bRadius, bRadius * 0.25, bDist) * step(0.48, bSeed);
  float bubbleRim = smoothstep(bRadius * 1.1, bRadius * 0.55, bDist) * smoothstep(bRadius * 0.25, bRadius * 0.65, bDist) * step(0.48, bSeed);

  float activeMix = smoothstep(0.0, 0.2, uFlowFactor);
  vec3 deepFluid = uColor * 0.28;
  vec3 brightStream = mix(uColor, vec3(0.88, 0.98, 1.0), 0.35);

  vec3 col = mix(deepFluid, brightStream, streamlines * (0.35 + 0.65 * activeMix));
  col += mix(uColor, vec3(1.0), 0.72) * (bubble * 0.75 + bubbleRim * 1.15);
  col += mix(uColor, vec3(0.85, 0.96, 1.0), 0.55) * fresnel * 0.68;

  float alpha = mix(0.38, 0.88, clamp(streamlines * 0.55 + bubble * 0.6 + fresnel * 0.55, 0.0, 1.0));
  if (activeMix < 0.05) {
    alpha *= 0.55;
  }

  fragColor = vec4(col, alpha);
}
`;

export function createPipeStreamShaderMaterial(
  colorHex: number,
  repeatU: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uPhase: { value: 0 },
      uTime: { value: 0 },
      uRepeatU: { value: Math.max(1.5, repeatU) },
      uFlowFactor: { value: 1.0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    transparent: true,
    depthWrite: false,
  });
}
