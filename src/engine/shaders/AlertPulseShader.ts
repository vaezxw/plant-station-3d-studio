import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE, GLSL_HEX_GRID } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies (vfx_palette/02_arcane_shield_hex_barrier & 04_arcane_ground_slam_sigil)
 * 1. 设备地面脉冲指示环（选中态青色科技环 / 告警态红橙脉冲波）
 * 2. 工业安全六边形蜂窝电子围栏光幕
 */

const GROUND_RING_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GROUND_RING_FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uColor;
uniform float uAlert; // 0 = 选中提示环, 1 = 告警脉冲环

in vec2 vUv;
out vec4 fragColor;

${GLSL_HASH_AND_NOISE}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float ang = atan(p.y, p.x);

  // 外围工业刻度环 (r ~ 0.88)
  float tickSector = fract((ang + uTime * (uAlert > 0.5 ? 1.1 : 0.35)) * 24.0 / TAU);
  float tickMask = smoothstep(0.18, 0.25, tickSector) * smoothstep(0.82, 0.75, tickSector);
  float outerRing = exp(-pow((r - 0.88) / 0.025, 2.0)) * (0.45 + 0.55 * tickMask);

  // 内层旋转扇形扫描弧 (r ~ 0.68)
  float rotAng = mod(ang - uTime * (uAlert > 0.5 ? 2.4 : 0.85), TAU);
  float arcSweep = smoothstep(0.0, 0.35, rotAng) * (1.0 - smoothstep(1.4, 2.2, rotAng));
  float innerArc = exp(-pow((r - 0.68) / 0.022, 2.0)) * (0.28 + 0.82 * arcSweep);

  // 由内向外扩散的脉冲波
  float speed = uAlert > 0.5 ? 1.25 : 0.65;
  float w1Phase = fract(uTime * speed);
  float w2Phase = fract(uTime * speed + 0.5);
  float rW1 = mix(0.22, 0.96, w1Phase);
  float rW2 = mix(0.22, 0.96, w2Phase);
  float w1 = exp(-pow((r - rW1) / 0.045, 2.0)) * (1.0 - w1Phase);
  float w2 = exp(-pow((r - rW2) / 0.045, 2.0)) * (1.0 - w2Phase);

  float pulseSum = (w1 + w2) * (uAlert > 0.5 ? 1.25 : 0.65);
  float innerFill = smoothstep(0.95, 0.25, r) * (uAlert > 0.5 ? 0.14 : 0.06);

  float intensity = outerRing + innerArc + pulseSum + innerFill;
  vec3 col = uColor * intensity;
  if (uAlert > 0.5) {
    col += vec3(1.0, 0.55, 0.15) * (w1 + w2) * 0.45;
  }

  float edgeFade = smoothstep(1.0, 0.86, r);
  float alpha = clamp(intensity * 0.88 * edgeFade, 0.0, 0.95);
  fragColor = vec4(col, alpha);
}
`;

const HEX_FENCE_VERT = /* glsl */ `
out vec3 vLocalPos;
out vec3 vWorldNormal;
out vec3 vViewDir;

void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const HEX_FENCE_FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uColor;
uniform float uHeight;

in vec3 vLocalPos;
in vec3 vWorldNormal;
in vec3 vViewDir;

out vec4 fragColor;

${GLSL_HASH_AND_NOISE}
${GLSL_HEX_GRID}

void main() {
  // 柱面展开坐标 (角度弧长, 高度)
  float ang = atan(vLocalPos.z, vLocalPos.x);
  float hNorm = clamp(vLocalPos.y / max(uHeight, 0.1), 0.0, 1.0);

  vec2 hexUv = vec2(ang * 4.5, hNorm * 3.8);
  float edgeDist = 0.0;
  float vertDist = 0.0;
  vec4 hg = hexGrid(hexUv, edgeDist, vertDist);
  float cellRand = hash12(hg.zw);

  // 六边形蜂窝网格线条 + 节点亮点
  float hexLine = smoothstep(0.055, 0.012, edgeDist);
  float nodeSpark = smoothstep(0.08, 0.02, vertDist);

  // 垂直上下往复激光扫描带
  float scanPos = 0.5 + 0.48 * sin(uTime * 1.9);
  float scanBand = exp(-pow((hNorm - scanPos) / 0.11, 2.0));

  // 底部地面交界能量环 + 顶部衰减收口
  float groundContact = exp(-hNorm * 14.0);
  float topFade = 1.0 - smoothstep(0.68, 1.0, hNorm);

  // 视角菲涅耳边缘发光
  float ndv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.1);

  float cellPulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.6 + cellRand * TAU));
  float energy =
    hexLine * (0.45 + 0.85 * scanBand + 0.4 * fresnel) +
    nodeSpark * 0.75 * cellPulse +
    groundContact * 1.15 +
    fresnel * 0.38;

  vec3 col = mix(uColor, vec3(1.0, 0.85, 0.55), scanBand * 0.35 + groundContact * 0.25) * energy;
  float alpha = clamp(energy * 0.68 * topFade, 0.0, 0.88);
  if (alpha < 0.01) discard;

  fragColor = vec4(col, alpha);
}
`;

export type GroundPulseHandle = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setState: (radius: number, colorHex: number, alert: boolean) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
};

export function createGroundPulseRing(): GroundPulseHandle {
  const geo = new THREE.PlaneGeometry(2, 2, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: GROUND_RING_VERT,
    fragmentShader: GROUND_RING_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
      uAlert: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.visible = false;
  mesh.renderOrder = 2;

  return {
    mesh,
    material,
    setState: (radius: number, colorHex: number, alert: boolean) => {
      const r = Math.max(0.45, radius);
      mesh.scale.set(r, 1, r);
      (material.uniforms.uColor.value as THREE.Color).setHex(colorHex);
      material.uniforms.uAlert.value = alert ? 1.0 : 0.0;
    },
    update: (timeSec: number) => {
      material.uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}

export type HexFenceHandle = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setDimensions: (radius: number, height: number, colorHex: number) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
};

export function createHexFenceBarrier(): HexFenceHandle {
  // 单位圆柱（y 在 [0, 1]，半径 1），通过 scale 适配任意设备外接体积
  const geo = new THREE.CylinderGeometry(1, 1, 1, 36, 1, true);
  geo.translate(0, 0.5, 0);

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: HEX_FENCE_VERT,
    fragmentShader: HEX_FENCE_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xef4444) },
      uHeight: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.visible = false;
  mesh.renderOrder = 3;

  return {
    mesh,
    material,
    setDimensions: (radius: number, height: number, colorHex: number) => {
      const r = Math.max(0.45, radius);
      const h = Math.max(0.8, height);
      mesh.scale.set(r, h, r);
      material.uniforms.uHeight.value = h;
      (material.uniforms.uColor.value as THREE.Color).setHex(colorHex);
    },
    update: (timeSec: number) => {
      material.uniforms.uTime.value = timeSec;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
