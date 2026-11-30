import { X } from 'lucide-react';
import type { Post } from '../../types/database';
import { PostCard } from './PostCard';

interface PostDetailModalProps {
  post: Post | null;
  onClose: () => void;
  onOpenComments: (postId: string) => void;
  onProfileClick: (userId: string) => void;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted: (postId: string) => void;
}

export function PostDetailModal({
  post,
  onClose,
  onOpenComments,
  onProfileClick,
  onPostUpdated,
  onPostDeleted,
}: PostDetailModalProps) {
  if (!post) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gönderi detayı"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Kapat"
        className="fixed top-4 right-4 z-50 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-zinc-900/90 text-white border border-white/15 hover:bg-zinc-800 transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-lg my-auto"
      >
        <PostCard
          post={post}
          onOpenComments={onOpenComments}
          onProfileClick={(uid) => {
            onClose();
            onProfileClick(uid);
          }}
          onPostUpdated={onPostUpdated}
          onPostDeleted={(pid) => {
            onPostDeleted(pid);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
