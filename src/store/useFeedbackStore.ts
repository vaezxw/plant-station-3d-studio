import { create } from 'zustand';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title?: string;
  message: string;
  durationMs: number;
  createdAt: number;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export interface PromptDialogOptions {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
}

export type FeedbackDialogRequest =
  | {
      id: string;
      kind: 'confirm';
      options: ConfirmDialogOptions;
      resolve: (value: boolean) => void;
    }
  | {
      id: string;
      kind: 'prompt';
      options: PromptDialogOptions;
      resolve: (value: string | null) => void;
    };

interface FeedbackState {
  toasts: ToastItem[];
  activeDialog: FeedbackDialogRequest | null;
  dialogQueue: FeedbackDialogRequest[];
  pushToast: (kind: ToastKind, message: string, title?: string, durationMs?: number) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
  enqueueDialog: (request: FeedbackDialogRequest) => void;
  resolveConfirm: (confirmed: boolean) => void;
  resolvePrompt: (value: string | null) => void;
}

const DEFAULT_TOAST_DURATION_MS = 3200;
const MAX_VISIBLE_TOASTS = 5;
const toastTimers = new Map<string, number>();

let seqCounter = 0;
function nextId(prefix: string): string {
  seqCounter += 1;
  return `${prefix}_${Date.now()}_${seqCounter}`;
}

function clearToastTimer(id: string): void {
  const timer = toastTimers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    toastTimers.delete(id);
  }
}

export const useFeedbackStore = create<FeedbackState>((set, get) => ({
  toasts: [],
  activeDialog: null,
  dialogQueue: [],

  pushToast: (kind, message, title, durationMs = DEFAULT_TOAST_DURATION_MS) => {
    const id = nextId('toast');
    const item: ToastItem = {
      id,
      kind,
      title: title?.trim() || undefined,
      message,
      durationMs,
      createdAt: Date.now(),
    };

    set((state) => {
      const next = [...state.toasts, item];
      if (next.length > MAX_VISIBLE_TOASTS) {
        const dropped = next.splice(0, next.length - MAX_VISIBLE_TOASTS);
        for (const d of dropped) {
          clearToastTimer(d.id);
        }
      }
      return { toasts: next };
    });

    if (durationMs > 0) {
      const timer = window.setTimeout(() => {
        toastTimers.delete(id);
        get().dismissToast(id);
      }, durationMs);
      toastTimers.set(id, timer);
    }

    return id;
  },

  dismissToast: (id) => {
    clearToastTimer(id);
    set((state) => ({
      toasts: state.toasts.filter((item) => item.id !== id),
    }));
  },

  clearToasts: () => {
    for (const id of Array.from(toastTimers.keys())) {
      clearToastTimer(id);
    }
    set({ toasts: [] });
  },

  enqueueDialog: (request) => {
    set((state) => {
      if (!state.activeDialog) {
        return { activeDialog: request };
      }
      return { dialogQueue: [...state.dialogQueue, request] };
    });
  },

  resolveConfirm: (confirmed) => {
    const current = get().activeDialog;
    if (!current || current.kind !== 'confirm') return;

    set((state) => {
      const [nextDialog, ...restQueue] = state.dialogQueue;
      return {
        activeDialog: nextDialog ?? null,
        dialogQueue: restQueue,
      };
    });

    current.resolve(confirmed);
  },

  resolvePrompt: (value) => {
    const current = get().activeDialog;
    if (!current || current.kind !== 'prompt') return;

    set((state) => {
      const [nextDialog, ...restQueue] = state.dialogQueue;
      return {
        activeDialog: nextDialog ?? null,
        dialogQueue: restQueue,
      };
    });

    current.resolve(value);
  },
}));

export const toast = {
  success(message: string, title?: string): void {
    useFeedbackStore.getState().pushToast('success', message, title);
  },
  info(message: string, title?: string): void {
    useFeedbackStore.getState().pushToast('info', message, title);
  },
  warning(message: string, title?: string): void {
    useFeedbackStore.getState().pushToast('warning', message, title);
  },
  error(message: string, title?: string): void {
    useFeedbackStore.getState().pushToast('error', message, title);
  },
};

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    useFeedbackStore.getState().enqueueDialog({
      id: nextId('confirm'),
      kind: 'confirm',
      options,
      resolve,
    });
  });
}

export function promptDialog(options: PromptDialogOptions): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    useFeedbackStore.getState().enqueueDialog({
      id: nextId('prompt'),
      kind: 'prompt',
      options,
      resolve,
    });
  });
}
