import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FC,
} from 'react';
import { Check, ChevronDown, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import { createPortal } from 'react-dom';
import { BUILTIN_THEMES, resolveThemeById, type StudioTheme } from '../../domain/themes';
import { useEditorStore } from '../../store/useEditorStore';
import { useProjectStore } from '../../store/useProjectStore';

type Props = {
  /** topbar: 控制台顶栏；compact: 3D 工作台顶栏；floating: 登录页悬浮胶囊 */
  variant?: 'topbar' | 'compact' | 'floating';
  /** 是否在下拉面板开放自定义主题的新建/编辑/删除入口 */
  allowCustomize?: boolean;
};

const ThemeSwitcher: FC<Props> = ({ variant = 'topbar', allowCustomize = true }) => {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const themeId = useEditorStore((s) => s.themeId);
  const customThemes = useEditorStore((s) => s.customThemes);
  const setThemeId = useEditorStore((s) => s.setThemeId);
  const openThemeModal = useEditorStore((s) => s.openThemeModal);
  const deleteCustomTheme = useEditorStore((s) => s.deleteCustomTheme);

  const allThemes = useMemo(() => [...BUILTIN_THEMES, ...customThemes], [customThemes]);
  const current = useMemo(
    () => resolveThemeById(themeId, customThemes),
    [themeId, customThemes],
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 16);
    const right = Math.max(8, window.innerWidth - rect.right);
    const clampedRight = Math.min(right, Math.max(8, window.innerWidth - width - 8));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;

    setMenuStyle(
      openUpward
        ? {
            position: 'fixed',
            right: clampedRight,
            bottom: window.innerHeight - rect.top + 8,
            width,
            maxHeight: Math.min(420, Math.max(180, spaceAbove)),
          }
        : {
            position: 'fixed',
            right: clampedRight,
            top: rect.bottom + 8,
            width,
            maxHeight: Math.min(420, Math.max(180, spaceBelow)),
          },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, allThemes.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePosition();
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  const handleSelectTheme = (theme: StudioTheme) => {
    setThemeId(theme.id);
    if (!useEditorStore.getState().runtimeThemeOverride) {
      useProjectStore.getState().updateProjectMeta({
        themeId: theme.id,
        customTheme: theme.isCustom ? theme : undefined,
      });
    }
    setOpen(false);
  };

  const triggerClass =
    variant === 'floating'
      ? 'h-9 px-3 rounded-xl bg-bg-panel'
      : variant === 'compact'
        ? 'h-7 px-2 rounded bg-bg-canvas/70'
        : 'h-8 px-2.5 rounded-xl bg-bg-canvas';

  const renderThemeItem = (t: StudioTheme) => {
    const active = t.id === current.id;
    return (
      <div
        key={t.id}
        role="option"
        aria-selected={active}
        onClick={() => handleSelectTheme(t)}
        className={`group w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer transition ${
          active
            ? 'bg-accent-soft border border-border-strong text-accent shadow-sm'
            : 'border border-transparent hover:bg-bg-hover text-text-primary'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="w-5 h-5 rounded-full border border-white/40 shadow-sm shrink-0 overflow-hidden flex"
            title={t.mode === 'light' ? '浅色主题' : '深色主题'}
          >
            <span className="w-1/2 h-full" style={{ background: t.tokens.bgCanvas }} />
            <span className="w-1/2 h-full" style={{ background: t.tokens.accent }} />
          </span>
          <div className="min-w-0 flex-1">
            <div className={`text-xs font-semibold truncate ${active ? 'text-accent' : 'text-text-primary'}`}>
              {t.name}
            </div>
            <div className="text-[10px] text-text-muted truncate">
              {t.isCustom
                ? `${t.mode === 'light' ? '浅色' : '深色'} · ${t.tokens.accent}`
                : t.id === 'liquid-glass'
                  ? '高透磨砂 · 镜面折光'
                  : t.mode === 'light'
                    ? '明亮工程视觉'
                    : '深邃护眼夜视'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {t.isCustom && allowCustomize ? (
            <>
              <button
                type="button"
                title="编辑此自定义主题"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  openThemeModal(t.id);
                }}
                className="p-1 rounded-md text-text-muted hover:text-accent hover:bg-bg-canvas/80 transition opacity-80 group-hover:opacity-100"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="删除此自定义主题"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteCustomTheme(t.id);
                }}
                className="p-1 rounded-md text-text-muted hover:text-red-400 hover:bg-red-500/15 transition opacity-80 group-hover:opacity-100"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          ) : null}
          {active ? <Check className="w-3.5 h-3.5 text-accent shrink-0" /> : null}
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="切换平台主题"
        title={`当前主题：${current.name}`}
        onClick={() => setOpen((v) => !v)}
        className={`${triggerClass} border border-border-subtle hover:border-border-strong hover:bg-bg-hover flex items-center gap-1.5 text-xs text-text-primary transition shadow-sm`}
      >
        <Palette className="w-3.5 h-3.5 text-accent shrink-0" />
        <span
          className={`${
            variant === 'compact' ? 'hidden md:inline max-w-[96px]' : 'max-w-[116px]'
          } truncate font-medium`}
        >
          {current.name}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-text-muted shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-accent' : ''
          }`}
        />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-label="可用平台主题"
              style={menuStyle}
              className="theme-switcher-popover flex flex-col rounded-2xl border border-border-strong bg-bg-elevated backdrop-blur-2xl shadow-2xl overflow-hidden z-[120]"
            >
              <div className="px-3 py-2 border-b border-border-subtle text-[10px] font-semibold text-text-muted uppercase tracking-wider flex items-center justify-between shrink-0">
                <span>平台与大屏主题风格</span>
                <span className="font-mono text-[9px] text-accent">{allThemes.length} 套</span>
              </div>

              <div className="p-1.5 overflow-y-auto space-y-1 flex-1 min-h-0">
                {BUILTIN_THEMES.map(renderThemeItem)}

                {customThemes.length > 0 ? (
                  <>
                    <div className="px-2.5 pt-2 pb-0.5 text-[10px] font-semibold text-text-muted uppercase tracking-wider flex items-center justify-between">
                      <span>自定义风格</span>
                      <span className="font-mono text-[9px]">{customThemes.length}</span>
                    </div>
                    {customThemes.map(renderThemeItem)}
                  </>
                ) : null}
              </div>

              {allowCustomize ? (
                <div className="p-1.5 border-t border-border-subtle bg-bg-canvas/40 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openThemeModal(null);
                    }}
                    className="w-full h-8 px-2.5 rounded-xl bg-accent-soft border border-border-strong text-accent hover:bg-accent hover:text-accent-fg text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>自定义主题 / 新建风格</span>
                  </button>
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

export default ThemeSwitcher;
