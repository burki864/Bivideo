import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Search, Star, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Profile } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface CloseFriendsModalProps {
  open: boolean;
  onClose: () => void;
}

export function CloseFriendsModal({ open, onClose }: CloseFriendsModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [closeFriendIds, setCloseFriendIds] = useState<Set<string>>(new Set());
  const [candidates, setCandidates] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);

    const [{ data: cfRows }, { data: usersData }] = await Promise.all([
      supabase.from('close_friends').select('friend_id').eq('user_id', user.id),
      supabase
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .order('followers_count', { ascending: false })
        .limit(40),
    ]);

    const cfSet = new Set((cfRows || []).map((r: { friend_id: string }) => r.friend_id));
    setCloseFriendIds(cfSet);
    setCandidates((usersData || []) as Profile[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (open) {
      loadData();
    }
  }, [open, loadData]);

  useEffect(() => {
    if (!open || !supabase || !user) return;
    const trimmed = query.trim().replace(/^@/, '');
    if (!trimmed) return;

    const timer = window.setTimeout(async () => {
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`)
        .limit(20);
      if (data) setCandidates(data as Profile[]);
    }, 260);

    return () => window.clearTimeout(timer);
  }, [query, open, user]);

  if (!open) return null;

  const toggleFriend = async (friendId: string) => {
    if (!supabase || !user || busyId) return;
    setBusyId(friendId);
    const isAdded = closeFriendIds.has(friendId);

    if (isAdded) {
      const { error } = await supabase
        .from('close_friends')
        .delete()
        .eq('user_id', user.id)
        .eq('friend_id', friendId);

      if (error) {
        showToast('Yakın arkadaşlardan çıkarılamadı.', 'error');
      } else {
        setCloseFriendIds((prev) => {
          const next = new Set(prev);
          next.delete(friendId);
          return next;
        });
      }
    } else {
      const { error } = await supabase.from('close_friends').insert({
        user_id: user.id,
        friend_id: friendId,
      });

      if (error) {
        showToast('Yakın arkadaşlara eklenemedi.', 'error');
      } else {
        setCloseFriendIds((prev) => new Set(prev).add(friendId));
      }
    }
    setBusyId(null);
  };

  const sorted = [...candidates].sort((a, b) => {
    const aIn = closeFriendIds.has(a.id) ? 0 : 1;
    const bIn = closeFriendIds.has(b.id) ? 0 : 1;
    return aIn - bIn;
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yakın Arkadaşlar Listesi"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-md max-h-[82vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <Star className="w-4 h-4 fill-emerald-500" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base">Yakın Arkadaşlar</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {closeFriendIds.size} kişi seçili · Özel hikaye ve notları görebilirler
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Kullanıcı ara..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.05]">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
            </div>
          ) : sorted.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-10">Kullanıcı bulunamadı.</p>
          ) : (
            sorted.map((person) => {
              const selected = closeFriendIds.has(person.id);
              return (
                <div
                  key={person.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={person.avatar_url} username={person.username} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">@{person.username}</p>
                      {person.full_name && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {person.full_name}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === person.id}
                    onClick={() => toggleFriend(person.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                        : 'border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {busyId === person.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : selected ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Eklendi</span>
                      </>
                    ) : (
                      <span>Ekle</span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
