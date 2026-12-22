import React from 'react';

interface BrandLogoProps {
  size?: number;
  variant?: 'default' | 'light';
  showWordmark?: boolean;
  className?: string;
}

/**
 * Compact reusable Twiggy Genie logo mark:
 * a 4-point magical sparkle paired with a stylized plate / cloche arc.
 * Designed to stay crisp at 24px and 32px.
 */
export const BrandMark: React.FC<{
  size?: number;
  variant?: 'default' | 'light';
  className?: string;
}> = ({ size = 28, variant = 'default', className = '' }) => {
  const plateColor = variant === 'light' ? '#FFFFFF' : '#17233B';
  const sparkleColor = '#F26722';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Subtle soft-peach backdrop for light canvas only */}
      {variant === 'default' && (
        <rect width="32" height="32" rx="9" fill="#FFE7D5" />
      )}
      {variant === 'light' && (
        <rect width="32" height="32" rx="9" fill="rgba(255,255,255,0.10)" />
      )}
      {/* Minimal serving cloche / plate dome */}
      <path
        d="M7.5 21C7.5 16.5817 11.3056 13 16 13C20.6944 13 24.5 16.5817 24.5 21"
        stroke={plateColor}
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <rect x="5.5" y="21.8" width="21" height="2.4" rx="1.2" fill={plateColor} />
      {/* Four-point magical sparkle */}
      <path
        d="M16 4.4L17.32 8.22L21.14 9.54L17.32 10.86L16 14.68L14.68 10.86L10.86 9.54L14.68 8.22L16 4.4Z"
        fill={sparkleColor}
      />
    </svg>
  );
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 28,
  variant = 'default',
  showWordmark = true,
  className = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandMark size={size} variant={variant} />
      {showWordmark && (
        <span className="text-[19px] font-extrabold leading-none tracking-[-0.03em] whitespace-nowrap font-display">
          <span className={variant === 'light' ? 'text-white' : 'text-[#17233B]'}>
            Twiggy{' '}
          </span>
          <span className="text-[#F26722]">Genie</span>
        </span>
      )}
    </span>
  );
};
