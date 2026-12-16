import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  Ban,
  BarChart3,
  Bookmark,
  Check,
  Edit3,
  ExternalLink,
  Flag,
  Globe,
  Grid3X3,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  SAMPLE_HIGHLIGHTS,
  SAMPLE_POSTS,
  SAMPLE_STORIES,
  SAMPLE_USERS,
} from '../data/sampleData';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import type { FollowRecord, Highlight, Post, Story, UserProfile } from '../types';
import { formatCount, isValidUsernameFormat, normalizeUsername } from '../utils/format';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { PostSkeleton } from './PostSkeleton';
import type { StoryGroup } from './StoriesBar';
import { StoryViewerModal } from './StoryViewerModal';

interface ProfileViewProps {
  targetUid?: string;
  targetUsername?: string;
  onBackToMyProfile?: () => void;
  onOpenComments: (post: Post) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onHashtagClick: (tag: string) => void;
  onCreatePost: () => void;
  onOpenCreateStory: () => void;
  onOpenCloseFriends: () => void;
  onOpenDashboard: () => void;
  onOpenSafety: () => void;
  onOpenSettings: () => void;
  onMessageUser: (user: UserProfile) => void;
  onReportUser: (user: UserProfile) => void;
  onReportPost?: (post: Post) => void;
}

export function ProfileView({
  targetUid,
  targetUsername,
  onBackToMyProfile,
  onOpenComments,
  onOpenProfile,
  onHashtagClick,
  onCreatePost,
  onOpenCreateStory,
  onOpenCloseFriends,
  onOpenDashboard,
  onOpenSafety,
  onOpenSettings,
  onMessageUser,
  onReportUser,
  onReportPost,
}: ProfileViewProps) {
  const {
    firebaseUser,
    profile: myProfile,
    followingIds,
    pendingFollowIds,
    incomingFollowRequests,
    savedPostIds,
    closeFriends,
    blockedIds,
    mutedIds,
    isAdmin,
    openAuthModal,
    signOutUser,
    updateProfile,
    checkUsernameAvailable,
    toggleFollow,
    toggleBlockUser,
    toggleMuteUser,
    respondToFollowRequest,
    incrementLocalPostCount,
  } = useAuth();

  const viewingSelf =
    (!targetUid && !targetUsername) ||
    (myProfile && (targetUid === myProfile.uid || targetUsername === myProfile.username));

  const [viewedProfile, setViewedProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [activeTab, setActiveTab] = useState<'posts' | 'saved' | 'requests'>('posts');
  const [requesterProfiles, setRequesterProfiles] = useState<Record<string, UserProfile>>({});

  // Highlights state
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [highlightViewerOpen, setHighlightViewerOpen] = useState(false);
  const [highlightGroup, setHighlightGroup] = useState<StoryGroup[]>([]);
  const [highlightTitle, setHighlightTitle] = useState<string>('');
  const [openingHighlightId, setOpeningHighlightId] = useState<string | null>(null);

  // Edit profile modal state
  const [editing, setEditing] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [editLinks, setEditLinks] = useState<string[]>([]);
  const [newLinkInput, setNewLinkInput] = useState('');
  const [editPrivate, setEditPrivate] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement | null>(null);

  // Load viewed profile
  useEffect(() => {
    if (viewingSelf) {
      setViewedProfile(myProfile);
      setLoadingProfile(false);
      return;
    }

    let cancelled = false;
    setLoadingProfile(true);

    const resolveProfile = async () => {
      // Check sample creators first
      const sampleMatch = SAMPLE_USERS.find(
        (u) =>
          (targetUid && u.uid === targetUid) ||
          (targetUsername && u.username.toLowerCase() === targetUsername.toLowerCase())
      );
      if (sampleMatch) {
        if (!cancelled) {
          setViewedProfile(sampleMatch);
          setLoadingProfile(false);
        }
        return;
      }

      try {
        let uidToFetch = targetUid || '';
        if (!uidToFetch && targetUsername) {
          const unameSnap = await getDoc(
            doc(db, 'usernames', normalizeUsername(targetUsername))
          );
          if (unameSnap.exists()) {
            uidToFetch = unameSnap.data().uid;
          }
        }
        if (!uidToFetch) {
          if (!cancelled) setViewedProfile(null);
          return;
        }
        const userSnap = await getDoc(doc(db, 'users', uidToFetch));
        if (!cancelled) {
          setViewedProfile(userSnap.exists() ? (userSnap.data() as UserProfile) : null);
        }
      } catch (err) {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.GET, 'users');
        }
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    };

    resolveProfile();
    return () => {
      cancelled = true;
    };
  }, [viewingSelf, myProfile, targetUid, targetUsername]);

  const activeProfile = viewingSelf ? myProfile : viewedProfile;
  const isBlocked = Boolean(activeProfile && !viewingSelf && blockedIds.has(activeProfile.uid));
  const isMuted = Boolean(activeProfile && !viewingSelf && mutedIds.has(activeProfile.uid));
  const isPrivateLocked = Boolean(
    activeProfile &&
      !viewingSelf &&
      activeProfile.isPrivate &&
      !followingIds.has(activeProfile.uid)
  );

  // Load posts for activeProfile
  useEffect(() => {
    if (!activeProfile || isPrivateLocked || isBlocked) {
      setPosts([]);
      return;
    }

    if (activeProfile.isSample) {
      setPosts(SAMPLE_POSTS.filter((p) => p.authorId === activeProfile.uid));
      return;
    }

    let cancelled = false;
    setLoadingPosts(true);
    const canSeePrivatePosts = viewingSelf || followingIds.has(activeProfile.uid);
    const q = canSeePrivatePosts
      ? query(
          collection(db, 'posts'),
          where('authorId', '==', activeProfile.uid),
          orderBy('createdAt', 'desc'),
          limit(24)
        )
      : query(
          collection(db, 'posts'),
          where('authorId', '==', activeProfile.uid),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          limit(24)
        );

    getDocs(q)
      .then((snap) => {
        if (cancelled) return;
        const rows: Post[] = [];
        snap.forEach((d) => rows.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
        setPosts(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.LIST, 'posts');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPosts(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProfile, isPrivateLocked, isBlocked, viewingSelf, followingIds]);

  // Load highlights for activeProfile
  useEffect(() => {
    if (!activeProfile || isPrivateLocked || isBlocked) {
      setHighlights([]);
      return;
    }

    if (activeProfile.isSample) {
      setHighlights(SAMPLE_HIGHLIGHTS.filter((h) => h.ownerId === activeProfile.uid));
      return;
    }

    let cancelled = false;
    getDocs(
      query(
        collection(db, 'users', activeProfile.uid, 'highlights'),
        orderBy('updatedAt', 'desc'),
        limit(12)
      )
    )
      .then((snap) => {
        if (cancelled) return;
        const rows: Highlight[] = [];
        snap.forEach((d) => rows.push({ ...(d.data() as Omit<Highlight, 'id'>), id: d.id }));
        setHighlights(rows);
      })
      .catch(() => {
        if (!cancelled) setHighlights([]);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProfile, isPrivateLocked, isBlocked]);

  // Load saved posts when Saved tab is opened on own profile
  useEffect(() => {
    if (!viewingSelf || activeTab !== 'saved' || !firebaseUser) return;
    const ids = Array.from(savedPostIds);
    if (ids.length === 0) {
      setSavedPosts([]);
      return;
    }

    const sampleMatches = SAMPLE_POSTS.filter((p) => savedPostIds.has(p.id));
    const realIds = ids.filter((id) => !id.startsWith('sample_'));
    if (realIds.length === 0) {
      setSavedPosts(sampleMatches);
      return;
    }

    let cancelled = false;
    Promise.all(realIds.slice(0, 20).map((id) => getDoc(doc(db, 'posts', id))))
      .then((snaps) => {
        if (cancelled) return;
        const realPosts: Post[] = [];
        snaps.forEach((s) => {
          if (s.exists()) {
            realPosts.push({ ...(s.data() as Omit<Post, 'id'>), id: s.id });
          }
        });
        setSavedPosts([...realPosts, ...sampleMatches]);
      })
      .catch(() => {
        if (!cancelled) setSavedPosts(sampleMatches);
      });

    return () => {
      cancelled = true;
    };
  }, [viewingSelf, activeTab, firebaseUser, savedPostIds]);

  // Resolve profiles of incoming follow requesters
  useEffect(() => {
    if (!viewingSelf || incomingFollowRequests.length === 0) return;
    let cancelled = false;
    Promise.all(
      incomingFollowRequests.map((req) => getDoc(doc(db, 'users', req.followerId)))
    ).then((snaps) => {
      if (cancelled) return;
      const map: Record<string, UserProfile> = {};
      snaps.forEach((s) => {
        if (s.exists()) {
          map[s.id] = s.data() as UserProfile;
        }
      });
      setRequesterProfiles(map);
    });
    return () => {
      cancelled = true;
    };
  }, [viewingSelf, incomingFollowRequests]);

  const openEditModal = () => {
    if (!myProfile) return;
    setEditDisplayName(myProfile.displayName);
    setEditUsername(myProfile.username);
    setEditBio(myProfile.bio);
    setEditAvatarUrl(myProfile.avatarUrl);
    setEditLinks(myProfile.links || []);
    setEditPrivate(myProfile.isPrivate);
    setEditError(null);
    setEditing(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    if (!file.type.startsWith('image/')) {
      setEditError('Please choose an image file for your avatar.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setEditError('Avatar image must be under 10 MB.');
      return;
    }
    setUploadingAvatar(true);
    setEditError(null);
    try {
      const storageRef = ref(storage, `users/${firebaseUser.uid}/avatar/${Date.now()}_${file.name}`);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);
      setEditAvatarUrl(url);
    } catch {
      setEditError(
        'Could not upload to Firebase Storage (enable Storage & deploy storage.rules in Firebase Console). You can paste an image URL below instead.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile) return;
    setEditError(null);
    const clean = normalizeUsername(editUsername);
    if (!isValidUsernameFormat(clean)) {
      setEditError('Username must be 3–30 characters using lowercase letters, numbers, dots, or underscores.');
      return;
    }
    setSavingEdit(true);
    try {
      if (clean !== myProfile.username) {
        const avail = await checkUsernameAvailable(clean);
        if (!avail) {
          setEditError(`@${clean} is already taken.`);
          setSavingEdit(false);
          return;
        }
      }
      await updateProfile({
        displayName: editDisplayName,
        username: clean,
        bio: editBio,
        avatarUrl: editAvatarUrl,
        links: editLinks,
        isPrivate: editPrivate,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePost = async (post: Post) => {
    if (!myProfile || post.authorId !== myProfile.uid || post.isSample) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'posts', post.id));
      batch.update(doc(db, 'users', myProfile.uid), {
        postsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      incrementLocalPostCount(-1);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}`);
    }
  };

  const handleOpenHighlight = async (hl: Highlight) => {
    if (!activeProfile) return;
    setOpeningHighlightId(hl.id);
    try {
      const sampleMap = new Map(SAMPLE_STORIES.map((s) => [s.id, s]));
      const resolved: Story[] = [];

      for (const sid of hl.storyIds) {
        const sample = sampleMap.get(sid);
        if (sample) {
          resolved.push(sample);
        } else {
          try {
            const snap = await getDoc(doc(db, 'stories', sid));
            if (snap.exists()) {
              resolved.push({ ...(snap.data() as Omit<Story, 'id'>), id: snap.id });
            }
          } catch {
            // story may have been deleted or inaccessible
          }
        }
      }

      if (resolved.length === 0) {
        resolved.push({
          id: `hl_cover_${hl.id}`,
          authorId: activeProfile.uid,
          authorUsername: activeProfile.username,
          authorDisplayName: activeProfile.displayName,
          authorAvatarUrl: activeProfile.avatarUrl,
          mediaUrl: hl.coverUrl,
          mediaType: 'image',
          audience: 'public',
          textOverlay: hl.title,
          sticker: 'Highlight',
          pollQuestion: '',
          pollOptionA: '',
          pollOptionB: '',
          pollVotesA: 0,
          pollVotesB: 0,
          viewsCount: 0,
          expiresAt: Date.now() + 86400000,
          createdAt: hl.createdAt,
          isSample: true,
        });
      }

      setHighlightGroup([
        {
          authorId: activeProfile.uid,
          authorUsername: activeProfile.username,
          authorDisplayName: activeProfile.displayName,
          authorAvatarUrl: activeProfile.avatarUrl,
          stories: resolved,
          hasCloseFriends: false,
        },
      ]);
      setHighlightTitle(hl.title);
      setHighlightViewerOpen(true);
    } finally {
      setOpeningHighlightId(null);
    }
  };

  const handleDeleteHighlight = async (hl: Highlight) => {
    if (!myProfile || !viewingSelf || hl.isSample) return;
    try {
      await deleteDoc(doc(db, 'users', myProfile.uid, 'highlights', hl.id));
      setHighlights((prev) => prev.filter((h) => h.id !== hl.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${myProfile.uid}/highlights/${hl.id}`);
    }
  };

  const handleNoopViewed = useCallback(() => {}, []);

  if (viewingSelf && !firebaseUser) {
    return (
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] flex items-center justify-center">
          <UserCheck className="w-7 h-7" />
        </div>
        <div className="space-y-1.5 max-w-sm mx-auto">
          <h2 className="font-display text-xl font-bold">Your Loop profile</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Sign in with Google or email to claim a unique handle, share carousels, and save posts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to access your Loop profile.')}
          className="min-h-[44px] px-6 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
        >
          Sign in or create account
        </button>
      </div>
    );
  }

  if (loadingProfile) {
    return (
      <div className="space-y-4">
        <PostSkeleton />
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-3">
        <h2 className="font-display text-lg font-bold">Creator not found</h2>
        <p className="text-sm text-zinc-500">This account does not exist or may have changed handles.</p>
        {onBackToMyProfile && (
          <button
            type="button"
            onClick={onBackToMyProfile}
            className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
          >
            Back to feed
          </button>
        )}
      </div>
    );
  }

  const isFollowing = followingIds.has(activeProfile.uid);
  const isPending = pendingFollowIds.has(activeProfile.uid);

  return (
    <div className="space-y-5">
      {/* Profile Card */}
      <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-5 sm:p-6 space-y-5">
        {!viewingSelf && onBackToMyProfile && (
          <button
            type="button"
            onClick={onBackToMyProfile}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            ← Back
          </button>
        )}

        <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-6">
          <Avatar src={activeProfile.avatarUrl} name={activeProfile.displayName} size="xl" />

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-xl sm:text-2xl font-bold truncate">
                    {activeProfile.displayName}
                  </h1>
                  {activeProfile.isPrivate && (
                    <Lock className="w-4 h-4 text-zinc-400 shrink-0" aria-label="Private account" />
                  )}
                </div>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate">
                  @{activeProfile.username}
                  {activeProfile.isSample ? ' · Sample creator' : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {viewingSelf ? (
                  <>
                    <button
                      type="button"
                      onClick={onOpenDashboard}
                      className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-[#E8452E]" />
                      Studio
                    </button>
                    <button
                      type="button"
                      onClick={onOpenSafety}
                      className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#E8452E]" />
                      {isAdmin ? 'Moderation' : 'Safety'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenCloseFriends}
                      className="min-h-[40px] px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-500/15 transition-colors"
                    >
                      <Star className="w-3.5 h-3.5 fill-current" />
                      Close Friends ({closeFriends.length})
                    </button>
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit profile
                    </button>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      aria-label="Open settings"
                      title="Settings"
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={signOutUser}
                      aria-label="Sign out"
                      title="Sign out"
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    {!isBlocked && (
                      <button
                        type="button"
                        onClick={() => toggleFollow(activeProfile)}
                        className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                          isFollowing
                            ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            : isPending
                            ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                            : 'bg-[#E8452E] dark:bg-[#FF5A43] text-white hover:opacity-95'
                        }`}
                      >
                        {isFollowing ? 'Following' : isPending ? 'Requested' : activeProfile.isPrivate ? 'Request follow' : 'Follow'}
                      </button>
                    )}

                    {!activeProfile.isSample && !isBlocked && (
                      <button
                        type="button"
                        onClick={() => onMessageUser(activeProfile)}
                        aria-label={`Message @${activeProfile.username}`}
                        className="min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Message
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleMuteUser(activeProfile)}
                      aria-label={isMuted ? `Unmute @${activeProfile.username}` : `Mute @${activeProfile.username}`}
                      title={isMuted ? 'Unmute account' : 'Mute account'}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        isMuted
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      {isMuted ? 'Muted' : 'Mute'}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleBlockUser(activeProfile)}
                      aria-label={isBlocked ? `Unblock @${activeProfile.username}` : `Block @${activeProfile.username}`}
                      title={isBlocked ? 'Unblock account' : 'Block account'}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        isBlocked
                          ? 'border-red-500 bg-red-500 text-white'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900/60'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      {isBlocked ? 'Unblock' : 'Block'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onReportUser(activeProfile)}
                      aria-label={`Report @${activeProfile.username}`}
                      title="Report user"
                      className="min-w-[42px] min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-[#E8452E] hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center transition-colors"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {activeProfile.bio && (
              <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                {activeProfile.bio}
              </p>
            )}

            {activeProfile.links && activeProfile.links.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                {activeProfile.links.map((link, idx) => (
                  <a
                    key={idx}
                    href={link.startsWith('http') ? link : `https://${link}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#E8452E] dark:text-[#FF5A43] hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                    {link.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                  </a>
                ))}
              </div>
            )}

            {/* Metrics */}
            <div className="flex items-center gap-6 pt-1 text-sm">
              <div>
                <span className="font-mono-nums font-semibold text-zinc-950 dark:text-zinc-50">
                  {formatCount(activeProfile.postsCount)}
                </span>{' '}
                <span className="text-zinc-500 text-xs">posts</span>
              </div>
              <div>
                <span className="font-mono-nums font-semibold text-zinc-950 dark:text-zinc-50">
                  {formatCount(activeProfile.followersCount)}
                </span>{' '}
                <span className="text-zinc-500 text-xs">followers</span>
              </div>
              <div>
                <span className="font-mono-nums font-semibold text-zinc-950 dark:text-zinc-50">
                  {formatCount(activeProfile.followingCount)}
                </span>{' '}
                <span className="text-zinc-500 text-xs">following</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Story Highlights Strip */}
      {!isPrivateLocked && !isBlocked && (highlights.length > 0 || viewingSelf) && (
        <section
          aria-label="Story highlights"
          className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] px-4 py-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-zinc-500">
              Highlights
            </h2>
            {viewingSelf && (
              <span className="text-[11px] text-zinc-400">
                Open a story to save to Highlights
              </span>
            )}
          </div>
          <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-0.5">
            {viewingSelf && (
              <button
                type="button"
                onClick={onOpenCreateStory}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 group"
              >
                <span className="w-14 h-14 rounded-full border-2 border-dashed border-zinc-300 dark:border-zinc-700 group-hover:border-[#E8452E] inline-flex items-center justify-center text-zinc-500 group-hover:text-[#E8452E] transition-colors">
                  <Plus className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 truncate max-w-full">
                  New story
                </span>
              </button>
            )}

            {highlights.map((hl) => (
              <div key={hl.id} className="relative flex flex-col items-center gap-1.5 shrink-0 w-16 group">
                <button
                  type="button"
                  onClick={() => handleOpenHighlight(hl)}
                  disabled={openingHighlightId === hl.id}
                  className="w-14 h-14 rounded-full p-[2px] border-2 border-zinc-300 dark:border-zinc-700 hover:border-[#E8452E] transition-colors overflow-hidden"
                >
                  <img
                    src={hl.coverUrl}
                    alt={hl.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover"
                  />
                </button>
                {viewingSelf && !hl.isSample && (
                  <button
                    type="button"
                    onClick={() => handleDeleteHighlight(hl)}
                    aria-label={`Delete highlight ${hl.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute -top-1 -right-0.5 w-5 h-5 rounded-full bg-zinc-900/80 text-white inline-flex items-center justify-center transition-opacity"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-full">
                  {hl.title}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      {isBlocked ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-3">
          <Ban className="w-7 h-7 mx-auto text-red-500" />
          <h3 className="font-display text-base font-bold">
            You blocked @{activeProfile.username}
          </h3>
          <p className="text-xs text-zinc-500 max-w-xs mx-auto">
            Their posts, stories, Shorts, videos, and messages are hidden from your Loop experience.
          </p>
          <button
            type="button"
            onClick={() => toggleBlockUser(activeProfile)}
            className="min-h-[42px] px-5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Unblock @{activeProfile.username}
          </button>
        </div>
      ) : isPrivateLocked ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-2">
          <Lock className="w-7 h-7 mx-auto text-zinc-400" />
          <h3 className="font-display text-base font-bold">This account is private</h3>
          <p className="text-xs text-zinc-500 max-w-xs mx-auto">
            Send a follow request to see @{activeProfile.username}&apos;s posts and carousels.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveTab('posts')}
              className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'posts'
                  ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              Posts
            </button>
            {viewingSelf && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('saved')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    activeTab === 'saved'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Saved
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    activeTab === 'requests'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Requests ({incomingFollowRequests.length})
                </button>
              </>
            )}
          </div>

          {activeTab === 'posts' && (
            <div className="space-y-4">
              {loadingPosts ? (
                <PostSkeleton />
              ) : posts.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-3">
                  <p className="font-display text-base font-bold">No posts yet</p>
                  <p className="text-xs text-zinc-500">
                    {viewingSelf
                      ? 'Share your first photo or video carousel on Loop.'
                      : `@${activeProfile.username} hasn't posted yet.`}
                  </p>
                  {viewingSelf && (
                    <button
                      type="button"
                      onClick={onCreatePost}
                      className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
                    >
                      Create post
                    </button>
                  )}
                </div>
              ) : (
                posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    authorProfile={activeProfile}
                    onOpenComments={onOpenComments}
                    onOpenProfile={onOpenProfile}
                    onHashtagClick={onHashtagClick}
                    onDeletePost={viewingSelf ? handleDeletePost : undefined}
                    onReportPost={!viewingSelf ? onReportPost : undefined}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === 'saved' && viewingSelf && (
            <div className="space-y-4">
              {savedPosts.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-1.5">
                  <p className="font-display text-base font-bold">No saved posts</p>
                  <p className="text-xs text-zinc-500">
                    Tap the bookmark icon on any post to keep it here.
                  </p>
                </div>
              ) : (
                savedPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onOpenComments={onOpenComments}
                    onOpenProfile={onOpenProfile}
                    onHashtagClick={onHashtagClick}
                    onReportPost={onReportPost}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === 'requests' && viewingSelf && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] divide-y divide-zinc-100 dark:divide-zinc-800">
              {incomingFollowRequests.length === 0 ? (
                <div className="p-8 text-center space-y-1">
                  <p className="font-display text-base font-bold">No pending follow requests</p>
                  <p className="text-xs text-zinc-500">
                    When your profile is private, follow requests appear here for approval.
                  </p>
                </div>
              ) : (
                incomingFollowRequests.map((req: FollowRecord) => {
                  const requester = requesterProfiles[req.followerId];
                  return (
                    <div key={req.id} className="flex items-center justify-between gap-3 p-4">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(req.followerId, requester?.username || '')}
                        className="flex items-center gap-3 min-w-0 text-left"
                      >
                        <Avatar
                          src={requester?.avatarUrl}
                          name={requester?.displayName || req.followerId}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {requester?.displayName || 'Loop user'}
                          </p>
                          <p className="text-xs text-zinc-500 truncate">
                            @{requester?.username || req.followerId.slice(0, 8)}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => respondToFollowRequest(req, true)}
                          className="min-h-[38px] px-3 rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => respondToFollowRequest(req, false)}
                          className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </>
      )}

      {/* Edit Profile Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-5 max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 id="edit-profile-title" className="font-display text-lg font-bold">
                Edit profile
              </h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close edit profile"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl p-3">
                {editError}
              </p>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="flex items-center gap-3.5">
                <Avatar src={editAvatarUrl} name={editDisplayName || 'L'} size="lg" />
                <div className="space-y-1.5 flex-1">
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarFileRef.current?.click()}
                    className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
                  >
                    {uploadingAvatar && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Upload avatar
                  </button>
                  <input
                    type="url"
                    value={editAvatarUrl}
                    onChange={(e) => setEditAvatarUrl(e.target.value)}
                    placeholder="Or paste avatar image URL"
                    aria-label="Avatar URL"
                    className="w-full min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-display-name" className="block text-xs font-semibold mb-1">
                  Display name
                </label>
                <input
                  id="edit-display-name"
                  type="text"
                  required
                  maxLength={60}
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-username" className="block text-xs font-semibold mb-1">
                  Username
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400">@</span>
                  <input
                    id="edit-username"
                    type="text"
                    required
                    maxLength={30}
                    value={editUsername}
                    onChange={(e) => setEditUsername(normalizeUsername(e.target.value))}
                    className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-3.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-bio" className="block text-xs font-semibold mb-1">
                  Bio
                </label>
                <textarea
                  id="edit-bio"
                  rows={2}
                  maxLength={240}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold">Links ({editLinks.length}/5)</span>
                {editLinks.map((lnk, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="flex-1 text-xs truncate bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-2">
                      {lnk}
                    </span>
                    <button
                      type="button"
                      aria-label="Remove link"
                      onClick={() => setEditLinks((prev) => prev.filter((_, i) => i !== idx))}
                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {editLinks.length < 5 && (
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={newLinkInput}
                      onChange={(e) => setNewLinkInput(e.target.value)}
                      placeholder="https://your-site.com"
                      aria-label="Add external link"
                      className="flex-1 min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newLinkInput.trim();
                        if (!val) return;
                        setEditLinks((prev) => [...prev, val].slice(0, 5));
                        setNewLinkInput('');
                      }}
                      className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditPrivate(false)}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    !editPrivate
                      ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" /> Public
                </button>
                <button
                  type="button"
                  onClick={() => setEditPrivate(true)}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    editPrivate
                      ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" /> Private
                </button>
              </div>

              <button
                type="submit"
                disabled={savingEdit}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold"
              >
                {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                Save changes
              </button>
            </form>
          </div>
        </div>
      )}

      <StoryViewerModal
        open={highlightViewerOpen}
        groups={highlightGroup}
        initialGroupIndex={0}
        highlightTitle={highlightTitle}
        onClose={() => setHighlightViewerOpen(false)}
        onStoryViewed={handleNoopViewed}
        onOpenProfile={onOpenProfile}
      />
    </div>
  );
}
