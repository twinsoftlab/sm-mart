import React from 'react';

export const SM_MART_LOGO_SRC =
  '/assets/aistudio/WhatsApp_Image_2026-12-06_at_6.46.14_PM_f74958bd.jpeg';

interface BrandLogoProps {
  variant?: 'navbar' | 'full' | 'badge';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({
  variant = 'navbar',
  size = 'md',
  className = '',
}: BrandLogoProps) {
  if (variant === 'full') {
    const boxSize =
      size === 'lg'
        ? 'w-32 h-28'
        : size === 'sm'
          ? 'w-20 h-[72px]'
          : 'w-28 h-24';

    return (
      <div
        className={`relative ${boxSize} rounded-2xl bg-[#0B0B0D] border border-amber-500/40 dark:border-amber-400/35 p-1.5 overflow-hidden shadow-sm shrink-0 flex items-center justify-center ${className}`}
      >
        <img
          src={SM_MART_LOGO_SRC}
          alt="SM MART · Horizon Mall — Quality Is Our Aim"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain rounded-lg"
        />
      </div>
    );
  }

  const badgeSize =
    size === 'lg'
      ? 'w-11 h-11 rounded-xl'
      : size === 'sm'
        ? 'w-8 h-8 rounded-lg'
        : 'w-9 h-9 rounded-lg';

  const badgeEl = (
    <span
      className={`relative inline-flex items-center justify-center ${badgeSize} overflow-hidden shrink-0 border border-amber-500/45 shadow-xs bg-[#0B0B0D]`}
      aria-hidden="true"
    >
      <img
        src={SM_MART_LOGO_SRC}
        alt=""
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover object-[50%_18%] scale-[1.52] translate-y-[6%]"
      />
    </span>
  );

  if (variant === 'badge') {
    return (
      <span className={`inline-flex items-center shrink-0 ${className}`}>
        {badgeEl}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2 shrink-0 ${className}`}>
      {badgeEl}
      <span className="font-display text-base sm:text-lg lg:text-xl font-bold tracking-tight whitespace-nowrap leading-none">
        <span className="text-[#0C88AF] dark:text-[#44C4E8]">SM</span>{' '}
        <span className="text-[#5A9720] dark:text-[#9FD35B]">MART</span>
      </span>
    </span>
  );
}
