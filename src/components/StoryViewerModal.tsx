import React, { useCallback, useEffect, useState } from 'react';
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
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Pause,
  Play,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import type { Story, StoryView } from '../types';
import { formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';
import type { StoryGroup } from './StoriesBar';

interface StoryViewerModalProps {
  open: boolean;
  groups: StoryGroup[];
  initialGroupIndex: number;
  highlightTitle?: string;
  onClose: () => void;
  onStoryViewed: (storyId: string) => void;
  onStoryDeleted?: (storyId: string) => void;
  onOpenProfile: (uid: string, username: string) => void;
}

const PHOTO_DURATION_MS = 5500;

export function StoryViewerModal({
  open,
  groups,
  initialGroupIndex,
  highlightTitle,
  onClose,
  onStoryViewed,
  onStoryDeleted,
  onOpenProfile,
}: StoryViewerModalProps) {
  const { firebaseUser, profile, openAuthModal } = useAuth();

  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);

  const [localVotes, setLocalVotes] = useState<Record<string, 'A' | 'B'>>({});
  const [voteDeltas, setVoteDeltas] = useState<Record<string, { a: number; b: number }>>({});
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<StoryView[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);

  const [highlightModalOpen, setHighlightModalOpen] = useState(false);
  const [newHighlightName, setNewHighlightName] = useState('');
  const [savingHighlight, setSavingHighlight] = useState(false);
  const [highlightSavedMsg, setHighlightSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setGroupIdx(initialGroupIndex);
      setStoryIdx(0);
      setProgress(0);
      setPaused(false);
      setViewersOpen(false);
      setHighlightModalOpen(false);
      setHighlightSavedMsg(null);
    }
  }, [open, initialGroupIndex]);

  const currentGroup = groups[groupIdx];
  const currentStory: Story | undefined = currentGroup?.stories[storyIdx];

  const goNext = useCallback(() => {
    if (!currentGroup) return;
    if (storyIdx < currentGroup.stories.length - 1) {
      setStoryIdx((i) => i + 1);
      setProgress(0);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [currentGroup, storyIdx, groupIdx, groups.length, onClose]);

  const goPrev = useCallback(() => {
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [storyIdx, groupIdx, groups]);

  // Record view and check existing poll vote
  useEffect(() => {
    if (!open || !currentStory) return;
    onStoryViewed(currentStory.id);

    if (currentStory.isSample || !firebaseUser || !profile) return;

    const uid = firebaseUser.uid;
    // Record unique view
    if (currentStory.authorId !== uid) {
      const viewRef = doc(db, 'stories', currentStory.id, 'views', uid);
      getDoc(viewRef)
        .then((snap) => {
          if (!snap.exists()) {
            const batch = writeBatch(db);
            batch.set(viewRef, {
              viewerId: uid,
              viewerUsername: profile.username,
              viewerDisplayName: profile.displayName,
              viewerAvatarUrl: profile.avatarUrl || '',
              viewedAt: serverTimestamp(),
            });
            batch.update(doc(db, 'stories', currentStory.id), {
              viewsCount: increment(1),
            });
            return batch.commit();
          }
          return null;
        })
        .catch(() => {
          // ignore view write errors
        });
    }

    // Check if user already voted in poll
    if (currentStory.pollQuestion && !localVotes[currentStory.id]) {
      getDoc(doc(db, 'stories', currentStory.id, 'votes', uid))
        .then((snap) => {
          if (snap.exists()) {
            const opt = snap.data().option;
            if (opt === 'A' || opt === 'B') {
              setLocalVotes((prev) => ({ ...prev, [currentStory.id]: opt }));
            }
          }
        })
        .catch(() => {});
    }
  }, [open, currentStory, firebaseUser, profile, onStoryViewed, localVotes]);

  // Auto-advance timer for photo stories
  useEffect(() => {
    if (!open || !currentStory || paused || viewersOpen || highlightModalOpen) return;
    if (currentStory.mediaType === 'video') return;

    const stepMs = 50;
    const incrementPct = (stepMs / PHOTO_DURATION_MS) * 100;
    const timer = setInterval(() => {
      setProgress((prev) => Math.min(100, prev + incrementPct));
    }, stepMs);

    return () => clearInterval(timer);
  }, [open, currentStory, paused, viewersOpen, highlightModalOpen]);

  // Advance when progress reaches 100% outside of state updater
  useEffect(() => {
    if (!open || !currentStory || currentStory.mediaType === 'video') return;
    if (progress >= 100) {
      goNext();
    }
  }, [open, currentStory, progress, goNext]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, goNext, goPrev]);

  if (!open || !currentGroup || !currentStory) return null;

  const isOwnStory = firebaseUser?.uid === currentStory.authorId;
  const userVote = localVotes[currentStory.id];
  const delta = voteDeltas[currentStory.id] || { a: 0, b: 0 };
  const votesA = currentStory.pollVotesA + delta.a;
  const votesB = currentStory.pollVotesB + delta.b;
  const totalVotes = votesA + votesB;
  const pctA = totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? 100 - pctA : 50;

  const handleVote = async (option: 'A' | 'B') => {
    if (!firebaseUser) {
      openAuthModal('Sign in to vote in story polls.');
      return;
    }
    if (userVote) return;

    setLocalVotes((prev) => ({ ...prev, [currentStory.id]: option }));
    setVoteDeltas((prev) => ({
      ...prev,
      [currentStory.id]: {
        a: (prev[currentStory.id]?.a || 0) + (option === 'A' ? 1 : 0),
        b: (prev[currentStory.id]?.b || 0) + (option === 'B' ? 1 : 0),
      },
    }));

    if (currentStory.isSample) return;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stories', currentStory.id, 'votes', firebaseUser.uid), {
        voterId: firebaseUser.uid,
        option,
        votedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'stories', currentStory.id), {
        [option === 'A' ? 'pollVotesA' : 'pollVotesB']: increment(1),
      });
      await batch.commit();
    } catch {
      // ignore duplicate vote error
    }
  };

  const handleOpenViewers = async () => {
    setPaused(true);
    setViewersOpen(true);
    if (currentStory.isSample) {
      setViewers([]);
      return;
    }
    setLoadingViewers(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'stories', currentStory.id, 'views'),
          orderBy('viewedAt', 'desc'),
          limit(50)
        )
      );
      const rows: StoryView[] = [];
      snap.forEach((d) => rows.push(d.data() as StoryView));
      setViewers(rows);
    } catch {
      setViewers([]);
    } finally {
      setLoadingViewers(false);
    }
  };

  const handleSaveHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newHighlightName.trim() || currentStory.isSample) return;
    setSavingHighlight(true);
    try {
      const hlRef = doc(collection(db, 'users', firebaseUser.uid, 'highlights'));
      await setDoc(hlRef, {
        ownerId: firebaseUser.uid,
        title: newHighlightName.trim().slice(0, 40),
        coverUrl: currentStory.mediaUrl,
        storyIds: [currentStory.id],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewHighlightName('');
      setHighlightModalOpen(false);
      setHighlightSavedMsg('Saved to Profile Highlights');
      setTimeout(() => setHighlightSavedMsg(null), 2200);
    } finally {
      setSavingHighlight(false);
    }
  };

  const handleDeleteStory = async () => {
    if (!isOwnStory || currentStory.isSample) return;
    await deleteDoc(doc(db, 'stories', currentStory.id));
    onStoryDeleted?.(currentStory.id);
    goNext();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Story viewer"
    >
      {/* Desktop Prev Group Arrow */}
      <button
        type="button"
        onClick={goPrev}
        aria-label="Previous story"
        className="hidden sm:inline-flex min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center mr-4 transition-colors"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* 9:16 Story Frame */}
      <div className="relative w-full h-full sm:h-[min(88vh,780px)] sm:w-[min(92vw,420px)] sm:rounded-3xl overflow-hidden bg-zinc-950 text-white flex flex-col justify-between select-none">
        {/* Media */}
        {currentStory.mediaType === 'video' ? (
          <video
            key={currentStory.id}
            src={currentStory.mediaUrl}
            autoPlay
            playsInline
            muted={muted}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration > 0) {
                setProgress(Math.min(100, (v.currentTime / v.duration) * 100));
              }
            }}
            onEnded={goNext}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <img
            src={currentStory.mediaUrl}
            alt={currentStory.textOverlay || `${currentStory.authorDisplayName}'s story`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* Top & Bottom Scrims */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/75 pointer-events-none" />

        {/* Tap Zones for Previous / Next */}
        <div className="absolute inset-0 z-10 flex">
          <button
            type="button"
            aria-label="Previous slide"
            onClick={goPrev}
            className="w-1/3 h-full focus:outline-none"
          />
          <button
            type="button"
            aria-label={paused ? 'Resume story' : 'Pause story'}
            onClick={() => setPaused((p) => !p)}
            className="w-1/3 h-full focus:outline-none"
          />
          <button
            type="button"
            aria-label="Next slide"
            onClick={goNext}
            className="w-1/3 h-full focus:outline-none"
          />
        </div>

        {/* Top Header + Progress Bars */}
        <div className="relative z-20 p-3.5 space-y-3">
          <div className="flex items-center gap-1.5">
            {currentGroup.stories.map((s, idx) => {
              const widthPct =
                idx < storyIdx ? 100 : idx === storyIdx ? progress : 0;
              return (
                <div
                  key={s.id}
                  className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75 ease-linear"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(currentStory.authorId, currentStory.authorUsername);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <Avatar
                src={currentStory.authorAvatarUrl}
                name={currentStory.authorDisplayName}
                size="sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold truncate">
                    {highlightTitle || currentStory.authorDisplayName}
                  </span>
                  {currentStory.audience === 'close_friends' && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 text-white text-[10px] font-semibold px-1.5 py-0.5">
                      <Star className="w-2.5 h-2.5 fill-current" />
                      Close Friends
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-white/75 truncate">
                  @{currentStory.authorUsername} · {formatRelativeTime(currentStory.createdAt)}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {currentStory.mediaType === 'video' && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute story' : 'Mute story'}
                  className="min-w-[38px] min-h-[38px] rounded-full hover:bg-white/15 inline-flex items-center justify-center"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play story' : 'Pause story'}
                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-white/15 inline-flex items-center justify-center"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
              {isOwnStory && !currentStory.isSample && (
                <button
                  type="button"
                  onClick={handleDeleteStory}
                  aria-label="Delete story"
                  className="min-w-[38px] min-h-[38px] rounded-full hover:bg-red-500/30 inline-flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close story viewer"
                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-white/15 inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Overlays: Sticker, Text, Poll, Author Actions */}
        <div className="relative z-20 p-4 space-y-3">
          {currentStory.sticker && (
            <div className="inline-block rounded-xl bg-white text-zinc-950 font-display font-bold text-xs px-3 py-1.5 shadow-lg -rotate-1">
              {currentStory.sticker}
            </div>
          )}

          {currentStory.textOverlay && (
            <p className="text-sm sm:text-base font-medium leading-snug text-white drop-shadow">
              {currentStory.textOverlay}
            </p>
          )}

          {currentStory.pollQuestion && (
            <div className="rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-white">{currentStory.pollQuestion}</p>
              <div className="space-y-1.5">
                {(['A', 'B'] as const).map((opt) => {
                  const label = opt === 'A' ? currentStory.pollOptionA : currentStory.pollOptionB;
                  const pct = opt === 'A' ? pctA : pctB;
                  const chosen = userVote === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(userVote)}
                      onClick={() => handleVote(opt)}
                      className={`relative w-full min-h-[40px] rounded-xl overflow-hidden border text-left px-3 flex items-center justify-between text-xs font-semibold transition-colors ${
                        chosen
                          ? 'border-[#FF5A43] text-white'
                          : 'border-white/20 text-white/95 hover:border-white/40'
                      }`}
                    >
                      {userVote && (
                        <span
                          className={`absolute inset-y-0 left-0 ${
                            chosen ? 'bg-[#E8452E]/55' : 'bg-white/20'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      )}
                      <span className="relative z-10 truncate">{label}</span>
                      {userVote && (
                        <span className="relative z-10 font-mono-nums ml-2">{pct}%</span>
                      )}
                    </button>
                  );
                })}
              </div>
              {userVote && (
                <p className="text-[11px] text-white/70 font-mono-nums">
                  {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                </p>
              )}
            </div>
          )}

          {highlightSavedMsg && (
            <p className="text-xs font-semibold text-emerald-400">{highlightSavedMsg}</p>
          )}

          {isOwnStory && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleOpenViewers}
                className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="font-mono-nums">{currentStory.viewsCount}</span> viewers
              </button>

              {!currentStory.isSample && (
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setHighlightModalOpen(true);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Highlight
                </button>
              )}
            </div>
          )}
        </div>

        {/* Viewers Bottom Sheet */}
        {viewersOpen && (
          <div className="absolute inset-x-0 bottom-0 z-30 rounded-t-3xl bg-zinc-900 border-t border-white/10 p-4 max-h-[60%] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="font-display text-sm font-bold">
                Viewers ({currentStory.viewsCount})
              </h3>
              <button
                type="button"
                onClick={() => {
                  setViewersOpen(false);
                  setPaused(false);
                }}
                aria-label="Close viewers list"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2 divide-y divide-white/10">
              {loadingViewers ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-white/70">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading viewers...
                </div>
              ) : viewers.length === 0 ? (
                <p className="py-6 text-center text-xs text-white/60">
                  No viewer records yet.
                </p>
              ) : (
                viewers.map((v) => (
                  <div key={v.viewerId} className="flex items-center gap-2.5 py-2.5">
                    <Avatar src={v.viewerAvatarUrl} name={v.viewerDisplayName} size="xs" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{v.viewerDisplayName}</p>
                      <p className="text-[11px] text-white/60 truncate">@{v.viewerUsername}</p>
                    </div>
                    <span className="text-[11px] text-white/50">
                      {formatRelativeTime(v.viewedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Save Highlight Sheet */}
        {highlightModalOpen && (
          <form
            onSubmit={handleSaveHighlight}
            className="absolute inset-x-0 bottom-0 z-30 rounded-t-3xl bg-zinc-900 border-t border-white/10 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">Save to Profile Highlight</h3>
              <button
                type="button"
                onClick={() => {
                  setHighlightModalOpen(false);
                  setPaused(false);
                }}
                aria-label="Cancel highlight"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={40}
              value={newHighlightName}
              onChange={(e) => setNewHighlightName(e.target.value)}
              placeholder="Highlight title (e.g. Kyoto Trip)"
              className="w-full min-h-[42px] rounded-xl bg-zinc-800 border border-white/15 px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />
            <button
              type="submit"
              disabled={savingHighlight || !newHighlightName.trim()}
              className="w-full min-h-[42px] rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              {savingHighlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Highlight
            </button>
          </form>
        )}
      </div>

      {/* Desktop Next Group Arrow */}
      <button
        type="button"
        onClick={goNext}
        aria-label="Next story"
        className="hidden sm:inline-flex min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center ml-4 transition-colors"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
