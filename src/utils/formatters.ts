export function formatRelativeTimeTr(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSec < 45) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} sa önce`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} gün önce`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks} hf önce`;

  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatMessageTimeTr(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountTr(num: number): string {
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace('.', ',')} Mn`;
  }
  if (num >= 10_000) {
    return `${(num / 1_000).toFixed(1).replace('.', ',')} B`;
  }
  return new Intl.NumberFormat('tr-TR').format(num);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function sanitizeMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function translateAuthErrorTr(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Kullanıcı adı veya şifre hatalı.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Hesap henüz etkinleştirilemedi. Lütfen tekrar deneyin.';
  }
  if (lower.includes('user already registered')) {
    return 'Bu kullanıcı adı alınmış.';
  }
  if (lower.includes('password should be at least')) {
    return 'Şifreniz en az 6 karakter uzunluğunda olmalıdır.';
  }
  if (lower.includes('duplicate key') || lower.includes('unique')) {
    return 'Bu kullanıcı adı alınmış.';
  }
  if (lower.includes('rate limit')) {
    return 'Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.';
  }
  return message;
}
