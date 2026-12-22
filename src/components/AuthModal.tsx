import React, { useState } from 'react';
import { X, Loader2, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import { apiFetch, setMemorySessionToken } from '../lib/api.ts';
import type { AuthUser, UserProfile } from '../types.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser, profile: UserProfile) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      setMemorySessionToken(null);
      const credential = await signInWithGoogle();
      const idToken = await credential.user.getIdToken();
      const res = await apiFetch<{
        user: AuthUser;
        profile: UserProfile;
      }>('/api/auth/me', {
        requireAuth: true,
        headers: { Authorization: `Bearer ${idToken}` },
      });
      onAuthenticated(res.user, res.profile);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google sign-in popup was closed before completing.');
      } else {
        const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
        setError(msg.replace('Firebase: ', ''));
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload =
        mode === 'signup' ? { email, password, displayName } : { email, password };
      const res = await apiFetch<{
        user: AuthUser;
        profile: UserProfile;
        token: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMemorySessionToken(res.token);
      onAuthenticated(res.user, res.profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#17233B]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="animate-modal-in relative w-full max-w-md rounded-[24px] border border-[#EAE5DE] bg-white p-7 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-xl p-2 text-[#687386] transition-colors hover:bg-[#F5EFE6] hover:text-[#17233B]"
          aria-label="Close sign in dialog"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF7F3] text-[#13866B]">
          <ShieldCheck className="h-5 w-5" />
        </div>

        <h2
          id="auth-modal-title"
          className="mt-3 text-2xl font-extrabold tracking-tight text-[#17233B]"
        >
          {mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create your account'}
        </h2>
        <p className="mt-1.5 text-sm text-[#687386]">
          Your dietary preferences, allergens, cart, and orders stay private to your account.
        </p>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading || loading}
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-[#D6D3CD] bg-white px-4 py-3 text-sm font-semibold text-[#17233B] shadow-sm transition-all hover:border-[#17233B] hover:bg-[#FFF9F2] disabled:opacity-60"
        >
          {googleLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          )}
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-[#687386]">
          <span className="h-px flex-1 bg-[#EAE5DE]" />
          <span>or continue with email</span>
          <span className="h-px flex-1 bg-[#EAE5DE]" />
        </div>

        <div className="mb-4 flex rounded-xl bg-[#F5EFE6] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition-all ${
              mode === 'login' ? 'bg-white text-[#17233B] shadow-sm' : 'text-[#687386]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition-all ${
              mode === 'signup' ? 'bg-white text-[#17233B] shadow-sm' : 'text-[#687386]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-[#334155]">Full name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm text-[#17233B] focus:border-[#F26722] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#334155]">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm text-[#17233B] focus:border-[#F26722] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155]">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm text-[#17233B] focus:border-[#F26722] focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F26722] px-4 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#D95514] active:scale-[0.98] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
