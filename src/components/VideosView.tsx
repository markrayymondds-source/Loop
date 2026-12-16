import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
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
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Film,
  Flag,
  FolderPlus,
  Heart,
  ListPlus,
  ListVideo,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_PLAYLISTS, SAMPLE_USERS, SAMPLE_VIDEOS } from '../data/sampleData';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Playlist, UserProfile, VideoItem } from '../types';
import { formatCount, formatDuration, formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';
import { RichCaption } from './RichCaption';

interface VideosViewProps {
  newlyCreatedVideo: VideoItem | null;
  initialSelectedVideo?: VideoItem | null;
  onClearInitialSelectedVideo?: () => void;
  lastCommentEvent?: {
    targetId: string;
    kind: 'post' | 'short' | 'video';
    delta: number;
    seq: number;
  } | null;
  onOpenComments: (video: VideoItem) => void;
  onOpenProfile: (uid: string, username: string) => void;
  onHashtagClick: (tag: string) => void;
  onCreateVideo: () => void;
  onReportVideo?: (video: VideoItem) => void;
}

type VideosSubTab = 'catalog' | 'watchLater' | 'playlists';
const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2] as const;
const PAGE_SIZE = 6;

export function VideosView({
  newlyCreatedVideo,
  initialSelectedVideo,
  onClearInitialSelectedVideo,
  lastCommentEvent,
  onOpenComments,
  onOpenProfile,
  onHashtagClick,
  onCreateVideo,
  onReportVideo,
}: VideosViewProps) {
  const {
    authReady,
    firebaseUser,
    profile,
    followingIds,
    pendingFollowIds,
    likedVideoIds,
    watchLaterIds,
    playlists,
    blockedIds,
    mutedIds,
    openAuthModal,
    toggleFollow,
    toggleLikeVideo,
    toggleWatchLater,
    createPlaylist,
    toggleVideoInPlaylist,
    deletePlaylist,
  } = useAuth();

  const [subTab, setSubTab] = useState<VideosSubTab>('catalog');
  const [videos, setVideos] = useState<VideoItem[]>(SAMPLE_VIDEOS);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(
    initialSelectedVideo?.id ?? null
  );
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [newPlaylistPublic, setNewPlaylistPublic] = useState(true);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [showCreatePlaylistForm, setShowCreatePlaylistForm] = useState(false);
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Player state
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const viewedInSessionRef = useRef<Set<string>>(new Set());

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [actualDuration, setActualDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Fetch initial long-form videos
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoading(true);
    getDocs(
      query(
        collection(db, 'videos'),
        where('format', '==', 'long'),
        where('visibility', '==', 'public'),
        orderBy('createdAt', 'desc'),
        orderBy(documentId()),
        limit(PAGE_SIZE)
      )
    )
      .then((snap) => {
        if (cancelled) return;
        const live: VideoItem[] = [];
        snap.forEach((d) => live.push({ ...(d.data() as Omit<VideoItem, 'id'>), id: d.id }));
        setVideos((prev) => {
          const map = new Map<string, VideoItem>();
          if (initialSelectedVideo) map.set(initialSelectedVideo.id, initialSelectedVideo);
          live.forEach((v) => map.set(v.id, v));
          SAMPLE_VIDEOS.forEach((v) => {
            if (!map.has(v.id)) map.set(v.id, v);
          });
          prev.forEach((v) => {
            if (!v.isSample && !map.has(v.id)) map.set(v.id, v);
          });
          return Array.from(map.values());
        });
        setLastCursor(snap.docs[snap.docs.length - 1] ?? null);
        setHasMore(snap.docs.length === PAGE_SIZE);
      })
      .catch(() => {
        // Fallback query without composite index
        getDocs(query(collection(db, 'videos'), where('visibility', '==', 'public'), limit(15)))
          .then((snap) => {
            if (cancelled) return;
            const live: VideoItem[] = [];
            snap.forEach((d) => {
              const v = d.data() as Omit<VideoItem, 'id'>;
              if (v.format === 'long') live.push({ ...v, id: d.id });
            });
            setVideos((prev) => {
              const map = new Map<string, VideoItem>();
              if (initialSelectedVideo) map.set(initialSelectedVideo.id, initialSelectedVideo);
              live.forEach((v) => map.set(v.id, v));
              SAMPLE_VIDEOS.forEach((v) => {
                if (!map.has(v.id)) map.set(v.id, v);
              });
              prev.forEach((v) => {
                if (!v.isSample && !map.has(v.id)) map.set(v.id, v);
              });
              return Array.from(map.values());
            });
          })
          .catch(() => {
            if (!cancelled) setVideos(SAMPLE_VIDEOS);
          });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, initialSelectedVideo]);

  // Accept incoming initial video (e.g. from Explore)
  useEffect(() => {
    if (!initialSelectedVideo) return;
    setVideos((prev) =>
      prev.some((v) => v.id === initialSelectedVideo.id)
        ? prev
        : [initialSelectedVideo, ...prev]
    );
    setSelectedVideoId(initialSelectedVideo.id);
    onClearInitialSelectedVideo?.();
  }, [initialSelectedVideo, onClearInitialSelectedVideo]);

  // Accept newly created video
  useEffect(() => {
    if (!newlyCreatedVideo || newlyCreatedVideo.format !== 'long') return;
    setVideos((prev) => {
      if (prev.some((v) => v.id === newlyCreatedVideo.id)) return prev;
      return [newlyCreatedVideo, ...prev];
    });
    setSelectedVideoId(newlyCreatedVideo.id);
    setSubTab('catalog');
  }, [newlyCreatedVideo]);

  // Sync comment count delta from CommentsModal
  useEffect(() => {
    if (!lastCommentEvent || lastCommentEvent.kind !== 'video') return;
    setVideos((prev) =>
      prev.map((v) =>
        v.id === lastCommentEvent.targetId
          ? { ...v, commentsCount: Math.max(0, v.commentsCount + lastCommentEvent.delta) }
          : v
      )
    );
  }, [lastCommentEvent]);

  // Hydrate any missing Watch Later / Playlist video IDs from Firestore
  useEffect(() => {
    if (!authReady) return;
    const loadedIds = new Set(videos.map((v) => v.id));
    const missing = new Set<string>();
    watchLaterIds.forEach((id) => {
      if (!loadedIds.has(id)) missing.add(id);
    });
    playlists.forEach((pl) => {
      pl.videoIds.forEach((id) => {
        if (!loadedIds.has(id)) missing.add(id);
      });
    });
    if (missing.size === 0) return;

    let cancelled = false;
    Promise.all(
      Array.from(missing)
        .slice(0, 12)
        .map((id) => getDoc(doc(db, 'videos', id)).catch(() => null))
    ).then((snaps) => {
      if (cancelled) return;
      const fetched: VideoItem[] = [];
      snaps.forEach((s) => {
        if (s && s.exists()) {
          fetched.push({ ...(s.data() as Omit<VideoItem, 'id'>), id: s.id });
        }
      });
      if (fetched.length > 0) {
        setVideos((prev) => {
          const seen = new Set(prev.map((v) => v.id));
          return [...prev, ...fetched.filter((f) => !seen.has(f.id))];
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, watchLaterIds, playlists, videos]);

  const selectedVideo = useMemo(
    () => videos.find((v) => v.id === selectedVideoId) ?? null,
    [videos, selectedVideoId]
  );

  const playerDuration = useMemo(() => {
    if (!selectedVideo) return 0;
    return actualDuration > 0 ? actualDuration : Math.max(10, selectedVideo.durationSec || 60);
  }, [selectedVideo, actualDuration]);

  // Reset player & record view count when selecting a video
  useEffect(() => {
    setCurrentTime(0);
    setActualDuration(0);
    setPlaybackSpeed(1);
    setIsPlaying(Boolean(selectedVideo));
    setPlaylistModalOpen(false);

    if (!selectedVideo) return;
    if (!viewedInSessionRef.current.has(selectedVideo.id)) {
      viewedInSessionRef.current.add(selectedVideo.id);
      setVideos((prev) =>
        prev.map((v) =>
          v.id === selectedVideo.id ? { ...v, viewsCount: v.viewsCount + 1 } : v
        )
      );
      if (!selectedVideo.isSample && firebaseUser) {
        updateDoc(doc(db, 'videos', selectedVideo.id), {
          viewsCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  }, [selectedVideo?.id, firebaseUser]);

  // Sync HTML5 video play/pause, speed, mute
  useEffect(() => {
    const el = videoElRef.current;
    if (!el || !selectedVideo?.videoUrl) return;
    el.playbackRate = playbackSpeed;
    el.muted = muted;
    if (isPlaying) {
      el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [selectedVideo?.id, selectedVideo?.videoUrl, isPlaying, playbackSpeed, muted]);

  // Simulated playback clock when video has no .mp4 source (sample / poster-only)
  useEffect(() => {
    if (!selectedVideo || selectedVideo.videoUrl || !isPlaying) return;
    const stepSec = 0.25 * playbackSpeed;
    const timer = setInterval(() => {
      setCurrentTime((t) => Math.min(playerDuration, t + stepSec));
    }, 250);
    return () => clearInterval(timer);
  }, [selectedVideo, isPlaying, playbackSpeed, playerDuration]);

  useEffect(() => {
    if (!selectedVideo || selectedVideo.videoUrl || !isPlaying) return;
    if (currentTime >= playerDuration && playerDuration > 0) {
      setIsPlaying(false);
    }
  }, [selectedVideo, isPlaying, currentTime, playerDuration]);

  // Track browser fullscreen events
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    const target = playerContainerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      }
    } catch {
      // fullscreen blocked by browser/iframe policy
    }
  };

  const handleSeek = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(playerDuration, nextSec));
    setCurrentTime(clamped);
    if (videoElRef.current) {
      videoElRef.current.currentTime = clamped;
    }
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackSpeed(next);
  };

  const handleLoadMore = async () => {
    if (!lastCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'videos'),
          where('format', '==', 'long'),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          orderBy(documentId()),
          startAfter(lastCursor),
          limit(PAGE_SIZE)
        )
      );
      const next: VideoItem[] = [];
      snap.forEach((d) => next.push({ ...(d.data() as Omit<VideoItem, 'id'>), id: d.id }));
      setLastCursor(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        const live = prev.filter((v) => !v.isSample);
        const samples = prev.filter((v) => v.isSample);
        return [...live, ...next.filter((n) => !seen.has(n.id)), ...samples];
      });
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleShareVideo = async (video: VideoItem) => {
    const url = `${window.location.origin}${window.location.pathname}#video=${video.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, text: video.caption, url });
      } else {
        await navigator.clipboard.writeText(url);
      }
      setCopiedId(video.id);
      setTimeout(() => setCopiedId((c) => (c === video.id ? null : c)), 1800);
      setVideos((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, sharesCount: v.sharesCount + 1 } : v))
      );
      if (!video.isSample && firebaseUser) {
        updateDoc(doc(db, 'videos', video.id), {
          sharesCount: increment(1),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch {
      // share cancelled
    }
  };

  const handleDeleteVideo = async (video: VideoItem) => {
    if (!profile || video.authorId !== profile.uid || video.isSample) return;
    try {
      await deleteDoc(doc(db, 'videos', video.id));
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      if (selectedVideoId === video.id) setSelectedVideoId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${video.id}`);
    }
  };

  const handleCreatePlaylistSubmit = async (e: React.FormEvent, attachVideo?: VideoItem) => {
    e.preventDefault();
    if (!newPlaylistTitle.trim() || creatingPlaylist) return;
    setCreatingPlaylist(true);
    try {
      const created = await createPlaylist({
        title: newPlaylistTitle,
        description: newPlaylistDesc,
        isPublic: newPlaylistPublic,
        initialVideo: attachVideo,
      });
      if (created) {
        setNewPlaylistTitle('');
        setNewPlaylistDesc('');
        setShowCreatePlaylistForm(false);
        setExpandedPlaylistId(created.id);
      }
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const resolveAuthorProfile = useCallback((video: VideoItem): UserProfile => {
    const sample = SAMPLE_USERS.find((u) => u.uid === video.authorId);
    if (sample) return sample;
    return {
      uid: video.authorId,
      username: video.authorUsername,
      displayName: video.authorDisplayName,
      bio: '',
      avatarUrl: video.authorAvatarUrl,
      links: [],
      isPrivate: video.visibility === 'followers',
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      createdAt: video.createdAt,
      updatedAt: video.updatedAt,
      isSample: video.isSample,
    };
  }, []);

  const visibleVideos = useMemo(
    () => videos.filter((v) => !blockedIds.has(v.authorId) && !mutedIds.has(v.authorId)),
    [videos, blockedIds, mutedIds]
  );

  const watchLaterVideos = useMemo(
    () => visibleVideos.filter((v) => watchLaterIds.has(v.id)),
    [visibleVideos, watchLaterIds]
  );

  const allPlaylists: Playlist[] = useMemo(
    () => [...playlists, ...SAMPLE_PLAYLISTS],
    [playlists]
  );

  const videoMap = useMemo(
    () => new Map<string, VideoItem>(visibleVideos.map((v) => [v.id, v])),
    [visibleVideos]
  );

  // Active Video Player View
  if (selectedVideo) {
    const isLiked = likedVideoIds.has(selectedVideo.id);
    const isWatchLater = watchLaterIds.has(selectedVideo.id);
    const isOwn = firebaseUser?.uid === selectedVideo.authorId;
    const isSubscribed = followingIds.has(selectedVideo.authorId);
    const isPending = pendingFollowIds.has(selectedVideo.authorId);
    const upNext = visibleVideos.filter((v) => v.id !== selectedVideo.id).slice(0, 6);
    const posterSrc = selectedVideo.thumbnailUrl || selectedVideo.samplePosterUrl;

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedVideoId(null)}
            className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            All videos
          </button>

          <button
            type="button"
            onClick={onCreateVideo}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95"
          >
            <Plus className="w-4 h-4" />
            Upload video
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Player + Metadata Column */}
          <div className="lg:col-span-8 space-y-4">
            {/* Custom Video Player Container */}
            <div
              ref={playerContainerRef}
              className="relative rounded-2xl overflow-hidden bg-zinc-950 text-white border border-zinc-800 shadow-lg select-none"
            >
              <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden">
                {selectedVideo.videoUrl ? (
                  <video
                    ref={videoElRef}
                    src={selectedVideo.videoUrl}
                    poster={posterSrc || undefined}
                    playsInline
                    muted={muted}
                    onLoadedMetadata={(e) => {
                      if (e.currentTarget.duration > 0) {
                        setActualDuration(e.currentTarget.duration);
                      }
                    }}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onEnded={() => setIsPlaying(false)}
                    onClick={() => setIsPlaying((p) => !p)}
                    className="w-full h-full object-contain cursor-pointer"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? 'Pause video' : 'Play video'}
                    className="relative w-full h-full block overflow-hidden text-left"
                  >
                    <img
                      src={posterSrc}
                      alt={selectedVideo.title}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover transition-transform duration-[8000ms] ease-linear ${
                        isPlaying ? 'scale-105' : 'scale-100'
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />
                    <span className="absolute top-3 left-3 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm text-white/90">
                      Studio preview player · {playbackSpeed}x
                    </span>
                  </button>
                )}

                {!isPlaying && (
                  <button
                    type="button"
                    onClick={() => setIsPlaying(true)}
                    aria-label="Play video"
                    className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-black/65 hover:bg-[#E8452E] text-white flex items-center justify-center backdrop-blur-sm transition-colors shadow-xl"
                  >
                    <Play className="w-7 h-7 fill-current ml-0.5" />
                  </button>
                )}
              </div>

              {/* Player Controls Bar */}
              <div className="bg-zinc-950/95 px-3 py-2.5 space-y-2 border-t border-zinc-800/80">
                <input
                  type="range"
                  min={0}
                  max={playerDuration}
                  step={0.5}
                  value={Math.min(currentTime, playerDuration)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek video timeline"
                  className="w-full accent-[#E8452E] h-1.5 cursor-pointer"
                />

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-zinc-800 inline-flex items-center justify-center"
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSeek(currentTime - 10)}
                      aria-label="Rewind 10 seconds"
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-zinc-800 inline-flex items-center justify-center text-xs font-mono-nums gap-0.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      10
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSeek(currentTime + 10)}
                      aria-label="Forward 10 seconds"
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-zinc-800 inline-flex items-center justify-center text-xs font-mono-nums gap-0.5"
                    >
                      10
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMuted((m) => !m)}
                      aria-label={muted ? 'Unmute video' : 'Mute video'}
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-zinc-800 inline-flex items-center justify-center"
                    >
                      {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>

                    <span className="text-xs font-mono-nums text-zinc-300 pl-1.5">
                      {formatDuration(currentTime)} / {formatDuration(playerDuration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCycleSpeed}
                      aria-label={`Playback speed ${playbackSpeed}x`}
                      className="min-h-[36px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-mono-nums font-semibold"
                    >
                      {playbackSpeed}x
                    </button>

                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-zinc-800 inline-flex items-center justify-center"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Title, Channel Subscribe & Actions */}
            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <h1 className="font-display text-lg sm:text-xl font-bold leading-snug">
                  {selectedVideo.title}
                </h1>
                <p className="text-xs text-zinc-500 font-mono-nums">
                  {formatCount(selectedVideo.viewsCount)} views ·{' '}
                  {formatRelativeTime(selectedVideo.createdAt)}
                  {selectedVideo.isSample ? ' · Featured sample' : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenProfile(selectedVideo.authorId, selectedVideo.authorUsername)
                    }
                    className="flex items-center gap-2.5 min-w-0 text-left"
                  >
                    <Avatar
                      src={selectedVideo.authorAvatarUrl}
                      name={selectedVideo.authorDisplayName}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {selectedVideo.authorDisplayName}
                      </p>
                      <p className="text-xs text-zinc-500 truncate">
                        @{selectedVideo.authorUsername}
                      </p>
                    </div>
                  </button>

                  {!isOwn && (
                    <button
                      type="button"
                      onClick={() => toggleFollow(resolveAuthorProfile(selectedVideo))}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors ${
                        isSubscribed
                          ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          : isPending
                          ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                          : 'bg-[#E8452E] dark:bg-[#FF5A43] text-white hover:opacity-95'
                      }`}
                    >
                      {isSubscribed ? 'Subscribed' : isPending ? 'Requested' : 'Subscribe'}
                    </button>
                  )}
                </div>

                {/* Video Actions */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleLikeVideo(selectedVideo)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isLiked
                        ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                    <span className="font-mono-nums">{formatCount(selectedVideo.likesCount)}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenComments(selectedVideo)}
                    className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span className="font-mono-nums">
                      {formatCount(selectedVideo.commentsCount)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleWatchLater(selectedVideo)}
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      isWatchLater
                        ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${isWatchLater ? 'fill-current' : ''}`} />
                    <span>{isWatchLater ? 'Saved' : 'Watch later'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!firebaseUser) {
                        openAuthModal('Sign in to save videos into custom playlists.');
                        return;
                      }
                      setPlaylistModalOpen((o) => !o);
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <ListPlus className="w-4 h-4" />
                    <span>Playlist</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareVideo(selectedVideo)}
                    className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>{copiedId === selectedVideo.id ? 'Copied' : 'Share'}</span>
                  </button>

                  {!isOwn && onReportVideo && (
                    <button
                      type="button"
                      onClick={() => onReportVideo(selectedVideo)}
                      aria-label="Report video"
                      title="Report video"
                      className="min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                  )}

                  {isOwn && !selectedVideo.isSample && (
                    <button
                      type="button"
                      onClick={() => handleDeleteVideo(selectedVideo)}
                      aria-label="Delete video"
                      className="min-h-[40px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Save to Playlist inline panel */}
              {playlistModalOpen && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold">Save to your playlists</p>
                    <button
                      type="button"
                      onClick={() => setPlaylistModalOpen(false)}
                      className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Close
                    </button>
                  </div>

                  {playlists.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      You have no playlists yet. Create one below to save this video.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {playlists.map((pl) => {
                        const included = pl.videoIds.includes(selectedVideo.id);
                        return (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => toggleVideoInPlaylist(pl.id, selectedVideo)}
                            className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] flex items-center justify-between text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            <span className="truncate">
                              {pl.title} ({pl.videoIds.length})
                            </span>
                            <span
                              className={`w-5 h-5 rounded-md inline-flex items-center justify-center ${
                                included
                                  ? 'bg-[#E8452E] text-white'
                                  : 'border border-zinc-300 dark:border-zinc-700'
                              }`}
                            >
                              {included && <Check className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => handleCreatePlaylistSubmit(e, selectedVideo)}
                    className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-zinc-200 dark:border-zinc-800"
                  >
                    <input
                      type="text"
                      value={newPlaylistTitle}
                      onChange={(e) => setNewPlaylistTitle(e.target.value)}
                      placeholder="New playlist title..."
                      maxLength={60}
                      className="flex-1 min-h-[38px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
                    />
                    <button
                      type="submit"
                      disabled={!newPlaylistTitle.trim() || creatingPlaylist}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#E8452E] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {creatingPlaylist ? 'Saving...' : 'Create & add'}
                    </button>
                  </form>
                </div>
              )}

              {/* Description */}
              {selectedVideo.caption && (
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/60 p-3.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  <RichCaption
                    text={selectedVideo.caption}
                    onHashtagClick={onHashtagClick}
                    onMentionClick={(u) => onOpenProfile('', u)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Up Next Queue */}
          <aside className="lg:col-span-4 space-y-3">
            <h2 className="font-display text-sm font-bold px-1">Up next</h2>
            <div className="space-y-2.5">
              {upNext.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedVideoId(item.id)}
                  className="w-full rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-2.5 flex gap-3 text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                >
                  <div className="relative w-32 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                    <img
                      src={item.thumbnailUrl || item.samplePosterUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono-nums font-semibold">
                      {formatDuration(item.durationSec)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold line-clamp-2 leading-snug">{item.title}</p>
                    <p className="text-[11px] text-zinc-500 truncate">@{item.authorUsername}</p>
                    <p className="text-[11px] text-zinc-500 font-mono-nums">
                      {formatCount(item.viewsCount)} views · {formatRelativeTime(item.createdAt)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // Catalog / Watch Later / Playlists Browser
  return (
    <div className="space-y-5">
      {/* Header & Sub-Tabs */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
              subTab === 'catalog'
                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            All Videos
          </button>
          <button
            type="button"
            onClick={() => setSubTab('watchLater')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'watchLater'
                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <span>Watch Later</span>
            <span className="font-mono-nums opacity-75">({watchLaterVideos.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('playlists')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'playlists'
                ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <span>Playlists</span>
            <span className="font-mono-nums opacity-75">({allPlaylists.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onCreateVideo}
          className="min-h-[40px] px-4 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-95"
        >
          <Plus className="w-4 h-4" />
          Upload Video
        </button>
      </div>

      {/* Playlists Tab */}
      {subTab === 'playlists' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">Curated & saved playlists</h2>
            <button
              type="button"
              onClick={() => {
                if (!firebaseUser) {
                  openAuthModal('Sign in to create custom playlists.');
                  return;
                }
                setShowCreatePlaylistForm((s) => !s);
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <FolderPlus className="w-4 h-4 text-[#E8452E]" />
              New playlist
            </button>
          </div>

          {showCreatePlaylistForm && (
            <form
              onSubmit={(e) => handleCreatePlaylistSubmit(e)}
              className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-3"
            >
              <input
                type="text"
                value={newPlaylistTitle}
                onChange={(e) => setNewPlaylistTitle(e.target.value)}
                placeholder="Playlist title (e.g. Sound Design Tutorials)"
                maxLength={60}
                required
                className="w-full min-h-[42px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
              />
              <input
                type="text"
                value={newPlaylistDesc}
                onChange={(e) => setNewPlaylistDesc(e.target.value)}
                placeholder="Short description (optional)"
                maxLength={240}
                className="w-full min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPlaylistPublic}
                    onChange={(e) => setNewPlaylistPublic(e.target.checked)}
                    className="accent-[#E8452E]"
                  />
                  Public playlist
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreatePlaylistForm(false)}
                    className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newPlaylistTitle.trim() || creatingPlaylist}
                    className="min-h-[38px] px-4 rounded-xl bg-[#E8452E] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {creatingPlaylist ? 'Creating...' : 'Create playlist'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allPlaylists.map((pl) => {
              const items = pl.videoIds
                .map((id) => videoMap.get(id))
                .filter((v): v is VideoItem => Boolean(v));
              const isExpanded = expandedPlaylistId === pl.id;
              const isOwnPlaylist = firebaseUser?.uid === pl.ownerId && !pl.isSample;
              const cover =
                pl.coverUrl ||
                items[0]?.thumbnailUrl ||
                items[0]?.samplePosterUrl ||
                '/src/assets/images/post_coastal_drive_1797445880509.jpg';

              return (
                <div
                  key={pl.id}
                  className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden"
                >
                  <div className="flex gap-3.5 p-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (items[0]) setSelectedVideoId(items[0].id);
                        else setExpandedPlaylistId(isExpanded ? null : pl.id);
                      }}
                      className="relative w-32 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0"
                    >
                      <img
                        src={cover}
                        alt={pl.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/80 text-white text-[10px] font-mono-nums font-semibold inline-flex items-center gap-1">
                        <ListVideo className="w-3 h-3" />
                        {pl.videoIds.length}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="font-display text-sm font-bold truncate">{pl.title}</p>
                        {pl.description && (
                          <p className="text-xs text-zinc-500 line-clamp-2 mt-0.5">
                            {pl.description}
                          </p>
                        )}
                        <p className="text-[11px] text-zinc-400 mt-1">
                          {pl.isPublic ? 'Public' : 'Private'}
                          {pl.isSample ? ' · Featured' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        {items[0] && (
                          <button
                            type="button"
                            onClick={() => setSelectedVideoId(items[0].id)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Play
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedPlaylistId(isExpanded ? null : pl.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          {isExpanded ? 'Hide' : 'View videos'}
                        </button>
                        {isOwnPlaylist && (
                          <button
                            type="button"
                            onClick={() => deletePlaylist(pl.id)}
                            aria-label={`Delete playlist ${pl.title}`}
                            className="min-h-[34px] px-2.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-zinc-100 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
                      {items.length === 0 ? (
                        <p className="p-4 text-xs text-zinc-500">
                          No videos saved in this playlist yet. Open any video and tap Playlist to add it.
                        </p>
                      ) : (
                        items.map((vid) => (
                          <div key={vid.id} className="flex items-center justify-between gap-3 p-3">
                            <button
                              type="button"
                              onClick={() => setSelectedVideoId(vid.id)}
                              className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                            >
                              <img
                                src={vid.thumbnailUrl || vid.samplePosterUrl}
                                alt={vid.title}
                                referrerPolicy="no-referrer"
                                className="w-16 aspect-video rounded-md object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate">{vid.title}</p>
                                <p className="text-[11px] text-zinc-500 truncate">
                                  @{vid.authorUsername} · {formatDuration(vid.durationSec)}
                                </p>
                              </div>
                            </button>
                            {isOwnPlaylist && (
                              <button
                                type="button"
                                onClick={() => toggleVideoInPlaylist(pl.id, vid)}
                                className="text-xs text-zinc-400 hover:text-red-500 px-2 py-1"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Catalog or Watch Later Grid */
        (() => {
          const list = subTab === 'watchLater' ? watchLaterVideos : visibleVideos;

          if (loading && list.length === 0) {
            return (
              <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-500">
                <Loader2 className="w-5 h-5 animate-spin" />
                Loading videos...
              </div>
            );
          }

          if (list.length === 0) {
            return (
              <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-10 text-center space-y-3">
                <Film className="w-10 h-10 mx-auto text-zinc-400" />
                <h2 className="font-display text-lg font-bold">
                  {subTab === 'watchLater' ? 'Watch Later is empty' : 'No long-form videos yet'}
                </h2>
                <p className="text-sm text-zinc-500 max-w-sm mx-auto">
                  {subTab === 'watchLater'
                    ? 'Bookmark any video with Watch Later to queue it here for later viewing.'
                    : 'Upload a long-form film, tutorial, or studio diary to get started.'}
                </p>
                {subTab === 'watchLater' ? (
                  <button
                    type="button"
                    onClick={() => setSubTab('catalog')}
                    className="min-h-[44px] px-5 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold"
                  >
                    Browse videos
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCreateVideo}
                    className="min-h-[44px] px-5 rounded-xl bg-[#E8452E] text-white text-xs font-semibold"
                  >
                    Upload first video
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {list.map((video) => {
                  const savedWL = watchLaterIds.has(video.id);
                  return (
                    <article
                      key={video.id}
                      className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden flex flex-col hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
                    >
                      <div className="relative aspect-video bg-zinc-900 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setSelectedVideoId(video.id)}
                          aria-label={`Watch ${video.title}`}
                          className="w-full h-full block"
                        >
                          <img
                            src={video.thumbnailUrl || video.samplePosterUrl}
                            alt={video.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </button>

                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/80 text-white text-[11px] font-mono-nums font-semibold pointer-events-none">
                          {formatDuration(video.durationSec)}
                        </span>

                        <button
                          type="button"
                          onClick={() => toggleWatchLater(video)}
                          aria-label={
                            savedWL ? 'Remove from Watch Later' : 'Save to Watch Later'
                          }
                          className={`absolute top-2 right-2 w-9 h-9 rounded-lg backdrop-blur-sm inline-flex items-center justify-center transition-colors ${
                            savedWL
                              ? 'bg-[#E8452E] text-white'
                              : 'bg-black/60 text-white opacity-90 hover:bg-black/80'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${savedWL ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <div className="p-3.5 flex gap-3 items-start flex-1">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(video.authorId, video.authorUsername)}
                          aria-label={`Open ${video.authorDisplayName} profile`}
                          className="shrink-0 pt-0.5"
                        >
                          <Avatar
                            src={video.authorAvatarUrl}
                            name={video.authorDisplayName}
                            size="sm"
                          />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <button
                            type="button"
                            onClick={() => setSelectedVideoId(video.id)}
                            className="text-left block w-full"
                          >
                            <h3 className="font-display text-sm font-bold leading-snug line-clamp-2 group-hover:text-[#E8452E] dark:group-hover:text-[#FF5A43] transition-colors">
                              {video.title}
                            </h3>
                          </button>
                          <p className="text-xs text-zinc-500 truncate">
                            {video.authorDisplayName} · @{video.authorUsername}
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono-nums">
                            {formatCount(video.viewsCount)} views ·{' '}
                            {formatRelativeTime(video.createdAt)}
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {subTab === 'catalog' && hasMore && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="min-h-[44px] px-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                    {loadingMore ? 'Loading...' : 'Load more videos'}
                  </button>
                </div>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
}
