import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Send, Star, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { AudienceType, NoteItem } from '../../types/database';
import { formatRelativeTimeTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { useToast } from '../ui/Toast';

interface NotesBarProps {
  onStartDmWithNote: (userId: string, replyContent: string) => Promise<void>;
}

export function NotesBar({ onStartDmWithNote }: NotesBarProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [composeOpen, setComposeOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState<NoteItem | null>(null);
  const [noteContent, setNoteContent] = useState('');
  const [noteAudience, setNoteAudience] = useState<AudienceType>('followers');
  const [saving, setSaving] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadNotes = useCallback(async () => {
    if (!supabase || !user) return;
    const { data } = await supabase
      .from('notes')
      .select('*, profiles(*)')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    const list = (data || []) as NoteItem[];
    setNotes(list);
  }, [user]);

  useEffect(() => {
    loadNotes();
    if (!supabase) return;
    const channel = supabase
      .channel('notes-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, () => {
        loadNotes();
      })
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [loadNotes]);

  const ownNote = notes.find((n) => n.user_id === user?.id) || null;
  const otherNotes = notes.filter((n) => n.user_id !== user?.id);

  const openOwnCompose = () => {
    setNoteContent(ownNote?.content || '');
    setNoteAudience(ownNote?.audience || 'followers');
    setComposeOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    const trimmed = noteContent.trim();
    if (!trimmed) return;

    setSaving(true);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { error } = await supabase.from('notes').upsert(
      {
        user_id: user.id,
        content: trimmed,
        audience: noteAudience,
        created_at: new Date().toISOString(),
        expires_at: expiresAt,
      },
      { onConflict: 'user_id' }
    );

    if (error) {
      showToast('Not kaydedilemedi.', 'error');
    } else {
      showToast('Notun paylaşıldı (24 saat geçerli).', 'success');
      setComposeOpen(false);
      loadNotes();
    }
    setSaving(false);
  };

  const handleDeleteOwnNote = async () => {
    if (!supabase || !user || !ownNote) return;
    setSaving(true);
    await supabase.from('notes').delete().eq('user_id', user.id);
    setComposeOpen(false);
    setSaving(false);
    loadNotes();
    showToast('Notun kaldırıldı.', 'info');
  };

  const handleSendNoteReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNote || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    await onStartDmWithNote(
      selectedNote.user_id,
      `Notuna yanıt ("${selectedNote.content}"): ${replyText.trim()}`
    );
    setReplyText('');
    setSelectedNote(null);
    setSendingReply(false);
  };

  return (
    <>
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08] bg-zinc-50/50 dark:bg-zinc-950/30">
        <div className="flex items-end gap-4 overflow-x-auto no-scrollbar pt-6 pb-1">
          {/* Kendi Notun */}
          <button
            type="button"
            onClick={openOwnCompose}
            className="relative flex flex-col items-center gap-1.5 shrink-0 group"
          >
            <div
              className={`absolute -top-6 left-1/2 -translate-x-1/2 max-w-[104px] px-2.5 py-1 rounded-2xl text-[11px] leading-tight truncate shadow-sm border ${
                ownNote
                  ? ownNote.audience === 'close_friends'
                    ? 'bg-emerald-950 text-emerald-100 border-emerald-500/40'
                    : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-white/10'
                  : 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-white/10'
              }`}
            >
              {ownNote ? ownNote.content : 'Not bırak...'}
            </div>

            <div className="relative">
              <Avatar src={profile?.avatar_url} username={profile?.username} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white border-2 border-white dark:border-zinc-900 flex items-center justify-center">
                <Plus className="w-3 h-3" />
              </span>
            </div>
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 max-w-[64px] truncate">
              Notun
            </span>
          </button>

          {/* Arkadaşların Notları */}
          {otherNotes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => {
                setReplyText('');
                setSelectedNote(note);
              }}
              className="relative flex flex-col items-center gap-1.5 shrink-0 group"
            >
              <div
                className={`absolute -top-6 left-1/2 -translate-x-1/2 max-w-[112px] px-2.5 py-1 rounded-2xl text-[11px] leading-tight truncate shadow-sm border ${
                  note.audience === 'close_friends'
                    ? 'bg-emerald-950 text-emerald-100 border-emerald-500/40'
                    : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-white/10'
                }`}
              >
                {note.content}
              </div>

              <Avatar
                src={note.profiles?.avatar_url}
                username={note.profiles?.username}
                size="md"
                isOnline={note.profiles?.is_online}
              />
              <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 max-w-[64px] truncate">
                {note.profiles?.username}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Not Oluştur / Düzenle Modalı */}
      {composeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setComposeOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveNote}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base">Not Bırak</h3>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <textarea
                rows={2}
                maxLength={80}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Aklından ne geçiyor? (Maks. 80 karakter)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 resize-none"
              />
              <p className="text-[11px] text-zinc-400 text-right font-mono tabular-nums">
                {noteContent.length}/80
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNoteAudience('followers')}
                className={`py-2 px-3 rounded-xl border text-xs font-medium transition-colors ${
                  noteAudience === 'followers'
                    ? 'border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                Takip Ettiklerin
              </button>
              <button
                type="button"
                onClick={() => setNoteAudience('close_friends')}
                className={`py-2 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                  noteAudience === 'close_friends'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500'
                }`}
              >
                <Star className="w-3.5 h-3.5" />
                <span>Yakın Arkadaşlar</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {ownNote ? (
                <button
                  type="button"
                  onClick={handleDeleteOwnNote}
                  disabled={saving}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-rose-500 hover:bg-rose-500/10 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Notu Sil</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={saving || !noteContent.trim()}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Paylaş</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Başka Birinin Notunu Görüntüleme & Yanıt Modalı */}
      {selectedNote && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedNote(null)}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={selectedNote.profiles?.avatar_url}
                  username={selectedNote.profiles?.username}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate flex items-center gap-1">
                    <span className="truncate">@{selectedNote.profiles?.username}</span>
                    <VerifiedBadge
                      userId={selectedNote.profiles?.id}
                      verified={selectedNote.profiles?.is_verified}
                      size="sm"
                    />
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatRelativeTimeTr(selectedNote.created_at)}
                    {selectedNote.audience === 'close_friends'
                      ? ' · ★ Yakın Arkadaşlar'
                      : ' · Takip Ettiklerin'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNote(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-zinc-100 dark:bg-zinc-900 p-4 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
              {selectedNote.content}
            </div>

            <form onSubmit={handleSendNoteReply} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Bu nota yanıt ver..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />
              <button
                type="submit"
                disabled={!replyText.trim() || sendingReply}
                aria-label="Yanıt gönder"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white flex items-center justify-center"
              >
                {sendingReply ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
