import { useRef, useState } from 'react';
import {
  Bookmark,
  Heart,
  ImageOff,
  MessageCircle,
  MoreHorizontal,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Post } from '../../types/database';
import { formatCountTr, formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { VideoPlayer } from './VideoPlayer';
import { ShareToDmModal } from './ShareToDmModal';
import { useToast } from '../ui/Toast';

interface PostCardProps {
  post: Post;
  onOpenComments: (postId: string) => void;
  onProfileClick: (userId: string) => void;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted?: (postId: string) => void;
}

const ASPECT_MAP: Record<string, string> = {
  '1:1': 'aspect-square',
  '4:5': 'aspect-[4/5]',
  '16:9': 'aspect-video',
  '9:16': 'aspect-[9/16] max-h-[640px]',
};

export function PostCard({
  post,
  onOpenComments,
  onProfileClick,
  onPostUpdated,
  onPostDeleted,
}: PostCardProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const lastTapRef = useRef<number>(0);

  const [showHeartOverlay, setShowHeartOverlay] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [dmShareOpen, setDmShareOpen] = useState(false);

  const isOwner = user?.id === post.user_id;
  const safeMediaUrl = sanitizeMediaUrl(post.media_url);
  const aspectClass = ASPECT_MAP[post.aspect_ratio] || 'aspect-[4/5]';

  const triggerHeartAnimation = () => {
    setShowHeartOverlay(true);
    window.setTimeout(() => setShowHeartOverlay(false), 750);
  };

  const handleToggleLike = async (forceLike = false) => {
    if (!supabase || !user || likeBusy) return;
    if (forceLike && post.is_liked) {
      triggerHeartAnimation();
      return;
    }

    const nextLiked = forceLike ? true : !post.is_liked;
    const prevLikes = post.likes_count;
    const nextCount = Math.max(0, prevLikes + (nextLiked ? 1 : -1));

    setLikeBusy(true);
    onPostUpdated({
      ...post,
      is_liked: nextLiked,
      likes_count: nextCount,
    });

    if (nextLiked) {
      triggerHeartAnimation();
      const { error } = await supabase.from('likes').insert({
        post_id: post.id,
        user_id: user.id,
      });
      if (error && !error.message.includes('duplicate')) {
        onPostUpdated({ ...post, is_liked: false, likes_count: prevLikes });
        showToast('Beğeni kaydedilemedi.', 'error');
      }
    } else {
      const { error } = await supabase
        .from('likes')
        .delete()
        .eq('post_id', post.id)
        .eq('user_id', user.id);
      if (error) {
        onPostUpdated({ ...post, is_liked: true, likes_count: prevLikes });
        showToast('Beğeni kaldırılamadı.', 'error');
      }
    }
    setLikeBusy(false);
  };

  const handleImageDoubleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      handleToggleLike(true);
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  const handleToggleSave = async () => {
    if (!supabase || !user || saveBusy) return;
    const nextSaved = !post.is_saved;
    setSaveBusy(true);
    onPostUpdated({ ...post, is_saved: nextSaved });

    if (nextSaved) {
      const { error } = await supabase.from('saved_posts').insert({
        post_id: post.id,
        user_id: user.id,
      });
      if (error && !error.message.includes('duplicate')) {
        onPostUpdated({ ...post, is_saved: false });
        showToast('Gönderi kaydedilemedi.', 'error');
      } else {
        showToast('Kaydedilenlere eklendi.', 'success');
      }
    } else {
      const { error } = await supabase
        .from('saved_posts')
        .delete()
        .eq('post_id', post.id)
        .eq('user_id', user.id);
      if (error) {
        onPostUpdated({ ...post, is_saved: true });
        showToast('Kayıt kaldırılamadı.', 'error');
      } else {
        showToast('Kaydedilenlerden çıkarıldı.', 'info');
      }
    }
    setSaveBusy(false);
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?post=${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `@${post.profiles?.username || 'bivideo'} paylaşımı`,
          text: post.caption || 'Bivideo üzerindeki bu gönderiye göz at',
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Gönderi bağlantısı kopyalandı.', 'success');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Gönderi bağlantısı kopyalandı.', 'success');
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const handleDeletePost = async () => {
    if (!supabase || !user || !isOwner) return;
    setMenuOpen(false);
    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', post.id)
      .eq('user_id', user.id);

    if (error) {
      showToast('Gönderi silinemedi.', 'error');
    } else {
      showToast('Gönderi silindi.', 'info');
      onPostDeleted?.(post.id);
    }
  };

  return (
    <>
      <article className="animate-fade-up bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-white/[0.08] rounded-2xl overflow-hidden transition-colors">
        {/* Üst Bilgi */}
        <header className="flex items-center justify-between px-4 py-3.5">
          <button
            type="button"
            onClick={() => onProfileClick(post.user_id)}
            className="flex items-center gap-3 min-w-0 text-left group"
          >
            <Avatar
              src={post.profiles?.avatar_url}
              username={post.profiles?.username}
              size="md"
              isOnline={post.profiles?.is_online}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-sm">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100 group-hover:underline truncate">
                  @{post.profiles?.username || 'kullanici'}
                </span>
                <VerifiedBadge
                  userId={post.user_id}
                  verified={post.profiles?.is_verified}
                  size="sm"
                />
                <span aria-hidden="true" className="text-zinc-400">
                  ·
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {formatRelativeTimeTr(post.created_at)}
                </span>
              </div>
              {post.location && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {post.location}
                </p>
              )}
            </div>
          </button>

          {isOwner && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Gönderi seçenekleri"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1 w-44 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-xl py-1 z-20">
                  <button
                    type="button"
                    onClick={handleDeletePost}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    Gönderiyi Sil
                  </button>
                </div>
              )}
            </div>
          )}
        </header>

        {/* Medya Alanı */}
        <div className="relative w-full bg-zinc-100 dark:bg-zinc-950 overflow-hidden">
          {post.media_type === 'video' && safeMediaUrl ? (
            <VideoPlayer
              src={safeMediaUrl}
              aspectClass={aspectClass}
              onDoubleTap={() => handleToggleLike(true)}
            />
          ) : safeMediaUrl && !imgFailed ? (
            <div
              onClick={handleImageDoubleTap}
              className={`relative w-full ${aspectClass} cursor-pointer select-none overflow-hidden`}
            >
              <img
                src={safeMediaUrl}
                alt={post.caption || `@${post.profiles?.username} paylaşımı`}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div
              className={`w-full ${aspectClass} flex flex-col items-center justify-center gap-2 text-zinc-400 bg-zinc-100 dark:bg-zinc-900`}
            >
              <ImageOff className="w-8 h-8" />
              <span className="text-xs">Medya yüklenemedi</span>
            </div>
          )}

          {/* Çift dokunma kalp animasyonu */}
          {showHeartOverlay && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-2xl animate-heart-pop" />
            </div>
          )}
        </div>

        {/* Etkileşim Çubuğu ve Açıklama */}
        <div className="px-4 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 -ml-2">
              <button
                type="button"
                onClick={() => handleToggleLike(false)}
                aria-label={post.is_liked ? 'Beğeniyi kaldır' : 'Beğen'}
                className={`min-w-[44px] min-h-[44px] px-2 flex items-center gap-1.5 rounded-xl transition-all active:scale-90 ${
                  post.is_liked
                    ? 'text-rose-500'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Heart className={`w-6 h-6 ${post.is_liked ? 'fill-rose-500' : ''}`} />
                <span className="font-mono text-xs font-medium tabular-nums">
                  {formatCountTr(post.likes_count)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenComments(post.id)}
                aria-label="Yorumları aç"
                className="min-w-[44px] min-h-[44px] px-2 flex items-center gap-1.5 rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <MessageCircle className="w-6 h-6" />
                <span className="font-mono text-xs font-medium tabular-nums">
                  {formatCountTr(post.comments_count)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDmShareOpen(true)}
                aria-label="DM ile gönder"
                title="DM ile gönder"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <Send className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleShare}
                aria-label="Bağlantıyı paylaş"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <Share2 className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleSave}
              aria-label={post.is_saved ? 'Kaydı kaldır' : 'Kaydet'}
              className={`min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl transition-all active:scale-90 ${
                post.is_saved
                  ? 'text-zinc-950 dark:text-zinc-50'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Bookmark className={`w-6 h-6 ${post.is_saved ? 'fill-current' : ''}`} />
            </button>
          </div>

          {post.caption && (
            <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 break-words">
              <button
                type="button"
                onClick={() => onProfileClick(post.user_id)}
                className="font-semibold text-zinc-950 dark:text-zinc-50 hover:underline mr-1.5"
              >
                @{post.profiles?.username || 'kullanici'}
              </button>
              {post.caption}
            </p>
          )}

          {post.comments_count > 0 && (
            <button
              type="button"
              onClick={() => onOpenComments(post.id)}
              className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
            >
              {post.comments_count} yorumun tümünü gör
            </button>
          )}
        </div>
      </article>

      <ShareToDmModal
        post={dmShareOpen ? post : null}
        onClose={() => setDmShareOpen(false)}
      />
    </>
  );
}
