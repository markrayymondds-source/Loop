import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  Clapperboard,
  Compass,
  Film,
  Hash,
  Heart,
  Layers,
  Loader2,
  Lock,
  MessageCircle,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_POSTS, SAMPLE_SHORTS, SAMPLE_USERS, SAMPLE_VIDEOS } from '../data/sampleData';
import { db } from '../firebase';
import type { Post, UserProfile, VideoItem } from '../types';
import { formatCount, formatDuration, formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';

interface ExploreViewProps {
  onOpenProfile: (uid: string, username: string) => void;
  onOpenPost: (post: Post) => void;
  onOpenVideo: (video: VideoItem) => void;
  onOpenShort: () => void;
  onHashtagInFeed: (tag: string) => void;
}

type ExploreFilter = 'all' | 'creators' | 'posts' | 'videos' | 'hashtags';

type TrendingEntry =
  | { kind: 'post'; id: string; score: number; post: Post }
  | { kind: 'video'; id: string; score: number; video: VideoItem };

export function ExploreView({
  onOpenProfile,
  onOpenPost,
  onOpenVideo,
  onOpenShort,
  onHashtagInFeed,
}: ExploreViewProps) {
  const { authReady, firebaseUser, followingIds, pendingFollowIds, blockedIds, mutedIds, toggleFollow } =
    useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ExploreFilter>('all');
  const [loading, setLoading] = useState(true);

  const [creators, setCreators] = useState<UserProfile[]>(SAMPLE_USERS);
  const [posts, setPosts] = useState<Post[]>(SAMPLE_POSTS);
  const [videos, setVideos] = useState<VideoItem[]>([...SAMPLE_VIDEOS, ...SAMPLE_SHORTS]);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoading(true);

    Promise.all([
      getDocs(query(collection(db, 'users'), limit(30))).catch(() => null),
      getDocs(
        query(
          collection(db, 'posts'),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          limit(24)
        )
      ).catch(() =>
        getDocs(query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(24))).catch(
          () => null
        )
      ),
      getDocs(
        query(
          collection(db, 'videos'),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          limit(24)
        )
      ).catch(() =>
        getDocs(query(collection(db, 'videos'), where('visibility', '==', 'public'), limit(24))).catch(
          () => null
        )
      ),
    ])
      .then(([usersSnap, postsSnap, videosSnap]) => {
        if (cancelled) return;

        if (usersSnap) {
          const liveUsers: UserProfile[] = [];
          const seen = new Set<string>();
          usersSnap.forEach((d) => {
            const u = d.data() as UserProfile;
            if (u.uid !== firebaseUser?.uid && !seen.has(u.uid)) {
              seen.add(u.uid);
              liveUsers.push(u);
            }
          });
          SAMPLE_USERS.forEach((u) => {
            if (!seen.has(u.uid)) liveUsers.push(u);
          });
          setCreators(liveUsers);
        }

        if (postsSnap) {
          const livePosts: Post[] = [];
          const seen = new Set<string>();
          postsSnap.forEach((d) => {
            const item = { ...(d.data() as Omit<Post, 'id'>), id: d.id };
            seen.add(item.id);
            livePosts.push(item);
          });
          SAMPLE_POSTS.forEach((p) => {
            if (!seen.has(p.id)) livePosts.push(p);
          });
          setPosts(livePosts);
        }

        if (videosSnap) {
          const liveVideos: VideoItem[] = [];
          const seen = new Set<string>();
          videosSnap.forEach((d) => {
            const item = { ...(d.data() as Omit<VideoItem, 'id'>), id: d.id };
            seen.add(item.id);
            liveVideos.push(item);
          });
          [...SAMPLE_VIDEOS, ...SAMPLE_SHORTS].forEach((v) => {
            if (!seen.has(v.id)) liveVideos.push(v);
          });
          setVideos(liveVideos);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser?.uid]);

  const rawQuery = searchQuery.trim().toLowerCase();
  const cleanTagQuery = rawQuery.startsWith('#') ? rawQuery.slice(1) : rawQuery;

  // Hashtag index across posts & videos
  const hashtagStats = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      p.hashtags?.forEach((t) => {
        const clean = t.toLowerCase();
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      });
    });
    videos.forEach((v) => {
      v.hashtags?.forEach((t) => {
        const clean = t.toLowerCase();
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }, [posts, videos]);

  const matchedCreators = useMemo(() => {
    const visible = creators.filter((u) => !blockedIds.has(u.uid) && !mutedIds.has(u.uid));
    if (!rawQuery) return visible;
    return visible.filter(
      (u) =>
        u.username.toLowerCase().includes(rawQuery) ||
        u.displayName.toLowerCase().includes(rawQuery) ||
        u.bio.toLowerCase().includes(rawQuery)
    );
  }, [creators, blockedIds, mutedIds, rawQuery]);

  const matchedPosts = useMemo(() => {
    const visible = posts.filter((p) => !blockedIds.has(p.authorId) && !mutedIds.has(p.authorId));
    if (!rawQuery) return visible;
    return visible.filter(
      (p) =>
        p.caption.toLowerCase().includes(rawQuery) ||
        p.authorUsername.toLowerCase().includes(rawQuery) ||
        p.authorDisplayName.toLowerCase().includes(rawQuery) ||
        p.location?.toLowerCase().includes(rawQuery) ||
        p.hashtags?.some((t) => t.toLowerCase().includes(cleanTagQuery))
    );
  }, [posts, blockedIds, mutedIds, rawQuery, cleanTagQuery]);

  const matchedVideos = useMemo(() => {
    const visible = videos.filter((v) => !blockedIds.has(v.authorId) && !mutedIds.has(v.authorId));
    if (!rawQuery) return visible;
    return visible.filter(
      (v) =>
        v.title.toLowerCase().includes(rawQuery) ||
        v.caption.toLowerCase().includes(rawQuery) ||
        v.authorUsername.toLowerCase().includes(rawQuery) ||
        v.authorDisplayName.toLowerCase().includes(rawQuery) ||
        v.hashtags?.some((t) => t.toLowerCase().includes(cleanTagQuery))
    );
  }, [videos, blockedIds, mutedIds, rawQuery, cleanTagQuery]);

  const matchedHashtags = useMemo(() => {
    if (!cleanTagQuery) return hashtagStats;
    return hashtagStats.filter((h) => h.tag.includes(cleanTagQuery));
  }, [hashtagStats, cleanTagQuery]);

  const trendingEntries: TrendingEntry[] = useMemo(() => {
    const items: TrendingEntry[] = [
      ...matchedPosts.map((post) => ({
        kind: 'post' as const,
        id: `p_${post.id}`,
        score: post.likesCount + post.commentsCount * 2 + post.sharesCount + post.savesCount,
        post,
      })),
      ...matchedVideos.map((video) => ({
        kind: 'video' as const,
        id: `v_${video.id}`,
        score:
          video.likesCount +
          video.commentsCount * 2 +
          video.sharesCount +
          Math.floor(video.viewsCount / 20),
        video,
      })),
    ];
    return items.sort((a, b) => b.score - a.score);
  }, [matchedPosts, matchedVideos]);

  const filters: { id: ExploreFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'creators', label: 'Creators' },
    { id: 'posts', label: 'Posts' },
    { id: 'videos', label: 'Videos' },
    { id: 'hashtags', label: 'Hashtags' },
  ];

  return (
    <div className="space-y-5">
      {/* Search Bar & Filter Tabs */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-[#E8452E] dark:text-[#FF5A43]" />
            <h1 className="font-display text-lg font-bold">Explore Loop</h1>
          </div>
          {rawQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Clear search
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search creators, posts, videos, or #hashtags..."
            aria-label="Search creators, posts, videos, and hashtags"
            className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {filters.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Quick Trending Hashtags Row */}
        {hashtagStats.length > 0 && (
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pt-1 text-xs">
            <span className="text-zinc-400 font-medium shrink-0 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#E8452E]" />
              Trending:
            </span>
            {hashtagStats.slice(0, 8).map((item) => (
              <button
                key={item.tag}
                type="button"
                onClick={() => {
                  setSearchQuery(`#${item.tag}`);
                  if (filter === 'creators') setFilter('all');
                }}
                className="shrink-0 font-semibold text-zinc-700 dark:text-zinc-300 hover:text-[#E8452E] dark:hover:text-[#FF5A43] transition-colors"
              >
                #{item.tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-zinc-500">
          <Loader2 className="w-5 h-5 animate-spin" />
          Searching Loop...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Hashtags Section */}
          {(filter === 'hashtags' || (filter === 'all' && rawQuery && matchedHashtags.length > 0)) && (
            <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                  <Hash className="w-4 h-4 text-[#E8452E]" />
                  Hashtags ({matchedHashtags.length})
                </h2>
              </div>
              {matchedHashtags.length === 0 ? (
                <p className="p-6 text-center text-sm text-zinc-500">
                  No hashtags match &ldquo;{searchQuery}&rdquo;.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {matchedHashtags.slice(0, filter === 'hashtags' ? 30 : 4).map((item) => (
                    <div
                      key={item.tag}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery(`#${item.tag}`);
                          setFilter('all');
                        }}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[#E8452E] dark:hover:text-[#FF5A43]">
                          #{item.tag}
                        </p>
                        <p className="text-xs text-zinc-500 font-mono-nums">
                          {item.count} {item.count === 1 ? 'entry' : 'entries'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onHashtagInFeed(item.tag)}
                        className="min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Open in Feed
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Creators Section */}
          {(filter === 'creators' || (filter === 'all' && (rawQuery ? matchedCreators.length > 0 : true))) && (
            <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-bold">
                  Creators ({matchedCreators.length})
                </h2>
                {filter === 'all' && matchedCreators.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setFilter('creators')}
                    className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] hover:underline"
                  >
                    See all
                  </button>
                )}
              </div>
              {matchedCreators.length === 0 ? (
                <p className="p-6 text-center text-sm text-zinc-500">
                  No creators match &ldquo;{searchQuery}&rdquo;.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {matchedCreators
                    .slice(0, filter === 'creators' ? 30 : rawQuery ? 5 : 3)
                    .map((creator) => {
                      const isFollowing = followingIds.has(creator.uid);
                      const isPending = pendingFollowIds.has(creator.uid);
                      return (
                        <div
                          key={creator.uid}
                          className="flex items-center justify-between gap-3 p-3.5"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenProfile(creator.uid, creator.username)}
                            className="flex items-center gap-3 min-w-0 text-left flex-1"
                          >
                            <Avatar
                              src={creator.avatarUrl}
                              name={creator.displayName}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold truncate">
                                  {creator.displayName}
                                </span>
                                {creator.isPrivate && (
                                  <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-xs text-zinc-500 truncate">
                                @{creator.username}
                                {creator.bio ? ` · ${creator.bio}` : ''}
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleFollow(creator)}
                            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                              isFollowing
                                ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                : isPending
                                ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                                : 'bg-[#E8452E] text-white'
                            }`}
                          >
                            {isFollowing ? 'Following' : isPending ? 'Requested' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </section>
          )}

          {/* Videos List (when Videos filter is chosen) */}
          {filter === 'videos' && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold px-1">
                Videos &amp; Shorts ({matchedVideos.length})
              </h2>
              {matchedVideos.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center text-sm text-zinc-500">
                  No videos match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {matchedVideos.map((vid) => (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => (vid.format === 'short' ? onOpenShort() : onOpenVideo(vid))}
                      className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                    >
                      <div className="relative aspect-video bg-zinc-900 overflow-hidden">
                        <img
                          src={vid.thumbnailUrl || vid.samplePosterUrl}
                          alt={vid.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                          {vid.format === 'short' ? (
                            <>
                              <Clapperboard className="w-3 h-3" /> Short
                            </>
                          ) : (
                            <>
                              <Film className="w-3 h-3" /> Video
                            </>
                          )}
                        </span>
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-white text-[11px] font-mono-nums font-semibold">
                          {formatDuration(vid.durationSec)}
                        </span>
                      </div>
                      <div className="p-3.5 space-y-1">
                        <p className="font-display text-sm font-bold line-clamp-2">{vid.title}</p>
                        <p className="text-xs text-zinc-500">
                          @{vid.authorUsername} · {formatCount(vid.viewsCount)} views ·{' '}
                          {formatRelativeTime(vid.createdAt)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Posts List (when Posts filter is chosen) */}
          {filter === 'posts' && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold px-1">
                Posts ({matchedPosts.length})
              </h2>
              {matchedPosts.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center text-sm text-zinc-500">
                  No posts match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {matchedPosts.map((post) => {
                    const thumb = post.media[0]?.url;
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => onOpenPost(post)}
                        className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                      >
                        <div className="relative aspect-[4/3] bg-zinc-900 overflow-hidden">
                          {thumb && (
                            <img
                              src={thumb}
                              alt={post.caption.slice(0, 60)}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          )}
                          {post.media.length > 1 && (
                            <span className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/70 text-white inline-flex items-center justify-center">
                              <Layers className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="p-3.5 space-y-1.5">
                          <p className="text-xs font-semibold">@{post.authorUsername}</p>
                          <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2">
                            {post.caption}
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono-nums">
                            {formatCount(post.likesCount)} likes ·{' '}
                            {formatCount(post.commentsCount)} comments
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Trending Media Grid (All mode) */}
          {filter === 'all' && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-sm font-bold">
                  {rawQuery
                    ? `Matching media (${trendingEntries.length})`
                    : 'Trending across Loop'}
                </h2>
                <span className="text-xs text-zinc-500">Ranked by engagement</span>
              </div>

              {trendingEntries.length === 0 ? (
                <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center text-sm text-zinc-500">
                  No posts or videos match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                  {trendingEntries.map((entry) => {
                    if (entry.kind === 'post') {
                      const { post } = entry;
                      const thumb = post.media[0]?.url;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => onOpenPost(post)}
                          aria-label={`Open post by ${post.authorUsername}`}
                          className="group relative aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-900 text-white text-left"
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={post.caption.slice(0, 60)}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full p-3 flex items-center justify-center bg-zinc-800 text-xs">
                              {post.caption}
                            </div>
                          )}

                          {post.media.length > 1 && (
                            <span className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/65 backdrop-blur-sm inline-flex items-center justify-center">
                              <Layers className="w-3.5 h-3.5" />
                            </span>
                          )}

                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity p-2.5 flex flex-col justify-end">
                            <p className="text-[11px] font-semibold truncate">
                              @{post.authorUsername}
                            </p>
                            <div className="flex items-center gap-2.5 text-[10px] font-mono-nums text-white/85">
                              <span className="inline-flex items-center gap-1">
                                <Heart className="w-3 h-3" />
                                {formatCount(post.likesCount)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MessageCircle className="w-3 h-3" />
                                {formatCount(post.commentsCount)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    }

                    const { video } = entry;
                    const thumb = video.thumbnailUrl || video.samplePosterUrl;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() =>
                          video.format === 'short' ? onOpenShort() : onOpenVideo(video)
                        }
                        aria-label={`Play ${video.title}`}
                        className="group relative aspect-square rounded-xl sm:rounded-2xl overflow-hidden bg-zinc-900 text-white text-left"
                      >
                        <img
                          src={thumb}
                          alt={video.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />

                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-black/70 backdrop-blur-sm text-[10px] font-mono-nums font-semibold inline-flex items-center gap-1">
                          <Play className="w-3 h-3 fill-current" />
                          {video.format === 'short'
                            ? 'Short'
                            : formatDuration(video.durationSec)}
                        </span>

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent p-2.5 flex flex-col justify-end">
                          <p className="text-xs font-semibold line-clamp-1">{video.title}</p>
                          <p className="text-[10px] text-white/80 truncate font-mono-nums">
                            @{video.authorUsername} · {formatCount(video.viewsCount)} views
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
