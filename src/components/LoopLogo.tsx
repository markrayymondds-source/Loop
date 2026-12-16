interface LoopLogoProps {
  size?: number;
  withWordmark?: boolean;
}

export function LoopLogo({ size = 28, withWordmark = true }: LoopLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="9" className="fill-[#E8452E] dark:fill-[#FF5A43]" />
        <path
          d="M11.2 20.5C8.6 20.5 6.5 18.4 6.5 15.8C6.5 13.2 8.6 11.1 11.2 11.1C14.1 11.1 16.2 14.3 18.2 17.1C19.4 18.8 20.5 20.5 22.4 20.5C24.3 20.5 25.5 19 25.5 16.2C25.5 13.3 23.6 11.5 21.1 11.5C19.5 11.5 18.4 12.3 17.5 13.5"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="21.5" cy="11.5" r="1.5" fill="white" />
      </svg>
      {withWordmark && (
        <span className="font-display text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
          Loop
        </span>
      )}
    </span>
  );
}
