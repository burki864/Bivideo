import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useCallManager } from '../../hooks/useCallManager';
import { formatDuration } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';

function StreamVideo({
  stream,
  muted = false,
  className = '',
}: {
  stream: MediaStream | null;
  muted?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={className}
    />
  );
}

export function CallOverlay() {
  const {
    activeCall,
    localStream,
    remotePeers,
    micMuted,
    cameraOff,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    toggleMic,
    toggleCamera,
  } = useCallManager();

  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  if (!activeCall) return null;

  // Gelen Arama Çalıyor
  if (activeCall.status === 'ringing') {
    return (
      <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-modal-pop">
        <div className="rounded-2xl border border-white/15 bg-zinc-950/95 backdrop-blur-xl text-white p-4 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <Avatar
              src={activeCall.callerAvatarUrl}
              username={activeCall.callerName}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-rose-400 font-medium">
                {activeCall.roomType === 'group'
                  ? 'Grup Araması'
                  : activeCall.mode === 'video'
                  ? 'Gelen Görüntülü Arama'
                  : 'Gelen Sesli Arama'}
              </p>
              <p className="font-display font-bold text-base truncate">
                {activeCall.roomType === 'group'
                  ? activeCall.roomName
                  : `@${activeCall.callerName}`}
              </p>
              {activeCall.roomType === 'group' && (
                <p className="text-xs text-zinc-400 truncate">
                  @{activeCall.callerName} başlattı
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={rejectIncomingCall}
              className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Reddet</span>
            </button>
            <button
              type="button"
              onClick={acceptIncomingCall}
              className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Phone className="w-4 h-4" />
              <span>Yanıtla</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Aktif Arama Penceresi
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aktif Arama"
      className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-xl text-white flex flex-col justify-between p-4 sm:p-6"
    >
      {/* Üst Bilgi */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {activeCall.roomType === 'group' ? (
            <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          ) : (
            <Avatar
              src={activeCall.callerAvatarUrl}
              username={activeCall.roomName.replace('@', '')}
              size="md"
            />
          )}
          <div>
            <p className="font-display font-bold text-base">{activeCall.roomName}</p>
            <p className="text-xs text-zinc-400 font-mono tabular-nums">
              {activeCall.status === 'calling'
                ? 'Çalıyor...'
                : `Bağlandı · ${formatDuration(elapsedSec)}`}
            </p>
          </div>
        </div>
      </div>

      {/* Video / Katılımcı Alanı */}
      <div className="flex-1 my-6 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center justify-center max-w-4xl w-full mx-auto">
        {remotePeers.length === 0 ? (
          <div className="sm:col-span-2 flex flex-col items-center justify-center gap-3 py-16 rounded-3xl border border-white/10 bg-white/[0.03]">
            <Avatar
              src={activeCall.callerAvatarUrl}
              username={activeCall.roomName.replace('@', '')}
              size="2xl"
            />
            <p className="text-sm text-zinc-300">
              {activeCall.status === 'calling'
                ? 'Karşı tarafın yanıtı bekleniyor...'
                : 'Ses bağlantısı aktif'}
            </p>
          </div>
        ) : (
          remotePeers.map((peer) => (
            <div
              key={peer.userId}
              className="relative aspect-video sm:aspect-[4/3] rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 flex items-center justify-center"
            >
              {peer.stream && activeCall.mode === 'video' ? (
                <StreamVideo
                  stream={peer.stream}
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {peer.stream && (
                    <StreamVideo stream={peer.stream} className="hidden" />
                  )}
                  <div className="flex flex-col items-center gap-2">
                    <Avatar username={peer.username} size="xl" />
                    <span className="text-xs text-zinc-300">@{peer.username}</span>
                  </div>
                </>
              )}
              <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium">
                @{peer.username}
              </span>
            </div>
          ))
        )}

        {/* Kendi Video Önizlememiz */}
        {localStream && activeCall.mode === 'video' && !cameraOff && (
          <div className="fixed bottom-24 right-6 w-28 sm:w-40 aspect-[3/4] rounded-2xl overflow-hidden border-2 border-white/20 bg-black shadow-2xl">
            <StreamVideo
              stream={localStream}
              muted
              className="w-full h-full object-cover"
            />
          </div>
        )}
      </div>

      {/* Alt Kontroller */}
      <div className="flex items-center justify-center gap-4 pb-4">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={micMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
            micMuted ? 'bg-white text-zinc-950' : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          {micMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        {activeCall.mode === 'video' && (
          <button
            type="button"
            onClick={toggleCamera}
            aria-label={cameraOff ? 'Kamerayı aç' : 'Kamerayı kapat'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors ${
              cameraOff ? 'bg-white text-zinc-950' : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {cameraOff ? <VideoOff className="w-6 h-6" /> : <Video className="w-6 h-6" />}
          </button>
        )}

        <button
          type="button"
          onClick={endCall}
          aria-label="Aramayı sonlandır"
          className="w-16 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
}
