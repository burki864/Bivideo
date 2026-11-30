import { Fragment } from 'react';
import { sanitizeMediaUrl } from '../../utils/formatters';

interface RichMessageTextProps {
  text: string;
  isMine?: boolean;
}

const URL_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;

export function RichMessageText({ text, isMine = false }: RichMessageTextProps) {
  if (!text) return null;

  const parts = text.split(URL_REGEX);

  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, idx) => {
        if (URL_REGEX.test(part)) {
          URL_REGEX.lastIndex = 0;
          const rawHref = part.toLowerCase().startsWith('www.') ? `https://${part}` : part;
          const safeHref = sanitizeMediaUrl(rawHref);
          if (safeHref) {
            return (
              <a
                key={idx}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className={`underline underline-offset-2 font-medium break-all transition-colors ${
                  isMine
                    ? 'text-sky-200 hover:text-white'
                    : 'text-sky-500 dark:text-sky-400 hover:text-sky-400'
                }`}
              >
                {part}
              </a>
            );
          }
        }
        URL_REGEX.lastIndex = 0;
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </span>
  );
}
