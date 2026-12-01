import { useCallback, useEffect, useState } from 'react';
import { Film, Heart, Lock, MessageCircle, Search, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Post, Profile } from '../../types/database';
import { formatCountTr, sanitizeMediaUrl } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { PostDetailModal } from '../feed/PostDetailModal';
import { CommentsDrawer } from '../feed/CommentsDrawer';

interface ExploreViewProps {
  onProfileClick: (userId: string) => void;
}

type ExploreFilter = 'trending' | 'recent' | 'image' | 'video';

function sanitizeSearchTerm(raw: string): string {
  // PostgREST .or() filtresini bozabilecek karakterleri temizle
  return raw.trim().replace(/^@/, '').replace(/[,()%*\\]/g, '');
}

export function ExploreView({ onProfileClick }: ExploreViewProps) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ExploreFilter>('trending');
  const [foundUsers, setFoundUsers] = useState<Profile[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<Profile[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);

  // Keşfet açıldığında popüler kullanıcı önerileri
  useEffect(() => {
    if (!supabase || !user) return;
    supabase
      .from('profiles')
      .select('*')
      .neq('id', user.id)
      .order('followers_count', { ascending: false })
      .limit(6)
      .then(({ data }) => {
        setSuggestedUsers((data || []) as Profile[]);
      });
  }, [user]);

  // Kullanıcı arama (debounced, özel karakter korumalı)
  useEffect(() => {
    const cleaned = sanitizeSearchTerm(query);
    if (!supabase || !cleaned) {
      setFoundUsers([]);
      setSearchingUsers(false);
      return;
    }

    const client = supabase;
    setSearchingUsers(true);
    const timer = window.setTimeout(async () => {
      const safePattern = `%${cleaned}%`;
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .or(`username.ilike.${safePattern},full_name.ilike.${safePattern}`)
        .order('followers_count', { ascending: false })
        .limit(15);

      if (!error) {
        setFoundUsers((data || []) as Profile[]);
      }
      setSearchingUsers(false);
    }, 240);

    return () => window.clearTimeout(timer);
  }, [query]);

  const loadExplorePosts = useCallback(async () => {
    if (!supabase || !user) return;
    const client = supabase;
    setLoadingPosts(true);

    let req = client.from('posts').select('*, profiles(*)').limit(36);

    if (filter === 'image') {
      req = req.eq('media_type', 'image').order('created_at', { ascending: false });
    } else if (filter === 'video') {
      req = req.eq('media_type', 'video').order('created_at', { ascending: false });
    } else if (filter === 'trending') {
      req = req.order('likes_count', { ascending: false }).order('created_at', { ascending: false });
    } else {
      req = req.order('created_at', { ascending: false });
    }

    const cleaned = sanitizeSearchTerm(query);
    if (cleaned) {
      req = req.ilike('caption', `%${cleaned}%`);
    }

    const { data } = await req;
    const raw = (data || []) as Post[];

    if (raw.length > 0) {
      const ids = raw.map((p) => p.id);
      const [{ data: likesData }, { data: savesData }] = await Promise.all([
        client.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
        client.from('saved_posts').select('post_id').eq('user_id', user.id).in('post_id', ids),
      ]);
      const likedSet = new Set((likesData || []).map((l: { post_id: string }) => l.post_id));
      const savedSet = new Set((savesData || []).map((s: { post_id: string }) => s.post_id));

      setPosts(
        raw.map((p) => ({
          ...p,
          is_liked: likedSet.has(p.id),
          is_saved: savedSet.has(p.id),
        }))
      );
    } else {
      setPosts([]);
    }
    setLoadingPosts(false);
  }, [user, filter, query]);

  useEffect(() => {
    loadExplorePosts();
  }, [loadExplorePosts]);

  const cleanedQuery = sanitizeSearchTerm(query);
  const displayedUsers = cleanedQuery ? foundUsers : suggestedUsers;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-5 space-y-6">
      {/* Arama Çubuğu */}
      <div className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kullanıcı adı, ad soyad veya gönderi açıklaması ara..."
            className="w-full pl-11 pr-10 py-3 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900/70 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filtre Butonları */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: 'trending', label: 'Popüler' },
            { id: 'recent', label: 'En Yeniler' },
            { id: 'image', label: 'Fotoğraflar' },
            { id: 'video', label: 'Videolar / Reels' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id as ExploreFilter)}
              className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Kullanıcı Arama / Önerilen Kişiler */}
      {(cleanedQuery.length > 0 || suggestedUsers.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            <Users className="w-4 h-4" />
            <span>{cleanedQuery ? 'Kullanıcı Sonuçları' : 'Önerilen Kişiler'}</span>
          </div>

          {searchingUsers ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-16 rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
                />
              ))}
            </div>
          ) : displayedUsers.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 py-2">
              Eşleşen kullanıcı bulunamadı.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {displayedUsers.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => onProfileClick(person.id)}
                  className="flex items-center gap-3 p-3 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 hover:border-rose-500/40 transition-colors text-left"
                >
                  <Avatar
                    src={person.avatar_url}
                    username={person.username}
                    size="md"
                    isOnline={person.is_online}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        @{person.username}
                      </p>
                      <VerifiedBadge
                        userId={person.id}
                        verified={person.is_verified}
                        size="sm"
                      />
                      {person.is_private && (
                        <Lock className="w-3 h-3 text-zinc-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {person.full_name || `${formatCountTr(person.followers_count)} takipçi`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Gönderi Izgarası */}
      <section className="space-y-3">
        {loadingPosts ? (
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-square rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
              />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-12 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Keşfette gösterilecek gönderi bulunamadı
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Farklı bir filtre veya arama terimi deneyebilirsin.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
            {posts.map((post) => {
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
                      alt={post.caption || 'Keşfet gönderisi'}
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
      </section>

      <PostDetailModal
        post={selectedPost}
        onClose={() => setSelectedPost(null)}
        onOpenComments={setActiveCommentPostId}
        onProfileClick={onProfileClick}
        onPostUpdated={(updated) => {
          setSelectedPost(updated);
          setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }}
        onPostDeleted={(pid) => {
          setPosts((prev) => prev.filter((p) => p.id !== pid));
          setSelectedPost(null);
        }}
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
