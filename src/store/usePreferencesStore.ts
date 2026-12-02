import { create } from 'zustand';
import type { StudioTheme } from '../domain/themes';
import { useEditorStore } from './useEditorStore';
import { useRbacStore, type SystemBrandSettings } from './useRbacStore';

export type RenderQualityPreset = 'performance' | 'balanced' | 'ultra' | 'custom';
export type SnapStepOption = 0.1 | 0.25 | 0.5 | 1;
export type AutoSaveIntervalSec = 60 | 180 | 300;
export type HistoryStepsOption = 20 | 50 | 100;
export type SimIntervalOption = 500 | 1000 | 1500 | 3000;

export type PlatformPreferences = {
  renderQuality: RenderQualityPreset;
  maxDpr: 1 | 1.5 | 2;
  shadowsEnabled: boolean;
  exposure: number;
  showPerfStats: boolean;
  defaultSnapStep: SnapStepOption;
  defaultShowGrid: boolean;
  defaultShowLabels: boolean;
  autoSaveEnabled: boolean;
  autoSaveIntervalSec: AutoSaveIntervalSec;
  maxHistorySteps: HistoryStepsOption;
  simIntervalMs: SimIntervalOption;
};

const PREFS_KEY = 'plant-studio:preferences:v1';

export const DEFAULT_PREFERENCES: PlatformPreferences = {
  renderQuality: 'balanced',
  maxDpr: 2,
  shadowsEnabled: true,
  exposure: 1.08,
  showPerfStats: false,
  defaultSnapStep: 0.25,
  defaultShowGrid: true,
  defaultShowLabels: true,
  autoSaveEnabled: false,
  autoSaveIntervalSec: 180,
  maxHistorySteps: 50,
  simIntervalMs: 1500,
};

export const RENDER_QUALITY_PRESETS: Record<
  Exclude<RenderQualityPreset, 'custom'>,
  { label: string; desc: string; maxDpr: 1 | 1.5 | 2; shadowsEnabled: boolean; exposure: number }
> = {
  performance: {
    label: '流畅优先',
    desc: '1.0x 分辨率 · 关闭实时阴影，适合集成显卡或超多设备场景',
    maxDpr: 1,
    shadowsEnabled: false,
    exposure: 1.12,
  },
  balanced: {
    label: '标准均衡',
    desc: '最高 2.0x DPR · 开启柔和阴影，兼顾工业材质细节与流畅帧率',
    maxDpr: 2,
    shadowsEnabled: true,
    exposure: 1.08,
  },
  ultra: {
    label: '超清展示',
    desc: '最高 2.0x DPR · 实时软阴影 + 提亮曝光，适合大屏汇报展示',
    maxDpr: 2,
    shadowsEnabled: true,
    exposure: 1.18,
  },
};

function loadPreferences(): PlatformPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<PlatformPreferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function savePreferences(prefs: PlatformPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

type PreferencesState = {
  prefs: PlatformPreferences;
  updatePreferences: (patch: Partial<PlatformPreferences>) => void;
  applyRenderPreset: (preset: Exclude<RenderQualityPreset, 'custom'>) => void;
  resetPreferences: () => void;
};

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  prefs: loadPreferences(),

  updatePreferences: (patch) => {
    const merged: PlatformPreferences = { ...get().prefs, ...patch };
    if (
      ('maxDpr' in patch || 'shadowsEnabled' in patch || 'exposure' in patch) &&
      !('renderQuality' in patch)
    ) {
      merged.renderQuality = 'custom';
    }
    savePreferences(merged);
    set({ prefs: merged });

    if ('defaultSnapStep' in patch && patch.defaultSnapStep) {
      useEditorStore.getState().setSnapStep(patch.defaultSnapStep);
    }
  },

  applyRenderPreset: (preset) => {
    const cfg = RENDER_QUALITY_PRESETS[preset];
    const next: PlatformPreferences = {
      ...get().prefs,
      renderQuality: preset,
      maxDpr: cfg.maxDpr,
      shadowsEnabled: cfg.shadowsEnabled,
      exposure: cfg.exposure,
    };
    savePreferences(next);
    set({ prefs: next });
  },

  resetPreferences: () => {
    const next = { ...DEFAULT_PREFERENCES };
    savePreferences(next);
    set({ prefs: next });
    useEditorStore.getState().setSnapStep(next.defaultSnapStep);
  },
}));

export type PlatformConfigBundle = {
  version: 1;
  exportedAt: string;
  systemConfig: SystemBrandSettings;
  preferences: PlatformPreferences;
  activeThemeId: string;
  customThemes: StudioTheme[];
};

export function exportPlatformConfigBundle(): PlatformConfigBundle {
  const editor = useEditorStore.getState();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    systemConfig: useRbacStore.getState().systemConfig,
    preferences: usePreferencesStore.getState().prefs,
    activeThemeId: editor.themeId,
    customThemes: editor.customThemes,
  };
}

export async function importPlatformConfigBundle(raw: unknown): Promise<void> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('配置文件格式无效');
  }
  const bundle = raw as Partial<PlatformConfigBundle>;
  if (bundle.version !== 1) {
    throw new Error('不支持的配置文件版本');
  }

  if (Array.isArray(bundle.customThemes)) {
    const ed = useEditorStore.getState();
    for (const t of bundle.customThemes) {
      if (t && typeof t.id === 'string' && t.tokens && t.scene3d) {
        ed.importCustomThemeIfMissing(t);
      }
    }
  }

  if (typeof bundle.activeThemeId === 'string' && bundle.activeThemeId) {
    useEditorStore.getState().setThemeId(bundle.activeThemeId);
  }

  if (bundle.preferences && typeof bundle.preferences === 'object') {
    usePreferencesStore.getState().updatePreferences(bundle.preferences);
  }

  if (bundle.systemConfig && typeof bundle.systemConfig === 'object') {
    await useRbacStore.getState().saveSystemConfigRemote(bundle.systemConfig);
  }
}
