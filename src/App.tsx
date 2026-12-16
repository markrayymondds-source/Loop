import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Clapperboard,
  Compass,
  Film,
  Home,
  MessageSquare,
  Moon,
  PlusSquare,
  Radio,
  Settings,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { Avatar } from './components/Avatar';
import { CloseFriendsModal } from './components/CloseFriendsModal';
import { CommentsModal, type CommentTarget } from './components/CommentsModal';
import { CreatePostModal } from './components/CreatePostModal';
import { CreatorDashboardView } from './components/CreatorDashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { FeedView } from './components/FeedView';
import { LiveView } from './components/LiveView';
import { LoopLogo } from './components/LoopLogo';
import { MessagesView } from './components/MessagesView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { ProfileView } from './components/ProfileView';
import { ReportModal, type ReportTarget } from './components/ReportModal';
import { SafetyView } from './components/SafetyView';
import { SettingsView } from './components/SettingsView';
import { ShortsView } from './components/ShortsView';
import { VideosView } from './components/VideosView';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SAMPLE_USERS } from './data/sampleData';
import type {
  CreateMode,
  FeedTab,
  NavTab,
  Post,
  Story,
  ThemeMode,
  UserProfile,
  VideoItem,
} from './types';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'create', label: 'Create', icon: PlusSquare },
  { id: 'shorts', label: 'Shorts', icon: Clapperboard },
  { id: 'videos', label: 'Videos', icon: Film },
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: User },
];

function LoopShell() {
  const {
    firebaseUser,
    profile,
    followingIds,
    pendingFollowIds,
    incomingFollowRequests,
    unreadNotificationsCount,
    blockedIds,
    mutedIds,
    isAdmin,
    openAuthModal,
    toggleFollow,
  } = useAuth();

  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );
  const [defaultFeedTab, setDefaultFeedTab] = useState<FeedTab>(() => {
    try {
      const saved = localStorage.getItem('loop-default-feed');
      return saved === 'following' ? 'following' : 'forYou';
    } catch {
      return 'forYou';
    }
  });
  const [defaultMuteVideos, setDefaultMuteVideos] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('loop-default-mute');
      return saved === 'false' ? false : true;
    } catch {
      return true;
    }
  });
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [subView, setSubView] = useState<'dashboard' | 'safety' | null>(null);
  const [feedTab, setFeedTab] = useState<FeedTab>(() => {
    try {
      const saved = localStorage.getItem('loop-default-feed');
      return saved === 'following' ? 'following' : 'forYou';
    } catch {
      return 'forYou';
    }
  });
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createInitialMode, setCreateInitialMode] = useState<CreateMode>('post');
  const [closeFriendsOpen, setCloseFriendsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [commentTarget, setCommentTarget] = useState<CommentTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [chatTargetUser, setChatTargetUser] = useState<UserProfile | null>(null);
  const [newlyCreatedPost, setNewlyCreatedPost] = useState<Post | null>(null);
  const [newlyCreatedStory, setNewlyCreatedStory] = useState<Story | null>(null);
  const [newlyCreatedShort, setNewlyCreatedShort] = useState<VideoItem | null>(null);
  const [newlyCreatedVideo, setNewlyCreatedVideo] = useState<VideoItem | null>(null);
  const [selectedExploreVideo, setSelectedExploreVideo] = useState<VideoItem | null>(null);
  const [lastCommentEvent, setLastCommentEvent] = useState<{
    targetId: string;
    kind: 'post' | 'short' | 'video';
    delta: number;
    seq: number;
  } | null>(null);

  const [viewingProfileTarget, setViewingProfileTarget] = useState<{
    uid: string;
    username: string;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('loop-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const handleDefaultFeedTabChange = (nextTab: FeedTab) => {
    setDefaultFeedTab(nextTab);
    setFeedTab(nextTab);
    try {
      localStorage.setItem('loop-default-feed', nextTab);
    } catch {
      // ignore storage errors
    }
  };

  const handleDefaultMuteVideosChange = (muted: boolean) => {
    setDefaultMuteVideos(muted);
    try {
      localStorage.setItem('loop-default-mute', String(muted));
    } catch {
      // ignore storage errors
    }
  };

  const openCreateWithMode = (mode: CreateMode = 'post') => {
    if (!firebaseUser) {
      openAuthModal('Sign in to publish posts, 24h stories, Shorts, or Videos on Loop.');
      return;
    }
    setCreateInitialMode(mode);
    setCreateOpen(true);
  };

  const handleNavSelect = (id: NavTab) => {
    if (id === 'create') {
      const mode: CreateMode =
        activeTab === 'shorts' ? 'short' : activeTab === 'videos' ? 'video' : 'post';
      openCreateWithMode(mode);
      return;
    }
    setSubView(null);
    if (id === 'profile') {
      setViewingProfileTarget(null);
    }
    setActiveTab(id);
  };

  const handleOpenProfile = (uid: string, username: string) => {
    setSubView(null);
    setViewingProfileTarget({ uid, username });
    setActiveTab('profile');
  };

  const handleHashtagClick = (tag: string) => {
    setSubView(null);
    setActiveHashtag(tag);
    setFeedTab('forYou');
    setActiveTab('home');
  };

  const handleMessageUser = (target: UserProfile) => {
    if (!firebaseUser) {
      openAuthModal('Sign in to start a direct conversation on Loop.');
      return;
    }
    setSubView(null);
    setChatTargetUser(target);
    setActiveTab('messages');
  };

  const handleCommentCountDelta = (
    targetId: string,
    kind: 'post' | 'short' | 'video',
    delta: number
  ) => {
    setLastCommentEvent((prev) => ({ targetId, kind, delta, seq: (prev?.seq || 0) + 1 }));
    setCommentTarget((prev) => {
      if (!prev || prev.item.id !== targetId) return prev;
      return {
        ...prev,
        item: {
          ...prev.item,
          commentsCount: Math.max(0, prev.item.commentsCount + delta),
        },
      } as CommentTarget;
    });
    if (kind === 'post') {
      setNewlyCreatedPost((prev) =>
        prev && prev.id === targetId
          ? { ...prev, commentsCount: Math.max(0, prev.commentsCount + delta) }
          : prev
      );
    } else if (kind === 'short') {
      setNewlyCreatedShort((prev) =>
        prev && prev.id === targetId
          ? { ...prev, commentsCount: Math.max(0, prev.commentsCount + delta) }
          : prev
      );
    } else {
      setNewlyCreatedVideo((prev) =>
        prev && prev.id === targetId
          ? { ...prev, commentsCount: Math.max(0, prev.commentsCount + delta) }
          : prev
      );
    }
  };

  const pageTitle: Record<NavTab, string> = {
    home: 'Home',
    explore: 'Explore',
    create: 'Create',
    shorts: 'Shorts',
    videos: 'Videos',
    live: 'Live Streaming',
    messages: 'Messages',
    profile: viewingProfileTarget ? `@${viewingProfileTarget.username || 'creator'}` : 'Profile',
    settings: 'Settings',
  };

  const currentHeaderTitle =
    subView === 'dashboard'
      ? 'Creator Studio'
      : subView === 'safety'
      ? isAdmin
        ? 'Safety & Moderation'
        : 'Safety & Filters'
      : pageTitle[activeTab];

  const totalUnreadBadge = incomingFollowRequests.length + unreadNotificationsCount;
  const isWideLayout =
    subView === 'dashboard' ||
    (subView === null &&
      (activeTab === 'videos' ||
        activeTab === 'live' ||
        activeTab === 'explore' ||
        activeTab === 'messages'));

  return (
    <div className="min-h-screen bg-[#FAFAFB] dark:bg-[#0B0B0D] text-zinc-950 dark:text-zinc-50 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary sidebar navigation"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#111114] px-4 py-5 justify-between"
      >
        <div className="space-y-6">
          <div className="px-2">
            <button
              type="button"
              onClick={() => {
                setSubView(null);
                setActiveHashtag(null);
                setActiveTab('home');
              }}
              className="focus-visible:outline-2 focus-visible:outline-[#E8452E] rounded-lg"
            >
              <LoopLogo size={30} />
            </button>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = subView === null && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-50'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-1">
            <button
              type="button"
              onClick={() => handleNavSelect('settings')}
              aria-current={subView === null && activeTab === 'settings' ? 'page' : undefined}
              className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors whitespace-nowrap ${
                subView === null && activeTab === 'settings'
                  ? 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-50'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('dashboard')}
              className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors whitespace-nowrap ${
                subView === 'dashboard'
                  ? 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-50'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Creator Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('safety')}
              className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-3 text-xs font-medium transition-colors whitespace-nowrap ${
                subView === 'safety'
                  ? 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-50'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{isAdmin ? 'Safety & Moderation' : 'Safety & Filters'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800/80">
          <PWAInstallButton compact />

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors"
          >
            <span>{theme === 'dark' ? 'Dark mode' : 'Light mode'}</span>
            {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {firebaseUser && profile ? (
            <button
              type="button"
              onClick={() => {
                setSubView(null);
                setViewingProfileTarget(null);
                setActiveTab('profile');
              }}
              className="w-full min-h-[48px] p-2 rounded-xl flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors text-left"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold truncate">{profile.displayName}</p>
                <p className="text-[11px] text-zinc-500 truncate">@{profile.username}</p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="w-full min-h-[44px] rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold hover:opacity-95 transition-opacity"
            >
              Sign in
            </button>
          )}
        </div>
      </aside>

      {/* Main Column Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/90 dark:bg-[#111114]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <button
                type="button"
                onClick={() => {
                  setSubView(null);
                  setActiveHashtag(null);
                  setActiveTab('home');
                }}
                aria-label="Loop home"
              >
                <LoopLogo size={26} />
              </button>
            </div>
            <h2 className="hidden lg:block font-display text-base font-bold truncate">
              {currentHeaderTitle}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="lg:hidden min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => handleNavSelect('settings')}
              aria-label="Open settings"
              aria-current={subView === null && activeTab === 'settings' ? 'page' : undefined}
              className={`lg:hidden min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center transition-colors ${
                subView === null && activeTab === 'settings'
                  ? 'bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Settings className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="Open notifications"
              className="relative min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <Bell className="w-5 h-5" />
              {totalUnreadBadge > 0 && (
                <span className="absolute top-2 right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#E8452E] text-white text-[10px] font-mono-nums font-bold inline-flex items-center justify-center">
                  {totalUnreadBadge > 99 ? '99+' : totalUnreadBadge}
                </span>
              )}
            </button>

            {firebaseUser && profile ? (
              <button
                type="button"
                onClick={() => {
                  setSubView(null);
                  setViewingProfileTarget(null);
                  setActiveTab('profile');
                }}
                aria-label="Open your profile"
                className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full"
              >
                <Avatar src={profile.avatarUrl} name={profile.displayName} size="xs" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap"
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        {/* Content & Desktop Right Rail */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-20 lg:pb-8 flex gap-8 justify-center">
          <div
            className={`w-full min-w-0 ${
              isWideLayout ? 'max-w-5xl' : 'max-w-[600px]'
            }`}
          >
            {subView === 'dashboard' ? (
              <CreatorDashboardView
                onBack={() => setSubView(null)}
                onOpenPost={(post) => setCommentTarget({ kind: 'post', item: post })}
                onOpenVideo={(video) => {
                  setSubView(null);
                  setSelectedExploreVideo(video);
                  setActiveTab('videos');
                }}
                onOpenShort={() => {
                  setSubView(null);
                  setActiveTab('shorts');
                }}
                onCreatePost={() => openCreateWithMode('post')}
                onCreateVideo={() => openCreateWithMode('video')}
              />
            ) : subView === 'safety' ? (
              <SafetyView
                onBack={() => setSubView(null)}
                onOpenProfile={handleOpenProfile}
              />
            ) : (
              <>
                {activeTab === 'home' && (
                  <FeedView
                    feedTab={feedTab}
                    onFeedTabChange={setFeedTab}
                    activeHashtag={activeHashtag}
                    onClearHashtag={() => setActiveHashtag(null)}
                    onHashtagClick={handleHashtagClick}
                    onOpenComments={(post) => setCommentTarget({ kind: 'post', item: post })}
                    onOpenProfile={handleOpenProfile}
                    onOpenCreate={() => openCreateWithMode('post')}
                    onOpenCreateStory={() => openCreateWithMode('story')}
                    newlyCreatedPost={newlyCreatedPost}
                    newlyCreatedStory={newlyCreatedStory}
                    lastCommentEvent={lastCommentEvent}
                    onReportPost={(post) =>
                      setReportTarget({
                        targetType: 'post',
                        targetId: post.id,
                        targetLabel: `@${post.authorUsername}: ${post.caption.slice(0, 60) || 'Post'}`,
                      })
                    }
                  />
                )}

                {activeTab === 'explore' && (
                  <ExploreView
                    onOpenProfile={handleOpenProfile}
                    onOpenPost={(post) => setCommentTarget({ kind: 'post', item: post })}
                    onOpenVideo={(video) => {
                      setSelectedExploreVideo(video);
                      setActiveTab('videos');
                    }}
                    onOpenShort={() => setActiveTab('shorts')}
                    onHashtagInFeed={handleHashtagClick}
                  />
                )}

                {activeTab === 'shorts' && (
                  <ShortsView
                    newlyCreatedShort={newlyCreatedShort}
                    lastCommentEvent={lastCommentEvent}
                    defaultMuted={defaultMuteVideos}
                    onOpenComments={(shortItem) => setCommentTarget({ kind: 'short', item: shortItem })}
                    onOpenProfile={handleOpenProfile}
                    onCreateShort={() => openCreateWithMode('short')}
                    onReportShort={(shortItem) =>
                      setReportTarget({
                        targetType: 'video',
                        targetId: shortItem.id,
                        targetLabel: `Short "${shortItem.title}" by @${shortItem.authorUsername}`,
                      })
                    }
                  />
                )}

                {activeTab === 'videos' && (
                  <VideosView
                    newlyCreatedVideo={newlyCreatedVideo}
                    initialSelectedVideo={selectedExploreVideo}
                    onClearInitialSelectedVideo={() => setSelectedExploreVideo(null)}
                    lastCommentEvent={lastCommentEvent}
                    onOpenComments={(video) => setCommentTarget({ kind: 'video', item: video })}
                    onOpenProfile={handleOpenProfile}
                    onHashtagClick={handleHashtagClick}
                    onCreateVideo={() => openCreateWithMode('video')}
                    onReportVideo={(video) =>
                      setReportTarget({
                        targetType: 'video',
                        targetId: video.id,
                        targetLabel: `Video "${video.title}" by @${video.authorUsername}`,
                      })
                    }
                  />
                )}

                {activeTab === 'live' && (
                  <LiveView onOpenProfile={handleOpenProfile} />
                )}

                {activeTab === 'profile' && (
                  <ProfileView
                    targetUid={viewingProfileTarget?.uid}
                    targetUsername={viewingProfileTarget?.username}
                    onBackToMyProfile={
                      viewingProfileTarget
                        ? () => {
                            setViewingProfileTarget(null);
                            setActiveTab('home');
                          }
                        : undefined
                    }
                    onOpenComments={(post) => setCommentTarget({ kind: 'post', item: post })}
                    onOpenProfile={handleOpenProfile}
                    onHashtagClick={handleHashtagClick}
                    onCreatePost={() => openCreateWithMode('post')}
                    onOpenCreateStory={() => openCreateWithMode('story')}
                    onOpenCloseFriends={() => setCloseFriendsOpen(true)}
                    onOpenDashboard={() => setSubView('dashboard')}
                    onOpenSafety={() => setSubView('safety')}
                    onOpenSettings={() => handleNavSelect('settings')}
                    onMessageUser={handleMessageUser}
                    onReportUser={(user) =>
                      setReportTarget({
                        targetType: 'user',
                        targetId: user.uid,
                        targetLabel: `@${user.username} (${user.displayName})`,
                      })
                    }
                    onReportPost={(post) =>
                      setReportTarget({
                        targetType: 'post',
                        targetId: post.id,
                        targetLabel: `@${post.authorUsername}: ${post.caption.slice(0, 60) || 'Post'}`,
                      })
                    }
                  />
                )}

                {activeTab === 'messages' && (
                  <MessagesView
                    initialTargetUser={chatTargetUser}
                    onClearInitialTarget={() => setChatTargetUser(null)}
                    onOpenProfile={handleOpenProfile}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsView
                    theme={theme}
                    onThemeChange={setTheme}
                    defaultFeedTab={defaultFeedTab}
                    onDefaultFeedTabChange={handleDefaultFeedTabChange}
                    defaultMuteVideos={defaultMuteVideos}
                    onDefaultMuteVideosChange={handleDefaultMuteVideosChange}
                    onOpenSafety={() => setSubView('safety')}
                    onOpenDashboard={() => setSubView('dashboard')}
                    onOpenCloseFriends={() => setCloseFriendsOpen(true)}
                    onOpenProfile={() => handleNavSelect('profile')}
                  />
                )}
              </>
            )}
          </div>

          {/* Desktop Right Rail (hidden on wide Videos/Explore/Messages/Dashboard pages) */}
          {!isWideLayout && subView === null && (
            <aside className="hidden xl:block w-72 shrink-0 space-y-4">
            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Creators on Loop</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('explore')}
                  className="text-xs font-semibold text-[#E8452E] dark:text-[#FF5A43] hover:underline"
                >
                  See all
                </button>
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {SAMPLE_USERS.filter(
                  (creator) => !blockedIds.has(creator.uid) && !mutedIds.has(creator.uid)
                ).map((creator) => {
                  const isF = followingIds.has(creator.uid);
                  const isP = pendingFollowIds.has(creator.uid);
                  return (
                    <div key={creator.uid} className="flex items-center justify-between gap-2.5 py-2.5 first:pt-1 last:pb-0">
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(creator.uid, creator.username)}
                        className="flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <Avatar src={creator.avatarUrl} name={creator.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{creator.displayName}</p>
                          <p className="text-[11px] text-zinc-500 truncate">@{creator.username}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFollow(creator)}
                        className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold shrink-0 ${
                          isF
                            ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                            : isP
                            ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                            : 'bg-[#E8452E] text-white'
                        }`}
                      >
                        {isF ? 'Following' : isP ? 'Requested' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-4 space-y-2.5">
              <h3 className="font-display text-sm font-bold">Share on Loop</h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Publish carousel posts, 24h stories, vertical Shorts, or long-form videos.
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => openCreateWithMode('post')}
                  className="min-h-[38px] rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  Post
                </button>
                <button
                  type="button"
                  onClick={() => openCreateWithMode('story')}
                  className="min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Story
                </button>
                <button
                  type="button"
                  onClick={() => openCreateWithMode('short')}
                  className="min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Short
                </button>
                <button
                  type="button"
                  onClick={() => openCreateWithMode('video')}
                  className="min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  Video
                </button>
              </div>
            </div>
          </aside>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#111114]/95 backdrop-blur-md border-t border-zinc-200/80 dark:border-zinc-800/80 flex items-center px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = subView === null && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={item.label}
              className={`flex-1 min-w-0 min-h-[44px] flex flex-col items-center justify-center rounded-lg transition-colors ${
                isActive
                  ? 'text-[#E8452E] dark:text-[#FF5A43]'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-50'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[9px] font-medium leading-none mt-1 truncate max-w-full px-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <AuthModal />
      <ProfileSetupModal />
      <CreatePostModal
        open={createOpen}
        initialMode={createInitialMode}
        onClose={() => setCreateOpen(false)}
        onPostCreated={(post) => {
          setSubView(null);
          setNewlyCreatedPost(post);
          setActiveTab('home');
        }}
        onStoryCreated={(story) => {
          setSubView(null);
          setNewlyCreatedStory(story);
          setActiveTab('home');
        }}
        onShortCreated={(shortItem) => {
          setSubView(null);
          setNewlyCreatedShort(shortItem);
          setActiveTab('shorts');
        }}
        onVideoCreated={(videoItem) => {
          setSubView(null);
          setNewlyCreatedVideo(videoItem);
          setActiveTab('videos');
        }}
        onOpenCloseFriends={() => setCloseFriendsOpen(true)}
      />
      <CommentsModal
        target={commentTarget}
        onClose={() => setCommentTarget(null)}
        onCommentCountDelta={handleCommentCountDelta}
        onUserClick={handleOpenProfile}
      />
      <CloseFriendsModal
        open={closeFriendsOpen}
        onClose={() => setCloseFriendsOpen(false)}
      />
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenProfile={handleOpenProfile}
        onOpenMessages={() => {
          setSubView(null);
          setActiveTab('messages');
        }}
      />
      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LoopShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
