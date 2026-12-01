import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  BellRing,
  CheckCircle2,
  Download,
  ExternalLink,
  GitBranch,
  Image as ImageIcon,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useAppConfig } from '../../hooks/useAppConfig';
import { sanitizeMediaUrl, formatRelativeTimeTr, formatCountTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { useToast } from '../ui/Toast';

interface AdminNotificationPanelProps {
  open: boolean;
  onClose: () => void;
}

type AdminTab = 'push' | 'verify' | 'apk' | 'github';

interface AdminStatus {
  envConfigured: boolean;
  claimed: boolean;
  authenticated: boolean;
  oneSignalConfigured: boolean;
  serviceRoleConfigured?: boolean;
  githubRepo: string;
  apkDownloadUrl?: string;
}

interface GithubUpdateData {
  repo: string;
  id: string;
  kind: 'release' | 'commit';
  versionTag: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  author: string;
}

interface AdminUserRow {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  followers_count: number;
  is_verified: boolean;
}

export function AdminNotificationPanel({ open, onClose }: AdminNotificationPanelProps) {
  const { showToast } = useToast();
  const { apkDownloadUrl, refreshAppConfig } = useAppConfig();

  // Bearer token kept strictly in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('push');

  const [passcode, setPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Notification Form Fields
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [launchUrl, setLaunchUrl] = useState('');
  const [bigPicture, setBigPicture] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Mavi Tik Yönetimi
  const [userSearch, setUserSearch] = useState('');
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);

  // APK İndirme Linki Yönetimi
  const [apkInput, setApkInput] = useState('');
  const [savingApk, setSavingApk] = useState(false);

  // Şifre Değiştirme (Runtime şifre aktifken)
  const [newPasscode, setNewPasscode] = useState('');
  const [changingPasscode, setChangingPasscode] = useState(false);

  // GitHub Release / Change Watcher
  const [repoInput, setRepoInput] = useState('');
  const [checkingGithub, setCheckingGithub] = useState(false);
  const [githubUpdate, setGithubUpdate] = useState<GithubUpdateData | null>(null);
  const [hasUnnotifiedChange, setHasUnnotifiedChange] = useState(false);
  const [notifyingGithub, setNotifyingGithub] = useState(false);

  const fetchStatus = useCallback(
    async (tokenOverride?: string | null) => {
      setLoadingStatus(true);
      try {
        const activeToken = tokenOverride !== undefined ? tokenOverride : adminToken;
        const headers: Record<string, string> = {};
        if (activeToken) {
          headers.Authorization = `Bearer ${activeToken}`;
        }
        const res = await fetch('/api/admin/status', { headers });
        const data = (await res.json()) as AdminStatus;
        setStatus(data);
        if (data.githubRepo && !repoInput) {
          setRepoInput(data.githubRepo);
        }
        if (typeof data.apkDownloadUrl === 'string' && !apkInput) {
          setApkInput(data.apkDownloadUrl);
        }
        if (!data.authenticated && activeToken) {
          setAdminToken(null);
        }
      } catch {
        showToast('Sunucu durumuna ulaşılamadı.', 'error');
      } finally {
        setLoadingStatus(false);
      }
    },
    [adminToken, repoInput, apkInput, showToast]
  );

  useEffect(() => {
    if (open) {
      fetchStatus();
      if (apkDownloadUrl && !apkInput) {
        setApkInput(apkDownloadUrl);
      }
    }
  }, [open, fetchStatus, apkDownloadUrl, apkInput]);

  const fetchAdminUsers = useCallback(
    async (tokenToUse?: string | null, q = userSearch) => {
      const token = tokenToUse ?? adminToken;
      if (!token) return;
      setLoadingUsers(true);
      try {
        const qs = new URLSearchParams({ q: q.trim() }).toString();
        const res = await fetch(`/api/admin/users?${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as {
          users?: AdminUserRow[];
          error?: string;
        };
        if (!res.ok) {
          if (res.status === 401) setAdminToken(null);
          showToast(data.error || 'Kullanıcılar yüklenemedi.', 'error');
        } else {
          setAdminUsers(data.users || []);
        }
      } catch {
        showToast('Kullanıcı listesi alınırken hata oluştu.', 'error');
      } finally {
        setLoadingUsers(false);
      }
    },
    [adminToken, userSearch, showToast]
  );

  useEffect(() => {
    if (open && adminToken && activeTab === 'verify') {
      const timer = window.setTimeout(() => {
        fetchAdminUsers(adminToken, userSearch);
      }, 220);
      return () => window.clearTimeout(timer);
    }
  }, [open, adminToken, activeTab, userSearch, fetchAdminUsers]);

  const checkGithubUpdates = useCallback(
    async (tokenToUse?: string | null, explicitRepo?: string) => {
      const token = tokenToUse ?? adminToken;
      const targetRepo = (explicitRepo ?? repoInput).trim();
      if (!token || !targetRepo) return;

      setCheckingGithub(true);
      try {
        const qs = new URLSearchParams({ repo: targetRepo }).toString();
        const res = await fetch(`/api/github/latest-update?${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as {
          configured?: boolean;
          update?: GithubUpdateData | null;
          hasUnnotifiedChange?: boolean;
          error?: string;
        };
        if (!res.ok) {
          showToast(data.error || 'GitHub kontrol edilemedi.', 'error');
        } else if (data.update) {
          setGithubUpdate(data.update);
          setHasUnnotifiedChange(Boolean(data.hasUnnotifiedChange));
        }
      } catch {
        showToast('GitHub bağlantısı sırasında hata oluştu.', 'error');
      } finally {
        setCheckingGithub(false);
      }
    },
    [adminToken, repoInput, showToast]
  );

  useEffect(() => {
    if (open && adminToken && status?.githubRepo) {
      checkGithubUpdates(adminToken, status.githubRepo);
    }
  }, [open, adminToken, status?.githubRepo, checkGithubUpdates]);

  if (!open) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim() || authBusy) return;

    setAuthBusy(true);
    const endpoint = status?.claimed ? '/api/admin/login' : '/api/admin/claim';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        showToast(data.error || 'Doğrulama başarısız.', 'error');
      } else {
        setAdminToken(data.token);
        setPasscode('');
        showToast(
          status?.claimed
            ? 'Yönetici paneline giriş yapıldı.'
            : 'Yönetici şifren oluşturuldu ve giriş yapıldı.',
          'success'
        );
        await fetchStatus(data.token);
      }
    } catch {
      showToast('Yönetici sunucusuna bağlanılamadı.', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showToast('Bildirim başlığı ve mesajı zorunludur.', 'error');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSend = async () => {
    if (!adminToken || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/send-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          url: launchUrl.trim() || undefined,
          bigPicture: bigPicture.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        recipients?: number | null;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 401) setAdminToken(null);
        showToast(data.error || 'Bildirim gönderilemedi.', 'error');
      } else {
        const countLabel =
          typeof data.recipients === 'number'
            ? ` (${data.recipients} aboneye iletildi)`
            : '';
        showToast(`Push bildirimi başarıyla gönderildi!${countLabel}`, 'success');
        setConfirmOpen(false);
        setTitle('');
        setMessage('');
        setLaunchUrl('');
        setBigPicture('');
      }
    } catch {
      showToast('Bildirim isteği gönderilirken ağ hatası oluştu.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleVerifyUser = async (target: AdminUserRow) => {
    if (!adminToken || verifyingUserId) return;
    setVerifyingUserId(target.id);
    const nextVal = !target.is_verified;

    try {
      const res = await fetch('/api/admin/verify-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: target.id, verified: nextVal }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        is_verified?: boolean;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 401) setAdminToken(null);
        showToast(data.error || 'Mavi tik güncellenemedi.', 'error');
      } else {
        setAdminUsers((prev) =>
          prev.map((u) => (u.id === target.id ? { ...u, is_verified: nextVal } : u))
        );
        await refreshAppConfig();
        showToast(
          nextVal
            ? `@${target.username} hesabına mavi tik verildi!`
            : `@${target.username} hesabının mavi tiki kaldırıldı.`,
          nextVal ? 'success' : 'info'
        );
      }
    } catch {
      showToast('Mavi tik işlemi sırasında ağ hatası oluştu.', 'error');
    } finally {
      setVerifyingUserId(null);
    }
  };

  const handleSaveApkLink = async (explicitEmpty = false) => {
    if (!adminToken || savingApk) return;
    setSavingApk(true);
    const targetUrl = explicitEmpty ? '' : apkInput.trim();

    try {
      const res = await fetch('/api/admin/apk-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ apkUrl: targetUrl }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        apkDownloadUrl?: string;
        error?: string;
      };

      if (!res.ok) {
        if (res.status === 401) setAdminToken(null);
        showToast(data.error || 'APK linki kaydedilemedi.', 'error');
      } else {
        setApkInput(data.apkDownloadUrl || '');
        await refreshAppConfig();
        showToast(
          data.apkDownloadUrl
            ? 'APK indirme linki tüm kullanıcılar için yayınlandı!'
            : 'APK indirme linki kaldırıldı.',
          data.apkDownloadUrl ? 'success' : 'info'
        );
      }
    } catch {
      showToast('APK linki güncellenirken ağ hatası oluştu.', 'error');
    } finally {
      setSavingApk(false);
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || changingPasscode || newPasscode.trim().length < 6) return;
    setChangingPasscode(true);
    try {
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ newPasscode: newPasscode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok) {
        showToast(data.error || 'Şifre güncellenemedi.', 'error');
      } else {
        if (data.token) setAdminToken(data.token);
        setNewPasscode('');
        showToast('Yönetici şifresi güncellendi.', 'success');
      }
    } catch {
      showToast('Şifre güncellenirken ağ hatası oluştu.', 'error');
    } finally {
      setChangingPasscode(false);
    }
  };

  const handleSendGithubReleasePush = async () => {
    if (!adminToken || !repoInput.trim() || notifyingGithub) return;
    setNotifyingGithub(true);
    try {
      const res = await fetch('/api/github/notify-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ repo: repoInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        recipients?: number | null;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error || 'Sürüm bildirimi gönderilemedi.', 'error');
      } else {
        setHasUnnotifiedChange(false);
        showToast('Yeni sürüm bildirimi tüm kullanıcılara gönderildi!', 'success');
      }
    } catch {
      showToast('Sürüm bildirimi gönderilemedi.', 'error');
    } finally {
      setNotifyingGithub(false);
    }
  };

  const safePreviewImage = sanitizeMediaUrl(bigPicture);
  const previewLaunchDisplay = launchUrl.trim() || window.location.origin;

  const tabs: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'push', label: 'Bildirim', icon: BellRing },
    { id: 'verify', label: 'Mavi Tik', icon: BadgeCheck },
    { id: 'apk', label: 'APK Linki', icon: Download },
    { id: 'github', label: 'GitHub & Güvenlik', icon: GitBranch },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bivideo Yönetici Paneli"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden my-auto"
      >
        {/* Üst Başlık */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">
                Bivideo Yönetici Paneli
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Mavi Tik Yetkilendirme · APK İndirme Linki · Push Bildirim · GitHub Sürüm
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sekme Çubuğu (Giriş yapıldıktan sonra) */}
        {adminToken && status?.authenticated && (
          <div className="px-5 pt-3 pb-2 border-b border-zinc-200 dark:border-white/[0.08] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* İçerik */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {loadingStatus ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2 text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin text-rose-500" />
              <span className="text-xs">Yönetici durumu kontrol ediliyor...</span>
            </div>
          ) : !adminToken || !status?.authenticated ? (
            /* Yönetici Şifre Girişi veya İlk Kurulum Ekranı */
            <form
              onSubmit={handleAuthSubmit}
              className="max-w-sm mx-auto py-6 space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center mx-auto text-rose-500">
                {status?.claimed ? (
                  <Lock className="w-6 h-6" />
                ) : (
                  <KeyRound className="w-6 h-6" />
                )}
              </div>

              <div className="space-y-1">
                <h3 className="font-display font-semibold text-base">
                  {status?.claimed
                    ? 'Yönetici Girişi'
                    : 'Yönetici Şifreni Oluştur'}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  {status?.claimed
                    ? 'Mavi tik vermek, APK indirme linki eklemek ve bildirim göndermek için şifreni gir.'
                    : 'Kendi belirleyeceğin en az 6 karakterlik yönetici şifresini gir (veya kalıcı şifre için ADMIN_PASSCODE ortam değişkenini kullan).'}
                </p>
              </div>

              <input
                type="password"
                required
                minLength={status?.claimed ? 1 : 6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Yönetici şifresi..."
                className="w-full px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />

              <button
                type="submit"
                disabled={authBusy || !passcode.trim()}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>
                  {status?.claimed ? 'Yönetici Panelini Aç' : 'Şifreyi Kaydet ve Giriş Yap'}
                </span>
              </button>
            </form>
          ) : activeTab === 'push' ? (
            <>
              {!status.oneSignalConfigured && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">OneSignal Sunucu Anahtarları Eksik</p>
                    <p className="leading-relaxed opacity-90">
                      Bildirim göndermek için sunucu ortam değişkenlerine{' '}
                      <code className="font-mono font-semibold">ONESIGNAL_APP_ID</code> ve{' '}
                      <code className="font-mono font-semibold">ONESIGNAL_REST_API_KEY</code>{' '}
                      eklemen gerekir.
                    </p>
                  </div>
                </div>
              )}

              <form onSubmit={handleRequestSend} className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="push-title"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Bildirim Başlığı <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="push-title"
                      type="text"
                      required
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Örn: Bivideo'da Yeni Özellikler Yayında!"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="push-message"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Bildirim Mesajı <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      id="push-message"
                      required
                      rows={3}
                      maxLength={500}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Kullanıcılara iletilecek kısa ve net mesaj..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="push-url"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Yönlendirilecek URL (İsteğe Bağlı)
                      </label>
                      <div className="relative">
                        <Link2 className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="push-url"
                          type="text"
                          value={launchUrl}
                          onChange={(e) => setLaunchUrl(e.target.value)}
                          placeholder="Boş bırakılırsa ana sayfa açılır"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="push-image"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Görsel URL / Big Picture (İsteğe Bağlı)
                      </label>
                      <div className="relative">
                        <ImageIcon className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="push-image"
                          type="url"
                          value={bigPicture}
                          onChange={(e) => setBigPicture(e.target.value)}
                          placeholder="https://.../gorsel.jpg"
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {confirmOpen ? (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Tüm abonelere gönderilsin mi?
                      </p>
                      <p className="text-zinc-600 dark:text-zinc-400 mt-0.5">
                        OneSignal üzerinden kayıtlı tüm cihaz ve tarayıcılara iletilecektir.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => setConfirmOpen(false)}
                        className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/15 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={sending}
                        onClick={handleConfirmSend}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {sending ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Gönderiliyor...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Onayla ve Gönder</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!title.trim() || !message.trim() || sending}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      <span>Bildirimi Gönder</span>
                    </button>
                  </div>
                )}
              </form>

              <section className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  <Smartphone className="w-4 h-4 text-rose-500" />
                  <span>Canlı Mobil Bildirim Önizlemesi (Android)</span>
                </div>

                <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-950 p-4 text-white shadow-inner space-y-3">
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                    <span>12:45 · 5G</span>
                    <span>%94</span>
                  </div>

                  <div className="rounded-2xl bg-zinc-900/95 border border-white/10 p-3.5 space-y-2.5 shadow-lg">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-md bg-rose-600 text-white font-display font-bold text-[11px] flex items-center justify-center">
                          B
                        </span>
                        <span className="font-medium text-zinc-300">Bivideo</span>
                        <span>· Şimdi</span>
                      </div>
                      <span className="text-[10px] truncate max-w-[160px] text-sky-400">
                        {previewLaunchDisplay}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white leading-snug break-words">
                        {title.trim() || 'Bildirim Başlığı Buraya Gelecek'}
                      </p>
                      <p className="text-xs text-zinc-300 leading-relaxed break-words">
                        {message.trim() ||
                          'Kullanıcıların Android ve web bildirim ekranında göreceği mesaj metni burada önizlenir.'}
                      </p>
                    </div>

                    {safePreviewImage && (
                      <div className="rounded-xl overflow-hidden bg-black/40 border border-white/10 max-h-40">
                        <img
                          src={safePreviewImage}
                          alt="Bildirim görsel önizlemesi"
                          referrerPolicy="no-referrer"
                          className="w-full max-h-40 object-cover"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </>
          ) : activeTab === 'verify' ? (
            /* 2. MAVİ TİK YÖNETİMİ (YALNIZCA ADMİN) */
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3.5 flex items-start gap-2.5 text-xs text-sky-700 dark:text-sky-300">
                <BadgeCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
                <div className="space-y-1">
                  <p className="font-semibold">Mavi Tik (Onaylı Hesap) Yetkilendirmesi</p>
                  <p className="opacity-90 leading-relaxed">
                    Mavi tik yalnızca bu yönetici panelinden verilebilir veya kaldırılabilir. Kullanıcılar kendi profillerinden mavi tik alamaz.
                    {!status.serviceRoleConfigured && (
                      <>
                        {' '}Kalıcı veritabanı kaydı için sunucu sırlarına{' '}
                        <code className="font-mono font-semibold">SUPABASE_SERVICE_ROLE_KEY</code>{' '}
                        ekleyebilirsiniz; şimdilik anlık sunucu oturumunda da aktif çalışır.
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Kullanıcı adı veya ad soyad ara..."
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => fetchAdminUsers(adminToken, userSearch)}
                  disabled={loadingUsers}
                  className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                  <span>Yenile</span>
                </button>
              </div>

              {loadingUsers ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-500" />
                </div>
              ) : adminUsers.length === 0 ? (
                <p className="text-center text-xs text-zinc-500 py-8">
                  Arama kriterine uygun kullanıcı bulunamadı.
                </p>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-white/[0.08] rounded-2xl border border-zinc-200 dark:border-white/[0.08] overflow-hidden">
                  {adminUsers.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-zinc-900/50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={u.avatar_url} username={u.username} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold truncate">@{u.username}</span>
                            <VerifiedBadge userId={u.id} verified={u.is_verified} size="sm" />
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                            {u.full_name ? `${u.full_name} · ` : ''}
                            {formatCountTr(u.followers_count)} takipçi
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={verifyingUserId === u.id}
                        onClick={() => handleToggleVerifyUser(u)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          u.is_verified
                            ? 'border border-zinc-300 dark:border-white/15 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-rose-500/15 hover:text-rose-500'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                        }`}
                      >
                        {verifyingUserId === u.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <BadgeCheck className="w-3.5 h-3.5" />
                        )}
                        <span>{u.is_verified ? 'Mavi Tiki Kaldır' : 'Mavi Tik Ver'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'apk' ? (
            /* 3. APK İNDİRME LİNKİ YÖNETİMİ */
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                  <Download className="w-4 h-4" />
                  <span>Android APK İndirme Bağlantısı</span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  Buraya doğrudan APK dosya indirme bağlantını (örneğin GitHub Releases, Google Drive direkt indirme veya kendi sunucu linkin) kaydettiğinde tüm kullanıcılar arayüzde <strong>APK İndir</strong> butonunu görür ve uygulamayı indirebilir.
                </p>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="admin-apk-url"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  APK İndirme Linki (https://...)
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-apk-url"
                    type="url"
                    value={apkInput}
                    onChange={(e) => setApkInput(e.target.value)}
                    placeholder="https://github.com/kullanici/bivideo/releases/latest/download/bivideo.apk"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {apkDownloadUrl ? (
                  <button
                    type="button"
                    disabled={savingApk}
                    onClick={() => handleSaveApkLink(true)}
                    className="px-4 py-2.5 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Linki Kaldır</span>
                  </button>
                ) : (
                  <span className="text-xs text-zinc-400">Henüz aktif APK linki yok</span>
                )}

                <button
                  type="button"
                  disabled={savingApk || !apkInput.trim()}
                  onClick={() => handleSaveApkLink(false)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  {savingApk ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>APK Linkini Kaydet ve Yayınla</span>
                </button>
              </div>

              {apkDownloadUrl && (
                <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/60 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Yayındaki APK Bağlantısı
                    </p>
                    <p className="text-[11px] text-emerald-500 truncate mt-0.5">
                      {apkDownloadUrl}
                    </p>
                  </div>
                  <a
                    href={apkDownloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Test Et</span>
                  </a>
                </div>
              )}
            </div>
          ) : (
            /* 4. GITHUB SÜRÜM TAKİBİ & YÖNETİCİ ŞİFRESİ */
            <div className="space-y-5">
              <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-sky-500" />
                    <h3 className="font-display font-semibold text-sm">
                      GitHub Yeni Sürüm &amp; Değişiklik Takibi
                    </h3>
                  </div>
                  {hasUnnotifiedChange && githubUpdate && (
                    <span className="text-[11px] font-semibold text-emerald-500">
                      Yeni Değişiklik Algılandı!
                    </span>
                  )}
                </div>

                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  GitHub deponu (<code className="font-mono">kullanici/repo</code>) kontrol ederek yeni sürüm veya commit değişikliklerini tek tıkla bildirim olarak yayınla. Otomatik gönderim için Webhook URL:{' '}
                  <code className="font-mono text-rose-500">/api/webhooks/github</code>
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="Örn: kullaniciadi/bivideo"
                    className="flex-1 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                  />
                  <button
                    type="button"
                    disabled={checkingGithub || !repoInput.trim()}
                    onClick={() => checkGithubUpdates(adminToken, repoInput)}
                    className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    {checkingGithub ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>GitHub’ı Kontrol Et</span>
                  </button>
                </div>

                {githubUpdate && (
                  <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-sky-500">
                            {githubUpdate.kind === 'release' ? 'Sürüm' : 'Commit'}:{' '}
                            {githubUpdate.versionTag}
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            {formatRelativeTimeTr(githubUpdate.publishedAt)}
                          </span>
                        </div>
                        <p className="text-sm font-semibold mt-0.5 truncate">
                          {githubUpdate.title}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                          {githubUpdate.summary}
                        </p>
                      </div>

                      <a
                        href={githubUpdate.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-lg text-zinc-400 hover:text-sky-500 shrink-0"
                        title="GitHub'da aç"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(`🚀 Bivideo Güncellendi (${githubUpdate.versionTag})`);
                          setMessage(githubUpdate.title);
                          setConfirmOpen(false);
                          setActiveTab('push');
                          showToast('Sürüm bilgisi bildirim formuna aktarıldı.', 'info');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      >
                        Forma Doldur
                      </button>

                      <button
                        type="button"
                        disabled={notifyingGithub}
                        onClick={handleSendGithubReleasePush}
                        className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        {notifyingGithub ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Rocket className="w-3.5 h-3.5" />
                        )}
                        <span>Yeni Sürüm Bildirimi Gönder</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Yönetici Şifresi Değiştirme (Eğer ADMIN_PASSCODE env var yoksa) */}
              <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/60 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-rose-500" />
                  <h3 className="font-display font-semibold text-sm">Yönetici Şifresi</h3>
                </div>
                {status.envConfigured ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Şifren şu anda sunucu ortam değişkeni (<code className="font-mono">ADMIN_PASSCODE</code>) üzerinden yönetiliyor.
                  </p>
                ) : (
                  <form onSubmit={handleChangePasscode} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      minLength={6}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      placeholder="Yeni yönetici şifresi (en az 6 karakter)..."
                      className="flex-1 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                    />
                    <button
                      type="submit"
                      disabled={changingPasscode || newPasscode.trim().length < 6}
                      className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 disabled:opacity-45 text-xs font-semibold whitespace-nowrap"
                    >
                      {changingPasscode ? 'Kaydediliyor...' : 'Şifreyi Güncelle'}
                    </button>
                  </form>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
