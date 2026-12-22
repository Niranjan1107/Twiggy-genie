import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  ChevronDown,
  User,
  Receipt,
  LogOut,
  ShoppingBag,
} from 'lucide-react';
import {
  consumeGoogleRedirectPending,
  getFirebaseAuth,
  firebaseSignOut,
  resolveGoogleRedirectResult,
} from './lib/firebase.ts';
import {
  apiFetch,
  getActiveBearerToken,
  getMemorySessionToken,
  setMemorySessionToken,
} from './lib/api.ts';
import { BrandLogo } from './components/BrandLogo.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { DeveloperDocsModal } from './components/DeveloperDocsModal.tsx';
import { LandingView } from './components/LandingView.tsx';
import { ExploreView } from './components/ExploreView.tsx';
import { GenieView } from './components/GenieView.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import type {
  AppRoute,
  AuthUser,
  CartView,
  FavoriteDish,
  ToastItem,
  UserProfile,
} from './types.ts';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [favorites, setFavorites] = useState<FavoriteDish[]>([]);
  const [cart, setCart] = useState<CartView | null>(null);
  const [restaurantCount, setRestaurantCount] = useState(120);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [orderRefreshSignal, setOrderRefreshSignal] = useState(0);
  const [latestOrderUpdate, setLatestOrderUpdate] = useState<{
    orderId: string;
    status: string;
    note: string;
  } | null>(null);

  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const lastHydratedFirebaseUidRef = useRef<string | null>(null);
  const hydratingFirebaseUidRef = useRef<string | null>(null);

  const pushToast = (tone: ToastItem['tone'], message: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  // Close account dropdown on outside click or Escape
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    apiFetch<{ restaurantsCount?: number }>('/api/health')
      .then((h) => {
        if (h.restaurantsCount) setRestaurantCount(h.restaurantsCount);
      })
      .catch(() => {});
  }, []);

  const hydrateUserSession = async (
    firebaseUid?: string,
    explicitIdToken?: string,
    fromRedirect = false
  ) => {
    if (firebaseUid) {
      if (
        lastHydratedFirebaseUidRef.current === firebaseUid ||
        hydratingFirebaseUidRef.current === firebaseUid
      ) {
        return;
      }
      hydratingFirebaseUidRef.current = firebaseUid;
    }
    try {
      const data = await apiFetch<{
        user: AuthUser;
        profile: UserProfile;
        favorites: FavoriteDish[];
      }>('/api/auth/me', {
        requireAuth: true,
        ...(explicitIdToken
          ? { headers: { Authorization: `Bearer ${explicitIdToken}` } }
          : {}),
      });
      if (firebaseUid) {
        lastHydratedFirebaseUidRef.current = firebaseUid;
      }
      setUser(data.user);
      setProfile(data.profile);
      setFavorites(data.favorites ?? []);
      try {
        const c = await apiFetch<CartView>('/api/cart', {
          requireAuth: true,
          ...(explicitIdToken
            ? { headers: { Authorization: `Bearer ${explicitIdToken}` } }
            : {}),
        });
        setCart(c);
      } catch {
        // Keep the authenticated session even if cart hydration fails transiently
      }
      if (fromRedirect) {
        setAuthModalOpen(false);
        pushToast('success', `Signed in as ${data.user.displayName}`);
        setRoute((prev) => (prev === 'home' ? 'explore' : prev));
      }
    } catch (err) {
      console.error('Session hydration failed:', err);
      if (firebaseUid) {
        lastHydratedFirebaseUidRef.current = null;
      }
      setUser(null);
      setProfile(null);
      setCart(null);
      if (fromRedirect) {
        const detail = err instanceof Error ? err.message : '';
        pushToast(
          'error',
          detail || 'Could not complete Google sign-in. Please try again.'
        );
      }
    } finally {
      if (firebaseUid && hydratingFirebaseUidRef.current === firebaseUid) {
        hydratingFirebaseUidRef.current = null;
      }
    }
  };

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;

    (async () => {
      const fbAuth = await getFirebaseAuth();
      if (!active || !fbAuth) return;

      let redirectPendingForFallback = consumeGoogleRedirectPending();

      // Handle Google redirect completion once per page load
      try {
        const redirectResult = await resolveGoogleRedirectResult();
        if (!active) return;
        if (redirectResult?.user) {
          redirectPendingForFallback = false;
          setMemorySessionToken(null);
          const idToken = await redirectResult.user.getIdToken();
          await hydrateUserSession(redirectResult.user.uid, idToken, true);
        }
      } catch (err) {
        redirectPendingForFallback = false;
        if (active) {
          const msg =
            err instanceof Error ? err.message : 'Google sign-in failed. Please try again.';
          pushToast('error', msg.replace('Firebase: ', ''));
        }
      }

      if (!active) return;

      // Hydrate active Firebase session without interfering with email/password sessions
      unsub = onAuthStateChanged(fbAuth, (fbUser) => {
        if (!active || getMemorySessionToken()) return;
        if (fbUser) {
          const fromRedirectFallback = redirectPendingForFallback;
          redirectPendingForFallback = false;
          void hydrateUserSession(fbUser.uid, undefined, fromRedirectFallback);
        } else {
          lastHydratedFirebaseUidRef.current = null;
        }
      });
    })();

    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  // G3: Global SSE listener for real-time order status updates
  useEffect(() => {
    if (!user) return;
    let active = true;
    const controller = new AbortController();

    (async () => {
      try {
        const token = await getActiveBearerToken();
        if (!token || !active) return;
        const res = await fetch('/api/orders/stream', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (active) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const line = frame.split('\n').find((l) => l.startsWith('data:'));
            if (!line) continue;
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.type === 'order_update') {
              setLatestOrderUpdate({
                orderId: evt.orderId,
                status: evt.status,
                note: evt.note,
              });
              setOrderRefreshSignal((n) => n + 1);
              pushToast('info', `Order update: ${evt.status.replaceAll('_', ' ')}`);
            }
          }
        }
      } catch {
        // Stream closed cleanly on logout/unmount
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [user?.id]);

  const handleAuthenticated = async (authUser: AuthUser, authProfile: UserProfile) => {
    setUser(authUser);
    setProfile(authProfile);
    try {
      const c = await apiFetch<CartView>('/api/cart', { requireAuth: true });
      setCart(c);
    } catch {
      // ignore
    }
    pushToast('success', `Signed in as ${authUser.displayName}`);
    if (pendingPrompt) {
      setRoute('genie');
    } else if (route === 'home') {
      setRoute('explore');
    }
  };

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      await firebaseSignOut();
    } catch {
      // ignore
    }
    setMemorySessionToken(null);
    lastHydratedFirebaseUidRef.current = null;
    hydratingFirebaseUidRef.current = null;
    setUser(null);
    setProfile(null);
    setCart(null);
    setFavorites([]);
    setRoute('home');
    pushToast('info', 'Signed out.');
  };

  const navigateProtected = (target: AppRoute) => {
    setAccountMenuOpen(false);
    if (!user && (target === 'genie' || target === 'orders' || target === 'profile')) {
      setAuthModalOpen(true);
      return;
    }
    setRoute(target);
  };

  const handleAskGenie = (prompt: string) => {
    setPendingPrompt(prompt);
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setRoute('genie');
  };

  const handleExploreCuisine = (cuisine: string) => {
    setSelectedRestaurantId(null);
    setSelectedCuisine(cuisine);
    setRoute('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectRestaurant = (restaurantId: string) => {
    setSelectedCuisine(null);
    setSelectedRestaurantId(restaurantId);
    setRoute('explore');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const initials = user
    ? (profile?.fullName || user.displayName || user.email || 'U')
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  const navItems: Array<{ key: AppRoute; label: string; protected?: boolean }> = [
    { key: 'home', label: 'Home' },
    { key: 'explore', label: 'Explore' },
    { key: 'genie', label: 'Genie AI', protected: true },
    { key: 'orders', label: 'Orders', protected: true },
  ];

  return (
    <div className="min-h-screen bg-[#FFF9F2] text-[#17233B]">
      {/* Compact Sticky Premium Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#EAE5DE] bg-[#FFF9F2]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
          {/* Left: Custom Twiggy Genie Brand Logo */}
          <button
            onClick={() => setRoute('home')}
            className="shrink-0 rounded-xl transition-opacity hover:opacity-85"
            aria-label="Twiggy Genie Home"
          >
            <BrandLogo size={30} />
          </button>

          {/* Center: Clean Single-Line Navigation with Active Indicator */}
          <nav className="hidden h-full items-center gap-7 text-sm md:flex">
            {navItems.map((item) => {
              const active = route === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() =>
                    item.protected ? navigateProtected(item.key) : setRoute(item.key)
                  }
                  className={`relative flex h-full items-center gap-1.5 whitespace-nowrap shrink-0 font-semibold transition-colors ${
                    active ? 'text-[#17233B]' : 'text-[#687386] hover:text-[#17233B]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.key === 'genie' && cart && cart.itemCount > 0 && (
                    <span
                      key={cart.itemCount}
                      className="animate-cart-pop inline-flex min-w-[20px] items-center justify-center rounded-md bg-[#F26722] px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums"
                    >
                      {cart.itemCount}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-[#F26722]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Profile Avatar + Account Menu (or Sign In) */}
          <div className="relative shrink-0" ref={accountMenuRef}>
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-full border border-[#EAE5DE] bg-white p-1 pr-3 text-xs font-bold text-[#17233B] shadow-sm transition-all hover:border-[#F26722]/50"
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#17233B] text-[11px] font-extrabold text-white">
                    {initials}
                  </span>
                  <span className="hidden sm:inline max-w-[96px] truncate">
                    {(profile?.fullName || user.displayName).split(' ')[0]}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#687386] transition-transform ${
                      accountMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="animate-modal-in absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-[#EAE5DE] bg-white shadow-[0_18px_44px_rgba(23,35,59,0.14)]"
                  >
                    <div className="border-b border-[#EAE5DE] bg-[#FFF9F2] px-4 py-3">
                      <p className="truncate text-sm font-bold text-[#17233B]">
                        {profile?.fullName || user.displayName}
                      </p>
                      <p className="truncate text-xs text-[#687386]">{user.email}</p>
                      {profile && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                          <span className="rounded-md bg-[#EAF7F3] px-2 py-0.5 text-[#13866B]">
                            {profile.diet.toUpperCase()}
                          </span>
                          <span className="rounded-md bg-[#FFE7D5] px-2 py-0.5 text-[#D95514]">
                            {profile.city}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-1.5 text-xs font-semibold text-[#17233B]">
                      <button
                        role="menuitem"
                        onClick={() => navigateProtected('profile')}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#FFF9F2]"
                      >
                        <User className="h-4 w-4 text-[#687386]" />
                        Profile &amp; Preferences
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => navigateProtected('orders')}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#FFF9F2]"
                      >
                        <Receipt className="h-4 w-4 text-[#687386]" />
                        My Orders
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => navigateProtected('genie')}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#FFF9F2]"
                      >
                        <span className="flex items-center gap-2.5">
                          <ShoppingBag className="h-4 w-4 text-[#687386]" />
                          Live Cart &amp; Genie
                        </span>
                        {cart && cart.itemCount > 0 && (
                          <span className="rounded-md bg-[#F26722] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                            {cart.itemCount}
                          </span>
                        )}
                      </button>
                      <div className="my-1 border-t border-[#F5EFE6]" />
                      <button
                        role="menuitem"
                        onClick={() => void handleLogout()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-red-700 transition-colors hover:bg-red-50"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="whitespace-nowrap shrink-0 rounded-xl bg-[#17233B] px-4 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#F26722]"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Responsive Mobile Navigation Strip */}
        <div className="flex items-center justify-around border-t border-[#EAE5DE] bg-white/90 px-2 py-2.5 text-xs font-semibold text-[#687386] md:hidden">
          {navItems.map((item) => {
            const active = route === item.key;
            return (
              <button
                key={item.key}
                onClick={() =>
                  item.protected ? navigateProtected(item.key) : setRoute(item.key)
                }
                className={`rounded-lg px-2.5 py-1 transition-colors ${
                  active ? 'bg-[#FFE7D5] font-bold text-[#F26722]' : ''
                }`}
              >
                {item.label === 'Genie AI'
                  ? `Genie${cart && cart.itemCount > 0 ? ` (${cart.itemCount})` : ''}`
                  : item.label}
              </button>
            );
          })}
          <button
            onClick={() => navigateProtected('profile')}
            className={`rounded-lg px-2.5 py-1 transition-colors ${
              route === 'profile' ? 'bg-[#FFE7D5] font-bold text-[#F26722]' : ''
            }`}
          >
            Profile
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div key={route} className="animate-fade-in">
        {route === 'home' && (
          <LandingView
            restaurantCount={restaurantCount}
            onStartOrdering={() => setRoute('explore')}
            onExploreCuisine={handleExploreCuisine}
            onSelectRestaurant={handleSelectRestaurant}
            onAskGenie={handleAskGenie}
            onOpenDeveloperDocs={() => setDocsModalOpen(true)}
          />
        )}

        {route === 'explore' && (
          <ExploreView
            user={user}
            profile={profile}
            favorites={favorites}
            cart={cart}
            initialCuisine={selectedCuisine}
            onClearInitialCuisine={() => setSelectedCuisine(null)}
            initialRestaurantId={selectedRestaurantId}
            onClearInitialRestaurant={() => setSelectedRestaurantId(null)}
            onCartUpdated={setCart}
            onRequireAuth={() => setAuthModalOpen(true)}
            onAskGenie={handleAskGenie}
            onOpenCart={() => navigateProtected('genie')}
            onToast={pushToast}
          />
        )}

        {route === 'genie' && user && (
          <GenieView
            profile={profile}
            cart={cart}
            initialPrompt={pendingPrompt}
            onConsumeInitialPrompt={() => setPendingPrompt(null)}
            onCartUpdated={setCart}
            onOrderPlaced={() => setOrderRefreshSignal((n) => n + 1)}
            onToast={pushToast}
            latestOrderUpdate={latestOrderUpdate}
          />
        )}

        {route === 'orders' && user && (
          <OrdersView onToast={pushToast} refreshSignal={orderRefreshSignal} />
        )}

        {route === 'profile' && user && profile && (
          <ProfileView
            user={user}
            profile={profile}
            onProfileUpdated={setProfile}
            onLogout={() => void handleLogout()}
            onToast={pushToast}
          />
        )}
      </div>

      {/* Auth, Onboarding & Footer Developer Docs Modals */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(u, p) => void handleAuthenticated(u, p)}
      />

      {user && profile && !profile.onboardingCompleted && (
        <OnboardingModal
          open={true}
          initialProfile={profile}
          onComplete={(updated) => {
            setProfile(updated);
            pushToast('success', 'Safety profile saved.');
          }}
        />
      )}

      <DeveloperDocsModal open={docsModalOpen} onClose={() => setDocsModalOpen(false)} />

      {/* Animated Toast Notifications */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5" aria-live="polite">
        {toasts.map((t) => {
          const Icon =
            t.tone === 'error'
              ? AlertCircle
              : t.tone === 'success'
                ? CheckCircle2
                : Info;
          return (
            <div
              key={t.id}
              className={`animate-toast-in flex max-w-sm items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg ${
                t.tone === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : t.tone === 'success'
                    ? 'border-[#13866B]/25 bg-[#EAF7F3] text-[#13866B]'
                    : 'border-[#EAE5DE] bg-white text-[#17233B]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{t.message}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
