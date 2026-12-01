import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  Heart,
  MessageCircle,
  PhoneCall,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { dispatchOneSignalEvent } from '../../lib/onesignal';
import { useAuth } from '../../hooks/useAuth';
import type { FollowRequest, NotificationItem, Post } from '../../types/database';
import { formatRelativeTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { PostDetailModal } from '../feed/PostDetailModal';
import { CommentsDrawer } from '../feed/CommentsDrawer';
import { useToast } from '../ui/Toast';

interface NotificationsViewProps {
  onProfileClick: (userId: string) => void;
  onNotificationsRead?: () => void;
}

export function NotificationsView({
  onProfileClick,
  onNotificationsRead,
}: NotificationsViewProps) {
  const { user, profile, session, notificationsEnabled, setNotificationsEnabled } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!supabase || !user) return;
    const client = supabase;
    setLoading(true);

    const [{ data: notifData }, { data: reqData }] = await Promise.all([
      client
        .from('notifications')
        .select(
          '*, actor:profiles!notifications_actor_id_fkey(*), post:posts(id, media_url, media_type)'
        )
        .eq('recipient_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      client
        .from('follow_requests')
        .select('*, requester:requester_id(*)')
        .eq('target_id', user.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ]);

    setItems((notifData || []) as NotificationItem[]);
    setFollowRequests((reqData || []) as FollowRequest[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadNotifications();

    if (!supabase || !user) return;
    const client = supabase;
    const channel = client
      .channel(`notifications-list-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => loadNotifications()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'follow_requests',
          filter: `target_id=eq.${user.id}`,
        },
        () => loadNotifications()
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [user, loadNotifications]);

  const handleToggleNotifications = async () => {
    const next = !notificationsEnabled;
    const res = await setNotificationsEnabled(next);
    if (next && !res) {
      showToast('Tarayıcı bildirim izni reddedildi. Tarayıcı ayarlarından izin verebilirsiniz.', 'info');
    } else {
      showToast(
        res ? 'Anlık bildirimler açıldı!' : 'Anlık bildirimler kapatıldı.',
        res ? 'success' : 'info'
      );
    }
  };

  const handleApproveRequest = async (req: FollowRequest) => {
    if (!supabase || !user || busyReqId) return;
    const client = supabase;
    setBusyReqId(req.id);

    // Önce follows ekle (RLS politikası follow_requests kaydının mevcut olmasını kontrol eder)
    const { error: followErr } = await client.from('follows').insert({
      follower_id: req.requester_id,
      following_id: user.id,
    });

    if (followErr) {
      showToast('Takip isteği onaylanamadı.', 'error');
      setBusyReqId(null);
      return;
    }

    await client.from('follow_requests').delete().eq('id', req.id);
    setFollowRequests((prev) => prev.filter((r) => r.id !== req.id));
    showToast(`@${req.requester?.username || 'kullanici'} artık seni takip ediyor.`, 'success');
    dispatchOneSignalEvent({
      accessToken: session?.access_token,
      targetUserIds: [req.requester_id],
      title: 'Takip İsteğin Onaylandı',
      message: `@${profile?.username || 'Kullanıcı'} takip isteğini kabul etti.`,
    });
    setBusyReqId(null);
  };

  const handleRejectRequest = async (req: FollowRequest) => {
    if (!supabase || !user || busyReqId) return;
    const client = supabase;
    setBusyReqId(req.id);
    await client.from('follow_requests').delete().eq('id', req.id);
    setFollowRequests((prev) => prev.filter((r) => r.id !== req.id));
    showToast('Takip isteği reddedildi.', 'info');
    setBusyReqId(null);
  };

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
    const client = supabase;
    if (!item.is_read) {
      await client.from('notifications').update({ is_read: true }).eq('id', item.id);
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
      onNotificationsRead?.();
    }

    if (
      item.type === 'follow' ||
      item.type === 'follow_request' ||
      item.type === 'message' ||
      item.type === 'group_invite' ||
      item.type === 'call'
    ) {
      onProfileClick(item.actor_id);
      return;
    }

    if (item.post_id) {
      const { data } = await client
        .from('posts')
        .select('*, profiles(*)')
        .eq('id', item.post_id)
        .maybeSingle();

      if (data) {
        const [{ data: likeRow }, { data: saveRow }] = await Promise.all([
          client
            .from('likes')
            .select('id')
            .eq('post_id', data.id)
            .eq('user_id', user.id)
            .maybeSingle(),
          client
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-xl">Bildirimler</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Takip istekleri, beğeniler, yorumlar ve mesaj uyarıları.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Anlık Bildirim Açma/Kapama Tuşu */}
          <button
            type="button"
            onClick={handleToggleNotifications}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              notificationsEnabled
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {notificationsEnabled ? (
              <>
                <BellRing className="w-4 h-4" />
                <span>Bildirimler Açık</span>
              </>
            ) : (
              <>
                <BellOff className="w-4 h-4" />
                <span>Bildirimler Kapalı</span>
              </>
            )}
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4 text-rose-500" />
              <span>Okundu Say</span>
            </button>
          )}
        </div>
      </div>

      {/* Bekleyen Takip İstekleri */}
      {followRequests.length > 0 && (
        <section className="rounded-2xl border border-rose-500/25 bg-white dark:bg-zinc-900/80 overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-semibold">Takip İstekleri</h3>
            </div>
            <span className="font-mono text-xs font-semibold text-rose-500 tabular-nums">
              {followRequests.length}
            </span>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {followRequests.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onProfileClick(req.requester_id)}
                  className="flex items-center gap-3 min-w-0 text-left"
                >
                  <Avatar
                    src={req.requester?.avatar_url}
                    username={req.requester?.username}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate flex items-center gap-1">
                      <span className="truncate">@{req.requester?.username || 'kullanici'}</span>
                      <VerifiedBadge
                        userId={req.requester_id}
                        verified={req.requester?.is_verified}
                        size="xs"
                      />
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Seni takip etmek istiyor · {formatRelativeTimeTr(req.created_at)}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyReqId === req.id}
                    onClick={() => handleApproveRequest(req)}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Onayla</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyReqId === req.id}
                    onClick={() => handleRejectRequest(req)}
                    aria-label="Reddet"
                    className="p-2 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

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
                          : item.type === 'comment' || item.type === 'message'
                          ? 'bg-sky-500'
                          : item.type === 'call'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                    >
                      {item.type === 'like' && <Heart className="w-2.5 h-2.5 fill-white" />}
                      {(item.type === 'comment' || item.type === 'message') && (
                        <MessageCircle className="w-2.5 h-2.5" />
                      )}
                      {(item.type === 'follow' || item.type === 'follow_request') && (
                        <UserPlus className="w-2.5 h-2.5" />
                      )}
                      {item.type === 'group_invite' && <Users className="w-2.5 h-2.5" />}
                      {item.type === 'call' && <PhoneCall className="w-2.5 h-2.5" />}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-snug">
                      <span className="inline-flex items-center gap-1 font-semibold text-zinc-950 dark:text-zinc-50">
                        <span>@{item.actor?.username || 'kullanici'}</span>
                        <VerifiedBadge
                          userId={item.actor_id}
                          verified={item.actor?.is_verified}
                          size="xs"
                        />
                      </span>{' '}
                      {item.type === 'like' && 'gönderini beğendi.'}
                      {item.type === 'comment' && 'gönderine yorum yaptı.'}
                      {item.type === 'follow' && 'seni takip etmeye başladı.'}
                      {item.type === 'follow_request' && 'sana takip isteği gönderdi.'}
                      {item.type === 'message' && 'sana yeni bir mesaj gönderdi.'}
                      {item.type === 'group_invite' && 'seni bir gruba ekledi.'}
                      {item.type === 'call' && 'seni aradı.'}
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
