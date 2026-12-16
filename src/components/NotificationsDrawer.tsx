import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AtSign,
  Bell,
  Check,
  CheckCheck,
  Heart,
  MessageCircle,
  MessageSquare,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import type { AppNotification, NotificationType, UserProfile } from '../types';
import { formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenProfile: (uid: string, username: string) => void;
  onOpenMessages: () => void;
}

const NOTIF_ICON: Record<NotificationType, typeof Bell> = {
  like: Heart,
  comment: MessageCircle,
  follow: UserPlus,
  follow_request: UserPlus,
  mention: AtSign,
  message: MessageSquare,
};

export function NotificationsDrawer({
  open,
  onClose,
  onOpenProfile,
  onOpenMessages,
}: NotificationsDrawerProps) {
  const {
    firebaseUser,
    incomingFollowRequests,
    notifications,
    unreadNotificationsCount,
    respondToFollowRequest,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    openAuthModal,
  } = useAuth();
  const [requesters, setRequesters] = useState<Record<string, UserProfile>>({});

  useEffect(() => {
    if (!open || incomingFollowRequests.length === 0) return;
    let cancelled = false;
    Promise.all(
      incomingFollowRequests.map((req) => getDoc(doc(db, 'users', req.followerId)))
    ).then((snaps) => {
      if (cancelled) return;
      const map: Record<string, UserProfile> = {};
      snaps.forEach((s) => {
        if (s.exists()) map[s.id] = s.data() as UserProfile;
      });
      setRequesters(map);
    });
    return () => {
      cancelled = true;
    };
  }, [open, incomingFollowRequests]);

  if (!open) return null;

  const handleNotificationClick = (n: AppNotification) => {
    if (!n.read) markNotificationRead(n.id);
    onClose();
    if (n.type === 'message') {
      onOpenMessages();
    } else {
      onOpenProfile(n.actorId, n.actorUsername);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end p-3 sm:p-5 bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#E8452E]" />
            <h2 id="notifications-title" className="font-display text-base font-bold">
              Notifications
            </h2>
            {unreadNotificationsCount > 0 && (
              <span className="text-xs font-mono-nums text-[#E8452E] dark:text-[#FF5A43] font-semibold">
                ({unreadNotificationsCount} new)
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[75vh] overflow-y-auto p-4 space-y-4">
          {!firebaseUser ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm font-medium">Sign in for activity updates</p>
              <p className="text-xs text-zinc-500">
                Likes, comments, follows, mentions, and new message alerts appear here in real time.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openAuthModal('Sign in to view notifications and follow requests.');
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#E8452E] text-white text-xs font-semibold"
              >
                Sign in
              </button>
            </div>
          ) : (
            <>
              {incomingFollowRequests.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-zinc-500">
                    Follow requests ({incomingFollowRequests.length})
                  </p>
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                    {incomingFollowRequests.map((req) => {
                      const user = requesters[req.followerId];
                      return (
                        <div key={req.id} className="flex items-center justify-between gap-2.5 p-3">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile(req.followerId, user?.username || '');
                            }}
                            className="flex items-center gap-2.5 min-w-0 text-left"
                          >
                            <Avatar
                              src={user?.avatarUrl}
                              name={user?.displayName || req.followerId}
                              size="xs"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {user?.displayName || 'Loop member'}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                @{user?.username || req.followerId.slice(0, 8)}
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => respondToFollowRequest(req, true)}
                              aria-label="Accept follow request"
                              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#E8452E] text-white inline-flex items-center justify-center"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => respondToFollowRequest(req, false)}
                              aria-label="Decline follow request"
                              className="min-w-[34px] min-h-[34px] rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 inline-flex items-center justify-center"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-500">
                  Recent activity ({notifications.length})
                </p>

                {notifications.length === 0 ? (
                  <div className="py-8 text-center space-y-1 border border-zinc-100 dark:border-zinc-800 rounded-xl">
                    <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                      All caught up
                    </p>
                    <p className="text-xs text-zinc-500">
                      Likes, comments, follows, mentions, and message alerts will show up here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                    {notifications.map((n) => {
                      const Icon = NOTIF_ICON[n.type] || Bell;
                      return (
                        <div
                          key={n.id}
                          className={`flex items-start justify-between gap-2.5 p-3 transition-colors ${
                            !n.read ? 'bg-[#E8452E]/5' : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className="flex items-start gap-2.5 min-w-0 text-left flex-1"
                          >
                            <div className="relative shrink-0">
                              <Avatar
                                src={n.actorAvatarUrl}
                                name={n.actorDisplayName}
                                size="sm"
                              />
                              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 inline-flex items-center justify-center">
                                <Icon className="w-2.5 h-2.5" />
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-xs leading-snug">
                                <span className="font-semibold">@{n.actorUsername}</span>{' '}
                                <span className="text-zinc-600 dark:text-zinc-300">
                                  {n.message}
                                </span>
                              </p>
                              <p className="text-[11px] text-zinc-400 mt-0.5">
                                {formatRelativeTime(n.createdAt)}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {!n.read && (
                              <span
                                className="w-2 h-2 rounded-full bg-[#E8452E]"
                                aria-label="Unread"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => deleteNotification(n.id)}
                              aria-label="Dismiss notification"
                              className="min-w-[30px] min-h-[30px] rounded-lg text-zinc-400 hover:text-red-500 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
