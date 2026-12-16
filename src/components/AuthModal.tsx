import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Mail, X, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isValidUsernameFormat, normalizeUsername } from '../utils/format';
import { LoopLogo } from './LoopLogo';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthModal() {
  const {
    authModalOpen,
    authPromptReason,
    closeAuthModal,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    checkUsernameAvailable,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!authModalOpen) {
      setError(null);
      setResetSent(false);
    }
  }, [authModalOpen]);

  useEffect(() => {
    if (mode !== 'signup') return;
    const clean = normalizeUsername(username);
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!isValidUsernameFormat(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const ok = await checkUsernameAvailable(clean);
        setUsernameStatus(ok ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [username, mode, checkUsernameAvailable]);

  if (!authModalOpen) return null;

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method → Email/Password). You can use Google Sign-In immediately or enable Email/Password in Firebase Console.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Incorrect email or password. Double-check your details or reset your password.';
    }
    if (msg.includes('auth/user-not-found')) {
      return 'No account found with that email. Switch to Sign up to create one.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'That email is already registered. Try signing in instead.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Please choose a password with at least 6 characters.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in popup was closed before completing.';
    }
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        await signUpWithEmail({ email, password, displayName, username });
      } else {
        await sendPasswordReset(email);
        setResetSent(true);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141417] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign-in modal"
          className="absolute top-4 right-4 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="space-y-2 mb-6">
          <LoopLogo size={30} />
          <h2 id="auth-modal-title" className="font-display text-2xl font-bold tracking-tight pt-1">
            {mode === 'signin'
              ? 'Sign in to Loop'
              : mode === 'signup'
              ? 'Create your Loop account'
              : 'Reset your password'}
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {authPromptReason ||
              'Share photo carousels, connect with creators, and keep your feed in sync.'}
          </p>
        </div>

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Continue with Google
            </button>

            <div className="relative my-5 flex items-center">
              <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
              <span className="px-3 text-xs text-zinc-500">or with email</span>
              <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
            </div>
          </>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {resetSent && (
          <div className="mb-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Password reset email sent. Check your inbox and return here to sign in.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label htmlFor="signup-display-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Display name
                </label>
                <input
                  id="signup-display-name"
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
                />
              </div>

              <div>
                <label htmlFor="signup-username" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Unique username
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400">@</span>
                  <input
                    id="signup-username"
                    type="text"
                    required
                    maxLength={30}
                    value={username}
                    onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                    placeholder="alex.rivera"
                    className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
                  />
                </div>
                {usernameStatus === 'checking' && (
                  <p className="mt-1 text-xs text-zinc-500">Checking availability...</p>
                )}
                {usernameStatus === 'available' && (
                  <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">@{username} is available</p>
                )}
                {usernameStatus === 'taken' && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">@{username} is already taken</p>
                )}
                {usernameStatus === 'invalid' && (
                  <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                    Use 3–30 lowercase letters, numbers, dots, or underscores.
                  </p>
                )}
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('reset');
                    }}
                    className="text-xs font-medium text-[#E8452E] dark:text-[#FF5A43] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#E8452E]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (mode === 'signup' && usernameStatus === 'taken')}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E8452E] dark:bg-[#FF5A43] text-white text-sm font-semibold px-4 py-2.5 hover:opacity-95 transition-opacity disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
            {mode === 'signin'
              ? 'Sign in'
              : mode === 'signup'
              ? 'Create account'
              : 'Send reset link'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-zinc-100 dark:border-zinc-800 text-center text-xs text-zinc-600 dark:text-zinc-400">
          {mode === 'signin' && (
            <p>
              New to Loop?{' '}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('signup');
                }}
                className="font-semibold text-[#E8452E] dark:text-[#FF5A43] hover:underline"
              >
                Create an account
              </button>
            </p>
          )}
          {mode === 'signup' && (
            <p>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('signin');
                }}
                className="font-semibold text-[#E8452E] dark:text-[#FF5A43] hover:underline"
              >
                Sign in
              </button>
            </p>
          )}
          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setResetSent(false);
                setMode('signin');
              }}
              className="font-semibold text-[#E8452E] dark:text-[#FF5A43] hover:underline"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
