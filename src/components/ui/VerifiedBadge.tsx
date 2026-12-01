import { useAppConfig } from '../../hooks/useAppConfig';

interface VerifiedBadgeProps {
  userId?: string | null;
  verified?: boolean | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-[18px] h-[18px]',
};

export function VerifiedBadge({
  userId,
  verified,
  size = 'sm',
  className = '',
}: VerifiedBadgeProps) {
  const { isUserVerified } = useAppConfig();
  const show = isUserVerified(userId, verified);
  if (!show) return null;

  return (
    <span
      title="Onaylı Hesap"
      aria-label="Onaylı Hesap"
      className={`inline-flex items-center justify-center shrink-0 align-middle ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={SIZE_CLASSES[size]}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10.5" fill="#0ea5e9" />
        <path
          d="M8 12.4l2.6 2.6 5.4-5.8"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
