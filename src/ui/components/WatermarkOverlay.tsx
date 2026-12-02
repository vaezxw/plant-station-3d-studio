import { useMemo, type FC } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useRbacStore } from '../../store/useRbacStore';

type Props = {
  forceShow?: boolean;
  overrideText?: string;
  overrideOpacity?: number;
};

const WatermarkOverlay: FC<Props> = ({ forceShow, overrideText, overrideOpacity }) => {
  const systemConfig = useRbacStore((s) => s.systemConfig);
  const session = useAuthStore((s) => s.session);

  const enabled = forceShow ?? systemConfig.watermarkEnabled;
  const rawText = overrideText ?? systemConfig.watermarkText;
  const opacity = overrideOpacity ?? systemConfig.watermarkOpacity ?? 0.1;

  const resolvedLabel = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const userLabel = session?.user.displayName || session?.user.username || '预览访客';
    return (rawText || '{brand} · {user} · {date}')
      .replace(/\{brand\}/gi, systemConfig.brandName || '智孪 3D Studio')
      .replace(/\{user\}/gi, userLabel)
      .replace(/\{date\}/gi, today);
  }, [rawText, session?.user.displayName, session?.user.username, systemConfig.brandName]);

  if (!enabled || !resolvedLabel.trim()) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-[5] overflow-hidden"
      style={{ opacity: Math.max(0.03, Math.min(0.4, opacity)) }}
    >
      <div
        className="w-[180%] h-[180%] -translate-x-[20%] -translate-y-[20%] -rotate-24 grid grid-cols-4 gap-16 place-items-center"
        style={{ transform: 'translate(-20%, -20%) rotate(-24deg)' }}
      >
        {Array.from({ length: 24 }, (_, idx) => (
          <span
            key={idx}
            className="text-xs font-mono font-semibold tracking-wider text-text-primary whitespace-nowrap"
          >
            {resolvedLabel}
          </span>
        ))}
      </div>
    </div>
  );
};

export default WatermarkOverlay;
