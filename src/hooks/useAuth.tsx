import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  initOneSignalClient,
  loginOneSignalUser,
  logoutOneSignalUser,
  requestOneSignalPermission,
} from '../lib/onesignal';
import type { Profile, ThemeMode, WeatherEffect } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  theme: ThemeMode;
  weatherEffect: WeatherEffect;
  notificationsEnabled: boolean;
  setTheme: (theme: ThemeMode) => Promise<void>;
  setWeatherEffect: (effect: WeatherEffect) => Promise<void>;
  setNotificationsEnabled: (enabled: boolean) => Promise<boolean>;
  triggerBrowserNotification: (title: string, body: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const THEME_STORAGE_KEY = 'bivideo_theme_preference';
const WEATHER_STORAGE_KEY = 'bivideo_weather_effect';
const NOTIF_STORAGE_KEY = 'bivideo_notifications_enabled';

function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore
    }
    return 'dark';
  });

  const [weatherEffect, setWeatherEffectState] = useState<WeatherEffect>(() => {
    try {
      const saved = window.localStorage.getItem(WEATHER_STORAGE_KEY);
      if (saved === 'snow' || saved === 'rain' || saved === 'aurora' || saved === 'none') {
        return saved;
      }
    } catch {
      // Ignore
    }
    return 'none';
  });

  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(NOTIF_STORAGE_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // Ignore
    }
    return true;
  });

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  // Service Worker ve OneSignal Web SDK kaydı
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    initOneSignalClient();
  }, []);

  const fetchProfile = useCallback(async (userId: string) => {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) return null;
    if (data) {
      const typed = data as Profile;
      setProfile(typed);
      if (typed.theme_preference === 'light' || typed.theme_preference === 'dark') {
        setThemeState(typed.theme_preference);
      }
      if (
        typed.weather_effect === 'none' ||
        typed.weather_effect === 'snow' ||
        typed.weather_effect === 'rain' ||
        typed.weather_effect === 'aurora'
      ) {
        setWeatherEffectState(typed.weather_effect);
      }
      if (typeof typed.notifications_enabled === 'boolean') {
        setNotificationsEnabledState(typed.notifications_enabled);
      }
      return typed;
    }
    return null;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) {
      await fetchProfile(session.user.id);
    }
  }, [session?.user?.id, fetchProfile]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    const client = supabase;
    let mounted = true;

    const init = async () => {
      try {
        const {
          data: { session: currentSession },
        } = await client.auth.getSession();

        if (!mounted) return;
        setSession(currentSession);
        if (currentSession?.user) {
          loginOneSignalUser(currentSession.user.id);
          await fetchProfile(currentSession.user.id);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    init();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        loginOneSignalUser(nextSession.user.id);
        fetchProfile(nextSession.user.id);
      } else {
        logoutOneSignalUser();
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  useEffect(() => {
    if (!supabase || !session?.user?.id) return;
    const client = supabase;
    const userId = session.user.id;

    const setOnlineStatus = async (isOnline: boolean) => {
      await client
        .from('profiles')
        .update({
          is_online: isOnline,
          last_seen: new Date().toISOString(),
        })
        .eq('id', userId);
    };

    setOnlineStatus(true);

    const handleVisibility = () => {
      setOnlineStatus(document.visibilityState === 'visible');
    };

    const handleBeforeUnload = () => {
      setOnlineStatus(false);
    };

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setOnlineStatus(true);
      }
    }, 45000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      setOnlineStatus(false);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id) return;
    const client = supabase;
    const channel = client
      .channel(`own-profile-${session.user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${session.user.id}`,
        },
        (payload) => {
          setProfile(payload.new as Profile);
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      applyThemeToDom(nextTheme);
      if (supabase && session?.user?.id) {
        await supabase
          .from('profiles')
          .update({ theme_preference: nextTheme })
          .eq('id', session.user.id);
      }
    },
    [session?.user?.id]
  );

  const setWeatherEffect = useCallback(
    async (nextEffect: WeatherEffect) => {
      setWeatherEffectState(nextEffect);
      try {
        window.localStorage.setItem(WEATHER_STORAGE_KEY, nextEffect);
      } catch {
        // Ignore
      }
      if (supabase && session?.user?.id) {
        await supabase
          .from('profiles')
          .update({ weather_effect: nextEffect })
          .eq('id', session.user.id);
      }
    },
    [session?.user?.id]
  );

  const setNotificationsEnabled = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      let granted = !enabled;
      if (enabled && 'Notification' in window) {
        requestOneSignalPermission();
        if (Notification.permission === 'granted') {
          granted = true;
        } else if (Notification.permission !== 'denied') {
          const perm = await Notification.requestPermission();
          granted = perm === 'granted';
        }
      } else if (enabled) {
        granted = true;
      }

      const finalValue = enabled ? granted || Notification.permission !== 'denied' : false;
      setNotificationsEnabledState(finalValue);
      try {
        window.localStorage.setItem(NOTIF_STORAGE_KEY, String(finalValue));
      } catch {
        // Ignore
      }
      if (supabase && session?.user?.id) {
        await supabase
          .from('profiles')
          .update({ notifications_enabled: finalValue })
          .eq('id', session.user.id);
      }
      return finalValue;
    },
    [session?.user?.id]
  );

  const triggerBrowserNotification = useCallback(
    async (title: string, body: string) => {
      if (!notificationsEnabled || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          if (reg && 'showNotification' in reg) {
            await reg.showNotification(title, {
              body,
              tag: `bivideo-${Date.now()}`,
            });
            return;
          }
        }
        new Notification(title, { body });
      } catch {
        // Ignore browser notification errors in restricted iframes
      }
    },
    [notificationsEnabled]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    if (session?.user?.id) {
      await supabase
        .from('profiles')
        .update({ is_online: false, last_seen: new Date().toISOString() })
        .eq('id', session.user.id);
    }
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }, [session?.user?.id]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        theme,
        weatherEffect,
        notificationsEnabled,
        setTheme,
        setWeatherEffect,
        setNotificationsEnabled,
        triggerBrowserNotification,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth hook yalnızca AuthProvider içinde kullanılabilir.');
  }
  return ctx;
}
