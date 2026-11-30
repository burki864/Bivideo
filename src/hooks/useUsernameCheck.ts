import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type UsernameCheckStatus =
  | 'idle'
  | 'invalid'
  | 'checking'
  | 'available'
  | 'taken'
  | 'unchanged'
  | 'error';

export interface UsernameCheckResult {
  status: UsernameCheckStatus;
  message: string;
  normalized: string;
}

const USERNAME_REGEX = /^[a-z0-9_.]{3,30}$/;

export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

function formatCheckErrorTr(err: { code?: string; message?: string; status?: number }): string {
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();

  if (code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('could not find the table')) {
    return 'Veritabanı tabloları henüz kurulmamış. SQL şemasını çalıştırın.';
  }
  if (code === '42501' || msg.includes('permission denied')) {
    return 'profiles tablosu okuma izni eksik. SQL şemasını tekrar çalıştırın.';
  }
  if (err.status === 401 || msg.includes('invalid api key') || msg.includes('jwt')) {
    return 'Supabase Anon Key geçersiz görünüyor.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Supabase sunucusuna ulaşılamadı. URL ve internet bağlantınızı kontrol edin.';
  }
  return `Doğrulama hatası: ${err.message || 'Bilinmeyen hata'}`;
}

export function useUsernameCheck(
  rawUsername: string,
  options?: {
    currentUsername?: string;
    excludeUserId?: string;
  }
): UsernameCheckResult {
  const normalized = normalizeUsername(rawUsername);
  const currentNormalized = options?.currentUsername
    ? normalizeUsername(options.currentUsername)
    : undefined;
  const excludeUserId = options?.excludeUserId;

  const [state, setState] = useState<{ status: UsernameCheckStatus; message: string }>({
    status: 'idle',
    message: '',
  });

  useEffect(() => {
    if (!normalized) {
      setState({ status: 'idle', message: '' });
      return;
    }

    if (currentNormalized && normalized === currentNormalized) {
      setState({ status: 'unchanged', message: 'Mevcut kullanıcı adınız' });
      return;
    }

    if (!USERNAME_REGEX.test(normalized)) {
      setState({
        status: 'invalid',
        message: '3-30 karakter; yalnızca küçük harf, rakam, "_" ve "." kullanabilirsiniz.',
      });
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setState({
        status: 'error',
        message: 'Kullanıcı adı kontrolü için Supabase bağlantısı gerekli.',
      });
      return;
    }

    const client = supabase;
    let cancelled = false;
    setState({ status: 'checking', message: 'Kullanıcı adı kontrol ediliyor...' });

    const timer = window.setTimeout(async () => {
      try {
        // 1. Önce RPC fonksiyonunu dene
        const rpcArgs: Record<string, string> = {
          requested_username: normalized,
        };
        if (excludeUserId) {
          rpcArgs.exclude_user_id = excludeUserId;
        }

        const { data: rpcAvailable, error: rpcError } = await client.rpc(
          'check_username_available',
          rpcArgs
        );

        if (cancelled) return;

        if (!rpcError && typeof rpcAvailable === 'boolean') {
          setState(
            rpcAvailable
              ? { status: 'available', message: 'Bu kullanıcı adı uygun' }
              : { status: 'taken', message: 'Bu kullanıcı adı alınmış' }
          );
          return;
        }

        // 2. Fallback: profiles tablosunda doğrudan kontrol
        let query = client
          .from('profiles')
          .select('id')
          .eq('username', normalized)
          .limit(1);

        if (excludeUserId) {
          query = query.neq('id', excludeUserId);
        }

        const { data: rows, error: selectError } = await query;
        if (cancelled) return;

        if (selectError) {
          setState({
            status: 'error',
            message: formatCheckErrorTr(selectError),
          });
          return;
        }

        if (rows && rows.length > 0) {
          setState({ status: 'taken', message: 'Bu kullanıcı adı alınmış' });
        } else {
          setState({ status: 'available', message: 'Bu kullanıcı adı uygun' });
        }
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Ağ hatası';
          setState({
            status: 'error',
            message: formatCheckErrorTr({ message }),
          });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalized, currentNormalized, excludeUserId]);

  return {
    status: state.status,
    message: state.message,
    normalized,
  };
}
