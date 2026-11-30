import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { StoryGroup } from '../../types/database';
import { formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface StoryViewerModalProps {
  groups: StoryGroup[];
  initialGroupIndex: number;
  onClose: () => void;
}

export function StoryViewerModal({
  groups,
  initialGroupIndex,
  onClose,
}: StoryViewerModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const group = groups[groupIdx];
  const story = group?.stories[storyIdx];

  // Hikaye görüntüleme kaydı
  useEffect(() => {
    if (!supabase || !user || !story) return;
    supabase
      .from('story_views')
      .upsert(
        { story_id: story.id, viewer_id: user.id },
        { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }
      )
      .then(() => {});
  }, [story, user]);

  const goNext = useCallback(() => {
    if (!group) {
      onClose();
      return;
    }
    if (storyIdx + 1 < group.stories.length) {
      setStoryIdx((prev) => prev + 1);
      setProgress(0);
    } else if (groupIdx + 1 < groups.length) {
      setGroupIdx((prev) => prev + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [group, storyIdx, groupIdx, groups.length, onClose]);

  const goPrev = useCallback(() => {
    if (storyIdx > 0) {
      setStoryIdx((prev) => prev - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((prev) => prev - 1);
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [storyIdx, groupIdx, groups]);

  // Fotoğraf hikayeleri için otomatik zamanlayıcı
  useEffect(() => {
    if (!story || story.media_type === 'video' || paused) return;

    const durationMs = 6000;
    const intervalMs = 50;
    const step = (intervalMs / durationMs) * 100;

    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          window.clearInterval(timer);
          goNext();
          return 100;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [story, paused, goNext]);

  // Klavye kontrolleri
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, goNext, goPrev]);

  const handleDeleteStory = async () => {
    if (!supabase || !user || !story || story.user_id !== user.id) return;
    const { error } = await supabase
      .from('stories')
      .delete()
      .eq('id', story.id)
      .eq('user_id', user.id);

    if (error) {
      showToast('Hikaye silinemedi.', 'error');
    } else {
      showToast('Hikaye silindi.', 'info');
      onClose();
    }
  };

  if (!group || !story) return null;

  const safeUrl = sanitizeMediaUrl(story.media_url);
  const isOwnStory = story.user_id === user?.id;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`@${group.user.username} hikayesi`}
      className="fixed inset-0 z-50 bg-black flex items-center justify-center sm:p-4"
    >
      {/* Masaüstü önceki/sonraki butonları */}
      <button
        type="button"
        onClick={goPrev}
        aria-label="Önceki hikaye"
        className="hidden sm:flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white mr-4 transition-colors"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      <div
        onPointerDown={() => {
          setPaused(true);
          videoRef.current?.pause();
        }}
        onPointerUp={() => {
          setPaused(false);
          videoRef.current?.play().catch(() => {});
        }}
        className="relative w-full h-full sm:max-w-[420px] sm:max-h-[780px] sm:rounded-3xl overflow-hidden bg-zinc-950 border border-white/10 select-none"
      >
        {/* İlerleme Çubukları */}
        <div className="absolute top-3 inset-x-3 z-20 flex items-center gap-1.5">
          {group.stories.map((s, i) => {
            const width =
              i < storyIdx ? '100%' : i === storyIdx ? `${progress}%` : '0%';
            return (
              <div key={s.id} className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden">
                <div
                  className="h-full bg-white transition-[width] duration-75"
                  style={{ width }}
                />
              </div>
            );
          })}
        </div>

        {/* Üst Bilgi Scrim */}
        <div className="absolute top-0 inset-x-0 z-20 pt-7 pb-6 px-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar src={group.user.avatar_url} username={group.user.username} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                @{group.user.username}
              </p>
              <p className="text-[11px] text-white/75">
                {formatRelativeTimeTr(story.created_at)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {story.media_type === 'video' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMuted((prev) => !prev);
                }}
                aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
            )}
            {isOwnStory && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteStory();
                }}
                aria-label="Hikayeyi sil"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-white hover:bg-rose-500/30 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Hikayeyi kapat"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-white hover:bg-white/15 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Medya */}
        {safeUrl && story.media_type === 'video' ? (
          <video
            ref={videoRef}
            src={safeUrl}
            autoPlay
            muted={muted}
            playsInline
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress((v.currentTime / v.duration) * 100);
            }}
            onEnded={goNext}
            className="w-full h-full object-cover"
          />
        ) : safeUrl ? (
          <img
            src={safeUrl}
            alt={story.caption || `@${group.user.username} hikayesi`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : null}

        {/* Dokunma alanları (Sol: Önceki, Sağ: Sonraki) */}
        <div className="absolute inset-y-16 inset-x-0 z-10 grid grid-cols-2">
          <div onClick={goPrev} className="cursor-pointer" />
          <div onClick={goNext} className="cursor-pointer" />
        </div>

        {/* Alt Açıklama */}
        {story.caption && (
          <div className="absolute bottom-0 inset-x-0 z-20 p-5 pt-12 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
            <p className="text-sm text-white text-center leading-relaxed">{story.caption}</p>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={goNext}
        aria-label="Sonraki hikaye"
        className="hidden sm:flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white ml-4 transition-colors"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
