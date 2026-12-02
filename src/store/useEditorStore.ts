import { useMemo } from 'react';
import { create } from 'zustand';
import type { CatalogKind } from '../domain/catalog';
import type {
  CameraBookmark,
  PipeEdge,
  SceneActionConfig,
  StudioMode,
  TransformTool,
} from '../domain/schema';
import {
  ACTIVE_THEME_KEY,
  applyThemeTokens,
  BUILTIN_THEMES,
  CUSTOM_THEMES_KEY,
  loadCustomThemes,
  resolveThemeById,
  saveCustomThemes,
  type StudioTheme,
} from '../domain/themes';

export type CameraPresetView = 'iso' | 'top' | 'front' | 'focus';
export type DashboardLeftTab = 'elements' | 'templates' | 'layers';
export type DashboardRightTab = 'style' | 'data' | 'chart' | 'scene';

type EditorState = {
  mode: StudioMode;
  tool: TransformTool;
  selectedNodeId: string | null;
  selectedPipeId: string | null;
  pipeMedium: PipeEdge['medium'];
  snapEnabled: boolean;
  snapStep: number;
  canvasLocked: boolean;
  showLabels: boolean;
  showGrid: boolean;
  leftTab: 'assets' | 'outline';
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  themeModalOpen: boolean;
  editingThemeId: string | null;
  dataSourceModalOpen: boolean;
  publishModalOpen: boolean;
  shortcutsModalOpen: boolean;
  runtimeLockedPreview: boolean;
  runtimeHideChrome: boolean;
  /** 独立预览 / SCADA 桥接下的临时运行态主题，不覆盖用户全局 localStorage 主题 */
  runtimeThemeOverride: StudioTheme | null;

  // 大屏低代码组态编辑态
  selectedWidgetId: string | null;
  selectedElementId: string | null;
  dashboardLeftTab: DashboardLeftTab;
  dashboardRightTab: DashboardRightTab;
  dashboardLeftOpen: boolean;
  dashboardRightOpen: boolean;
  dashboardSceneLock: boolean;
  highlightedSection: string | null;
  sceneActionCommand: { seq: number; action: SceneActionConfig } | null;

  themeId: string;
  customThemes: StudioTheme[];

  draggingCatalogKind: CatalogKind | null;
  cameraCommand: { seq: number; view?: CameraPresetView; bookmark?: CameraBookmark } | null;

  turbojetUi: {
    nodeId: string;
    spin: boolean;
    explode: boolean;
    cutaway: boolean;
    partLabel: string | null;
  } | null;

  setMode: (mode: StudioMode) => void;
  setTool: (tool: TransformTool) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedPipeId: (id: string | null) => void;
  setPipeMedium: (medium: PipeEdge['medium']) => void;
  toggleSnap: () => void;
  setSnapStep: (step: number) => void;
  toggleCanvasLock: () => void;
  setCanvasLocked: (locked: boolean) => void;
  toggleLabels: () => void;
  toggleGrid: () => void;
  setLeftTab: (tab: 'assets' | 'outline') => void;
  setLeftPanelOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setThemeModalOpen: (open: boolean) => void;
  openThemeModal: (editingThemeId?: string | null) => void;
  setDataSourceModalOpen: (open: boolean) => void;
  setPublishModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setRuntimePreviewFlags: (locked: boolean, hideChrome?: boolean) => void;
  setRuntimeThemeOverride: (theme: StudioTheme | null) => void;
  importCustomThemeIfMissing: (theme: StudioTheme) => void;
  setSelectedWidgetId: (id: string | null) => void;
  setSelectedElementId: (widgetId: string | null, elementId: string | null) => void;
  setDashboardLeftTab: (tab: DashboardLeftTab) => void;
  setDashboardRightTab: (tab: DashboardRightTab) => void;
  setDashboardLeftOpen: (open: boolean) => void;
  setDashboardRightOpen: (open: boolean) => void;
  toggleDashboardSceneLock: () => void;
  setDashboardSceneLock: (locked: boolean) => void;
  setHighlightedSection: (section: string | null) => void;
  dispatchSceneAction: (action: SceneActionConfig) => void;
  setThemeId: (id: string) => void;
  saveCustomTheme: (theme: StudioTheme) => void;
  deleteCustomTheme: (id: string) => void;
  setDraggingCatalogKind: (kind: CatalogKind | null) => void;
  triggerCameraView: (view: CameraPresetView) => void;
  triggerBookmark: (bookmark: CameraBookmark) => void;
  setTurbojetUi: (ui: EditorState['turbojetUi']) => void;
};

function loadSavedThemeId(): string {
  try {
    return localStorage.getItem(ACTIVE_THEME_KEY) || 'industrial-dark';
  } catch {
    return 'industrial-dark';
  }
}

function loadInitialEditorPrefs(): { snapStep: number; showLabels: boolean; showGrid: boolean } {
  try {
    const raw = localStorage.getItem('plant-studio:preferences:v1');
    if (!raw) return { snapStep: 0.25, showLabels: true, showGrid: true };
    const p = JSON.parse(raw) as { defaultSnapStep?: number; defaultShowLabels?: boolean; defaultShowGrid?: boolean };
    return {
      snapStep: typeof p.defaultSnapStep === 'number' ? p.defaultSnapStep : 0.25,
      showLabels: typeof p.defaultShowLabels === 'boolean' ? p.defaultShowLabels : true,
      showGrid: typeof p.defaultShowGrid === 'boolean' ? p.defaultShowGrid : true,
    };
  } catch {
    return { snapStep: 0.25, showLabels: true, showGrid: true };
  }
}

const initialEditorPrefs = loadInitialEditorPrefs();

function saveActiveThemeId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_THEME_KEY, id);
  } catch {
    // ignore storage errors
  }
}

const initialCustomThemes = loadCustomThemes();
const initialTheme = resolveThemeById(loadSavedThemeId(), initialCustomThemes);
applyThemeTokens(initialTheme);

let camSeq = 1;
let actionSeq = 1;

export const useEditorStore = create<EditorState>((set, get) => ({
  mode: 'studio',
  tool: 'select',
  selectedNodeId: null,
  selectedPipeId: null,
  pipeMedium: 'gas',
  snapEnabled: true,
  snapStep: initialEditorPrefs.snapStep,
  canvasLocked: false,
  showLabels: initialEditorPrefs.showLabels,
  showGrid: initialEditorPrefs.showGrid,
  leftTab: 'assets',
  leftPanelOpen: true,
  rightPanelOpen: true,
  themeModalOpen: false,
  editingThemeId: null,
  dataSourceModalOpen: false,
  publishModalOpen: false,
  shortcutsModalOpen: false,
  runtimeLockedPreview: false,
  runtimeHideChrome: false,
  runtimeThemeOverride: null,

  selectedWidgetId: null,
  selectedElementId: null,
  dashboardLeftTab: 'elements',
  dashboardRightTab: 'style',
  dashboardLeftOpen: true,
  dashboardRightOpen: true,
  dashboardSceneLock: false,
  highlightedSection: null,
  sceneActionCommand: null,

  themeId: initialTheme.id,
  customThemes: initialCustomThemes,

  draggingCatalogKind: null,
  cameraCommand: null,
  turbojetUi: null,

  setMode: (mode) => set({ mode }),
  setTool: (tool) => set({ tool }),
  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId, selectedPipeId: null }),
  setSelectedPipeId: (selectedPipeId) => set({ selectedPipeId, selectedNodeId: null }),
  setPipeMedium: (pipeMedium) => set({ pipeMedium }),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  setSnapStep: (snapStep) => set({ snapStep }),
  toggleCanvasLock: () => set((s) => ({ canvasLocked: !s.canvasLocked })),
  setCanvasLocked: (canvasLocked) => set({ canvasLocked }),
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  setLeftTab: (leftTab) => set({ leftTab }),
  setLeftPanelOpen: (leftPanelOpen) => set({ leftPanelOpen }),
  setRightPanelOpen: (rightPanelOpen) => set({ rightPanelOpen }),
  setThemeModalOpen: (themeModalOpen) =>
    set((s) => ({ themeModalOpen, editingThemeId: themeModalOpen ? s.editingThemeId : null })),
  openThemeModal: (editingThemeId = null) => set({ themeModalOpen: true, editingThemeId }),
  setDataSourceModalOpen: (dataSourceModalOpen) => set({ dataSourceModalOpen }),
  setPublishModalOpen: (publishModalOpen) => set({ publishModalOpen }),
  setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),
  setRuntimePreviewFlags: (runtimeLockedPreview, runtimeHideChrome = false) =>
    set({ runtimeLockedPreview, runtimeHideChrome }),
  setRuntimeThemeOverride: (runtimeThemeOverride) => {
    if (runtimeThemeOverride) {
      applyThemeTokens(runtimeThemeOverride);
      set({ runtimeThemeOverride });
      return;
    }
    const globalTheme = resolveThemeById(get().themeId, get().customThemes);
    applyThemeTokens(globalTheme);
    set({ runtimeThemeOverride: null });
  },
  importCustomThemeIfMissing: (theme) => {
    if (!theme?.id) return;
    if (BUILTIN_THEMES.some((t) => t.id === theme.id)) return;
    const cur = get().customThemes;
    if (cur.some((t) => t.id === theme.id)) return;
    const nextCustom = [...cur, { ...theme, isCustom: true }];
    saveCustomThemes(nextCustom);
    set({ customThemes: nextCustom });
  },
  setSelectedWidgetId: (selectedWidgetId) => set({ selectedWidgetId, selectedElementId: null }),
  setSelectedElementId: (selectedWidgetId, selectedElementId) =>
    set({ selectedWidgetId, selectedElementId }),
  setDashboardLeftTab: (dashboardLeftTab) => set({ dashboardLeftTab }),
  setDashboardRightTab: (dashboardRightTab) => set({ dashboardRightTab }),
  setDashboardLeftOpen: (dashboardLeftOpen) => set({ dashboardLeftOpen }),
  setDashboardRightOpen: (dashboardRightOpen) => set({ dashboardRightOpen }),
  toggleDashboardSceneLock: () => set((s) => ({ dashboardSceneLock: !s.dashboardSceneLock })),
  setDashboardSceneLock: (dashboardSceneLock) => set({ dashboardSceneLock }),
  setHighlightedSection: (highlightedSection) => set({ highlightedSection }),
  dispatchSceneAction: (action) => set({ sceneActionCommand: { seq: actionSeq++, action } }),

  setThemeId: (id) => {
    const theme = resolveThemeById(id, get().customThemes);
    saveActiveThemeId(theme.id);
    if (!get().runtimeThemeOverride) {
      applyThemeTokens(theme);
    }
    set({ themeId: theme.id });
  },

  saveCustomTheme: (theme) => {
    const normalized: StudioTheme = { ...theme, isCustom: true };
    const existing = get().customThemes;
    const exists = existing.some((t) => t.id === normalized.id);
    const nextCustom = exists
      ? existing.map((t) => (t.id === normalized.id ? normalized : t))
      : [...existing, normalized];
    saveCustomThemes(nextCustom);
    saveActiveThemeId(normalized.id);
    if (!get().runtimeThemeOverride) {
      applyThemeTokens(normalized);
    }
    set({ customThemes: nextCustom, themeId: normalized.id });
  },

  deleteCustomTheme: (id) => {
    const nextCustom = get().customThemes.filter((t) => t.id !== id);
    saveCustomThemes(nextCustom);
    const fallbackId = get().themeId === id ? 'industrial-dark' : get().themeId;
    const theme = resolveThemeById(fallbackId, nextCustom);
    saveActiveThemeId(theme.id);
    if (!get().runtimeThemeOverride) {
      applyThemeTokens(theme);
    }
    set((s) => ({
      customThemes: nextCustom,
      themeId: theme.id,
      editingThemeId: s.editingThemeId === id ? null : s.editingThemeId,
    }));
  },

  setDraggingCatalogKind: (draggingCatalogKind) => set({ draggingCatalogKind }),
  triggerCameraView: (view) => set({ cameraCommand: { seq: camSeq++, view } }),
  triggerBookmark: (bookmark) => set({ cameraCommand: { seq: camSeq++, bookmark } }),
  setTurbojetUi: (turbojetUi) => set({ turbojetUi }),
}));

export function getEffectiveTheme(state = useEditorStore.getState()): StudioTheme {
  return state.runtimeThemeOverride ?? resolveThemeById(state.themeId, state.customThemes);
}

export function useEffectiveTheme(): StudioTheme {
  const runtimeThemeOverride = useEditorStore((s) => s.runtimeThemeOverride);
  const themeId = useEditorStore((s) => s.themeId);
  const customThemes = useEditorStore((s) => s.customThemes);
  return useMemo(
    () => runtimeThemeOverride ?? resolveThemeById(themeId, customThemes),
    [runtimeThemeOverride, themeId, customThemes],
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== ACTIVE_THEME_KEY && e.key !== CUSTOM_THEMES_KEY) return;
    const nextCustom = loadCustomThemes();
    const nextTheme = resolveThemeById(loadSavedThemeId(), nextCustom);
    const state = useEditorStore.getState();
    if (!state.runtimeThemeOverride) {
      applyThemeTokens(nextTheme);
    }
    useEditorStore.setState({ customThemes: nextCustom, themeId: nextTheme.id });
  });
}
