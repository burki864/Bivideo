import { useState } from 'react';
import { Check, Copy, Database, X } from 'lucide-react';
import schemaSql from '../../../supabase/schema.sql?raw';

interface SupabaseSetupModalProps {
  open: boolean;
  onClose: () => void;
}

export function SupabaseSetupModal({ open, onClose }: SupabaseSetupModalProps) {
  const [copiedSql, setCopiedSql] = useState(false);

  if (!open) return null;

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(schemaSql);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sql-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-rose-500" />
            <h2 id="sql-modal-title" className="font-display font-semibold text-base text-zinc-900 dark:text-zinc-50">
              Supabase Veritabanı Şeması ve Kurulum
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm text-zinc-600 dark:text-zinc-300">
          <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-2">
            <p className="font-medium text-zinc-900 dark:text-zinc-100">
              Adım 1: Ortam Değişkenlerini Tanımlayın
            </p>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Proje kökündeki ortam değişkenlerine <code className="font-mono text-rose-500">VITE_SUPABASE_URL</code> ve{' '}
              <code className="font-mono text-rose-500">VITE_SUPABASE_ANON_KEY</code> değerlerini ekleyin.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                Adım 2: SQL Şemasını Supabase SQL Editor içinde Çalıştırın
              </p>
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSql ? 'Kopyalandı' : 'SQL Kopyala'}
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-zinc-950 text-zinc-200 border border-white/[0.08] font-mono text-xs leading-relaxed overflow-x-auto max-h-96">
              {schemaSql}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
