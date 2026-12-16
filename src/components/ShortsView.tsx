import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_SHORTS, SAMPLE_USERS } from '../data/sampleData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { UserProfile, VideoItem } from '../types';
import { formatCount } from '../utils/format';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

interface ShortsViewProps {
  newlyCreatedShort: VideoItem | null;
  lastCommentEvent?: { targetId: string; kind: 'post' | 'short' | 'video'; delta: number; seq: number } | null;
  onOpenComments: (shortItem: VideoItem) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onCreateShort: () => void;
  onReportShort?: (shortItem: VideoItem) => void;
  defaultMuted?: boolean;
}

interface ShortSlideProps {
  shortItem: VideoItem;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenComments: (shortItem: VideoItem) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onDeleteShort?: (shortItem: VideoItem) => void;
  onShareShort: (shortItem: VideoItem) => void;
  onReportShort?: (shortItem: VideoItem) => void;
  registerNode: (id: string, el: HTMLDivElement | null) => void;
}

function ShortSlide({
  shortItem,
  isActive,
  muted,
  onToggleMute,
  onOpenComments,
  onOpenProfile,
  onDeleteShort,
  onShareShort,
  onReportShort,
  registerNode,
}: ShortSlideProps) {
  const {
    firebaseUser,
    followingIds,
    pendingFollowIds,
    likedVideoIds,
    toggleFollow,
    toggleLikeVideo,
  } = useAuth();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  const isOwn = firebaseUser?.uid === shortItem.authorId;
  const isLiked = likedVideoIds.has(shortItem.id);
  const isFollowing = followingIds.has(shortItem.authorId);
  const isPending = pendingFollowIds.has(shortItem.authorId);

  const sampleUserMap: Record<string, UserProfile> = Object.fromEntries(
    SAMPLE_USERS.map((u) => [u.uid, u])
  );
  const targetAuthor: UserProfile = sampleUserMap[shortItem.authorId] || {
    uid: shortItem.authorId,
    username: shortItem.authorUsername,
    displayName: shortItem.authorDisplayName,
    bio: '',
    avatarUrl: shortItem.authorAvatarUrl,
    links: [],
    isPrivate: shortItem.visibility === 'followers',
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    createdAt: shortItem.createdAt,
    updatedAt: shortItem.updatedAt,
    isSample: shortItem.isSample,
  };

  // Autoplay only the active real video clip
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !paused) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isActive, paused]);

  // Reset pause state when sliding away
  useEffect(() => {
    if (!isActive) setPaused(false);
  }, [isActive]);

  // Smooth progress timer for sample kinetic reels without .mp4 file
  useEffect(() => {
    if (shortItem.videoUrl || !isActive || paused) return;
    const totalMs = Math.max(4, shortItem.durationSec) * 1000;
    const stepMs = 100;
    const delta = (stepMs / totalMs) * 100;
    const timer = setInterval(() => {
      setProgress((p) => (p + delta >= 100 ? 0 : p + delta));
    }, stepMs);
    return () => clearInterval(timer);
  }, [shortItem.videoUrl, shortItem.durationSec, isActive, paused]);

  const handleShare = async () => {
    const url = `${window.location.origin}${window.location.pathname}#short=${shortItem.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: shortItem.title, text: shortItem.caption, url });
      } else {
        await navigator.clipboard.writeText(url);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onShareShort(shortItem);
    } catch {
      // cancelled
    }
  };

  return (
    <div
      ref={(el) => registerNode(shortItem.id, el)}
      data-short-id={shortItem.id}
      className="snap-start snap-always h-full w-full flex items-center justify-center py-2 sm:py-3"
    >
      <div className="relative h-full w-full max-w-[420px] rounded-2xl sm:rounded-3xl overflow-hidden bg-zinc-950 text-white border border-zinc-800/80 shadow-xl select-none">
        {/* Video or Sample Kinetic Reel */}
        {shortItem.videoUrl ? (
          <video
            ref={videoRef}
            src={shortItem.videoUrl}
            poster={shortItem.thumbnailUrl || undefined}
            loop
            playsInline
            muted={muted}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) setProgress((v.currentTime / v.duration) * 100);
            }}
            onClick={() => setPaused((p) => !p)}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Play short' : 'Pause short'}
            className="relative w-full h-full overflow-hidden block text-left"
          >
            <img
              src={shortItem.samplePosterUrl || shortItem.thumbnailUrl}
              alt={shortItem.title}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover transition-transform duration-[6000ms] ease-linear ${
                isActive && !paused ? 'scale-110' : 'scale-100'
              }`}
            />
          </button>
        )}

        {/* Scrim */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/80 pointer-events-none" />

        {/* Paused Center Indicator */}
        {paused && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="w-14 h-14 rounded-full bg-black/60 backdrop-blur-sm text-white flex items-center justify-center">
              <Play className="w-6 h-6 fill-current ml-0.5" />
            </span>
          </div>
        )}

        {/* Top Bar */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10">
          <span className="text-xs font-mono-nums bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-lg text-white/90">
            {shortItem.durationSec}s{shortItem.isSample ? ' · Sample' : ''}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Play' : 'Pause'}
              className="min-w-[38px] min-h-[38px] rounded-full bg-black/50 backdrop-blur-sm text-white inline-flex items-center justify-center"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute short' : 'Mute short'}
              className="min-w-[38px] min-h-[38px] rounded-full bg-black/50 backdrop-blur-sm text-white inline-flex items-center justify-center"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {!isOwn && onReportShort && (
              <button
                type="button"
                onClick={() => onReportShort(shortItem)}
                aria-label="Report short"
                title="Report short"
                className="min-w-[38px] min-h-[38px] rounded-full bg-black/50 backdrop-blur-sm text-white hover:bg-[#E8452E]/80 inline-flex items-center justify-center"
              >
                <Flag className="w-4 h-4" />
              </button>
            )}
            {isOwn && onDeleteShort && !shortItem.isSample && (
              <button
                type="button"
                onClick={() => onDeleteShort(shortItem)}
                aria-label="Delete short"
                className="min-w-[38px] min-h-[38px] rounded-full bg-black/50 backdrop-blur-sm text-white hover:bg-red-600/80 inline-flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Right Action Column */}
        <div className="absolute right-3 bottom-16 z-10 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => toggleLikeVideo(shortItem)}
            aria-label={isLiked ? 'Unlike short' : 'Like short'}
            className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center"
          >
            <span
              className={`w-11 h-11 rounded-full backdrop-blur-sm inline-flex items-center justify-center transition-colors ${
                isLiked ? 'bg-[#E8452E] text-white' : 'bg-black/50 text-white hover:bg-black/70'
              }`}
            >
              <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
            </span>
            <span className="text-[11px] font-mono-nums font-semibold drop-shadow">
              {formatCount(shortItem.likesCount)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(shortItem)}
            aria-label="Comments on short"
            className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center"
          >
            <span className="w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-sm text-white inline-flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-mono-nums font-semibold drop-shadow">
              {formatCount(shortItem.commentsCount)}
            </span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share short"
            className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center"
          >
            <span className="w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-sm text-white inline-flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-mono-nums font-semibold drop-shadow">
              {copied ? 'Copied' : formatCount(shortItem.sharesCount)}
            </span>
          </button>
        </div>

        {/* Bottom Overlay Metadata */}
        <div className="absolute bottom-4 left-3.5 right-16 z-10 space-y-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenProfile(shortItem.authorId, shortItem.authorUsername)}
              className="flex items-center gap-2 min-w-0 text-left"
            >
              <Avatar
                src={shortItem.authorAvatarUrl}
                name={shortItem.authorDisplayName}
                size="sm"
              />
              <span className="text-sm font-semibold truncate drop-shadow">
                @{shortItem.authorUsername}
              </span>
            </button>
            {!isOwn && (
              <button
                type="button"
                onClick={() => toggleFollow(targetAuthor)}
                className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                  isFollowing
                    ? 'bg-white/20 text-white'
                    : isPending
                    ? 'bg-white/15 text-white/80'
                    : 'bg-[#E8452E] text-white'
                }`}
              >
                {isFollowing ? 'Following' : isPending ? 'Requested' : 'Follow'}
              </button>
            )}
          </div>

          <p className="font-display text-sm font-bold leading-snug drop-shadow">
            {shortItem.title}
          </p>
          {shortItem.caption && (
            <p className="text-xs text-white/85 line-clamp-2 leading-relaxed">
              <RichCaption text={shortItem.caption} />
            </p>
          )}
        </div>

        {/* Bottom Progress Line */}
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20 z-20">
          <div
            className="h-full bg-[#FF5A43] transition-[width] duration-100 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}

export function ShortsView({
  newlyCreatedShort,
  lastCommentEvent,
  onOpenComments,
  onOpenProfile,
  onCreateShort,
  onReportShort,
  defaultMuted = true,
}: ShortsViewProps) {
  const { authReady, firebaseUser, profile, blockedIds, mutedIds } = useAuth();
  const [shorts, setShorts] = useState<VideoItem[]>(SAMPLE_SHORTS);
  const [activeId, setActiveId] = useState<string>(SAMPLE_SHORTS[0]?.id || '');
  const [muted, setMuted] = useState(defaultMuted);
  const [loading, setLoading] = useState(true);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    setMuted(defaultMuted);
  }, [defaultMuted]);

  const visibleShorts = useMemo(
    () => shorts.filter((s) => !blockedIds.has(s.authorId) && !mutedIds.has(s.authorId)),
    [shorts, blockedIds, mutedIds]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const registerNode = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeMapRef.current.set(id, el);
    else nodeMapRef.current.delete(id);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoading(true);
    getDocs(
      query(
        collection(db, 'videos'),
        where('format', '==', 'short'),
        where('visibility', '==', 'public'),
        orderBy('createdAt', 'desc'),
        orderBy(documentId()),
        limit(6)
      )
    )
      .then((snap) => {
        if (cancelled) return;
        const live: VideoItem[] = [];
        snap.forEach((d) => live.push({ ...(d.data() as Omit<VideoItem, 'id'>), id: d.id }));
        const merged = [...live, ...SAMPLE_SHORTS];
        setShorts(merged);
        if (merged[0]) setActiveId(merged[0].id);
        setLastCursor(snap.docs[snap.docs.length - 1] ?? null);
        setHasMore(snap.docs.length === 6);
      })
      .catch(() => {
        // Fallback without composite index
        getDocs(query(collection(db, 'videos'), where('visibility', '==', 'public'), limit(12)))
          .then((snap) => {
            if (cancelled) return;
            const live: VideoItem[] = [];
            snap.forEach((d) => {
              const v = d.data() as Omit<VideoItem, 'id'>;
              if (v.format === 'short') live.push({ ...v, id: d.id });
            });
            const merged = [...live, ...SAMPLE_SHORTS];
            setShorts(merged);
            if (merged[0]) setActiveId(merged[0].id);
          })
          .catch(() => {
            if (!cancelled) setShorts(SAMPLE_SHORTS);
          });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady]);

  useEffect(() => {
    if (!newlyCreatedShort || newlyCreatedShort.format !== 'short') return;
    setShorts((prev) => {
      if (prev.some((s) => s.id === newlyCreatedShort.id)) return prev;
      return [newlyCreatedShort, ...prev];
    });
    setActiveId(newlyCreatedShort.id);
    containerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [newlyCreatedShort]);

  useEffect(() => {
    if (!lastCommentEvent || lastCommentEvent.kind !== 'short') return;
    setShorts((prev) =>
      prev.map((s) =>
        s.id === lastCommentEvent.targetId
          ? { ...s, commentsCount: Math.max(0, s.commentsCount + lastCommentEvent.delta) }
          : s
      )
    );
  }, [lastCommentEvent]);

  // Track visible short via IntersectionObserver
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = entry.target.getAttribute('data-short-id');
            if (id) setActiveId(id);
          }
        }
      },
      { root, threshold: 0.6 }
    );

    nodeMapRef.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [visibleShorts]);

  const scrollByIndex = useCallback(
    (delta: number) => {
      const idx = visibleShorts.findIndex((s) => s.id === activeId);
      const nextIdx = Math.min(visibleShorts.length - 1, Math.max(0, idx + delta));
      const target = visibleShorts[nextIdx];
      if (!target) return;
      const el = nodeMapRef.current.get(target.id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [visibleShorts, activeId]
  );

  // Keyboard ArrowUp / ArrowDown navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollByIndex(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollByIndex(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scrollByIndex]);

  const handleLoadMore = async () => {
    if (!lastCursor) return;
    try {
      const snap = await getDocs(
        query(
          collection(db, 'videos'),
          where('format', '==', 'short'),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          orderBy(documentId()),
          startAfter(lastCursor),
          limit(6)
        )
      );
      const next: VideoItem[] = [];
      snap.forEach((d) => next.push({ ...(d.data() as Omit<VideoItem, 'id'>), id: d.id }));
      setLastCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === 6);
      setShorts((prev) => {
        const live = prev.filter((s) => !s.isSample);
        const samples = prev.filter((s) => s.isSample);
        return [...live, ...next, ...samples];
      });
    } catch {
      setHasMore(false);
    }
  };

  const handleDeleteShort = async (shortItem: VideoItem) => {
    if (!profile || shortItem.authorId !== profile.uid || shortItem.isSample) return;
    try {
      await deleteDoc(doc(db, 'videos', shortItem.id));
      setShorts((prev) => prev.filter((s) => s.id !== shortItem.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${shortItem.id}`);
    }
  };

  const handleShareShort = async (shortItem: VideoItem) => {
    setShorts((prev) =>
      prev.map((s) => (s.id === shortItem.id ? { ...s, sharesCount: s.sharesCount + 1 } : s))
    );
    if (!shortItem.isSample && firebaseUser) {
      updateDoc(doc(db, 'videos', shortItem.id), {
        sharesCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  if (loading && visibleShorts.length === 0) {
    return (
      <div className="h-[calc(100dvh-8rem)] flex items-center justify-center text-sm text-zinc-500 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        Loading Shorts...
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100dvh-8.2rem)] lg:h-[calc(100vh-5.5rem)] w-full flex items-center justify-center">
      {/* Top Right Create Short Button */}
      <button
        type="button"
        onClick={onCreateShort}
        className="absolute top-2 right-2 z-20 min-h-[38px] px-3 rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg hover:opacity-95"
      >
        <Plus className="w-3.5 h-3.5" />
        New Short
      </button>

      {/* Vertical Snap Feed */}
      <div
        ref={containerRef}
        aria-label="Shorts vertical swipe feed"
        className="h-full w-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
      >
        {visibleShorts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
            <Clapperboard className="w-10 h-10 text-zinc-400" />
            <p className="font-display text-lg font-bold">No Shorts yet</p>
            <button
              type="button"
              onClick={onCreateShort}
              className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-sm font-semibold"
            >
              Upload a Short
            </button>
          </div>
        ) : (
          visibleShorts.map((item) => (
            <ShortSlide
              key={item.id}
              shortItem={item}
              isActive={activeId === item.id}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onOpenComments={onOpenComments}
              onOpenProfile={onOpenProfile}
              onDeleteShort={handleDeleteShort}
              onShareShort={handleShareShort}
              onReportShort={onReportShort}
              registerNode={registerNode}
            />
          ))
        )}

        {hasMore && (
          <div className="snap-start py-6 flex justify-center">
            <button
              type="button"
              onClick={handleLoadMore}
              className="min-h-[44px] px-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold"
            >
              Load more Shorts
            </button>
          </div>
        )}
      </div>

      {/* Desktop Up/Down Stepper */}
      <div className="hidden sm:flex flex-col gap-2 absolute right-3 top-1/2 -translate-y-1/2 z-20">
        <button
          type="button"
          onClick={() => scrollByIndex(-1)}
          aria-label="Previous short"
          className="min-w-[40px] min-h-[40px] rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center shadow-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => scrollByIndex(1)}
          aria-label="Next short"
          className="min-w-[40px] min-h-[40px] rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center shadow-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
