import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  ImagePlus,
  Info,
  Loader2,
  MessageSquarePlus,
  Phone,
  Search,
  Send,
  Swords,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { dispatchOneSignalEvent } from '../../lib/onesignal';
import { useAuth } from '../../hooks/useAuth';
import { useCallManager } from '../../hooks/useCallManager';
import type {
  Conversation,
  GroupChat,
  GroupMember,
  GroupMessage,
  MediaType,
  Message,
  MessageAgreement,
  MessageReaction,
  Profile,
  PvpInviteData,
} from '../../types/database';
import { formatRelativeTimeTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../ui/VerifiedBadge';
import { useToast } from '../ui/Toast';
import { NotesBar } from './NotesBar';
import { MessageBubble } from './MessageBubble';
import { CreateGroupModal } from './CreateGroupModal';
import { GroupInfoModal } from './GroupInfoModal';
import { PvpInviteModal } from '../games/PvpInviteModal';
import { PvpGameModal } from '../games/PvpGameModal';

interface MessagesViewProps {
  initialTargetUserId?: string | null;
  onClearInitialTarget?: () => void;
  onProfileClick: (userId: string) => void;
}

type ActiveRoom =
  | { type: 'dm'; id: string }
  | { type: 'group'; id: string };

export function MessagesView({
  initialTargetUserId,
  onClearInitialTarget,
  onProfileClick,
}: MessagesViewProps) {
  const { user, profile, session } = useAuth();
  const { showToast } = useToast();
  const { startCall } = useCallManager();

  const [listTab, setListTab] = useState<'dm' | 'groups'>('dm');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [activeRoom, setActiveRoom] = useState<ActiveRoom | null>(null);
  const [dmMessages, setDmMessages] = useState<Message[]>([]);
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [reactionsMap, setReactionsMap] = useState<Record<string, MessageReaction[]>>({});
  const [agreementsMap, setAgreementsMap] = useState<Record<string, MessageAgreement[]>>({});
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [messageText, setMessageText] = useState('');
  const [pendingMedia, setPendingMedia] = useState<{
    file: File;
    previewUrl: string;
    mediaType: MediaType;
  } | null>(null);
  const [sending, setSending] = useState(false);

  // Gerçek zamanlı yazıyor... göstergesi
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const typingCooldownRef = useRef<number>(0);

  // Yeni sohbet kullanıcı arama
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);

  // Modallar
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [pvpInviteOpen, setPvpInviteOpen] = useState(false);
  const [activePvpGame, setActivePvpGame] = useState<PvpInviteData | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  const loadConversationsAndGroups = useCallback(async () => {
    if (!supabase || !user) return;
    const client = supabase;

    // 1. DM Konuşmaları
    const { data: convoRows } = await client
      .from('conversations')
      .select('*')
      .or(`user_one_id.eq.${user.id},user_two_id.eq.${user.id}`)
      .order('last_message_at', { ascending: false });

    const list = (convoRows || []) as Conversation[];
    if (list.length > 0) {
      const otherIds = Array.from(
        new Set(list.map((c) => (c.user_one_id === user.id ? c.user_two_id : c.user_one_id)))
      );
      const convoIds = list.map((c) => c.id);

      const [{ data: profilesData }, { data: recentMsgs }] = await Promise.all([
        client.from('profiles').select('*').in('id', otherIds),
        client
          .from('messages')
          .select('*')
          .in('conversation_id', convoIds)
          .order('created_at', { ascending: false }),
      ]);

      const profileMap = new Map<string, Profile>();
      for (const p of (profilesData || []) as Profile[]) {
        profileMap.set(p.id, p);
      }

      const lastMsgMap = new Map<string, Message>();
      const unreadMap = new Map<string, number>();

      for (const m of (recentMsgs || []) as Message[]) {
        if (!lastMsgMap.has(m.conversation_id)) {
          lastMsgMap.set(m.conversation_id, m);
        }
        if (m.receiver_id === user.id && !m.is_read) {
          unreadMap.set(m.conversation_id, (unreadMap.get(m.conversation_id) || 0) + 1);
        }
      }

      setConversations(
        list.map((c) => {
          const otherId = c.user_one_id === user.id ? c.user_two_id : c.user_one_id;
          return {
            ...c,
            other_user: profileMap.get(otherId),
            last_message: lastMsgMap.get(c.id) || null,
            unread_count: unreadMap.get(c.id) || 0,
          };
        })
      );
    } else {
      setConversations([]);
    }

    // 2. Gruplar
    const { data: membershipRows } = await client
      .from('group_members')
      .select('group_id')
      .eq('user_id', user.id);

    const groupIds = (membershipRows || []).map((m: { group_id: string }) => m.group_id);
    if (groupIds.length > 0) {
      const [{ data: groupRows }, { data: allGroupMembers }, { data: recentGroupMsgs }] =
        await Promise.all([
          client
            .from('groups')
            .select('*')
            .in('id', groupIds)
            .order('last_message_at', { ascending: false }),
          client.from('group_members').select('*, profiles:user_id(*)').in('group_id', groupIds),
          client
            .from('group_messages')
            .select('*')
            .in('group_id', groupIds)
            .order('created_at', { ascending: false }),
        ]);

      const membersByGroup = new Map<string, GroupMember[]>();
      for (const gm of (allGroupMembers || []) as GroupMember[]) {
        const arr = membersByGroup.get(gm.group_id) || [];
        arr.push(gm);
        membersByGroup.set(gm.group_id, arr);
      }

      const lastGrpMsg = new Map<string, GroupMessage>();
      for (const gm of (recentGroupMsgs || []) as GroupMessage[]) {
        if (!lastGrpMsg.has(gm.group_id)) {
          lastGrpMsg.set(gm.group_id, gm);
        }
      }

      setGroups(
        ((groupRows || []) as GroupChat[]).map((g) => ({
          ...g,
          members: membersByGroup.get(g.id) || [],
          last_message: lastGrpMsg.get(g.id) || null,
        }))
      );
    } else {
      setGroups([]);
    }

    setLoadingList(false);
  }, [user]);

  const startOrOpenConversation = useCallback(
    async (otherUserId: string): Promise<string | null> => {
      if (!supabase || !user || otherUserId === user.id) return null;
      const client = supabase;
      const [u1, u2] = [user.id, otherUserId].sort();

      const { data: existing } = await client
        .from('conversations')
        .select('*')
        .eq('user_one_id', u1)
        .eq('user_two_id', u2)
        .maybeSingle();

      if (existing) {
        await loadConversationsAndGroups();
        setListTab('dm');
        setActiveRoom({ type: 'dm', id: existing.id });
        setSearchQuery('');
        return existing.id;
      }

      const { data: created, error } = await client
        .from('conversations')
        .insert({ user_one_id: u1, user_two_id: u2 })
        .select('*')
        .single();

      if (error || !created) {
        showToast('Sohbet başlatılamadı.', 'error');
        return null;
      }

      await loadConversationsAndGroups();
      setListTab('dm');
      setActiveRoom({ type: 'dm', id: created.id });
      setSearchQuery('');
      return created.id;
    },
    [user, loadConversationsAndGroups, showToast]
  );

  useEffect(() => {
    loadConversationsAndGroups();
  }, [loadConversationsAndGroups]);

  useEffect(() => {
    if (initialTargetUserId) {
      startOrOpenConversation(initialTargetUserId).then(() => {
        onClearInitialTarget?.();
      });
    }
  }, [initialTargetUserId, startOrOpenConversation, onClearInitialTarget]);

  // Kullanıcı arama
  useEffect(() => {
    const trimmed = searchQuery.trim().replace(/^@/, '');
    if (!supabase || !user || !trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const client = supabase;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const { data } = await client
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`)
        .limit(8);
      setSearchResults((data || []) as Profile[]);
      setSearching(false);
    }, 260);

    return () => window.clearTimeout(timer);
  }, [searchQuery, user]);

  // Tepkiler ve Haklılık Oylarını Yükle
  const loadReactionsAndAgreements = useCallback(
    async (roomType: 'dm' | 'group', messageIds: string[]) => {
      if (!supabase || messageIds.length === 0) {
        setReactionsMap({});
        setAgreementsMap({});
        return;
      }
      const client = supabase;
      const col = roomType === 'dm' ? 'message_id' : 'group_message_id';

      const [{ data: reactRows }, { data: agreeRows }] = await Promise.all([
        client.from('message_reactions').select('*').in(col, messageIds),
        client.from('message_agreements').select('*').in(col, messageIds),
      ]);

      const rMap: Record<string, MessageReaction[]> = {};
      for (const r of (reactRows || []) as MessageReaction[]) {
        const key = (roomType === 'dm' ? r.message_id : r.group_message_id) || '';
        if (!key) continue;
        if (!rMap[key]) rMap[key] = [];
        rMap[key].push(r);
      }

      const aMap: Record<string, MessageAgreement[]> = {};
      for (const a of (agreeRows || []) as MessageAgreement[]) {
        const key = (roomType === 'dm' ? a.message_id : a.group_message_id) || '';
        if (!key) continue;
        if (!aMap[key]) aMap[key] = [];
        aMap[key].push(a);
      }

      setReactionsMap(rMap);
      setAgreementsMap(aMap);
    },
    []
  );

  // Aktif Oda Mesajlarını Yükle
  const loadRoomMessages = useCallback(
    async (room: ActiveRoom) => {
      if (!supabase || !user) return;
      const client = supabase;
      setLoadingMessages(true);

      if (room.type === 'dm') {
        const { data } = await client
          .from('messages')
          .select('*')
          .eq('conversation_id', room.id)
          .order('created_at', { ascending: true });

        const rows = (data || []) as Message[];
        setDmMessages(rows);
        setGroupMessages([]);
        await loadReactionsAndAgreements('dm', rows.map((m) => m.id));
        setLoadingMessages(false);
        scrollToBottom();

        const hasUnread = rows.some((m) => m.receiver_id === user.id && !m.is_read);
        if (hasUnread) {
          await client
            .from('messages')
            .update({ is_read: true, read_at: new Date().toISOString() })
            .eq('conversation_id', room.id)
            .eq('receiver_id', user.id)
            .eq('is_read', false);

          setConversations((prev) =>
            prev.map((c) => (c.id === room.id ? { ...c, unread_count: 0 } : c))
          );
        }
      } else {
        const [{ data: msgRows }, { data: memberRows }] = await Promise.all([
          client
            .from('group_messages')
            .select('*, sender:sender_id(*)')
            .eq('group_id', room.id)
            .order('created_at', { ascending: true }),
          client
            .from('group_members')
            .select('*, profiles:user_id(*)')
            .eq('group_id', room.id),
        ]);

        const rows = (msgRows || []) as GroupMessage[];
        setGroupMessages(rows);
        setGroupMembers((memberRows || []) as GroupMember[]);
        setDmMessages([]);
        await loadReactionsAndAgreements('group', rows.map((m) => m.id));
        setLoadingMessages(false);
        scrollToBottom();
      }
    },
    [user, loadReactionsAndAgreements]
  );

  useEffect(() => {
    setTypingUsers({});
    if (activeRoom) {
      loadRoomMessages(activeRoom);
    } else {
      setDmMessages([]);
      setGroupMessages([]);
    }
  }, [activeRoom, loadRoomMessages]);

  // Gerçek Zamanlı Yazıyor... (Typing) Kanalı
  useEffect(() => {
    if (!supabase || !user || !activeRoom) return;
    const client = supabase;
    const channelName = `typing-${activeRoom.type}-${activeRoom.id}`;
    const channel = client.channel(channelName, {
      config: { broadcast: { self: false } },
    });
    typingChannelRef.current = channel;

    const timers = new Map<string, number>();

    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const p = payload as { userId: string; username: string; isTyping: boolean };
        if (!p || p.userId === user.id) return;

        const existingTimer = timers.get(p.userId);
        if (existingTimer) window.clearTimeout(existingTimer);

        if (!p.isTyping) {
          setTypingUsers((prev) => {
            const copy = { ...prev };
            delete copy[p.userId];
            return copy;
          });
          return;
        }

        setTypingUsers((prev) => ({ ...prev, [p.userId]: p.username }));
        const t = window.setTimeout(() => {
          setTypingUsers((prev) => {
            const copy = { ...prev };
            delete copy[p.userId];
            return copy;
          });
        }, 3200);
        timers.set(p.userId, t);
      })
      .subscribe();

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      client.removeChannel(channel);
      typingChannelRef.current = null;
    };
  }, [user, activeRoom]);

  const emitTyping = (isTyping: boolean) => {
    if (!typingChannelRef.current || !user || !profile) return;
    const now = Date.now();
    if (isTyping && now - typingCooldownRef.current < 1400) return;
    typingCooldownRef.current = now;

    typingChannelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: user.id, username: profile.username, isTyping },
    });
  };

  // Gerçek Zamanlı Mesajlar, Tepkiler & Haklılık Oyları
  useEffect(() => {
    if (!supabase || !user) return;
    const client = supabase;

    const channel = client
      .channel(`messages-global-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        async (payload) => {
          const newMsg = payload.new as Message;
          if (newMsg.sender_id !== user.id && newMsg.receiver_id !== user.id) return;

          if (activeRoom?.type === 'dm' && newMsg.conversation_id === activeRoom.id) {
            setDmMessages((prev) =>
              prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
            );
            scrollToBottom();
            if (newMsg.receiver_id === user.id && !newMsg.is_read) {
              await client
                .from('messages')
                .update({ is_read: true, read_at: new Date().toISOString() })
                .eq('id', newMsg.id);
            }
          }
          loadConversationsAndGroups();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const updated = payload.new as Message;
          if (activeRoom?.type === 'dm' && updated.conversation_id === activeRoom.id) {
            setDmMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
          loadConversationsAndGroups();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_messages' },
        async (payload) => {
          const gm = payload.new as GroupMessage;
          if (activeRoom?.type === 'group' && gm.group_id === activeRoom.id) {
            const { data: fullRow } = await client
              .from('group_messages')
              .select('*, sender:sender_id(*)')
              .eq('id', gm.id)
              .maybeSingle();
            const enriched = (fullRow as GroupMessage) || gm;
            setGroupMessages((prev) =>
              prev.some((m) => m.id === enriched.id) ? prev : [...prev, enriched]
            );
            scrollToBottom();
          }
          loadConversationsAndGroups();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        () => {
          if (!activeRoom) return;
          const ids =
            activeRoom.type === 'dm'
              ? dmMessages.map((m) => m.id)
              : groupMessages.map((m) => m.id);
          loadReactionsAndAgreements(activeRoom.type, ids);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_agreements' },
        () => {
          if (!activeRoom) return;
          const ids =
            activeRoom.type === 'dm'
              ? dmMessages.map((m) => m.id)
              : groupMessages.map((m) => m.id);
          loadReactionsAndAgreements(activeRoom.type, ids);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const updatedProfile = payload.new as Profile;
          setConversations((prev) =>
            prev.map((c) =>
              c.other_user?.id === updatedProfile.id ? { ...c, other_user: updatedProfile } : c
            )
          );
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [
    user,
    activeRoom,
    dmMessages,
    groupMessages,
    loadConversationsAndGroups,
    loadReactionsAndAgreements,
  ]);

  const activeConvo =
    activeRoom?.type === 'dm'
      ? conversations.find((c) => c.id === activeRoom.id) || null
      : null;

  const activeGroup =
    activeRoom?.type === 'group'
      ? groups.find((g) => g.id === activeRoom.id) || null
      : null;

  const handleSelectMediaFile = (file: File | undefined) => {
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      showToast('Yalnızca fotoğraf veya video seçebilirsiniz.', 'error');
      return;
    }
    if (file.size > 60 * 1024 * 1024) {
      showToast('Dosya boyutu en fazla 60 MB olabilir.', 'error');
      return;
    }
    if (pendingMedia) URL.revokeObjectURL(pendingMedia.previewUrl);
    setPendingMedia({
      file,
      previewUrl: URL.createObjectURL(file),
      mediaType: isVideo ? 'video' : 'image',
    });
  };

  const clearPendingMedia = () => {
    if (pendingMedia) URL.revokeObjectURL(pendingMedia.previewUrl);
    setPendingMedia(null);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !activeRoom || sending) return;
    const trimmed = messageText.trim();
    if (!trimmed && !pendingMedia) return;

    const client = supabase;
    setSending(true);
    emitTyping(false);

    let mediaUrl: string | null = null;
    let mediaType: MediaType | null = null;

    if (pendingMedia) {
      const ext = pendingMedia.file.name.split('.').pop() || (pendingMedia.mediaType === 'video' ? 'mp4' : 'jpg');
      const path = `${user.id}/chat-${Date.now()}.${ext}`;
      const { error: upErr } = await client.storage
        .from('chat-media')
        .upload(path, pendingMedia.file, {
          contentType: pendingMedia.file.type,
        });

      if (upErr) {
        showToast('Medya yüklenemedi. Lütfen Storage kovalarını kontrol edin.', 'error');
        setSending(false);
        return;
      }

      const { data: urlData } = client.storage.from('chat-media').getPublicUrl(path);
      mediaUrl = urlData.publicUrl;
      mediaType = pendingMedia.mediaType;
    }

    if (activeRoom.type === 'dm' && activeConvo?.other_user) {
      const { data, error } = await client
        .from('messages')
        .insert({
          conversation_id: activeConvo.id,
          sender_id: user.id,
          receiver_id: activeConvo.other_user.id,
          content: trimmed,
          media_url: mediaUrl,
          media_type: mediaType,
        })
        .select('*')
        .single();

      if (error) {
        showToast('Mesaj gönderilemedi.', 'error');
      } else if (data) {
        setMessageText('');
        clearPendingMedia();
        setDmMessages((prev) =>
          prev.some((m) => m.id === data.id) ? prev : [...prev, data as Message]
        );
        scrollToBottom();
        loadConversationsAndGroups();

        dispatchOneSignalEvent({
          accessToken: session?.access_token,
          targetUserIds: [activeConvo.other_user.id],
          title: `@${profile?.username || 'Birisi'} sana mesaj gönderdi`,
          message:
            trimmed ||
            (mediaType === 'video' ? '🎥 Yeni bir video gönderdi' : '📷 Yeni bir fotoğraf gönderdi'),
        });
      }
    } else if (activeRoom.type === 'group' && activeGroup) {
      const { data, error } = await client
        .from('group_messages')
        .insert({
          group_id: activeGroup.id,
          sender_id: user.id,
          content: trimmed,
          media_url: mediaUrl,
          media_type: mediaType,
        })
        .select('*, sender:sender_id(*)')
        .single();

      if (error) {
        showToast('Grup mesajı gönderilemedi.', 'error');
      } else if (data) {
        setMessageText('');
        clearPendingMedia();
        setGroupMessages((prev) =>
          prev.some((m) => m.id === data.id) ? prev : [...prev, data as GroupMessage]
        );
        scrollToBottom();
        loadConversationsAndGroups();

        const recipientIds = groupMembers
          .map((m) => m.user_id)
          .filter((id) => id !== user.id);
        dispatchOneSignalEvent({
          accessToken: session?.access_token,
          targetUserIds: recipientIds,
          title: `${activeGroup.name} · @${profile?.username || 'üye'}`,
          message:
            trimmed ||
            (mediaType === 'video' ? '🎥 Gruba video gönderdi' : '📷 Gruba fotoğraf gönderdi'),
        });
      }
    }

    setSending(false);
  };

  // Emoji tepkisi ekle/kaldır
  const handleToggleEmoji = async (messageId: string, emoji: string) => {
    if (!supabase || !user || !activeRoom) return;
    const client = supabase;
    const existingList = reactionsMap[messageId] || [];
    const mine = existingList.find((r) => r.user_id === user.id && r.emoji === emoji);

    if (mine) {
      await client.from('message_reactions').delete().eq('id', mine.id);
      setReactionsMap((prev) => ({
        ...prev,
        [messageId]: (prev[messageId] || []).filter((r) => r.id !== mine.id),
      }));
    } else {
      const payload = {
        message_id: activeRoom.type === 'dm' ? messageId : null,
        group_message_id: activeRoom.type === 'group' ? messageId : null,
        user_id: user.id,
        emoji,
      };
      const { data } = await client
        .from('message_reactions')
        .insert(payload)
        .select('*')
        .single();
      if (data) {
        setReactionsMap((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] || []), data as MessageReaction],
        }));
      }
    }
  };

  // "Hak Veriyorum" simgesi toggle
  const handleToggleAgree = async (messageId: string) => {
    if (!supabase || !user || !activeRoom) return;
    const client = supabase;
    const existingList = agreementsMap[messageId] || [];
    const mine = existingList.find((a) => a.user_id === user.id);

    if (mine) {
      const nextAgreed = !mine.agreed;
      if (!nextAgreed && mine.justification_score == null) {
        await client.from('message_agreements').delete().eq('id', mine.id);
        setAgreementsMap((prev) => ({
          ...prev,
          [messageId]: (prev[messageId] || []).filter((a) => a.id !== mine.id),
        }));
      } else {
        const { data } = await client
          .from('message_agreements')
          .update({ agreed: nextAgreed, updated_at: new Date().toISOString() })
          .eq('id', mine.id)
          .select('*')
          .single();
        if (data) {
          setAgreementsMap((prev) => ({
            ...prev,
            [messageId]: (prev[messageId] || []).map((a) =>
              a.id === mine.id ? (data as MessageAgreement) : a
            ),
          }));
        }
      }
    } else {
      const payload = {
        message_id: activeRoom.type === 'dm' ? messageId : null,
        group_message_id: activeRoom.type === 'group' ? messageId : null,
        user_id: user.id,
        agreed: true,
      };
      const { data } = await client
        .from('message_agreements')
        .insert(payload)
        .select('*')
        .single();
      if (data) {
        setAgreementsMap((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] || []), data as MessageAgreement],
        }));
      }
    }
  };

  // "Haklılık Oranı" (%25 / %50 / %75 / %100)
  const handleSetJustificationScore = async (messageId: string, score: number) => {
    if (!supabase || !user || !activeRoom) return;
    const client = supabase;
    const existingList = agreementsMap[messageId] || [];
    const mine = existingList.find((a) => a.user_id === user.id);

    if (mine) {
      const { data } = await client
        .from('message_agreements')
        .update({ justification_score: score, updated_at: new Date().toISOString() })
        .eq('id', mine.id)
        .select('*')
        .single();
      if (data) {
        setAgreementsMap((prev) => ({
          ...prev,
          [messageId]: (prev[messageId] || []).map((a) =>
            a.id === mine.id ? (data as MessageAgreement) : a
          ),
        }));
      }
    } else {
      const payload = {
        message_id: activeRoom.type === 'dm' ? messageId : null,
        group_message_id: activeRoom.type === 'group' ? messageId : null,
        user_id: user.id,
        agreed: score >= 50,
        justification_score: score,
      };
      const { data } = await client
        .from('message_agreements')
        .insert(payload)
        .select('*')
        .single();
      if (data) {
        setAgreementsMap((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] || []), data as MessageAgreement],
        }));
      }
    }
  };

  // Not'a DM ile yanıt
  const handleStartDmWithNote = async (targetUserId: string, replyContent: string) => {
    if (!supabase || !user) return;
    const convoId = await startOrOpenConversation(targetUserId);
    if (!convoId) return;
    const { data } = await supabase
      .from('messages')
      .insert({
        conversation_id: convoId,
        sender_id: user.id,
        receiver_id: targetUserId,
        content: replyContent,
      })
      .select('*')
      .single();

    if (data) {
      setDmMessages((prev) =>
        prev.some((m) => m.id === data.id) ? prev : [...prev, data as Message]
      );
      scrollToBottom();
      loadConversationsAndGroups();
      showToast('Not yanıtın DM olarak gönderildi.', 'success');
    }
  };

  // PvP Oyun Daveti Gönder (DM veya Grup)
  const handleSendPvpInvite = async (invite: PvpInviteData) => {
    if (!supabase || !user || !activeRoom) return;
    const client = supabase;
    const readableText = `⚔️ ${invite.gameTitle} · ${invite.modeLabel} PvP Daveti`;
    const encodedFallback = `[BIVIDEO_PVP]:${JSON.stringify(invite)}`;

    if (activeRoom.type === 'dm' && activeConvo?.other_user) {
      let result = await client
        .from('messages')
        .insert({
          conversation_id: activeConvo.id,
          sender_id: user.id,
          receiver_id: activeConvo.other_user.id,
          content: readableText,
          pvp_data: invite,
        })
        .select('*')
        .single();

      if (result.error) {
        result = await client
          .from('messages')
          .insert({
            conversation_id: activeConvo.id,
            sender_id: user.id,
            receiver_id: activeConvo.other_user.id,
            content: encodedFallback,
          })
          .select('*')
          .single();
      }

      if (result.error || !result.data) {
        showToast('PvP daveti gönderilemedi.', 'error');
        return;
      }

      const savedMsg = { ...(result.data as Message), pvp_data: invite };
      setDmMessages((prev) =>
        prev.some((m) => m.id === savedMsg.id) ? prev : [...prev, savedMsg]
      );
      scrollToBottom();
      loadConversationsAndGroups();
      showToast(`${invite.gameTitle} PvP daveti gönderildi!`, 'success');

      dispatchOneSignalEvent({
        accessToken: session?.access_token,
        targetUserIds: [activeConvo.other_user.id],
        title: `⚔️ @${profile?.username || 'Birisi'} PvP daveti gönderdi`,
        message: `${invite.gameTitle} (${invite.modeLabel}) oynamak için davet etti!`,
      });
    } else if (activeRoom.type === 'group' && activeGroup) {
      let result = await client
        .from('group_messages')
        .insert({
          group_id: activeGroup.id,
          sender_id: user.id,
          content: readableText,
          pvp_data: invite,
        })
        .select('*, sender:sender_id(*)')
        .single();

      if (result.error) {
        result = await client
          .from('group_messages')
          .insert({
            group_id: activeGroup.id,
            sender_id: user.id,
            content: encodedFallback,
          })
          .select('*, sender:sender_id(*)')
          .single();
      }

      if (result.error || !result.data) {
        showToast('Grup PvP daveti gönderilemedi.', 'error');
        return;
      }

      const savedMsg = { ...(result.data as GroupMessage), pvp_data: invite };
      setGroupMessages((prev) =>
        prev.some((m) => m.id === savedMsg.id) ? prev : [...prev, savedMsg]
      );
      scrollToBottom();
      loadConversationsAndGroups();
      showToast(`${invite.gameTitle} (${invite.modeLabel}) daveti gruba atıldı!`, 'success');

      const recipientIds = groupMembers
        .map((m) => m.user_id)
        .filter((id) => id !== user.id);
      dispatchOneSignalEvent({
        accessToken: session?.access_token,
        targetUserIds: recipientIds,
        title: `⚔️ ${activeGroup.name} · PvP Daveti`,
        message: `@${profile?.username || 'Üye'} ${invite.gameTitle} (${invite.modeLabel}) başlattı!`,
      });
    }
  };

  const typingNames = Object.values(typingUsers);

  return (
    <div className="max-w-5xl mx-auto h-[calc(100vh-8rem)] md:h-[calc(100vh-2rem)] md:py-4 px-0 sm:px-4">
      <div className="h-full md:rounded-2xl border-y md:border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Sol Sütun: Notlar + Sohbet/Grup Listesi */}
        <div
          className={`md:col-span-5 lg:col-span-4 border-r border-zinc-200 dark:border-white/[0.08] flex flex-col h-full ${
            activeRoom ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Üst Başlık ve Yeni Grup Butonu */}
          <div className="p-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg">Mesajlar</h2>
              <button
                type="button"
                onClick={() => setCreateGroupOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-medium transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Grup Kur</span>
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Sohbet başlatmak için kullanıcı ara..."
                className="w-full pl-10 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />
            </div>

            {/* DM / Gruplar Sekme Geçişi */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
              <button
                type="button"
                onClick={() => setListTab('dm')}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  listTab === 'dm'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Kişiler ({conversations.length})
              </button>
              <button
                type="button"
                onClick={() => setListTab('groups')}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  listTab === 'groups'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Gruplar ({groups.length})
              </button>
            </div>
          </div>

          {/* Instagram Tarzı 24 Saatlik Notlar Şeridi */}
          {!searchQuery.trim() && <NotesBar onStartDmWithNote={handleStartDmWithNote} />}

          {/* Liste Alanı */}
          <div className="flex-1 overflow-y-auto">
            {searchQuery.trim() ? (
              <div className="p-2 space-y-1">
                <p className="px-2 py-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Kullanıcı Sonuçları
                </p>
                {searching ? (
                  <div className="py-6 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                  </div>
                ) : searchResults.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-zinc-500 text-center">
                    Kullanıcı bulunamadı.
                  </p>
                ) : (
                  searchResults.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => startOrOpenConversation(person.id)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors text-left"
                    >
                      <Avatar
                        src={person.avatar_url}
                        username={person.username}
                        size="md"
                        isOnline={person.is_online}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate flex items-center gap-1">
                          <span className="truncate">@{person.username}</span>
                          <VerifiedBadge
                            userId={person.id}
                            verified={person.is_verified}
                            size="sm"
                          />
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {person.full_name || 'Sohbet başlat'}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : loadingList ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 animate-pulse">
                    <div className="w-11 h-11 rounded-full bg-zinc-200 dark:bg-zinc-800" />
                    <div className="flex-1 space-y-1.5">
                      <div className="w-28 h-3.5 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="w-40 h-2.5 rounded bg-zinc-200 dark:bg-zinc-800" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listTab === 'dm' ? (
              conversations.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Henüz mesajın yok
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Yukarıdan bir kullanıcı arayıp sohbet başlatabilirsin.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                  {conversations.map((convo) => {
                    const isActive = activeRoom?.type === 'dm' && activeRoom.id === convo.id;
                    const unread = convo.unread_count || 0;
                    const isPvpLast =
                      Boolean(convo.last_message?.pvp_data) ||
                      Boolean(convo.last_message?.content?.startsWith('[BIVIDEO_PVP]:'));
                    const previewText = convo.last_message
                      ? (convo.last_message.sender_id === user?.id ? 'Sen: ' : '') +
                        (isPvpLast
                          ? '⚔️ PvP Oyun Daveti'
                          : convo.last_message.content ||
                            (convo.last_message.media_type === 'video'
                              ? '🎥 Video gönderdi'
                              : '📷 Fotoğraf gönderdi'))
                      : 'Sohbet başlatıldı';
                    return (
                      <button
                        key={convo.id}
                        type="button"
                        onClick={() => setActiveRoom({ type: 'dm', id: convo.id })}
                        className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                          isActive
                            ? 'bg-rose-500/10'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <Avatar
                          src={convo.other_user?.avatar_url}
                          username={convo.other_user?.username}
                          size="md"
                          isOnline={convo.other_user?.is_online}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold truncate inline-flex items-center gap-1 min-w-0">
                              <span className="truncate">
                                @{convo.other_user?.username || 'kullanici'}
                              </span>
                              <VerifiedBadge
                                userId={convo.other_user?.id}
                                verified={convo.other_user?.is_verified}
                                size="sm"
                              />
                            </span>
                            {convo.last_message && (
                              <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                                {formatRelativeTimeTr(convo.last_message.created_at)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p
                              className={`text-xs truncate ${
                                unread > 0
                                  ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {previewText}
                            </p>
                            {unread > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white font-mono text-[11px] font-semibold flex items-center justify-center tabular-nums">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )
            ) : groups.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Henüz bir grubun yok
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  2 veya daha fazla kişiyle grup sohbeti oluşturup sesli/görüntülü konuşabilirsin.
                </p>
                <button
                  type="button"
                  onClick={() => setCreateGroupOpen(true)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
                >
                  İlk Grubu Kur
                </button>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                {groups.map((grp) => {
                  const isActive = activeRoom?.type === 'group' && activeRoom.id === grp.id;
                  const memberCount = grp.members?.length || 0;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setActiveRoom({ type: 'group', id: grp.id })}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                        isActive
                          ? 'bg-rose-500/10'
                          : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 font-display font-bold">
                        {grp.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold truncate">{grp.name}</span>
                          {grp.last_message && (
                            <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                              {formatRelativeTimeTr(grp.last_message.created_at)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {grp.last_message
                            ? grp.last_message.pvp_data ||
                              grp.last_message.content?.startsWith('[BIVIDEO_PVP]:')
                              ? '⚔️ PvP Oyun Daveti'
                              : grp.last_message.content ||
                                (grp.last_message.media_type === 'video'
                                  ? '🎥 Video gönderildi'
                                  : '📷 Fotoğraf gönderildi')
                            : `${memberCount} üye`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sağ Sütun: Aktif Sohbet / Grup Penceresi */}
        <div
          className={`md:col-span-7 lg:col-span-8 flex flex-col h-full ${
            !activeRoom ? 'hidden md:flex' : 'flex'
          }`}
        >
          {!activeConvo && !activeGroup ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
                <MessageSquarePlus className="w-7 h-7" />
              </div>
              <h3 className="font-display font-semibold text-base">Mesajlarını Seç</h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-xs">
                Soldaki listeden bir sohbet veya grup seç; görüntülü ara, video gönder, notlara yanıt ver.
              </p>
            </div>
          ) : (
            <>
              {/* Sohbet Üst Başlığı + Sesli/Görüntülü Arama */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08]">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveRoom(null)}
                    aria-label="Sohbet listesine dön"
                    className="md:hidden min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  {activeConvo ? (
                    <button
                      type="button"
                      onClick={() =>
                        activeConvo.other_user && onProfileClick(activeConvo.other_user.id)
                      }
                      className="flex items-center gap-3 min-w-0 text-left group"
                    >
                      <Avatar
                        src={activeConvo.other_user?.avatar_url}
                        username={activeConvo.other_user?.username}
                        size="sm"
                        isOnline={activeConvo.other_user?.is_online}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold group-hover:underline truncate flex items-center gap-1">
                          <span className="truncate">
                            @{activeConvo.other_user?.username || 'kullanici'}
                          </span>
                          <VerifiedBadge
                            userId={activeConvo.other_user?.id}
                            verified={activeConvo.other_user?.is_verified}
                            size="sm"
                          />
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {typingNames.length > 0
                            ? 'yazıyor...'
                            : activeConvo.other_user?.is_online
                            ? 'Çevrimiçi'
                            : activeConvo.other_user?.last_seen
                            ? `Son görülme: ${formatRelativeTimeTr(activeConvo.other_user.last_seen)}`
                            : 'Çevrimdışı'}
                        </p>
                      </div>
                    </button>
                  ) : activeGroup ? (
                    <button
                      type="button"
                      onClick={() => setGroupInfoOpen(true)}
                      className="flex items-center gap-3 min-w-0 text-left group"
                    >
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 text-xs font-bold">
                        {activeGroup.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold group-hover:underline truncate">
                          {activeGroup.name}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {typingNames.length > 0
                            ? `${typingNames.join(', ')} yazıyor...`
                            : `${groupMembers.length || activeGroup.members?.length || 0} üye · Yönetmek için dokun`}
                        </p>
                      </div>
                    </button>
                  ) : null}
                </div>

                {/* Arama & Grup Bilgisi Butonları */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Sesli Arama Başlat"
                    title="Sesli Arama"
                    onClick={() => {
                      if (activeConvo?.other_user) {
                        startCall({
                          mode: 'audio',
                          roomType: 'dm',
                          roomId: activeConvo.id,
                          roomName: `@${activeConvo.other_user.username}`,
                          targetUserIds: [activeConvo.other_user.id],
                        });
                      } else if (activeGroup) {
                        const targetIds = groupMembers
                          .map((m) => m.user_id)
                          .filter((id) => id !== user?.id);
                        startCall({
                          mode: 'audio',
                          roomType: 'group',
                          roomId: activeGroup.id,
                          roomName: activeGroup.name,
                          targetUserIds: targetIds,
                        });
                      }
                    }}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    aria-label="Görüntülü Arama Başlat"
                    title="Görüntülü Arama"
                    onClick={() => {
                      if (activeConvo?.other_user) {
                        startCall({
                          mode: 'video',
                          roomType: 'dm',
                          roomId: activeConvo.id,
                          roomName: `@${activeConvo.other_user.username}`,
                          targetUserIds: [activeConvo.other_user.id],
                        });
                      } else if (activeGroup) {
                        const targetIds = groupMembers
                          .map((m) => m.user_id)
                          .filter((id) => id !== user?.id);
                        startCall({
                          mode: 'video',
                          roomType: 'group',
                          roomId: activeGroup.id,
                          roomName: activeGroup.name,
                          targetUserIds: targetIds,
                        });
                      }
                    }}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <Video className="w-4 h-4" />
                  </button>

                  {activeGroup && (
                    <button
                      type="button"
                      aria-label="Grup bilgileri ve üyeler"
                      title="Grup Ayarları"
                      onClick={() => setGroupInfoOpen(true)}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mesaj Akışı */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/60 dark:bg-zinc-950/40">
                {loadingMessages ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
                  </div>
                ) : activeConvo ? (
                  dmMessages.length === 0 ? (
                    <div className="text-center py-12 text-xs text-zinc-500 dark:text-zinc-400">
                      İlk mesajı, videoyu veya bağlantıyı göndererek sohbeti başlat!
                    </div>
                  ) : (
                    dmMessages.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        id={msg.id}
                        isMine={msg.sender_id === user?.id}
                        senderId={msg.sender_id}
                        content={msg.content}
                        mediaUrl={msg.media_url}
                        mediaType={msg.media_type}
                        pvpData={msg.pvp_data}
                        createdAt={msg.created_at}
                        isRead={msg.is_read}
                        showReadReceipt={true}
                        reactions={reactionsMap[msg.id] || []}
                        agreements={agreementsMap[msg.id] || []}
                        currentUserId={user?.id || ''}
                        onToggleEmoji={(emoji) => handleToggleEmoji(msg.id, emoji)}
                        onToggleAgree={() => handleToggleAgree(msg.id)}
                        onSetJustificationScore={(score) =>
                          handleSetJustificationScore(msg.id, score)
                        }
                        onJoinPvp={setActivePvpGame}
                      />
                    ))
                  )
                ) : groupMessages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-zinc-500 dark:text-zinc-400">
                    Gruptaki ilk mesajı gönder!
                  </div>
                ) : (
                  groupMessages.map((gm) => (
                    <MessageBubble
                      key={gm.id}
                      id={gm.id}
                      isMine={gm.sender_id === user?.id}
                      senderId={gm.sender_id}
                      senderUsername={gm.sender?.username}
                      senderAvatarUrl={gm.sender?.avatar_url}
                      senderIsVerified={gm.sender?.is_verified}
                      showSenderHeader={true}
                      content={gm.content}
                      mediaUrl={gm.media_url}
                      mediaType={gm.media_type}
                      pvpData={gm.pvp_data}
                      createdAt={gm.created_at}
                      showReadReceipt={false}
                      reactions={reactionsMap[gm.id] || []}
                      agreements={agreementsMap[gm.id] || []}
                      currentUserId={user?.id || ''}
                      onToggleEmoji={(emoji) => handleToggleEmoji(gm.id, emoji)}
                      onToggleAgree={() => handleToggleAgree(gm.id)}
                      onSetJustificationScore={(score) =>
                        handleSetJustificationScore(gm.id, score)
                      }
                      onJoinPvp={setActivePvpGame}
                    />
                  ))
                )}

                {/* Canlı 3 Nokta Yazıyor Göstergesi */}
                {typingNames.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pl-1">
                    <span className="inline-flex items-center gap-1 px-3 py-2 rounded-2xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-white/10">
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:0ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span className="text-[11px]">
                      {activeRoom?.type === 'group'
                        ? `${typingNames.join(', ')} yazıyor...`
                        : 'yazıyor...'}
                    </span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Seçili Medya Önizlemesi (Doğrudan DM'den Video/Fotoğraf) */}
              {pendingMedia && (
                <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-zinc-950/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-black shrink-0 flex items-center justify-center">
                      {pendingMedia.mediaType === 'video' ? (
                        <video
                          src={pendingMedia.previewUrl}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={pendingMedia.previewUrl}
                          alt="Seçili medya"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate flex items-center gap-1.5">
                        {pendingMedia.mediaType === 'video' && (
                          <Film className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        )}
                        {pendingMedia.file.name}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {pendingMedia.mediaType === 'video' ? 'Video hazır' : 'Fotoğraf hazır'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearPendingMedia}
                    aria-label="Medyayı kaldır"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Mesaj Gönderme Alanı */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 flex items-center gap-2"
              >
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={(e) => {
                    handleSelectMediaFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  aria-label="Fotoğraf veya video ekle"
                  title="Video veya Fotoğraf Gönder"
                  className="min-w-[42px] min-h-[42px] rounded-xl border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center transition-colors shrink-0"
                >
                  <ImagePlus className="w-5 h-5" />
                </button>

                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => {
                    setMessageText(e.target.value);
                    emitTyping(e.target.value.trim().length > 0);
                  }}
                  maxLength={2000}
                  placeholder="Mesaj veya bağlantı yaz..."
                  className="min-w-0 flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
                <button
                  type="submit"
                  disabled={(!messageText.trim() && !pendingMedia) || sending}
                  aria-label="Mesaj gönder"
                  className="min-w-[42px] min-h-[42px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white flex items-center justify-center transition-colors shrink-0"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPvpInviteOpen(true)}
                  aria-label="PvP oyunu gönder"
                  title="PvP Oyunu Gönder"
                  className="min-h-[42px] px-3 rounded-xl bg-gradient-to-r from-violet-600 to-rose-600 hover:from-violet-500 hover:to-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm shadow-violet-500/20 transition-all active:scale-95"
                >
                  <Swords className="w-4 h-4 shrink-0" />
                  <span>PvP Gönder</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <CreateGroupModal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={async (groupId) => {
          await loadConversationsAndGroups();
          setListTab('groups');
          setActiveRoom({ type: 'group', id: groupId });
        }}
      />

      <GroupInfoModal
        group={groupInfoOpen ? activeGroup : null}
        onClose={() => setGroupInfoOpen(false)}
        onUpdated={() => {
          loadConversationsAndGroups();
          if (activeRoom?.type === 'group') {
            loadRoomMessages(activeRoom);
          }
        }}
        onLeftGroup={() => {
          setActiveRoom(null);
          loadConversationsAndGroups();
        }}
      />

      {activeRoom && (profile || user) && (
        <PvpInviteModal
          open={pvpInviteOpen}
          roomType={activeRoom.type}
          roomId={activeRoom.id}
          currentUser={
            profile || {
              id: user!.id,
              username: user!.email?.split('@')[0] || 'oyuncu',
              full_name: '',
              avatar_url: null,
              bio: '',
              is_online: true,
              is_private: false,
              theme_preference: 'dark',
              notifications_enabled: false,
              weather_effect: 'none',
              followers_count: 0,
              following_count: 0,
              posts_count: 0,
              last_seen: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
          }
          dmTargetUser={activeConvo?.other_user}
          groupMembers={
            groupMembers.length > 0 ? groupMembers : activeGroup?.members || []
          }
          onClose={() => setPvpInviteOpen(false)}
          onSendInvite={handleSendPvpInvite}
        />
      )}

      <PvpGameModal
        invite={activePvpGame}
        currentUserId={user?.id || ''}
        currentUsername={profile?.username || user?.email?.split('@')[0] || 'oyuncu'}
        onClose={() => setActivePvpGame(null)}
      />
    </div>
  );
}
