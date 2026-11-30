import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  MapPin,
  Star,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { AspectRatio, MediaType, StoryAudienceType } from '../../types/database';
import { useToast } from '../ui/Toast';

interface UploadModalProps {
  open: boolean;
  initialMode?: 'post' | 'story';
  onClose: () => void;
  onSuccess: (createdType: 'post' | 'story') => void;
}

const ASPECT_OPTIONS: { value: AspectRatio; label: string }[] = [
  { value: '4:5', label: '4:5 Dikey' },
  { value: '1:1', label: '1:1 Kare' },
  { value: '16:9', label: '16:9 Yatay' },
  { value: '9:16', label: '9:16 Reels' },
];

export function UploadModal({
  open,
  initialMode = 'post',
  onClose,
  onSuccess,
}: UploadModalProps) {
  const { user, profile, session } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isPrivateAccount = Boolean(profile?.is_private);
  const [uploadMode, setUploadMode] = useState<'post' | 'story'>(initialMode);
  const [storyAudience, setStoryAudience] = useState<StoryAudienceType>(
    isPrivateAccount ? 'followers' : 'public'
  );
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<MediaType>('image');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('4:5');
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setUploadMode(initialMode);
  }, [initialMode, open]);

  useEffect(() => {
    if (isPrivateAccount && storyAudience === 'public') {
      setStoryAudience('followers');
    }
  }, [isPrivateAccount, storyAudience]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const resetForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setCaption('');
    setLocation('');
    setProgress(0);
    setUploading(false);
    setStoryAudience(isPrivateAccount ? 'followers' : 'public');
  };

  const handleClose = () => {
    if (uploading) return;
    resetForm();
    onClose();
  };

  const handleFileSelect = (selected: File | undefined) => {
    if (!selected) return;
    const isVideo = selected.type.startsWith('video/');
    const isImage = selected.type.startsWith('image/');
    if (!isVideo && !isImage) {
      showToast('Lütfen yalnızca fotoğraf veya video dosyası seçin.', 'error');
      return;
    }
    if (selected.size > 100 * 1024 * 1024) {
      showToast('Dosya boyutu en fazla 100 MB olabilir.', 'error');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(selected);
    setFile(selected);
    setPreviewUrl(objectUrl);
    setMediaType(isVideo ? 'video' : 'image');
    if (isVideo) setAspectRatio('9:16');
  };

  const uploadWithProgress = async (
    bucket: 'posts' | 'stories',
    filePath: string,
    selectedFile: File
  ): Promise<string> => {
    const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
    const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
    const token = session?.access_token;

    if (supabaseUrl && anonKey && token) {
      return await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const endpoint = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${bucket}/${filePath}`;
        xhr.open('POST', endpoint, true);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('apikey', anonKey);
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.setRequestHeader('Content-Type', selectedFile.type || 'application/octet-stream');

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const pct = Math.min(98, Math.round((event.loaded / event.total) * 100));
            setProgress(pct);
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            setProgress(100);
            const { data } = supabase!.storage.from(bucket).getPublicUrl(filePath);
            resolve(data.publicUrl);
          } else {
            reject(new Error('Dosya yüklenemedi.'));
          }
        };

        xhr.onerror = () => reject(new Error('Ağ hatası nedeniyle yükleme başarısız oldu.'));
        xhr.send(selectedFile);
      });
    }

    // Standard SDK fallback
    setProgress(45);
    const { error } = await supabase!.storage.from(bucket).upload(filePath, selectedFile, {
      cacheControl: '3600',
      upsert: false,
    });
    if (error) throw error;
    setProgress(100);
    const { data } = supabase!.storage.from(bucket).getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !file) return;

    if (uploadMode === 'story' && storyAudience === 'public' && isPrivateAccount) {
      showToast('Gizli hesaplar herkese açık hikaye paylaşamaz.', 'error');
      return;
    }

    setUploading(true);
    setProgress(5);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || (mediaType === 'video' ? 'mp4' : 'jpg');
      const bucket = uploadMode === 'story' ? 'stories' : 'posts';
      const filePath = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const publicUrl = await uploadWithProgress(bucket, filePath, file);

      if (uploadMode === 'story') {
        const effectiveAudience: StoryAudienceType =
          isPrivateAccount && storyAudience === 'public' ? 'followers' : storyAudience;
        const { error: insertErr } = await supabase.from('stories').insert({
          user_id: user.id,
          media_url: publicUrl,
          media_type: mediaType,
          audience: effectiveAudience,
          caption: caption.trim(),
        });
        if (insertErr) throw insertErr;
        showToast(
          effectiveAudience === 'close_friends'
            ? 'Hikayen Yakın Arkadaşlar ile paylaşıldı!'
            : effectiveAudience === 'followers'
            ? 'Hikayen takip ettiklerin ile paylaşıldı!'
            : 'Hikayen herkese açık olarak paylaşıldı!',
          'success'
        );
      } else {
        const { error: insertErr } = await supabase.from('posts').insert({
          user_id: user.id,
          media_url: publicUrl,
          media_type: mediaType,
          aspect_ratio: aspectRatio,
          caption: caption.trim(),
          location: location.trim() || null,
        });
        if (insertErr) throw insertErr;
        showToast('Gönderin paylaşıldı!', 'success');
      }

      resetForm();
      onSuccess(uploadMode);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Paylaşım sırasında hata oluştu.';
      showToast(msg, 'error');
      setUploading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yeni paylaşım oluştur"
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-xl rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <h2 className="font-display font-semibold text-base">Yeni Paylaşım Oluştur</h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={uploading}
            aria-label="Kapat"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Tür Seçimi */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
            <button
              type="button"
              disabled={uploading}
              onClick={() => setUploadMode('post')}
              className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                uploadMode === 'post'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              Gönderi / Reels
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => setUploadMode('story')}
              className={`py-2 text-xs font-medium rounded-lg transition-colors ${
                uploadMode === 'story'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              24 Saatlik Hikaye
            </button>
          </div>

          {uploadMode === 'story' && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={uploading || isPrivateAccount}
                  onClick={() => setStoryAudience('public')}
                  title={
                    isPrivateAccount
                      ? 'Gizli hesaplar herkese açık hikaye paylaşamaz'
                      : 'Herkes görebilir'
                  }
                  className={`py-2.5 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    isPrivateAccount
                      ? 'opacity-45 cursor-not-allowed border-zinc-200 dark:border-white/10 text-zinc-400'
                      : storyAudience === 'public'
                      ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  {isPrivateAccount ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                  <span className="truncate">Herkes</span>
                </button>

                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setStoryAudience('followers')}
                  className={`py-2.5 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    storyAudience === 'followers'
                      ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-400'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Takip Ettiklerin</span>
                </button>

                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setStoryAudience('close_friends')}
                  className={`py-2.5 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                    storyAudience === 'close_friends'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Star className="w-3.5 h-3.5 shrink-0 fill-current" />
                  <span className="truncate">Yakın Arkadaşlar</span>
                </button>
              </div>

              {isPrivateAccount && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>
                    Hesabın gizli olduğu için herkese açık hikaye paylaşamazsın.
                  </span>
                </p>
              )}
            </div>
          )}

          {/* Dosya Seçimi / Önizleme */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
            className="hidden"
          />

          {!previewUrl ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileSelect(e.dataTransfer.files?.[0]);
              }}
              className="border-2 border-dashed border-zinc-300 dark:border-white/15 hover:border-rose-500/60 rounded-2xl p-10 text-center cursor-pointer transition-colors space-y-3 bg-zinc-50 dark:bg-zinc-900/40"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
                <UploadCloud className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Fotoğraf veya Video Seç
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Cihazından sürükleyip bırak ya da seçmek için dokun (Maks. 100 MB)
                </p>
              </div>
              <div className="inline-flex items-center gap-3 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <ImagePlus className="w-3.5 h-3.5" /> Fotoğraf
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Film className="w-3.5 h-3.5" /> Video / Reels
                </span>
              </div>
            </div>
          ) : (
            <div className="relative rounded-2xl overflow-hidden bg-black border border-zinc-200 dark:border-white/10 max-h-80 flex items-center justify-center">
              {mediaType === 'video' ? (
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  className="max-h-80 w-full object-contain"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="Yükleme önizlemesi"
                  className="max-h-80 w-full object-contain"
                />
              )}
              {!uploading && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-md text-white text-xs font-medium hover:bg-black/85 transition-colors"
                >
                  Değiştir
                </button>
              )}
            </div>
          )}

          {/* En-Boy Oranı (Yalnızca Gönderi için) */}
          {previewUrl && uploadMode === 'post' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Çerçeve Oranı
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={uploading}
                    onClick={() => setAspectRatio(opt.value)}
                    className={`py-2 px-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                      aspectRatio === opt.value
                        ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Açıklama & Konum */}
          <div className="space-y-3">
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              disabled={uploading}
              maxLength={1200}
              placeholder={
                uploadMode === 'story'
                  ? 'Hikayen için kısa bir yazı ekle (isteğe bağlı)...'
                  : 'Bu an hakkında bir şeyler yaz...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/60 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
            />

            {uploadMode === 'post' && (
              <div className="relative">
                <MapPin className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={uploading}
                  maxLength={80}
                  placeholder="Konum ekle (örn. İstanbul, Kadıköy)"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900/60 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>
            )}
          </div>

          {/* Yükleme İlerleme Çubuğu */}
          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600 dark:text-zinc-400">
                  Supabase Depolamaya yükleniyor...
                </span>
                <span className="font-mono font-medium tabular-nums text-rose-500">
                  %{progress}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={uploading}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={!file || uploading}
              className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Yükleniyor</span>
                </>
              ) : (
                <span>Paylaş</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
