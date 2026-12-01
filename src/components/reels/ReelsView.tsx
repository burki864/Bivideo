import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Film,
  Heart,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Send,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Post } from '../../types/database';
import { formatCountTr, formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { CommentsDrawer } from '../feed/CommentsDrawer';
import { ShareToDmModal } from '../feed/ShareToDmModal';
import { useToast } from '../ui/Toast';

interface ReelsViewProps {
  onProfileClick: (userId: string) => void;
  onOpenUpload: () => void;
}

export function ReelsView({ onProfileClick, onOpenUpload }: ReelsViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [reels, setReels] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [sharePost, setSharePost] = useState<Post | null>(null);

  const loadReels = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    const { data } = await supabase
      .from('posts')
      .select('*, profiles(*)')
      .eq('media_type', 'video')
      .order('created_at', { ascending: false })
      .limit(30);

    const raw = (data || []) as Post[];
    if (raw.length > 0) {
      const ids = raw.map((p) => p.id);
      const [{ data: likesData }, { data: savesData }] = await Promise.all([
        supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
        supabase.from('saved_posts').select('post_id').eq('user_id', user.id).in('post_id', ids),
      ]);
      const likedSet = new Set((likesData || []).map((l: { post_id: string }) => l.post_id));
      const savedSet = new Set((savesData || []).map((s: { post_id: string }) => s.post_id));

      setReels(
        raw.map((p) => ({
          ...p,
          is_liked: likedSet.has(p.id),
          is_saved: savedSet.has(p.id),
        }))
      );
    } else {
      setReels([]);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  const toggleLike = async (post: Post, forceLike = false) => {
    if (!supabase || !user) return;
    if (forceLike && post.is_liked) return;

    const nextLiked = forceLike ? true : !post.is_liked;
    const prevLikes = post.likes_count;
    const nextCount = Math.max(0, prevLikes + (nextLiked ? 1 : -1));

    setReels((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, is_liked: nextLiked, likes_count: nextCount } : p
      )
    );

    if (nextLiked) {
      await supabase.from('likes').insert({ post_id: post.id, user_id: user.id });
    } else {
      await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', user.id);
    }
  };

  const toggleSave = async (post: Post) => {
    if (!supabase || !user) return;
    const nextSaved = !post.is_saved;
    setReels((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, is_saved: nextSaved } : p))
    );
    if (nextSaved) {
      await supabase.from('saved_posts').insert({ post_id: post.id, user_id: user.id });
      showToast('Kaydedilenlere eklendi.', 'success');
    } else {
      await supabase.from('saved_posts').delete().eq('post_id', post.id).eq('user_id', user.id);
    }
  };

  if (loading) {
    return (
      <div className="h-[calc(100vh-8rem)] md:h-[calc(100vh-2rem)] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center mx-auto text-rose-500">
          <Film className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-display font-bold text-lg">Henüz Reels videosu yok</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            İlk videoyu yükleyerek sürekli kaydırılan Reels akışını başlat!
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors"
        >
          Video Yükle
        </button>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-7.5rem)] md:h-[100vh] w-full flex justify-center bg-zinc-950/20 dark:bg-black/40">
      <div className="w-full max-w-[440px] h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar md:py-4 space-y-4">
        {reels.map((reel) => (
          <ReelSlide
            key={reel.id}
            reel={reel}
            muted={muted}
            onToggleMute={() => setMuted((prev) => !prev)}
            onLike={(force) => toggleLike(reel, force)}
            onSave={() => toggleSave(reel)}
            onComment={() => setActiveCommentPostId(reel.id)}
            onSendDm={() => setSharePost(reel)}
            onShare={async () => {
              const url = `${window.location.origin}/?post=${reel.id}`;
              try {
                await navigator.clipboard.writeText(url);
                showToast('Video bağlantısı kopyalandı.', 'success');
              } catch {
                // Ignore
              }
            }}
            onProfileClick={() => onProfileClick(reel.user_id)}
          />
        ))}
      </div>

      <CommentsDrawer
        postId={activeCommentPostId}
        onClose={() => setActiveCommentPostId(null)}
        onProfileClick={(uid) => {
          setActiveCommentPostId(null);
          onProfileClick(uid);
        }}
      />

      <ShareToDmModal post={sharePost} onClose={() => setSharePost(null)} />
    </div>
  );
}

function ReelSlide({
  reel,
  muted,
  onToggleMute,
  onLike,
  onSave,
  onComment,
  onSendDm,
  onShare,
  onProfileClick,
}: {
  reel: Post;
  muted: boolean;
  onToggleMute: () => void;
  onLike: (force?: boolean) => void;
  onSave: () => void;
  onComment: () => void;
  onSendDm: () => void;
  onShare: () => void;
  onProfileClick: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastTapRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [heartPop, setHeartPop] = useState(false);

  const safeUrl = sanitizeMediaUrl(reel.media_url);

  useEffect(() => {
    const el = containerRef.current;
    const vid = videoRef.current;
    if (!el || !vid) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.7) {
          vid.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
        } else {
          vid.pause();
          setPlaying(false);
        }
      },
      { threshold: [0.3, 0.75] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleSurfaceTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      setHeartPop(true);
      window.setTimeout(() => setHeartPop(false), 750);
      onLike(true);
      return;
    }
    lastTapRef.current = now;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      vid.pause();
      setPlaying(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full snap-start snap-always md:rounded-3xl overflow-hidden bg-black border border-white/10 select-none"
    >
      {safeUrl && (
        <video
          ref={videoRef}
          src={safeUrl}
          loop
          muted={muted}
          playsInline
          preload="metadata"
          onClick={handleSurfaceTap}
          className="w-full h-full object-cover cursor-pointer"
        />
      )}

      {!playing && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none bg-black/20">
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center text-white border border-white/15">
            <Play className="w-7 h-7 fill-white ml-0.5" />
          </div>
        </div>
      )}

      {heartPop && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <Heart className="w-24 h-24 text-rose-500 fill-rose-500 animate-heart-pop" />
        </div>
      )}

      {/* Sağ Üst Ses Kontrolü */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
        className="absolute top-4 right-4 z-20 min-w-[44px] min-h-[44px] rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/70 transition-colors"
      >
        {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {/* Sağ Dikey Etkileşim Çubuğu */}
      <div className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-4">
        <button
          type="button"
          onClick={() => onLike(false)}
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
            <Heart className={`w-6 h-6 ${reel.is_liked ? 'text-rose-500 fill-rose-500' : ''}`} />
          </span>
          <span className="font-mono text-[11px] font-semibold tabular-nums">
            {formatCountTr(reel.likes_count)}
          </span>
        </button>

        <button
          type="button"
          onClick={onComment}
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
            <MessageCircle className="w-6 h-6" />
          </span>
          <span className="font-mono text-[11px] font-semibold tabular-nums">
            {formatCountTr(reel.comments_count)}
          </span>
        </button>

        <button
          type="button"
          onClick={onSendDm}
          aria-label="DM ile gönder"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
            <Send className="w-5 h-5" />
          </span>
          <span className="text-[10px] font-medium">DM</span>
        </button>

        <button
          type="button"
          onClick={onSave}
          aria-label="Kaydet"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
            <Bookmark className={`w-5 h-5 ${reel.is_saved ? 'fill-white' : ''}`} />
          </span>
        </button>

        <button
          type="button"
          onClick={onShare}
          aria-label="Paylaş"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
            <Share2 className="w-5 h-5" />
          </span>
        </button>
      </div>

      {/* Alt Bilgi Scrim */}
      <div className="absolute inset-x-0 bottom-0 z-10 p-4 pr-20 pt-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white space-y-2">
        <button
          type="button"
          onClick={onProfileClick}
          className="flex items-center gap-2.5 text-left group"
        >
          <Avatar src={reel.profiles?.avatar_url} username={reel.profiles?.username} size="sm" />
          <div>
            <p className="text-sm font-semibold group-hover:underline flex items-center gap-1.5">
              <span>@{reel.profiles?.username || 'kullanici'}</span>
              <VerifiedBadge
                userId={reel.user_id}
                verified={reel.profiles?.is_verified}
                size="sm"
              />
            </p>
            <p className="text-[11px] text-white/70">
              {formatRelativeTimeTr(reel.created_at)}
            </p>
          </div>
        </button>

        {reel.caption && (
          <p className="text-xs text-white/90 leading-relaxed line-clamp-3">
            {reel.caption}
          </p>
        )}

        <div className="flex items-center gap-1.5 text-[11px] text-white/65">
          {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{playing ? 'Oynatılıyor' : 'Duraklatıldı'}</span>
        </div>
      </div>
    </div>
  );
}
