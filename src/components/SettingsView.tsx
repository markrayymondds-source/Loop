import { useState } from 'react';
import {
  Ban,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Star,
  Sun,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { FeedTab, ThemeMode } from '../types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  defaultFeedTab: FeedTab;
  onDefaultFeedTabChange: (tab: FeedTab) => void;
  defaultMuteVideos: boolean;
  onDefaultMuteVideosChange: (muted: boolean) => void;
  onOpenSafety: () => void;
  onOpenDashboard: () => void;
  onOpenCloseFriends: () => void;
  onOpenProfile: () => void;
}

type SettingsSection = 'all' | 'account' | 'preferences' | 'safety';

export function SettingsView({
  theme,
  onThemeChange,
  defaultFeedTab,
  onDefaultFeedTabChange,
  defaultMuteVideos,
  onDefaultMuteVideosChange,
  onOpenSafety,
  onOpenDashboard,
  onOpenCloseFriends,
  onOpenProfile,
}: SettingsViewProps) {
  const {
    firebaseUser,
    profile,
    closeFriends,
    blockedUsers,
    mutedUsers,
    safetySettings,
    isAdmin,
    openAuthModal,
    updateProfile,
    updateSafetySettings,
    sendPasswordReset,
    signOutUser,
  } = useAuth();

  const [section, setSection] = useState<SettingsSection>('all');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [savingFilterToggle, setSavingFilterToggle] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showFeedback = (kind: 'ok' | 'err', text: string) => {
    setFeedback({ kind, text });
    setTimeout(() => setFeedback(null), 3200);
  };

  const handleTogglePrivate = async () => {
    if (!profile || savingPrivacy) return;
    setSavingPrivacy(true);
    try {
      await updateProfile({
        displayName: profile.displayName,
        username: profile.username,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
        links: profile.links || [],
        isPrivate: !profile.isPrivate,
      });
      showFeedback(
        'ok',
        !profile.isPrivate ? 'Account switched to private.' : 'Account switched to public.'
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Could not update privacy setting.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggleHideFiltered = async () => {
    if (!firebaseUser) {
      openAuthModal('Sign in to customize comment safety filters.');
      return;
    }
    if (savingFilterToggle) return;
    setSavingFilterToggle(true);
    try {
      const next = !(safetySettings.hideFilteredComments ?? true);
      await updateSafetySettings({
        filteredKeywords: safetySettings.filteredKeywords || [],
        hideFilteredComments: next,
      });
      showFeedback('ok', next ? 'Filtered comments will be hidden.' : 'Filtered comments will be shown.');
    } catch {
      showFeedback('err', 'Failed to update comment filter preference.');
    } finally {
      setSavingFilterToggle(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!firebaseUser?.email || sendingReset) return;
    setSendingReset(true);
    try {
      await sendPasswordReset(firebaseUser.email);
      showFeedback('ok', `Password reset link sent to ${firebaseUser.email}.`);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : 'Could not send password reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const tabs: { id: SettingsSection; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'account', label: 'Account' },
    { id: 'preferences', label: 'Preferences' },
    { id: 'safety', label: 'Privacy & Safety' },
  ];

  const showAccount = section === 'all' || section === 'account';
  const showPrefs = section === 'all' || section === 'preferences';
  const showSafety = section === 'all' || section === 'safety';

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43] inline-flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-tight">Settings</h1>
              <p className="text-xs text-zinc-500">
                Manage your account, feed preferences, and safety controls
              </p>
            </div>
          </div>
        </div>

        {/* Section Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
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
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
            feedback.kind === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Account Section */}
      {showAccount && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
            <User className="w-4 h-4 text-[#E8452E]" />
            <h2 className="font-display text-sm font-bold">Account</h2>
          </div>

          {firebaseUser && profile ? (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={profile.avatarUrl} name={profile.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{profile.displayName}</p>
                    <p className="text-xs text-zinc-500 truncate">
                      @{profile.username}
                      {firebaseUser.email ? ` · ${firebaseUser.email}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                >
                  View profile
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenCloseFriends}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Star className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Close Friends</p>
                    <p className="text-xs text-zinc-500">
                      {closeFriends.length} {closeFriends.length === 1 ? 'person' : 'people'} can see Close Friends stories
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={onOpenDashboard}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BarChart3 className="w-4 h-4 text-[#E8452E] shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Creator Studio</p>
                    <p className="text-xs text-zinc-500">
                      View views, watch time, follower growth, and top posts
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
              </button>

              {firebaseUser.email && (
                <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <KeyRound className="w-4 h-4 text-zinc-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Password reset</p>
                      <p className="text-xs text-zinc-500 truncate">
                        Send a reset link to {firebaseUser.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handlePasswordReset}
                    disabled={sendingReset}
                    className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 inline-flex items-center gap-1.5"
                  >
                    {sendingReset && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Send email
                  </button>
                </div>
              )}

              <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-red-600 dark:text-red-400">Sign out</p>
                  <p className="text-xs text-zinc-500">Sign out of Loop on this browser</p>
                </div>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="min-h-[38px] px-3.5 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Sign in to manage account privacy, password recovery, and creator tools.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('Sign in to manage your Loop account settings.')}
                className="min-h-[42px] px-5 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-xs font-semibold"
              >
                Sign in
              </button>
            </div>
          )}
        </section>
      )}

      {/* Appearance & Feed Preferences */}
      {showPrefs && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#E8452E]" />
            <h2 className="font-display text-sm font-bold">Appearance &amp; Playback</h2>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {/* Theme */}
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Appearance</p>
                <p className="text-xs text-zinc-500">Choose light or dark interface colors</p>
              </div>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => onThemeChange('light')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    theme === 'light'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => onThemeChange('dark')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    theme === 'dark'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </button>
              </div>
            </div>

            {/* Default Feed */}
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Default Home feed</p>
                <p className="text-xs text-zinc-500">Select which feed tab opens first on Home</p>
              </div>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => onDefaultFeedTabChange('forYou')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    defaultFeedTab === 'forYou'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  For You
                </button>
                <button
                  type="button"
                  onClick={() => onDefaultFeedTabChange('following')}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    defaultFeedTab === 'following'
                      ? 'bg-white dark:bg-[#141417] text-zinc-950 dark:text-zinc-50 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Following
                </button>
              </div>
            </div>

            {/* Default Mute for Shorts */}
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {defaultMuteVideos ? (
                  <VolumeX className="w-4 h-4 text-zinc-500 shrink-0" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#E8452E] shrink-0" />
                )}
                <div>
                  <p className="text-sm font-medium">Mute Shorts on open</p>
                  <p className="text-xs text-zinc-500">
                    Start vertical Shorts muted until you tap sound
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={defaultMuteVideos}
                aria-label="Mute Shorts on open"
                onClick={() => {
                  onDefaultMuteVideosChange(!defaultMuteVideos);
                  showFeedback(
                    'ok',
                    !defaultMuteVideos ? 'Shorts will open muted.' : 'Shorts will open unmuted.'
                  );
                }}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  defaultMuteVideos ? 'bg-[#E8452E]' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    defaultMuteVideos ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Privacy & Safety */}
      {showSafety && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#E8452E]" />
            <h2 className="font-display text-sm font-bold">Privacy &amp; Safety</h2>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {firebaseUser && profile && (
              <div className="px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Private account</p>
                    <p className="text-xs text-zinc-500">
                      Only approved followers can view your posts and highlights
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.isPrivate}
                  aria-label="Private account"
                  disabled={savingPrivacy}
                  onClick={handleTogglePrivate}
                  className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-60 ${
                    profile.isPrivate ? 'bg-[#E8452E]' : 'bg-zinc-300 dark:bg-zinc-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      profile.isPrivate ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Hide filtered comments</p>
                <p className="text-xs text-zinc-500">
                  Collapse comments containing your blocked keywords ({safetySettings.filteredKeywords?.length || 0} active)
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={safetySettings.hideFilteredComments ?? true}
                aria-label="Hide filtered comments"
                disabled={savingFilterToggle}
                onClick={handleToggleHideFiltered}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 disabled:opacity-60 ${
                  (safetySettings.hideFilteredComments ?? true)
                    ? 'bg-[#E8452E]'
                    : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    (safetySettings.hideFilteredComments ?? true)
                      ? 'translate-x-5'
                      : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenSafety}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Ban className="w-4 h-4 text-zinc-500 shrink-0" />
                <div>
                  <p className="text-sm font-medium">
                    {isAdmin ? 'Safety, Filters & Moderation Queue' : 'Safety, Filters & Blocked Accounts'}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {blockedUsers.length} blocked · {mutedUsers.length} muted · manage keyword filters &amp; reports
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
            </button>
          </div>
        </section>
      )}

      {/* Install & Android APK */}
      {showPrefs && (
        <section className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#141417] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#E8452E]" />
            <h2 className="font-display text-sm font-bold">Mobile App &amp; Android APK</h2>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Install Loop on this device</p>
                <p className="text-xs text-zinc-500">
                  Run Loop as a standalone app with offline shell support on Android, iOS, or desktop
                </p>
              </div>
              <PWAInstallButton showUnavailableHint />
            </div>

            <div className="px-5 py-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Android APK build project</p>
                  <p className="text-xs text-zinc-500">
                    Capacitor Android project (<span className="font-mono">app.loop.social</span>) + GitHub Actions APK workflow included
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        'npm run android:sync && cd android && ./gradlew assembleDebug'
                      );
                      showFeedback('ok', 'Android APK build command copied to clipboard.');
                    } catch {
                      showFeedback('err', 'Could not copy to clipboard.');
                    }
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy build command
                </button>
              </div>
              <p className="text-[11px] font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 text-zinc-700 dark:text-zinc-300 overflow-x-auto">
                npm run android:sync &amp;&amp; cd android &amp;&amp; ./gradlew assembleDebug
              </p>
              <p className="text-xs text-zinc-500 leading-relaxed">
                Push this project to GitHub to run the included <strong>Build Android APK</strong> workflow automatically and download <span className="font-mono">app-debug.apk</span> from Actions artifacts, or run the command above locally with Android Studio / JDK 21.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
