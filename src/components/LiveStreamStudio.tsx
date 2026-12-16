import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart2,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Heart,
  MessageSquare,
  Mic,
  MicOff,
  Pin,
  PinOff,
  Plus,
  Radio,
  Send,
  Sparkles,
  TrendingUp,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SAMPLE_USERS } from '../data/sampleData';
import type { LiveChatMessage, LivePoll, LiveSession, LiveSessionCategory, UserProfile } from '../types';
import { formatCount } from '../utils/format';
import { Avatar } from './Avatar';

interface LiveStreamStudioProps {
  mode: 'host' | 'watch';
  session?: LiveSession | null;
  onClose: () => void;
  onSessionEnded?: (summary: LiveSession) => void;
  onOpenProfile: (uid: string, username: string) => void;
}

type BroadcastPhase = 'setup' | 'live' | 'ended';
type StudioSceneId = 'ceramic' | 'synth' | 'tokyo' | 'coastal';

interface StudioSceneOption {
  id: StudioSceneId;
  label: string;
  imageUrl: string;
  ambientLabel: string;
}

interface FloatingReaction {
  id: string;
  kind: 'heart' | 'flame' | 'sparkles';
  leftPct: number;
}

const STUDIO_SCENES: StudioSceneOption[] = [
  {
    id: 'ceramic',
    label: 'Ceramic Studio',
    imageUrl: '/src/assets/images/post_ceramic_studio_1797445878493.jpg',
    ambientLabel: 'Warm kiln & wheel room',
  },
  {
    id: 'synth',
    label: 'Synth Desk',
    imageUrl: '/src/assets/images/post_synth_desk_1797445880437.jpg',
    ambientLabel: 'Analog modular studio',
  },
  {
    id: 'tokyo',
    label: 'Tokyo Rain',
    imageUrl: '/src/assets/images/post_tokyo_alley_1797445879220.jpg',
    ambientLabel: 'Neon lantern streetwalk',
  },
  {
    id: 'coastal',
    label: 'Coastal Dusk',
    imageUrl: '/src/assets/images/post_coastal_drive_1797445880509.jpg',
    ambientLabel: '35mm Pacific overlook',
  },
];

const CATEGORIES: Exclude<LiveSessionCategory, 'All'>[] = [
  'Art & Design',
  'Music & Synth',
  'Film & Photo',
  'Q&A',
];

const SIMULATED_AUDIENCE_MESSAGES: {
  text: string;
  isQuestion?: boolean;
}[] = [
  { text: 'The lighting and frame look crisp from here!' },
  { text: 'Just tuned in — what gear or setup are you running today?', isQuestion: true },
  { text: 'Love the pacing of this session, taking notes.' },
  { text: 'Could you break down your favorite part of this workflow?', isQuestion: true },
  { text: 'Greeting from Seattle! Audio levels sound super balanced.' },
  { text: 'Will this recording be saved to your profile after the stream?', isQuestion: true },
  { text: 'Those textures look incredible in motion.' },
  { text: 'How long did you spend prepping before going live?', isQuestion: true },
];

const SIMULATED_GUEST_AUTHORS = [
  {
    uid: 'sim_guest_hana',
    username: 'hana.creates',
    displayName: 'Hana Mori',
    avatarUrl: '/src/assets/images/creator_maya_1797445877103.jpg',
  },
  {
    uid: 'sim_guest_jules',
    username: 'jules.tape',
    displayName: 'Jules Kim',
    avatarUrl: '/src/assets/images/creator_leo_1797445878370.jpg',
  },
  {
    uid: 'sim_guest_aria',
    username: 'aria.lens',
    displayName: 'Aria Patel',
    avatarUrl: '/src/assets/images/post_coastal_drive_1797445880509.jpg',
  },
  {
    uid: 'sim_guest_nico',
    username: 'nico.wave',
    displayName: 'Nico Vermeer',
    avatarUrl: '/src/assets/images/post_synth_desk_1797445880437.jpg',
  },
];

function formatDurationClock(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function LiveStreamStudio({
  mode,
  session,
  onClose,
  onSessionEnded,
  onOpenProfile,
}: LiveStreamStudioProps) {
  const {
    firebaseUser,
    profile,
    followingIds,
    pendingFollowIds,
    blockedIds,
    mutedIds,
    safetySettings,
    openAuthModal,
    toggleFollow,
  } = useAuth();

  // Host setup state
  const [phase, setPhase] = useState<BroadcastPhase>(mode === 'host' ? 'setup' : 'live');
  const [title, setTitle] = useState(
    mode === 'host' ? 'Behind-the-Scenes Studio Session & Live Q&A' : session?.title || ''
  );
  const [category, setCategory] = useState<Exclude<LiveSessionCategory, 'All'>>(
    session?.category || 'Art & Design'
  );
  const [audience, setAudience] = useState<'public' | 'followers'>('public');
  const [tagsInput, setTagsInput] = useState('studio, live, behindthescenes');
  const [sourceMode, setSourceMode] = useState<'scene' | 'camera'>('scene');
  const [sceneId, setSceneId] = useState<StudioSceneId>('ceramic');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  // Setup optional poll
  const [includeInitialPoll, setIncludeInitialPoll] = useState(false);
  const [pollQuestionInput, setPollQuestionInput] = useState('What should we cover next?');
  const [pollOptionAInput, setPollOptionAInput] = useState('Process breakdown');
  const [pollOptionBInput, setPollOptionBInput] = useState('Open Q&A');

  // Live broadcast controls & telemetry
  const [micMuted, setMicMuted] = useState(false);
  const [camHidden, setCamHidden] = useState(false);
  const [coHostActive, setCoHostActive] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [startedAt] = useState<number>(() => session?.startedAt || Date.now());
  const [viewerCount, setViewerCount] = useState<number>(() =>
    mode === 'watch' && session ? session.viewersCount : 14
  );
  const [peakViewers, setPeakViewers] = useState<number>(() =>
    mode === 'watch' && session ? session.viewersCount : 14
  );
  const [totalReactions, setTotalReactions] = useState(mode === 'watch' ? 142 : 0);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [audioBars, setAudioBars] = useState<number[]>([35, 68, 48, 82, 54, 70, 42]);

  // Interactive chat, pinned message, and poll
  const [chatMessages, setChatMessages] = useState<LiveChatMessage[]>(() => {
    if (mode === 'watch' && session) {
      return [
        {
          id: 'seed_msg_1',
          authorUsername: session.hostUsername,
          authorDisplayName: session.hostDisplayName,
          authorAvatarUrl: session.hostAvatarUrl,
          text: `Welcome everyone! Feel free to drop questions about "${session.title}".`,
          isHost: true,
          createdAt: Date.now() - 45000,
        },
        {
          id: 'seed_msg_2',
          authorUsername: 'hana.creates',
          authorDisplayName: 'Hana Mori',
          authorAvatarUrl: '/src/assets/images/creator_maya_1797445877103.jpg',
          text: 'Been looking forward to this stream all week!',
          createdAt: Date.now() - 25000,
        },
        {
          id: 'seed_msg_3',
          authorUsername: 'jules.tape',
          authorDisplayName: 'Jules Kim',
          authorAvatarUrl: '/src/assets/images/creator_leo_1797445878370.jpg',
          text: 'What lens or setup gives that warm shadow roll-off?',
          isQuestion: true,
          createdAt: Date.now() - 12000,
        },
      ];
    }
    return [];
  });
  const [pinnedMessage, setPinnedMessage] = useState<LiveChatMessage | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [askAsQuestion, setAskAsQuestion] = useState(false);

  const [activePoll, setActivePoll] = useState<LivePoll | null>(() =>
    mode === 'watch' && session?.initialPoll ? { ...session.initialPoll } : null
  );
  const [pollDrawerOpen, setPollDrawerOpen] = useState(false);
  const [newPollQuestion, setNewPollQuestion] = useState('');
  const [newPollOptionA, setNewPollOptionA] = useState('');
  const [newPollOptionB, setNewPollOptionB] = useState('');

  // Media stream cleanup ref
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const stopCameraStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCameraStream = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Using Simulated Studio Scene.');
      setSourceMode('scene');
      return;
    }
    try {
      stopCameraStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      mediaStreamRef.current = stream;
      setCameraActive(true);
      setCamHidden(false);
      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera permission denied or no webcam detected. Switched to Studio Scene.');
      setSourceMode('scene');
      setCameraActive(false);
    }
  }, [stopCameraStream]);

  // Attach media stream if video ref mounts after stream starts
  useEffect(() => {
    if (cameraActive && mediaStreamRef.current && videoElRef.current) {
      videoElRef.current.srcObject = mediaStreamRef.current;
    }
  }, [cameraActive, phase, camHidden]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Respect mute toggle on live audio track
  useEffect(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !micMuted;
      });
    }
  }, [micMuted]);

  // Auto-scroll chat feed
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages.length]);

  const spawnReaction = useCallback((kind: 'heart' | 'flame' | 'sparkles') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const leftPct = 14 + Math.round(Math.random() * 72);
    setTotalReactions((prev) => prev + 1);
    setFloatingReactions((prev) => [...prev.slice(-14), { id, kind, leftPct }]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
  }, []);

  // Elapsed timer + audio visualizer ticks during live phase
  useEffect(() => {
    if (phase !== 'live') return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setAudioBars((prev) =>
        prev.map(() => (micMuted ? 12 : 20 + Math.round(Math.random() * 75)))
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, micMuted]);

  // Live audience simulation loop (viewers, chat, reactions, poll votes)
  useEffect(() => {
    if (phase !== 'live') return;

    let idx = Math.floor(Math.random() * SIMULATED_AUDIENCE_MESSAGES.length);
    const interval = window.setInterval(() => {
      // Natural viewer fluctuation
      setViewerCount((prev) => {
        const delta = Math.floor(Math.random() * 7) - 2; // slight upward bias
        const next = Math.max(8, prev + delta);
        setPeakViewers((pk) => Math.max(pk, next));
        return next;
      });

      // Push contextual simulated chat message ~65% of ticks
      if (Math.random() < 0.68) {
        const guest =
          SIMULATED_GUEST_AUTHORS[Math.floor(Math.random() * SIMULATED_GUEST_AUTHORS.length)];
        const template = SIMULATED_AUDIENCE_MESSAGES[idx % SIMULATED_AUDIENCE_MESSAGES.length];
        idx += 1;

        setChatMessages((prev) => [
          ...prev.slice(-59),
          {
            id: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            authorUsername: guest.username,
            authorDisplayName: guest.displayName,
            authorAvatarUrl: guest.avatarUrl,
            text: template.text,
            isQuestion: template.isQuestion,
            createdAt: Date.now(),
          },
        ]);
      }

      // Trigger occasional floating reaction
      if (Math.random() < 0.75) {
        const kinds: ('heart' | 'flame' | 'sparkles')[] = ['heart', 'flame', 'sparkles'];
        spawnReaction(kinds[Math.floor(Math.random() * kinds.length)]);
      }

      // Simulated vote in active poll
      setActivePoll((prev) => {
        if (!prev) return null;
        if (Math.random() > 0.55) return prev;
        const pickA = Math.random() < 0.54;
        return {
          ...prev,
          votesA: prev.votesA + (pickA ? 1 : 0),
          votesB: prev.votesB + (pickA ? 0 : 1),
        };
      });
    }, 3200);

    return () => window.clearInterval(interval);
  }, [phase, spawnReaction]);

  const currentScene = useMemo(
    () => STUDIO_SCENES.find((s) => s.id === sceneId) || STUDIO_SCENES[0],
    [sceneId]
  );

  const hostProfile: UserProfile | null = useMemo(() => {
    if (mode === 'watch' && session) {
      return (
        SAMPLE_USERS.find((u) => u.uid === session.hostId) || {
          uid: session.hostId,
          username: session.hostUsername,
          displayName: session.hostDisplayName,
          bio: '',
          avatarUrl: session.hostAvatarUrl,
          links: [],
          isPrivate: false,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          isSample: session.isSample,
        }
      );
    }
    return profile;
  }, [mode, session, profile]);

  const coHostSample = useMemo(() => {
    const candidate = SAMPLE_USERS.find((u) => u.uid !== hostProfile?.uid) || SAMPLE_USERS[0];
    return candidate;
  }, [hostProfile?.uid]);

  const filteredKeywords = useMemo(
    () => (safetySettings?.filteredKeywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean),
    [safetySettings?.filteredKeywords]
  );

  const visibleChatMessages = useMemo(() => {
    return chatMessages.filter((msg) => {
      if (blockedIds.has(msg.authorUsername) || mutedIds.has(msg.authorUsername)) {
        return false;
      }
      if (safetySettings?.hideFilteredComments && filteredKeywords.length > 0) {
        const lower = msg.text.toLowerCase();
        if (filteredKeywords.some((kw) => lower.includes(kw))) {
          return false;
        }
      }
      return true;
    });
  }, [chatMessages, blockedIds, mutedIds, safetySettings?.hideFilteredComments, filteredKeywords]);

  const handleStartBroadcast = () => {
    if (!firebaseUser || !profile) {
      openAuthModal('Sign in to host a live broadcast simulation on Loop.');
      return;
    }
    const cleanTitle = title.trim() || 'Live Studio Session';
    setTitle(cleanTitle);

    if (includeInitialPoll && pollQuestionInput.trim() && pollOptionAInput.trim() && pollOptionBInput.trim()) {
      setActivePoll({
        id: `poll_${Date.now()}`,
        question: pollQuestionInput.trim(),
        optionA: pollOptionAInput.trim(),
        optionB: pollOptionBInput.trim(),
        votesA: 0,
        votesB: 0,
      });
    }

    setChatMessages([
      {
        id: `host_welcome_${Date.now()}`,
        authorUsername: profile.username,
        authorDisplayName: profile.displayName,
        authorAvatarUrl: profile.avatarUrl,
        text: `Live room started (${audience === 'followers' ? 'Followers only' : 'Public'}). Say hello in chat!`,
        isHost: true,
        createdAt: Date.now(),
      },
    ]);
    setElapsedSec(0);
    setViewerCount(16);
    setPeakViewers(16);
    setPhase('live');
  };

  const handleEndBroadcast = () => {
    stopCameraStream();
    setPhase('ended');
  };

  const handleDoneAfterSummary = () => {
    if (mode === 'host' && profile && onSessionEnded) {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      onSessionEnded({
        id: `live_replay_${Date.now()}`,
        hostId: profile.uid,
        hostUsername: profile.username,
        hostDisplayName: profile.displayName,
        hostAvatarUrl: profile.avatarUrl,
        title: title.trim() || 'Live Studio Session',
        category,
        thumbnailUrl: currentScene.imageUrl,
        viewersCount: viewerCount,
        peakViewers,
        durationSec: elapsedSec,
        startedAt,
        isLive: false,
        tags: parsedTags.length > 0 ? parsedTags : ['live'],
      });
    }
    onClose();
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    if (!firebaseUser || !profile) {
      openAuthModal('Sign in to chat in live rooms on Loop.');
      return;
    }

    const newMsg: LiveChatMessage = {
      id: `user_${Date.now()}`,
      authorUsername: profile.username,
      authorDisplayName: profile.displayName,
      authorAvatarUrl: profile.avatarUrl,
      text,
      isHost: mode === 'host',
      isQuestion: mode === 'watch' && askAsQuestion,
      createdAt: Date.now(),
    };
    setChatMessages((prev) => [...prev.slice(-59), newMsg]);
    setChatInput('');
    setAskAsQuestion(false);
  };

  const handleSimulateViewerSurge = () => {
    setViewerCount((v) => {
      const boosted = v + 12;
      setPeakViewers((pk) => Math.max(pk, boosted));
      return boosted;
    });
    const guest = SIMULATED_GUEST_AUTHORS[Math.floor(Math.random() * SIMULATED_GUEST_AUTHORS.length)];
    const questions = [
      'Can you share your lighting or mic distance settings?',
      'How do you stay consistent while creating solo?',
      'Will you collaborate with other Loop creators this month?',
    ];
    setChatMessages((prev) => [
      ...prev.slice(-59),
      {
        id: `surge_${Date.now()}`,
        authorUsername: guest.username,
        authorDisplayName: guest.displayName,
        authorAvatarUrl: guest.avatarUrl,
        text: questions[Math.floor(Math.random() * questions.length)],
        isQuestion: true,
        createdAt: Date.now(),
      },
    ]);
    spawnReaction('sparkles');
    spawnReaction('heart');
  };

  const handleVotePoll = (option: 'A' | 'B') => {
    if (!activePoll || activePoll.userVote) return;
    if (!firebaseUser) {
      openAuthModal('Sign in to vote in live polls.');
      return;
    }
    setActivePoll((prev) =>
      prev
        ? {
            ...prev,
            votesA: prev.votesA + (option === 'A' ? 1 : 0),
            votesB: prev.votesB + (option === 'B' ? 1 : 0),
            userVote: option,
          }
        : null
    );
  };

  const handleLaunchPoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPollQuestion.trim() || !newPollOptionA.trim() || !newPollOptionB.trim()) return;
    setActivePoll({
      id: `poll_${Date.now()}`,
      question: newPollQuestion.trim(),
      optionA: newPollOptionA.trim(),
      optionB: newPollOptionB.trim(),
      votesA: 0,
      votesB: 0,
    });
    setNewPollQuestion('');
    setNewPollOptionA('');
    setNewPollOptionB('');
    setPollDrawerOpen(false);
  };

  const displayImageUrl =
    mode === 'watch' && session ? session.thumbnailUrl : currentScene.imageUrl;

  const isFollowingHost = hostProfile ? followingIds.has(hostProfile.uid) : false;
  const isPendingHost = hostProfile ? pendingFollowIds.has(hostProfile.uid) : false;

  const totalPollVotes = activePoll ? activePoll.votesA + activePoll.votesB : 0;
  const pctA =
    activePoll && totalPollVotes > 0
      ? Math.round((activePoll.votesA / totalPollVotes) * 100)
      : 50;
  const pctB = activePoll && totalPollVotes > 0 ? 100 - pctA : 50;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'host' ? 'Live broadcast studio' : 'Live stream viewer'}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl bg-white dark:bg-[#111114] sm:rounded-2xl border-0 sm:border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Studio Bar */}
        <div className="h-14 px-4 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide ${
                phase === 'live'
                  ? 'bg-[#E8452E] text-white'
                  : phase === 'ended'
                  ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
                  : 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {phase === 'live' ? 'Live' : phase === 'ended' ? 'Ended' : 'Studio Setup'}
            </span>
            <h2 className="font-display text-sm sm:text-base font-bold truncate">
              {phase === 'setup'
                ? 'Go Live on Loop'
                : phase === 'ended'
                ? 'Broadcast Summary'
                : title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === 'live' && (
              <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-300 mr-1">
                <span className="inline-flex items-center gap-1 font-mono-nums font-semibold">
                  <Eye className="w-3.5 h-3.5 text-[#E8452E]" />
                  {formatCount(viewerCount)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-nums text-zinc-500">
                  <Clock className="w-3.5 h-3.5" />
                  {formatDurationClock(elapsedSec)}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                stopCameraStream();
                onClose();
              }}
              aria-label="Close live studio"
              className="min-w-[40px] min-h-[40px] rounded-xl inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* STAGE 1: HOST SETUP */}
        {phase === 'setup' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Preview Pane */}
            <div className="lg:col-span-6 space-y-3">
              <div className="relative aspect-[4/3] sm:aspect-video rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                {sourceMode === 'camera' && cameraActive && !camHidden ? (
                  <video
                    ref={videoElRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <>
                    <img
                      src={currentScene.imageUrl}
                      alt={currentScene.label}
                      className="w-full h-full object-cover opacity-85"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/30" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                      <div>
                        <p className="text-xs font-semibold">{currentScene.label}</p>
                        <p className="text-[11px] text-white/75">{currentScene.ambientLabel}</p>
                      </div>
                      <span className="px-2 py-1 rounded-md bg-black/50 text-[11px] font-medium">
                        Simulated Feed
                      </span>
                    </div>
                  </>
                )}

                {/* Top preview source pills */}
                <div className="absolute top-3 left-3 flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-black/60 text-white text-[11px] font-medium backdrop-blur-sm">
                    {sourceMode === 'camera' && cameraActive ? 'Live Camera' : 'Studio Scene'}
                  </span>
                  {micMuted && (
                    <span className="px-2 py-1 rounded-lg bg-[#E8452E] text-white text-[11px] font-semibold">
                      Mic muted
                    </span>
                  )}
                </div>
              </div>

              {cameraError && (
                <div className="rounded-xl border border-amber-300/60 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
              )}

              {/* Source Switcher */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setSourceMode('scene');
                    setCameraError(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    sourceMode === 'scene'
                      ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                      : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  Studio Scene
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode('camera');
                    startCameraStream();
                  }}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    sourceMode === 'camera'
                      ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                      : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                  }`}
                >
                  <Camera className="w-4 h-4" />
                  Use Camera & Mic
                </button>
              </div>

              {sourceMode === 'scene' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {STUDIO_SCENES.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSceneId(sc.id)}
                      className={`rounded-xl overflow-hidden border text-left transition-all ${
                        sceneId === sc.id
                          ? 'border-[#E8452E] ring-2 ring-[#E8452E]/25'
                          : 'border-zinc-200 dark:border-zinc-800 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <img src={sc.imageUrl} alt={sc.label} className="w-full h-14 object-cover" />
                      <p className="px-2 py-1.5 text-[11px] font-semibold truncate">{sc.label}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Broadcast Config Form */}
            <div className="lg:col-span-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="live-title" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Stream title
                </label>
                <input
                  id="live-title"
                  type="text"
                  maxLength={90}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="What are you creating live today?"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-sm focus:outline-none focus:border-[#E8452E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="live-category" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Category
                  </label>
                  <select
                    id="live-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Exclude<LiveSessionCategory, 'All'>)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-sm focus:outline-none focus:border-[#E8452E]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
                    Audience
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAudience('public')}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                        audience === 'public'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudience('followers')}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                        audience === 'followers'
                          ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      Followers
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="live-tags" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Topic tags (comma separated)
                </label>
                <input
                  id="live-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="studio, behindthescenes, qa"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-sm focus:outline-none focus:border-[#E8452E]"
                />
              </div>

              {/* Optional Initial Poll */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold">Launch with an interactive poll</p>
                    <p className="text-[11px] text-zinc-500">
                      Let simulated and live viewers vote right away
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeInitialPoll}
                    onClick={() => setIncludeInitialPoll((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      includeInitialPoll ? 'bg-[#E8452E]' : 'bg-zinc-300 dark:bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                        includeInitialPoll ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {includeInitialPoll && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={pollQuestionInput}
                      onChange={(e) => setPollQuestionInput(e.target.value)}
                      placeholder="Poll question"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={pollOptionAInput}
                        onChange={(e) => setPollOptionAInput(e.target.value)}
                        placeholder="Option A"
                        className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs"
                      />
                      <input
                        type="text"
                        value={pollOptionBInput}
                        onChange={(e) => setPollOptionBInput(e.target.value)}
                        placeholder="Option B"
                        className="w-full min-h-[40px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleStartBroadcast}
                className="w-full min-h-[48px] rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
              >
                <Radio className="w-4 h-4" />
                Start Broadcast Simulation
              </button>
            </div>
          </div>
        )}

        {/* STAGE 2: ACTIVE LIVE ROOM (HOST OR WATCH) */}
        {phase === 'live' && (
          <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-hidden">
            {/* Left Video / Stage Area */}
            <div className="lg:col-span-7 flex flex-col bg-zinc-950 relative min-h-[260px] sm:min-h-[380px] lg:min-h-0">
              <div className="relative flex-1 overflow-hidden flex items-center justify-center">
                {/* Main stream visual */}
                {mode === 'host' && sourceMode === 'camera' && cameraActive && !camHidden ? (
                  <video
                    ref={videoElRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="relative w-full h-full">
                    <img
                      src={displayImageUrl}
                      alt={title}
                      className={`w-full h-full object-cover transition-opacity duration-300 ${
                        camHidden ? 'opacity-20 blur-md' : 'opacity-90'
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/45" />
                    {camHidden && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 gap-2">
                        <CameraOff className="w-8 h-8" />
                        <p className="text-xs font-medium">Camera paused — Audio still live</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Co-host Split Overlay */}
                {coHostActive && (
                  <div className="absolute top-14 right-3 w-32 sm:w-40 aspect-[4/3] rounded-xl overflow-hidden border-2 border-white/80 shadow-xl bg-zinc-900">
                    <img
                      src={coHostSample.avatarUrl}
                      alt={coHostSample.displayName}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 flex items-center justify-between text-[10px] text-white">
                      <span className="truncate font-semibold">@{coHostSample.username}</span>
                      <span className="text-emerald-400 font-semibold">Guest</span>
                    </div>
                  </div>
                )}

                {/* Top Overlay Bar: Host Info + Live Metrics */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 bg-black/55 backdrop-blur-md rounded-xl p-1.5 pr-3 text-white min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (hostProfile) {
                          stopCameraStream();
                          onClose();
                          onOpenProfile(hostProfile.uid, hostProfile.username);
                        }
                      }}
                      className="flex items-center gap-2 min-w-0 text-left"
                    >
                      <Avatar
                        src={hostProfile?.avatarUrl}
                        name={hostProfile?.displayName || 'Creator'}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {hostProfile?.displayName || 'You'}
                        </p>
                        <p className="text-[10px] text-white/75 truncate">
                          @{hostProfile?.username || 'creator'}
                        </p>
                      </div>
                    </button>

                    {mode === 'watch' && hostProfile && hostProfile.uid !== profile?.uid && (
                      <button
                        type="button"
                        onClick={() => toggleFollow(hostProfile)}
                        className={`ml-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 ${
                          isFollowingHost
                            ? 'bg-white/15 text-white'
                            : isPendingHost
                            ? 'bg-white/15 text-white/80'
                            : 'bg-[#E8452E] text-white'
                        }`}
                      >
                        {isFollowingHost ? 'Following' : isPendingHost ? 'Requested' : 'Follow'}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2.5 py-1.5 rounded-xl bg-black/55 backdrop-blur-md text-white text-[11px] font-mono-nums font-semibold inline-flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-[#FF5A43]" />
                      {formatCount(viewerCount)}
                    </span>
                    <span className="px-2.5 py-1.5 rounded-xl bg-black/55 backdrop-blur-md text-white text-[11px] font-mono-nums inline-flex items-center gap-1">
                      {formatDurationClock(elapsedSec)}
                    </span>
                  </div>
                </div>

                {/* Audio Meter & Stream Health Badge */}
                <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-black/55 backdrop-blur-md px-2.5 py-1.5 rounded-xl text-white">
                  <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                    {audioBars.map((bar, index) => (
                      <span
                        key={index}
                        className={`w-1 rounded-full transition-all duration-300 ${
                          micMuted ? 'bg-zinc-500 h-1' : 'bg-emerald-400'
                        }`}
                        style={{ height: micMuted ? '20%' : `${bar}%` }}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-mono-nums text-white/85">
                    1080p · {mode === 'host' ? 'Simulated Broadcast' : 'Live Feed'}
                  </span>
                </div>

                {/* Floating Reactions */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {floatingReactions.map((r) => (
                    <div
                      key={r.id}
                      style={{ left: `${r.leftPct}%` }}
                      className="absolute bottom-12 animate-bounce text-white drop-shadow-md"
                    >
                      {r.kind === 'heart' && <Heart className="w-6 h-6 fill-[#FF5A43] text-[#FF5A43]" />}
                      {r.kind === 'flame' && <Flame className="w-6 h-6 fill-amber-400 text-amber-400" />}
                      {r.kind === 'sparkles' && <Sparkles className="w-6 h-6 text-sky-300" />}
                    </div>
                  ))}
                </div>

                {/* Pinned Q&A / Chat Banner */}
                {pinnedMessage && (
                  <div className="absolute bottom-12 left-3 right-3 bg-black/75 backdrop-blur-md border border-white/15 rounded-xl p-2.5 text-white flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5A43] flex items-center gap-1">
                        <Pin className="w-3 h-3" />
                        Pinned {pinnedMessage.isQuestion ? 'Question' : 'Comment'} · @
                        {pinnedMessage.authorUsername}
                      </p>
                      <p className="text-xs mt-0.5 line-clamp-2">{pinnedMessage.text}</p>
                    </div>
                    {mode === 'host' && (
                      <button
                        type="button"
                        onClick={() => setPinnedMessage(null)}
                        aria-label="Unpin message"
                        className="min-w-[32px] min-h-[32px] rounded-lg hover:bg-white/10 inline-flex items-center justify-center shrink-0"
                      >
                        <PinOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Studio / Viewer Control Bar */}
              <div className="bg-zinc-900 border-t border-zinc-800 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                {mode === 'host' ? (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setMicMuted((m) => !m)}
                        aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          micMuted
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                        }`}
                      >
                        {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        <span className="hidden sm:inline">{micMuted ? 'Unmute' : 'Mic'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCamHidden((c) => !c)}
                        aria-label={camHidden ? 'Show video' : 'Hide video'}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          camHidden
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                        }`}
                      >
                        {camHidden ? <CameraOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                        <span className="hidden sm:inline">{camHidden ? 'Cam Off' : 'Cam'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCoHostActive((v) => !v)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          coHostActive
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                        }`}
                      >
                        <Users className="w-4 h-4" />
                        <span className="hidden sm:inline">
                          {coHostActive ? 'Remove Co-Host' : 'Co-Host'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPollDrawerOpen((v) => !v)}
                        className="min-h-[40px] px-3 rounded-xl bg-zinc-800 text-zinc-100 hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <BarChart2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Poll</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSimulateViewerSurge}
                        title="Trigger a simulated wave of viewers and a viewer question"
                        className="min-h-[40px] px-3 rounded-xl bg-zinc-800 text-amber-300 hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Zap className="w-4 h-4" />
                        <span className="hidden md:inline">Boost Sim</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleEndBroadcast}
                      className="min-h-[40px] px-4 rounded-xl bg-[#E8452E] text-white text-xs font-bold hover:opacity-95 transition-opacity"
                    >
                      End Stream
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-xs text-zinc-300">
                      <span className="font-mono-nums font-semibold">
                        {formatCount(totalReactions)} reactions
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => spawnReaction('heart')}
                        aria-label="Send heart reaction"
                        className="min-h-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Heart className="w-4 h-4 text-[#FF5A43]" />
                        Heart
                      </button>
                      <button
                        type="button"
                        onClick={() => spawnReaction('flame')}
                        aria-label="Send fire reaction"
                        className="min-h-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Flame className="w-4 h-4 text-amber-400" />
                        Fire
                      </button>
                      <button
                        type="button"
                        onClick={() => spawnReaction('sparkles')}
                        aria-label="Send applause reaction"
                        className="min-h-[40px] px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4 text-sky-300" />
                        Spark
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Right Sidebar: Live Poll + Chat Feed */}
            <div className="lg:col-span-5 flex flex-col flex-1 min-h-0 bg-white dark:bg-[#111114] border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-800">
              {/* Host New Poll Creator Drawer */}
              {mode === 'host' && pollDrawerOpen && (
                <form
                  onSubmit={handleLaunchPoll}
                  className="p-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold">Launch Live Poll</p>
                    <button
                      type="button"
                      onClick={() => setPollDrawerOpen(false)}
                      className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Cancel
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={newPollQuestion}
                    onChange={(e) => setNewPollQuestion(e.target.value)}
                    placeholder="Ask viewers a question..."
                    className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newPollOptionA}
                      onChange={(e) => setNewPollOptionA(e.target.value)}
                      placeholder="Option A"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newPollOptionB}
                      onChange={(e) => setNewPollOptionB(e.target.value)}
                      placeholder="Option B"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[38px] rounded-lg bg-[#E8452E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Post Poll to Live Room
                  </button>
                </form>
              )}

              {/* Active Poll Card */}
              {activePoll && (
                <div className="p-3 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-[#FAFAFB] dark:bg-[#16161B] space-y-2 shrink-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#E8452E] dark:text-[#FF5A43] uppercase tracking-wide flex items-center gap-1">
                        <BarChart2 className="w-3 h-3" />
                        Live Poll · {totalPollVotes} votes
                      </p>
                      <p className="text-xs font-semibold mt-0.5">{activePoll.question}</p>
                    </div>
                    {mode === 'host' && (
                      <button
                        type="button"
                        onClick={() => setActivePoll(null)}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 shrink-0"
                      >
                        Close
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => handleVotePoll('A')}
                      disabled={Boolean(activePoll.userVote)}
                      className={`w-full relative min-h-[36px] rounded-lg border overflow-hidden text-left px-3 py-1.5 flex items-center justify-between text-xs transition-colors ${
                        activePoll.userVote === 'A'
                          ? 'border-[#E8452E] font-semibold'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      <span
                        className="absolute inset-y-0 left-0 bg-[#E8452E]/15 transition-all duration-300"
                        style={{ width: `${pctA}%` }}
                      />
                      <span className="relative z-10 truncate pr-2">{activePoll.optionA}</span>
                      <span className="relative z-10 font-mono-nums font-semibold text-[11px]">
                        {pctA}%
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleVotePoll('B')}
                      disabled={Boolean(activePoll.userVote)}
                      className={`w-full relative min-h-[36px] rounded-lg border overflow-hidden text-left px-3 py-1.5 flex items-center justify-between text-xs transition-colors ${
                        activePoll.userVote === 'B'
                          ? 'border-[#E8452E] font-semibold'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                      }`}
                    >
                      <span
                        className="absolute inset-y-0 left-0 bg-[#E8452E]/15 transition-all duration-300"
                        style={{ width: `${pctB}%` }}
                      />
                      <span className="relative z-10 truncate pr-2">{activePoll.optionB}</span>
                      <span className="relative z-10 font-mono-nums font-semibold text-[11px]">
                        {pctB}%
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Chat Header */}
              <div className="px-3.5 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between shrink-0">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#E8452E]" />
                  Live Chat
                </span>
                <span className="text-[11px] text-zinc-500 font-mono-nums">
                  {visibleChatMessages.length} messages
                </span>
              </div>

              {/* Chat Scroll Area */}
              <div
                ref={chatScrollRef}
                className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-2.5"
              >
                {visibleChatMessages.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8">
                    Live audience messages will appear here as viewers join.
                  </p>
                ) : (
                  visibleChatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`group flex items-start gap-2 rounded-xl p-1.5 transition-colors ${
                        msg.isQuestion
                          ? 'bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/50'
                      }`}
                    >
                      <Avatar src={msg.authorAvatarUrl} name={msg.authorDisplayName} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold truncate">
                            @{msg.authorUsername}
                          </span>
                          {msg.isHost && (
                            <span className="px-1.5 py-0.5 rounded bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] text-[10px] font-bold">
                              Host
                            </span>
                          )}
                          {msg.isQuestion && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              Q&A
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-700 dark:text-zinc-200 break-words mt-0.5">
                          {msg.text}
                        </p>
                      </div>

                      {mode === 'host' && (
                        <button
                          type="button"
                          onClick={() =>
                            setPinnedMessage((curr) => (curr?.id === msg.id ? null : msg))
                          }
                          aria-label={pinnedMessage?.id === msg.id ? 'Unpin message' : 'Pin message'}
                          className={`min-w-[30px] min-h-[30px] rounded-lg inline-flex items-center justify-center shrink-0 transition-opacity ${
                            pinnedMessage?.id === msg.id
                              ? 'text-[#E8452E] opacity-100'
                              : 'text-zinc-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-zinc-800 dark:hover:text-zinc-100'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Chat Composer */}
              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2 shrink-0"
              >
                {mode === 'watch' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={askAsQuestion}
                      onChange={(e) => setAskAsQuestion(e.target.checked)}
                      className="rounded border-zinc-300 text-[#E8452E] focus:ring-[#E8452E]"
                    />
                    Mark message as a Q&A question for the host
                  </label>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      mode === 'host' ? 'Reply to your live audience...' : 'Say something in chat...'
                    }
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 text-xs focus:outline-none focus:border-[#E8452E]"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    disabled={!chatInput.trim()}
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-[#E8452E] text-white inline-flex items-center justify-center disabled:opacity-40 hover:opacity-95 transition-opacity"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* STAGE 3: POST-STREAM ANALYTICS SUMMARY */}
        {phase === 'ended' && (
          <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
            <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-[#FAFAFB] dark:bg-[#141417] p-6 space-y-5 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>

              <div>
                <h3 className="font-display text-lg font-bold">Broadcast Complete</h3>
                <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{title}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#111114] p-3">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 text-[#E8452E]" />
                    Peak Viewers
                  </p>
                  <p className="font-display text-xl font-bold font-mono-nums mt-1">
                    {formatCount(peakViewers)}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#111114] p-3">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E8452E]" />
                    Duration
                  </p>
                  <p className="font-display text-xl font-bold font-mono-nums mt-1">
                    {formatDurationClock(elapsedSec)}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#111114] p-3">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5 text-[#E8452E]" />
                    Chat Messages
                  </p>
                  <p className="font-display text-xl font-bold font-mono-nums mt-1">
                    {formatCount(visibleChatMessages.length)}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-[#111114] p-3">
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-[#E8452E]" />
                    Reactions
                  </p>
                  <p className="font-display text-xl font-bold font-mono-nums mt-1">
                    {formatCount(totalReactions)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDoneAfterSummary}
                className="w-full min-h-[46px] rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
              >
                Save Replay Summary & Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
