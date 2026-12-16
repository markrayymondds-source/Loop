import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../firebase';
import type {
  AppNotification,
  CloseFriend,
  FollowRecord,
  NotificationType,
  Playlist,
  Post,
  SafetyRelation,
  SafetySettings,
  UserProfile,
  VideoItem,
} from '../types';
import { isValidUsernameFormat, normalizeUsername, toMillis } from '../utils/format';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  needsProfileSetup: boolean;
  followingIds: Set<string>;
  pendingFollowIds: Set<string>;
  incomingFollowRequests: FollowRecord[];
  likedPostIds: Set<string>;
  likedVideoIds: Set<string>;
  savedPostIds: Set<string>;
  watchLaterIds: Set<string>;
  playlists: Playlist[];
  closeFriends: CloseFriend[];
  closeFriendIds: Set<string>;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  blockedUsers: SafetyRelation[];
  blockedIds: Set<string>;
  mutedUsers: SafetyRelation[];
  mutedIds: Set<string>;
  safetySettings: SafetySettings;
  isAdmin: boolean;
  authModalOpen: boolean;
  authPromptReason: string | null;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    username: string;
  }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  completeProfileSetup: (params: {
    username: string;
    displayName: string;
    bio: string;
    isPrivate: boolean;
  }) => Promise<void>;
  updateProfile: (params: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
    links: string[];
    isPrivate: boolean;
  }) => Promise<void>;
  toggleFollow: (targetUser: UserProfile) => Promise<void>;
  respondToFollowRequest: (request: FollowRecord, accept: boolean) => Promise<void>;
  toggleLikePost: (post: Post) => Promise<void>;
  toggleLikeVideo: (video: VideoItem) => Promise<void>;
  toggleSavePost: (post: Post) => Promise<void>;
  toggleWatchLater: (video: VideoItem) => Promise<void>;
  createPlaylist: (params: {
    title: string;
    description: string;
    isPublic: boolean;
    initialVideo?: VideoItem;
  }) => Promise<Playlist | null>;
  toggleVideoInPlaylist: (playlistId: string, video: VideoItem) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addCloseFriend: (friend: UserProfile) => Promise<void>;
  removeCloseFriend: (friendId: string) => Promise<void>;
  sendNotification: (params: {
    recipientId: string;
    type: NotificationType;
    targetId: string;
    message: string;
  }) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  toggleBlockUser: (targetUser: UserProfile | SafetyRelation) => Promise<void>;
  toggleMuteUser: (targetUser: UserProfile | SafetyRelation) => Promise<void>;
  updateSafetySettings: (params: {
    filteredKeywords: string[];
    hideFilteredComments: boolean;
  }) => Promise<void>;
  submitReport: (params: {
    targetType: 'post' | 'comment' | 'user' | 'video' | 'story';
    targetId: string;
    targetLabel: string;
    reason: string;
  }) => Promise<void>;
  incrementLocalPostCount: (delta: number) => void;
}

const DEFAULT_SAFETY_SETTINGS: SafetySettings = {
  ownerId: '',
  filteredKeywords: [],
  hideFilteredComments: true,
  updatedAt: 0,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);

  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(new Set());
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRecord[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [likedVideoIds, setLikedVideoIds] = useState<Set<string>>(new Set());
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [watchLaterIds, setWatchLaterIds] = useState<Set<string>>(new Set());
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [closeFriends, setCloseFriends] = useState<CloseFriend[]>([]);
  const [closeFriendIds, setCloseFriendIds] = useState<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<SafetyRelation[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [mutedUsers, setMutedUsers] = useState<SafetyRelation[]>([]);
  const [mutedIds, setMutedIds] = useState<Set<string>>(new Set());
  const [safetySettings, setSafetySettings] = useState<SafetySettings>(DEFAULT_SAFETY_SETTINGS);
  const [isAdmin, setIsAdmin] = useState(false);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setProfileChecked(true);
        setFollowingIds(new Set());
        setPendingFollowIds(new Set());
        setIncomingFollowRequests([]);
        setLikedPostIds(new Set());
        setLikedVideoIds(new Set());
        setSavedPostIds(new Set());
        setWatchLaterIds(new Set());
        setPlaylists([]);
        setCloseFriends([]);
        setCloseFriendIds(new Set());
        setNotifications([]);
        setBlockedUsers([]);
        setBlockedIds(new Set());
        setMutedUsers([]);
        setMutedIds(new Set());
        setSafetySettings(DEFAULT_SAFETY_SETTINGS);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      setProfileChecked(false);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Subscribe to current user's profile, follows, incoming requests, likes, and saves
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;

    const profileUnsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileChecked(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    );

    const outgoingFollowsQuery = query(
      collection(db, 'follows'),
      where('followerId', '==', uid),
      limit(100)
    );
    const outgoingUnsub = onSnapshot(
      outgoingFollowsQuery,
      (snap) => {
        const accepted = new Set<string>();
        const pending = new Set<string>();
        snap.forEach((d) => {
          const data = d.data() as FollowRecord;
          if (data.status === 'accepted') accepted.add(data.followingId);
          if (data.status === 'pending') pending.add(data.followingId);
        });
        setFollowingIds(accepted);
        setPendingFollowIds(pending);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'follows');
      }
    );

    const incomingReqQuery = query(
      collection(db, 'follows'),
      where('followingId', '==', uid),
      where('status', '==', 'pending'),
      limit(50)
    );
    const incomingUnsub = onSnapshot(
      incomingReqQuery,
      (snap) => {
        const list: FollowRecord[] = [];
        snap.forEach((d) => {
          list.push({ ...(d.data() as Omit<FollowRecord, 'id'>), id: d.id });
        });
        setIncomingFollowRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'follows');
      }
    );

    const likesQuery = query(
      collection(db, 'likes'),
      where('userId', '==', uid),
      limit(200)
    );
    const likesUnsub = onSnapshot(
      likesQuery,
      (snap) => {
        const postSet = new Set<string>();
        const videoSet = new Set<string>();
        snap.forEach((d) => {
          const data = d.data();
          if (data.targetType === 'post' && typeof data.targetId === 'string') {
            postSet.add(data.targetId);
          } else if (
            (data.targetType === 'short' || data.targetType === 'video') &&
            typeof data.targetId === 'string'
          ) {
            videoSet.add(data.targetId);
          }
        });
        setLikedPostIds(postSet);
        setLikedVideoIds(videoSet);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'likes');
      }
    );

    const savesQuery = query(collection(db, 'users', uid, 'saves'), limit(200));
    const savesUnsub = onSnapshot(
      savesQuery,
      (snap) => {
        const set = new Set<string>();
        snap.forEach((d) => set.add(d.id));
        setSavedPostIds(set);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/saves`);
      }
    );

    const cfQuery = query(collection(db, 'users', uid, 'closeFriends'), limit(100));
    const cfUnsub = onSnapshot(
      cfQuery,
      (snap) => {
        const list: CloseFriend[] = [];
        const ids = new Set<string>();
        snap.forEach((d) => {
          const item = d.data() as CloseFriend;
          list.push(item);
          ids.add(item.friendId);
        });
        setCloseFriends(list);
        setCloseFriendIds(ids);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/closeFriends`);
      }
    );

    const watchLaterQuery = query(collection(db, 'users', uid, 'watchLater'), limit(100));
    const watchLaterUnsub = onSnapshot(
      watchLaterQuery,
      (snap) => {
        const set = new Set<string>();
        snap.forEach((d) => set.add(d.id));
        setWatchLaterIds(set);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/watchLater`);
      }
    );

    const playlistsQuery = query(collection(db, 'users', uid, 'playlists'), limit(50));
    const playlistsUnsub = onSnapshot(
      playlistsQuery,
      (snap) => {
        const list: Playlist[] = [];
        snap.forEach((d) => list.push({ ...(d.data() as Omit<Playlist, 'id'>), id: d.id }));
        setPlaylists(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/playlists`);
      }
    );

    const notificationsQuery = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(60)
    );
    const notificationsUnsub = onSnapshot(
      notificationsQuery,
      (snap) => {
        const list: AppNotification[] = [];
        snap.forEach((d) =>
          list.push({ ...(d.data() as Omit<AppNotification, 'id'>), id: d.id })
        );
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setNotifications(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    );

    const blockedUnsub = onSnapshot(
      query(collection(db, 'users', uid, 'blocked'), limit(100)),
      (snap) => {
        const list: SafetyRelation[] = [];
        const ids = new Set<string>();
        snap.forEach((d) => {
          const item = d.data() as SafetyRelation;
          list.push(item);
          ids.add(item.targetId);
        });
        setBlockedUsers(list);
        setBlockedIds(ids);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/blocked`);
      }
    );

    const mutedUnsub = onSnapshot(
      query(collection(db, 'users', uid, 'muted'), limit(100)),
      (snap) => {
        const list: SafetyRelation[] = [];
        const ids = new Set<string>();
        snap.forEach((d) => {
          const item = d.data() as SafetyRelation;
          list.push(item);
          ids.add(item.targetId);
        });
        setMutedUsers(list);
        setMutedIds(ids);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/muted`);
      }
    );

    const safetyUnsub = onSnapshot(
      doc(db, 'users', uid, 'settings', 'safety'),
      (snap) => {
        if (snap.exists()) {
          setSafetySettings(snap.data() as SafetySettings);
        } else {
          setSafetySettings({ ...DEFAULT_SAFETY_SETTINGS, ownerId: uid });
        }
      },
      () => {
        setSafetySettings({ ...DEFAULT_SAFETY_SETTINGS, ownerId: uid });
      }
    );

    const isEmailAdmin =
      firebaseUser.email === 'sssekigye@gmail.com' && firebaseUser.emailVerified;
    if (isEmailAdmin) {
      setIsAdmin(true);
    } else {
      getDoc(doc(db, 'admins', uid))
        .then((snap) => setIsAdmin(snap.exists()))
        .catch(() => setIsAdmin(false));
    }

    return () => {
      profileUnsub();
      outgoingUnsub();
      incomingUnsub();
      likesUnsub();
      savesUnsub();
      cfUnsub();
      watchLaterUnsub();
      playlistsUnsub();
      notificationsUnsub();
      blockedUnsub();
      mutedUnsub();
      safetyUnsub();
    };
  }, [authReady, firebaseUser]);

  const openAuthModal = useCallback((reason?: string) => {
    setAuthPromptReason(reason ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthPromptReason(null);
  }, []);

  const checkUsernameAvailable = useCallback(async (raw: string): Promise<boolean> => {
    const clean = normalizeUsername(raw);
    if (!isValidUsernameFormat(clean)) return false;
    try {
      const snap = await getDoc(doc(db, 'usernames', clean));
      return !snap.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
    setAuthModalOpen(false);
    setAuthPromptReason(null);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
    setAuthModalOpen(false);
    setAuthPromptReason(null);
  }, []);

  const signUpWithEmail = useCallback(
    async ({
      email,
      password,
      displayName,
      username,
    }: {
      email: string;
      password: string;
      displayName: string;
      username: string;
    }) => {
      const cleanUsername = normalizeUsername(username);
      if (!isValidUsernameFormat(cleanUsername)) {
        throw new Error('Username must be 3–30 characters using lowercase letters, numbers, dots, or underscores.');
      }

      const available = await checkUsernameAvailable(cleanUsername);
      if (!available) {
        throw new Error('That username is already taken. Try another one.');
      }

      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const uid = cred.user.uid;

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        batch.set(doc(db, 'usernames', cleanUsername), {
          uid,
          username: cleanUsername,
          createdAt: now,
        });

        batch.set(doc(db, 'users', uid), {
          uid,
          username: cleanUsername,
          displayName: displayName.trim().slice(0, 60) || cleanUsername,
          bio: '',
          avatarUrl: cred.user.photoURL || '',
          links: [],
          isPrivate: false,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        batch.set(doc(db, 'users', uid, 'private', 'account'), {
          uid,
          email: (cred.user.email || email).trim(),
          updatedAt: now,
        });

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }

      sendEmailVerification(cred.user).catch(() => {
        // non-blocking verification email
      });

      setAuthModalOpen(false);
      setAuthPromptReason(null);
    },
    [checkUsernameAvailable]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const completeProfileSetup = useCallback(
    async ({
      username,
      displayName,
      bio,
      isPrivate,
    }: {
      username: string;
      displayName: string;
      bio: string;
      isPrivate: boolean;
    }) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const cleanUsername = normalizeUsername(username);
      if (!isValidUsernameFormat(cleanUsername)) {
        throw new Error('Username must be 3–30 characters (a-z, 0-9, ., _).');
      }
      const available = await checkUsernameAvailable(cleanUsername);
      if (!available) {
        throw new Error('That username is already taken.');
      }

      const uid = firebaseUser.uid;
      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        batch.set(doc(db, 'usernames', cleanUsername), {
          uid,
          username: cleanUsername,
          createdAt: now,
        });

        batch.set(doc(db, 'users', uid), {
          uid,
          username: cleanUsername,
          displayName: displayName.trim().slice(0, 60) || cleanUsername,
          bio: bio.trim().slice(0, 240),
          avatarUrl: firebaseUser.photoURL || '',
          links: [],
          isPrivate,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        batch.set(doc(db, 'users', uid, 'private', 'account'), {
          uid,
          email: firebaseUser.email || '',
          updatedAt: now,
        });

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      }
    },
    [firebaseUser, checkUsernameAvailable]
  );

  const updateProfile = useCallback(
    async ({
      displayName,
      username,
      bio,
      avatarUrl,
      links,
      isPrivate,
    }: {
      displayName: string;
      username: string;
      bio: string;
      avatarUrl: string;
      links: string[];
      isPrivate: boolean;
    }) => {
      if (!firebaseUser || !profile) throw new Error('Not signed in');
      const uid = firebaseUser.uid;
      const cleanUsername = normalizeUsername(username);
      if (!isValidUsernameFormat(cleanUsername)) {
        throw new Error('Username must be 3–30 characters (a-z, 0-9, ., _).');
      }

      const usernameChanged = cleanUsername !== profile.username;
      if (usernameChanged) {
        const available = await checkUsernameAvailable(cleanUsername);
        if (!available) {
          throw new Error('That username is already taken.');
        }
      }

      const cleanLinks = links
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 5);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        if (usernameChanged) {
          batch.delete(doc(db, 'usernames', profile.username));
          batch.set(doc(db, 'usernames', cleanUsername), {
            uid,
            username: cleanUsername,
            createdAt: now,
          });
        }

        batch.update(doc(db, 'users', uid), {
          username: cleanUsername,
          displayName: displayName.trim().slice(0, 60) || cleanUsername,
          bio: bio.trim().slice(0, 240),
          avatarUrl: avatarUrl.trim().slice(0, 1000),
          links: cleanLinks,
          isPrivate,
          updatedAt: now,
        });

        // Keep author metadata fresh on user's recent posts
        const myPostsSnap = await getDocs(
          query(collection(db, 'posts'), where('authorId', '==', uid), limit(20))
        );
        myPostsSnap.forEach((pDoc) => {
          batch.update(pDoc.ref, {
            authorUsername: cleanUsername,
            authorDisplayName: displayName.trim().slice(0, 60) || cleanUsername,
            authorAvatarUrl: avatarUrl.trim().slice(0, 1000),
            updatedAt: now,
          });
        });

        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [firebaseUser, profile, checkUsernameAvailable]
  );

  const sendNotification = useCallback(
    async ({
      recipientId,
      type,
      targetId,
      message,
    }: {
      recipientId: string;
      type: NotificationType;
      targetId: string;
      message: string;
    }) => {
      if (!firebaseUser || !profile) return;
      if (!recipientId || recipientId === firebaseUser.uid || recipientId.startsWith('sample_')) {
        return;
      }
      try {
        const notifRef = doc(collection(db, 'notifications'));
        await setDoc(notifRef, {
          recipientId,
          actorId: firebaseUser.uid,
          actorUsername: profile.username,
          actorDisplayName: profile.displayName,
          actorAvatarUrl: profile.avatarUrl || '',
          type,
          targetId: targetId.slice(0, 128),
          message: message.slice(0, 200),
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // non-blocking notification write
      }
    },
    [firebaseUser, profile]
  );

  const toggleFollow = useCallback(
    async (targetUser: UserProfile) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to follow creators and customize your Following feed.');
        return;
      }

      if (targetUser.isSample) {
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (next.has(targetUser.uid)) next.delete(targetUser.uid);
          else next.add(targetUser.uid);
          return next;
        });
        return;
      }

      if (targetUser.uid === firebaseUser.uid) return;
      const myUid = firebaseUser.uid;
      const followId = `${myUid}_${targetUser.uid}`;
      const followRef = doc(db, 'follows', followId);

      const isFollowing = followingIds.has(targetUser.uid);
      const isPending = pendingFollowIds.has(targetUser.uid);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();

        if (isFollowing) {
          batch.delete(followRef);
          batch.update(doc(db, 'users', myUid), {
            followingCount: increment(-1),
            updatedAt: now,
          });
          batch.update(doc(db, 'users', targetUser.uid), {
            followersCount: increment(-1),
            updatedAt: now,
          });
        } else if (isPending) {
          batch.delete(followRef);
        } else {
          const status = targetUser.isPrivate ? 'pending' : 'accepted';
          batch.set(followRef, {
            followerId: myUid,
            followingId: targetUser.uid,
            status,
            createdAt: now,
            updatedAt: now,
          });
          if (status === 'accepted') {
            batch.update(doc(db, 'users', myUid), {
              followingCount: increment(1),
              updatedAt: now,
            });
            batch.update(doc(db, 'users', targetUser.uid), {
              followersCount: increment(1),
              updatedAt: now,
            });
          }
        }
        await batch.commit();

        if (!isFollowing && !isPending) {
          const status = targetUser.isPrivate ? 'pending' : 'follow';
          sendNotification({
            recipientId: targetUser.uid,
            type: status === 'pending' ? 'follow_request' : 'follow',
            targetId: myUid,
            message:
              status === 'pending'
                ? 'requested to follow you'
                : 'started following you',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
      }
    },
    [firebaseUser, followingIds, pendingFollowIds, openAuthModal, sendNotification]
  );

  const respondToFollowRequest = useCallback(
    async (request: FollowRecord, accept: boolean) => {
      if (!firebaseUser || request.followingId !== firebaseUser.uid) return;
      const followRef = doc(db, 'follows', request.id);
      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        if (accept) {
          batch.update(followRef, {
            status: 'accepted',
            updatedAt: now,
          });
          batch.update(doc(db, 'users', request.followingId), {
            followersCount: increment(1),
            updatedAt: now,
          });
          batch.update(doc(db, 'users', request.followerId), {
            followingCount: increment(1),
            updatedAt: now,
          });
        } else {
          batch.delete(followRef);
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `follows/${request.id}`);
      }
    },
    [firebaseUser]
  );

  const toggleLikePost = useCallback(
    async (post: Post) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to like posts and save your favorites.');
        return;
      }

      if (post.isSample) {
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (next.has(post.id)) next.delete(post.id);
          else next.add(post.id);
          return next;
        });
        return;
      }

      const uid = firebaseUser.uid;
      const likeId = `${post.id}_${uid}`;
      const likeRef = doc(db, 'likes', likeId);
      const postRef = doc(db, 'posts', post.id);
      const alreadyLiked = likedPostIds.has(post.id);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        if (alreadyLiked) {
          batch.delete(likeRef);
          batch.update(postRef, {
            likesCount: increment(-1),
            updatedAt: now,
          });
        } else {
          batch.set(likeRef, {
            targetId: post.id,
            targetType: 'post',
            userId: uid,
            createdAt: now,
          });
          batch.update(postRef, {
            likesCount: increment(1),
            updatedAt: now,
          });
        }
        await batch.commit();
        if (!alreadyLiked) {
          sendNotification({
            recipientId: post.authorId,
            type: 'like',
            targetId: post.id,
            message: 'liked your post',
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `likes/${likeId}`);
      }
    },
    [firebaseUser, likedPostIds, openAuthModal, sendNotification]
  );

  const toggleSavePost = useCallback(
    async (post: Post) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to bookmark posts to your collection.');
        return;
      }

      if (post.isSample) {
        setSavedPostIds((prev) => {
          const next = new Set(prev);
          if (next.has(post.id)) next.delete(post.id);
          else next.add(post.id);
          return next;
        });
        return;
      }

      const uid = firebaseUser.uid;
      const saveRef = doc(db, 'users', uid, 'saves', post.id);
      const postRef = doc(db, 'posts', post.id);
      const alreadySaved = savedPostIds.has(post.id);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        if (alreadySaved) {
          batch.delete(saveRef);
          batch.update(postRef, {
            savesCount: increment(-1),
            updatedAt: now,
          });
        } else {
          batch.set(saveRef, {
            postId: post.id,
            userId: uid,
            createdAt: now,
          });
          batch.update(postRef, {
            savesCount: increment(1),
            updatedAt: now,
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/saves/${post.id}`);
      }
    },
    [firebaseUser, savedPostIds, openAuthModal]
  );

  const toggleLikeVideo = useCallback(
    async (video: VideoItem) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to like Shorts and save your favorites.');
        return;
      }

      if (video.isSample) {
        setLikedVideoIds((prev) => {
          const next = new Set(prev);
          if (next.has(video.id)) next.delete(video.id);
          else next.add(video.id);
          return next;
        });
        return;
      }

      const uid = firebaseUser.uid;
      const likeId = `${video.id}_${uid}`;
      const likeRef = doc(db, 'likes', likeId);
      const videoRef = doc(db, 'videos', video.id);
      const alreadyLiked = likedVideoIds.has(video.id);

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        if (alreadyLiked) {
          batch.delete(likeRef);
          batch.update(videoRef, {
            likesCount: increment(-1),
            updatedAt: now,
          });
        } else {
          batch.set(likeRef, {
            targetId: video.id,
            targetType: video.format,
            userId: uid,
            createdAt: now,
          });
          batch.update(videoRef, {
            likesCount: increment(1),
            updatedAt: now,
          });
        }
        await batch.commit();
        if (!alreadyLiked) {
          sendNotification({
            recipientId: video.authorId,
            type: 'like',
            targetId: video.id,
            message: `liked your ${video.format === 'short' ? 'Short' : 'video'}: ${video.title.slice(0, 60)}`,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `likes/${likeId}`);
      }
    },
    [firebaseUser, likedVideoIds, openAuthModal, sendNotification]
  );

  const addCloseFriend = useCallback(
    async (friend: UserProfile) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to manage your Close Friends list.');
        return;
      }
      if (friend.uid === firebaseUser.uid || friend.isSample) {
        if (friend.isSample) {
          const sampleEntry: CloseFriend = {
            ownerId: firebaseUser.uid,
            friendId: friend.uid,
            username: friend.username,
            displayName: friend.displayName,
            avatarUrl: friend.avatarUrl || '',
            createdAt: Date.now(),
          };
          setCloseFriends((prev) =>
            prev.some((f) => f.friendId === friend.uid) ? prev : [...prev, sampleEntry]
          );
          setCloseFriendIds((prev) => new Set(prev).add(friend.uid));
        }
        return;
      }

      const uid = firebaseUser.uid;
      const cfRef = doc(db, 'users', uid, 'closeFriends', friend.uid);
      try {
        await setDoc(cfRef, {
          ownerId: uid,
          friendId: friend.uid,
          username: friend.username,
          displayName: friend.displayName,
          avatarUrl: friend.avatarUrl || '',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/closeFriends/${friend.uid}`);
      }
    },
    [firebaseUser, openAuthModal]
  );

  const removeCloseFriend = useCallback(
    async (friendId: string) => {
      if (!firebaseUser) return;
      if (friendId.startsWith('sample_')) {
        setCloseFriends((prev) => prev.filter((f) => f.friendId !== friendId));
        setCloseFriendIds((prev) => {
          const next = new Set(prev);
          next.delete(friendId);
          return next;
        });
        return;
      }
      const uid = firebaseUser.uid;
      try {
        await deleteDoc(doc(db, 'users', uid, 'closeFriends', friendId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/closeFriends/${friendId}`);
      }
    },
    [firebaseUser]
  );

  const toggleWatchLater = useCallback(
    async (video: VideoItem) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to save videos to Watch Later.');
        return;
      }

      if (video.isSample) {
        setWatchLaterIds((prev) => {
          const next = new Set(prev);
          if (next.has(video.id)) next.delete(video.id);
          else next.add(video.id);
          return next;
        });
        return;
      }

      const uid = firebaseUser.uid;
      const wlRef = doc(db, 'users', uid, 'watchLater', video.id);
      const saved = watchLaterIds.has(video.id);
      try {
        if (saved) {
          await deleteDoc(wlRef);
        } else {
          await setDoc(wlRef, {
            videoId: video.id,
            userId: uid,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/watchLater/${video.id}`);
      }
    },
    [firebaseUser, watchLaterIds, openAuthModal]
  );

  const createPlaylist = useCallback(
    async ({
      title,
      description,
      isPublic,
      initialVideo,
    }: {
      title: string;
      description: string;
      isPublic: boolean;
      initialVideo?: VideoItem;
    }): Promise<Playlist | null> => {
      if (!firebaseUser) {
        openAuthModal('Sign in to create video playlists.');
        return null;
      }
      const cleanTitle = title.trim().slice(0, 60);
      if (!cleanTitle) return null;

      const uid = firebaseUser.uid;
      const plRef = doc(collection(db, 'users', uid, 'playlists'));
      const videoIds = initialVideo ? [initialVideo.id] : [];
      const coverUrl = initialVideo ? (initialVideo.thumbnailUrl || initialVideo.samplePosterUrl || '') : '';
      const now = serverTimestamp();

      try {
        await setDoc(plRef, {
          ownerId: uid,
          title: cleanTitle,
          description: description.trim().slice(0, 240),
          videoIds,
          coverUrl,
          isPublic,
          createdAt: now,
          updatedAt: now,
        });
        return {
          id: plRef.id,
          ownerId: uid,
          title: cleanTitle,
          description: description.trim().slice(0, 240),
          videoIds,
          coverUrl,
          isPublic,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/playlists/${plRef.id}`);
        return null;
      }
    },
    [firebaseUser, openAuthModal]
  );

  const toggleVideoInPlaylist = useCallback(
    async (playlistId: string, video: VideoItem) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to manage playlists.');
        return;
      }
      const uid = firebaseUser.uid;
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;

      const exists = target.videoIds.includes(video.id);
      const nextIds = exists
        ? target.videoIds.filter((id) => id !== video.id)
        : [...target.videoIds, video.id].slice(0, 50);
      const nextCover = target.coverUrl || video.thumbnailUrl || video.samplePosterUrl || '';

      try {
        await writeBatch(db)
          .update(doc(db, 'users', uid, 'playlists', playlistId), {
            videoIds: nextIds,
            coverUrl: nextCover,
            updatedAt: serverTimestamp(),
          })
          .commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/playlists/${playlistId}`);
      }
    },
    [firebaseUser, playlists, openAuthModal]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      if (!firebaseUser) return;
      const uid = firebaseUser.uid;
      try {
        await deleteDoc(doc(db, 'users', uid, 'playlists', playlistId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}/playlists/${playlistId}`);
      }
    },
    [firebaseUser]
  );

  const markNotificationRead = useCallback(
    async (notificationId: string) => {
      if (!firebaseUser) return;
      try {
        await updateDoc(doc(db, 'notifications', notificationId), { read: true });
      } catch {
        // ignore notification update error
      }
    },
    [firebaseUser]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!firebaseUser) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      unread.slice(0, 50).forEach((n) => {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      });
      await batch.commit();
    } catch {
      // ignore batch notification update error
    }
  }, [firebaseUser, notifications]);

  const deleteNotification = useCallback(
    async (notificationId: string) => {
      if (!firebaseUser) return;
      try {
        await deleteDoc(doc(db, 'notifications', notificationId));
      } catch {
        // ignore delete error
      }
    },
    [firebaseUser]
  );

  const toggleBlockUser = useCallback(
    async (targetUser: UserProfile | SafetyRelation) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to block accounts.');
        return;
      }
      const targetId = 'uid' in targetUser ? targetUser.uid : targetUser.targetId;
      if (targetId === firebaseUser.uid) return;

      const isBlocked = blockedIds.has(targetId);
      if (targetId.startsWith('sample_')) {
        if (isBlocked) {
          setBlockedUsers((prev) => prev.filter((u) => u.targetId !== targetId));
          setBlockedIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        } else {
          const entry: SafetyRelation = {
            ownerId: firebaseUser.uid,
            targetId,
            username: targetUser.username,
            displayName: targetUser.displayName,
            avatarUrl: targetUser.avatarUrl || '',
            createdAt: Date.now(),
          };
          setBlockedUsers((prev) => [...prev, entry]);
          setBlockedIds((prev) => new Set(prev).add(targetId));
        }
        return;
      }

      const uid = firebaseUser.uid;
      const refDoc = doc(db, 'users', uid, 'blocked', targetId);
      try {
        if (isBlocked) {
          await deleteDoc(refDoc);
        } else {
          await setDoc(refDoc, {
            ownerId: uid,
            targetId,
            username: targetUser.username,
            displayName: targetUser.displayName,
            avatarUrl: targetUser.avatarUrl || '',
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/blocked/${targetId}`);
      }
    },
    [firebaseUser, blockedIds, openAuthModal]
  );

  const toggleMuteUser = useCallback(
    async (targetUser: UserProfile | SafetyRelation) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to mute accounts.');
        return;
      }
      const targetId = 'uid' in targetUser ? targetUser.uid : targetUser.targetId;
      if (targetId === firebaseUser.uid) return;

      const isMuted = mutedIds.has(targetId);
      if (targetId.startsWith('sample_')) {
        if (isMuted) {
          setMutedUsers((prev) => prev.filter((u) => u.targetId !== targetId));
          setMutedIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        } else {
          const entry: SafetyRelation = {
            ownerId: firebaseUser.uid,
            targetId,
            username: targetUser.username,
            displayName: targetUser.displayName,
            avatarUrl: targetUser.avatarUrl || '',
            createdAt: Date.now(),
          };
          setMutedUsers((prev) => [...prev, entry]);
          setMutedIds((prev) => new Set(prev).add(targetId));
        }
        return;
      }

      const uid = firebaseUser.uid;
      const refDoc = doc(db, 'users', uid, 'muted', targetId);
      try {
        if (isMuted) {
          await deleteDoc(refDoc);
        } else {
          await setDoc(refDoc, {
            ownerId: uid,
            targetId,
            username: targetUser.username,
            displayName: targetUser.displayName,
            avatarUrl: targetUser.avatarUrl || '',
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/muted/${targetId}`);
      }
    },
    [firebaseUser, mutedIds, openAuthModal]
  );

  const updateSafetySettings = useCallback(
    async ({
      filteredKeywords,
      hideFilteredComments,
    }: {
      filteredKeywords: string[];
      hideFilteredComments: boolean;
    }) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to save comment filter settings.');
        return;
      }
      const uid = firebaseUser.uid;
      const cleanKeywords = Array.from(
        new Set(
          filteredKeywords
            .map((k) => k.trim().toLowerCase().slice(0, 40))
            .filter(Boolean)
        )
      ).slice(0, 50);

      try {
        await setDoc(doc(db, 'users', uid, 'settings', 'safety'), {
          ownerId: uid,
          filteredKeywords: cleanKeywords,
          hideFilteredComments,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}/settings/safety`);
      }
    },
    [firebaseUser, openAuthModal]
  );

  const submitReport = useCallback(
    async ({
      targetType,
      targetId,
      targetLabel,
      reason,
    }: {
      targetType: 'post' | 'comment' | 'user' | 'video' | 'story';
      targetId: string;
      targetLabel: string;
      reason: string;
    }) => {
      if (!firebaseUser) {
        openAuthModal('Sign in to submit safety reports.');
        throw new Error('Sign in required');
      }
      const cleanReason = reason.trim().slice(0, 500);
      if (cleanReason.length < 3) {
        throw new Error('Please describe the issue (at least 3 characters).');
      }
      const reportRef = doc(collection(db, 'reports'));
      try {
        await setDoc(reportRef, {
          reporterId: firebaseUser.uid,
          targetType,
          targetId,
          targetLabel: targetLabel.trim().slice(0, 120),
          reason: cleanReason,
          status: 'open',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reports/${reportRef.id}`);
      }
    },
    [firebaseUser, openAuthModal]
  );

  const incrementLocalPostCount = useCallback((delta: number) => {
    setProfile((prev) =>
      prev ? { ...prev, postsCount: Math.max(0, prev.postsCount + delta) } : prev
    );
  }, []);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;
  const needsProfileSetup = Boolean(authReady && firebaseUser && profileChecked && !profile);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        needsProfileSetup,
        followingIds,
        pendingFollowIds,
        incomingFollowRequests,
        likedPostIds,
        likedVideoIds,
        savedPostIds,
        watchLaterIds,
        playlists,
        closeFriends,
        closeFriendIds,
        notifications,
        unreadNotificationsCount,
        blockedUsers,
        blockedIds,
        mutedUsers,
        mutedIds,
        safetySettings,
        isAdmin,
        authModalOpen,
        authPromptReason,
        openAuthModal,
        closeAuthModal,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        signOutUser,
        checkUsernameAvailable,
        completeProfileSetup,
        updateProfile,
        toggleFollow,
        respondToFollowRequest,
        toggleLikePost,
        toggleLikeVideo,
        toggleSavePost,
        toggleWatchLater,
        createPlaylist,
        toggleVideoInPlaylist,
        deletePlaylist,
        addCloseFriend,
        removeCloseFriend,
        sendNotification,
        markNotificationRead,
        markAllNotificationsRead,
        deleteNotification,
        toggleBlockUser,
        toggleMuteUser,
        updateSafetySettings,
        submitReport,
        incrementLocalPostCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
