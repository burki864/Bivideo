import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Send,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Profile, StoryGroup } from '../../types/database';
import { formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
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
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [viewers, setViewers] = useState<Profile[]>([]);
  const [viewersOpen, setViewersOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const group = groups[groupIdx];
  const story = group?.stories[storyIdx];
  const isOwnStory = story?.user_id === user?.id;

  // Hikaye görüntüleme kaydı + kendi hikayemse görüntüleyenleri getir
  useEffect(() => {
    if (!supabase || !user || !story) return;
    supabase
      .from('story_views')
      .upsert(
        { story_id: story.id, viewer_id: user.id },
        { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }
      )
      .then(() => {});

    if (story.user_id === user.id) {
      supabase
        .from('story_views')
        .select('viewer_id, profiles:viewer_id(*)')
        .eq('story_id', story.id)
        .neq('viewer_id', user.id)
        .then(({ data }) => {
          const list = (data || [])
            .map((r: { profiles: Profile | Profile[] | null }) =>
              Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
            )
            .filter(Boolean) as Profile[];
          setViewers(list);
        });
    } else {
      setViewers([]);
    }
    setViewersOpen(false);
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

  useEffect(() => {
    if (!story || story.media_type === 'video' || paused || viewersOpen) return;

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
  }, [story, paused, viewersOpen, goNext]);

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
    if (!supabase || !user || !story || !isOwnStory) return;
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

  const handleReplyStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !story || isOwnStory) return;
    const trimmed = replyText.trim();
    if (!trimmed || sendingReply) return;

    setSendingReply(true);
    try {
      const [u1, u2] = [user.id, story.user_id].sort();
      let { data: convo } = await supabase
        .from('conversations')
        .select('id')
        .eq('user_one_id', u1)
        .eq('user_two_id', u2)
        .maybeSingle();

      if (!convo) {
        const { data: created } = await supabase
          .from('conversations')
          .insert({ user_one_id: u1, user_two_id: u2 })
          .select('id')
          .single();
        convo = created;
      }

      if (convo) {
        await supabase.from('messages').insert({
          conversation_id: convo.id,
          sender_id: user.id,
          receiver_id: story.user_id,
          content: `Hikayene yanıt: ${trimmed}`,
        });
        setReplyText('');
        showToast('Yanıtın direkt mesaj olarak gönderildi.', 'success');
      }
    } finally {
      setSendingReply(false);
    }
  };

  if (!group || !story) return null;
  const safeUrl = sanitizeMediaUrl(story.media_url);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`@${group.user.username} hikayesi`}
      className="fixed inset-0 z-50 bg-black flex items-center justify-center sm:p-4"
    >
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
          if (viewersOpen) return;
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
                  className={`h-full transition-[width] duration-75 ${
                    s.audience === 'close_friends' ? 'bg-emerald-400' : 'bg-white'
                  }`}
                  style={{ width }}
                />
              </div>
            );
          })}
        </div>

        {/* Üst Bilgi Scrim */}
        <div className="absolute top-0 inset-x-0 z-20 pt-7 pb-6 px-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar src={group.user.avatar_url} username={group.user.username} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-semibold text-white truncate">
                  @{group.user.username}
                </p>
                <VerifiedBadge
                  userId={group.user.id}
                  verified={group.user.is_verified}
                  size="xs"
                />
                {story.audience === 'close_friends' && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300">
                    <Star className="w-3 h-3 fill-emerald-400 text-emerald-400" />
                    Yakın Arkadaşlar
                  </span>
                )}
                {story.audience === 'followers' && (
                  <span className="text-[10px] font-medium text-sky-300">
                    Takip Ettiklerin
                  </span>
                )}
              </div>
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

        {/* Dokunma alanları */}
        <div className="absolute inset-y-20 inset-x-0 z-10 grid grid-cols-2">
          <div onClick={goPrev} className="cursor-pointer" />
          <div onClick={goNext} className="cursor-pointer" />
        </div>

        {/* Alt Açıklama ve DM Yanıt / Görüntüleyenler */}
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-0 inset-x-0 z-20 p-4 pt-12 bg-gradient-to-t from-black/85 via-black/45 to-transparent space-y-3"
        >
          {story.caption && (
            <p className="text-sm text-white text-center leading-relaxed">{story.caption}</p>
          )}

          {isOwnStory ? (
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => setViewersOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 backdrop-blur-md text-white text-xs font-medium hover:bg-white/25 transition-colors"
              >
                <Eye className="w-4 h-4" />
                <span className="font-mono tabular-nums">{viewers.length}</span>
                <span>Görüntüleyen</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleReplyStory} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                placeholder={`@${group.user.username} kullanıcısına mesaj gönder...`}
                className="flex-1 px-4 py-2.5 rounded-full border border-white/25 bg-black/45 backdrop-blur-md text-sm text-white placeholder:text-white/60 focus:outline-none focus:border-white"
              />
              <button
                type="submit"
                disabled={!replyText.trim() || sendingReply}
                aria-label="Yanıt gönder"
                className="min-w-[44px] min-h-[44px] rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>

        {/* Kendi hikayem için Görüntüleyenler Çekmecesi */}
        {viewersOpen && isOwnStory && (
          <div
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="animate-sheet-up absolute inset-x-0 bottom-0 z-30 max-h-[60%] bg-zinc-950/95 backdrop-blur-xl border-t border-white/15 rounded-t-3xl p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">
                Görüntüleyenler ({viewers.length})
              </p>
              <button
                type="button"
                onClick={() => setViewersOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto space-y-2.5">
              {viewers.length === 0 ? (
                <p className="text-xs text-zinc-400 py-4 text-center">
                  Henüz kimse hikayeni görmedi.
                </p>
              ) : (
                viewers.map((v) => (
                  <div key={v.id} className="flex items-center gap-3">
                    <Avatar src={v.avatar_url} username={v.username} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        @{v.username}
                      </p>
                      {v.full_name && (
                        <p className="text-[11px] text-zinc-400 truncate">{v.full_name}</p>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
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
