import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

export interface ErrorBoundaryProps {
  title?: string;
  description?: string;
  onReset?: () => void;
  compact?: boolean;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  private handleBackConsole = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
    if (typeof window !== 'undefined') {
      window.location.hash = '#/console/home';
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { title = '页面渲染发生异常', description, compact = false } = this.props;
    const message = this.state.error?.message?.trim() || '发生了未知运行时错误，请尝试重新加载。';

    return (
      <div
        role="alert"
        className={`w-full h-full flex items-center justify-center bg-bg-canvas text-text-primary ${
          compact ? 'p-4' : 'p-6 min-h-[320px]'
        }`}
      >
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-panel p-6 shadow-2xl space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl border border-red-500/35 bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-bold text-text-primary">{title}</h2>
              <p className="text-xs text-text-secondary leading-relaxed">
                {description ?? '已自动拦截异常以防止整页白屏，你可以尝试重新加载当前视图或返回控制台。'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border-subtle bg-bg-canvas/80 px-3 py-2.5 font-mono text-[11px] text-red-400 break-words max-h-28 overflow-y-auto">
            {message}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleBackConsole}
              className="h-8 px-3.5 rounded-lg border border-border-subtle bg-bg-canvas/70 hover:bg-bg-hover text-text-secondary hover:text-text-primary font-medium flex items-center gap-1.5 transition"
            >
              <Home className="w-3.5 h-3.5" /> 返回控制台
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              className="h-8 px-4 rounded-lg bg-accent hover:brightness-110 text-accent-fg font-semibold flex items-center gap-1.5 shadow-sm transition"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 重新尝试
            </button>
          </div>
        </div>
      </div>
    );
  }
}
