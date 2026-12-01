import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CornerDownRight, Loader2, Send, Trash2, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { CommentItem } from '../../types/database';
import { formatRelativeTimeTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { useToast } from '../ui/Toast';

interface CommentsDrawerProps {
  postId: string | null;
  onClose: () => void;
  onProfileClick?: (userId: string) => void;
}

export function CommentsDrawer({ postId, onClose, onProfileClick }: CommentsDrawerProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);

  const loadComments = useCallback(async () => {
    if (!supabase || !postId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('comments')
      .select('*, profiles(*)')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setComments(data as CommentItem[]);
    }
    setLoading(false);
  }, [postId]);

  useEffect(() => {
    if (!postId) return;
    loadComments();

    if (!supabase) return;
    const channel = supabase
      .channel(`post-comments-${postId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'comments',
          filter: `post_id=eq.${postId}`,
        },
        () => {
          loadComments();
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [postId, loadComments]);

  const threaded = useMemo(() => {
    const roots: CommentItem[] = [];
    const byParent = new Map<string, CommentItem[]>();

    for (const c of comments) {
      if (c.parent_id) {
        const list = byParent.get(c.parent_id) ?? [];
        list.push(c);
        byParent.set(c.parent_id, list);
      } else {
        roots.push({ ...c, replies: [] });
      }
    }

    return roots.map((root) => ({
      ...root,
      replies: byParent.get(root.id) ?? [],
    }));
  }, [comments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !postId) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    const { error } = await supabase.from('comments').insert({
      post_id: postId,
      user_id: user.id,
      parent_id: replyTo?.id ?? null,
      content: trimmed,
    });

    if (error) {
      showToast('Yorum gönderilemedi.', 'error');
    } else {
      setText('');
      setReplyTo(null);
      await loadComments();
    }
    setSending(false);
  };

  const handleDelete = async (commentId: string) => {
    if (!supabase || !user) return;
    const { error } = await supabase
      .from('comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', user.id);

    if (error) {
      showToast('Yorum silinemedi.', 'error');
    } else {
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parent_id !== commentId));
    }
  };

  if (!postId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Yorumlar"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up w-full md:max-w-lg h-[78vh] md:h-[620px] flex flex-col rounded-t-3xl md:rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-white/10 shadow-2xl overflow-hidden"
      >
        {/* Mobil tutamaç */}
        <div className="md:hidden w-10 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08]">
          <h3 className="font-display font-semibold text-base">
            Yorumlar{' '}
            <span className="text-zinc-500 dark:text-zinc-400 font-mono text-xs tabular-nums ml-1">
              ({comments.length})
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yorumları kapat"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : threaded.length === 0 ? (
            <div className="text-center py-14 space-y-1.5">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Henüz yorum yok
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                İlk yorumu sen yaparak sohbeti başlat.
              </p>
            </div>
          ) : (
            threaded.map((comment) => (
              <div key={comment.id} className="space-y-3">
                <CommentRow
                  comment={comment}
                  isOwner={comment.user_id === user?.id}
                  onReply={() => setReplyTo(comment)}
                  onDelete={() => handleDelete(comment.id)}
                  onProfileClick={onProfileClick}
                />
                {comment.replies && comment.replies.length > 0 && (
                  <div className="pl-10 space-y-3 border-l border-zinc-200 dark:border-white/[0.08] ml-4">
                    {comment.replies.map((reply) => (
                      <CommentRow
                        key={reply.id}
                        comment={reply}
                        isOwner={reply.user_id === user?.id}
                        onReply={() => setReplyTo(comment)}
                        onDelete={() => handleDelete(reply.id)}
                        onProfileClick={onProfileClick}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-zinc-200 dark:border-white/[0.08] p-3 sm:p-4 bg-zinc-50/80 dark:bg-zinc-900/50 space-y-2"
        >
          {replyTo && (
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 px-1">
              <span className="flex items-center gap-1.5">
                <CornerDownRight className="w-3.5 h-3.5 text-rose-500" />
                <span>
                  <strong className="text-zinc-800 dark:text-zinc-200">
                    @{replyTo.profiles?.username}
                  </strong>{' '}
                  adlı kullanıcıya yanıt veriliyor
                </span>
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="text-rose-500 hover:underline"
              >
                İptal
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={replyTo ? 'Yanıtını yaz...' : 'Yorum ekle...'}
              maxLength={1000}
              className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Yorumu gönder"
              className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  isOwner,
  onReply,
  onDelete,
  onProfileClick,
}: {
  comment: CommentItem;
  isOwner: boolean;
  onReply: () => void;
  onDelete: () => void;
  onProfileClick?: (userId: string) => void;
}) {
  return (
    <div className="flex items-start gap-3 group">
      <button
        type="button"
        onClick={() => onProfileClick?.(comment.user_id)}
        className="shrink-0"
      >
        <Avatar
          src={comment.profiles?.avatar_url}
          username={comment.profiles?.username}
          size="sm"
        />
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="text-sm leading-snug break-words">
          <button
            type="button"
            onClick={() => onProfileClick?.(comment.user_id)}
            className="inline-flex items-center gap-1 font-semibold text-zinc-900 dark:text-zinc-100 hover:underline mr-1.5"
          >
            <span>@{comment.profiles?.username || 'kullanici'}</span>
            <VerifiedBadge
              userId={comment.user_id}
              verified={comment.profiles?.is_verified}
              size="xs"
            />
          </button>
          <span className="text-zinc-700 dark:text-zinc-300">{comment.content}</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span>{formatRelativeTimeTr(comment.created_at)}</span>
          <button
            type="button"
            onClick={onReply}
            className="font-medium hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
          >
            Yanıtla
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Yorumu sil"
              className="text-zinc-400 hover:text-rose-500 transition-colors opacity-80 group-hover:opacity-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
