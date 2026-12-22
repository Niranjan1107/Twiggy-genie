import React, { useState } from 'react';
import { Loader2, LogOut, ShieldCheck, MapPin, Wallet, Sparkles, Check } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuthUser, DietType, UserProfile } from '../types.ts';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS: Array<{ value: DietType; label: string; desc: string }> = [
  { value: 'veg', label: 'Vegetarian', desc: 'Plant & dairy only' },
  { value: 'jain', label: 'Jain', desc: 'Strictly Jain-friendly' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg plus egg' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];
const ALLERGENS = [
  { value: 'peanut', label: 'Peanuts' },
  { value: 'tree_nut', label: 'Tree nuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'soy', label: 'Soy' },
  { value: 'egg', label: 'Egg' },
  { value: 'shellfish', label: 'Shellfish' },
];
const BUDGET_PRESETS = [250, 350, 500, 1000];

interface ProfileViewProps {
  user: AuthUser;
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  onLogout: () => void;
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  profile,
  onProfileUpdated,
  onLogout,
  onToast,
}) => {
  const [fullName, setFullName] = useState(profile.fullName || user.displayName);
  const [address, setAddress] = useState(profile.address || '');
  const [city, setCity] = useState(profile.city || 'Bengaluru');
  const [diet, setDiet] = useState<DietType>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [defaultBudget, setDefaultBudget] = useState(profile.defaultBudget);
  const [memoryEnabled, setMemoryEnabled] = useState(profile.memoryEnabled);
  const [saving, setSaving] = useState(false);

  const initials = (fullName || user.displayName || user.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PUT',
        requireAuth: true,
        body: JSON.stringify({
          fullName: fullName.trim(),
          address: address.trim(),
          city,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget),
          memoryEnabled,
          onboardingCompleted: true,
        }),
      });
      onProfileUpdated(res.profile);
      onToast('success', 'Safety preferences saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in-up mx-auto max-w-4xl px-6 py-8">
      {/* User Summary Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[#EAE5DE] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#17233B] text-lg font-extrabold text-white">
            {initials}
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[#17233B] md:text-2xl">
              {fullName || user.displayName}
            </h1>
            <p className="mt-0.5 text-sm text-[#687386]">
              {user.email} · {user.authProvider}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
              <span className="rounded-lg bg-[#EAF7F3] px-2.5 py-0.5 text-[#13866B]">
                {diet.toUpperCase()}
              </span>
              <span className="rounded-lg bg-[#FFF9F2] px-2.5 py-0.5 text-[#334155]">
                {city}
              </span>
              <span className="rounded-lg bg-[#FFE7D5] px-2.5 py-0.5 text-[#D95514] tabular-nums">
                ₹{defaultBudget} budget
              </span>
            </div>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D3CD] bg-white px-4 py-2 text-xs font-semibold text-[#17233B] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>

      {/* Settings Form */}
      <form
        onSubmit={handleSave}
        className="mt-6 space-y-7 rounded-[24px] border border-[#EAE5DE] bg-white p-6 shadow-sm md:p-7"
      >
        {/* Address & Identity */}
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#17233B]">
            <MapPin className="h-4 w-4 text-[#F26722]" />
            Delivery Details
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#334155]">Full name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155]">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#D6D3CD] bg-white px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4">
            <label className="block text-xs font-semibold text-[#334155]">Delivery address</label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / Flat, Street, Landmark"
              className="mt-1.5 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
            />
          </div>
        </div>

        {/* Dietary Preference Cards */}
        <div className="border-t border-[#F5EFE6] pt-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#17233B]">
            <ShieldCheck className="h-4 w-4 text-[#13866B]" />
            Dietary Preference
          </h2>
          <p className="mt-1 text-xs text-[#687386]">
            Enforced strictly on every cart addition and order confirmation.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {DIETS.map((opt) => {
              const active = diet === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDiet(opt.value)}
                  className={`relative rounded-2xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-[#13866B] bg-[#EAF7F3] shadow-sm'
                      : 'border-[#EAE5DE] bg-white hover:border-[#CBD5E1]'
                  }`}
                >
                  {active && (
                    <Check className="absolute right-3 top-3 h-3.5 w-3.5 text-[#13866B]" />
                  )}
                  <span className="block text-sm font-bold text-[#17233B]">{opt.label}</span>
                  <span className="mt-0.5 block text-[11px] text-[#687386]">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Allergen Blocking */}
        <div className="border-t border-[#F5EFE6] pt-6">
          <h2 className="text-sm font-bold text-[#17233B]">Blocked Allergens</h2>
          <p className="mt-1 text-xs text-[#687386]">
            Select allergens that Twiggy Genie must always block from your cart.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {ALLERGENS.map((opt) => {
              const active = allergens.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleAllergen(opt.value)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-all ${
                    active
                      ? 'border-[#F26722] bg-[#FFE7D5] text-[#D95514] shadow-sm'
                      : 'border-[#EAE5DE] bg-[#FFF9F2] text-[#687386] hover:border-[#CBD5E1]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Budget & Memory Toggle */}
        <div className="grid gap-6 border-t border-[#F5EFE6] pt-6 sm:grid-cols-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#17233B]">
              <Wallet className="h-4 w-4 text-[#F26722]" />
              Default Meal Budget
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {BUDGET_PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setDefaultBudget(amt)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-bold tabular-nums transition-all ${
                    defaultBudget === amt
                      ? 'border-[#17233B] bg-[#17233B] text-white'
                      : 'border-[#EAE5DE] bg-[#FFF9F2] text-[#334155] hover:border-[#CBD5E1]'
                  }`}
                >
                  ₹{amt}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={50}
              max={50000}
              value={defaultBudget}
              onChange={(e) => setDefaultBudget(Number(e.target.value))}
              className="mt-2.5 w-36 rounded-xl border border-[#D6D3CD] px-3.5 py-2 text-sm font-semibold tabular-nums focus:border-[#F26722] focus:outline-none"
              aria-label="Custom meal budget"
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-2xl border border-[#EAE5DE] bg-[#FFF9F2] p-4">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#17233B]">
                <Sparkles className="h-4 w-4 text-[#13866B]" />
                Preference Memory
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#687386]">
                Remember past orders to surface quick favorites and personalized suggestions.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={memoryEnabled}
              onClick={() => setMemoryEnabled((v) => !v)}
              className={`relative mt-1 inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                memoryEnabled ? 'bg-[#13866B]' : 'bg-[#CBD5E1]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  memoryEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex justify-end border-t border-[#F5EFE6] pt-5">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#F26722] px-6 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#D95514] active:scale-[0.98] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save preferences
          </button>
        </div>
      </form>
    </div>
  );
};
