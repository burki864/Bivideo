import { useCallback, useEffect, useState } from 'react';
import {
  Crown,
  Loader2,
  LogOut,
  Search,
  Shield,
  ShieldOff,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { GroupChat, GroupMember, Profile } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface GroupInfoModalProps {
  group: GroupChat | null;
  onClose: () => void;
  onUpdated: () => void;
  onLeftGroup: () => void;
}

export function GroupInfoModal({
  group,
  onClose,
  onUpdated,
  onLeftGroup,
}: GroupInfoModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [addSearch, setAddSearch] = useState('');
  const [candidates, setCandidates] = useState<Profile[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!supabase || !group) return;
    setLoading(true);
    const { data } = await supabase
      .from('group_members')
      .select('*, profiles:user_id(*)')
      .eq('group_id', group.id)
      .order('role', { ascending: true });

    setMembers((data || []) as GroupMember[]);
    setLoading(false);
  }, [group]);

  useEffect(() => {
    if (group) {
      loadMembers();
      setAddSearch('');
      setCandidates([]);
    }
  }, [group, loadMembers]);

  useEffect(() => {
    if (!group || !supabase || !addSearch.trim()) {
      setCandidates([]);
      return;
    }
    const trimmed = addSearch.trim().replace(/^@/, '');
    const timer = window.setTimeout(async () => {
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`)
        .limit(10);

      const memberIds = new Set(members.map((m) => m.user_id));
      setCandidates(((data || []) as Profile[]).filter((p) => !memberIds.has(p.id)));
    }, 250);

    return () => window.clearTimeout(timer);
  }, [addSearch, group, members]);

  if (!group || !user) return null;

  const myMembership = members.find((m) => m.user_id === user.id);
  const amIAdmin = myMembership?.role === 'admin';

  // Her grup üyesi gruba yeni kişi ekleyebilir
  const handleAddMember = async (person: Profile) => {
    if (!supabase || busyId) return;
    setBusyId(person.id);
    const { error } = await supabase.from('group_members').insert({
      group_id: group.id,
      user_id: person.id,
      role: 'member',
      added_by: user.id,
    });
    if (error) {
      showToast('Üye eklenemedi.', 'error');
    } else {
      showToast(`@${person.username} gruba eklendi.`, 'success');
      setAddSearch('');
      await loadMembers();
      onUpdated();
    }
    setBusyId(null);
  };

  // Yalnızca yöneticiler rol değiştirebilir (yönetici yap / yöneticilikten al)
  const handleToggleAdmin = async (member: GroupMember) => {
    if (!supabase || !amIAdmin || busyId) return;
    setBusyId(member.id);
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    const { error } = await supabase
      .from('group_members')
      .update({ role: nextRole })
      .eq('id', member.id);

    if (error) {
      showToast('Yetki güncellenemedi.', 'error');
    } else {
      showToast(
        nextRole === 'admin'
          ? `@${member.profiles?.username} yönetici yapıldı.`
          : `@${member.profiles?.username} yöneticilikten alındı.`,
        'info'
      );
      await loadMembers();
      onUpdated();
    }
    setBusyId(null);
  };

  // Yalnızca yöneticiler başkasını atabilir
  const handleRemoveMember = async (member: GroupMember) => {
    if (!supabase || !amIAdmin || busyId) return;
    setBusyId(member.id);
    const { error } = await supabase.from('group_members').delete().eq('id', member.id);
    if (error) {
      showToast('Üye gruptan çıkarılamadı.', 'error');
    } else {
      showToast(`@${member.profiles?.username} gruptan çıkarıldı.`, 'info');
      await loadMembers();
      onUpdated();
    }
    setBusyId(null);
  };

  const handleLeaveGroup = async () => {
    if (!supabase || !myMembership) return;
    const { error } = await supabase
      .from('group_members')
      .delete()
      .eq('id', myMembership.id);
    if (!error) {
      showToast('Gruptan ayrıldın.', 'info');
      onLeftGroup();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Grup Yönetimi"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div>
            <h3 className="font-display font-semibold text-base">{group.name}</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {members.length} üye · {amIAdmin ? 'Yöneticisin' : 'Üyesin (Kişi ekleyebilirsin)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Üye Ekleme Alanı (Tüm üyeler ekleyebilir) */}
        <div className="p-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={addSearch}
              onChange={(e) => setAddSearch(e.target.value)}
              placeholder="Gruba yeni kişi ekle..."
              className="w-full pl-10 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>

          {candidates.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 divide-y divide-zinc-100 dark:divide-white/[0.06] max-h-40 overflow-y-auto">
              {candidates.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar src={p.avatar_url} username={p.username} size="xs" />
                    <span className="text-xs font-medium truncate">@{p.username}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleAddMember(p)}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium inline-flex items-center gap-1"
                  >
                    <UserPlus className="w-3 h-3" />
                    Ekle
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Üye Listesi */}
        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.05]">
          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
            </div>
          ) : (
            members.map((m) => {
              const isSelf = m.user_id === user.id;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-4 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={m.profiles?.avatar_url}
                      username={m.profiles?.username}
                      size="sm"
                      isOnline={m.profiles?.is_online}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold truncate">
                          @{m.profiles?.username || 'kullanici'}
                        </span>
                        {m.role === 'admin' && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-500">
                            <Crown className="w-3 h-3" />
                            Yönetici
                          </span>
                        )}
                      </div>
                      {m.profiles?.full_name && (
                        <p className="text-xs text-zinc-500 truncate">{m.profiles.full_name}</p>
                      )}
                    </div>
                  </div>

                  {/* Yalnızca Yöneticiler yetki verebilir veya üye atabilir */}
                  {amIAdmin && !isSelf && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleToggleAdmin(m)}
                        title={m.role === 'admin' ? 'Yöneticilikten al' : 'Yönetici yap'}
                        className="p-2 rounded-lg text-zinc-500 hover:text-amber-500 hover:bg-amber-500/10 transition-colors"
                      >
                        {m.role === 'admin' ? (
                          <ShieldOff className="w-4 h-4" />
                        ) : (
                          <Shield className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => handleRemoveMember(m)}
                        title="Gruptan çıkar"
                        className="p-2 rounded-lg text-zinc-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      >
                        <UserMinus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-zinc-200 dark:border-white/[0.08] flex justify-between items-center">
          <button
            type="button"
            onClick={handleLeaveGroup}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-500/10"
          >
            <LogOut className="w-4 h-4" />
            <span>Gruptan Ayrıl</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
