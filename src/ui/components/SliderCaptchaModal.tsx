import { useCallback, useEffect, useRef, useState, type FC, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  getAuthAdapter,
  type CaptchaChallengeDto,
  type CaptchaTrailPoint,
} from '../../api/authClient';
import { useAuthStore } from '../../store/useAuthStore';

export type SliderCaptchaModalProps = {
  open: boolean;
  onClose: () => void;
  onVerified: (captchaToken: string) => void;
};

type VerifyStatus = 'idle' | 'loading' | 'verifying' | 'success' | 'error';

export const SliderCaptchaModal: FC<SliderCaptchaModalProps> = ({
  open,
  onClose,
  onVerified,
}) => {
  const authSettings = useAuthStore((s) => s.settings);

  const [challenge, setChallenge] = useState<CaptchaChallengeDto | null>(null);
  const [status, setStatus] = useState<VerifyStatus>('loading');
  const [message, setMessage] = useState<string>('向右拖动滑块完成拼图安全验证');
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startClientXRef = useRef(0);
  const startClientYRef = useRef(0);
  const startTimeRef = useRef(0);
  const dragXRef = useRef(0);
  const trailRef = useRef<CaptchaTrailPoint[]>([]);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const loadChallenge = useCallback(async () => {
    clearTimers();
    setStatus('loading');
    setMessage('正在生成安全拼图...');
    setDragX(0);
    dragXRef.current = 0;
    setDragging(false);
    pointerIdRef.current = null;
    trailRef.current = [];

    try {
      const adapter = getAuthAdapter(authSettings);
      const data = await adapter.fetchCaptcha();
      setChallenge(data);
      setStatus('idle');
      setMessage('向右拖动滑块填充拼图缺口');
    } catch (err) {
      setStatus('error');
      setMessage(err instanceof Error ? err.message : '加载拼图失败，请点击右上角刷新');
    }
  }, [authSettings, clearTimers]);

  useEffect(() => {
    if (!open) {
      clearTimers();
      return;
    }
    void loadChallenge();
    return () => clearTimers();
  }, [open, loadChallenge, clearTimers]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const maxSlideX = challenge ? challenge.width - challenge.pieceBoxSize : 260;

  const submitVerification = useCallback(
    async (finalX: number, durationMs: number) => {
      if (!challenge) return;
      setStatus('verifying');
      setMessage('正在校验拼图安全凭据...');

      try {
        const adapter = getAuthAdapter(authSettings);
        const res = await adapter.verifyCaptcha({
          captchaId: challenge.captchaId,
          x: Math.round(finalX),
          durationMs: Math.round(durationMs),
          trail: trailRef.current.slice(-80),
        });

        if (res.verified && res.captchaToken) {
          setStatus('success');
          setMessage('安全验证通过，正在登录...');
          const tid = window.setTimeout(() => {
            onVerified(res.captchaToken!);
          }, 260);
          timersRef.current.push(tid);
          return;
        }

        setStatus('error');
        setShakeKey((k) => k + 1);
        setMessage(res.message || '拼图未对齐，请重试');

        const tid = window.setTimeout(() => {
          if (res.shouldRefresh) {
            void loadChallenge();
          } else {
            setDragX(0);
            dragXRef.current = 0;
            trailRef.current = [];
            setStatus('idle');
            setMessage('请重新向右拖动滑块对齐缺口');
          }
        }, 580);
        timersRef.current.push(tid);
      } catch (err) {
        setStatus('error');
        setShakeKey((k) => k + 1);
        setMessage(err instanceof Error ? err.message : '校验服务异常，请刷新重试');
        const tid = window.setTimeout(() => {
          setDragX(0);
          dragXRef.current = 0;
          setStatus('idle');
        }, 650);
        timersRef.current.push(tid);
      }
    },
    [challenge, authSettings, onVerified, loadChallenge],
  );

  const getScaleAndTrackRatio = useCallback(() => {
    const trackEl = trackRef.current;
    const handleTotalOffset = 44 + 8; // 44px 手柄宽度 + 左右各 4px 内边距
    const trackUsable = Math.max(1, (trackEl?.clientWidth ?? 320) - handleTotalOffset);
    const ratio = maxSlideX / trackUsable;
    return { ratio };
  }, [maxSlideX]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!challenge || status === 'loading' || status === 'verifying' || status === 'success') {
      return;
    }
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    startClientXRef.current = e.clientX;
    startClientYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    dragXRef.current = 0;
    setDragX(0);
    setDragging(true);
    setStatus('idle');
    setMessage('松开滑块完成拼图校验');
    trailRef.current = [{ x: 0, y: 0, t: 0 }];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || pointerIdRef.current !== e.pointerId || !challenge) return;
    const { ratio } = getScaleAndTrackRatio();
    const rawDelta = (e.clientX - startClientXRef.current) * ratio;
    const clampedX = Math.max(0, Math.min(maxSlideX, rawDelta));
    dragXRef.current = clampedX;
    setDragX(clampedX);

    const t = Math.round(performance.now() - startTimeRef.current);
    const y = Math.round(e.clientY - startClientYRef.current);
    const list = trailRef.current;
    const last = list[list.length - 1];
    if (!last || Math.abs(clampedX - last.x) >= 2 || t - last.t >= 16) {
      if (list.length < 110) {
        list.push({ x: Math.round(clampedX), y, t });
      }
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragging || pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointerIdRef.current = null;
    setDragging(false);

    const finalX = dragXRef.current;
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    if (finalX < 8) {
      setDragX(0);
      dragXRef.current = 0;
      setMessage('请向右拖动滑块对齐缺口');
      return;
    }
    void submitVerification(finalX, elapsed);
  };

  const handleTrackKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!challenge || status === 'loading' || status === 'verifying' || status === 'success') {
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (startTimeRef.current === 0) startTimeRef.current = performance.now();
      const next = Math.min(maxSlideX, dragXRef.current + 6);
      dragXRef.current = next;
      setDragX(next);
      trailRef.current.push({
        x: Math.round(next),
        y: 0,
        t: Math.max(50, Math.round(performance.now() - startTimeRef.current)),
      });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = Math.max(0, dragXRef.current - 6);
      dragXRef.current = next;
      setDragX(next);
    } else if (e.key === 'Enter' && dragXRef.current >= 8) {
      e.preventDefault();
      const elapsed = Math.max(350, performance.now() - (startTimeRef.current || performance.now() - 400));
      void submitVerification(dragXRef.current, elapsed);
    }
  };

  if (!open) return null;

  const progressRatio = maxSlideX > 0 ? Math.min(1, Math.max(0, dragX / maxSlideX)) : 0;
  const pieceLeftPercent = challenge ? (dragX / challenge.width) * 100 : 0;
  const pieceTopPercent = challenge ? (challenge.pieceY / challenge.height) * 100 : 0;
  const pieceSizeWidthPercent = challenge ? (challenge.pieceBoxSize / challenge.width) * 100 : 18.75;
  const pieceSizeHeightPercent = challenge ? (challenge.pieceBoxSize / challenge.height) * 100 : 37.5;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="登录安全滑块验证"
      onClick={onClose}
    >
      <div
        className="studio-modal-card w-full max-w-[380px] rounded-2xl border border-border-subtle bg-bg-panel backdrop-blur-xl p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-accent-soft border border-border-strong flex items-center justify-center text-accent">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-text-primary leading-tight">安全拼图验证</h3>
              <p className="text-[11px] text-text-muted mt-0.5">请完成人机核验以继续登录</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void loadChallenge()}
              disabled={status === 'loading' || status === 'verifying'}
              title="刷新拼图"
              className="w-8 h-8 rounded-lg border border-border-subtle bg-bg-canvas hover:border-border-strong flex items-center justify-center text-text-secondary hover:text-text-primary transition disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status === 'loading' ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              className="w-8 h-8 rounded-lg border border-border-subtle bg-bg-canvas hover:border-border-strong flex items-center justify-center text-text-secondary hover:text-text-primary transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 拼图画布区 */}
        <div
          key={shakeKey}
          ref={canvasBoxRef}
          className={`relative w-full aspect-[2/1] rounded-xl overflow-hidden border border-border-subtle bg-bg-canvas ${
            status === 'error' ? 'studio-shake border-red-500/60' : ''
          } ${status === 'success' ? 'border-emerald-500/70' : ''}`}
        >
          {challenge && status !== 'loading' ? (
            <>
              <img
                src={challenge.bgImage}
                alt="安全验证背景图"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
              />
              <img
                src={challenge.pieceImage}
                alt="安全验证拼图块"
                draggable={false}
                className="absolute pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]"
                style={{
                  left: `${pieceLeftPercent}%`,
                  top: `${pieceTopPercent}%`,
                  width: `${pieceSizeWidthPercent}%`,
                  height: `${pieceSizeHeightPercent}%`,
                  transition: dragging ? 'none' : 'left 180ms ease-out',
                }}
              />
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-text-muted">
              <Loader2 className="w-5 h-5 animate-spin text-accent" />
              <span>正在生成工业孪生安全拼图...</span>
            </div>
          )}

          {/* 状态浮层 */}
          {status === 'success' ? (
            <div className="absolute inset-x-0 bottom-0 py-1.5 px-3 bg-emerald-500/85 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-sm">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{message}</span>
            </div>
          ) : status === 'error' ? (
            <div className="absolute inset-x-0 bottom-0 py-1.5 px-3 bg-red-500/85 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-sm">
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{message}</span>
            </div>
          ) : null}
        </div>

        {/* 滑块轨道 */}
        <div
          ref={trackRef}
          className={`relative h-11 rounded-xl border bg-bg-canvas overflow-hidden flex items-center transition ${
            status === 'error'
              ? 'border-red-500/50'
              : status === 'success'
                ? 'border-emerald-500/60'
                : 'border-border-subtle'
          }`}
        >
          {/* 已滑过填充轨 */}
          <div
            className={`absolute inset-y-0 left-0 pointer-events-none ${
              status === 'success'
                ? 'bg-emerald-500/20'
                : status === 'error'
                  ? 'bg-red-500/20'
                  : 'bg-accent-soft'
            }`}
            style={{
              width: `calc(${progressRatio * 100}% + ${22 * (1 - progressRatio)}px)`,
              transition: dragging ? 'none' : 'width 180ms ease-out',
            }}
          />

          <div className="w-full text-center text-xs text-text-muted pointer-events-none px-12 truncate">
            {status === 'verifying' ? '校验中...' : message}
          </div>

          <button
            type="button"
            aria-label="拖动滑块对齐拼图"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onKeyDown={handleTrackKeyDown}
            disabled={status === 'loading' || status === 'verifying' || status === 'success'}
            className={`absolute top-1 bottom-1 w-11 rounded-lg border flex items-center justify-center shadow-md touch-none cursor-grab active:cursor-grabbing transition-colors focus:outline-none focus:ring-2 focus:ring-accent ${
              status === 'success'
                ? 'bg-emerald-500 text-white border-emerald-400'
                : status === 'error'
                  ? 'bg-red-500 text-white border-red-400'
                  : dragging
                    ? 'bg-accent text-accent-fg border-transparent'
                    : 'bg-bg-elevated text-text-primary border-border-strong hover:bg-accent hover:text-accent-fg hover:border-transparent'
            }`}
            style={{
              left: `calc(${progressRatio} * (100% - 44px - 8px) + 4px)`,
              transition: dragging ? 'none' : 'left 180ms ease-out',
            }}
          >
            {status === 'verifying' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : status === 'success' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SliderCaptchaModal;
