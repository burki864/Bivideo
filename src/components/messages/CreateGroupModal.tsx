import React, { useEffect, useState } from 'react';
import { Check, Loader2, Search, Users, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Profile } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface CreateGroupModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (groupId: string) => void;
}

export function CreateGroupModal({ open, onClose, onCreated }: CreateGroupModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open || !supabase || !user) return;
    const trimmed = query.trim().replace(/^@/, '');
    const timer = window.setTimeout(async () => {
      let req = supabase!.from('profiles').select('*').neq('id', user.id).limit(20);
      if (trimmed) {
        req = req.or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`);
      } else {
        req = req.order('followers_count', { ascending: false });
      }
      const { data } = await req;
      setUsers((data || []) as Profile[]);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [open, query, user]);

  if (!open) return null;

  const toggleUser = (uid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast('Lütfen bir grup adı girin.', 'error');
      return;
    }
    if (selectedIds.size < 1) {
      showToast('Grup oluşturmak için en az 1 kişi seçin (toplam 2+ kişi).', 'error');
      return;
    }

    setCreating(true);
    try {
      const { data: group, error: gErr } = await supabase
        .from('groups')
        .insert({
          name: trimmedName,
          creator_id: user.id,
        })
        .select('*')
        .single();

      if (gErr || !group) throw gErr || new Error('Grup oluşturulamadı');

      // Kurucuyu yönetici olarak ekle, sonra seçilen üyeleri ekle
      const { error: adminErr } = await supabase.from('group_members').insert({
        group_id: group.id,
        user_id: user.id,
        role: 'admin',
        added_by: user.id,
      });
      if (adminErr) throw adminErr;

      const memberRows = Array.from(selectedIds).map((uid) => ({
        group_id: group.id,
        user_id: uid,
        role: 'member',
        added_by: user.id,
      }));
      const { error: membersErr } = await supabase.from('group_members').insert(memberRows);
      if (membersErr) throw membersErr;

      showToast(`"${trimmedName}" grubu oluşturuldu!`, 'success');
      setName('');
      setSelectedIds(new Set());
      onCreated(group.id);
      onClose();
    } catch {
      showToast('Grup oluşturulurken bir hata oluştu.', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yeni Grup Oluştur"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleCreate}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-rose-500" />
            <h3 className="font-display font-semibold text-base">Yeni Grup Oluştur</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-zinc-200 dark:border-white/[0.08]">
          <input
            type="text"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Grup adı (örn. Hafta Sonu Tayfa)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          />

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Eklenecek kişileri ara..."
              className="w-full pl-10 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Seçili üye sayısı: <strong className="text-rose-500">{selectedIds.size + 1}</strong> kişi (Sen yönetici olacaksın)
          </p>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.05]">
          {users.map((person) => {
            const checked = selectedIds.has(person.id);
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => toggleUser(person.id)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/[0.04] text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={person.avatar_url} username={person.username} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">@{person.username}</p>
                    {person.full_name && (
                      <p className="text-xs text-zinc-500 truncate">{person.full_name}</p>
                    )}
                  </div>
                </div>
                <div
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                    checked
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'border-zinc-300 dark:border-white/20'
                  }`}
                >
                  {checked && <Check className="w-3.5 h-3.5" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-zinc-200 dark:border-white/[0.08] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            İptal
          </button>
          <button
            type="submit"
            disabled={creating || !name.trim() || selectedIds.size < 1}
            className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Grubu Oluştur</span>
          </button>
        </div>
      </form>
    </div>
  );
}
