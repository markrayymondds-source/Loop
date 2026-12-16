import React, { useEffect, useState } from 'react';
import { Loader2, Lock, Globe } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isValidUsernameFormat, normalizeUsername } from '../utils/format';
import { LoopLogo } from './LoopLogo';

export function ProfileSetupModal() {
  const {
    needsProfileSetup,
    firebaseUser,
    completeProfileSetup,
    checkUsernameAvailable,
    signOutUser,
  } = useAuth();

  const defaultDisplay = firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || 'Creator';
  const suggestedHandle = normalizeUsername(defaultDisplay).slice(0, 20) || `user${Date.now().toString().slice(-4)}`;

  const [displayName, setDisplayName] = useState(defaultDisplay);
  const [username, setUsername] = useState(suggestedHandle);
  const [bio, setBio] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!needsProfileSetup) return;
    const clean = normalizeUsername(username);
    if (!isValidUsernameFormat(clean)) {
      setStatus('invalid');
      return;
    }
    setStatus('checking');
    const t = setTimeout(async () => {
      try {
        const ok = await checkUsernameAvailable(clean);
        setStatus(ok ? 'available' : 'taken');
      } catch {
        setStatus('idle');
      }
    }, 300);
    return () => clearTimeout(t);
  }, [username, needsProfileSetup, checkUsernameAvailable]);

  if (!needsProfileSetup) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await completeProfileSetup({ username, displayName, bio, isPrivate });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-setup-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 shadow-2xl space-y-5">
        <div className="space-y-1.5">
          <LoopLogo size={28} />
          <h2 id="profile-setup-title" className="font-display text-xl font-bold pt-1">
            Claim your Loop handle
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Pick a unique username and choose whether new followers join automatically or send a request.
          </p>
        </div>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl p-3">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="setup-display" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Display name
            </label>
            <input
              id="setup-display"
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />
          </div>

          <div>
            <label htmlFor="setup-username" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Username
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400">@</span>
              <input
                id="setup-username"
                type="text"
                required
                maxLength={30}
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
              />
            </div>
            <p className="mt-1 text-xs">
              {status === 'checking' && <span className="text-zinc-500">Checking availability...</span>}
              {status === 'available' && <span className="text-emerald-600 dark:text-emerald-400">@{username} is available</span>}
              {status === 'taken' && <span className="text-red-600 dark:text-red-400">@{username} is taken</span>}
              {status === 'invalid' && <span className="text-amber-600 dark:text-amber-400">3–30 lowercase letters, numbers, dots, or underscores</span>}
            </p>
          </div>

          <div>
            <label htmlFor="setup-bio" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Bio (optional)
            </label>
            <textarea
              id="setup-bio"
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="What do you shoot, make, or share?"
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsPrivate(false)}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                !isPrivate
                  ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <Globe className="w-3.5 h-3.5" /> Public
              </span>
              <span className="block text-[11px] opacity-80 mt-0.5">Anyone can follow</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPrivate(true)}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                isPrivate
                  ? 'border-[#E8452E] bg-[#E8452E]/10 text-[#E8452E] dark:text-[#FF5A43]'
                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                <Lock className="w-3.5 h-3.5" /> Private
              </span>
              <span className="block text-[11px] opacity-80 mt-0.5">Approve followers</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={signOutUser}
              className="min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              Sign out
            </button>
            <button
              type="submit"
              disabled={saving || status === 'taken' || status === 'invalid'}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold px-4 hover:opacity-95 transition-opacity disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Finish setup
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
