import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  Ghost,
  Grid,
  Shield,
  Skull,
  Swords,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  GroupMember,
  Profile,
  PvpGameId,
  PvpInviteData,
  PvpParticipant,
  PvpTeamSide,
} from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { PVP_GAMES, getPvpGameMeta } from './pvpCatalog';

interface PvpInviteModalProps {
  open: boolean;
  roomType: 'dm' | 'group';
  roomId: string;
  currentUser: Profile;
  dmTargetUser?: Profile | null;
  groupMembers?: GroupMember[];
  onClose: () => void;
  onSendInvite: (invite: PvpInviteData) => Promise<void>;
}

const GAME_ICONS: Record<PvpGameId, React.ComponentType<{ className?: string }>> = {
  shooter: Crosshair,
  horror: Ghost,
  zombie: Skull,
  laser: Zap,
  connect4: Grid,
};

export function PvpInviteModal({
  open,
  roomType,
  roomId,
  currentUser,
  dmTargetUser,
  groupMembers = [],
  onClose,
  onSendInvite,
}: PvpInviteModalProps) {
  const [selectedGame, setSelectedGame] = useState<PvpGameId>('shooter');
  const [teamAssignments, setTeamAssignments] = useState<Record<string, PvpTeamSide | 'exclude'>>(
    {}
  );
  const [modeKind, setModeKind] = useState<'versus' | 'coop'>('versus');
  const [sending, setSending] = useState(false);

  const allCandidates = useMemo<Profile[]>(() => {
    if (roomType === 'dm') {
      const list: Profile[] = [currentUser];
      if (dmTargetUser) list.push(dmTargetUser);
      return list;
    }
    const map = new Map<string, Profile>();
    map.set(currentUser.id, currentUser);
    for (const m of groupMembers) {
      if (m.profiles) {
        map.set(m.profiles.id, m.profiles);
      }
    }
    return Array.from(map.values());
  }, [roomType, currentUser, dmTargetUser, groupMembers]);

  const applyPreset = (preset: '1v1' | '2v2' | '3v3' | 'all_versus' | 'coop', gameOverride?: PvpGameId) => {
    const activeGame = getPvpGameMeta(gameOverride || selectedGame);
    const next: Record<string, PvpTeamSide | 'exclude'> = {};

    if (preset === 'coop' && activeGame.supportsCoop) {
      setModeKind('coop');
      for (const p of allCandidates) {
        next[p.id] = 'coop';
      }
      setTeamAssignments(next);
      return;
    }

    setModeKind('versus');
    const maxPerTeam =
      preset === '1v1' ? 1 : preset === '2v2' ? 2 : preset === '3v3' ? 3 : 99;
    let countA = 0;
    let countB = 0;

    allCandidates.forEach((p, idx) => {
      if (idx === 0) {
        next[p.id] = 'A';
        countA++;
      } else if (countB < countA && countB < maxPerTeam) {
        next[p.id] = 'B';
        countB++;
      } else if (countA < maxPerTeam) {
        next[p.id] = 'A';
        countA++;
      } else if (countB < maxPerTeam) {
        next[p.id] = 'B';
        countB++;
      } else {
        next[p.id] = 'exclude';
      }
    });

    setTeamAssignments(next);
  };

  useEffect(() => {
    if (!open) return;
    if (roomType === 'dm') {
      const next: Record<string, PvpTeamSide | 'exclude'> = {
        [currentUser.id]: 'A',
      };
      if (dmTargetUser) {
        next[dmTargetUser.id] = 'B';
      }
      setModeKind('versus');
      setTeamAssignments(next);
    } else {
      const count = allCandidates.length;
      if (count >= 6) {
        applyPreset('3v3');
      } else if (count >= 4) {
        applyPreset('2v2');
      } else {
        applyPreset('all_versus');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, roomType, currentUser.id, dmTargetUser?.id]);

  if (!open) return null;

  const gameMeta = getPvpGameMeta(selectedGame);

  const handleSelectGame = (gId: PvpGameId) => {
    setSelectedGame(gId);
    const meta = getPvpGameMeta(gId);
    if (!meta.supportsCoop && modeKind === 'coop') {
      applyPreset(allCandidates.length >= 6 ? '3v3' : allCandidates.length >= 4 ? '2v2' : 'all_versus', gId);
    } else if (gId === 'horror' || gId === 'zombie') {
      applyPreset('coop', gId);
    }
  };

  const cycleMemberTeam = (uid: string) => {
    setTeamAssignments((prev) => {
      const cur = prev[uid] || 'exclude';
      let nextVal: PvpTeamSide | 'exclude';
      if (modeKind === 'coop') {
        nextVal = cur === 'coop' ? 'exclude' : 'coop';
      } else {
        nextVal =
          cur === 'A' ? 'B' : cur === 'B' ? 'exclude' : 'A';
      }
      return { ...prev, [uid]: nextVal };
    });
  };

  const activeParticipants: PvpParticipant[] = allCandidates
    .filter((p) => {
      const role = teamAssignments[p.id];
      return role === 'A' || role === 'B' || role === 'coop';
    })
    .map((p) => ({
      userId: p.id,
      username: p.username,
      avatarUrl: p.avatar_url,
      team: (teamAssignments[p.id] as PvpTeamSide) || 'A',
    }));

  const countA = activeParticipants.filter((p) => p.team === 'A').length;
  const countB = activeParticipants.filter((p) => p.team === 'B').length;
  const countCoop = activeParticipants.filter((p) => p.team === 'coop').length;

  const modeLabel =
    modeKind === 'coop'
      ? `${countCoop} Kişilik Co-op Ekip`
      : `${countA}v${countB} Takımlı PvP`;

  const canSend =
    !sending &&
    (modeKind === 'coop' ? countCoop >= 1 : countA >= 1 && countB >= 1);

  const handleConfirm = async () => {
    if (!canSend) return;
    setSending(true);
    const invite: PvpInviteData = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `pvp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      gameId: selectedGame,
      gameTitle: gameMeta.title,
      modeLabel,
      roomType,
      roomId,
      creatorId: currentUser.id,
      creatorUsername: currentUser.username,
      participants: activeParticipants,
      createdAt: new Date().toISOString(),
    };

    try {
      await onSendInvite(invite);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PvP Oyun Daveti Gönder"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden my-auto"
      >
        {/* Başlık */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <Swords className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base">
                PvP &amp; Takım Oyunu Gönder
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {roomType === 'dm'
                  ? `@${dmTargetUser?.username || 'rakip'} ile canlı düello veya co-op başlat`
                  : `Gruptaki ${allCandidates.length} üyeden dilediğin kadarını seçip takım kur`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* İçerik */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Oyun Seçimi (5 Kaliteli Oyun) */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              1. Oyun Seç (5 Hafif &amp; Akıcı Çok Oyunculu Mod)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PVP_GAMES.map((g) => {
                const Icon = GAME_ICONS[g.id];
                const active = selectedGame === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleSelectGame(g.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                      active
                        ? 'border-rose-500 bg-rose-500/10 shadow-sm'
                        : 'border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl bg-zinc-900 dark:bg-zinc-950 flex items-center justify-center shrink-0 ${g.accentClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-semibold text-sm truncate">
                          {g.title}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10 shrink-0">
                          {g.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                        {g.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Mod & Takım Kurulumu */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-rose-500" />
                <span>2. Oyuncular &amp; Takım Modu ({modeLabel})</span>
              </p>

              {/* Hızlı Presetler */}
              <div className="flex flex-wrap items-center gap-1.5">
                {roomType === 'group' && (
                  <>
                    <button
                      type="button"
                      onClick={() => applyPreset('1v1')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                    >
                      1v1
                    </button>
                    {allCandidates.length >= 4 && (
                      <button
                        type="button"
                        onClick={() => applyPreset('2v2')}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                      >
                        2v2
                      </button>
                    )}
                    {allCandidates.length >= 5 && (
                      <button
                        type="button"
                        onClick={() => applyPreset('3v3')}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                      >
                        {allCandidates.length >= 6 ? '3v3' : '3v2'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyPreset('all_versus')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                    >
                      Herkes Takımlı
                    </button>
                  </>
                )}

                {gameMeta.supportsCoop && (
                  <button
                    type="button"
                    onClick={() => applyPreset('coop')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      modeKind === 'coop'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-900 text-emerald-500 hover:bg-emerald-500/15'
                    }`}
                  >
                    Co-op Takım
                  </button>
                )}

                {roomType === 'dm' && gameMeta.supportsCoop && modeKind === 'coop' && (
                  <button
                    type="button"
                    onClick={() => applyPreset('1v1')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/15 text-rose-500"
                  >
                    1v1 Rekabet
                  </button>
                )}
              </div>
            </div>

            {roomType === 'group' && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Üyelere dokunarak <strong>Kırmızı Takım</strong>, <strong>Mavi Takım</strong> veya{' '}
                <strong>Oyuna Alma</strong> arasında istediğin gibi geçiş yapabilirsin.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {allCandidates.map((person) => {
                const role = teamAssignments[person.id] || 'exclude';
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => roomType === 'group' && cycleMemberTeam(person.id)}
                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                      role === 'A'
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : role === 'B'
                        ? 'border-sky-500/40 bg-sky-500/10'
                        : role === 'coop'
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-zinc-200 dark:border-white/[0.08] opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={person.avatar_url} username={person.username} size="sm" />
                      <span className="text-xs font-semibold truncate">
                        @{person.username}
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-semibold px-2 py-1 rounded-lg shrink-0 ${
                        role === 'A'
                          ? 'bg-rose-600 text-white'
                          : role === 'B'
                          ? 'bg-sky-600 text-white'
                          : role === 'coop'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {role === 'A'
                        ? 'Kırmızı Takım'
                        : role === 'B'
                        ? 'Mavi Takım'
                        : role === 'coop'
                        ? 'Ortak Ekip'
                        : 'Hariç'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Alt Gönder Çubuğu */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-zinc-900/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Shield className="w-4 h-4 text-rose-500 shrink-0" />
            <span>
              {canSend
                ? `${activeParticipants.length} oyuncu hazır (${modeLabel})`
                : 'Her iki takımda en az 1 oyuncu olmalıdır'}
            </span>
          </div>

          <button
            type="button"
            disabled={!canSend}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0"
          >
            <Check className="w-4 h-4" />
            <span>{sending ? 'Gönderiliyor...' : 'PvP Daveti Gönder'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
