import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE, GLSL_HEX_GRID } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies (vfx_animated/lib/07_pulsing_emp_electromagnetic_grid.glsl)
 * 双层六边形金属电路网格 + 节点枢纽 + 周期扩散电磁脉冲波，用于登录页 3D 数字孪生科技底座。
 */
const VERT = /* glsl */ `
out vec3 vWorldPos;
out vec2 vLocalXZ;

void main() {
  vLocalXZ = position.xz;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uAccent;
uniform float uIsLight;
uniform float uRadius;

in vec3 vWorldPos;
in vec2 vLocalXZ;

out vec4 fragColor;

${GLSL_HASH_AND_NOISE}
${GLSL_HEX_GRID}

void main() {
  vec2 xz = vWorldPos.xz;
  float r = length(xz);

  // 宏/微观双层六边形晶格
  float macroEdge = 0.0;
  float macroVert = 0.0;
  hexGrid(xz * 0.48, macroEdge, macroVert);

  float microEdge = 0.0;
  float microVert = 0.0;
  vec4 microHex = hexGrid(xz * 2.25, microEdge, microVert);
  float tileSeed = hash12(microHex.zw);

  // 三秒无缝循环双脉冲波
  float phase = fract(uTime / 3.2);
  float p1 = fract(phase + 0.12);
  float r1 = mix(0.6, uRadius * 0.92, pow(p1, 0.74));
  float env1 = smoothstep(0.0, 0.12, p1) * (1.0 - smoothstep(0.75, 1.0, p1));

  float p2 = fract(phase + 0.62);
  float r2 = mix(0.6, uRadius * 0.92, pow(p2, 0.74));
  float env2 = smoothstep(0.08, 0.24, p2) * (1.0 - smoothstep(0.75, 1.0, p2)) * 0.65;

  float w1 = exp(-pow((r - r1) / 0.55, 2.0)) * env1;
  float w2 = exp(-pow((r - r2) / 0.45, 2.0)) * env2;
  float wave = clamp(w1 + w2, 0.0, 1.25);

  // 宏通道线、微蜂窝边缘与六边形顶点枢纽
  float macroChannel = smoothstep(0.036, 0.008, macroEdge);
  float microLine = smoothstep(0.042, 0.012, microEdge);
  float hubRing = smoothstep(0.115, 0.082, macroVert) * smoothstep(0.045, 0.068, macroVert);
  float hubCore = smoothstep(0.055, 0.025, macroVert);

  // 流动信号沿宏回路穿梭
  float circuitFlow = 0.5 + 0.5 * sin(r * 2.4 - uTime * 3.2 + tileSeed * TAU);
  float tileFlicker = 0.35 + 0.65 * smoothstep(0.42, 0.95, sin(uTime * 1.8 + tileSeed * 19.3) * 0.5 + 0.5);

  vec3 accentWarm = mix(uAccent, vec3(1.0, 0.72, 0.22), 0.38);
  vec3 baseTileCol = uIsLight > 0.5 ? vec3(0.72, 0.78, 0.86) : vec3(0.04, 0.07, 0.13);

  vec3 col = baseTileCol * 0.45;
  col += uAccent * microLine * (0.24 + 0.85 * wave * tileFlicker);
  col += mix(uAccent, accentWarm, 0.55) * macroChannel * (0.45 + 1.15 * wave * circuitFlow);
  col += accentWarm * hubRing * (0.55 + 1.05 * wave);
  col += mix(uAccent, vec3(1.0), 0.45) * hubCore * (0.4 + 1.3 * wave);

  // 脉冲波前沿锋利光环
  float front1 = exp(-pow((r - r1) / 0.09, 2.0)) * env1;
  float front2 = exp(-pow((r - r2) / 0.08, 2.0)) * env2;
  col += mix(uAccent, vec3(0.85, 0.97, 1.0), 0.55) * (front1 + front2 * 0.8) * 1.1;

  // 中心站场平台同心光圈
  float centerCircle = exp(-pow((r - 2.62) / 0.045, 2.0)) + exp(-pow((r - 4.43) / 0.055, 2.0));
  col += uAccent * centerCircle * 0.75;

  // 径向边缘平滑淡出
  float radialFade = 1.0 - smoothstep(uRadius * 0.45, uRadius, r);
  float patternStrength = max(max(macroChannel, microLine * 0.55), max(hubRing + hubCore, front1 + front2));
  float alpha = radialFade * clamp(0.18 + patternStrength * 0.78 + wave * 0.18, 0.0, 0.92);
  if (uIsLight > 0.5) {
    alpha *= 0.62;
  }

  fragColor = vec4(col, alpha);
}
`;

export type HexPulseGroundHandle = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (timeSec: number) => void;
  setTheme: (accentHex: string, isLight: boolean) => void;
  dispose: () => void;
};

export function createHexPulseGround(
  accentHex: string,
  isLight: boolean,
  radius = 18,
): HexPulseGroundHandle {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
      uIsLight: { value: isLight ? 1.0 : 0.0 },
      uRadius: { value: radius },
    },
    transparent: true,
    depthWrite: false,
    blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = -0.01;
  mesh.renderOrder = -1;

  return {
    mesh,
    material,
    update: (timeSec: number) => {
      material.uniforms.uTime.value = timeSec;
    },
    setTheme: (nextAccent: string, nextLight: boolean) => {
      (material.uniforms.uAccent.value as THREE.Color).set(nextAccent);
      material.uniforms.uIsLight.value = nextLight ? 1.0 : 0.0;
      material.blending = nextLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      material.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
