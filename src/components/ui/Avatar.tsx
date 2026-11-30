import { useState } from 'react';
import { sanitizeMediaUrl } from '../../utils/formatters';

interface AvatarProps {
  src?: string | null;
  username?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  hasStory?: boolean;
  storyViewed?: boolean;
  isCloseFriendsStory?: boolean;
  isOnline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
  '2xl': 'w-24 h-24 md:w-28 md:h-28 text-2xl',
};

const RING_PAD_MAP = {
  xs: 'p-[1.5px]',
  sm: 'p-[2px]',
  md: 'p-[2px]',
  lg: 'p-[2.5px]',
  xl: 'p-[3px]',
  '2xl': 'p-[3px]',
};

export function Avatar({
  src,
  username = 'b',
  size = 'md',
  hasStory = false,
  storyViewed = false,
  isCloseFriendsStory = false,
  isOnline = false,
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const safeSrc = sanitizeMediaUrl(src);
  const initial = (username?.trim()?.[0] || 'B').toUpperCase();

  const inner = (
    <div
      className={`relative rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center font-display font-semibold text-zinc-700 dark:text-zinc-200 select-none shrink-0 ${SIZE_MAP[size]} ${
        hasStory ? 'ring-2 ring-white dark:ring-[#09090b]' : ''
      }`}
    >
      {safeSrc && !imgError ? (
        <img
          src={safeSrc}
          alt={`@${username}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );

  const ringClass = storyViewed
    ? 'bg-zinc-300 dark:bg-zinc-700'
    : isCloseFriendsStory
    ? 'bg-gradient-to-tr from-emerald-400 via-emerald-500 to-green-600'
    : 'bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {hasStory ? (
        <div className={`rounded-full ${RING_PAD_MAP[size]} ${ringClass}`}>
          {inner}
        </div>
      ) : (
        inner
      )}
      {isOnline && (
        <span
          title="Çevrimiçi"
          aria-label="Çevrimiçi"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#09090b]"
        />
      )}
    </div>
  );
}
