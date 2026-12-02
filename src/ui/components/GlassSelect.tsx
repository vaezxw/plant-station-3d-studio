import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { createPortal } from 'react-dom';

export type GlassSelectOption<T extends string = string> = {
  value: T;
  label: string;
  hint?: string;
};

type Props<T extends string = string> = {
  value: T;
  options: readonly GlassSelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
};

export function GlassSelect<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = '请选择',
  disabled = false,
  className = '',
  size = 'md',
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 200), window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;

    setMenuStyle(
      openUpward
        ? {
            position: 'fixed',
            left,
            bottom: window.innerHeight - rect.top + 6,
            width,
            maxHeight: Math.min(256, Math.max(120, spaceAbove)),
          }
        : {
            position: 'fixed',
            left,
            top: rect.bottom + 6,
            width,
            maxHeight: Math.min(256, Math.max(120, spaceBelow)),
          },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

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

  const heightCls =
    size === 'sm'
      ? 'h-7 px-2.5 text-[11px] rounded-lg'
      : size === 'lg'
        ? 'h-9 px-3 text-xs rounded-xl'
        : 'h-8 px-2.5 text-xs rounded-lg';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`studio-select-trigger w-full ${heightCls} bg-bg-elevated border border-border-subtle hover:border-border-strong text-left text-text-primary flex items-center justify-between gap-2 transition disabled:opacity-50`}
      >
        <span className="truncate">{selected?.label ?? placeholder}</span>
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
              style={menuStyle}
              className="theme-switcher-popover overflow-y-auto rounded-xl border border-border-strong bg-bg-elevated backdrop-blur-2xl shadow-2xl p-1 z-[120] space-y-0.5"
            >
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition ${
                      active
                        ? 'bg-accent-soft border border-border-strong text-accent font-semibold'
                        : 'border border-transparent hover:bg-bg-hover text-text-primary'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs truncate">{opt.label}</div>
                      {opt.hint ? (
                        <div className="text-[10px] text-text-muted truncate mt-0.5">{opt.hint}</div>
                      ) : null}
                    </div>
                    {active ? <Check className="w-3.5 h-3.5 text-accent shrink-0" /> : null}
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export default GlassSelect;
