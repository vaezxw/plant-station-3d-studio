import type { FC } from 'react';
import { useRbacStore } from '../../store/useRbacStore';

type Props = {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const SIZE_CLS: Record<NonNullable<Props['size']>, string> = {
  sm: 'w-7 h-7 rounded-md text-xs',
  md: 'w-8 h-8 rounded-lg text-xs',
  lg: 'w-10 h-10 rounded-xl text-sm',
};

const BrandLogoMark: FC<Props> = ({ size = 'md', className = '' }) => {
  const systemConfig = useRbacStore((s) => s.systemConfig);
  const cls = SIZE_CLS[size];

  if (systemConfig.brandLogoDataUrl) {
    return (
      <div
        className={`${cls} bg-bg-canvas border border-border-strong overflow-hidden flex items-center justify-center shrink-0 shadow-sm ${className}`}
      >
        <img
          src={systemConfig.brandLogoDataUrl}
          alt={systemConfig.brandName}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${cls} bg-accent-soft border border-border-strong flex items-center justify-center text-accent font-mono font-bold shrink-0 shadow-sm ${className}`}
    >
      {(systemConfig.brandLogoText || '3D').slice(0, 4)}
    </div>
  );
};

export default BrandLogoMark;
