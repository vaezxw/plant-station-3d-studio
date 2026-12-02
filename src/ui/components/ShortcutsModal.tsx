import { useEffect, type FC } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { useFeedbackStore } from '../../store/useFeedbackStore';

type ShortcutRow = {
  keys: string[];
  label: string;
};

type ShortcutGroup = {
  title: string;
  subtitle: string;
  items: ShortcutRow[];
};

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: '3D 变换与连管',
    subtitle: '仅在 3D 搭建模式下生效',
    items: [
      { keys: ['Q'], label: '选择工具' },
      { keys: ['W'], label: '移动设备' },
      { keys: ['E'], label: '旋转设备' },
      { keys: ['R'], label: '缩放设备' },
      { keys: ['P'], label: '连管模式（绘制工艺管线）' },
    ],
  },
  {
    title: '视角与导航',
    subtitle: '3D 画布相机与演示控制',
    items: [
      { keys: ['F'], label: '聚焦当前选中设备' },
      { keys: ['左键拖拽'], label: '环绕旋转 3D 视角' },
      { keys: ['右键拖拽'], label: '平移 3D 场景视角' },
      { keys: ['滚轮'], label: '缩放 3D 视口远近' },
      { keys: ['ESC'], label: '退出全屏演示 / 关闭当前弹窗' },
    ],
  },
  {
    title: '编辑与保存',
    subtitle: '通用工程与画布操作',
    items: [
      { keys: ['Ctrl', 'S'], label: '保存当前工程到工程库' },
      { keys: ['Ctrl', 'Z'], label: '撤销上一步操作' },
      { keys: ['Ctrl', 'Y'], label: '重做操作（或 Ctrl + Shift + Z）' },
      { keys: ['Ctrl', 'D'], label: '复制当前选中设备' },
      { keys: ['Delete', 'Backspace'], label: '删除当前选中设备或管线' },
      { keys: ['?'], label: '打开 / 关闭快捷键速查面板' },
    ],
  },
];

const ShortcutsModal: FC = () => {
  const open = useEditorStore((s) => s.shortcutsModalOpen);
  const setOpen = useEditorStore((s) => s.setShortcutsModalOpen);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useFeedbackStore.getState().activeDialog) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="工作台快捷键速查"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl studio-popover rounded-2xl border overflow-hidden flex flex-col max-h-[85vh] text-xs">
        <div className="px-5 py-3.5 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-accent-soft border border-border-strong flex items-center justify-center text-accent shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-text-primary">快捷键速查面板</h2>
              <p className="text-[11px] text-text-muted">
                按 <kbd className="px-1 py-0.5 rounded bg-bg-canvas border border-border-subtle font-mono text-[10px] text-text-primary">?</kbd> 随时唤起，按 <kbd className="px-1 py-0.5 rounded bg-bg-canvas border border-border-subtle font-mono text-[10px] text-text-primary">ESC</kbd> 关闭
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭快捷键面板"
            className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-hover transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SHORTCUT_GROUPS.map((group, idx) => (
              <section
                key={group.title}
                className={`rounded-xl border border-border-subtle bg-bg-canvas/60 p-3.5 space-y-2.5 ${
                  idx === 2 ? 'md:col-span-2' : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-border-subtle">
                  <h3 className="text-xs font-semibold text-accent">{group.title}</h3>
                  <span className="text-[10px] text-text-muted">{group.subtitle}</span>
                </div>
                <div
                  className={
                    idx === 2
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2'
                      : 'space-y-2'
                  }
                >
                  {group.items.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 py-0.5"
                    >
                      <span className="text-text-secondary leading-snug">{row.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {row.keys.map((key, kIdx) => (
                          <span key={`${row.label}-${key}`} className="inline-flex items-center gap-1">
                            {kIdx > 0 && row.keys.length === 2 && row.keys[0] === 'Ctrl' ? (
                              <span className="text-[10px] text-text-muted">+</span>
                            ) : kIdx > 0 ? (
                              <span className="text-[10px] text-text-muted">/</span>
                            ) : null}
                            <kbd className="px-1.5 py-0.5 min-w-[24px] text-center rounded-md bg-bg-elevated border border-border-strong/40 font-mono text-[11px] font-medium text-text-primary shadow-sm">
                              {key}
                            </kbd>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-border-subtle flex items-center justify-between text-[11px] text-text-muted shrink-0">
          <span>Mac 设备可将 Ctrl 替换为 Cmd (⌘)</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-7 px-3.5 rounded-lg bg-accent text-accent-fg font-semibold hover:brightness-110 transition"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShortcutsModal;
