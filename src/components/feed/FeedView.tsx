import { useCallback, useEffect, useState } from 'react';
import { Camera, Compass, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Post } from '../../types/database';
import { StoriesBar } from '../stories/StoriesBar';
import { PostCard } from './PostCard';
import { CommentsDrawer } from './CommentsDrawer';
import { PostSkeleton } from '../ui/Skeletons';

interface FeedViewProps {
  refreshSignal: number;
  onOpenUpload: (mode: 'post' | 'story') => void;
  onProfileClick: (userId: string) => void;
  onExploreClick: () => void;
}

const PAGE_SIZE = 10;

export function FeedView({
  refreshSignal,
  onOpenUpload,
  onProfileClick,
  onExploreClick,
}: FeedViewProps) {
  const { user } = useAuth();
  const [feedTab, setFeedTab] = useState<'all' | 'following'>('all');
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);

  const enrichPosts = useCallback(
    async (rawPosts: Post[]) => {
      if (!supabase || !user || rawPosts.length === 0) return rawPosts;
      const postIds = rawPosts.map((p) => p.id);

      const [{ data: likesData }, { data: savesData }] = await Promise.all([
        supabase
          .from('likes')
          .select('post_id')
          .eq('user_id', user.id)
          .in('post_id', postIds),
        supabase
          .from('saved_posts')
          .select('post_id')
          .eq('user_id', user.id)
          .in('post_id', postIds),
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

  const loadPosts = useCallback(
    async (offset = 0, append = false) => {
      if (!supabase || !user) return;
      if (!append) setLoading(true);
      else setLoadingMore(true);
      setErrorMsg(null);

      try {
        let followingIds: string[] | null = null;
        if (feedTab === 'following') {
          const { data: followRows } = await supabase
            .from('follows')
            .select('following_id')
            .eq('follower_id', user.id);

          followingIds = [
            user.id,
            ...((followRows || []).map((f: { following_id: string }) => f.following_id)),
          ];
        }

        let query = supabase
          .from('posts')
          .select('*, profiles(*)')
          .order('created_at', { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (followingIds) {
          query = query.in('user_id', followingIds);
        }

        const { data, error } = await query;
        if (error) throw error;

        const enriched = await enrichPosts((data || []) as Post[]);
        setHasMore(enriched.length === PAGE_SIZE);
        setPosts((prev) => (append ? [...prev, ...enriched] : enriched));
      } catch {
        setErrorMsg('Akış yüklenirken bir sorun oluştu.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [user, feedTab, enrichPosts]
  );

  useEffect(() => {
    loadPosts(0, false);
  }, [loadPosts, refreshSignal]);

  // Gerçek zamanlı beğeni ve yorum sayaç güncellemeleri
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel('feed-posts-realtime')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'posts' },
        (payload) => {
          const updated = payload.new as Partial<Post>;
          setPosts((prev) =>
            prev.map((p) =>
              p.id === updated.id
                ? {
                    ...p,
                    likes_count: updated.likes_count ?? p.likes_count,
                    comments_count: updated.comments_count ?? p.comments_count,
                  }
                : p
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, []);

  return (
    <div className="max-w-xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-5">
      {/* Hikayeler Çubuğu */}
      <StoriesBar
        refreshSignal={refreshSignal}
        onAddStoryClick={() => onOpenUpload('story')}
      />

      {/* Akış Filtre Sekmeleri */}
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setFeedTab('all')}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              feedTab === 'all'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Keşif Akışı
          </button>
          <button
            type="button"
            onClick={() => setFeedTab('following')}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              feedTab === 'following'
                ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Takip Edilenler
          </button>
        </div>

        <button
          type="button"
          onClick={() => loadPosts(0, false)}
          aria-label="Akışı yenile"
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Gönderi Akışı */}
      {loading ? (
        <div className="space-y-5">
          <PostSkeleton />
          <PostSkeleton />
        </div>
      ) : errorMsg ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-8 text-center space-y-3">
          <p className="text-sm text-rose-500 font-medium">{errorMsg}</p>
          <button
            type="button"
            onClick={() => loadPosts(0, false)}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors"
          >
            Tekrar Dene
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto text-zinc-500">
            <Camera className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display font-semibold text-base">
              {feedTab === 'following'
                ? 'Takip ettiğin kimse henüz paylaşım yapmadı'
                : 'Akış henüz boş'}
            </h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
              {feedTab === 'following'
                ? 'Keşfet sekmesinden yeni içerik üreticileri bulup takip edebilirsin.'
                : 'İlk fotoğrafını veya videonu yükleyerek akışı başlat.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onOpenUpload('post')}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors"
            >
              İlk Gönderiyi Paylaş
            </button>
            {feedTab === 'following' && (
              <button
                type="button"
                onClick={onExploreClick}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                Keşfet'e Git
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onOpenComments={setActiveCommentPostId}
              onProfileClick={onProfileClick}
              onPostUpdated={(updated) =>
                setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
              }
              onPostDeleted={(postId) =>
                setPosts((prev) => prev.filter((p) => p.id !== postId))
              }
            />
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => loadPosts(posts.length, true)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors inline-flex items-center gap-2"
              >
                {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Daha Fazla Yükle</span>
              </button>
            </div>
          )}
        </div>
      )}

      <CommentsDrawer
        postId={activeCommentPostId}
        onClose={() => setActiveCommentPostId(null)}
        onProfileClick={(uid) => {
          setActiveCommentPostId(null);
          onProfileClick(uid);
        }}
      />
    </div>
  );
}
