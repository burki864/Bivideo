import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { dispatchOneSignalEvent } from '../lib/onesignal';
import { useAuth } from './useAuth';
import type { CallSignalPayload } from '../types/database';
import { useToast } from '../components/ui/Toast';

export interface ActiveCallState {
  callId: string;
  mode: 'audio' | 'video';
  roomType: 'dm' | 'group';
  roomId: string;
  roomName: string;
  status: 'calling' | 'ringing' | 'connected';
  callerName: string;
  callerAvatarUrl: string | null;
  targetUserIds: string[];
}

export interface RemotePeer {
  userId: string;
  username: string;
  stream: MediaStream | null;
}

interface CallContextValue {
  activeCall: ActiveCallState | null;
  localStream: MediaStream | null;
  remotePeers: RemotePeer[];
  micMuted: boolean;
  cameraOff: boolean;
  startCall: (params: {
    mode: 'audio' | 'video';
    roomType: 'dm' | 'group';
    roomId: string;
    roomName: string;
    targetUserIds: string[];
  }) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  rejectIncomingCall: () => void;
  endCall: () => void;
  toggleMic: () => void;
  toggleCamera: () => void;
}

const CallContext = createContext<CallContextValue | undefined>(undefined);

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, session, triggerBrowserNotification } = useAuth();
  const { showToast } = useToast();

  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const cleanupCall = useCallback(() => {
    pcsRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    });
    pcsRef.current.clear();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }

    setLocalStream(null);
    setRemotePeers([]);
    setActiveCall(null);
    setMicMuted(false);
    setCameraOff(false);
  }, []);

  const sendSignal = useCallback(async (payload: CallSignalPayload) => {
    if (!channelRef.current) return;
    await channelRef.current.send({
      type: 'broadcast',
      event: 'signal',
      payload,
    });
  }, []);

  const acquireMedia = useCallback(
    async (mode: 'audio' | 'video'): Promise<MediaStream | null> => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === 'video',
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        return stream;
      } catch {
        // Fallback to audio-only if camera failed
        if (mode === 'video') {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
            localStreamRef.current = audioOnly;
            setLocalStream(audioOnly);
            setCameraOff(true);
            showToast('Kamera erişilemedi, yalnızca sesle bağlanılıyor.', 'info');
            return audioOnly;
          } catch {
            // Fall through
          }
        }
        showToast('Mikrofon veya kamera izni alınamadı.', 'error');
        return null;
      }
    },
    [showToast]
  );

  const getOrCreatePeer = useCallback(
    (peerUserId: string, peerUsername: string, call: ActiveCallState) => {
      const existing = pcsRef.current.get(peerUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcsRef.current.set(peerUserId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && user && profile) {
          sendSignal({
            callId: call.callId,
            mode: call.mode,
            roomType: call.roomType,
            roomId: call.roomId,
            roomName: call.roomName,
            fromUserId: user.id,
            fromUsername: profile.username,
            fromAvatarUrl: profile.avatar_url,
            targetUserId: peerUserId,
            type: 'ice',
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0];
        if (!remoteStream) return;
        setRemotePeers((prev) => {
          const exists = prev.some((p) => p.userId === peerUserId);
          if (exists) {
            return prev.map((p) =>
              p.userId === peerUserId ? { ...p, stream: remoteStream } : p
            );
          }
          return [
            ...prev,
            { userId: peerUserId, username: peerUsername, stream: remoteStream },
          ];
        });
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'disconnected' ||
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          setRemotePeers((prev) => prev.filter((p) => p.userId !== peerUserId));
        }
      };

      return pc;
    },
    [user, profile, sendSignal]
  );

  // Global Supabase Realtime signaling channel
  useEffect(() => {
    if (!supabase || !user || !profile) return;

    const channel = supabase.channel('bivideo-call-signaling', {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'signal' }, async ({ payload }) => {
        const sig = payload as CallSignalPayload;
        if (!sig || sig.fromUserId === user.id) return;

        const isForMe =
          sig.targetUserId === user.id ||
          (sig.participantIds && sig.participantIds.includes(user.id));

        if (!isForMe && sig.callId !== activeCallRef.current?.callId) return;

        if (sig.type === 'ring') {
          if (activeCallRef.current) return; // Meşgul
          setActiveCall({
            callId: sig.callId,
            mode: sig.mode,
            roomType: sig.roomType,
            roomId: sig.roomId,
            roomName: sig.roomName || `@${sig.fromUsername}`,
            status: 'ringing',
            callerName: sig.fromUsername,
            callerAvatarUrl: sig.fromAvatarUrl,
            targetUserIds: [sig.fromUserId],
          });
          triggerBrowserNotification(
            sig.mode === 'video' ? 'Gelen Görüntülü Arama' : 'Gelen Sesli Arama',
            `@${sig.fromUsername} seni arıyor`
          );
          return;
        }

        const current = activeCallRef.current;
        if (!current || sig.callId !== current.callId) return;

        if (sig.type === 'reject' && current.roomType === 'dm') {
          showToast(`@${sig.fromUsername} aramayı reddetti.`, 'info');
          cleanupCall();
          return;
        }

        if (sig.type === 'hangup') {
          if (current.roomType === 'dm') {
            showToast('Arama sonlandırıldı.', 'info');
            cleanupCall();
          } else {
            pcsRef.current.get(sig.fromUserId)?.close();
            pcsRef.current.delete(sig.fromUserId);
            setRemotePeers((prev) => prev.filter((p) => p.userId !== sig.fromUserId));
          }
          return;
        }

        if (sig.type === 'accept') {
          setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
          const pc = getOrCreatePeer(sig.fromUserId, sig.fromUsername, current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignal({
            callId: current.callId,
            mode: current.mode,
            roomType: current.roomType,
            roomId: current.roomId,
            roomName: current.roomName,
            fromUserId: user.id,
            fromUsername: profile.username,
            fromAvatarUrl: profile.avatar_url,
            targetUserId: sig.fromUserId,
            type: 'offer',
            sdp: pc.localDescription?.toJSON(),
          });
          return;
        }

        if (sig.type === 'offer' && sig.sdp) {
          setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
          const pc = getOrCreatePeer(sig.fromUserId, sig.fromUsername, current);
          await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignal({
            callId: current.callId,
            mode: current.mode,
            roomType: current.roomType,
            roomId: current.roomId,
            roomName: current.roomName,
            fromUserId: user.id,
            fromUsername: profile.username,
            fromAvatarUrl: profile.avatar_url,
            targetUserId: sig.fromUserId,
            type: 'answer',
            sdp: pc.localDescription?.toJSON(),
          });
          return;
        }

        if (sig.type === 'answer' && sig.sdp) {
          const pc = pcsRef.current.get(sig.fromUserId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          }
          return;
        }

        if (sig.type === 'ice' && sig.candidate) {
          const pc = pcsRef.current.get(sig.fromUserId);
          if (pc) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
            } catch {
              // Ignore late ICE candidates
            }
          }
        }
      })
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
      channelRef.current = null;
    };
  }, [user, profile, cleanupCall, getOrCreatePeer, sendSignal, showToast, triggerBrowserNotification]);

  const startCall: CallContextValue['startCall'] = useCallback(
    async ({ mode, roomType, roomId, roomName, targetUserIds }) => {
      if (!user || !profile) return;
      if (activeCallRef.current) {
        showToast('Zaten aktif bir aramadasınız.', 'info');
        return;
      }

      const stream = await acquireMedia(mode);
      if (!stream) return;

      const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const callObj: ActiveCallState = {
        callId,
        mode,
        roomType,
        roomId,
        roomName,
        status: 'calling',
        callerName: profile.username,
        callerAvatarUrl: profile.avatar_url,
        targetUserIds,
      };
      setActiveCall(callObj);

      await sendSignal({
        callId,
        mode,
        roomType,
        roomId,
        roomName,
        fromUserId: user.id,
        fromUsername: profile.username,
        fromAvatarUrl: profile.avatar_url,
        participantIds: targetUserIds,
        type: 'ring',
      });

      dispatchOneSignalEvent({
        accessToken: session?.access_token,
        targetUserIds,
        title: mode === 'video' ? '📹 Gelen Görüntülü Arama' : '📞 Gelen Sesli Arama',
        message:
          roomType === 'group'
            ? `@${profile.username} seni "${roomName}" grup aramasına davet ediyor`
            : `@${profile.username} seni arıyor`,
      });
    },
    [user, profile, session?.access_token, acquireMedia, sendSignal, showToast]
  );

  const acceptIncomingCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || !user || !profile) return;

    const stream = await acquireMedia(current.mode);
    if (!stream) {
      cleanupCall();
      return;
    }

    setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));

    await sendSignal({
      callId: current.callId,
      mode: current.mode,
      roomType: current.roomType,
      roomId: current.roomId,
      roomName: current.roomName,
      fromUserId: user.id,
      fromUsername: profile.username,
      fromAvatarUrl: profile.avatar_url,
      targetUserId: current.targetUserIds[0],
      participantIds: current.targetUserIds,
      type: 'accept',
    });
  }, [user, profile, acquireMedia, cleanupCall, sendSignal]);

  const rejectIncomingCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current && user && profile) {
      sendSignal({
        callId: current.callId,
        mode: current.mode,
        roomType: current.roomType,
        roomId: current.roomId,
        fromUserId: user.id,
        fromUsername: profile.username,
        fromAvatarUrl: profile.avatar_url,
        targetUserId: current.targetUserIds[0],
        type: 'reject',
      });
    }
    cleanupCall();
  }, [user, profile, sendSignal, cleanupCall]);

  const endCall = useCallback(() => {
    const current = activeCallRef.current;
    if (current && user && profile) {
      sendSignal({
        callId: current.callId,
        mode: current.mode,
        roomType: current.roomType,
        roomId: current.roomId,
        fromUserId: user.id,
        fromUsername: profile.username,
        fromAvatarUrl: profile.avatar_url,
        participantIds: current.targetUserIds,
        type: 'hangup',
      });
    }
    cleanupCall();
  }, [user, profile, sendSignal, cleanupCall]);

  const toggleMic = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !micMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  }, [micMuted]);

  const toggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !cameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  }, [cameraOff]);

  return (
    <CallContext.Provider
      value={{
        activeCall,
        localStream,
        remotePeers,
        micMuted,
        cameraOff,
        startCall,
        acceptIncomingCall,
        rejectIncomingCall,
        endCall,
        toggleMic,
        toggleCamera,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCallManager() {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCallManager yalnızca CallProvider içinde kullanılabilir.');
  }
  return ctx;
}
