import { useEffect, useMemo, useState } from 'react';
import { Clock, Eye, Radio, Search, Sparkles, TrendingUp, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_LIVE_SESSIONS } from '../data/sampleData';
import type { LiveSession, LiveSessionCategory } from '../types';
import { formatCount, formatRelativeTime } from '../utils/format';
import { Avatar } from './Avatar';
import { LiveStreamStudio } from './LiveStreamStudio';

interface LiveViewProps {
  onOpenProfile: (uid: string, username: string) => void;
}

const LIVE_CATEGORIES: LiveSessionCategory[] = [
  'All',
  'Art & Design',
  'Music & Synth',
  'Film & Photo',
  'Q&A',
];

const REPLAY_STORAGE_KEY = 'loop-live-replays-v1';

function formatReplayDuration(totalSec = 0): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function LiveView({ onOpenProfile }: LiveViewProps) {
  const { blockedIds, mutedIds } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<LiveSessionCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [studioState, setStudioState] = useState<{
    open: boolean;
    mode: 'host' | 'watch';
    session: LiveSession | null;
  }>({
    open: false,
    mode: 'host',
    session: null,
  });

  const [recentBroadcasts, setRecentBroadcasts] = useState<LiveSession[]>(() => {
    try {
      const raw = localStorage.getItem(REPLAY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(recentBroadcasts.slice(0, 10)));
    } catch {
      // ignore storage quota issues
    }
  }, [recentBroadcasts]);

  const filteredLiveSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SAMPLE_LIVE_SESSIONS.filter((session) => {
      if (blockedIds.has(session.hostId) || mutedIds.has(session.hostId)) {
        return false;
      }
      if (selectedCategory !== 'All' && session.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        session.title.toLowerCase().includes(q) ||
        session.hostUsername.toLowerCase().includes(q) ||
        session.hostDisplayName.toLowerCase().includes(q) ||
        session.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [blockedIds, mutedIds, selectedCategory, searchQuery]);

  const totalLiveViewers = useMemo(
    () => filteredLiveSessions.reduce((acc, s) => acc + s.viewersCount, 0),
    [filteredLiveSessions]
  );

  const handleHostClick = () => {
    setStudioState({ open: true, mode: 'host', session: null });
  };

  const handleWatchSession = (session: LiveSession) => {
    setStudioState({ open: true, mode: 'watch', session });
  };

  return (
    <div className="space-y-6">
      {/* Hero Go Live Banner */}
      <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43]">
            <Radio className="w-4 h-4" />
            <span>Loop Live Studio</span>
            <span className="text-zinc-400">·</span>
            <span className="text-zinc-500 dark:text-zinc-400 font-mono-nums">
              {filteredLiveSessions.length} active · {formatCount(totalLiveViewers)} watching
            </span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
            Broadcast live & host interactive Q&As
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Start a simulated broadcast using your camera or studio scenes, launch live polls, pin audience questions, and test co-host sessions.
          </p>
        </div>

        <button
          type="button"
          onClick={handleHostClick}
          className="min-h-[46px] px-5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 hover:opacity-95 transition-opacity"
        >
          <Radio className="w-4 h-4" />
          Go Live
        </button>
      </section>

      {/* Search & Category Filter Row */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search live rooms, creators, or topics..."
              aria-label="Search live streams"
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] text-sm focus:outline-none focus:border-[#E8452E]"
            />
          </div>

          <div
            role="tablist"
            aria-label="Live stream categories"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          >
            {LIVE_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'bg-white dark:bg-[#141417] border border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Active Live Rooms Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E8452E]" />
            Live Now
          </h2>
          <span className="text-xs text-zinc-500 font-mono-nums">
            {filteredLiveSessions.length} {filteredLiveSessions.length === 1 ? 'room' : 'rooms'}
          </span>
        </div>

        {filteredLiveSessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-8 text-center space-y-3">
            <p className="text-sm font-semibold">No live rooms match your filter</p>
            <p className="text-xs text-zinc-500">
              Try another category or start your own simulated live broadcast.
            </p>
            <button
              type="button"
              onClick={handleHostClick}
              className="min-h-[42px] px-4 rounded-xl bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Radio className="w-3.5 h-3.5" />
              Host a Live Session
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredLiveSessions.map((session) => (
              <article
                key={session.id}
                className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden flex flex-col hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleWatchSession(session)}
                  className="relative aspect-video w-full overflow-hidden bg-zinc-950 text-left focus-visible:outline-2 focus-visible:outline-[#E8452E]"
                >
                  <img
                    src={session.thumbnailUrl}
                    alt={session.title}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#E8452E] text-white text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                      <Radio className="w-3 h-3" />
                      Live
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm text-white text-[11px] font-mono-nums font-semibold inline-flex items-center gap-1">
                      <Eye className="w-3 h-3 text-[#FF5A43]" />
                      {formatCount(session.viewersCount)}
                    </span>
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-white/90">
                    <span className="font-medium truncate">{session.category}</span>
                    <span className="text-white/75 shrink-0">
                      Started {formatRelativeTime(session.startedAt)}
                    </span>
                  </div>
                </button>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => handleWatchSession(session)}
                      className="text-left font-display text-sm font-bold leading-snug line-clamp-2 hover:text-[#E8452E] dark:hover:text-[#FF5A43] transition-colors"
                    >
                      {session.title}
                    </button>
                    <div className="flex flex-wrap gap-1.5">
                      {session.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(session.hostId, session.hostUsername)}
                      className="flex items-center gap-2 min-w-0 text-left hover:opacity-80 transition-opacity"
                    >
                      <Avatar
                        src={session.hostAvatarUrl}
                        name={session.hostDisplayName}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{session.hostDisplayName}</p>
                        <p className="text-[11px] text-zinc-500 truncate">
                          @{session.hostUsername}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleWatchSession(session)}
                      className="min-h-[34px] px-3 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold shrink-0 hover:opacity-90 transition-opacity"
                    >
                      Join
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recent Simulated Broadcast Summaries */}
      {recentBroadcasts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#E8452E]" />
              Your Recent Broadcasts
            </h2>
            <button
              type="button"
              onClick={() => setRecentBroadcasts([])}
              className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Clear history
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentBroadcasts.map((replay) => (
              <div
                key={replay.id}
                className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-3.5 flex items-center gap-3"
              >
                <img
                  src={replay.thumbnailUrl}
                  alt={replay.title}
                  className="w-20 h-14 rounded-xl object-cover shrink-0 bg-zinc-900"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold line-clamp-1">{replay.title}</p>
                  <p className="text-[11px] text-zinc-500">{replay.category}</p>
                  <div className="flex items-center gap-3 text-[11px] text-zinc-500 font-mono-nums">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {formatCount(replay.peakViewers ?? replay.viewersCount)} peak
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatReplayDuration(replay.durationSec)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {studioState.open && (
        <LiveStreamStudio
          mode={studioState.mode}
          session={studioState.session}
          onClose={() => setStudioState({ open: false, mode: 'host', session: null })}
          onSessionEnded={(summary) =>
            setRecentBroadcasts((prev) => [summary, ...prev].slice(0, 10))
          }
          onOpenProfile={onOpenProfile}
        />
      )}
    </div>
  );
}
