export function PostSkeleton() {
  return (
    <div className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-white/[0.08] rounded-2xl overflow-hidden animate-pulse">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="space-y-1.5">
            <div className="w-28 h-3.5 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="w-20 h-2.5 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
        </div>
        <div className="w-6 h-6 rounded bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="aspect-[4/5] w-full bg-zinc-200 dark:bg-zinc-800/80" />
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-4">
          <div className="w-6 h-6 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="w-6 h-6 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="w-6 h-6 rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
        <div className="w-24 h-3.5 rounded bg-zinc-200 dark:bg-zinc-800" />
        <div className="w-3/4 h-3 rounded bg-zinc-200 dark:bg-zinc-800" />
      </div>
    </div>
  );
}

export function StoriesSkeleton() {
  return (
    <div className="flex items-center gap-4 overflow-hidden py-2">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="flex flex-col items-center gap-2 shrink-0 animate-pulse">
          <div className="w-16 h-16 rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="w-12 h-2.5 rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
      ))}
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-8 animate-pulse">
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 pb-8 border-b border-zinc-200 dark:border-white/[0.08]">
        <div className="w-24 h-24 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0" />
        <div className="flex-1 space-y-4 w-full text-center sm:text-left">
          <div className="w-44 h-6 rounded bg-zinc-200 dark:bg-zinc-800 mx-auto sm:mx-0" />
          <div className="flex justify-center sm:justify-start gap-8">
            <div className="w-16 h-4 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="w-16 h-4 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="w-16 h-4 rounded bg-zinc-200 dark:bg-zinc-800" />
          </div>
          <div className="w-2/3 h-4 rounded bg-zinc-200 dark:bg-zinc-800 mx-auto sm:mx-0" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1.5 sm:gap-4 mt-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="aspect-square rounded-lg bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
    </div>
  );
}
