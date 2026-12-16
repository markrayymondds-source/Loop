import React from 'react';

interface RichCaptionProps {
  text: string;
  onHashtagClick?: (tag: string) => void;
  onMentionClick?: (username: string) => void;
}

export function RichCaption({ text, onHashtagClick, onMentionClick }: RichCaptionProps) {
  const parts = text.split(/(#[a-zA-Z0-9_]{1,48}|@[a-zA-Z0-9._]{3,30})/g);

  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, idx) => {
        if (part.startsWith('#') && part.length > 1) {
          const tag = part.slice(1).toLowerCase();
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onHashtagClick?.(tag)}
              className="font-medium text-[#E8452E] dark:text-[#FF5A43] hover:underline focus-visible:outline-2 focus-visible:outline-[#E8452E] rounded"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith('@') && part.length > 3) {
          const username = part.slice(1).toLowerCase();
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onMentionClick?.(username)}
              className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#E8452E] dark:hover:text-[#FF5A43] hover:underline focus-visible:outline-2 focus-visible:outline-[#E8452E] rounded"
            >
              {part}
            </button>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
