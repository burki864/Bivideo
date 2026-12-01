import { useState } from 'react';
import {
  Check,
  CheckCheck,
  Gamepad2,
  MoreVertical,
  Play,
  Scale,
  Swords,
  ThumbsUp,
} from 'lucide-react';
import type {
  MessageAgreement,
  MessageReaction,
  MediaType,
  PvpInviteData,
} from '../../types/database';
import { formatMessageTimeTr, sanitizeMediaUrl } from '../../utils/formatters';
import { RichMessageText } from '../ui/RichMessageText';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { getPvpGameMeta } from '../games/pvpCatalog';

const QUICK_EMOJIS = ['❤️', '😂', '🔥', '👏', '😮', '💯'];
const SCORE_PRESETS = [25, 50, 75, 100];

const PVP_PREFIX = '[BIVIDEO_PVP]:';

function extractPvpInvite(
  pvpData: PvpInviteData | null | undefined,
  content: string
): { invite: PvpInviteData | null; cleanText: string } {
  if (pvpData && pvpData.id && pvpData.gameId) {
    return { invite: pvpData, cleanText: content };
  }
  if (content.startsWith(PVP_PREFIX)) {
    try {
      const parsed = JSON.parse(content.slice(PVP_PREFIX.length)) as PvpInviteData;
      if (parsed && parsed.id && parsed.gameId) {
        return { invite: parsed, cleanText: '' };
      }
    } catch {
      // Ignore malformed payload
    }
  }
  return { invite: null, cleanText: content };
}

interface MessageBubbleProps {
  id: string;
  isMine: boolean;
  senderId?: string;
  senderUsername?: string;
  senderAvatarUrl?: string | null;
  senderIsVerified?: boolean;
  showSenderHeader?: boolean;
  content: string;
  mediaUrl?: string | null;
  mediaType?: MediaType | null;
  pvpData?: PvpInviteData | null;
  createdAt: string;
  isRead?: boolean;
  showReadReceipt?: boolean;
  reactions: MessageReaction[];
  agreements: MessageAgreement[];
  currentUserId: string;
  onToggleEmoji: (emoji: string) => void;
  onToggleAgree: () => void;
  onSetJustificationScore: (score: number) => void;
  onJoinPvp?: (invite: PvpInviteData) => void;
}

export function MessageBubble({
  isMine,
  senderId,
  senderUsername,
  senderAvatarUrl,
  senderIsVerified,
  showSenderHeader = false,
  content,
  mediaUrl,
  mediaType,
  pvpData,
  createdAt,
  isRead = false,
  showReadReceipt = false,
  reactions,
  agreements,
  currentUserId,
  onToggleEmoji,
  onToggleAgree,
  onSetJustificationScore,
  onJoinPvp,
}: MessageBubbleProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const safeMedia = sanitizeMediaUrl(mediaUrl);
  const { invite: parsedPvp, cleanText } = extractPvpInvite(pvpData, content);

  // Emoji gruplama
  const emojiCounts = new Map<string, { count: number; mine: boolean }>();
  for (const r of reactions) {
    const prev = emojiCounts.get(r.emoji) || { count: 0, mine: false };
    emojiCounts.set(r.emoji, {
      count: prev.count + 1,
      mine: prev.mine || r.user_id === currentUserId,
    });
  }

  // Hak veriyorum & Haklılık oranı hesaplama
  const agreeCount = agreements.filter((a) => a.agreed).length;
  const myAgreement = agreements.find((a) => a.user_id === currentUserId);
  const scoredRows = agreements.filter(
    (a) => typeof a.justification_score === 'number'
  );
  const avgJustification =
    scoredRows.length > 0
      ? Math.round(
          scoredRows.reduce((sum, r) => sum + (r.justification_score ?? 0), 0) /
            scoredRows.length
        )
      : null;

  return (
    <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group`}>
      {showSenderHeader && !isMine && senderUsername && (
        <div className="flex items-center gap-1.5 mb-1 pl-1">
          <Avatar src={senderAvatarUrl} username={senderUsername} size="xs" />
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            @{senderUsername}
          </span>
          <VerifiedBadge userId={senderId} verified={senderIsVerified} size="xs" />
        </div>
      )}

      <div
        className={`relative flex items-end gap-1 max-w-[85%] sm:max-w-[74%] ${
          isMine ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        <div
          className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed space-y-2 ${
            isMine
              ? 'bg-rose-600 text-white rounded-br-md'
              : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-white/[0.08] text-zinc-900 dark:text-zinc-100 rounded-bl-md'
          }`}
        >
          {safeMedia && (
            <div className="rounded-xl overflow-hidden bg-black/20 max-w-[260px]">
              {mediaType === 'video' ? (
                <video
                  src={safeMedia}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-64 object-cover rounded-xl"
                />
              ) : (
                <img
                  src={safeMedia}
                  alt="Mesaj medyası"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-64 object-cover rounded-xl"
                />
              )}
            </div>
          )}

          {parsedPvp && (
            <div
              className={`rounded-xl p-3 space-y-2.5 border min-w-[230px] max-w-[290px] ${
                isMine
                  ? 'bg-black/25 border-white/20 text-white'
                  : 'bg-zinc-950 border-white/10 text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-400">
                  <Swords className="w-3.5 h-3.5" />
                  {getPvpGameMeta(parsedPvp.gameId).badge}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/10 text-zinc-200">
                  {parsedPvp.modeLabel}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-600/25 text-rose-400 flex items-center justify-center shrink-0">
                  <Gamepad2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm truncate">
                    {parsedPvp.gameTitle}
                  </p>
                  <p className="text-[11px] text-zinc-300 truncate">
                    {parsedPvp.participants.length} oyuncu · @{parsedPvp.creatorUsername} daveti
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onJoinPvp?.(parsedPvp)}
                className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Oyuna Katıl</span>
              </button>
            </div>
          )}

          {cleanText && (
            <div>
              <RichMessageText text={cleanText} isMine={isMine} />
            </div>
          )}

          <div
            className={`flex items-center justify-end gap-1.5 text-[10px] font-mono tabular-nums ${
              isMine ? 'text-rose-100/85' : 'text-zinc-400'
            }`}
          >
            <span>{formatMessageTimeTr(createdAt)}</span>
            {showReadReceipt &&
              isMine &&
              (isRead ? (
                <CheckCheck className="w-3.5 h-3.5 text-sky-200" aria-label="Görüldü" />
              ) : (
                <Check className="w-3.5 h-3.5" aria-label="İletildi" />
              ))}
          </div>
        </div>

        {/* Hızlı "Hak Veriyorum" & 3 Nokta Seçenekler */}
        <div className="relative flex items-center gap-0.5 pb-1">
          <button
            type="button"
            onClick={onToggleAgree}
            title="Hak veriyorum"
            aria-label="Hak veriyorum"
            className={`p-1.5 rounded-full transition-all ${
              myAgreement?.agreed
                ? 'bg-emerald-500/20 text-emerald-500'
                : 'text-zinc-400 opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
            }`}
          >
            <ThumbsUp className={`w-3.5 h-3.5 ${myAgreement?.agreed ? 'fill-emerald-500' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            title="Mesaj seçenekleri"
            aria-label="Mesaj seçenekleri"
            className="p-1.5 rounded-full text-zinc-400 opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-all"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className={`animate-modal-pop absolute bottom-8 z-30 w-60 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 shadow-2xl p-3 space-y-3 ${
                isMine ? 'right-0' : 'left-0'
              }`}
            >
              {/* Emoji tepkileri */}
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  İfade Bırak
                </p>
                <div className="flex items-center justify-between gap-1">
                  {QUICK_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onToggleEmoji(emoji);
                        setMenuOpen(false);
                      }}
                      className="w-8 h-8 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-base transition-transform active:scale-90"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hak veriyorum */}
              <button
                type="button"
                onClick={() => {
                  onToggleAgree();
                  setMenuOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between transition-colors ${
                  myAgreement?.agreed
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Hak Veriyorum
                </span>
                {myAgreement?.agreed && <Check className="w-3.5 h-3.5" />}
              </button>

              {/* Haklılık Oranı */}
              <div className="space-y-1.5 pt-1 border-t border-zinc-200 dark:border-white/[0.08]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 font-medium text-zinc-600 dark:text-zinc-300">
                    <Scale className="w-3.5 h-3.5 text-amber-500" />
                    Haklılık Oranı
                  </span>
                  {myAgreement?.justification_score != null && (
                    <span className="font-mono text-amber-500 font-semibold">
                      %{myAgreement.justification_score}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {SCORE_PRESETS.map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => {
                        onSetJustificationScore(score);
                        setMenuOpen(false);
                      }}
                      className={`py-1.5 rounded-lg font-mono text-[11px] font-medium transition-colors ${
                        myAgreement?.justification_score === score
                          ? 'bg-amber-500 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-amber-500/20'
                      }`}
                    >
                      %{score}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tepkiler, Hak Verenler ve Haklılık Oranı Özeti */}
      {(emojiCounts.size > 0 || agreeCount > 0 || avgJustification !== null) && (
        <div className="flex flex-wrap items-center gap-1.5 mt-1 px-1">
          {Array.from(emojiCounts.entries()).map(([emoji, info]) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onToggleEmoji(emoji)}
              className={`px-2 py-0.5 rounded-full text-[11px] border inline-flex items-center gap-1 transition-colors ${
                info.mine
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-500'
                  : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <span>{emoji}</span>
              <span className="font-mono text-[10px] tabular-nums">{info.count}</span>
            </button>
          ))}

          {agreeCount > 0 && (
            <button
              type="button"
              onClick={onToggleAgree}
              className="px-2 py-0.5 rounded-full text-[11px] border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"
            >
              <ThumbsUp className="w-2.5 h-2.5" />
              <span>Hak veriyorum</span>
              <span className="font-mono text-[10px] tabular-nums">{agreeCount}</span>
            </button>
          )}

          {avgJustification !== null && (
            <span className="px-2 py-0.5 rounded-full text-[11px] border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 font-mono tabular-nums">
              <Scale className="w-2.5 h-2.5" />
              Haklılık: %{avgJustification}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
