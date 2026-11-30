import { useCallback, useEffect, useState } from 'react';
import { Plus, Star } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Profile, Story, StoryGroup } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { StoriesSkeleton } from '../ui/Skeletons';
import { StoryViewerModal } from './StoryViewerModal';
import { CloseFriendsModal } from './CloseFriendsModal';

interface StoriesBarProps {
  onAddStoryClick: () => void;
  refreshSignal: number;
}

export function StoriesBar({ onAddStoryClick, refreshSignal }: StoriesBarProps) {
  const { user, profile } = useAuth();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeGroupIndex, setActiveGroupIndex] = useState<number | null>(null);
  const [closeFriendsOpen, setCloseFriendsOpen] = useState(false);

  const loadStories = useCallback(async () => {
    if (!supabase || !user) return;
    const nowIso = new Date().toISOString();

    const [{ data: storiesData }, { data: viewsData }] = await Promise.all([
      supabase
        .from('stories')
        .select('*, profiles(*)')
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: true }),
      supabase
        .from('story_views')
        .select('story_id')
        .eq('viewer_id', user.id),
    ]);

    const viewedSet = new Set((viewsData || []).map((v: { story_id: string }) => v.story_id));
    const map = new Map<string, StoryGroup>();

    for (const raw of (storiesData || []) as Story[]) {
      if (!raw.profiles) continue;
      const isViewed = viewedSet.has(raw.id);
      const story: Story = { ...raw, is_viewed: isViewed };
      const existing = map.get(raw.user_id);
      if (existing) {
        existing.stories.push(story);
        if (!isViewed) existing.hasUnviewed = true;
        if (story.audience === 'close_friends') existing.hasCloseFriendsStory = true;
      } else {
        map.set(raw.user_id, {
          user: raw.profiles as Profile,
          stories: [story],
          hasUnviewed: !isViewed,
          hasCloseFriendsStory: story.audience === 'close_friends',
        });
      }
    }

    const allGroups = Array.from(map.values()).sort((a, b) => {
      if (a.user.id === user.id) return -1;
      if (b.user.id === user.id) return 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return 0;
    });

    setGroups(allGroups);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadStories();
  }, [loadStories, refreshSignal]);

  if (loading) {
    return <StoriesSkeleton />;
  }

  const ownGroupIdx = groups.findIndex((g) => g.user.id === user?.id);
  const ownGroup = ownGroupIdx >= 0 ? groups[ownGroupIdx] : null;
  const otherGroups = groups.filter((g) => g.user.id !== user?.id);

  return (
    <>
      <div className="bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-white/[0.08] rounded-2xl px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
            Hikayeler
          </span>
          <button
            type="button"
            onClick={() => setCloseFriendsOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <Star className="w-3.5 h-3.5 fill-emerald-500 text-emerald-500" />
            <span>Yakın Arkadaşlar</span>
          </button>
        </div>

        <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
          {/* Kendi Hikayen / Ekle */}
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (ownGroup) {
                    setActiveGroupIndex(ownGroupIdx);
                  } else {
                    onAddStoryClick();
                  }
                }}
                className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <Avatar
                  src={profile?.avatar_url}
                  username={profile?.username}
                  size="lg"
                  hasStory={Boolean(ownGroup)}
                  storyViewed={ownGroup ? !ownGroup.hasUnviewed : true}
                  isCloseFriendsStory={ownGroup?.hasCloseFriendsStory}
                />
              </button>
              <button
                type="button"
                onClick={onAddStoryClick}
                aria-label="Yeni hikaye ekle"
                className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white border-2 border-white dark:border-zinc-900 flex items-center justify-center transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 max-w-[68px] truncate">
              Hikayen
            </span>
          </div>

          {/* Diğer kullanıcıların hikayeleri */}
          {otherGroups.map((group) => {
            const idx = groups.findIndex((g) => g.user.id === group.user.id);
            return (
              <button
                key={group.user.id}
                type="button"
                onClick={() => setActiveGroupIndex(idx)}
                className="flex flex-col items-center gap-1.5 shrink-0 group focus-visible:outline-none"
              >
                <div className="transition-transform duration-150 group-hover:scale-105">
                  <Avatar
                    src={group.user.avatar_url}
                    username={group.user.username}
                    size="lg"
                    hasStory
                    storyViewed={!group.hasUnviewed}
                    isCloseFriendsStory={group.hasCloseFriendsStory}
                  />
                </div>
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 max-w-[68px] truncate">
                  {group.user.username}
                </span>
              </button>
            );
          })}

          {otherGroups.length === 0 && !ownGroup && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 pl-2">
              Henüz aktif hikaye yok. İlk 24 saatlik hikayeyi sen paylaş!
            </p>
          )}
        </div>
      </div>

      {activeGroupIndex !== null && groups[activeGroupIndex] && (
        <StoryViewerModal
          groups={groups}
          initialGroupIndex={activeGroupIndex}
          onClose={() => {
            setActiveGroupIndex(null);
            loadStories();
          }}
        />
      )}

      <CloseFriendsModal
        open={closeFriendsOpen}
        onClose={() => {
          setCloseFriendsOpen(false);
          loadStories();
        }}
      />
    </>
  );
}
