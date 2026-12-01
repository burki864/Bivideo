import type { PvpGameId } from '../../types/database';

export interface PvpGameMeta {
  id: PvpGameId;
  title: string;
  subtitle: string;
  badge: string;
  supportsCoop: boolean;
  supportsTeams: boolean;
  accentClass: string;
  cardGradient: string;
}

export const PVP_GAMES: PvpGameMeta[] = [
  {
    id: 'shooter',
    title: 'Gölge Arena',
    subtitle: 'Siperler, hızlı atılma ve neon silahlarla takımlı veya 1v1 çatışma.',
    badge: 'Silahlı PvP',
    supportsCoop: false,
    supportsTeams: true,
    accentClass: 'text-rose-400',
    cardGradient: 'from-rose-600/20 via-zinc-900 to-orange-500/15',
  },
  {
    id: 'horror',
    title: 'Karanlık Koridor',
    subtitle: 'El feneriyle karanlıkta mühürleri topla, Gölge Avcı’ya yakalanmadan kaç!',
    badge: 'Team Horror',
    supportsCoop: true,
    supportsTeams: true,
    accentClass: 'text-violet-400',
    cardGradient: 'from-violet-700/25 via-zinc-950 to-rose-700/20',
  },
  {
    id: 'zombie',
    title: 'Siber Kuşatma',
    subtitle: 'Dalga dalga gelen enfekte sürülere karşı takım halinde hayatta kal.',
    badge: 'Zombi Savunma',
    supportsCoop: true,
    supportsTeams: true,
    accentClass: 'text-emerald-400',
    cardGradient: 'from-emerald-600/20 via-zinc-900 to-teal-500/15',
  },
  {
    id: 'laser',
    title: 'Lazer Sekmesi',
    subtitle: 'Yüksek hızlı enerji diskiyle refleks ve açı düellosu.',
    badge: 'Neon Düello',
    supportsCoop: false,
    supportsTeams: true,
    accentClass: 'text-sky-400',
    cardGradient: 'from-sky-600/20 via-zinc-900 to-indigo-500/15',
  },
  {
    id: 'connect4',
    title: "Taktik 4'lü",
    subtitle: 'Sıra tabanlı 7x6 strateji tahtasında dörtlüyü ilk sen tamamla.',
    badge: 'Strateji',
    supportsCoop: false,
    supportsTeams: true,
    accentClass: 'text-amber-400',
    cardGradient: 'from-amber-600/20 via-zinc-900 to-yellow-500/15',
  },
];

export function getPvpGameMeta(gameId: PvpGameId): PvpGameMeta {
  return PVP_GAMES.find((g) => g.id === gameId) || PVP_GAMES[0];
}
