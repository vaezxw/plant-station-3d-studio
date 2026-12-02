import { useEffect, useRef, useState, type FC, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  MessageSquareText,
  X,
  XCircle,
} from 'lucide-react';
import { useFeedbackStore, type ToastKind } from '../../store/useFeedbackStore';

const TOAST_STYLE_MAP: Record<
  ToastKind,
  {
    icon: typeof CheckCircle2;
    iconClass: string;
    badgeClass: string;
    accentBarClass: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/30',
    accentBarClass: 'bg-emerald-400',
  },
  info: {
    icon: Info,
    iconClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/15 border-sky-500/30',
    accentBarClass: 'bg-sky-400',
  },
  warning: {
    icon: AlertTriangle,
    iconClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/15 border-amber-500/30',
    accentBarClass: 'bg-amber-400',
  },
  error: {
    icon: XCircle,
    iconClass: 'text-red-400',
    badgeClass: 'bg-red-500/15 border-red-500/30',
    accentBarClass: 'bg-red-400',
  },
};

const FeedbackHost: FC = () => {
  const toasts = useFeedbackStore((s) => s.toasts);
  const activeDialog = useFeedbackStore((s) => s.activeDialog);
  const dismissToast = useFeedbackStore((s) => s.dismissToast);
  const resolveConfirm = useFeedbackStore((s) => s.resolveConfirm);
  const resolvePrompt = useFeedbackStore((s) => s.resolvePrompt);

  const [promptValue, setPromptValue] = useState('');
  const promptInputRef = useRef<HTMLInputElement>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmOkBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!activeDialog) return;

    if (activeDialog.kind === 'prompt') {
      setPromptValue(activeDialog.options.defaultValue ?? '');
      const timer = window.setTimeout(() => {
        promptInputRef.current?.focus();
        promptInputRef.current?.select();
      }, 10);
      return () => window.clearTimeout(timer);
    }

    const timer = window.setTimeout(() => {
      if (activeDialog.options.danger) {
        confirmCancelBtnRef.current?.focus();
      } else {
        confirmOkBtnRef.current?.focus();
      }
    }, 10);
    return () => window.clearTimeout(timer);
  }, [activeDialog]);

  useEffect(() => {
    if (!activeDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (activeDialog.kind === 'confirm') {
          resolveConfirm(false);
        } else {
          resolvePrompt(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeDialog, resolveConfirm, resolvePrompt]);

  const handleBackdropClick = () => {
    if (!activeDialog) return;
    if (activeDialog.kind === 'confirm') {
      resolveConfirm(false);
    } else {
      resolvePrompt(null);
    }
  };

  const handlePromptSubmit = (e: FormEvent) => {
    e.preventDefault();
    resolvePrompt(promptValue);
  };

  return (
    <>
      {/* 右上角 Toast 通知栈 */}
      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          className="fixed top-16 right-4 z-[140] flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none"
        >
          {toasts.map((item) => {
            const style = TOAST_STYLE_MAP[item.kind];
            const Icon = style.icon;
            return (
              <div
                key={item.id}
                role="status"
                className="pointer-events-auto studio-popover relative overflow-hidden rounded-xl border pl-3.5 pr-2.5 py-2.5 flex items-start gap-2.5 text-xs transition-all"
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-0 bottom-0 w-1 ${style.accentBarClass}`}
                />
                <div
                  className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${style.badgeClass}`}
                >
                  <Icon className={`w-3.5 h-3.5 ${style.iconClass}`} />
                </div>
                <div className="flex-1 min-w-0 space-y-0.5 py-0.5">
                  {item.title ? (
                    <div className="font-semibold text-text-primary leading-snug truncate">
                      {item.title}
                    </div>
                  ) : null}
                  <div className="text-text-secondary leading-relaxed break-words">
                    {item.message}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  aria-label="关闭通知"
                  className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-hover shrink-0 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* 居中 Confirm / Prompt 模态层 */}
      {activeDialog ? (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleBackdropClick();
          }}
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          {activeDialog.kind === 'confirm' ? (
            <div className="w-full max-w-md studio-popover rounded-2xl border p-5 space-y-4 text-xs">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                    activeDialog.options.danger
                      ? 'bg-red-500/15 border-red-500/35 text-red-400'
                      : 'bg-accent-soft border-border-strong text-accent'
                  }`}
                >
                  {activeDialog.options.danger ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <HelpCircle className="w-4 h-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-sm font-bold text-text-primary leading-snug">
                    {activeDialog.options.title}
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed whitespace-pre-line break-words">
                    {activeDialog.options.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resolveConfirm(false)}
                  aria-label="关闭弹窗"
                  className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-hover shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  ref={confirmCancelBtnRef}
                  type="button"
                  onClick={() => resolveConfirm(false)}
                  className="h-8 px-3.5 rounded-lg border border-border-subtle bg-bg-canvas/70 hover:bg-bg-hover text-text-secondary hover:text-text-primary font-medium transition"
                >
                  {activeDialog.options.cancelText ?? '取消'}
                </button>
                <button
                  ref={confirmOkBtnRef}
                  type="button"
                  onClick={() => resolveConfirm(true)}
                  className={`h-8 px-4 rounded-lg font-semibold shadow-sm transition ${
                    activeDialog.options.danger
                      ? 'bg-red-500 hover:bg-red-600 text-white'
                      : 'bg-accent hover:brightness-110 text-accent-fg'
                  }`}
                >
                  {activeDialog.options.confirmText ?? '确定'}
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handlePromptSubmit}
              className="w-full max-w-md studio-popover rounded-2xl border p-5 space-y-4 text-xs"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl border border-border-strong bg-accent-soft text-accent flex items-center justify-center shrink-0">
                  <MessageSquareText className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-sm font-bold text-text-primary leading-snug">
                    {activeDialog.options.title}
                  </div>
                  {activeDialog.options.message ? (
                    <p className="text-xs text-text-secondary leading-relaxed whitespace-pre-line break-words">
                      {activeDialog.options.message}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => resolvePrompt(null)}
                  aria-label="关闭弹窗"
                  className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-bg-hover shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <input
                  ref={promptInputRef}
                  type="text"
                  value={promptValue}
                  onChange={(e) => setPromptValue(e.target.value)}
                  placeholder={activeDialog.options.placeholder ?? '请输入内容...'}
                  className="w-full h-9 px-3 rounded-lg bg-bg-canvas border border-border-subtle text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-border-strong transition"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => resolvePrompt(null)}
                  className="h-8 px-3.5 rounded-lg border border-border-subtle bg-bg-canvas/70 hover:bg-bg-hover text-text-secondary hover:text-text-primary font-medium transition"
                >
                  {activeDialog.options.cancelText ?? '取消'}
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-accent hover:brightness-110 text-accent-fg font-semibold shadow-sm transition"
                >
                  {activeDialog.options.confirmText ?? '确定'}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </>
  );
};

export default FeedbackHost;
