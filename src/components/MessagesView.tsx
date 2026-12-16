import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { Chat, ChatMessage, UserProfile } from '../types';
import { formatRelativeTime, toMillis } from '../utils/format';
import { Avatar } from './Avatar';

interface MessagesViewProps {
  initialTargetUser?: UserProfile | null;
  onClearInitialTarget?: () => void;
  onOpenProfile: (uid: string, username: string) => void;
}

export function MessagesView({
  initialTargetUser,
  onClearInitialTarget,
  onOpenProfile,
}: MessagesViewProps) {
  const {
    authReady,
    firebaseUser,
    profile,
    blockedIds,
    openAuthModal,
    sendNotification,
  } = useAuth();

  const [chats, setChats] = useState<Chat[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [userDirectory, setUserDirectory] = useState<Record<string, UserProfile>>({});
  const [composerText, setComposerText] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [showMediaUrl, setShowMediaUrl] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // New chat modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [selectedPeers, setSelectedPeers] = useState<UserProfile[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [creatingChat, setCreatingChat] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Subscribe to user's chats in real time
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setChats([]);
      setLoadingChats(false);
      return;
    }

    setLoadingChats(true);
    const uid = firebaseUser.uid;
    const q = query(
      collection(db, 'chats'),
      where('participantIds', 'array-contains', uid),
      limit(40)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Chat[] = [];
        snap.forEach((d) => list.push({ ...(d.data() as Omit<Chat, 'id'>), id: d.id }));
        list.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        setChats(list);
        setLoadingChats(false);
      },
      (err) => {
        setLoadingChats(false);
        handleFirestoreError(err, OperationType.LIST, 'chats');
      }
    );

    return unsub;
  }, [authReady, firebaseUser]);

  // Load real users directory for participant resolution & new-chat picker
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    getDocs(query(collection(db, 'users'), limit(40)))
      .then((snap) => {
        const map: Record<string, UserProfile> = {};
        snap.forEach((d) => {
          const u = d.data() as UserProfile;
          map[u.uid] = u;
        });
        setUserDirectory((prev) => ({ ...prev, ...map }));
      })
      .catch(() => {});
  }, [authReady, firebaseUser]);

  // Resolve any missing chat participant profiles
  useEffect(() => {
    if (!firebaseUser || chats.length === 0) return;
    const missing = new Set<string>();
    chats.forEach((c) => {
      c.participantIds.forEach((pid) => {
        if (pid !== firebaseUser.uid && !userDirectory[pid]) missing.add(pid);
      });
    });
    if (missing.size === 0) return;

    Promise.all(
      Array.from(missing)
        .slice(0, 15)
        .map((uid) => getDoc(doc(db, 'users', uid)).catch(() => null))
    ).then((snaps) => {
      const additions: Record<string, UserProfile> = {};
      snaps.forEach((s) => {
        if (s && s.exists()) {
          const u = s.data() as UserProfile;
          additions[u.uid] = u;
        }
      });
      if (Object.keys(additions).length > 0) {
        setUserDirectory((prev) => ({ ...prev, ...additions }));
      }
    });
  }, [chats, firebaseUser, userDirectory]);

  // Handle direct "Message" navigation from a user's profile
  useEffect(() => {
    if (!initialTargetUser || !firebaseUser || !profile) return;
    if (initialTargetUser.uid === firebaseUser.uid || initialTargetUser.isSample) {
      onClearInitialTarget?.();
      return;
    }

    const existingDm = chats.find(
      (c) =>
        !c.isGroup &&
        c.participantIds.length === 2 &&
        c.participantIds.includes(initialTargetUser.uid)
    );
    if (existingDm) {
      setActiveChatId(existingDm.id);
      onClearInitialTarget?.();
      return;
    }

    const createDirectThread = async () => {
      try {
        const chatRef = doc(collection(db, 'chats'));
        await writeBatch(db)
          .set(chatRef, {
            createdBy: firebaseUser.uid,
            isGroup: false,
            title: '',
            participantIds: [firebaseUser.uid, initialTargetUser.uid],
            lastMessageText: '',
            lastSenderId: '',
            updatedAt: serverTimestamp(),
          })
          .commit();
        setUserDirectory((prev) => ({
          ...prev,
          [initialTargetUser.uid]: initialTargetUser,
        }));
        setActiveChatId(chatRef.id);
      } finally {
        onClearInitialTarget?.();
      }
    };
    createDirectThread();
  }, [initialTargetUser, firebaseUser, profile, chats, onClearInitialTarget]);

  // Subscribe to messages for activeChatId + mark read receipts
  useEffect(() => {
    if (!activeChatId || !firebaseUser) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ChatMessage[] = [];
        const unreadToMark: string[] = [];
        snap.forEach((d) => {
          const msg = { ...(d.data() as Omit<ChatMessage, 'id'>), id: d.id };
          list.push(msg);
          if (
            msg.senderId !== firebaseUser.uid &&
            Array.isArray(msg.readBy) &&
            !msg.readBy.includes(firebaseUser.uid)
          ) {
            unreadToMark.push(d.id);
          }
        });
        setMessages(list);
        setLoadingMessages(false);

        if (unreadToMark.length > 0) {
          unreadToMark.slice(0, 20).forEach((msgId) => {
            updateDoc(doc(db, 'chats', activeChatId, 'messages', msgId), {
              readBy: arrayUnion(firebaseUser.uid),
            }).catch(() => {});
          });
        }
      },
      (err) => {
        setLoadingMessages(false);
        handleFirestoreError(err, OperationType.LIST, `chats/${activeChatId}/messages`);
      }
    );

    return unsub;
  }, [activeChatId, firebaseUser]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const visibleChats = useMemo(
    () =>
      chats.filter((c) => {
        if (c.isGroup) return true;
        const otherId = c.participantIds.find((id) => id !== firebaseUser?.uid);
        return !otherId || !blockedIds.has(otherId);
      }),
    [chats, firebaseUser?.uid, blockedIds]
  );

  const selectableUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return Object.values(userDirectory).filter((u) => {
      if (u.uid === firebaseUser?.uid || blockedIds.has(u.uid)) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
      );
    });
  }, [userDirectory, userSearch, firebaseUser?.uid, blockedIds]);

  const getChatDisplayInfo = (chat: Chat) => {
    if (chat.isGroup) {
      return {
        title: chat.title || `Group (${chat.participantIds.length})`,
        subtitle: `${chat.participantIds.length} members`,
        avatarUrl: '',
        peer: null as UserProfile | null,
      };
    }
    const peerId = chat.participantIds.find((id) => id !== firebaseUser?.uid) || '';
    const peer = userDirectory[peerId] ?? null;
    return {
      title: peer?.displayName || 'Loop member',
      subtitle: peer ? `@${peer.username}` : 'Direct message',
      avatarUrl: peer?.avatarUrl || '',
      peer,
    };
  };

  const handleCreateChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || selectedPeers.length === 0 || creatingChat) return;

    const isGroup = selectedPeers.length > 1 || Boolean(groupTitle.trim());
    if (!isGroup && selectedPeers.length === 1) {
      const existing = chats.find(
        (c) =>
          !c.isGroup &&
          c.participantIds.length === 2 &&
          c.participantIds.includes(selectedPeers[0].uid)
      );
      if (existing) {
        setActiveChatId(existing.id);
        setNewChatOpen(false);
        setSelectedPeers([]);
        setGroupTitle('');
        return;
      }
    }

    setCreatingChat(true);
    try {
      const participantIds = Array.from(
        new Set([firebaseUser.uid, ...selectedPeers.map((u) => u.uid)])
      ).slice(0, 25);
      const chatRef = doc(collection(db, 'chats'));
      await writeBatch(db)
        .set(chatRef, {
          createdBy: firebaseUser.uid,
          isGroup,
          title: isGroup
            ? (groupTitle.trim() || selectedPeers.map((p) => p.displayName).join(', ')).slice(
                0,
                80
              )
            : '',
          participantIds,
          lastMessageText: '',
          lastSenderId: '',
          updatedAt: serverTimestamp(),
        })
        .commit();

      setActiveChatId(chatRef.id);
      setNewChatOpen(false);
      setSelectedPeers([]);
      setGroupTitle('');
      setUserSearch('');
    } finally {
      setCreatingChat(false);
    }
  };

  const handleSelectMediaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSendError(null);
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setSendError('Only image or video attachments are supported.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setSendError('Chat attachments must be under 25 MB.');
      return;
    }
    setMediaFile(file);
    setMediaPreviewUrl(URL.createObjectURL(file));
    setMediaType(file.type.startsWith('video/') ? 'video' : 'image');
    setMediaUrlInput('');
    setShowMediaUrl(false);
    e.target.value = '';
  };

  const handleAttachMediaUrl = () => {
    const clean = mediaUrlInput.trim();
    if (!clean) return;
    const isVid = /\.(mp4|webm|mov|m4v)$/i.test(clean);
    setMediaFile(null);
    setMediaPreviewUrl(clean);
    setMediaType(isVid ? 'video' : 'image');
    setShowMediaUrl(false);
  };

  const clearAttachment = () => {
    setMediaFile(null);
    setMediaPreviewUrl('');
    setMediaType('none');
    setMediaUrlInput('');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !activeChat || sending) return;
    const cleanText = composerText.trim().slice(0, 2000);
    if (!cleanText && !mediaPreviewUrl) return;

    setSending(true);
    setSendError(null);
    try {
      let finalMediaUrl = mediaPreviewUrl;
      let finalMediaType = mediaType;

      if (mediaFile) {
        try {
          const safeName = mediaFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const storageRef = ref(
            storage,
            `chats/${activeChat.id}/${firebaseUser.uid}/${Date.now()}_${safeName}`
          );
          await uploadBytes(storageRef, mediaFile, { contentType: mediaFile.type });
          finalMediaUrl = await getDownloadURL(storageRef);
        } catch {
          setSendError(
            'Could not upload attachment to Firebase Storage. You can send text or paste an image/video URL instead.'
          );
          setSending(false);
          return;
        }
      }

      if (!finalMediaUrl) finalMediaType = 'none';

      const msgRef = doc(collection(db, 'chats', activeChat.id, 'messages'));
      const now = serverTimestamp();
      const summary =
        cleanText || (finalMediaType === 'video' ? 'Sent a video' : 'Sent a photo');

      const batch = writeBatch(db);
      batch.set(msgRef, {
        chatId: activeChat.id,
        senderId: firebaseUser.uid,
        senderUsername: profile.username,
        senderDisplayName: profile.displayName,
        senderAvatarUrl: profile.avatarUrl || '',
        text: cleanText,
        mediaUrl: finalMediaUrl.slice(0, 1500),
        mediaType: finalMediaType,
        readBy: [firebaseUser.uid],
        createdAt: now,
      });
      batch.update(doc(db, 'chats', activeChat.id), {
        lastMessageText: summary.slice(0, 200),
        lastSenderId: firebaseUser.uid,
        updatedAt: now,
      });
      await batch.commit();

      activeChat.participantIds
        .filter((pid) => pid !== firebaseUser.uid)
        .forEach((recipientId) => {
          sendNotification({
            recipientId,
            type: 'message',
            targetId: activeChat.id,
            message: `${activeChat.isGroup ? `[${activeChat.title || 'Group'}] ` : ''}${summary.slice(0, 120)}`,
          });
        });

      setComposerText('');
      clearAttachment();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  if (!firebaseUser || !profile) {
    return (
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] flex items-center justify-center">
          <MessageSquarePlus className="w-7 h-7" />
        </div>
        <div className="space-y-1.5 max-w-sm mx-auto">
          <h1 className="font-display text-xl font-bold">Direct &amp; group Messages</h1>
          <p className="text-sm text-zinc-500">
            Sign in to start real-time 1-to-1 and group chats with media attachments and read receipts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to send and receive messages on Loop.')}
          className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold"
        >
          Sign in to chat
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[70vh] max-h-[80vh]">
      {/* Left Thread List */}
      <aside
        className={`md:col-span-5 lg:col-span-4 border-r border-zinc-200/80 dark:border-zinc-800/80 flex flex-col min-h-0 ${
          activeChat ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="px-4 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
          <h1 className="font-display text-base font-bold">Messages</h1>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="min-h-[38px] px-3 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95"
          >
            <MessageSquarePlus className="w-4 h-4" />
            New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
          {loadingChats ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading conversations...
            </div>
          ) : visibleChats.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="font-display text-sm font-bold">No conversations yet</p>
              <p className="text-xs text-zinc-500">
                Start a direct message or group chat with creators on Loop.
              </p>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="min-h-[40px] px-4 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
              >
                Start a chat
              </button>
            </div>
          ) : (
            visibleChats.map((chat) => {
              const info = getChatDisplayInfo(chat);
              const selected = chat.id === activeChatId;
              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => setActiveChatId(chat.id)}
                  className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-[#E8452E]/10'
                      : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/60'
                  }`}
                >
                  {chat.isGroup ? (
                    <span className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5 text-zinc-600 dark:text-zinc-300" />
                    </span>
                  ) : (
                    <Avatar src={info.avatarUrl} name={info.title} size="md" />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate">{info.title}</p>
                      <span className="text-[10px] text-zinc-400 shrink-0">
                        {formatRelativeTime(chat.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">
                      {chat.lastMessageText || info.subtitle}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Active Conversation */}
      <section
        className={`md:col-span-7 lg:col-span-8 flex flex-col min-h-0 ${
          activeChat ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activeChat ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
              <MessageSquarePlus className="w-6 h-6" />
            </div>
            <p className="font-display text-base font-bold">Select a conversation</p>
            <p className="text-xs text-zinc-500 max-w-xs">
              Pick an existing thread or start a new 1-to-1 or group chat.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            {(() => {
              const info = getChatDisplayInfo(activeChat);
              return (
                <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setActiveChatId(null)}
                      aria-label="Back to chats"
                      className="md:hidden min-w-[38px] min-h-[38px] rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    {activeChat.isGroup ? (
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-full bg-zinc-200 dark:bg-zinc-800 inline-flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{info.title}</p>
                          <p className="text-[11px] text-zinc-500">{info.subtitle}</p>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          info.peer && onOpenProfile(info.peer.uid, info.peer.username)
                        }
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <Avatar src={info.avatarUrl} name={info.title} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">{info.title}</p>
                          <p className="text-[11px] text-zinc-500 truncate">{info.subtitle}</p>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/50 dark:bg-[#0F0F12]">
              {loadingMessages ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading messages...
                </div>
              ) : messages.length === 0 ? (
                <p className="py-12 text-center text-xs text-zinc-500">
                  Say hello to start this conversation.
                </p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderId === firebaseUser.uid;
                  const readByOthers = (msg.readBy || []).filter(
                    (id) => id !== msg.senderId
                  );
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      {!isMine && activeChat.isGroup && (
                        <span className="text-[10px] text-zinc-500 mb-0.5 px-1">
                          {msg.senderDisplayName} (@{msg.senderUsername})
                        </span>
                      )}

                      <div
                        className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 space-y-2 ${
                          isMine
                            ? 'bg-[#E8452E] dark:bg-[#FF5A43] text-white'
                            : 'bg-white dark:bg-[#18181C] border border-zinc-200/80 dark:border-zinc-800 text-zinc-950 dark:text-zinc-50'
                        }`}
                      >
                        {msg.mediaUrl && msg.mediaType === 'image' && (
                          <img
                            src={msg.mediaUrl}
                            alt="Chat attachment"
                            referrerPolicy="no-referrer"
                            className="rounded-xl max-h-60 w-full object-cover"
                          />
                        )}
                        {msg.mediaUrl && msg.mediaType === 'video' && (
                          <video
                            src={msg.mediaUrl}
                            controls
                            playsInline
                            className="rounded-xl max-h-60 w-full bg-black"
                          />
                        )}
                        {msg.text && (
                          <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                            {msg.text}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 mt-1 px-1 text-[10px] text-zinc-400">
                        <span>{formatRelativeTime(msg.createdAt)}</span>
                        {isMine && (
                          <span
                            className="inline-flex items-center gap-0.5"
                            title={readByOthers.length > 0 ? 'Read' : 'Sent'}
                          >
                            {readByOthers.length > 0 ? (
                              <>
                                <CheckCheck className="w-3.5 h-3.5 text-[#E8452E] dark:text-[#FF5A43]" />
                                <span>
                                  {activeChat.isGroup
                                    ? `Read by ${readByOthers.length}`
                                    : 'Read'}
                                </span>
                              </>
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-[#141417] space-y-2"
            >
              {sendError && (
                <p className="text-xs text-red-600 dark:text-red-400 px-1">{sendError}</p>
              )}

              {mediaPreviewUrl && (
                <div className="relative inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 p-1.5 bg-zinc-50 dark:bg-zinc-900">
                  {mediaType === 'video' ? (
                    <video src={mediaPreviewUrl} className="w-16 h-12 rounded-lg object-cover" />
                  ) : (
                    <img
                      src={mediaPreviewUrl}
                      alt="Attachment preview"
                      className="w-16 h-12 rounded-lg object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={clearAttachment}
                    aria-label="Remove attachment"
                    className="min-w-[28px] min-h-[28px] rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 inline-flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {showMediaUrl && (
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={mediaUrlInput}
                    onChange={(e) => setMediaUrlInput(e.target.value)}
                    placeholder="Paste image or .mp4 URL..."
                    className="flex-1 min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAttachMediaUrl}
                    className="min-h-[38px] px-3 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
                  >
                    Attach
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleSelectMediaFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach photo or video"
                  className="min-w-[42px] min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center shrink-0"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMediaUrl((s) => !s)}
                  className="min-h-[42px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                >
                  URL
                </button>

                <input
                  type="text"
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  maxLength={2000}
                  placeholder="Write a message..."
                  aria-label="Message text"
                  className="flex-1 min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
                />
                <button
                  type="submit"
                  disabled={sending || (!composerText.trim() && !mediaPreviewUrl)}
                  aria-label="Send message"
                  className="min-w-[44px] min-h-[42px] px-3.5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white inline-flex items-center justify-center disabled:opacity-40"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      {/* New Chat / Group Modal */}
      {newChatOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Start new chat"
        >
          <form
            onSubmit={handleCreateChat}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 space-y-4 shadow-2xl max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">
                New direct or group chat
              </h2>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                aria-label="Close new chat dialog"
                className="min-w-[40px] min-h-[40px] rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedPeers.length > 1 && (
              <input
                type="text"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                maxLength={80}
                placeholder="Group chat name (optional)"
                className="w-full min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
              />
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search creators by @username or name..."
                className="w-full min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-9 pr-3 text-sm"
              />
            </div>

            {selectedPeers.length > 0 && (
              <p className="text-xs text-zinc-500">
                Selected ({selectedPeers.length}):{' '}
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {selectedPeers.map((u) => `@${u.username}`).join(', ')}
                </span>
              </p>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl max-h-60">
              {selectableUsers.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-500">
                  No matching registered accounts found yet. Ask a friend to sign in on Loop to message them.
                </p>
              ) : (
                selectableUsers.map((u) => {
                  const chosen = selectedPeers.some((p) => p.uid === u.uid);
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() =>
                        setSelectedPeers((prev) =>
                          chosen
                            ? prev.filter((p) => p.uid !== u.uid)
                            : [...prev, u].slice(0, 24)
                        )
                      }
                      className="w-full p-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{u.displayName}</p>
                          <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 ${
                          chosen
                            ? 'bg-[#E8452E] text-white'
                            : 'border border-zinc-300 dark:border-zinc-700'
                        }`}
                      >
                        {chosen && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="submit"
              disabled={selectedPeers.length === 0 || creatingChat}
              className="w-full min-h-[44px] rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold disabled:opacity-40"
            >
              {creatingChat
                ? 'Creating chat...'
                : selectedPeers.length > 1
                ? 'Create group chat'
                : 'Start chat'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
