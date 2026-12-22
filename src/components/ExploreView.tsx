import React, { useEffect, useState } from 'react';
import {
  Search,
  Star,
  Clock,
  Plus,
  Minus,
  ChevronLeft,
  ShieldAlert,
  Loader2,
  Sparkles,
  X,
  RotateCcw,
  AlertCircle,
  ShoppingBag,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import type {
  AuthUser,
  CartView,
  DishSummary,
  FavoriteDish,
  RestaurantCard,
  UserProfile,
} from '../types.ts';
import { DishThumb, RestaurantCover, SpiceMeter, VegMark } from './CuisineArt.tsx';

interface ExploreViewProps {
  user: AuthUser | null;
  profile: UserProfile | null;
  favorites: FavoriteDish[];
  cart: CartView | null;
  initialCuisine?: string | null;
  onClearInitialCuisine?: () => void;
  initialRestaurantId?: string | null;
  onClearInitialRestaurant?: () => void;
  onCartUpdated: (cart: CartView) => void;
  onRequireAuth: () => void;
  onAskGenie: (prompt: string) => void;
  onOpenCart?: () => void;
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
}

const CITIES = ['All', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'Seafood',
  'Street Food',
];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export const ExploreView: React.FC<ExploreViewProps> = ({
  user,
  profile,
  favorites,
  cart,
  initialCuisine,
  onClearInitialCuisine,
  initialRestaurantId,
  onClearInitialRestaurant,
  onCartUpdated,
  onRequireAuth,
  onAskGenie,
  onOpenCart,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState(profile?.city || 'All');
  const [cuisine, setCuisine] = useState(initialCuisine || 'All');
  const [diet, setDiet] = useState<string>(profile?.diet || 'all');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [minRating, setMinRating] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [excludeAllergens, setExcludeAllergens] = useState<string[]>(
    profile?.allergens || []
  );

  const [restaurants, setRestaurants] = useState<RestaurantCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedRest, setSelectedRest] = useState<RestaurantCard | null>(null);
  const [menu, setMenu] = useState<DishSummary[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [replaceModal, setReplaceModal] = useState<{
    dish: DishSummary;
    quantity: number;
    mode: 'add' | 'set';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (initialCuisine) {
      setCuisine(initialCuisine);
      setSelectedRest(null);
      onClearInitialCuisine?.();
    }
  }, [initialCuisine]);

  useEffect(() => {
    if (initialRestaurantId) {
      void openMenu(initialRestaurantId);
      onClearInitialRestaurant?.();
    }
  }, [initialRestaurantId]);

  useEffect(() => {
    if (profile) {
      setCity(profile.city);
      setDiet(profile.diet);
      setExcludeAllergens(profile.allergens);
    }
  }, [profile?.userId]);

  const loadRestaurants = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('query', query.trim());
      if (city && city !== 'All') params.set('city', city);
      if (cuisine && cuisine !== 'All') params.set('cuisine', cuisine);
      if (diet && diet !== 'all') params.set('diet', diet);
      if (maxPrice) params.set('maxPrice', maxPrice);
      if (maxEta) params.set('maxEta', maxEta);
      if (minRating) params.set('minRating', minRating);
      if (openOnly) params.set('openOnly', 'true');
      if (excludeAllergens.length) params.set('excludeAllergens', excludeAllergens.join(','));
      params.set('limit', '150');

      const data = await apiFetch<{ restaurants: RestaurantCard[]; totalCount?: number }>(
        `/api/restaurants?${params.toString()}`
      );
      setRestaurants(data.restaurants);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restaurants.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRestaurants();
    }, 200);
    return () => clearTimeout(timer);
  }, [query, city, cuisine, diet, maxPrice, maxEta, minRating, openOnly, excludeAllergens.join(',')]);

  const openMenu = async (restId: string) => {
    setMenuLoading(true);
    setMenuSearch('');
    try {
      const data = await apiFetch<{ restaurant: RestaurantCard; menu: DishSummary[] }>(
        `/api/restaurants/${encodeURIComponent(restId)}/menu`
      );
      setSelectedRest(data.restaurant);
      setMenu(data.menu);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load menu.');
    } finally {
      setMenuLoading(false);
    }
  };

  const handleCartChange = async (
    dish: DishSummary,
    quantity: number,
    mode: 'add' | 'set' = 'add',
    replaceCartIfDifferentRestaurant = false
  ) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setBusyDishId(dish.id);
    try {
      const updated = await apiFetch<CartView>('/api/cart/items', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          dishId: dish.id,
          quantity,
          mode,
          replaceCartIfDifferentRestaurant,
        }),
      });
      onCartUpdated(updated);
      onToast(
        'success',
        mode === 'set' && quantity === 0
          ? `Removed ${dish.name}`
          : `Updated ${dish.name} in cart`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DIFFERENT_RESTAURANT') {
        setReplaceModal({ dish, quantity, mode, message: err.message });
      } else {
        onToast('error', err instanceof Error ? err.message : 'Could not update cart.');
      }
    } finally {
      setBusyDishId(null);
    }
  };

  const qtyInCart = (dishId: string) =>
    cart?.items.find((i) => i.dishId === dishId)?.quantity ?? 0;

  const toggleAllergen = (a: string) => {
    setExcludeAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const resetFilters = () => {
    setQuery('');
    setCity(profile?.city || 'All');
    setCuisine('All');
    setDiet(profile?.diet || 'all');
    setMaxPrice('');
    setMaxEta('');
    setMinRating('');
    setOpenOnly(false);
    setExcludeAllergens(profile?.allergens || []);
  };

  const showAllKitchens = () => {
    setQuery('');
    setCity('All');
    setCuisine('All');
    setDiet('all');
    setMaxPrice('');
    setMaxEta('');
    setMinRating('');
    setOpenOnly(false);
    setExcludeAllergens([]);
  };

  const hasCustomFilters = Boolean(
    query ||
      cuisine !== 'All' ||
      maxPrice ||
      maxEta ||
      minRating ||
      openOnly ||
      city !== (profile?.city || 'All') ||
      diet !== (profile?.diet || 'all')
  );

  const visibleMenu = menuSearch.trim()
    ? menu.filter((d) => d.name.toLowerCase().includes(menuSearch.trim().toLowerCase()))
    : menu;

  // Restaurant Menu View
  if (selectedRest) {
    return (
      <div className="animate-fade-in-up mx-auto max-w-6xl px-6 py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setSelectedRest(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAE5DE] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] transition-colors hover:border-[#17233B] hover:text-[#17233B]"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to restaurants
          </button>

          {cart && cart.itemCount > 0 && onOpenCart && (
            <button
              onClick={onOpenCart}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F26722] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#D95514]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                View Cart ({cart.itemCount}) · ₹{cart.totalAmount}
              </span>
            </button>
          )}
        </div>

        {/* Hero Restaurant Cover Banner */}
        <div className="overflow-hidden rounded-[24px] border border-[#EAE5DE] bg-white shadow-sm">
          <div className="grid md:grid-cols-12">
            <div className="md:col-span-5">
              <RestaurantCover
                cuisine={selectedRest.cuisine}
                seed={selectedRest.id}
                alt={selectedRest.name}
                className="aspect-[16/10] h-full w-full md:aspect-auto md:min-h-[240px]"
              >
                <div className="absolute left-4 top-4 flex items-center gap-2">
                  <span
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur-sm ${
                      selectedRest.isOpen
                        ? 'bg-[#EAF7F3]/95 text-[#13866B]'
                        : 'bg-red-50/95 text-red-700'
                    }`}
                  >
                    {selectedRest.isOpen ? 'Open now' : 'Closed'}
                  </span>
                </div>
              </RestaurantCover>
            </div>
            <div className="flex flex-col justify-center p-6 md:col-span-7 md:p-8">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[#687386]">
                <span className="text-[#F26722]">{selectedRest.cuisine}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedRest.city}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{selectedRest.openHours}</span>
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#17233B] md:text-3xl">
                {selectedRest.name}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#687386]">
                {selectedRest.description}
              </p>
              {selectedRest.untrustedDataNotice && (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  {selectedRest.untrustedDataNotice}
                </div>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#F5EFE6] pt-4 text-sm text-[#17233B] tabular-nums">
                <span className="inline-flex items-center gap-1 font-bold">
                  <Star className="h-4 w-4 fill-[#F26722] text-[#F26722]" />
                  {selectedRest.rating.toFixed(1)}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#687386]">
                  <Clock className="h-4 w-4 text-[#13866B]" />
                  {selectedRest.distanceKm} km · +{selectedRest.travelMinutes} min travel
                </span>
                <span className="font-semibold text-[#687386]">
                  {'₹'.repeat(selectedRest.priceBand)} price band
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Menu Header + Inline Dish Search */}
        <div className="mt-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-xl font-bold text-[#17233B]">
            Full Menu{' '}
            <span className="text-sm font-normal text-[#687386] tabular-nums">
              ({visibleMenu.length} dishes)
            </span>
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Filter dishes..."
              className="w-full rounded-xl border border-[#EAE5DE] bg-white py-2 pl-9 pr-8 text-sm focus:border-[#F26722] focus:outline-none"
            />
            {menuSearch && (
              <button
                type="button"
                onClick={() => setMenuSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#17233B]"
                aria-label="Clear dish filter"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {menuLoading ? (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="skeleton-shimmer h-36 rounded-2xl border border-[#EAE5DE]" />
            ))}
          </div>
        ) : visibleMenu.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[#EAE5DE] bg-white p-10 text-center">
            <p className="text-sm font-semibold text-[#17233B]">No dishes match “{menuSearch}”</p>
            <button
              onClick={() => setMenuSearch('')}
              className="mt-2 text-xs font-semibold text-[#F26722] hover:underline"
            >
              Show all dishes
            </button>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {visibleMenu.map((dish) => {
              const count = qtyInCart(dish.id);
              const blockedDiet = dish.safety && !dish.safety.dietAllowed;
              const blockedAllergen = dish.safety && !dish.safety.allergenSafe;
              const disabled = !selectedRest.isOpen || busyDishId === dish.id;
              const dietLabel =
                dish.vegType === 'veg'
                  ? 'Vegetarian'
                  : dish.vegType === 'egg'
                    ? 'Eggetarian'
                    : 'Non-Vegetarian';

              return (
                <div
                  key={dish.id}
                  className="group flex gap-4 rounded-2xl border border-[#EAE5DE] bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(15,23,42,0.06)]"
                >
                  <DishThumb
                    cuisine={selectedRest.cuisine}
                    dishName={dish.name}
                    seed={dish.id}
                    className="h-28 w-24 sm:w-28"
                  />

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <div className="mt-1">
                            <VegMark vegType={dish.vegType} />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-[#17233B] leading-snug">
                              {dish.name}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-[#687386]">
                              {dietLabel}
                              {dish.jainFriendly ? ' · Jain-friendly' : ''}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-[#17233B] tabular-nums">
                          ₹{dish.price}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-[#687386]">
                        <SpiceMeter level={dish.spiceLevel} />
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3 w-3 text-[#687386]" />
                          Prep {dish.prepMinutes}m · ETA {dish.etaMinutes}m
                        </span>
                      </div>

                      <p className="mt-1.5 text-[11px] text-[#687386]">
                        Allergens:{' '}
                        <span className="font-semibold text-[#334155]">
                          {dish.allergens.length > 0 ? dish.allergens.join(', ') : 'None declared'}
                        </span>
                      </p>

                      {(blockedDiet || blockedAllergen) && (
                        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {dish.safety?.allergenReason || dish.safety?.dietReason}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#687386] tabular-nums">
                        <Star className="h-3 w-3 fill-[#F26722] text-[#F26722]" />
                        {dish.rating.toFixed(1)}
                      </span>

                      {count > 0 ? (
                        <div className="inline-flex items-center gap-3 rounded-xl border border-[#F26722]/40 bg-[#FFE7D5] px-2.5 py-1">
                          <button
                            onClick={() => handleCartChange(dish, count - 1, 'set')}
                            disabled={disabled}
                            className="rounded-lg p-1 text-[#D95514] transition-colors hover:bg-white disabled:opacity-50"
                            aria-label={`Decrease quantity of ${dish.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-4 text-center text-xs font-extrabold text-[#17233B] tabular-nums">
                            {count}
                          </span>
                          <button
                            onClick={() => handleCartChange(dish, 1, 'add')}
                            disabled={disabled}
                            className="rounded-lg p-1 text-[#D95514] transition-colors hover:bg-white disabled:opacity-50"
                            aria-label={`Increase quantity of ${dish.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleCartChange(dish, 1, 'add')}
                          disabled={disabled}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-150 active:scale-[0.97] ${
                            !selectedRest.isOpen
                              ? 'cursor-not-allowed bg-[#F5EFE6] text-[#94A3B8]'
                              : blockedDiet || blockedAllergen
                                ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                : 'bg-[#17233B] text-white hover:bg-[#F26722]'
                          }`}
                        >
                          {busyDishId === dish.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          {!selectedRest.isOpen
                            ? 'Closed'
                            : blockedDiet || blockedAllergen
                              ? 'Blocked'
                              : 'Add'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Different-restaurant replace confirmation modal */}
        {replaceModal && (
          <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#17233B]/45 p-4 backdrop-blur-[2px]">
            <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#EAE5DE] bg-white p-6 shadow-xl">
              <h3 className="text-lg font-bold text-[#17233B]">Start a new cart?</h3>
              <p className="mt-2 text-sm text-[#687386]">{replaceModal.message}</p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  onClick={() => setReplaceModal(null)}
                  className="rounded-xl border border-[#D6D3CD] px-4 py-2 text-xs font-semibold text-[#334155] hover:bg-[#FFF9F2]"
                >
                  Keep current cart
                </button>
                <button
                  onClick={() => {
                    const pending = replaceModal;
                    setReplaceModal(null);
                    void handleCartChange(pending.dish, pending.quantity, pending.mode, true);
                  }}
                  className="rounded-xl bg-[#F26722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#D95514]"
                >
                  Replace & add dish
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="animate-fade-in-up mx-auto max-w-6xl px-6 py-8">
      {/* Greeting & Quick Genie Bar */}
      <div className="flex flex-col justify-between gap-5 border-b border-[#EAE5DE] pb-7 md:flex-row md:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#17233B] md:text-3xl">
            {profile?.fullName
              ? `Welcome back, ${profile.fullName.split(' ')[0]}`
              : 'Explore safe kitchens'}
          </h1>
          <p className="mt-1.5 text-sm text-[#687386]">
            {profile
              ? `${profile.city} · ${profile.diet.toUpperCase()} · Default budget ₹${profile.defaultBudget}${profile.allergens.length ? ` · Excluding ${profile.allergens.join(', ')}` : ''}`
              : 'Browse 120 restaurants and 3,000 dishes across 6 cities with live safety filters.'}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (quickPrompt.trim()) onAskGenie(quickPrompt.trim());
            else onAskGenie('Recommend something delicious that fits my profile');
          }}
          className="flex w-full items-center gap-2 rounded-2xl border border-[#EAE5DE] bg-white p-1.5 shadow-sm transition-shadow focus-within:border-[#FDBA74] focus-within:shadow-md md:max-w-md"
        >
          <Sparkles className="ml-2.5 h-4 w-4 shrink-0 text-[#F26722]" />
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder="Ask Genie to pick for you..."
            className="flex-1 bg-transparent py-1.5 text-sm text-[#17233B] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="submit"
            className="shrink-0 whitespace-nowrap rounded-xl bg-[#F26722] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D95514]"
          >
            Ask Genie
          </button>
        </form>
      </div>

      {/* G2 Preference Memory Favorites */}
      {favorites.length > 0 && (
        <div className="mt-6">
          <h2 className="text-sm font-bold text-[#17233B]">Order again</h2>
          <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
            {favorites.map((fav) => (
              <button
                key={`${fav.restaurantId}-${fav.dishId}`}
                onClick={() => openMenu(fav.restaurantId)}
                className="shrink-0 rounded-2xl border border-[#EAE5DE] bg-white px-4 py-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#F26722]"
              >
                <p className="text-sm font-bold text-[#17233B]">{fav.dishName}</p>
                <p className="mt-0.5 text-xs text-[#687386] tabular-nums">
                  {fav.restaurantName} · ₹{fav.lastPrice} · ordered {fav.orderCount}×
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Cuisine Category Image Cards */}
      <div className="mt-7">
        <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2">
          {CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`group flex w-28 shrink-0 flex-col items-center rounded-2xl border p-2 transition-all duration-200 ${
                  active
                    ? 'border-[#F26722] bg-[#FFE7D5] shadow-sm'
                    : 'border-[#EAE5DE] bg-white hover:border-[#CBD5E1] hover:-translate-y-0.5'
                }`}
              >
                {c === 'All' ? (
                  <div
                    className={`flex h-14 w-full items-center justify-center rounded-xl text-xs font-extrabold tracking-tight ${
                      active ? 'bg-[#F26722] text-white' : 'bg-[#FFF9F2] text-[#17233B]'
                    }`}
                  >
                    ALL
                  </div>
                ) : (
                  <RestaurantCover
                    cuisine={c}
                    seed={c}
                    alt={c}
                    className="h-14 w-full rounded-xl"
                    imgClassName="group-hover:scale-105"
                  />
                )}
                <span
                  className={`mt-2 truncate text-[11px] font-bold ${
                    active ? 'text-[#D95514]' : 'text-[#334155]'
                  }`}
                >
                  {c}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Panel */}
      <div className="mt-4 grid gap-3 rounded-2xl border border-[#EAE5DE] bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          {loading ? (
            <Loader2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#F26722]" />
          ) : (
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          )}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes or restaurants"
            className="w-full rounded-xl border border-[#D6D3CD] py-2 pl-9 pr-8 text-sm transition-colors focus:border-[#F26722] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#17233B]"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-[#D6D3CD] bg-white px-3 py-2 text-sm focus:border-[#F26722] focus:outline-none"
          aria-label="City"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c === 'All' ? 'All cities' : c}
            </option>
          ))}
        </select>
        <select
          value={diet}
          onChange={(e) => setDiet(e.target.value)}
          className="rounded-xl border border-[#D6D3CD] bg-white px-3 py-2 text-sm focus:border-[#F26722] focus:outline-none"
          aria-label="Diet"
        >
          <option value="all">Any diet</option>
          <option value="veg">Vegetarian</option>
          <option value="jain">Jain</option>
          <option value="eggetarian">Eggetarian</option>
          <option value="nonveg">Non-Veg</option>
        </select>
        <select
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="rounded-xl border border-[#D6D3CD] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#F26722] focus:outline-none"
          aria-label="Maximum dish price"
        >
          <option value="">Any price</option>
          <option value="200">Under ₹200</option>
          <option value="300">Under ₹300</option>
          <option value="400">Under ₹400</option>
          <option value="600">Under ₹600</option>
        </select>
        <select
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          className="rounded-xl border border-[#D6D3CD] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#F26722] focus:outline-none"
          aria-label="Maximum ETA"
        >
          <option value="">Any ETA</option>
          <option value="25">Under 25 min</option>
          <option value="30">Under 30 min</option>
          <option value="40">Under 40 min</option>
        </select>

        {/* Allergens & toggles */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#F5EFE6] pt-3 sm:col-span-2 lg:col-span-6">
          <span className="text-xs font-semibold text-[#687386]">Exclude allergens:</span>
          {ALLERGENS.map((a) => {
            const active = excludeAllergens.includes(a);
            return (
              <button
                key={a}
                type="button"
                onClick={() => toggleAllergen(a)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                  active
                    ? 'border border-[#FDBA74] bg-[#FFE7D5] text-[#D95514]'
                    : 'border border-[#EAE5DE] bg-[#FFF9F2] text-[#687386] hover:border-[#CBD5E1]'
                }`}
              >
                {a.replace('_', ' ')}
              </button>
            );
          })}
          <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
            <select
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="rounded-lg border border-[#D6D3CD] bg-white px-2.5 py-1 text-xs"
              aria-label="Minimum rating"
            >
              <option value="">Any rating</option>
              <option value="4">4.0+</option>
              <option value="4.5">4.5+</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#334155]">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-[#13866B]"
              />
              Open only
            </label>
            {hasCustomFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 font-semibold text-[#F26722] hover:underline"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results Header */}
      {!loading && !error && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="font-semibold text-[#687386] tabular-nums">
            Showing{' '}
            <span className="font-extrabold text-[#17233B]">{restaurants.length}</span> of{' '}
            <span className="font-extrabold text-[#17233B]">120</span> kitchens
            {city !== 'All' ? ` · ${city}` : ' · All cities'}
            {cuisine !== 'All' ? ` · ${cuisine}` : ''}
            {diet !== 'all' ? ` · ${diet.toUpperCase()}` : ''}
            {excludeAllergens.length > 0 ? ` · No ${excludeAllergens.join(', ')}` : ''}
          </p>
          {(city !== 'All' ||
            cuisine !== 'All' ||
            diet !== 'all' ||
            excludeAllergens.length > 0 ||
            Boolean(query || maxPrice || maxEta || minRating || openOnly)) && (
            <button
              type="button"
              onClick={showAllKitchens}
              className="font-bold text-[#F26722] hover:underline"
            >
              Show all 120 kitchens
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="overflow-hidden rounded-2xl border border-[#EAE5DE] bg-white"
            >
              <div className="skeleton-shimmer aspect-[16/10] w-full" />
              <div className="space-y-2.5 p-4">
                <div className="skeleton-shimmer h-4 w-2/3 rounded" />
                <div className="skeleton-shimmer h-3 w-1/2 rounded" />
                <div className="skeleton-shimmer h-3 w-1/3 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[#EAE5DE] bg-white p-12 text-center shadow-sm">
          <p className="text-base font-bold text-[#17233B]">No matching kitchens found</p>
          <p className="mt-1.5 text-sm text-[#687386]">
            Try relaxing your price, ETA, city, or allergen filters.
          </p>
          <button
            onClick={resetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#17233B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#F26722] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((rest) => (
            <button
              key={rest.id}
              onClick={() => openMenu(rest.id)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-[#EAE5DE] bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_14px_34px_rgba(15,23,42,0.09)]"
            >
              <RestaurantCover
                cuisine={rest.cuisine}
                seed={rest.id}
                alt={`${rest.name} — ${rest.cuisine}`}
                className="aspect-[16/10] w-full"
                imgClassName="group-hover:scale-105"
              >
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17233B]/40 via-transparent to-transparent" />
                <div className="absolute left-3 top-3 flex items-center gap-1.5">
                  <span className="rounded-lg bg-white/95 px-2 py-0.5 text-[11px] font-bold text-[#17233B] shadow-sm backdrop-blur-sm">
                    {rest.cuisine}
                  </span>
                </div>
                <div className="absolute right-3 top-3">
                  <span
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-bold shadow-sm backdrop-blur-sm ${
                      rest.isOpen
                        ? 'bg-[#EAF7F3]/95 text-[#13866B]'
                        : 'bg-red-50/95 text-red-700'
                    }`}
                  >
                    {rest.isOpen ? 'Open' : 'Closed'}
                  </span>
                </div>
                <div className="absolute bottom-3 left-3">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#17233B]/85 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                    <Clock className="h-3 w-3 text-[#FDBA74]" />
                    {rest.etaMinutes} min
                  </span>
                </div>
              </RestaurantCover>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-[#17233B] transition-colors group-hover:text-[#F26722]">
                    {rest.name}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFE7D5] px-2 py-0.5 text-xs font-bold text-[#17233B] tabular-nums">
                    <Star className="h-3 w-3 fill-[#F26722] text-[#F26722]" />
                    {rest.rating.toFixed(1)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#687386]">
                  {rest.city} · {'₹'.repeat(rest.priceBand)} · {rest.distanceKm} km
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-[#F5EFE6] pt-3 text-xs tabular-nums">
                  <span className="font-semibold text-[#13866B]">
                    {rest.matchingDishCount ?? 0} safe dishes
                  </span>
                  {rest.minDishPrice != null && (
                    <span className="text-[#687386]">From ₹{rest.minDishPrice}</span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
