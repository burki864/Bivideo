interface OneSignalSDK {
  init: (config: { appId: string; allowLocalhostAsSecureOrigin?: boolean }) => Promise<void>;
  login: (externalId: string) => Promise<void>;
  logout: () => Promise<void>;
  Notifications?: {
    requestPermission: () => Promise<void>;
  };
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<(oneSignal: OneSignalSDK) => void | Promise<void>>;
    OneSignal?: OneSignalSDK;
  }
}

const ONESIGNAL_PUBLIC_APP_ID = (
  (import.meta.env.VITE_ONESIGNAL_APP_ID as string | undefined) || ''
)
  .trim()
  .replace(/^["']|["']$/g, '');

let sdkInitialized = false;

export function isOneSignalClientEnabled(): boolean {
  return Boolean(ONESIGNAL_PUBLIC_APP_ID);
}

export function initOneSignalClient(): void {
  if (!ONESIGNAL_PUBLIC_APP_ID || sdkInitialized || typeof window === 'undefined') return;
  sdkInitialized = true;

  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async (OneSignal) => {
    try {
      await OneSignal.init({
        appId: ONESIGNAL_PUBLIC_APP_ID,
        allowLocalhostAsSecureOrigin: true,
      });
    } catch {
      // Ignore duplicate init or unsupported browser context
    }
  });

  if (!document.getElementById('onesignal-sdk-v16')) {
    const script = document.createElement('script');
    script.id = 'onesignal-sdk-v16';
    script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    script.defer = true;
    document.head.appendChild(script);
  }
}

export function loginOneSignalUser(userId: string): void {
  if (!ONESIGNAL_PUBLIC_APP_ID || !userId || typeof window === 'undefined') return;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async (OneSignal) => {
    try {
      await OneSignal.login(userId);
    } catch {
      // Ignore
    }
  });
}

export function logoutOneSignalUser(): void {
  if (!ONESIGNAL_PUBLIC_APP_ID || typeof window === 'undefined') return;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async (OneSignal) => {
    try {
      await OneSignal.logout();
    } catch {
      // Ignore
    }
  });
}

export function requestOneSignalPermission(): void {
  if (!ONESIGNAL_PUBLIC_APP_ID || typeof window === 'undefined') return;
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.OneSignalDeferred.push(async (OneSignal) => {
    try {
      await OneSignal.Notifications?.requestPermission();
    } catch {
      // Ignore
    }
  });
}

export async function dispatchOneSignalEvent(params: {
  accessToken?: string | null;
  targetUserIds: string[];
  title: string;
  message: string;
}): Promise<void> {
  if (!params.accessToken || params.targetUserIds.length === 0) return;
  try {
    await fetch('/api/push-event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        targetUserIds: params.targetUserIds,
        title: params.title,
        message: params.message,
      }),
    });
  } catch {
    // Non-blocking background notification dispatch
  }
}
