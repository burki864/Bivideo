import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Camera,
  CheckCircle2,
  CloudRain,
  Database,
  Download,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Save,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useUsernameCheck } from '../../hooks/useUsernameCheck';
import type { WeatherEffect } from '../../types/database';
import { translateAuthErrorTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { AvatarCropModal } from './AvatarCropModal';
import { CloseFriendsModal } from '../stories/CloseFriendsModal';
import { SupabaseSetupModal } from '../setup/SupabaseSetupModal';
import { AdminNotificationPanel } from '../admin/AdminNotificationPanel';
import { useToast } from '../ui/Toast';

export function SettingsView() {
  const {
    user,
    profile,
    theme,
    weatherEffect,
    notificationsEnabled,
    setTheme,
    setWeatherEffect,
    setNotificationsEnabled,
    refreshProfile,
    signOut,
  } = useAuth();
  const { apkDownloadUrl } = useAppConfig();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState(profile?.username || '');
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [isPrivate, setIsPrivate] = useState<boolean>(Boolean(profile?.is_private));
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const [saving, setSaving] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [closeFriendsOpen, setCloseFriendsOpen] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setFullName(profile.full_name || '');
      setBio(profile.bio || '');
      setIsPrivate(Boolean(profile.is_private));
    }
  }, [profile]);

  const usernameCheck = useUsernameCheck(username, {
    currentUsername: profile?.username,
    excludeUserId: user?.id,
  });

  const handleAvatarFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Lütfen geçerli bir görsel dosyası seçin.', 'error');
      return;
    }
    const url = URL.createObjectURL(file);
    setCropSrc(url);
  };

  const handleConfirmCrop = async (croppedBlob: Blob) => {
    if (!supabase || !user) return;
    const client = supabase;
    const filePath = `${user.id}/avatar-${Date.now()}.jpg`;

    const { error: uploadError } = await client.storage
      .from('avatars')
      .upload(filePath, croppedBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      showToast('Profil fotoğrafı yüklenemedi.', 'error');
      return;
    }

    const { data: urlData } = client.storage.from('avatars').getPublicUrl(filePath);

    const { error: updateErr } = await client
      .from('profiles')
      .update({ avatar_url: urlData.publicUrl })
      .eq('id', user.id);

    if (updateErr) {
      showToast('Profil fotoğrafı güncellenemedi.', 'error');
    } else {
      await refreshProfile();
      showToast('Profil fotoğrafın güncellendi.', 'success');
    }

    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !profile) return;
    const client = supabase;

    if (usernameCheck.status === 'taken') {
      showToast('Bu kullanıcı adı alınmış.', 'error');
      return;
    }
    if (usernameCheck.status !== 'available' && usernameCheck.status !== 'unchanged') {
      showToast('Lütfen geçerli bir kullanıcı adı girin.', 'error');
      return;
    }

    setSaving(true);

    if (usernameCheck.status === 'available') {
      const { data: available } = await client.rpc('check_username_available', {
        requested_username: usernameCheck.normalized,
        exclude_user_id: user.id,
      });
      if (available === false) {
        showToast('Bu kullanıcı adı alınmış.', 'error');
        setSaving(false);
        return;
      }
    }

    const { error } = await client
      .from('profiles')
      .update({
        username: usernameCheck.normalized,
        full_name: fullName.trim(),
        bio: bio.trim(),
      })
      .eq('id', user.id);

    if (error) {
      showToast(translateAuthErrorTr(error.message), 'error');
    } else {
      await refreshProfile();
      showToast('Profil ayarların kaydedildi.', 'success');
    }
    setSaving(false);
  };

  const handleTogglePrivate = async () => {
    if (!supabase || !user || privacyBusy) return;
    const client = supabase;
    setPrivacyBusy(true);
    const nextVal = !isPrivate;
    setIsPrivate(nextVal);
    const { error } = await client
      .from('profiles')
      .update({ is_private: nextVal })
      .eq('id', user.id);

    if (error) {
      setIsPrivate(!nextVal);
      showToast('Hesap gizlilik ayarı değiştirilemedi.', 'error');
    } else {
      await refreshProfile();
      showToast(
        nextVal
          ? 'Hesabın artık gizli. Yalnızca onayladığın kişiler seni takip edebilir.'
          : 'Hesabın herkese açık hale getirildi.',
        'success'
      );
    }
    setPrivacyBusy(false);
  };

  const handleToggleNotif = async () => {
    const next = !notificationsEnabled;
    const result = await setNotificationsEnabled(next);
    if (next && !result) {
      showToast('Tarayıcı bildirim izni verilmedi.', 'info');
    } else {
      showToast(
        result ? 'Anlık bildirimler açıldı!' : 'Anlık bildirimler kapatıldı.',
        result ? 'success' : 'info'
      );
    }
  };

  const canSave =
    !saving &&
    (usernameCheck.status === 'available' || usernameCheck.status === 'unchanged');

  const weatherOptions: {
    id: WeatherEffect;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'none', label: 'Kapalı', icon: Sparkles },
    { id: 'snow', label: 'Kar Yağışı', icon: Snowflake },
    { id: 'rain', label: 'Yağmur', icon: CloudRain },
    { id: 'aurora', label: 'Parıltı', icon: Sparkles },
  ];

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl tracking-tight">Ayarlar</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Profil bilgilerini, gizlilik tercihlerini, bildirimleri ve tema efektlerini yönet.
        </p>
      </div>

      {/* Profil Fotoğrafı Kartı */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar src={profile?.avatar_url} username={profile?.username} size="xl" />
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate flex items-center gap-1.5">
              <span className="truncate">@{profile?.username}</span>
              <VerifiedBadge userId={profile?.id} verified={profile?.is_verified} size="sm" />
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Yeni fotoğraf yükle ve dilediğin gibi kırp.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            handleAvatarFile(e.target.files?.[0]);
            e.target.value = '';
          }}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Camera className="w-4 h-4" />
          <span>Fotoğraf Değiştir</span>
        </button>
      </section>

      {/* Gizlilik, Yakın Arkadaşlar ve Bildirimler */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 divide-y divide-zinc-200 dark:divide-white/[0.08]">
        {/* Gizli Hesap */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 mt-0.5">
              <Lock className="w-4 h-4 text-rose-500" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-sm">Gizli Hesap</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Açıkken kimse seni doğrudan takip edemez ve gönderilerini göremez; yalnızca onayladığın kişiler takip edebilir.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isPrivate}
            disabled={privacyBusy}
            onClick={handleTogglePrivate}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              isPrivate ? 'bg-rose-600' : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                isPrivate ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Yakın Arkadaşlar Yönetimi */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0 mt-0.5">
              <Star className="w-4 h-4 text-emerald-500 fill-emerald-500" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-sm">Yakın Arkadaşlar</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Özel hikaye ve notlarını yalnızca seçtiğin kişilerle paylaş.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCloseFriendsOpen(true)}
            className="px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Listeyi Yönet
          </button>
        </div>

        {/* Anlık Bildirimler */}
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="w-4 h-4 text-sky-500" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-sm">Anlık Bildirimler</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Takip, mesaj ve aramalar için tarayıcı ve cihaz bildirimlerini aç veya kapat.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={notificationsEnabled}
            onClick={handleToggleNotif}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              notificationsEnabled ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Profil Bilgileri Formu */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 sm:p-6 space-y-5"
      >
        <h2 className="font-display font-semibold text-base">Profil Bilgileri</h2>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-username"
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Kullanıcı Adı
          </label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400">
              @
            </span>
            <input
              id="settings-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              className="w-full pl-8 pr-10 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              {usernameCheck.status === 'checking' && (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
              )}
              {(usernameCheck.status === 'available' ||
                usernameCheck.status === 'unchanged') && (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              )}
              {(usernameCheck.status === 'taken' ||
                usernameCheck.status === 'invalid') && (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>
          </div>
          {usernameCheck.message && (
            <p
              className={`text-xs ${
                usernameCheck.status === 'available' || usernameCheck.status === 'unchanged'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : usernameCheck.status === 'checking'
                  ? 'text-zinc-500 dark:text-zinc-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {usernameCheck.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-fullname"
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Ad Soyad
          </label>
          <input
            id="settings-fullname"
            type="text"
            maxLength={60}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Adın ve soyadın"
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-bio"
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            Biyografi
          </label>
          <textarea
            id="settings-bio"
            rows={3}
            maxLength={240}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Kendinden kısaca bahset..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
          />
          <p className="text-[11px] text-zinc-400 text-right font-mono tabular-nums">
            {bio.length}/240
          </p>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!canSave}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-medium transition-colors"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Değişiklikleri Kaydet</span>
          </button>
        </div>
      </form>

      {/* Görünüm Teması & Arka Plan Hava Efektleri */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display font-semibold text-base">Görünüm Teması</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Koyu veya açık arayüz modu arasında geçiş yap.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                theme === 'dark'
                  ? 'bg-zinc-950 text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Koyu</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                theme === 'light'
                  ? 'bg-white text-zinc-950 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Açık</span>
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-zinc-200 dark:border-white/[0.08] space-y-2.5">
          <div>
            <h3 className="font-display font-semibold text-sm">Arka Plan Atmosfer Efekti</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Arayüzün arkasında hafif, akıcı kar veya yağmur animasyonu oynat.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {weatherOptions.map((opt) => {
              const Icon = opt.icon;
              const active = weatherEffect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeatherEffect(opt.id)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border text-xs font-medium transition-all ${
                    active
                      ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Android APK İndirme Kartı (Yönetici link girdiğinde görünür) */}
      {apkDownloadUrl && (
        <section className="rounded-2xl border border-emerald-500/25 bg-white dark:bg-zinc-900/70 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0 mt-0.5">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">
                Bivideo Android APK İndir
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Bivideo Android uygulamasının güncel APK kurulum dosyasını doğrudan cihazına indir.
              </p>
            </div>
          </div>

          <a
            href={apkDownloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>APK İndir</span>
          </a>
        </section>
      )}

      {/* Yönetici Paneli (Mavi Tik, APK Linki, Push Bildirim, GitHub) */}
      <section className="rounded-2xl border border-rose-500/25 bg-white dark:bg-zinc-900/70 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-semibold text-base">
              Yönetici Paneli
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Kullanıcılara mavi tik ver, APK indirme linki ekle, OneSignal bildirimi ve GitHub sürüm duyurusu gönder.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAdminPanelOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Yönetici Panelini Aç</span>
        </button>
      </section>

      {/* Veritabanı Şeması ve Çıkış */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSqlModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Database className="w-4 h-4 text-zinc-500" />
          <span>Supabase SQL Şeması</span>
        </button>

        <button
          type="button"
          onClick={signOut}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Çıkış Yap</span>
        </button>
      </section>

      <AvatarCropModal
        imageSrc={cropSrc}
        onCancel={() => {
          if (cropSrc) URL.revokeObjectURL(cropSrc);
          setCropSrc(null);
        }}
        onConfirm={handleConfirmCrop}
      />

      <CloseFriendsModal
        open={closeFriendsOpen}
        onClose={() => setCloseFriendsOpen(false)}
      />

      <AdminNotificationPanel
        open={adminPanelOpen}
        onClose={() => setAdminPanelOpen(false)}
      />

      <SupabaseSetupModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
    </div>
  );
}
