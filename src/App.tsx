import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { AppConfigProvider } from './hooks/useAppConfig';
import { CallProvider } from './hooks/useCallManager';
import { ToastProvider } from './components/ui/Toast';
import { WeatherOverlay } from './components/ui/WeatherOverlay';
import { NotificationPromptBanner } from './components/ui/NotificationPromptBanner';
import { GitHubUpdateBanner } from './components/ui/GitHubUpdateBanner';
import { CallOverlay } from './components/calls/CallOverlay';
import { AuthView } from './components/auth/AuthView';
import { AppShell } from './components/layout/AppShell';
import { FeedView } from './components/feed/FeedView';
import { ReelsView } from './components/reels/ReelsView';
import { ExploreView } from './components/explore/ExploreView';
import { MessagesView } from './components/messages/MessagesView';
import { NotificationsView } from './components/notifications/NotificationsView';
import { ProfileView } from './components/profile/ProfileView';
import { SettingsView } from './components/settings/SettingsView';
import { UploadModal } from './components/upload/UploadModal';
import type { AppTab } from './types/database';

function AppContent() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [messageTargetUserId, setMessageTargetUserId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'post' | 'story'>('post');
  const [refreshSignal, setRefreshSignal] = useState(0);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] flex flex-col items-center justify-center gap-3">
        <span className="font-display text-3xl font-extrabold tracking-tight text-zinc-950 dark:text-zinc-50">
          Bivideo
        </span>
        <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  const openProfile = (uid: string) => {
    setProfileUserId(uid);
    setActiveTab('profile');
  };

  const openOwnProfile = () => {
    setProfileUserId(user.id);
    setActiveTab('profile');
  };

  const openUpload = (mode: 'post' | 'story' = 'post') => {
    setUploadMode(mode);
    setUploadOpen(true);
  };

  const handleStartMessage = (targetUid: string) => {
    setMessageTargetUserId(targetUid);
    setActiveTab('messages');
  };

  return (
    <CallProvider>
      <WeatherOverlay />

      <AppShell
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'profile') {
            openOwnProfile();
          } else {
            setActiveTab(tab);
          }
        }}
        onOpenOwnProfile={openOwnProfile}
        onOpenUpload={() => openUpload('post')}
      >
        <NotificationPromptBanner />
        <GitHubUpdateBanner />

        <div key={`${activeTab}-${profileUserId || ''}`} className="animate-fade-up">
          {activeTab === 'feed' && (
            <FeedView
              refreshSignal={refreshSignal}
              onOpenUpload={openUpload}
              onProfileClick={openProfile}
              onExploreClick={() => setActiveTab('explore')}
            />
          )}

          {activeTab === 'reels' && (
            <ReelsView
              onProfileClick={openProfile}
              onOpenUpload={() => openUpload('post')}
            />
          )}

          {activeTab === 'explore' && <ExploreView onProfileClick={openProfile} />}

          {activeTab === 'messages' && (
            <MessagesView
              initialTargetUserId={messageTargetUserId}
              onClearInitialTarget={() => setMessageTargetUserId(null)}
              onProfileClick={openProfile}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView onProfileClick={openProfile} />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              targetUserId={profileUserId || user.id}
              onOpenSettings={() => setActiveTab('settings')}
              onStartMessage={handleStartMessage}
              onSelectProfile={openProfile}
            />
          )}

          {activeTab === 'settings' && <SettingsView />}
        </div>

        <UploadModal
          open={uploadOpen}
          initialMode={uploadMode}
          onClose={() => setUploadOpen(false)}
          onSuccess={() => {
            setRefreshSignal((prev) => prev + 1);
          }}
        />
      </AppShell>

      <CallOverlay />
    </CallProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppConfigProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </AppConfigProvider>
    </ToastProvider>
  );
}
