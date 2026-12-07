import * as THREE from 'three';
import { GLSL_HASH_AND_NOISE, GLSL_TILEABLE_NOISE } from './shaders/GlslCommon';

/**
 * 基于 gokayfem/glsl-studies (MIT) 算法实现的 GPU 离屏程序化 PBR 工业贴图烘焙器。
 * - 单次按需创建临时 WebGLRenderer 批量烘焙为纯内存 DataTexture，随即销毁临时 Context，
 *   不占用运行时 WebGL 上下文配额，无纹理文件依赖且支持无缝 RepeatWrapping。
 * - 若运行环境不支持 WebGL2（如无头测试），安全返回 null，由 MaterialLibrary 优雅降级。
 */

export type BakedBumpRoughPair = {
  bump: THREE.DataTexture;
  rough: THREE.DataTexture;
};

export type BakedPbrTriplet = {
  map: THREE.DataTexture;
  bump: THREE.DataTexture;
  rough: THREE.DataTexture;
};

export type IndustrialBakedTextures = {
  brushedMetal: BakedBumpRoughPair;
  castIron: BakedBumpRoughPair;
  powderCoat: BakedBumpRoughPair;
  galvanizedSpangle: BakedPbrTriplet;
  wetAsphalt: BakedPbrTriplet;
};

let cachedTextures: IndustrialBakedTextures | null | undefined;

const QUAD_VERT = /* glsl */ `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// 1. 精细拉丝不锈钢 / 车削金属 (源自 metals/lib/01_radial_turned_brushed_aluminum)
// R = bump, G = roughness
const BRUSHED_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  float fine = pnoise2(vec2(vUv.x * 8.0, vUv.y * 192.0), vec2(8.0, 192.0));
  float micro = pnoise2(vec2(vUv.x * 16.0, vUv.y * 384.0), vec2(16.0, 384.0));
  float macroRoll = 0.5 + 0.5 * sin(vUv.x * TAU * 2.0 + pnoise2(vUv * 12.0, vec2(12.0)) * 1.4);
  float streak = fine * 0.65 + micro * 0.35;
  float bump = clamp(0.32 + streak * 0.48 + (macroRoll - 0.5) * 0.06, 0.0, 1.0);
  float rough = clamp(0.20 + (1.0 - streak) * 0.22 + (1.0 - macroRoll) * 0.08, 0.14, 0.58);
  fragColor = vec4(bump, rough, bump, 1.0);
}
`;

// 2. 砂型铸铁肌理与铸造砂眼 (源自 metals/lib/05_sand_cast_iron_stipple_and_parting_line)
const CAST_IRON_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  float nMacro = pfbm2(vUv, 6.0);
  float nGrain = pnoise2(vUv * 64.0, vec2(64.0));
  vec3 pitCell = pvoronoi2(vUv * 28.0, 28.0, 0.85);
  float pit = smoothstep(0.18, 0.04, pitCell.y) * step(0.68, pitCell.z);
  float bump = clamp(0.54 + (nMacro - 0.5) * 0.28 + (nGrain - 0.5) * 0.34 - pit * 0.42, 0.0, 1.0);
  float rough = clamp(0.56 + (1.0 - nGrain) * 0.18 + pit * 0.24, 0.35, 0.95);
  fragColor = vec4(bump, rough, bump, 1.0);
}
`;

// 3. 静电喷塑微橘皮漆面 (源自 metals/lib/06_powder_coat_orange_peel_texture)
const POWDER_COAT_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  float peel1 = pnoise2(vUv * 36.0, vec2(36.0));
  float peel2 = pnoise2(vUv * 72.0 + vec2(11.3, 5.7), vec2(72.0));
  float dome = smoothstep(0.18, 0.85, peel1 * 0.68 + peel2 * 0.32);
  float bump = clamp(0.42 + (dome - 0.5) * 0.32, 0.0, 1.0);
  float rough = clamp(0.28 + (1.0 - dome) * 0.20, 0.18, 0.65);
  fragColor = vec4(bump, rough, bump, 1.0);
}
`;

// 4. 热镀锌晶花多晶反射 (源自 metals/lib/02_galvanized_zinc_spangle)
// Pass A: Albedo RGB; Pass B: Bump(R) + Rough(G)
const GALV_ALBEDO_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  vec3 v = pvoronoi2(vUv * 12.0, 12.0, 0.92);
  float cellId = v.z;
  float ang = cellId * TAU;
  vec2 dir = vec2(cos(ang), sin(ang));
  float facetWave = 0.5 + 0.5 * sin(dot(vUv * 160.0, dir) + cellId * 13.7);
  float grain = pfbm2(vUv, 16.0);
  float boundary = smoothstep(0.0, 0.045, v.x);
  float lum = mix(0.46, 0.84, cellId * 0.62 + facetWave * 0.24 + grain * 0.14);
  lum *= mix(0.74, 1.0, boundary);
  vec3 col = vec3(lum * 0.94, lum * 0.97, lum * 1.02);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const GALV_SURFACE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  vec3 v = pvoronoi2(vUv * 12.0, 12.0, 0.92);
  float cellId = v.z;
  float ang = cellId * TAU;
  vec2 dir = vec2(cos(ang), sin(ang));
  float facetWave = 0.5 + 0.5 * sin(dot(vUv * 160.0, dir) + cellId * 13.7);
  float boundary = smoothstep(0.0, 0.04, v.x);
  float bump = clamp(0.46 + (facetWave - 0.5) * 0.18 + (boundary - 1.0) * 0.22, 0.0, 1.0);
  float rough = clamp(0.22 + (1.0 - cellId) * 0.24 + (1.0 - boundary) * 0.22, 0.16, 0.68);
  fragColor = vec4(bump, rough, bump, 1.0);
}
`;

// 5. 雨夜微湿沥青与油膜反光工业地坪 (源自 urban/lib/04_wet_asphalt_puddle_and_oil_slick & 10)
const WET_ASPHALT_ALBEDO_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  float macro = pfbm2(vUv, 4.0);
  float agg = pnoise2(vUv * 96.0, vec2(96.0));
  float fine = pnoise2(vUv * 192.0, vec2(192.0));
  float puddle = smoothstep(0.49, 0.63, macro);

  // 石墨灰沥青 + 碎石骨料颗粒
  vec3 dryAsphalt = mix(vec3(0.085, 0.095, 0.115), vec3(0.16, 0.175, 0.20), agg * 0.65 + fine * 0.35);
  // 积水打湿后颜色变深且呈现微妙的工业微油膜彩虹干涉
  vec3 wetAsphalt = dryAsphalt * 0.44;
  float filmPhase = macro * 9.0 + pnoise2(vUv * 14.0, vec2(14.0)) * 2.4;
  vec3 oilIridescence = 0.5 + 0.5 * cos(filmPhase + vec3(0.0, 2.094, 4.188));
  float oilMask = puddle * smoothstep(0.55, 0.72, pfbm2(vUv + vec2(0.31, 0.17), 6.0));
  vec3 col = mix(dryAsphalt, wetAsphalt, puddle * 0.85);
  col += oilIridescence * oilMask * 0.085;

  // 地坪 2x2 弹性体伸缩缝
  float seamX = smoothstep(0.009, 0.002, abs(fract(vUv.x * 2.0 + 0.5) - 0.5));
  float seamY = smoothstep(0.009, 0.002, abs(fract(vUv.y * 2.0 + 0.5) - 0.5));
  float seam = max(seamX, seamY);
  col = mix(col, vec3(0.035, 0.04, 0.05), seam * 0.88);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const WET_ASPHALT_SURFACE_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 fragColor;
${GLSL_HASH_AND_NOISE}
${GLSL_TILEABLE_NOISE}
void main() {
  float macro = pfbm2(vUv, 4.0);
  float agg = pnoise2(vUv * 96.0, vec2(96.0));
  float puddle = smoothstep(0.49, 0.63, macro);
  float seamX = smoothstep(0.009, 0.002, abs(fract(vUv.x * 2.0 + 0.5) - 0.5));
  float seamY = smoothstep(0.009, 0.002, abs(fract(vUv.y * 2.0 + 0.5) - 0.5));
  float seam = max(seamX, seamY);

  // 水洼处微表面被水膜填平 (bump 趋近中位 0.5，roughness 降至镜面微反光 0.08)
  float dryBump = 0.42 + agg * 0.44;
  float bump = mix(dryBump, 0.50, puddle * 0.92);
  bump = mix(bump, 0.18, seam * 0.85);

  float rough = mix(0.76 - agg * 0.18, 0.07, puddle);
  rough = mix(rough, 0.55, seam);

  fragColor = vec4(clamp(bump, 0.0, 1.0), clamp(rough, 0.04, 0.96), bump, 1.0);
}
`;

function makeGrayscaleDataTexture(
  src: Uint8Array,
  size: number,
  channelOffset: 0 | 1 | 2,
  repeat: [number, number],
): THREE.DataTexture {
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = src[i * 4 + channelOffset];
    out[i * 4] = v;
    out[i * 4 + 1] = v;
    out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeColorDataTexture(
  src: Uint8Array,
  size: number,
  repeat: [number, number],
): THREE.DataTexture {
  const out = new Uint8Array(src);
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function getBakedIndustrialTextures(): IndustrialBakedTextures | null {
  if (cachedTextures !== undefined) return cachedTextures;
  if (typeof document === 'undefined') {
    cachedTextures = null;
    return null;
  }

  let renderer: THREE.WebGLRenderer | null = null;
  const disposables: Array<{ dispose: () => void }> = [];

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!renderer.capabilities.isWebGL2) {
      renderer.dispose();
      cachedTextures = null;
      return null;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    disposables.push(quadGeo);

    const renderShader = (fragSrc: string, size: number): Uint8Array => {
      const rt = new THREE.WebGLRenderTarget(size, size, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      });
      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: QUAD_VERT,
        fragmentShader: fragSrc,
      });
      const mesh = new THREE.Mesh(quadGeo, mat);
      scene.add(mesh);
      renderer!.setRenderTarget(rt);
      renderer!.setSize(size, size, false);
      renderer!.render(scene, camera);
      const buf = new Uint8Array(size * size * 4);
      renderer!.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      renderer!.setRenderTarget(null);
      scene.remove(mesh);
      mat.dispose();
      rt.dispose();
      return buf;
    };

    const brushedBuf = renderShader(BRUSHED_FRAG, 256);
    const castBuf = renderShader(CAST_IRON_FRAG, 256);
    const powderBuf = renderShader(POWDER_COAT_FRAG, 256);
    const galvAlbBuf = renderShader(GALV_ALBEDO_FRAG, 256);
    const galvSurfBuf = renderShader(GALV_SURFACE_FRAG, 256);
    const asphaltAlbBuf = renderShader(WET_ASPHALT_ALBEDO_FRAG, 512);
    const asphaltSurfBuf = renderShader(WET_ASPHALT_SURFACE_FRAG, 512);

    cachedTextures = {
      brushedMetal: {
        bump: makeGrayscaleDataTexture(brushedBuf, 256, 0, [2, 3]),
        rough: makeGrayscaleDataTexture(brushedBuf, 256, 1, [2, 3]),
      },
      castIron: {
        bump: makeGrayscaleDataTexture(castBuf, 256, 0, [4, 4]),
        rough: makeGrayscaleDataTexture(castBuf, 256, 1, [4, 4]),
      },
      powderCoat: {
        bump: makeGrayscaleDataTexture(powderBuf, 256, 0, [4, 4]),
        rough: makeGrayscaleDataTexture(powderBuf, 256, 1, [4, 4]),
      },
      galvanizedSpangle: {
        map: makeColorDataTexture(galvAlbBuf, 256, [3, 3]),
        bump: makeGrayscaleDataTexture(galvSurfBuf, 256, 0, [3, 3]),
        rough: makeGrayscaleDataTexture(galvSurfBuf, 256, 1, [3, 3]),
      },
      wetAsphalt: {
        map: makeColorDataTexture(asphaltAlbBuf, 512, [6, 5]),
        bump: makeGrayscaleDataTexture(asphaltSurfBuf, 512, 0, [6, 5]),
        rough: makeGrayscaleDataTexture(asphaltSurfBuf, 512, 1, [6, 5]),
      },
    };
    return cachedTextures;
  } catch {
    cachedTextures = null;
    return null;
  } finally {
    for (const d of disposables) d.dispose();
    if (renderer) {
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // ignore
      }
    }
  }
}
