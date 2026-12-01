import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Clock,
  Film,
  Grid3X3,
  Heart,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  Settings,
  Star,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { dispatchOneSignalEvent } from '../../lib/onesignal';
import { useAuth } from '../../hooks/useAuth';
import type { Post, Profile } from '../../types/database';
import { formatCountTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { ProfileSkeleton } from '../ui/Skeletons';
import { PostDetailModal } from '../feed/PostDetailModal';
import { CommentsDrawer } from '../feed/CommentsDrawer';
import { CloseFriendsModal } from '../stories/CloseFriendsModal';
import { useToast } from '../ui/Toast';

interface ProfileViewProps {
  targetUserId: string;
  onOpenSettings: () => void;
  onStartMessage: (userId: string) => void;
  onSelectProfile: (userId: string) => void;
}

export function ProfileView({
  targetUserId,
  onOpenSettings,
  onStartMessage,
  onSelectProfile,
}: ProfileViewProps) {
  const { user, profile: ownProfile, session } = useAuth();
  const { showToast } = useToast();

  const isOwnProfile = user?.id === targetUserId;
  const [profileData, setProfileData] = useState<Profile | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [hasPendingRequest, setHasPendingRequest] = useState(false);
  const [isCloseFriend, setIsCloseFriend] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [cfBusy, setCfBusy] = useState(false);
  const [closeFriendsModalOpen, setCloseFriendsModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<'posts' | 'saved'>('posts');
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);

  const enrichPosts = useCallback(
    async (rawPosts: Post[]) => {
      if (!supabase || !user || rawPosts.length === 0) return rawPosts;
      const client = supabase;
      const ids = rawPosts.map((p) => p.id);
      const [{ data: likesData }, { data: savesData }] = await Promise.all([
        client.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
        client.from('saved_posts').select('post_id').eq('user_id', user.id).in('post_id', ids),
      ]);
      const likedSet = new Set((likesData || []).map((l: { post_id: string }) => l.post_id));
      const savedSet = new Set((savesData || []).map((s: { post_id: string }) => s.post_id));
      return rawPosts.map((p) => ({
        ...p,
        is_liked: likedSet.has(p.id),
        is_saved: savedSet.has(p.id),
      }));
    },
    [user]
  );

  const loadProfileData = useCallback(async () => {
    if (!supabase || !user || !targetUserId) return;
    const client = supabase;
    setLoading(true);

    const [
      { data: prof },
      { data: userPosts },
      { data: followRow },
      { data: reqRow },
      { data: cfRow },
    ] = await Promise.all([
      client.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
      client
        .from('posts')
        .select('*, profiles(*)')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false }),
      !isOwnProfile
        ? client
            .from('follows')
            .select('id')
            .eq('follower_id', user.id)
            .eq('following_id', targetUserId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      !isOwnProfile
        ? client
            .from('follow_requests')
            .select('id, status')
            .eq('requester_id', user.id)
            .eq('target_id', targetUserId)
            .eq('status', 'pending')
            .maybeSingle()
        : Promise.resolve({ data: null }),
      !isOwnProfile
        ? client
            .from('close_friends')
            .select('id')
            .eq('user_id', user.id)
            .eq('friend_id', targetUserId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    setProfileData((prof as Profile) || null);
    setIsFollowing(Boolean(followRow));
    setHasPendingRequest(Boolean(reqRow));
    setIsCloseFriend(Boolean(cfRow));
    setPosts(await enrichPosts((userPosts || []) as Post[]));

    if (isOwnProfile) {
      const { data: savedRows } = await client
        .from('saved_posts')
        .select('post_id, posts(*, profiles(*))')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      const extracted = (savedRows || [])
        .map((r: { posts: Post | Post[] | null }) =>
          Array.isArray(r.posts) ? r.posts[0] : r.posts
        )
        .filter(Boolean) as Post[];

      setSavedPosts(await enrichPosts(extracted));
    } else {
      setSavedPosts([]);
      setActiveTab('posts');
    }

    setLoading(false);
  }, [user, targetUserId, isOwnProfile, enrichPosts]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  useEffect(() => {
    if (isOwnProfile && ownProfile) {
      setProfileData(ownProfile);
    }
  }, [isOwnProfile, ownProfile]);

  const handleToggleFollow = async () => {
    if (!supabase || !user || !profileData || isOwnProfile || followBusy) return;
    const client = supabase;
    setFollowBusy(true);

    // 1. Zaten takip ediliyorsa takipten çık
    if (isFollowing) {
      const prevFollowers = profileData.followers_count;
      setIsFollowing(false);
      setProfileData({
        ...profileData,
        followers_count: Math.max(0, prevFollowers - 1),
      });

      const { error } = await client
        .from('follows')
        .delete()
        .eq('follower_id', user.id)
        .eq('following_id', profileData.id);

      if (error) {
        setIsFollowing(true);
        setProfileData({ ...profileData, followers_count: prevFollowers });
        showToast('Takipten çıkılamadı.', 'error');
      }
      setFollowBusy(false);
      return;
    }

    // 2. Gizli hesap ise takip isteği gönder veya geri çek
    if (profileData.is_private) {
      if (hasPendingRequest) {
        const { error } = await client
          .from('follow_requests')
          .delete()
          .eq('requester_id', user.id)
          .eq('target_id', profileData.id);
        if (error) {
          showToast('Takip isteği iptal edilemedi.', 'error');
        } else {
          setHasPendingRequest(false);
          showToast('Takip isteği geri çekildi.', 'info');
        }
      } else {
        const { error } = await client.from('follow_requests').insert({
          requester_id: user.id,
          target_id: profileData.id,
          status: 'pending',
        });
        if (error) {
          showToast('Takip isteği gönderilemedi.', 'error');
        } else {
          setHasPendingRequest(true);
          showToast('Takip isteği gönderildi.', 'success');
          dispatchOneSignalEvent({
            accessToken: session?.access_token,
            targetUserIds: [profileData.id],
            title: 'Yeni Takip İsteği',
            message: `@${ownProfile?.username || 'Bir kullanıcı'} seni takip etmek istiyor.`,
          });
        }
      }
      setFollowBusy(false);
      return;
    }

    // 3. Herkese açık hesap: doğrudan takip et
    const prevFollowers = profileData.followers_count;
    setIsFollowing(true);
    setProfileData({
      ...profileData,
      followers_count: prevFollowers + 1,
    });

    const { error } = await client.from('follows').insert({
      follower_id: user.id,
      following_id: profileData.id,
    });

    if (error) {
      setIsFollowing(false);
      setProfileData({ ...profileData, followers_count: prevFollowers });
      showToast('Takip edilemedi.', 'error');
    } else {
      dispatchOneSignalEvent({
        accessToken: session?.access_token,
        targetUserIds: [profileData.id],
        title: 'Yeni Takipçi',
        message: `@${ownProfile?.username || 'Bir kullanıcı'} seni takip etmeye başladı.`,
      });
    }

    setFollowBusy(false);
  };

  const handleToggleCloseFriend = async () => {
    if (!supabase || !user || !profileData || isOwnProfile || cfBusy) return;
    const client = supabase;
    setCfBusy(true);
    if (isCloseFriend) {
      const { error } = await client
        .from('close_friends')
        .delete()
        .eq('user_id', user.id)
        .eq('friend_id', profileData.id);
      if (!error) {
        setIsCloseFriend(false);
        showToast(`@${profileData.username} yakın arkadaşlarından çıkarıldı.`, 'info');
      }
    } else {
      const { error } = await client.from('close_friends').insert({
        user_id: user.id,
        friend_id: profileData.id,
      });
      if (!error) {
        setIsCloseFriend(true);
        showToast(`@${profileData.username} yakın arkadaşlarına eklendi!`, 'success');
      }
    }
    setCfBusy(false);
  };

  if (loading) {
    return <ProfileSkeleton />;
  }

  if (!profileData) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-2">
        <p className="font-display font-semibold text-base">Profil bulunamadı</p>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Bu kullanıcı hesabı mevcut değil veya kaldırılmış olabilir.
        </p>
      </div>
    );
  }

  const isLockedPrivate = profileData.is_private && !isOwnProfile && !isFollowing;
  const displayedPosts = activeTab === 'posts' ? posts : savedPosts;

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Profil Üst Kartı */}
      <section className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-10 pb-6 border-b border-zinc-200 dark:border-white/[0.08]">
        <Avatar
          src={profileData.avatar_url}
          username={profileData.username}
          size="2xl"
          isOnline={!isOwnProfile && profileData.is_online}
        />

        <div className="flex-1 min-w-0 space-y-4 text-center sm:text-left w-full">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  @{profileData.username}
                </h1>
                <VerifiedBadge
                  userId={profileData.id}
                  verified={profileData.is_verified}
                  size="md"
                />
                {profileData.is_private && (
                  <span
                    title="Gizli Hesap"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
              {profileData.full_name && (
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mt-0.5">
                  {profileData.full_name}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setCloseFriendsModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Star className="w-3.5 h-3.5 fill-current" />
                    <span>Yakın Arkadaşlar</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Settings className="w-4 h-4" />
                    <span>Profili Düzenle</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={followBusy}
                    onClick={handleToggleFollow}
                    className={`inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                      isFollowing
                        ? 'border border-zinc-200 dark:border-white/15 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        : hasPendingRequest
                        ? 'border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    {followBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isFollowing ? (
                      <UserCheck className="w-4 h-4" />
                    ) : hasPendingRequest ? (
                      <Clock className="w-4 h-4" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    <span>
                      {isFollowing
                        ? 'Takip Ediliyor'
                        : hasPendingRequest
                        ? 'İstek Gönderildi'
                        : profileData.is_private
                        ? 'Takip İsteği Gönder'
                        : 'Takip Et'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={cfBusy}
                    onClick={handleToggleCloseFriend}
                    title={
                      isCloseFriend ? 'Yakın arkadaşlardan çıkar' : 'Yakın arkadaşlara ekle'
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                      isCloseFriend
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isCloseFriend ? 'fill-current' : ''}`} />
                    <span className="hidden sm:inline">
                      {isCloseFriend ? 'Yakın Arkadaş' : 'Yakın Ekle'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onStartMessage(profileData.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Mesaj Gönder</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* İstatistikler */}
          <div className="flex items-center justify-center sm:justify-start gap-6 sm:gap-8 text-sm">
            <div>
              <span className="font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {formatCountTr(profileData.posts_count || posts.length)}
              </span>{' '}
              <span className="text-zinc-500 dark:text-zinc-400">Gönderi</span>
            </div>
            <div>
              <span className="font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {formatCountTr(profileData.followers_count)}
              </span>{' '}
              <span className="text-zinc-500 dark:text-zinc-400">Takipçi</span>
            </div>
            <div>
              <span className="font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-50">
                {formatCountTr(profileData.following_count)}
              </span>{' '}
              <span className="text-zinc-500 dark:text-zinc-400">Takip</span>
            </div>
          </div>

          {profileData.bio && (
            <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line max-w-xl mx-auto sm:mx-0">
              {profileData.bio}
            </p>
          )}
        </div>
      </section>

      {isLockedPrivate ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-full border-2 border-zinc-300 dark:border-white/15 flex items-center justify-center mx-auto text-zinc-500">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="font-display font-semibold text-base">Bu Hesap Gizli</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
              Fotoğraflarını ve videolarını görmek için takip isteği göndermeli ve onaylanmayı beklemelisin.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Sekme Çubuğu */}
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('posts')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-colors ${
                activeTab === 'posts'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              <Grid3X3 className="w-4 h-4" />
              <span>Gönderiler</span>
            </button>

            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setActiveTab('saved')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-colors ${
                  activeTab === 'saved'
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                }`}
              >
                <Bookmark className="w-4 h-4" />
                <span>Kaydedilenler</span>
              </button>
            )}
          </div>

          {/* Izgara Görünümü */}
          {displayedPosts.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-12 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {activeTab === 'posts'
                  ? 'Henüz paylaşılmış gönderi yok'
                  : 'Henüz kaydedilmiş gönderi yok'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {activeTab === 'posts'
                  ? 'İlk fotoğraf veya video paylaşıldığında burada görünecektir.'
                  : 'Beğendiğin gönderileri yer imi simgesiyle buraya kaydedebilirsin.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {displayedPosts.map((post) => {
                const safeUrl = sanitizeMediaUrl(post.media_url);
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => setSelectedPost(post)}
                    className="relative aspect-square rounded-lg sm:rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-900 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  >
                    {post.media_type === 'video' && safeUrl ? (
                      <video
                        src={safeUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : safeUrl ? (
                      <img
                        src={safeUrl}
                        alt={post.caption || 'Profil gönderisi'}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : null}

                    {post.media_type === 'video' && (
                      <div className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/60 text-white">
                        <Film className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-white text-xs font-mono font-semibold tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-4 h-4 fill-white" />
                        {formatCountTr(post.likes_count)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="w-4 h-4 fill-white" />
                        {formatCountTr(post.comments_count)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <PostDetailModal
        post={selectedPost}
        onClose={() => setSelectedPost(null)}
        onOpenComments={setActiveCommentPostId}
        onProfileClick={onSelectProfile}
        onPostUpdated={(updated) => {
          setSelectedPost(updated);
          setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setSavedPosts((prev) =>
            updated.is_saved
              ? prev.map((p) => (p.id === updated.id ? updated : p))
              : prev.filter((p) => p.id !== updated.id)
          );
        }}
        onPostDeleted={(pid) => {
          setPosts((prev) => prev.filter((p) => p.id !== pid));
          setSavedPosts((prev) => prev.filter((p) => p.id !== pid));
          setSelectedPost(null);
        }}
      />

      <CommentsDrawer
        postId={activeCommentPostId}
        onClose={() => setActiveCommentPostId(null)}
        onProfileClick={(uid) => {
          setActiveCommentPostId(null);
          setSelectedPost(null);
          onSelectProfile(uid);
        }}
      />

      <CloseFriendsModal
        open={closeFriendsModalOpen}
        onClose={() => setCloseFriendsModalOpen(false)}
      />
    </div>
  );
}
