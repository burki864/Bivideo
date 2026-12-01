import { useEffect, useState } from 'react';
import { RefreshCw, Rocket, X } from 'lucide-react';

const DISMISSED_UPDATE_KEY = 'bivideo_dismissed_github_update';

interface LatestUpdateResponse {
  configured: boolean;
  update?: {
    id: string;
    versionTag: string;
    title: string;
    kind: 'release' | 'commit';
  } | null;
}

export function GitHubUpdateBanner() {
  const [update, setUpdate] = useState<LatestUpdateResponse['update']>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch('/api/github/latest-update');
        if (!res.ok) return;
        const data = (await res.json()) as LatestUpdateResponse;
        if (!active || !data.configured || !data.update) return;

        let dismissedId: string | null = null;
        try {
          dismissedId = window.localStorage.getItem(DISMISSED_UPDATE_KEY);
        } catch {
          // Ignore
        }

        if (dismissedId !== data.update.id) {
          setUpdate(data.update);
        }
      } catch {
        // Ignore silent background version check error
      }
    };

    check();
    const interval = window.setInterval(check, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  if (!update) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISSED_UPDATE_KEY, update.id);
    } catch {
      // Ignore
    }
    setUpdate(null);
  };

  return (
    <div className="animate-fade-up max-w-xl mx-auto px-3 sm:px-4 pt-3">
      <div className="rounded-2xl border border-sky-500/30 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xl px-4 py-3 shadow-lg flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
            <Rocket className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-950 dark:text-zinc-50 truncate">
              Yeni Sürüm Mevcut ({update.versionTag})
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {update.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              dismiss();
              window.location.reload();
            }}
            className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Yenile</span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
