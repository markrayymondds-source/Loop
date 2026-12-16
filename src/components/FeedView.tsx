import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Timestamp,
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { Loader2, Plus, RefreshCw, Sparkles, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_POSTS, SAMPLE_STORIES, SAMPLE_USERS } from '../data/sampleData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { FeedTab, Post, Story, UserProfile } from '../types';
import { toMillis } from '../utils/format';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { PostSkeleton } from './PostSkeleton';
import { StoriesBar, type StoryGroup } from './StoriesBar';
import { StoryViewerModal } from './StoryViewerModal';

interface FeedViewProps {
  feedTab: FeedTab;
  onFeedTabChange: (tab: FeedTab) => void;
  activeHashtag: string | null;
  onClearHashtag: () => void;
  onHashtagClick: (tag: string) => void;
  onOpenComments: (post: Post) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onOpenCreate: () => void;
  onOpenCreateStory: () => void;
  newlyCreatedPost: Post | null;
  newlyCreatedStory: Story | null;
  lastCommentEvent?: { targetId: string; kind: 'post' | 'short' | 'video'; delta: number; seq: number } | null;
  onReportPost?: (post: Post) => void;
}

const PAGE_SIZE = 5;

export function FeedView({
  feedTab,
  onFeedTabChange,
  activeHashtag,
  onClearHashtag,
  onHashtagClick,
  onOpenComments,
  onOpenProfile,
  onOpenCreate,
  onOpenCreateStory,
  newlyCreatedPost,
  newlyCreatedStory,
  lastCommentEvent,
  onReportPost,
}: FeedViewProps) {
  const {
    authReady,
    firebaseUser,
    profile,
    followingIds,
    blockedIds,
    mutedIds,
    openAuthModal,
    toggleFollow,
    incrementLocalPostCount,
  } = useAuth();

  const [posts, setPosts] = useState<Post[]>([]);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stories state
  const [stories, setStories] = useState<Story[]>(SAMPLE_STORIES);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(new Set());
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [storyGroupIdx, setStoryGroupIdx] = useState(0);

  const loadStories = useCallback(async () => {
    const nowTs = Timestamp.now();
    const collected: Story[] = [];
    const seenIds = new Set<string>();

    const pushDoc = (id: string, data: Omit<Story, 'id'>) => {
      if (seenIds.has(id)) return;
      seenIds.add(id);
      collected.push({ ...data, id });
    };

    try {
      // 1. Public active stories
      try {
        const publicSnap = await getDocs(
          query(
            collection(db, 'stories'),
            where('audience', '==', 'public'),
            where('expiresAt', '>', nowTs),
            limit(25)
          )
        );
        publicSnap.forEach((d) => pushDoc(d.id, d.data() as Omit<Story, 'id'>));
      } catch {
        // Fallback if composite index on audience + expiresAt is not ready
        const fallbackPublic = await getDocs(
          query(collection(db, 'stories'), where('audience', '==', 'public'), limit(25))
        );
        const nowMs = Date.now();
        fallbackPublic.forEach((d) => {
          const data = d.data() as Omit<Story, 'id'>;
          if (toMillis(data.expiresAt) > nowMs) pushDoc(d.id, data);
        });
      }

      if (firebaseUser) {
        // 2. Own stories (including followers / close_friends)
        try {
          const ownSnap = await getDocs(
            query(
              collection(db, 'stories'),
              where('authorId', '==', firebaseUser.uid),
              limit(15)
            )
          );
          const nowMs = Date.now();
          ownSnap.forEach((d) => {
            const data = d.data() as Omit<Story, 'id'>;
            if (toMillis(data.expiresAt) > nowMs) pushDoc(d.id, data);
          });
        } catch {
          // ignore own story error
        }

        // 3. Followed real users' followers-only & close-friends stories
        const followedRealIds = Array.from(followingIds)
          .filter((id) => !id.startsWith('sample_'))
          .slice(0, 10);

        for (const uid of followedRealIds) {
          try {
            const folSnap = await getDocs(
              query(
                collection(db, 'stories'),
                where('authorId', '==', uid),
                where('audience', '==', 'followers'),
                limit(8)
              )
            );
            const nowMs = Date.now();
            folSnap.forEach((d) => {
              const data = d.data() as Omit<Story, 'id'>;
              if (toMillis(data.expiresAt) > nowMs) pushDoc(d.id, data);
            });
          } catch {
            // ignore non-accepted or index issue
          }

          // Check close friends membership first before listing close_friends stories
          try {
            const cfDoc = await getDoc(doc(db, 'users', uid, 'closeFriends', firebaseUser.uid));
            if (cfDoc.exists()) {
              const cfSnap = await getDocs(
                query(
                  collection(db, 'stories'),
                  where('authorId', '==', uid),
                  where('audience', '==', 'close_friends'),
                  limit(8)
                )
              );
              const nowMs = Date.now();
              cfSnap.forEach((d) => {
                const data = d.data() as Omit<Story, 'id'>;
                if (toMillis(data.expiresAt) > nowMs) pushDoc(d.id, data);
              });
            }
          } catch {
            // ignore close friend lookup error
          }
        }
      }
    } catch {
      // Fallback safely to sample stories
    }

    setStories([...collected, ...SAMPLE_STORIES]);
  }, [firebaseUser, followingIds]);

  const loadInitialFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLastCursor(null);

    try {
      if (feedTab === 'forYou') {
        const q = activeHashtag
          ? query(
              collection(db, 'posts'),
              where('visibility', '==', 'public'),
              where('hashtags', 'array-contains', activeHashtag),
              orderBy('createdAt', 'desc'),
              orderBy(documentId()),
              limit(PAGE_SIZE)
            )
          : query(
              collection(db, 'posts'),
              where('visibility', '==', 'public'),
              orderBy('createdAt', 'desc'),
              orderBy(documentId()),
              limit(PAGE_SIZE)
            );

        const snap = await getDocs(q);
        const livePosts: Post[] = [];
        snap.forEach((d) => livePosts.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));

        const last = snap.docs[snap.docs.length - 1] ?? null;
        setLastCursor(last);
        setHasMore(snap.docs.length === PAGE_SIZE);

        const sampleFiltered = activeHashtag
          ? SAMPLE_POSTS.filter((p) => p.hashtags.includes(activeHashtag))
          : SAMPLE_POSTS;

        setPosts([...livePosts, ...sampleFiltered]);
      } else {
        // Following feed
        if (!firebaseUser) {
          setPosts([]);
          setHasMore(false);
          setLoading(false);
          return;
        }

        const followedList = Array.from(followingIds);
        const followedSampleIds = followedList.filter((id) => id.startsWith('sample_'));
        const followedRealIds = followedList.filter((id) => !id.startsWith('sample_'));

        const sampleMatches = SAMPLE_POSTS.filter((p) => followedSampleIds.includes(p.authorId));
        const realPosts: Post[] = [];

        // Include own posts + followed real users' posts
        const realAuthorIds = Array.from(new Set([firebaseUser.uid, ...followedRealIds]));
        for (const uid of realAuthorIds.slice(0, 12)) {
          const q = activeHashtag
            ? query(
                collection(db, 'posts'),
                where('authorId', '==', uid),
                where('hashtags', 'array-contains', activeHashtag),
                orderBy('createdAt', 'desc'),
                limit(6)
              )
            : query(
                collection(db, 'posts'),
                where('authorId', '==', uid),
                orderBy('createdAt', 'desc'),
                limit(6)
              );
          const snap = await getDocs(q);
          snap.forEach((d) => realPosts.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
        }

        const merged = [...realPosts, ...sampleMatches].sort(
          (a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)
        );
        setPosts(merged);
        setHasMore(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('index')) {
        // Fallback query if composite index is still building
        try {
          const fallbackSnap = await getDocs(
            query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(12))
          );
          const rows: Post[] = [];
          fallbackSnap.forEach((d) => rows.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
          rows.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setPosts([...rows, ...SAMPLE_POSTS]);
          setHasMore(false);
        } catch (fallbackErr) {
          setError(fallbackErr instanceof Error ? fallbackErr.message : 'Unable to load feed.');
        }
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [feedTab, activeHashtag, firebaseUser, followingIds]);

  useEffect(() => {
    if (!authReady) return;
    loadInitialFeed();
    loadStories();
  }, [authReady, loadInitialFeed, loadStories]);

  // Prepend newly published post immediately
  useEffect(() => {
    if (!newlyCreatedPost) return;
    setPosts((prev) => {
      if (prev.some((p) => p.id === newlyCreatedPost.id)) return prev;
      return [newlyCreatedPost, ...prev];
    });
  }, [newlyCreatedPost]);

  // Prepend newly published story immediately
  useEffect(() => {
    if (!newlyCreatedStory) return;
    setStories((prev) => {
      if (prev.some((s) => s.id === newlyCreatedStory.id)) return prev;
      return [newlyCreatedStory, ...prev];
    });
  }, [newlyCreatedStory]);

  useEffect(() => {
    if (!lastCommentEvent || lastCommentEvent.kind !== 'post') return;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === lastCommentEvent.targetId
          ? { ...p, commentsCount: Math.max(0, p.commentsCount + lastCommentEvent.delta) }
          : p
      )
    );
  }, [lastCommentEvent]);

  const handleStoryViewed = useCallback((storyId: string) => {
    setViewedStoryIds((prev) => {
      if (prev.has(storyId)) return prev;
      const next = new Set(prev);
      next.add(storyId);
      return next;
    });
  }, []);

  const handleStoryDeleted = useCallback((storyId: string) => {
    setStories((prev) => prev.filter((s) => s.id !== storyId));
    setStoryGroups((prev) =>
      prev
        .map((g) => ({ ...g, stories: g.stories.filter((s) => s.id !== storyId) }))
        .filter((g) => g.stories.length > 0)
    );
  }, []);

  const handleLoadMore = async () => {
    if (!lastCursor || loadingMore || feedTab !== 'forYou') return;
    setLoadingMore(true);
    try {
      const q = activeHashtag
        ? query(
            collection(db, 'posts'),
            where('visibility', '==', 'public'),
            where('hashtags', 'array-contains', activeHashtag),
            orderBy('createdAt', 'desc'),
            orderBy(documentId()),
            startAfter(lastCursor),
            limit(PAGE_SIZE)
          )
        : query(
            collection(db, 'posts'),
            where('visibility', '==', 'public'),
            orderBy('createdAt', 'desc'),
            orderBy(documentId()),
            startAfter(lastCursor),
            limit(PAGE_SIZE)
          );
      const snap = await getDocs(q);
      const nextRows: Post[] = [];
      snap.forEach((d) => nextRows.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));

      setLastCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
      setPosts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const liveOnly = prev.filter((p) => !p.isSample);
        const samples = prev.filter((p) => p.isSample);
        const filteredNew = nextRows.filter((p) => !existingIds.has(p.id));
        return [...liveOnly, ...filteredNew, ...samples];
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'posts');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDeletePost = async (post: Post) => {
    if (!profile || post.authorId !== profile.uid || post.isSample) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'posts', post.id));
      batch.update(doc(db, 'users', profile.uid), {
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

  const handleSharePost = async (post: Post) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, sharesCount: p.sharesCount + 1 } : p))
    );
    if (!post.isSample && firebaseUser) {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'posts', post.id), {
          sharesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch {
        // non-blocking share metric
      }
    }
  };

  const sampleUserMap: Record<string, UserProfile> = Object.fromEntries(
    SAMPLE_USERS.map((u) => [u.uid, u])
  );

  const visiblePosts = useMemo(
    () => posts.filter((p) => !blockedIds.has(p.authorId) && !mutedIds.has(p.authorId)),
    [posts, blockedIds, mutedIds]
  );

  const visibleStories = useMemo(
    () => stories.filter((s) => !blockedIds.has(s.authorId) && !mutedIds.has(s.authorId)),
    [stories, blockedIds, mutedIds]
  );

  return (
    <div className="space-y-4">
      {/* 24-hour Stories Strip */}
      <StoriesBar
        stories={visibleStories}
        viewedStoryIds={viewedStoryIds}
        onOpenGroup={(idx, groups) => {
          setStoryGroups(groups);
          setStoryGroupIdx(idx);
          setStoryViewerOpen(true);
        }}
        onCreateStory={onOpenCreateStory}
      />

      {/* Segmented Feed Switcher */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Feed filter"
          className="flex-1 flex items-center gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={feedTab === 'forYou'}
            onClick={() => onFeedTabChange('forYou')}
            className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              feedTab === 'forYou'
                ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
            }`}
          >
            For You
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={feedTab === 'following'}
            onClick={() => onFeedTabChange('following')}
            className={`flex-1 min-h-[40px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              feedTab === 'following'
                ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
            }`}
          >
            Following
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            loadInitialFeed();
            loadStories();
          }}
          aria-label="Refresh feed"
          title="Refresh feed"
          className="min-w-[44px] min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Hashtag Filter Notice */}
      {activeHashtag && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8452E]/30 bg-[#E8452E]/10 px-4 py-2.5 text-xs">
          <span>
            Filtering by <strong>#{activeHashtag}</strong>
          </span>
          <button
            type="button"
            onClick={onClearHashtag}
            className="inline-flex items-center gap-1 font-semibold text-[#E8452E] dark:text-[#FF5A43]"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      )}

      {/* Feed Body */}
      {loading ? (
        <div className="space-y-4">
          <PostSkeleton />
          <PostSkeleton />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#141417] p-6 text-center space-y-3">
          <p className="font-display text-base font-bold">Could not load feed</p>
          <p className="text-xs text-zinc-500 break-words">{error}</p>
          <button
            type="button"
            onClick={loadInitialFeed}
            className="min-h-[42px] px-4 rounded-xl bg-[#E8452E] text-white text-xs font-semibold"
          >
            Try again
          </button>
        </div>
      ) : feedTab === 'following' && !firebaseUser ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h2 className="font-display text-lg font-bold">Your Following feed</h2>
            <p className="text-xs text-zinc-500">
              Sign in to follow creators and see their latest photo carousels here.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal('Sign in to customize your Following feed.')}
            className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
          >
            Sign in
          </button>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] flex items-center justify-center">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h2 className="font-display text-lg font-bold">
              {feedTab === 'following' ? 'Follow creators to fill your feed' : 'No matching posts'}
            </h2>
            <p className="text-xs text-zinc-500">
              {feedTab === 'following'
                ? 'Follow a couple of creators below or publish your first post to see updates here.'
                : 'Try clearing your filter or publish the first post for this tag.'}
            </p>
          </div>

          {feedTab === 'following' && (
            <div className="max-w-sm mx-auto divide-y divide-zinc-100 dark:divide-zinc-800 text-left border border-zinc-200 dark:border-zinc-800 rounded-xl">
              {SAMPLE_USERS.filter(
                (u) => !u.isPrivate && !blockedIds.has(u.uid) && !mutedIds.has(u.uid)
              ).map((u) => {
                const isF = followingIds.has(u.uid);
                return (
                  <div key={u.uid} className="flex items-center justify-between gap-3 p-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(u.uid, u.username)}
                      className="flex items-center gap-2.5 min-w-0"
                    >
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{u.displayName}</p>
                        <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFollow(u)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold ${
                        isF
                          ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          : 'bg-[#E8452E] text-white'
                      }`}
                    >
                      {isF ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Create a post
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              authorProfile={sampleUserMap[post.authorId]}
              onOpenComments={onOpenComments}
              onOpenProfile={onOpenProfile}
              onHashtagClick={onHashtagClick}
              onDeletePost={profile?.uid === post.authorId ? handleDeletePost : undefined}
              onSharePost={handleSharePost}
              onReportPost={onReportPost}
            />
          ))}

          {hasMore && feedTab === 'forYou' && (
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="min-h-[44px] px-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-sm font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 inline-flex items-center gap-2 transition-colors"
              >
                {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                Load more posts
              </button>
            </div>
          )}
        </div>
      )}

      <StoryViewerModal
        open={storyViewerOpen}
        groups={storyGroups}
        initialGroupIndex={storyGroupIdx}
        onClose={() => setStoryViewerOpen(false)}
        onStoryViewed={handleStoryViewed}
        onStoryDeleted={handleStoryDeleted}
        onOpenProfile={onOpenProfile}
      />
    </div>
  );
}
