import { useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from './Toast';

const PROMPT_DISMISSED_KEY = 'bivideo_notif_prompt_answered';

export function NotificationPromptBanner() {
  const { setNotificationsEnabled } = useAuth();
  const { showToast } = useToast();

  const [visible, setVisible] = useState<boolean>(() => {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return false;
    try {
      return window.localStorage.getItem(PROMPT_DISMISSED_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  if (!visible) return null;

  const handleDismiss = async (enable: boolean) => {
    try {
      window.localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
    } catch {
      // Ignore
    }
    setVisible(false);

    if (enable) {
      const ok = await setNotificationsEnabled(true);
      if (ok) {
        showToast('Anlık bildirimler açıldı! Uygulamayı indirmesen bile bildirim alacaksın.', 'success');
      } else {
        showToast('Tarayıcı bildirim izni verilmedi. Ayarlardan tekrar deneyebilirsin.', 'info');
      }
    } else {
      await setNotificationsEnabled(false);
    }
  };

  return (
    <div className="animate-fade-up max-w-xl mx-auto px-3 sm:px-4 pt-3">
      <div className="rounded-2xl border border-rose-500/25 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xl p-4 shadow-lg flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
          <BellRing className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0 space-y-2.5">
          <div>
            <p className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Anlık bildirim almak ister misin?
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed mt-0.5">
              Takip istekleri, yeni mesajlar ve beğeniler için uygulamayı indirmesen bile bildirim alabilirsin. İstediğin zaman Ayarlar'dan kapatabilirsin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDismiss(true)}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors"
            >
              Evet, Bildirimleri Aç
            </button>
            <button
              type="button"
              onClick={() => handleDismiss(false)}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Şimdi Değil
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleDismiss(false)}
          aria-label="Kapat"
          className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
