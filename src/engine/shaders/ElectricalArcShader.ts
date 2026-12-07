import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE } from './GlslCommon';

/**
 * 源自 gokayfem/glsl-studies:
 * - thermal/lib/10_corona_discharge_on_high_voltage_tip.glsl（高压电晕/电弧告警放电）
 * - thermal/lib/09_welding_arc_and_molten_slag_pool.glsl（工业焊接弧光与飞溅火花）
 */

const VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uMode; // 0 = 高压蓝紫电弧, 1 = 工业焊接金白弧光火花

in vec2 vUv;
out vec4 fragColor;

${GLSL_HASH_AND_NOISE}

float triWave(float x) {
  return abs(fract(x) - 0.5) * 4.0 - 1.0;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  float t = uTime;
  vec3 col = vec3(0.0);

  if (uMode < 0.5) {
    // 高压电弧/电晕丝 (4 道动态跳变分支电弧)
    float arcAccum = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float stepT = floor(t * 14.0 + fi * 3.1);
      float ang = hash11(stepT + fi * 17.3) * TAU;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 perp = vec2(-dir.y, dir.x);
      float proj = dot(p, dir);
      float lat = dot(p, perp);
      if (proj > 0.0 && proj < 0.92) {
        float kink = triWave(proj * 6.5 + stepT * 0.71) * 0.09
                   + triWave(proj * 15.0 - t * 18.0 + fi) * 0.035;
        float d = abs(lat - kink * smoothstep(0.0, 0.3, proj));
        float bolt = exp(-d * 48.0) * smoothstep(0.92, 0.25, proj);
        arcAccum += bolt;
      }
    }
    float coronaCore = exp(-r * 6.5) * (0.75 + 0.25 * sin(t * 37.0));
    vec3 electricBlue = vec3(0.32, 0.58, 1.0);
    vec3 violetPlasma = vec3(0.66, 0.30, 1.0);
    col = mix(violetPlasma, vec3(0.92, 0.97, 1.0), clamp(arcAccum * 0.65, 0.0, 1.0)) * arcAccum * 1.65;
    col += mix(electricBlue, vec3(1.0), 0.45) * coronaCore * 1.1;
  } else {
    // 焊接强弧光与飞溅熔融火花
    float duty = smoothstep(0.15, 0.45, sin(t * 2.1) * 0.5 + 0.5);
    float flicker = (0.65 + 0.35 * hash11(floor(t * 28.0))) * duty;
    float core = exp(-r * 8.5) * flicker;
    float halo = exp(-r * 3.2) * 0.55 * flicker;

    float sparks = 0.0;
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float spPhase = fract(t * (1.2 + 0.35 * hash11(fi * 7.1)) + fi * 0.19);
      float ang = hash11(fi * 19.3 + floor(t * 1.2 + fi * 0.19)) * TAU;
      vec2 spPos = vec2(cos(ang), sin(ang)) * spPhase * 0.85;
      spPos.y -= spPhase * spPhase * 0.35; // 重力抛物线
      float d = length(p - spPos);
      sparks += exp(-d * 55.0) * (1.0 - spPhase) * duty;
    }

    col = vec3(1.0, 0.96, 0.88) * core * 2.2
        + vec3(0.45, 0.72, 1.0) * halo
        + vec3(1.0, 0.55, 0.12) * sparks * 1.85;
  }

  float edgeFade = smoothstep(1.0, 0.72, r);
  col *= edgeFade;
  float alpha = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  if (alpha < 0.01) discard;
  fragColor = vec4(col, alpha);
}
`;

export type ElectricalArcHandle = {
  group: THREE.Group;
  setState: (active: boolean, mode: 'corona' | 'weld', scale: number, yPos: number) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
};

export function createElectricalArcFx(): ElectricalArcHandle {
  const geo = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uMode: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // 三片交叉公告板形成全视角 3D 体积感电弧/焊花
  const group = new THREE.Group();
  group.name = 'electrical-arc-fx';
  group.visible = false;
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(geo, material);
    p.rotation.y = (i * Math.PI) / 3;
    p.renderOrder = 7;
    p.userData.pickable = false;
    group.add(p);
  }

  return {
    group,
    setState: (active, mode, scale, yPos) => {
      group.visible = active;
      material.uniforms.uMode.value = mode === 'weld' ? 1.0 : 0.0;
      const s = Math.max(0.35, scale);
      group.scale.setScalar(s);
      group.position.set(0, yPos, 0);
    },
    update: (timeSec: number) => {
      if (group.visible) {
        material.uniforms.uTime.value = timeSec;
      }
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
