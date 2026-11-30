import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Search, Send, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { GroupChat, Post, Profile } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface ShareToDmModalProps {
  post: Post | null;
  onClose: () => void;
}

export function ShareToDmModal({ post, onClose }: ShareToDmModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [sendingId, setSendingId] = useState<string | null>(null);

  const loadTargets = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    const [{ data: usersData }, { data: memberRows }] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .order('followers_count', { ascending: false })
        .limit(20),
      supabase
        .from('group_members')
        .select('group_id, groups(*)')
        .eq('user_id', user.id),
    ]);

    setUsers((usersData || []) as Profile[]);
    const extractedGroups = (memberRows || [])
      .map((r: { groups: GroupChat | GroupChat[] | null }) =>
        Array.isArray(r.groups) ? r.groups[0] : r.groups
      )
      .filter(Boolean) as GroupChat[];
    setGroups(extractedGroups);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (post) {
      setSentIds(new Set());
      loadTargets();
    }
  }, [post, loadTargets]);

  useEffect(() => {
    if (!post || !supabase || !user) return;
    const trimmed = query.trim().replace(/^@/, '');
    if (!trimmed) return;

    const timer = window.setTimeout(async () => {
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`)
        .limit(15);
      if (data) setUsers(data as Profile[]);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, post, user]);

  if (!post) return null;

  const sendToUser = async (targetUser: Profile) => {
    if (!supabase || !user || sendingId) return;
    setSendingId(targetUser.id);
    try {
      const [u1, u2] = [user.id, targetUser.id].sort();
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
        const { error } = await supabase.from('messages').insert({
          conversation_id: convo.id,
          sender_id: user.id,
          receiver_id: targetUser.id,
          content: post.caption ? `Paylaşılan gönderi: ${post.caption}` : 'Bir gönderi paylaştı',
          media_url: post.media_url,
          media_type: post.media_type,
          shared_post_id: post.id,
        });
        if (error) throw error;
        setSentIds((prev) => new Set(prev).add(targetUser.id));
        showToast(`@${targetUser.username} kullanıcısına gönderildi.`, 'success');
      }
    } catch {
      showToast('Gönderi iletilemedi.', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const sendToGroup = async (group: GroupChat) => {
    if (!supabase || !user || sendingId) return;
    setSendingId(group.id);
    try {
      const { error } = await supabase.from('group_messages').insert({
        group_id: group.id,
        sender_id: user.id,
        content: post.caption ? `Paylaşılan gönderi: ${post.caption}` : 'Bir gönderi paylaştı',
        media_url: post.media_url,
        media_type: post.media_type,
        shared_post_id: post.id,
      });
      if (error) throw error;
      setSentIds((prev) => new Set(prev).add(group.id));
      showToast(`"${group.name}" grubuna gönderildi.`, 'success');
    } catch {
      showToast('Gruba gönderilemedi.', 'error');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DM ile gönder"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-md max-h-[80vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <h3 className="font-display font-semibold text-base">DM ile Gönder</h3>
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
              placeholder="Kişi veya grup ara..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.05]">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
            </div>
          ) : (
            <>
              {groups
                .filter((g) =>
                  query.trim()
                    ? g.name.toLowerCase().includes(query.trim().toLowerCase())
                    : true
                )
                .map((group) => {
                  const isSent = sentIds.has(group.id);
                  return (
                    <div
                      key={group.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                          <Users className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{group.name}</p>
                          <p className="text-[11px] text-zinc-500">Grup Sohbeti</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSent || sendingId === group.id}
                        onClick={() => sendToGroup(group)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          isSent
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-rose-600 hover:bg-rose-500 text-white'
                        }`}
                      >
                        {sendingId === group.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isSent ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Gönderildi</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Gönder</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

              {users.map((person) => {
                const isSent = sentIds.has(person.id);
                return (
                  <div
                    key={person.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={person.avatar_url}
                        username={person.username}
                        size="md"
                        isOnline={person.is_online}
                      />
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
                      disabled={isSent || sendingId === person.id}
                      onClick={() => sendToUser(person)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        isSent
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-rose-600 hover:bg-rose-500 text-white'
                      }`}
                    >
                      {sendingId === person.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isSent ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Gönderildi</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Gönder</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
