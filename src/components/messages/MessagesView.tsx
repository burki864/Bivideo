import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import type { Conversation, Message, Profile } from '../../types/database';
import { formatMessageTimeTr, formatRelativeTimeTr } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../ui/Toast';

interface MessagesViewProps {
  initialTargetUserId?: string | null;
  onClearInitialTarget?: () => void;
  onProfileClick: (userId: string) => void;
}

export function MessagesView({
  initialTargetUserId,
  onClearInitialTarget,
  onProfileClick,
}: MessagesViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConvos, setLoadingConvos] = useState(true);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);

  // Yeni sohbet kullanıcı arama
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  const loadConversations = useCallback(async () => {
    if (!supabase || !user) return;
    const { data: convoRows } = await supabase
      .from('conversations')
      .select('*')
      .or(`user_one_id.eq.${user.id},user_two_id.eq.${user.id}`)
      .order('last_message_at', { ascending: false });

    const list = (convoRows || []) as Conversation[];
    if (list.length === 0) {
      setConversations([]);
      setLoadingConvos(false);
      return;
    }

    const otherIds = Array.from(
      new Set(list.map((c) => (c.user_one_id === user.id ? c.user_two_id : c.user_one_id)))
    );
    const convoIds = list.map((c) => c.id);

    const [{ data: profilesData }, { data: recentMsgs }] = await Promise.all([
      supabase.from('profiles').select('*').in('id', otherIds),
      supabase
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

    const enriched: Conversation[] = list.map((c) => {
      const otherId = c.user_one_id === user.id ? c.user_two_id : c.user_one_id;
      return {
        ...c,
        other_user: profileMap.get(otherId),
        last_message: lastMsgMap.get(c.id) || null,
        unread_count: unreadMap.get(c.id) || 0,
      };
    });

    setConversations(enriched);
    setLoadingConvos(false);
  }, [user]);

  const startOrOpenConversation = useCallback(
    async (otherUserId: string) => {
      if (!supabase || !user || otherUserId === user.id) return;
      const [u1, u2] = [user.id, otherUserId].sort();

      const { data: existing } = await supabase
        .from('conversations')
        .select('*')
        .eq('user_one_id', u1)
        .eq('user_two_id', u2)
        .maybeSingle();

      if (existing) {
        await loadConversations();
        setActiveConvoId(existing.id);
        setSearchQuery('');
        return;
      }

      const { data: created, error } = await supabase
        .from('conversations')
        .insert({ user_one_id: u1, user_two_id: u2 })
        .select('*')
        .single();

      if (error) {
        showToast('Sohbet başlatılamadı.', 'error');
        return;
      }

      await loadConversations();
      setActiveConvoId(created.id);
      setSearchQuery('');
    },
    [user, loadConversations, showToast]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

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

    setSearching(true);
    const timer = window.setTimeout(async () => {
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .neq('id', user.id)
        .or(`username.ilike.%${trimmed}%,full_name.ilike.%${trimmed}%`)
        .limit(8);
      setSearchResults((data || []) as Profile[]);
      setSearching(false);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [searchQuery, user]);

  // Aktif sohbet mesajlarını yükle ve okundu işaretle
  const loadMessages = useCallback(
    async (convoId: string) => {
      if (!supabase || !user) return;
      setLoadingMessages(true);
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', convoId)
        .order('created_at', { ascending: true });

      const rows = (data || []) as Message[];
      setMessages(rows);
      setLoadingMessages(false);
      scrollToBottom();

      // Okunmamış gelen mesajları okundu olarak güncelle
      const hasUnread = rows.some((m) => m.receiver_id === user.id && !m.is_read);
      if (hasUnread) {
        await supabase
          .from('messages')
          .update({ is_read: true, read_at: new Date().toISOString() })
          .eq('conversation_id', convoId)
          .eq('receiver_id', user.id)
          .eq('is_read', false);

        setConversations((prev) =>
          prev.map((c) => (c.id === convoId ? { ...c, unread_count: 0 } : c))
        );
      }
    },
    [user]
  );

  useEffect(() => {
    if (activeConvoId) {
      loadMessages(activeConvoId);
    } else {
      setMessages([]);
    }
  }, [activeConvoId, loadMessages]);

  // Supabase Realtime: Yeni mesajlar, okundu bilgisi & çevrimiçi durumu
  useEffect(() => {
    if (!supabase || !user) return;

    const channel = supabase
      .channel(`dm-realtime-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        async (payload) => {
          const newMsg = payload.new as Message;
          if (newMsg.sender_id !== user.id && newMsg.receiver_id !== user.id) return;

          if (newMsg.conversation_id === activeConvoId) {
            setMessages((prev) =>
              prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
            );
            scrollToBottom();

            if (newMsg.receiver_id === user.id && !newMsg.is_read) {
              await supabase!
                .from('messages')
                .update({ is_read: true, read_at: new Date().toISOString() })
                .eq('id', newMsg.id);
            }
          }

          loadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const updated = payload.new as Message;
          if (updated.conversation_id === activeConvoId) {
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? updated : m))
            );
          }
          loadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const updatedProfile = payload.new as Profile;
          setConversations((prev) =>
            prev.map((c) =>
              c.other_user?.id === updatedProfile.id
                ? { ...c, other_user: updatedProfile }
                : c
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [user, activeConvoId, loadConversations]);

  const activeConvo = conversations.find((c) => c.id === activeConvoId) || null;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !activeConvo?.other_user) return;
    const trimmed = messageText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setMessageText('');

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: activeConvo.id,
        sender_id: user.id,
        receiver_id: activeConvo.other_user.id,
        content: trimmed,
      })
      .select('*')
      .single();

    if (error) {
      showToast('Mesaj gönderilemedi.', 'error');
      setMessageText(trimmed);
    } else if (data) {
      setMessages((prev) =>
        prev.some((m) => m.id === data.id) ? prev : [...prev, data as Message]
      );
      scrollToBottom();
      loadConversations();
    }
    setSending(false);
  };

  return (
    <div className="max-w-5xl mx-auto h-[calc(100vh-8rem)] md:h-[calc(100vh-2rem)] md:py-4 px-0 sm:px-4">
      <div className="h-full md:rounded-2xl border-y md:border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/70 overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Sol Sütun: Sohbet Listesi ve Kullanıcı Arama */}
        <div
          className={`md:col-span-5 lg:col-span-4 border-r border-zinc-200 dark:border-white/[0.08] flex flex-col h-full ${
            activeConvoId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">Mesajlar</h2>
              <MessageSquarePlus className="w-5 h-5 text-zinc-400" />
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
          </div>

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
                        <p className="text-sm font-semibold truncate">@{person.username}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {person.full_name || 'Sohbet başlat'}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : loadingConvos ? (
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
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Henüz mesajın yok
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Yukarıdaki arama kutusundan bir kullanıcı arayıp anında sohbet başlatabilirsin.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                {conversations.map((convo) => {
                  const isActive = convo.id === activeConvoId;
                  const unread = convo.unread_count || 0;
                  return (
                    <button
                      key={convo.id}
                      type="button"
                      onClick={() => setActiveConvoId(convo.id)}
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
                          <span className="text-sm font-semibold truncate">
                            @{convo.other_user?.username || 'kullanici'}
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
                            {convo.last_message
                              ? (convo.last_message.sender_id === user?.id ? 'Sen: ' : '') +
                                convo.last_message.content
                              : 'Sohbet başlatıldı'}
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
            )}
          </div>
        </div>

        {/* Sağ Sütun: Aktif Sohbet Penceresi */}
        <div
          className={`md:col-span-7 lg:col-span-8 flex flex-col h-full ${
            !activeConvoId ? 'hidden md:flex' : 'flex'
          }`}
        >
          {!activeConvo ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
                <MessageSquarePlus className="w-7 h-7" />
              </div>
              <h3 className="font-display font-semibold text-base">Mesajlarını Seç</h3>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-xs">
                Soldaki listeden bir konuşma seç veya yeni bir kullanıcı arayarak sohbete başla.
              </p>
            </div>
          ) : (
            <>
              {/* Sohbet Üst Bilgisi */}
              <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setActiveConvoId(null)}
                  aria-label="Sohbet listesine dön"
                  className="md:hidden min-w-[40px] min-h-[40px] -ml-2 flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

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
                    <p className="text-sm font-semibold group-hover:underline truncate">
                      @{activeConvo.other_user?.username || 'kullanici'}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {activeConvo.other_user?.is_online
                        ? 'Çevrimiçi'
                        : activeConvo.other_user?.last_seen
                        ? `Son görülme: ${formatRelativeTimeTr(activeConvo.other_user.last_seen)}`
                        : 'Çevrimdışı'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Mesaj Akışı */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-zinc-50/60 dark:bg-zinc-950/40">
                {loadingMessages ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="text-center py-12 text-xs text-zinc-500 dark:text-zinc-400">
                    İlk mesajı göndererek sohbeti başlat!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === user?.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] sm:max-w-[68%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
                            isMine
                              ? 'bg-rose-600 text-white rounded-br-md'
                              : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-white/[0.08] text-zinc-900 dark:text-zinc-100 rounded-bl-md'
                          }`}
                        >
                          <p>{msg.content}</p>
                          <div
                            className={`flex items-center justify-end gap-1 mt-1 text-[10px] font-mono tabular-nums ${
                              isMine ? 'text-rose-100/85' : 'text-zinc-400'
                            }`}
                          >
                            <span>{formatMessageTimeTr(msg.created_at)}</span>
                            {isMine &&
                              (msg.is_read ? (
                                <CheckCheck
                                  className="w-3.5 h-3.5 text-sky-200"
                                  aria-label="Görüldü"
                                />
                              ) : (
                                <Check className="w-3.5 h-3.5" aria-label="İletildi" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Mesaj Gönderme Alanı */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-zinc-900/90 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  maxLength={2000}
                  placeholder="Bir mesaj yaz..."
                  className="flex-1 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
                <button
                  type="submit"
                  disabled={!messageText.trim() || sending}
                  aria-label="Mesaj gönder"
                  className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
