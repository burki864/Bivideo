import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Heart, MessageCircle, UserPlus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { NotificationItem, Post } from '../../types/database';
import { formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { PostDetailModal } from '../feed/PostDetailModal';
import { CommentsDrawer } from '../feed/CommentsDrawer';

interface NotificationsViewProps {
  onProfileClick: (userId: string) => void;
  onNotificationsRead?: () => void;
}

export function NotificationsView({
  onProfileClick,
  onNotificationsRead,
}: NotificationsViewProps) {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    const { data } = await supabase
      .from('notifications')
      .select(
        '*, actor:profiles!notifications_actor_id_fkey(*), post:posts(id, media_url, media_type)'
      )
      .eq('recipient_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    setItems((data || []) as NotificationItem[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadNotifications();

    if (!supabase || !user) return;
    const channel = supabase
      .channel(`notifications-list-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          loadNotifications();
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [user, loadNotifications]);

  const markAllRead = async () => {
    if (!supabase || !user) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', user.id)
      .eq('is_read', false);

    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    onNotificationsRead?.();
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!supabase || !user) return;
    if (!item.is_read) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', item.id);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      onNotificationsRead?.();
    }

    if (item.type === 'follow') {
      onProfileClick(item.actor_id);
      return;
    }

    if (item.post_id) {
      const { data } = await supabase
        .from('posts')
        .select('*, profiles(*)')
        .eq('id', item.post_id)
        .maybeSingle();

      if (data) {
        const [{ data: likeRow }, { data: saveRow }] = await Promise.all([
          supabase
            .from('likes')
            .select('id')
            .eq('post_id', data.id)
            .eq('user_id', user.id)
            .maybeSingle(),
          supabase
            .from('saved_posts')
            .select('id')
            .eq('post_id', data.id)
            .eq('user_id', user.id)
            .maybeSingle(),
        ]);

        setSelectedPost({
          ...(data as Post),
          is_liked: Boolean(likeRow),
          is_saved: Boolean(saveRow),
        });
      }
    }
  };

  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-6 py-5 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-xl">Bildirimler</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Beğeni, yorum ve takipçi etkileşimlerin anlık olarak burada görünür.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4 text-rose-500" />
            <span>Tümünü Okundu İşaretle</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-12 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto text-zinc-400">
            <Bell className="w-6 h-6" />
          </div>
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Henüz bildirimin yok
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Birisi gönderini beğendiğinde, yorum yaptığında veya seni takip ettiğinde burada listelenir.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
          {items.map((item) => {
            const thumbUrl = sanitizeMediaUrl(item.post?.media_url);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNotificationClick(item)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                  !item.is_read
                    ? 'bg-rose-500/[0.06] hover:bg-rose-500/10'
                    : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <Avatar
                      src={item.actor?.avatar_url}
                      username={item.actor?.username}
                      size="md"
                    />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center text-white ring-2 ring-white dark:ring-zinc-900 ${
                        item.type === 'like'
                          ? 'bg-rose-500'
                          : item.type === 'comment'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                      }`}
                    >
                      {item.type === 'like' && <Heart className="w-2.5 h-2.5 fill-white" />}
                      {item.type === 'comment' && <MessageCircle className="w-2.5 h-2.5" />}
                      {item.type === 'follow' && <UserPlus className="w-2.5 h-2.5" />}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-snug">
                      <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                        @{item.actor?.username || 'kullanici'}
                      </span>{' '}
                      {item.type === 'like' && 'gönderini beğendi.'}
                      {item.type === 'comment' && 'gönderine yorum yaptı.'}
                      {item.type === 'follow' && 'seni takip etmeye başladı.'}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {formatRelativeTimeTr(item.created_at)}
                    </p>
                  </div>
                </div>

                {thumbUrl && (
                  <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-200 dark:bg-zinc-800 shrink-0">
                    {item.post?.media_type === 'video' ? (
                      <video
                        src={thumbUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={thumbUrl}
                        alt="Gönderi küçük resmi"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      <PostDetailModal
        post={selectedPost}
        onClose={() => setSelectedPost(null)}
        onOpenComments={setActiveCommentPostId}
        onProfileClick={onProfileClick}
        onPostUpdated={setSelectedPost}
        onPostDeleted={() => setSelectedPost(null)}
      />

      <CommentsDrawer
        postId={activeCommentPostId}
        onClose={() => setActiveCommentPostId(null)}
        onProfileClick={(uid) => {
          setActiveCommentPostId(null);
          setSelectedPost(null);
          onProfileClick(uid);
        }}
      />
    </div>
  );
}
