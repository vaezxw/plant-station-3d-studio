import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import { WifiOff } from 'lucide-react';
import type { CatalogKind } from '../../domain/catalog';
import { hexToRgba, mixHex } from '../../domain/themes';
import {
  getAssetLoadStatus,
  isAssetReady,
  preloadAllAssets,
  type AssetLoadStatus,
} from '../../engine/AssetManager';
import { getThumbnailHub, THUMB_HEIGHT, THUMB_WIDTH } from '../../engine/ThumbnailGenerator';
import { useEffectiveTheme } from '../../store/useEditorStore';

type Props = {
  kind: CatalogKind;
  alt: string;
  hovered?: boolean;
  className?: string;
};

/** 资产库模型预览：进入视口后生成高清透明 PNG 缩略图，悬停时激活实时 3D 自转，底景自动跟随当前主题 */
const AssetPreview: FC<Props> = ({ kind, alt, hovered = false, className = 'h-16' }) => {
  const [src, setSrc] = useState<string>('');
  const [visible, setVisible] = useState(false);
  const [loadStatus, setLoadStatus] = useState<AssetLoadStatus>(() => getAssetLoadStatus(kind));
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const activeTheme = useEffectiveTheme();
  const isLight = activeTheme.mode === 'light';

  const stageStyle = useMemo(() => {
    const accentGlow = hexToRgba(activeTheme.tokens.accent, isLight ? 0.14 : 0.18);
    if (isLight) {
      const edgeBg = mixHex(activeTheme.scene3d.background, activeTheme.tokens.accent, 0.08);
      return {
        background: `radial-gradient(circle at 50% 24%, ${accentGlow} 0%, transparent 56%), radial-gradient(circle at 50% 42%, #ffffff 0%, ${activeTheme.scene3d.background} 68%, ${edgeBg} 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255, 255, 255, 0.92), inset 0 -1px 0 ${hexToRgba(activeTheme.tokens.accent, 0.16)}`,
      };
    }
    const centerGlow = mixHex(activeTheme.scene3d.background, activeTheme.tokens.accent, 0.18);
    const midBg = mixHex(activeTheme.scene3d.groundColor, activeTheme.scene3d.background, 0.45);
    return {
      background: `radial-gradient(circle at 50% 22%, ${accentGlow} 0%, transparent 58%), radial-gradient(circle at 50% 45%, ${centerGlow} 0%, ${midBg} 56%, ${activeTheme.scene3d.background} 100%)`,
      boxShadow: `inset 0 1px 0 ${hexToRgba(activeTheme.tokens.accent, 0.18)}, inset 0 -1px 0 rgba(0, 0, 0, 0.35)`,
    };
  }, [activeTheme, isLight]);

  useEffect(() => {
    if (!isAssetReady(kind) && getAssetLoadStatus(kind) !== 'failed') {
      preloadAllAssets();
    }
  }, [kind]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    setSrc('');
    setLoadStatus(getAssetLoadStatus(kind));
    if (!visible) return;
    const hub = getThumbnailHub();
    const syncPreview = () => {
      const nextStatus = getAssetLoadStatus(kind);
      setLoadStatus(nextStatus);
      if (nextStatus === 'ready') {
        const nextSrc = hub.getThumbnail(kind);
        setSrc((prev) => (prev === nextSrc ? prev : nextSrc));
      } else {
        setSrc('');
      }
    };
    const timer = window.setTimeout(syncPreview, 0);
    const unsub = hub.subscribe(syncPreview);
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [kind, visible]);

  useEffect(() => {
    if (!hovered || !visible || loadStatus !== 'ready') return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const hub = getThumbnailHub();
    hub.startHover(kind, ctx);
    return () => {
      hub.stopHover();
    };
  }, [hovered, kind, visible, loadStatus]);

  const showLiveCanvas = hovered && loadStatus === 'ready';
  const showFailed = loadStatus === 'failed' && !src;
  const showLoading = !showLiveCanvas && !showFailed && !src;

  return (
    <div
      ref={wrapRef}
      style={stageStyle}
      className={`relative w-full rounded-md overflow-hidden border border-border-subtle flex items-center justify-center transition-colors duration-200 ${className}`}
    >
      {src && !hovered ? (
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="w-full h-full object-contain pointer-events-none select-none"
        />
      ) : null}

      {showLoading ? (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 pointer-events-none select-none ${
            isLight ? 'bg-slate-900/[0.03]' : 'bg-white/[0.02]'
          }`}
        >
          <div
            className={`w-10 h-6 rounded-md animate-pulse ${
              isLight ? 'bg-slate-900/10' : 'bg-white/10'
            }`}
          />
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-accent/30 border-t-accent animate-spin" />
            <span className="text-[10px] text-text-muted">加载中</span>
          </div>
        </div>
      ) : null}

      {showFailed ? (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-1 px-2 text-center pointer-events-none select-none ${
            isLight ? 'bg-amber-500/[0.06]' : 'bg-amber-500/[0.05]'
          }`}
        >
          <WifiOff className="w-4 h-4 text-amber-500/80" />
          <span className="text-[10px] text-text-muted leading-tight">模型未就绪</span>
        </div>
      ) : null}

      <canvas
        ref={canvasRef}
        width={THUMB_WIDTH}
        height={THUMB_HEIGHT}
        className={`w-full h-full object-contain pointer-events-none ${showLiveCanvas ? 'block' : 'hidden'}`}
      />
    </div>
  );
};

export default AssetPreview;
