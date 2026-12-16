export function PostSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden animate-pulse"
    >
      <div className="flex items-center gap-3 p-4">
        <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800" />
        <div className="space-y-2 flex-1">
          <div className="h-3.5 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-24 rounded bg-zinc-100 dark:bg-zinc-800/70" />
        </div>
      </div>
      <div className="aspect-[4/3] w-full bg-zinc-200/80 dark:bg-zinc-800/80" />
      <div className="p-4 space-y-2.5">
        <div className="flex gap-3">
          <div className="h-6 w-12 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-6 w-12 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-6 w-12 rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
        <div className="h-3.5 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-3.5 w-3/5 rounded bg-zinc-100 dark:bg-zinc-800/70" />
      </div>
    </div>
  );
}
