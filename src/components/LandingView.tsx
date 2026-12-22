import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Star,
  Clock,
  Wallet,
  MessageSquareText,
  SlidersHorizontal,
  CheckCircle2,
  Search,
  UtensilsCrossed,
  ChevronRight,
  HeartHandshake,
  Mail,
  MapPin,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { RestaurantCard } from '../types.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { FOOD_IMAGES, RestaurantCover } from './CuisineArt.tsx';

interface LandingViewProps {
  restaurantCount: number;
  onStartOrdering: () => void;
  onExploreCuisine: (cuisine: string) => void;
  onSelectRestaurant: (restaurantId: string) => void;
  onAskGenie: (prompt: string) => void;
  onOpenDeveloperDocs: () => void;
}

const PROMPT_CHIPS = [
  'Veg food under ₹300',
  'No peanuts, spicy South Indian',
  'Healthy Jain dinner',
  'Meal for two under ₹700',
];

const CUISINE_CATEGORIES = [
  { label: 'South Indian', filter: 'South Indian', tagline: 'Dosa, idli & coastal spice' },
  { label: 'North Indian', filter: 'North Indian', tagline: 'Rich curries & garlic naan' },
  { label: 'Biryani', filter: 'Biryani', tagline: 'Fragrant saffron dum handi' },
  { label: 'Street Food', filter: 'Street Food', tagline: 'Crisp chaats & bold bites' },
  { label: 'Healthy Meals', filter: 'Healthy', tagline: 'Grain bowls & light picks' },
  { label: 'Desserts', filter: 'Desserts', tagline: 'Warm mithai & sweet treats' },
];

export const LandingView: React.FC<LandingViewProps> = ({
  restaurantCount,
  onStartOrdering,
  onExploreCuisine,
  onSelectRestaurant,
  onAskGenie,
  onOpenDeveloperDocs,
}) => {
  const [prompt, setPrompt] = useState('');
  const [featuredRestaurants, setFeaturedRestaurants] = useState<RestaurantCard[]>([]);
  const [loadingFeatured, setLoadingFeatured] = useState(true);

  useEffect(() => {
    setLoadingFeatured(true);
    apiFetch<{ restaurants: RestaurantCard[] }>(
      '/api/restaurants?openOnly=true&minRating=4.2&limit=6'
    )
      .then((res) => {
        setFeaturedRestaurants((res.restaurants ?? []).slice(0, 6));
      })
      .catch(() => {
        setFeaturedRestaurants([]);
      })
      .finally(() => {
        setLoadingFeatured(false);
      });
  }, []);

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned) {
      onAskGenie('Suggest a delicious meal that matches my budget and dietary needs.');
      return;
    }
    onAskGenie(cleaned);
  };

  return (
    <div className="overflow-x-clip bg-[#FFF9F2] text-[#17233B]">
      {/* ================================================================= */}
      {/* 1. SPLIT-LAYOUT HERO SECTION                                      */}
      {/* ================================================================= */}
      <section className="relative overflow-hidden border-b border-[#EAE5DE]/70">
        {/* Subtle decorative background accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-28 -top-24 h-[420px] w-[420px] rounded-full bg-[#FFE7D5]/65 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-0 h-[320px] w-[320px] rounded-full bg-[#EAF7F3]/75 blur-3xl"
        />

        <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-10 md:pb-24 md:pt-14">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* LEFT SIDE */}
            <div className="animate-fade-in-up lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F26722]/20 bg-[#FFE7D5] px-3.5 py-1.5 text-[11px] font-bold tracking-[0.06em] text-[#D95514]">
                <Sparkles className="h-3.5 w-3.5 text-[#F26722]" />
                <span>YOUR PERSONAL AI FOOD ASSISTANT</span>
              </div>

              <h1 className="mt-5 text-[clamp(2.65rem,5vw,4.15rem)] font-extrabold leading-[1.06] tracking-[-0.03em] text-[#17233B]">
                Your Cravings.
                <br />
                <span className="text-[#F26722]">Genie Understands.</span>
              </h1>

              <p className="mt-5 max-w-[500px] text-base leading-[1.65] text-[#687386] md:text-[17px]">
                Discover food that matches your taste, budget and dietary needs. Just tell Genie what you&apos;re craving.
              </p>

              {/* Premium AI Search Input */}
              <form
                onSubmit={handleHeroSubmit}
                className="mt-7 rounded-2xl border border-[#EAE5DE] bg-white p-2 shadow-[0_14px_38px_rgba(23,35,59,0.07)] transition-all duration-200 focus-within:border-[#F26722] focus-within:shadow-[0_18px_42px_rgba(242,103,34,0.14)]"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-1 items-center gap-2.5 pl-3">
                    <Sparkles className="h-4 w-4 shrink-0 text-[#F26722]" />
                    <input
                      type="text"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Try: Spicy veg food under ₹300, without peanuts..."
                      className="w-full bg-transparent py-2.5 text-sm font-medium text-[#17233B] placeholder:text-[#94A3B8] focus:outline-none"
                      aria-label="Ask Twiggy Genie what you are craving"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#F26722] px-5 py-3 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:bg-[#D95514] hover:shadow-md active:scale-[0.98]"
                  >
                    Start Ordering
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>

              {/* Secondary CTA + Suggested Prompt Chips */}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onStartOrdering}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#17233B]/15 bg-white px-4 py-2.5 text-sm font-bold text-[#17233B] transition-all duration-200 hover:border-[#17233B] hover:shadow-sm"
                >
                  Explore Restaurants
                  <ChevronRight className="h-4 w-4 text-[#687386]" />
                </button>
                <div className="flex flex-wrap gap-2">
                  {PROMPT_CHIPS.slice(0, 2).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onAskGenie(chip)}
                      className="rounded-xl border border-[#EAE5DE] bg-white px-3 py-2 text-xs font-semibold text-[#687386] transition-all hover:border-[#F26722] hover:text-[#F26722]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-2">
                {PROMPT_CHIPS.slice(2).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onAskGenie(chip)}
                    className="rounded-xl border border-[#EAE5DE] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#687386] transition-all hover:border-[#F26722] hover:text-[#F26722]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Trust Indicators */}
              <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-[#EAE5DE] pt-5 text-xs font-semibold text-[#687386]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#13866B]" />
                  Dietary &amp; allergen safe
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#F26722]" />
                  Personalized to your budget
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <UtensilsCrossed className="h-4 w-4 text-[#17233B]" />
                  {restaurantCount || 120} kitchens · 6 cities
                </span>
              </div>
            </div>

            {/* RIGHT SIDE: Large Hero Food Photography + 3 Floating Cards */}
            <div className="animate-hero-image relative lg:col-span-6">
              {/* Soft peach geometric backdrop shape */}
              <div
                aria-hidden="true"
                className="absolute -bottom-4 -right-4 h-full w-full rounded-[34px] bg-[#FFE7D5]/80"
              />
              <div
                aria-hidden="true"
                className="absolute -left-5 -top-5 h-28 w-28 rounded-full border-[10px] border-[#13866B]/15"
              />

              {/* Main rounded photography container */}
              <div className="relative overflow-hidden rounded-[30px] border border-white bg-white shadow-[0_28px_70px_rgba(23,35,59,0.14)]">
                <img
                  src={FOOD_IMAGES.heroFeast}
                  alt="Indian food spread featuring crispy masala dosa, saffron biryani, creamy paneer butter masala, and charred garlic naan"
                  className="aspect-[4/3] w-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17233B]/25 via-transparent to-transparent" />
              </div>

              {/* Floating Card 1: Diet-friendly recommendations */}
              <div className="animate-float-slow absolute -left-3 top-6 hidden rounded-2xl border border-[#EAE5DE] bg-white/95 px-3.5 py-2.5 shadow-[0_14px_34px_rgba(23,35,59,0.12)] backdrop-blur-sm sm:flex sm:items-center sm:gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF7F3] text-[#13866B]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#17233B] leading-tight">
                    Diet-friendly recommendations
                  </p>
                  <p className="text-[11px] text-[#687386]">Veg, Jain &amp; allergen safe</p>
                </div>
              </div>

              {/* Floating Card 2: Find food under ₹300 */}
              <button
                type="button"
                onClick={() => onAskGenie('Find delicious vegetarian food under ₹300.')}
                className="animate-float-mid absolute -bottom-5 left-5 hidden rounded-2xl border border-[#EAE5DE] bg-white/95 px-3.5 py-2.5 text-left shadow-[0_16px_36px_rgba(23,35,59,0.14)] backdrop-blur-sm transition-transform hover:scale-[1.03] sm:flex sm:items-center sm:gap-2.5"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFE7D5] text-[#F26722]">
                  <Wallet className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-[#17233B] leading-tight">
                    Find food under ₹300
                  </p>
                  <p className="text-[11px] text-[#687386]">Smart budget picks</p>
                </div>
              </button>

              {/* Floating Card 3: Personalized by Genie */}
              <div className="animate-float-delayed absolute -right-2 bottom-10 hidden rounded-2xl border border-[#EAE5DE] bg-[#17233B] px-3.5 py-2.5 text-white shadow-[0_16px_36px_rgba(23,35,59,0.22)] sm:flex sm:items-center sm:gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[#F26722]" />
                <span className="text-xs font-bold whitespace-nowrap">Personalized by Genie</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. RESTAURANT DISCOVERY PREVIEW — CUISINE CARDS                   */}
      {/* ================================================================= */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#F26722]">
              Browse by craving
            </p>
            <h2 className="mt-1.5 text-3xl font-extrabold tracking-[-0.02em] text-[#17233B]">
              Explore your next favourite meal
            </h2>
          </div>
          <button
            type="button"
            onClick={onStartOrdering}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#F26722] transition-colors hover:text-[#D95514]"
          >
            See all cuisines <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="no-scrollbar mt-9 flex gap-5 overflow-x-auto pb-3 lg:grid lg:grid-cols-6 lg:overflow-visible lg:pb-0">
          {CUISINE_CATEGORIES.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => onExploreCuisine(c.filter)}
              className="group relative w-44 shrink-0 overflow-hidden rounded-[22px] border border-[#EAE5DE] bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_16px_34px_rgba(23,35,59,0.12)] lg:w-auto"
            >
              <RestaurantCover
                cuisine={c.filter}
                seed={c.label}
                alt={`${c.label} illustrative food photography`}
                className="aspect-[4/5] w-full"
                imgClassName="group-hover:scale-108"
              >
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17233B]/85 via-[#17233B]/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="text-sm font-extrabold text-white">{c.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-white/80">{c.tagline}</p>
                </div>
              </RestaurantCover>
            </button>
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 3. FEATURED RESTAURANTS (LIVE DATASET)                            */}
      {/* ================================================================= */}
      <section className="border-y border-[#EAE5DE] bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#13866B]">
                Live from our kitchens
              </p>
              <h2 className="mt-1.5 text-3xl font-extrabold tracking-[-0.02em] text-[#17233B]">
                Restaurants worth discovering
              </h2>
              <p className="mt-1.5 text-sm text-[#687386]">
                Real listings, ratings, and delivery estimates from the official catalog. Food photography shown is illustrative.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartOrdering}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#EAE5DE] bg-[#FFF9F2] px-4 py-2.5 text-xs font-bold text-[#17233B] transition-all hover:border-[#F26722] hover:text-[#F26722]"
            >
              View all kitchens <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {loadingFeatured ? (
            <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="overflow-hidden rounded-[22px] border border-[#EAE5DE] bg-white">
                  <div className="skeleton-shimmer aspect-[16/10] w-full" />
                  <div className="space-y-2.5 p-5">
                    <div className="skeleton-shimmer h-4 w-2/3 rounded" />
                    <div className="skeleton-shimmer h-3 w-1/2 rounded" />
                    <div className="skeleton-shimmer h-3 w-1/3 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : featuredRestaurants.length === 0 ? (
            <div className="mt-9 rounded-2xl border border-[#EAE5DE] bg-[#FFF9F2] p-10 text-center">
              <p className="text-sm font-bold text-[#17233B]">Explore all restaurants in the directory</p>
              <button
                type="button"
                onClick={onStartOrdering}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#F26722] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#D95514]"
              >
                Explore Restaurants <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="mt-9 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {featuredRestaurants.map((rest) => (
                <button
                  key={rest.id}
                  type="button"
                  onClick={() => onSelectRestaurant(rest.id)}
                  className="group flex flex-col overflow-hidden rounded-[22px] border border-[#EAE5DE] bg-white text-left shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(23,35,59,0.09)]"
                >
                  <RestaurantCover
                    cuisine={rest.cuisine}
                    seed={rest.id}
                    alt={`${rest.cuisine} illustrative dish for ${rest.name}`}
                    className="aspect-[16/10] w-full"
                    imgClassName="group-hover:scale-105"
                  >
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#17233B]/45 via-transparent to-transparent" />
                    <span className="absolute left-3.5 top-3.5 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#17233B] shadow-sm backdrop-blur-sm">
                      {rest.cuisine}
                    </span>
                    <span
                      className={`absolute right-3.5 top-3.5 rounded-lg px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur-sm ${
                        rest.isOpen
                          ? 'bg-[#EAF7F3]/95 text-[#13866B]'
                          : 'bg-red-50/95 text-red-700'
                      }`}
                    >
                      {rest.isOpen ? 'Open' : 'Closed'}
                    </span>
                    <span className="absolute bottom-3 left-3.5 inline-flex items-center gap-1 rounded-lg bg-[#17233B]/85 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums">
                      <Clock className="h-3 w-3 text-[#FFE7D5]" />
                      {rest.etaMinutes} min
                    </span>
                  </RestaurantCover>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-[#17233B] transition-colors group-hover:text-[#F26722]">
                        {rest.name}
                      </h3>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FFE7D5]/70 px-2 py-0.5 text-xs font-bold text-[#17233B] tabular-nums">
                        <Star className="h-3 w-3 fill-[#F26722] text-[#F26722]" />
                        {rest.rating.toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-medium text-[#687386]">
                      {rest.city} · {'₹'.repeat(rest.priceBand)} · {rest.distanceKm} km away
                    </p>
                    <div className="mt-auto flex items-center justify-between border-t border-[#F5EFE6] pt-3.5 text-xs">
                      <span className="font-semibold text-[#13866B] tabular-nums">
                        {rest.matchingDishCount ?? 0} dishes available
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#17233B] group-hover:text-[#F26722] transition-colors">
                        View menu <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 4. WHY TWIGGY GENIE                                               */}
      {/* ================================================================= */}
      <section id="why-genie" className="mx-auto max-w-6xl px-6 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#F26722]">
            Why Twiggy Genie
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.02em] text-[#17233B] md:text-4xl">
            Smarter ordering, built around you
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#687386] md:text-base">
            Every recommendation balances flavor, budget, and strict dietary safety so you can order faster without second-guessing.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              icon: MessageSquareText,
              accentBg: 'bg-[#FFE7D5]',
              accentText: 'text-[#F26722]',
              title: 'Understands Your Cravings',
              body: 'Natural-language ordering powered by Gemini. Ask in English or Hinglish for spice level, mood, or group size.',
            },
            {
              icon: SlidersHorizontal,
              accentBg: 'bg-[#EAF7F3]',
              accentText: 'text-[#13866B]',
              title: 'Food That Fits You',
              body: 'Recommendations that automatically consider your budget, dietary preference, and allergens before suggesting a dish.',
            },
            {
              icon: ShieldCheck,
              accentBg: 'bg-[#17233B]/10',
              accentText: 'text-[#17233B]',
              title: 'Order With Confidence',
              body: 'Backend-enforced dietary and allergen validation paired with a clear, secure order confirmation before anything is placed.',
            },
          ].map(({ icon: Icon, accentBg, accentText, title, body }) => (
            <div
              key={title}
              className="group rounded-[24px] border border-[#EAE5DE] bg-white p-7 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_38px_rgba(23,35,59,0.08)]"
            >
              <div className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${accentBg} ${accentText}`}>
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="mt-5 text-lg font-extrabold text-[#17233B]">{title}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#687386]">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 5. HOW IT WORKS (3-STEP HORIZONTAL WITH CONNECTING LINE)          */}
      {/* ================================================================= */}
      <section id="how-it-works" className="border-t border-[#EAE5DE] bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#13866B]">
              Simple flow
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.02em] text-[#17233B]">
              How it works
            </h2>
          </div>

          <div className="relative mt-14 grid gap-8 md:grid-cols-3 md:gap-10">
            {/* Horizontal connecting line (desktop only) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[16%] right-[16%] top-9 hidden border-t-2 border-dashed border-[#EAE5DE] md:block"
            />

            {[
              {
                num: '01',
                icon: Search,
                title: 'Tell Genie what you want.',
                body: 'Type or speak what you are in the mood for, along with your budget, city, or dietary notes.',
                tint: 'bg-[#FFE7D5] text-[#F26722]',
              },
              {
                num: '02',
                icon: Sparkles,
                title: 'Discover your perfect meal.',
                body: 'Genie filters real kitchens and menus against your diet and allergen rules to shortlist safe options.',
                tint: 'bg-[#EAF7F3] text-[#13866B]',
              },
              {
                num: '03',
                icon: CheckCircle2,
                title: 'Review, confirm and enjoy.',
                body: 'Inspect the exact breakdown and ETA, confirm your order securely, and track delivery live.',
                tint: 'bg-[#17233B] text-white',
              },
            ].map(({ num, icon: Icon, title, body, tint }) => (
              <div key={num} className="relative flex flex-col items-center text-center">
                <div className="relative z-10 flex h-[72px] w-[72px] items-center justify-center rounded-[22px] border border-[#EAE5DE] bg-[#FFF9F2] shadow-sm">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${tint}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white font-mono text-[10px] font-extrabold text-[#17233B] shadow border border-[#EAE5DE]">
                    {num}
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-extrabold text-[#17233B]">{title}</h3>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#687386]">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 6. PREMIUM DEEP NAVY FOOTER                                       */}
      {/* ================================================================= */}
      <footer className="bg-[#17233B] text-white">
        <div className="mx-auto max-w-6xl px-6 py-14">
          <div className="grid gap-10 md:grid-cols-12">
            {/* Brand column */}
            <div className="md:col-span-5">
              <BrandLogo size={32} variant="light" />
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
                Your personal AI food assistant for discovering meals that fit your cravings, budget, and dietary needs—with strict safety checks built in.
              </p>
              <div className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-xs text-white/85">
                <MapPin className="h-3.5 w-3.5 text-[#F26722]" />
                Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune
              </div>
            </div>

            {/* Explore Links */}
            <div className="md:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-white/50">
                Explore
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-white/80">
                <li>
                  <button
                    type="button"
                    onClick={onStartOrdering}
                    className="transition-colors hover:text-[#F26722]"
                  >
                    Restaurants
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onAskGenie('Find vegetarian food under ₹300.')}
                    className="transition-colors hover:text-[#F26722]"
                  >
                    Ask Genie AI
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onExploreCuisine('South Indian')}
                    className="transition-colors hover:text-[#F26722]"
                  >
                    South Indian
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onExploreCuisine('Biryani')}
                    className="transition-colors hover:text-[#F26722]"
                  >
                    Biryani
                  </button>
                </li>
              </ul>
            </div>

            {/* About Links */}
            <div className="md:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-white/50">
                About
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-white/80">
                <li>
                  <a href="#why-genie" className="transition-colors hover:text-[#F26722]">
                    Why Twiggy Genie
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="transition-colors hover:text-[#F26722]">
                    How It Works
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenDeveloperDocs}
                    className="transition-colors hover:text-[#F26722]"
                  >
                    Developer Docs
                  </button>
                </li>
              </ul>
            </div>

            {/* Help & Support */}
            <div className="md:col-span-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-white/50">
                Help &amp; Support
              </h3>
              <ul className="mt-4 space-y-3 text-sm text-white/80">
                <li className="flex items-start gap-2">
                  <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-[#13866B]" />
                  <span className="text-xs leading-relaxed text-white/75">
                    Simulated ordering experience built for India AI Open Round 2.
                  </span>
                </li>
                <li className="flex items-center gap-2 text-xs text-white/75">
                  <Mail className="h-4 w-4 shrink-0 text-[#F26722]" />
                  <span>Dietary preferences can be updated anytime in Profile.</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/55 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} Twiggy Genie. All rights reserved.</p>
            <p>Food photography shown is illustrative · Prices and allergens come from the official dataset.</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
