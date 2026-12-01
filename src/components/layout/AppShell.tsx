import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Compass,
  Download,
  Film,
  Home,
  MessageCircle,
  Moon,
  PlusSquare,
  Settings,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useAppConfig } from '../../hooks/useAppConfig';
import type { AppTab, Message, NotificationItem } from '../../types/database';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenOwnProfile: () => void;
  onOpenUpload: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenOwnProfile,
  onOpenUpload,
  children,
}: AppShellProps) {
  const { user, profile, theme, setTheme, triggerBrowserNotification } = useAuth();
  const { apkDownloadUrl } = useAppConfig();
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshBadges = useCallback(async () => {
    if (!supabase || !user) return;
    const client = supabase;
    const [{ count: msgCount }, { count: notifCount }, { count: reqCount }] =
      await Promise.all([
        client
          .from('messages')
          .select('id', { count: 'exact', head: true })
          .eq('receiver_id', user.id)
          .eq('is_read', false),
        client
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('recipient_id', user.id)
          .eq('is_read', false),
        client
          .from('follow_requests')
          .select('id', { count: 'exact', head: true })
          .eq('target_id', user.id)
          .eq('status', 'pending'),
      ]);
    setUnreadMessages(msgCount || 0);
    setUnreadNotifications((notifCount || 0) + (reqCount || 0));
  }, [user]);

  useEffect(() => {
    refreshBadges();
    if (!supabase || !user) return;
    const client = supabase;

    const channel = client
      .channel(`app-badges-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${user.id}`,
        },
        (payload) => {
          refreshBadges();
          const newMsg = payload.new as Message;
          if (activeTab !== 'messages') {
            triggerBrowserNotification(
              'Yeni Mesaj - Bivideo',
              newMsg.content ||
                (newMsg.media_type === 'video' ? 'Sana bir video gönderdi' : 'Sana bir fotoğraf gönderdi')
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${user.id}`,
        },
        () => refreshBadges()
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          refreshBadges();
          const n = payload.new as NotificationItem;
          const label =
            n.type === 'like'
              ? 'Gönderin beğenildi!'
              : n.type === 'comment'
              ? 'Gönderine yeni bir yorum yapıldı!'
              : n.type === 'follow_request'
              ? 'Yeni bir takip isteğin var!'
              : n.type === 'follow'
              ? 'Yeni bir takipçin var!'
              : 'Yeni bir bildirimin var!';
          triggerBrowserNotification('Bivideo', label);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => refreshBadges()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'follow_requests',
          filter: `target_id=eq.${user.id}`,
        },
        () => refreshBadges()
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [user, activeTab, refreshBadges, triggerBrowserNotification]);

  const navItems: {
    id: AppTab | 'upload';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    onClick: () => void;
  }[] = [
    {
      id: 'feed',
      label: 'Ana Sayfa',
      icon: Home,
      onClick: () => onSelectTab('feed'),
    },
    {
      id: 'reels',
      label: 'Reels',
      icon: Film,
      onClick: () => onSelectTab('reels'),
    },
    {
      id: 'explore',
      label: 'Keşfet',
      icon: Compass,
      onClick: () => onSelectTab('explore'),
    },
    {
      id: 'upload',
      label: 'Oluştur',
      icon: PlusSquare,
      onClick: onOpenUpload,
    },
    {
      id: 'messages',
      label: 'Mesajlar',
      icon: MessageCircle,
      badge: unreadMessages,
      onClick: () => onSelectTab('messages'),
    },
    {
      id: 'notifications',
      label: 'Bildirimler',
      icon: Bell,
      badge: unreadNotifications,
      onClick: () => onSelectTab('notifications'),
    },
    {
      id: 'profile',
      label: 'Profil',
      icon: UserIcon,
      onClick: onOpenOwnProfile,
    },
    {
      id: 'settings',
      label: 'Ayarlar',
      icon: Settings,
      onClick: () => onSelectTab('settings'),
    },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] text-zinc-950 dark:text-zinc-50 flex flex-col md:flex-row relative">
      {/* Masaüstü Sol Kenar Çubuğu */}
      <aside className="hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 md:w-20 lg:w-64 z-30 border-r border-zinc-200 dark:border-white/[0.08] bg-white/85 dark:bg-zinc-950/85 backdrop-blur-xl px-3 lg:px-4 py-6 justify-between">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => onSelectTab('feed')}
            className="w-full flex items-center justify-center lg:justify-start px-2 lg:px-3 py-1.5 text-left"
          >
            <span className="font-display text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50 lg:hidden">
              B
            </span>
            <span className="hidden lg:inline font-display text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50">
              Bivideo
            </span>
          </button>

          <nav aria-label="Ana menü" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id !== 'upload' && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full min-h-[44px] flex items-center justify-center lg:justify-between px-3 rounded-xl transition-all ${
                    isActive
                      ? 'bg-zinc-900 dark:bg-white/[0.1] text-white font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-3.5">
                    <span className="relative">
                      <Icon className="w-5 h-5" />
                      {item.badge && item.badge > 0 ? (
                        <span className="lg:hidden absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                          {item.badge > 9 ? '9+' : item.badge}
                        </span>
                      ) : null}
                    </span>
                    <span className="hidden lg:inline text-sm whitespace-nowrap">
                      {item.label}
                    </span>
                  </span>

                  {item.badge && item.badge > 0 ? (
                    <span className="hidden lg:flex min-w-[22px] h-5 px-1.5 rounded-full bg-rose-600 text-white font-mono text-[11px] font-semibold items-center justify-center tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-white/[0.08]">
          {apkDownloadUrl && (
            <a
              href={apkDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[42px] flex items-center justify-center lg:justify-start gap-3 px-3 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-600 dark:text-emerald-400 font-medium transition-colors"
              title="Android APK İndir"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline text-xs font-semibold whitespace-nowrap">
                APK İndir
              </span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Temayı değiştir"
            className="w-full min-h-[44px] flex items-center justify-center lg:justify-start gap-3.5 px-3 rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            <span className="hidden lg:inline text-sm whitespace-nowrap">
              {theme === 'dark' ? 'Açık Tema' : 'Koyu Tema'}
            </span>
          </button>

          {profile && (
            <button
              type="button"
              onClick={onOpenOwnProfile}
              className="w-full flex items-center justify-center lg:justify-start gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.05] transition-colors text-left"
            >
              <Avatar src={profile.avatar_url} username={profile.username} size="sm" />
              <div className="hidden lg:block min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1">
                  <span className="truncate">@{profile.username}</span>
                  <VerifiedBadge userId={profile.id} verified={profile.is_verified} size="xs" />
                </p>
                {profile.full_name && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {profile.full_name}
                  </p>
                )}
              </div>
            </button>
          )}
        </div>
      </aside>

      {/* Mobil Üst Çubuk (52px kompakt) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-4 border-b border-zinc-200 dark:border-white/[0.08] bg-white/85 dark:bg-zinc-950/85 backdrop-blur-xl flex items-center justify-between">
        <button
          type="button"
          onClick={() => onSelectTab('feed')}
          className="font-display text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0"
        >
          Bivideo
        </button>

        <div className="flex items-center gap-1">
          {apkDownloadUrl && (
            <a
              href={apkDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold mr-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>APK</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => onSelectTab('notifications')}
            aria-label="Bildirimler"
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifications > 0 && (
              <span className="absolute top-2 right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-label="Ayarlar"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Ana İçerik Alanı */}
      <main className="flex-1 md:pl-20 lg:pl-64 pb-20 md:pb-6 min-w-0 relative z-10">
        {children}
      </main>

      {/* Mobil Alt Gezinme Çubuğu (h-16, 6 sekme: Ana Sayfa, Reels, Keşfet, Oluştur, Mesajlar, Profil) */}
      <nav
        aria-label="Alt gezinme çubuğu"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 border-t border-zinc-200 dark:border-white/[0.08] bg-white/90 dark:bg-zinc-950/90 backdrop-blur-xl grid grid-cols-6 items-center"
      >
        <button
          type="button"
          onClick={() => onSelectTab('feed')}
          aria-label="Ana Sayfa"
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'feed' ? 'text-rose-500' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Home className="w-[20px] h-[20px]" />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Ana</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('reels')}
          aria-label="Reels"
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'reels' ? 'text-rose-500' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Film className="w-[20px] h-[20px]" />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Reels</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('explore')}
          aria-label="Keşfet"
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'explore' ? 'text-rose-500' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Compass className="w-[20px] h-[20px]" />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Keşfet</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          aria-label="Oluştur"
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-zinc-900 dark:text-zinc-100"
        >
          <PlusSquare className="w-[22px] h-[22px] text-rose-500" />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Paylaş</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('messages')}
          aria-label="Mesajlar"
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'messages' ? 'text-rose-500' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <div className="relative">
            <MessageCircle className="w-[20px] h-[20px]" />
            {unreadMessages > 0 && (
              <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-bold flex items-center justify-center">
                {unreadMessages > 9 ? '9+' : unreadMessages}
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Mesaj</span>
        </button>

        <button
          type="button"
          onClick={onOpenOwnProfile}
          aria-label="Profil"
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 ${
            activeTab === 'profile' ? 'text-rose-500' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Avatar src={profile?.avatar_url} username={profile?.username} size="xs" />
          <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">Profil</span>
        </button>
      </nav>
    </div>
  );
}
