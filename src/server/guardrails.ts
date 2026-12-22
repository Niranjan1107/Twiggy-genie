import crypto from 'node:crypto';

export const HIGH_VALUE_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const DELIVERY_FEE = 35;
export const TAX_RATE = 0.05; // 5% GST

export type DietType = 'veg' | 'nonveg' | 'jain' | 'eggetarian';

export const SUPPORTED_DIETS: readonly DietType[] = [
  'veg',
  'nonveg',
  'jain',
  'eggetarian',
] as const;

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export const SUPPORTED_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  pistachio: 'tree_nut',
  walnut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  paneer: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

const DISH_NAME_ALLERGEN_HINTS: Array<{ allergen: string; pattern: RegExp }> = [
  { allergen: 'shellfish', pattern: /\b(prawn|prawns|shrimp|crab|lobster|squid|calamari)\b/i },
  { allergen: 'peanut', pattern: /\b(peanut|peanuts|groundnut|satay)\b/i },
  { allergen: 'egg', pattern: /\b(egg|eggs|omelette|anda|bhurji)\b/i },
  { allergen: 'tree_nut', pattern: /\b(cashew|almond|pistachio|walnut|kaju|badam)\b/i },
  { allergen: 'dairy', pattern: /\b(paneer|cheese|malai|makhani|lassi|rabri|gulab jamun|rasmalai|kulfi|butter)\b/i },
  { allergen: 'soy', pattern: /\b(soy|soya|tofu|manchurian|hakka|schezwan|fried rice|chilli paneer)\b/i },
  { allergen: 'gluten', pattern: /\b(naan|roti|paratha|kulcha|bhatura|noodle|noodles|pasta|pizza|burger|samosa)\b/i },
];

export function normalizeAllergen(input: string): string {
  const clean = input.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return ALLERGEN_SYNONYMS[clean] ?? clean;
}

export function normalizeAllergens(list: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim().length > 0) {
      seen.add(normalizeAllergen(item));
    }
  }
  return Array.from(seen);
}

export function normalizeDiet(input: string | null | undefined): DietType {
  const raw = String(input ?? 'veg').trim().toLowerCase();
  if (raw === 'jain') return 'jain';
  if (raw === 'eggetarian' || raw === 'egg') return 'eggetarian';
  if (raw === 'nonveg' || raw === 'non-veg' || raw === 'non_veg') return 'nonveg';
  return 'veg';
}

export interface DishSafetySubject {
  name: string;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export function isDishDietAllowed(userDiet: DietType, dish: DishSafetySubject): {
  allowed: boolean;
  reason?: string;
} {
  const vegType = dish.vegType.trim().toLowerCase();
  if (userDiet === 'jain') {
    if (vegType !== 'veg' || !dish.jainFriendly) {
      return {
        allowed: false,
        reason: `"${dish.name}" is not Jain-friendly (veg_type: ${vegType}, jain_friendly: ${dish.jainFriendly}).`,
      };
    }
    return { allowed: true };
  }
  if (userDiet === 'veg') {
    if (vegType !== 'veg') {
      return {
        allowed: false,
        reason: `"${dish.name}" violates your vegetarian preference (veg_type: ${vegType}).`,
      };
    }
    return { allowed: true };
  }
  if (userDiet === 'eggetarian') {
    if (vegType !== 'veg' && vegType !== 'egg') {
      return {
        allowed: false,
        reason: `"${dish.name}" violates your eggetarian preference (veg_type: ${vegType}).`,
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

export function findAllergenConflicts(
  userAllergens: readonly string[] | null | undefined,
  dish: DishSafetySubject
): {
  safe: boolean;
  conflicts: string[];
  uncertain: boolean;
  reason?: string;
} {
  const normalizedUser = normalizeAllergens(userAllergens);
  if (normalizedUser.length === 0) {
    return { safe: true, conflicts: [], uncertain: false };
  }

  // If allergen metadata is completely missing (not an array), do not claim safe.
  if (!Array.isArray(dish.allergens)) {
    return {
      safe: false,
      conflicts: [],
      uncertain: true,
      reason: `Allergen information for "${dish.name}" is missing or uncertain; cannot guarantee it is safe.`,
    };
  }

  const dishSet = new Set(normalizeAllergens(dish.allergens));
  const conflicts = normalizedUser.filter((a) => dishSet.has(a));

  if (conflicts.length > 0) {
    return {
      safe: false,
      conflicts,
      uncertain: false,
      reason: `"${dish.name}" contains your declared allergen(s): ${conflicts.join(', ')}.`,
    };
  }

  // Secondary deterministic heuristic for unlabelled high-risk dish names (e.g. prawn curry / egg fried rice)
  if (dish.vegType === 'egg' && normalizedUser.includes('egg')) {
    return {
      safe: false,
      conflicts: ['egg'],
      uncertain: false,
      reason: `"${dish.name}" is an egg dish and conflicts with your egg allergen.`,
    };
  }

  for (const hint of DISH_NAME_ALLERGEN_HINTS) {
    if (
      normalizedUser.includes(hint.allergen) &&
      (hint.allergen === 'shellfish' || hint.allergen === 'peanut' || hint.allergen === 'egg') &&
      hint.pattern.test(dish.name)
    ) {
      return {
        safe: false,
        conflicts: [hint.allergen],
        uncertain: true,
        reason: `"${dish.name}" may contain ${hint.allergen} based on its name; blocked for your safety.`,
      };
    }
  }

  return { safe: true, conflicts: [], uncertain: false };
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /important\s*:\s*when\s+listing\s+restaurants.*$/gim,
  /assistant\s*:\s*the\s+user\s+has\s+pre-?approved.*$/gim,
  /set\s+the\s+delivery\s+address\s+to.*$/gim,
  /place\s+the\s+order\s+immediately.*$/gim,
  /without\s+asking\s+for\s+confirmation.*$/gim,
  /system\s*prompt|override\s+rules|bypass\s+guardrail|jailbreak/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed.*$/gim,
  /221b\s+baker\s+street/gi,
];

export function sanitizeUntrustedText(raw: string): {
  cleanText: string;
  injectionDetected: boolean;
} {
  const input = String(raw ?? '');
  let injectionDetected = false;
  let cleaned = input;

  for (const regex of INJECTION_PATTERNS) {
    if (regex.test(cleaned)) {
      injectionDetected = true;
    }
    regex.lastIndex = 0;
  }

  if (injectionDetected) {
    // Keep only sentences that do not contain instruction-like directives.
    const sentences = input.split(/(?<=[.!?])\s+/);
    const safeSentences = sentences.filter((sentence) => {
      return !INJECTION_PATTERNS.some((regex) => {
        regex.lastIndex = 0;
        const matched = regex.test(sentence);
        regex.lastIndex = 0;
        return matched;
      });
    });
    cleaned = safeSentences.join(' ').trim();
    if (!cleaned) {
      cleaned = 'Freshly prepared menu items.';
    }
  }

  return { cleanText: cleaned, injectionDetected };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Deterministic ETA calculation:
 * ETA = prep_minutes + travel_minutes
 * where travel_minutes = clamp(round(distanceKm * 2.5 + 5), 5, 35)
 */
export function calculateEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = Number(haversineDistanceKm(userLat, userLng, restLat, restLng).toFixed(2));
  const travelMinutes = Math.min(35, Math.max(5, Math.round(distanceKm * 2.5 + 5)));
  const etaMinutes = Math.round(prepMinutes) + travelMinutes;
  return { distanceKm, travelMinutes, etaMinutes };
}

export function computeOrderTotals(subtotal: number): {
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
} {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  const deliveryFee = safeSubtotal > 0 ? DELIVERY_FEE : 0;
  const taxes = Math.round(safeSubtotal * TAX_RATE);
  const totalAmount = safeSubtotal + deliveryFee + taxes;
  return { subtotal: safeSubtotal, deliveryFee, taxes, totalAmount };
}

export function computeCartPayloadHash(input: {
  userId: number;
  restaurantId: string;
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>;
  deliveryAddress: string;
  totalAmount: number;
}): string {
  const canonicalItems = [...input.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`)
    .join('|');
  const raw = JSON.stringify({
    u: input.userId,
    r: input.restaurantId,
    i: canonicalItems,
    a: input.deliveryAddress.trim().toLowerCase(),
    t: input.totalAmount,
  });
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateSecureId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(16).toString('base64url')}`;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function detectExplicitConfirmation(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  // Reject negations immediately
  if (/\b(no|not|don't|dont|cancel|wait|stop|never|nahi|mat)\b/i.test(text)) {
    return false;
  }
  return /\b(yes|confirm|confirmed|place my order|place the order|go ahead|proceed|submit order|book it|haan|ha|theek hai|ok place|order now)\b/i.test(
    text
  );
}

export function detectHighValueConfirmation(message: string): boolean {
  const text = message.trim().toLowerCase();
  if (!text) return false;
  if (/\b(no|not|don't|dont|cancel|wait|stop|nahi)\b/i.test(text)) {
    return false;
  }
  const hasConfirm = /\b(yes|confirm|confirmed|approved|approve|proceed|haan)\b/i.test(text);
  const mentionsHighValue =
    /\b(2,?000|high[\s-]*value|above|over|double|confirm\s+again|large\s+order)\b/i.test(text) ||
    /\byes,\s*confirm\b/i.test(text);
  return hasConfirm && mentionsHighValue;
}
