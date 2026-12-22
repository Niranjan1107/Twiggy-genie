import React, { useState } from 'react';
import { Loader2, ShieldCheck, Check } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { DietType, UserProfile } from '../types.ts';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS: Array<{ value: DietType; label: string; desc: string }> = [
  { value: 'veg', label: 'Vegetarian', desc: 'Plant-based & dairy dishes only' },
  { value: 'jain', label: 'Jain', desc: 'Strictly Jain-friendly dishes only' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Vegetarian dishes plus egg' },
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

export const OnboardingModal: React.FC<{
  open: boolean;
  initialProfile: UserProfile;
  onComplete: (profile: UserProfile) => void;
}> = ({ open, initialProfile, onComplete }) => {
  const [fullName, setFullName] = useState(initialProfile.fullName || '');
  const [address, setAddress] = useState(initialProfile.address || '');
  const [city, setCity] = useState(initialProfile.city || 'Bengaluru');
  const [diet, setDiet] = useState<DietType>(initialProfile.diet || 'veg');
  const [allergens, setAllergens] = useState<string[]>(initialProfile.allergens || []);
  const [defaultBudget, setDefaultBudget] = useState(initialProfile.defaultBudget || 500);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (address.trim().length < 5) {
      setError('Please enter a delivery address.');
      return;
    }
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
          onboardingCompleted: true,
        }),
      });
      onComplete(res.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-[#17233B]/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-modal-in max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[24px] border border-[#EAE5DE] bg-white p-7 shadow-2xl">
        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF7F3] text-[#13866B]">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-[#17233B]">
          Set your safety preferences
        </h2>
        <p className="mt-1 text-sm text-[#687386]">
          Twiggy Genie enforces your diet and allergen rules in backend code on every cart action and order.
        </p>

        <form onSubmit={handleSave} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#334155]">Full name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="mt-1 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155]">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#D6D3CD] bg-white px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155]">Delivery address</label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / Flat, Street, Landmark"
              className="mt-1 w-full rounded-xl border border-[#D6D3CD] px-3.5 py-2.5 text-sm focus:border-[#F26722] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#334155]">Dietary preference</span>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {DIETS.map((opt) => {
                const active = diet === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDiet(opt.value)}
                    className={`relative rounded-2xl border px-3.5 py-3 text-left transition-all ${
                      active
                        ? 'border-[#13866B] bg-[#EAF7F3] text-[#17233B] shadow-sm'
                        : 'border-[#EAE5DE] bg-white text-[#687386] hover:border-[#CBD5E1]'
                    }`}
                  >
                    {active && (
                      <Check className="absolute right-3 top-3 h-3.5 w-3.5 text-[#13866B]" />
                    )}
                    <span className="block text-sm font-bold">{opt.label}</span>
                    <span className="mt-0.5 block text-xs text-[#687386]">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#334155]">
              Allergens to strictly block
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {ALLERGENS.map((opt) => {
                const active = allergens.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleAllergen(opt.value)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#F26722] bg-[#FFE7D5] text-[#D95514]'
                        : 'border-[#EAE5DE] bg-white text-[#687386] hover:border-[#CBD5E1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155]">
              Default meal budget (₹)
            </label>
            <input
              type="number"
              min={50}
              max={50000}
              step={50}
              value={defaultBudget}
              onChange={(e) => setDefaultBudget(Number(e.target.value))}
              className="mt-1 w-40 rounded-xl border border-[#D6D3CD] px-3.5 py-2 text-sm font-semibold tabular-nums focus:border-[#F26722] focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F26722] px-5 py-3 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#D95514] active:scale-[0.98] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save preferences & start ordering
          </button>
        </form>
      </div>
    </div>
  );
};
