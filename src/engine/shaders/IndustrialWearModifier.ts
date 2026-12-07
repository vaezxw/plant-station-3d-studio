import * as THREE from 'three';

/**
 * 源自 gokayfem/glsl-studies:
 * - wear/lib/12_rust_spread.glsl（沿边缘缝隙扩散的铁锈斑驳、点蚀与漆面剥落）
 * - thermal/lib/02_steel_heat_tempering_oxide_band.glsl（铁氧化薄膜干涉热变色）
 */

export type IndustrialWearHandle = {
  setState: (wearLevel: number, heatLevel: number) => void;
  syncTransform: () => void;
};

const SKIP_MAT_NAMES = new Set([
  'mat:glass',
  'mat:zennerGlass',
  'mat:dial',
  'mat:screen',
  'mat:meterCounter',
  'mat:nameplate',
  'mat:hazardStripe',
  'mat:lampGreen',
  'mat:lampAmber',
  'mat:lampRed',
]);

function shouldInjectWear(mesh: THREE.Mesh, mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
  if (mat.transparent || mat.opacity < 0.99) return false;
  if (mesh.name === 'dial-face' || Boolean(mesh.userData?.zennerPrintedPanel)) return false;
  if (mat.name.startsWith('mat:zennerTex') || SKIP_MAT_NAMES.has(mat.name)) return false;
  if (mat.emissiveMap) return false;
  return true;
}

export function attachIndustrialWearModifier(root: THREE.Object3D): IndustrialWearHandle {
  const sharedWear = { value: 0 };
  const sharedHeat = { value: 0 };
  const sharedInvRoot = { value: new THREE.Matrix4() };

  const syncTransform = () => {
    root.updateMatrixWorld(true);
    sharedInvRoot.value.copy(root.matrixWorld).invert();
  };
  syncTransform();

  const seenMats = new Set<THREE.MeshStandardMaterial>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!shouldInjectWear(obj, m) || seenMats.has(m)) continue;
      seenMats.add(m);
      if (m.userData.__wearInjected || m.userData.__heatTemperingInjected) continue;
      m.userData.__wearInjected = true;

      const prevCompile = m.onBeforeCompile;
      const prevKey = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
      m.customProgramCacheKey = () => `${prevKey}|industrial-wear-v1`;

      m.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile(shader, renderer);

        shader.uniforms.uWearLevel = sharedWear;
        shader.uniforms.uWearHeat = sharedHeat;
        shader.uniforms.uInvWearRoot = sharedInvRoot;

        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform mat4 uInvWearRoot;
            varying vec3 vWearLocalPos;
            varying vec3 vWearLocalNormal;
            `,
          )
          .replace(
            '#include <begin_vertex>',
            /* glsl */ `
            #include <begin_vertex>
            vWearLocalPos = (uInvWearRoot * modelMatrix * vec4(transformed, 1.0)).xyz;
            vWearLocalNormal = normalize(mat3(uInvWearRoot * modelMatrix) * objectNormal);
            `,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            /* glsl */ `
            #include <common>
            uniform float uWearLevel;
            uniform float uWearHeat;
            varying vec3 vWearLocalPos;
            varying vec3 vWearLocalNormal;

            float wearHash13(vec3 q) {
              q = fract(q * 0.1031);
              q += dot(q, q.zyx + 31.32);
              return fract((q.x + q.y) * q.z);
            }

            float wearNoise3(vec3 p) {
              vec3 i = floor(p);
              vec3 f = p - i;
              f = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(
                  mix(wearHash13(i), wearHash13(i + vec3(1.0, 0.0, 0.0)), f.x),
                  mix(wearHash13(i + vec3(0.0, 1.0, 0.0)), wearHash13(i + vec3(1.0, 1.0, 0.0)), f.x),
                  f.y
                ),
                mix(
                  mix(wearHash13(i + vec3(0.0, 0.0, 1.0)), wearHash13(i + vec3(1.0, 0.0, 1.0)), f.x),
                  mix(wearHash13(i + vec3(0.0, 1.0, 1.0)), wearHash13(i + vec3(1.0, 1.0, 1.0)), f.x),
                  f.y
                ),
                f.z
              );
            }

            float wearFbm3(vec3 p) {
              float s = 0.0;
              float a = 0.5;
              for (int i = 0; i < 3; i++) {
                s += a * wearNoise3(p);
                p = p * 2.05 + vec3(7.1, 13.7, 3.3);
                a *= 0.5;
              }
              return s;
            }

            vec3 wearOxideSpectrum(float s) {
              vec3 col = vec3(0.76, 0.78, 0.81);
              col = mix(col, vec3(0.84, 0.74, 0.44), smoothstep(0.10, 0.25, s));
              col = mix(col, vec3(0.68, 0.37, 0.12), smoothstep(0.25, 0.45, s));
              col = mix(col, vec3(0.46, 0.11, 0.28), smoothstep(0.45, 0.65, s));
              col = mix(col, vec3(0.11, 0.24, 0.62), smoothstep(0.65, 0.85, s));
              return col;
            }
            `,
          )
          .replace(
            '#include <color_fragment>',
            /* glsl */ `
            #include <color_fragment>
            float wearMaskVal = 0.0;
            if (uWearLevel > 0.005) {
              float macroN = wearFbm3(vWearLocalPos * 4.5);
              float gritN = wearNoise3(vWearLocalPos * 28.0);
              // 底部与朝上平面更易积灰锈蚀
              float lowZone = smoothstep(1.2, 0.0, vWearLocalPos.y) * 0.28;
              float upFace = max(0.0, vWearLocalNormal.y) * 0.14;
              float field = macroN * 0.72 + gritN * 0.28 + lowZone + upFace;
              float thresh = mix(1.08, 0.22, clamp(uWearLevel, 0.0, 1.0));
              wearMaskVal = smoothstep(thresh, thresh - 0.16, field);
              // 已锈蚀边界微弱暗色氧化边缘 + 红褐铁锈本体
              float rimLip = smoothstep(0.12, 0.55, wearMaskVal) * (1.0 - smoothstep(0.6, 1.0, wearMaskVal));
              vec3 rustCol = mix(vec3(0.15, 0.075, 0.055), vec3(0.55, 0.23, 0.095), smoothstep(0.25, 0.78, macroN + 0.22 * (gritN - 0.5)));
              rustCol *= (0.78 + 0.36 * gritN);
              diffuseColor.rgb *= (1.0 - 0.25 * rimLip);
              diffuseColor.rgb = mix(diffuseColor.rgb, rustCol, wearMaskVal * 0.92);
            }
            if (uWearHeat > 0.005) {
              float hWave = wearFbm3(vWearLocalPos * 3.8);
              float hCoord = clamp((0.35 + 0.65 * hWave) * uWearHeat, 0.0, 1.0);
              vec3 heatTint = wearOxideSpectrum(hCoord);
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * heatTint * 1.25, uWearHeat * 0.78);
            }
            `,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            /* glsl */ `
            #include <roughnessmap_fragment>
            if (uWearLevel > 0.005) {
              roughnessFactor = mix(roughnessFactor, 0.94, wearMaskVal * 0.85);
            }
            `,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            /* glsl */ `
            #include <metalnessmap_fragment>
            if (uWearLevel > 0.005) {
              metalnessFactor = mix(metalnessFactor, 0.08, wearMaskVal * 0.88);
            }
            `,
          );
      };
      m.needsUpdate = true;
    }
  });

  return {
    setState: (wearLevel: number, heatLevel: number) => {
      sharedWear.value = Math.max(0, Math.min(1, wearLevel));
      sharedHeat.value = Math.max(0, Math.min(1, heatLevel));
    },
    syncTransform,
  };
}
