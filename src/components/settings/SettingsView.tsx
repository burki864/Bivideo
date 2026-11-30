import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Database,
  Loader2,
  LogOut,
  Moon,
  Save,
  Sun,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useUsernameCheck } from '../../hooks/useUsernameCheck';
import { translateAuthErrorTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { AvatarCropModal } from './AvatarCropModal';
import { SupabaseSetupModal } from '../setup/SupabaseSetupModal';
import { useToast } from '../ui/Toast';

export function SettingsView() {
  const { user, profile, theme, setTheme, refreshProfile, signOut } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState(profile?.username || '');
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setFullName(profile.full_name || '');
      setBio(profile.bio || '');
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
    const filePath = `${user.id}/avatar-${Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, croppedBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (uploadError) {
      showToast('Profil fotoğrafı yüklenemedi.', 'error');
      return;
    }

    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);

    const { error: updateErr } = await supabase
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

    if (usernameCheck.status === 'taken') {
      showToast('Bu kullanıcı adı alınmış.', 'error');
      return;
    }
    if (usernameCheck.status !== 'available' && usernameCheck.status !== 'unchanged') {
      showToast('Lütfen geçerli bir kullanıcı adı girin.', 'error');
      return;
    }

    setSaving(true);

    // Sunucu tarafı son kontrol (kullanıcı adı değiştiyse)
    if (usernameCheck.status === 'available') {
      const { data: available } = await supabase.rpc('check_username_available', {
        requested_username: usernameCheck.normalized,
        exclude_user_id: user.id,
      });
      if (available === false) {
        showToast('Bu kullanıcı adı alınmış.', 'error');
        setSaving(false);
        return;
      }
    }

    const { error } = await supabase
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

  const canSave =
    !saving &&
    (usernameCheck.status === 'available' || usernameCheck.status === 'unchanged');

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl tracking-tight">Ayarlar</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Profil bilgilerini, görünüm tercihlerini ve hesap ayarlarını yönet.
        </p>
      </div>

      {/* Profil Fotoğrafı Kartı */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar src={profile?.avatar_url} username={profile?.username} size="xl" />
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">@{profile?.username}</p>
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

      {/* Görünüm ve Tema Ayarları */}
      <section className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-5 sm:p-6 space-y-4">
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

      <SupabaseSetupModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
    </div>
  );
}
