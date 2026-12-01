import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

interface AppConfigContextValue {
  apkDownloadUrl: string;
  verifiedOverrides: Record<string, boolean>;
  refreshAppConfig: () => Promise<void>;
  isUserVerified: (userId?: string | null, dbFlag?: boolean | null) => boolean;
}

const AppConfigContext = createContext<AppConfigContextValue>({
  apkDownloadUrl: '',
  verifiedOverrides: {},
  refreshAppConfig: async () => {},
  isUserVerified: (_uid, dbFlag) => Boolean(dbFlag),
});

export function AppConfigProvider({ children }: { children: React.ReactNode }) {
  const [apkDownloadUrl, setApkDownloadUrl] = useState('');
  const [verifiedOverrides, setVerifiedOverrides] = useState<Record<string, boolean>>({});

  const refreshAppConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/app-config');
      if (!res.ok) return;
      const data = (await res.json()) as {
        apkDownloadUrl?: string;
        verifiedOverrides?: Record<string, boolean>;
      };
      setApkDownloadUrl(typeof data.apkDownloadUrl === 'string' ? data.apkDownloadUrl : '');
      if (data.verifiedOverrides && typeof data.verifiedOverrides === 'object') {
        setVerifiedOverrides(data.verifiedOverrides);
      }
    } catch {
      // Ignore network hiccup
    }
  }, []);

  useEffect(() => {
    refreshAppConfig();
  }, [refreshAppConfig]);

  const isUserVerified = useCallback(
    (userId?: string | null, dbFlag?: boolean | null): boolean => {
      if (userId && Object.prototype.hasOwnProperty.call(verifiedOverrides, userId)) {
        return Boolean(verifiedOverrides[userId]);
      }
      return Boolean(dbFlag);
    },
    [verifiedOverrides]
  );

  return (
    <AppConfigContext.Provider
      value={{
        apkDownloadUrl,
        verifiedOverrides,
        refreshAppConfig,
        isUserVerified,
      }}
    >
      {children}
    </AppConfigContext.Provider>
  );
}

export function useAppConfig() {
  return useContext(AppConfigContext);
}
