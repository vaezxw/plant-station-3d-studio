import { useEffect, useMemo, useState, type FC } from 'react';
import { AlertTriangle, Check, Pencil, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import {
  BUILTIN_THEMES,
  buildCustomTheme,
  getDefaultPaletteForMode,
  isModeBgMismatch,
  normalizeHex,
  resolveThemeById,
  type StudioTheme,
} from '../../domain/themes';
import { useEditorStore } from '../../store/useEditorStore';
import { useProjectStore } from '../../store/useProjectStore';
import { GlassSelect } from './GlassSelect';

const COLOR_SWATCHES_DARK = ['#38bdf8', '#22d3ee', '#34d399', '#f59e0b', '#a78bfa', '#f43f5e'];
const COLOR_SWATCHES_LIGHT = ['#2563eb', '#007aff', '#059669', '#d97706', '#7c3aed', '#e11d48'];

function stripCustomSuffix(title: string): string {
  return title.replace(/(\s*·\s*自定义)+$/u, '').trim();
}

const ThemeCustomizerModal: FC = () => {
  const open = useEditorStore((s) => s.themeModalOpen);
  const editingThemeId = useEditorStore((s) => s.editingThemeId);
  const themeId = useEditorStore((s) => s.themeId);
  const customThemes = useEditorStore((s) => s.customThemes);
  const setThemeModalOpen = useEditorStore((s) => s.setThemeModalOpen);
  const openThemeModal = useEditorStore((s) => s.openThemeModal);
  const setThemeId = useEditorStore((s) => s.setThemeId);
  const saveCustomTheme = useEditorStore((s) => s.saveCustomTheme);
  const deleteCustomTheme = useEditorStore((s) => s.deleteCustomTheme);

  const editingTarget = useMemo(
    () => (editingThemeId ? customThemes.find((t) => t.id === editingThemeId) ?? null : null),
    [editingThemeId, customThemes],
  );

  const [name, setName] = useState('');
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [accent, setAccent] = useState('#38bdf8');
  const [bgCanvas, setBgCanvas] = useState('#070b14');
  const [sceneBg, setSceneBg] = useState('#080d18');
  const [gridPrimary, setGridPrimary] = useState('#243b61');

  const syncFormFromTheme = (base: StudioTheme, asEdit: boolean) => {
    const defaults = getDefaultPaletteForMode(base.mode);
    setName(asEdit ? base.name : `${stripCustomSuffix(base.name) || '平台'} · 自定义`);
    setMode(base.mode);
    setAccent(normalizeHex(base.tokens.accent, defaults.accent));
    setBgCanvas(normalizeHex(base.tokens.bgCanvas, defaults.bgCanvas));
    setSceneBg(normalizeHex(base.scene3d.background, defaults.sceneBg));
    setGridPrimary(normalizeHex(base.scene3d.gridPrimary, defaults.gridPrimary));
  };

  useEffect(() => {
    if (!open) return;
    if (editingTarget) {
      syncFormFromTheme(editingTarget, true);
    } else {
      const active = resolveThemeById(themeId, customThemes);
      syncFormFromTheme(active, false);
    }
  }, [open, editingTarget, themeId, customThemes]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setThemeModalOpen]);

  const previewTheme = useMemo(
    () =>
      buildCustomTheme({
        id: editingTarget?.id ?? 'preview',
        name: name.trim() || '自定义主题',
        mode,
        accent,
        bgCanvas,
        sceneBg,
        gridPrimary,
      }),
    [editingTarget?.id, name, mode, accent, bgCanvas, sceneBg, gridPrimary],
  );

  const bgMismatch = isModeBgMismatch(mode, bgCanvas);
  const sceneMismatch = isModeBgMismatch(mode, sceneBg);

  if (!open) return null;

  const handleModeChange = (nextMode: 'dark' | 'light') => {
    setMode(nextMode);
    const defaults = getDefaultPaletteForMode(nextMode);
    if (isModeBgMismatch(nextMode, bgCanvas)) {
      setBgCanvas(defaults.bgCanvas);
    }
    if (isModeBgMismatch(nextMode, sceneBg)) {
      setSceneBg(defaults.sceneBg);
      setGridPrimary(defaults.gridPrimary);
    }
  };

  const handleResetModeDefaults = () => {
    const defaults = getDefaultPaletteForMode(mode);
    setAccent(defaults.accent);
    setBgCanvas(defaults.bgCanvas);
    setSceneBg(defaults.sceneBg);
    setGridPrimary(defaults.gridPrimary);
  };

  const syncProjectMetaTheme = (theme: StudioTheme) => {
    if (!useEditorStore.getState().runtimeThemeOverride) {
      useProjectStore.getState().updateProjectMeta({
        themeId: theme.id,
        customTheme: theme.isCustom ? theme : undefined,
      });
    }
  };

  const handleSelectRegistered = (t: StudioTheme) => {
    setThemeId(t.id);
    syncProjectMetaTheme(t);
  };

  const handleSave = () => {
    const next = buildCustomTheme({
      id: editingTarget?.id,
      name: name.trim() || '自定义主题',
      mode,
      accent,
      bgCanvas,
      sceneBg,
      gridPrimary,
    });
    saveCustomTheme(next);
    syncProjectMetaTheme(next);
    setThemeModalOpen(false);
  };

  const swatches = mode === 'light' ? COLOR_SWATCHES_LIGHT : COLOR_SWATCHES_DARK;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setThemeModalOpen(false);
      }}
    >
      <div className="w-[560px] max-w-full rounded-2xl bg-bg-elevated border border-border-strong shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              {editingTarget ? `编辑自定义主题 · ${editingTarget.name}` : '主题风格与自定义扩展'}
            </h3>
            {editingTarget ? (
              <button
                type="button"
                onClick={() => openThemeModal(null)}
                className="px-2 py-0.5 rounded-full text-[10px] border border-border-subtle bg-bg-canvas text-text-secondary hover:text-accent hover:border-border-strong transition"
              >
                切回新建模式
              </button>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setThemeModalOpen(false)}
            aria-label="关闭主题弹窗"
            className="p-1 rounded-lg hover:bg-bg-hover text-text-muted hover:text-text-primary transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* 已注册主题 */}
          <div>
            <div className="text-xs font-medium text-text-secondary mb-2 flex items-center justify-between">
              <span>已注册主题（全局及工程共享）</span>
              <span className="text-[10px] text-text-muted">点击立即应用，自定义主题支持编辑或删除</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[...BUILTIN_THEMES, ...customThemes].map((t) => {
                const active = t.id === themeId;
                const isEditingItem = editingTarget?.id === t.id;
                return (
                  <div
                    key={t.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition ${
                      isEditingItem
                        ? 'border-accent bg-accent-soft ring-1 ring-accent/40'
                        : active
                          ? 'border-border-strong bg-accent-soft'
                          : 'border-border-subtle bg-bg-canvas hover:bg-bg-hover'
                    }`}
                    onClick={() => handleSelectRegistered(t)}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-4 h-4 rounded-full border border-white/30 shrink-0 overflow-hidden flex">
                        <span className="w-1/2 h-full" style={{ background: t.tokens.bgCanvas }} />
                        <span className="w-1/2 h-full" style={{ background: t.tokens.accent }} />
                      </span>
                      <span className="text-xs font-medium text-text-primary truncate">{t.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {active ? <Check className="w-3.5 h-3.5 text-accent" /> : null}
                      {t.isCustom ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openThemeModal(t.id);
                            }}
                            className="p-1 rounded hover:bg-bg-elevated text-text-muted hover:text-accent transition"
                            title="编辑此自定义主题"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteCustomTheme(t.id);
                            }}
                            className="p-1 rounded hover:bg-red-500/20 text-text-muted hover:text-red-400 transition"
                            title="删除此自定义主题"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 新建或编辑自定义风格 */}
          <div className="border-t border-border-subtle pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-text-secondary">
                {editingTarget ? '修改自定义风格参数' : '新建自定义风格'}
              </div>
              <button
                type="button"
                onClick={handleResetModeDefaults}
                className="text-[11px] text-text-muted hover:text-accent flex items-center gap-1 transition"
              >
                <RotateCcw className="w-3 h-3" /> 按基调重置默认色
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-text-secondary space-y-1">
                <span>主题名称</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="输入自定义主题名称"
                  className="w-full h-8 px-2.5 rounded-lg bg-bg-canvas border border-border-subtle text-xs text-text-primary focus:outline-none focus:border-border-strong"
                />
              </label>
              <div className="text-xs text-text-secondary space-y-1">
                <span>明暗基调</span>
                <GlassSelect<'dark' | 'light'>
                  value={mode}
                  onChange={handleModeChange}
                  options={[
                    { value: 'dark', label: '深色大屏模式', hint: '深色底景 + 浅色高对比文字' },
                    { value: 'light', label: '浅色工程蓝图', hint: '浅色底景 + 深色高对比文字' },
                  ]}
                />
              </div>
            </div>

            {/* 核心 4 色定制 */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: '主强调色', val: accent, set: setAccent },
                { label: '界面底色', val: bgCanvas, set: setBgCanvas },
                { label: '3D 视口背景', val: sceneBg, set: setSceneBg },
                { label: '3D 网格主线', val: gridPrimary, set: setGridPrimary },
              ].map((c) => (
                <label
                  key={c.label}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-bg-canvas border border-border-subtle hover:border-border-strong text-[11px] text-text-secondary cursor-pointer transition"
                >
                  <input
                    type="color"
                    value={normalizeHex(c.val, '#38bdf8')}
                    onChange={(e) => c.set(e.target.value)}
                    className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                  />
                  <span className="font-medium">{c.label}</span>
                  <span className="font-mono text-[10px] text-text-muted uppercase">{c.val}</span>
                </label>
              ))}
            </div>

            {/* 强调色推荐色板 */}
            <div className="flex items-center justify-between gap-2 text-[11px] text-text-muted">
              <div className="flex items-center gap-1.5">
                <span>快捷强调色：</span>
                {swatches.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccent(hex)}
                    title={hex}
                    className={`w-4 h-4 rounded-full border transition ${
                      accent.toLowerCase() === hex.toLowerCase()
                        ? 'ring-2 ring-accent border-white scale-110'
                        : 'border-white/30 hover:scale-110'
                    }`}
                    style={{ background: hex }}
                  />
                ))}
              </div>
              <span className="text-[10px] hidden sm:inline">
                实体地坪材质请在 3D 右侧属性栏调整
              </span>
            </div>

            {bgMismatch || sceneMismatch ? (
              <div className="px-3 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-400 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  检测到所选底色与当前「{mode === 'light' ? '浅色' : '深色'}」文字基调亮度接近，可能导致文字对比度不足。可点击右上角「按基调重置默认色」自动修复。
                </span>
              </div>
            ) : null}

            {/* 实时配色对比度预览条 */}
            <div className="rounded-xl border border-border-subtle overflow-hidden grid grid-cols-2">
              <div
                className="p-3 flex items-center justify-between gap-2"
                style={{
                  background: previewTheme.tokens.bgCanvas,
                  color: previewTheme.tokens.textPrimary,
                }}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold truncate">UI 面板预览</div>
                  <div className="text-[10px] truncate" style={{ color: previewTheme.tokens.textSecondary }}>
                    自适应高对比文本
                  </div>
                </div>
                <span
                  className="px-2.5 py-1 rounded-md text-[10px] font-semibold shrink-0 shadow-sm"
                  style={{
                    background: previewTheme.tokens.accent,
                    color: previewTheme.tokens.accentFg,
                  }}
                >
                  主按钮
                </span>
              </div>

              <div
                className="p-3 flex flex-col justify-between relative overflow-hidden border-l"
                style={{
                  backgroundColor: previewTheme.scene3d.background,
                  borderColor: previewTheme.tokens.borderSubtle,
                  backgroundImage: `linear-gradient(${previewTheme.scene3d.gridPrimary}55 1px, transparent 1px), linear-gradient(90deg, ${previewTheme.scene3d.gridPrimary}55 1px, transparent 1px)`,
                  backgroundSize: '16px 16px',
                }}
              >
                <span
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded self-start"
                  style={{
                    background: previewTheme.tokens.bgPanel,
                    color: previewTheme.tokens.textPrimary,
                    border: `1px solid ${previewTheme.tokens.borderStrong}`,
                  }}
                >
                  3D 视口与网格预览
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-border-subtle flex justify-end gap-2 bg-bg-canvas shrink-0">
          <button
            type="button"
            onClick={() => setThemeModalOpen(false)}
            className="px-3 py-1.5 rounded-lg text-xs border border-border-subtle text-text-secondary hover:bg-bg-hover transition"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent text-accent-fg flex items-center gap-1.5 hover:opacity-90 transition"
          >
            {editingTarget ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {editingTarget ? '保存修改并应用' : '保存并应用新主题'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ThemeCustomizerModal;
