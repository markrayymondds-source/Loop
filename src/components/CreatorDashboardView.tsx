import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  BarChart3,
  Clock,
  Eye,
  Film,
  Heart,
  Layers,
  Loader2,
  Plus,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import type { FollowRecord, Post, Story, VideoItem } from '../types';
import { formatCount, formatDuration, formatRelativeTime, toMillis } from '../utils/format';

interface CreatorDashboardViewProps {
  onBack: () => void;
  onOpenPost: (post: Post) => void;
  onOpenVideo: (video: VideoItem) => void;
  onOpenShort: () => void;
  onCreatePost: () => void;
  onCreateVideo: () => void;
}

type ContentFilter = 'all' | 'posts' | 'shorts' | 'videos';

type RankedItem =
  | { kind: 'post'; id: string; score: number; views: number; engagements: number; post: Post }
  | {
      kind: 'short' | 'video';
      id: string;
      score: number;
      views: number;
      engagements: number;
      video: VideoItem;
    };

export function CreatorDashboardView({
  onBack,
  onOpenPost,
  onOpenVideo,
  onOpenShort,
  onCreatePost,
  onCreateVideo,
}: CreatorDashboardViewProps) {
  const { firebaseUser, profile, openAuthModal } = useAuth();

  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<Post[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [followers, setFollowers] = useState<FollowRecord[]>([]);
  const [filter, setFilter] = useState<ContentFilter>('all');

  useEffect(() => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const uid = firebaseUser.uid;

    Promise.all([
      getDocs(query(collection(db, 'posts'), where('authorId', '==', uid), limit(50))).catch(
        () => null
      ),
      getDocs(query(collection(db, 'videos'), where('authorId', '==', uid), limit(50))).catch(
        () => null
      ),
      getDocs(query(collection(db, 'stories'), where('authorId', '==', uid), limit(50))).catch(
        () => null
      ),
      getDocs(
        query(
          collection(db, 'follows'),
          where('followingId', '==', uid),
          where('status', '==', 'accepted'),
          limit(100)
        )
      ).catch(() => null),
    ])
      .then(([postsSnap, videosSnap, storiesSnap, followsSnap]) => {
        if (cancelled) return;
        if (postsSnap) {
          const rows: Post[] = [];
          postsSnap.forEach((d) => rows.push({ ...(d.data() as Omit<Post, 'id'>), id: d.id }));
          setPosts(rows);
        }
        if (videosSnap) {
          const rows: VideoItem[] = [];
          videosSnap.forEach((d) =>
            rows.push({ ...(d.data() as Omit<VideoItem, 'id'>), id: d.id })
          );
          setVideos(rows);
        }
        if (storiesSnap) {
          const rows: Story[] = [];
          storiesSnap.forEach((d) => rows.push({ ...(d.data() as Omit<Story, 'id'>), id: d.id }));
          setStories(rows);
        }
        if (followsSnap) {
          const rows: FollowRecord[] = [];
          followsSnap.forEach((d) =>
            rows.push({ ...(d.data() as Omit<FollowRecord, 'id'>), id: d.id })
          );
          setFollowers(rows);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  const metrics = useMemo(() => {
    const videoViews = videos.reduce((sum, v) => sum + (v.viewsCount || 0), 0);
    const storyViews = stories.reduce((sum, s) => sum + (s.viewsCount || 0), 0);
    const totalViews = videoViews + storyViews;

    // Estimate watch time assuming ~65% avg retention on video views
    const watchTimeSec = videos.reduce(
      (sum, v) => sum + Math.round((v.viewsCount || 0) * Math.min(v.durationSec, 3600) * 0.65),
      0
    );

    const postEngagements = posts.reduce(
      (sum, p) =>
        sum + (p.likesCount || 0) + (p.commentsCount || 0) + (p.sharesCount || 0) + (p.savesCount || 0),
      0
    );
    const videoEngagements = videos.reduce(
      (sum, v) => sum + (v.likesCount || 0) + (v.commentsCount || 0) + (v.sharesCount || 0),
      0
    );
    const totalEngagements = postEngagements + videoEngagements;

    const nowMs = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const newFollowers7d = followers.filter(
      (f) => nowMs - toMillis(f.createdAt) <= sevenDaysMs
    ).length;

    return {
      totalViews,
      watchTimeSec,
      totalEngagements,
      newFollowers7d,
      followersTotal: Math.max(profile?.followersCount || 0, followers.length),
    };
  }, [posts, videos, stories, followers, profile?.followersCount]);

  // 7-day follower growth buckets
  const growthDays = useMemo(() => {
    const days: { label: string; count: number }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let i = 6; i >= 0; i--) {
      const start = new Date(today.getTime() - i * 86400000);
      const end = new Date(start.getTime() + 86400000);
      const label = start.toLocaleDateString(undefined, { weekday: 'short' });
      const count = followers.filter((f) => {
        const ms = toMillis(f.createdAt);
        return ms >= start.getTime() && ms < end.getTime();
      }).length;
      days.push({ label, count });
    }
    return days;
  }, [followers]);

  const maxDayCount = Math.max(1, ...growthDays.map((d) => d.count));

  const topContent: RankedItem[] = useMemo(() => {
    const list: RankedItem[] = [];
    if (filter === 'all' || filter === 'posts') {
      posts.forEach((post) => {
        const eng = post.likesCount + post.commentsCount + post.sharesCount + post.savesCount;
        list.push({
          kind: 'post',
          id: `p_${post.id}`,
          score: eng * 3,
          views: 0,
          engagements: eng,
          post,
        });
      });
    }
    videos.forEach((video) => {
      if (filter === 'posts') return;
      if (filter === 'shorts' && video.format !== 'short') return;
      if (filter === 'videos' && video.format !== 'long') return;
      const eng = video.likesCount + video.commentsCount + video.sharesCount;
      list.push({
        kind: video.format === 'short' ? 'short' : 'video',
        id: `v_${video.id}`,
        score: video.viewsCount + eng * 3,
        views: video.viewsCount,
        engagements: eng,
        video,
      });
    });
    return list.sort((a, b) => b.score - a.score);
  }, [posts, videos, filter]);

  const formatWatchTime = (sec: number) => {
    if (sec < 60) return `${sec}s`;
    const mins = Math.round(sec / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = (mins / 60).toFixed(1);
    return `${hrs}h`;
  };

  if (!firebaseUser || !profile) {
    return (
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-8 text-center space-y-4">
        <BarChart3 className="w-10 h-10 mx-auto text-[#E8452E]" />
        <h1 className="font-display text-xl font-bold">Creator Dashboard</h1>
        <p className="text-sm text-zinc-500 max-w-sm mx-auto">
          Sign in to track views, watch time, follower growth, and top content across your Loop uploads.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('Sign in to view your Creator Dashboard.')}
          className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
        >
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h1 className="font-display text-xl font-bold">Creator Dashboard</h1>
            <p className="text-xs text-zinc-500">@{profile.username} · Live Firestore analytics</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCreatePost}
            className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            New post
          </button>
          <button
            type="button"
            onClick={onCreateVideo}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Film className="w-3.5 h-3.5" />
            Upload video
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-500">
          <Loader2 className="w-5 h-5 animate-spin" />
          Computing creator analytics...
        </div>
      ) : (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Total views</span>
                <Eye className="w-4 h-4 text-[#E8452E]" />
              </div>
              <p className="font-display text-2xl font-bold font-mono-nums">
                {formatCount(metrics.totalViews)}
              </p>
              <p className="text-[11px] text-zinc-400">
                {videos.length} videos · {stories.length} stories
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Est. watch time</span>
                <Clock className="w-4 h-4 text-[#E8452E]" />
              </div>
              <p className="font-display text-2xl font-bold font-mono-nums">
                {formatWatchTime(metrics.watchTimeSec)}
              </p>
              <p className="text-[11px] text-zinc-400">Shorts &amp; long-form</p>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Followers</span>
                <Users className="w-4 h-4 text-[#E8452E]" />
              </div>
              <p className="font-display text-2xl font-bold font-mono-nums">
                {formatCount(metrics.followersTotal)}
              </p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                +{metrics.newFollowers7d} in last 7 days
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Engagements</span>
                <Heart className="w-4 h-4 text-[#E8452E]" />
              </div>
              <p className="font-display text-2xl font-bold font-mono-nums">
                {formatCount(metrics.totalEngagements)}
              </p>
              <p className="text-[11px] text-zinc-400">Likes, comments, shares &amp; saves</p>
            </div>
          </div>

          {/* 7-Day Follower Growth Chart */}
          <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#E8452E]" />
                <h2 className="font-display text-sm font-bold">Follower growth (last 7 days)</h2>
              </div>
              <span className="text-xs font-mono-nums text-zinc-500">
                {metrics.newFollowers7d} new followers
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-4">
              {growthDays.map((day, idx) => {
                const heightPct = Math.max(8, Math.round((day.count / maxDayCount) * 100));
                return (
                  <div key={idx} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[10px] font-mono-nums text-zinc-500">
                      {day.count > 0 ? `+${day.count}` : '0'}
                    </span>
                    <div className="w-full max-w-[36px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all ${
                          day.count > 0
                            ? 'bg-[#E8452E] dark:bg-[#FF5A43]'
                            : 'bg-zinc-200 dark:bg-zinc-800'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-zinc-500">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Top Content Table */}
          <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm font-bold">
                Top content ({topContent.length})
              </h2>
              <div className="flex items-center gap-1">
                {(['all', 'posts', 'shorts', 'videos'] as ContentFilter[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
                      filter === tab
                        ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                        : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {topContent.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="font-display text-sm font-bold">No published content yet</p>
                <p className="text-xs text-zinc-500">
                  Publish your first post, Short, or long-form video to track views and engagement here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {topContent.map((item) => {
                  if (item.kind === 'post') {
                    const p = item.post;
                    const thumb = p.media[0]?.url;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onOpenPost(p)}
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-11 rounded-lg overflow-hidden bg-zinc-900 shrink-0 flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={p.caption.slice(0, 40)}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Layers className="w-4 h-4 text-zinc-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">
                              {p.caption || 'Carousel post'}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              Post · {formatRelativeTime(p.createdAt)}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono-nums text-xs">
                          <p className="font-semibold">{formatCount(item.engagements)} eng.</p>
                          <p className="text-[11px] text-zinc-500">
                            {formatCount(p.likesCount)} likes · {formatCount(p.commentsCount)} cmt
                          </p>
                        </div>
                      </button>
                    );
                  }

                  const v = item.video;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => (v.format === 'short' ? onOpenShort() : onOpenVideo(v))}
                      className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-11 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                          <img
                            src={v.thumbnailUrl || v.samplePosterUrl}
                            alt={v.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{v.title}</p>
                          <p className="text-[11px] text-zinc-500">
                            {v.format === 'short' ? 'Short' : 'Video'} · {formatDuration(v.durationSec)} ·{' '}
                            {formatRelativeTime(v.createdAt)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 font-mono-nums text-xs">
                        <p className="font-semibold">{formatCount(v.viewsCount)} views</p>
                        <p className="text-[11px] text-zinc-500">
                          {formatCount(v.likesCount)} likes · {formatCount(v.commentsCount)} cmt
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
