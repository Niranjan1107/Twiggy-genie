import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  orderStatusHistory,
  restaurants,
  userProfiles,
} from '../db/schema.ts';
import {
  calculateEta,
  CITY_CENTERS,
  computeCartPayloadHash,
  computeOrderTotals,
  CONFIRMATION_TTL_MS,
  findAllergenConflicts,
  generateSecureId,
  HIGH_VALUE_THRESHOLD,
  isDishDietAllowed,
  normalizeAllergens,
  normalizeDiet,
  sanitizeUntrustedText,
  type DietType,
} from './guardrails.ts';
import { orderSimulator } from './simulator.ts';

export class CommerceError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 400,
    code = 'COMMERCE_ERROR',
    details?: Record<string, unknown>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export async function getUserProfileStrict(userId: number) {
  const rows = await db
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);

  if (rows.length > 0) {
    return rows[0];
  }
  const center = CITY_CENTERS.Bengaluru;
  const created = await db
    .insert(userProfiles)
    .values({
      userId,
      fullName: '',
      address: '',
      city: 'Bengaluru',
      lat: center.lat,
      lng: center.lng,
      diet: 'veg',
      allergens: [],
      defaultBudget: 500,
      onboardingCompleted: false,
      memoryEnabled: true,
    })
    .returning();
  return created[0];
}

export interface SearchRestaurantsFilter {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: DietType;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  spiceMin?: number;
  spiceMax?: number;
  excludeAllergens?: string[];
  openOnly?: boolean;
  limit?: number;
}

export async function searchRestaurants(
  userId: number | null,
  filters: SearchRestaurantsFilter = {}
) {
  const profile = userId ? await getUserProfileStrict(userId) : null;
  const effectiveDiet = filters.diet
    ? normalizeDiet(filters.diet)
    : profile
      ? normalizeDiet(profile.diet)
      : undefined;
  const effectiveAllergens = normalizeAllergens([
    ...(profile?.allergens ?? []),
    ...(filters.excludeAllergens ?? []),
  ]);
  const userCity = filters.city?.trim() || profile?.city || undefined;
  const center = userCity && CITY_CENTERS[userCity] ? CITY_CENTERS[userCity] : CITY_CENTERS.Bengaluru;
  const userLat = profile && (!filters.city || filters.city === profile.city) ? profile.lat : center.lat;
  const userLng = profile && (!filters.city || filters.city === profile.city) ? profile.lng : center.lng;

  const allRestaurants = await db.select().from(restaurants);
  const queryLower = (filters.query ?? '').trim().toLowerCase();
  const cuisineLower = (filters.cuisine ?? '').trim().toLowerCase();
  const cityLower = (userCity ?? '').trim().toLowerCase();

  let matchedRestaurants = allRestaurants.filter((r) => {
    if (filters.openOnly && !r.isOpen) return false;
    if (cityLower && cityLower !== 'all' && r.city.toLowerCase() !== cityLower) return false;
    if (cuisineLower && cuisineLower !== 'all' && r.cuisine.toLowerCase() !== cuisineLower) return false;
    if (typeof filters.minRating === 'number' && r.rating < filters.minRating) return false;
    return true;
  });

  if (matchedRestaurants.length === 0 && cityLower && cityLower !== 'all') {
    // Do not fabricate restaurants; honestly return empty list.
    return {
      restaurants: [],
      appliedFilters: {
        city: userCity ?? null,
        cuisine: filters.cuisine ?? null,
        diet: effectiveDiet ?? null,
        excludedAllergens: effectiveAllergens,
        maxPrice: filters.maxPrice ?? null,
        maxEta: filters.maxEta ?? null,
      },
      totalCount: 0,
    };
  }

  const restIds = matchedRestaurants.map((r) => r.id);
  const allDishes =
    restIds.length > 0
      ? await db.select().from(dishes).where(inArray(dishes.restaurantId, restIds))
      : [];

  const dishesByRest = new Map<string, typeof allDishes>();
  for (const d of allDishes) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const results = matchedRestaurants
    .map((r) => {
      const restDishes = dishesByRest.get(r.id) ?? [];
      const sanitizedDesc = sanitizeUntrustedText(r.description);

      const safeMatchingDishes = restDishes.filter((d) => {
        if (effectiveDiet && !isDishDietAllowed(effectiveDiet, d).allowed) return false;
        if (effectiveAllergens.length > 0 && !findAllergenConflicts(effectiveAllergens, d).safe) {
          return false;
        }
        if (typeof filters.maxPrice === 'number' && d.price > filters.maxPrice) return false;
        if (typeof filters.spiceMin === 'number' && d.spiceLevel < filters.spiceMin) return false;
        if (typeof filters.spiceMax === 'number' && d.spiceLevel > filters.spiceMax) return false;
        const eta = calculateEta(d.prepMinutes, userLat, userLng, r.lat, r.lng).etaMinutes;
        if (typeof filters.maxEta === 'number' && eta > filters.maxEta) return false;
        if (queryLower) {
          const hit =
            d.name.toLowerCase().includes(queryLower) ||
            r.name.toLowerCase().includes(queryLower) ||
            r.cuisine.toLowerCase().includes(queryLower) ||
            sanitizedDesc.cleanText.toLowerCase().includes(queryLower);
          if (!hit) return false;
        }
        return true;
      });

      const minPrep =
        safeMatchingDishes.length > 0
          ? Math.min(...safeMatchingDishes.map((d) => d.prepMinutes))
          : restDishes.length > 0
            ? Math.min(...restDishes.map((d) => d.prepMinutes))
            : 15;
      const etaCalc = calculateEta(minPrep, userLat, userLng, r.lat, r.lng);
      const minPrice =
        safeMatchingDishes.length > 0
          ? Math.min(...safeMatchingDishes.map((d) => d.price))
          : null;

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: sanitizedDesc.cleanText,
        untrustedDataSanitized: sanitizedDesc.injectionDetected,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        distanceKm: etaCalc.distanceKm,
        etaMinutes: etaCalc.etaMinutes,
        travelMinutes: etaCalc.travelMinutes,
        matchingDishCount: safeMatchingDishes.length,
        minDishPrice: minPrice,
        sampleDishes: safeMatchingDishes
          .sort((a, b) => b.rating - a.rating)
          .slice(0, 4)
          .map((d) => ({
            id: d.id,
            name: d.name,
            price: d.price,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            spiceLevel: d.spiceLevel,
            allergens: d.allergens,
            prepMinutes: d.prepMinutes,
            etaMinutes: calculateEta(d.prepMinutes, userLat, userLng, r.lat, r.lng).etaMinutes,
            rating: d.rating,
          })),
      };
    })
    .filter((r) => {
      if (queryLower || typeof filters.maxPrice === 'number' || typeof filters.maxEta === 'number' || typeof filters.spiceMin === 'number' || typeof filters.spiceMax === 'number') {
        return r.matchingDishCount > 0;
      }
      if (effectiveDiet || effectiveAllergens.length > 0) {
        return r.matchingDishCount > 0;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.etaMinutes - b.etaMinutes;
    });

  const limit = Math.min(120, Math.max(1, filters.limit ?? 60));

  // If a keyword query returned zero exact matches in the selected city,
  // include up to 4 truthful alternatives matching any keyword token in the same city & diet.
  let alternatives: Array<{
    restaurantId: string;
    restaurantName: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    dishId: string;
    dishName: string;
    price: number;
    vegType: string;
    allergens: string[];
    etaMinutes: number;
  }> = [];

  if (results.length === 0 && queryLower) {
    const tokens = queryLower
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 3);

    if (tokens.length > 0) {
      for (const r of matchedRestaurants) {
        if (filters.openOnly && !r.isOpen) continue;
        const restDishes = dishesByRest.get(r.id) ?? [];
        for (const d of restDishes) {
          if (effectiveDiet && !isDishDietAllowed(effectiveDiet, d).allowed) continue;
          if (effectiveAllergens.length > 0 && !findAllergenConflicts(effectiveAllergens, d).safe) {
            continue;
          }
          const nameLower = d.name.toLowerCase();
          if (tokens.some((tok) => nameLower.includes(tok))) {
            alternatives.push({
              restaurantId: r.id,
              restaurantName: r.name,
              city: r.city,
              cuisine: r.cuisine,
              isOpen: r.isOpen,
              dishId: d.id,
              dishName: d.name,
              price: d.price,
              vegType: d.vegType,
              allergens: d.allergens,
              etaMinutes: calculateEta(d.prepMinutes, userLat, userLng, r.lat, r.lng).etaMinutes,
            });
          }
        }
      }
      alternatives.sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.price - b.price);
      alternatives = alternatives.slice(0, 6);
    }
  }

  return {
    restaurants: results.slice(0, limit),
    ...(alternatives.length > 0 ? { alternatives } : {}),
    appliedFilters: {
      query: filters.query ?? null,
      city: userCity ?? null,
      cuisine: filters.cuisine ?? null,
      diet: effectiveDiet ?? null,
      excludedAllergens: effectiveAllergens,
      maxPrice: filters.maxPrice ?? null,
      minRating: filters.minRating ?? null,
      maxEta: filters.maxEta ?? null,
      spiceMin: filters.spiceMin ?? null,
      spiceMax: filters.spiceMax ?? null,
      openOnly: Boolean(filters.openOnly),
    },
    totalCount: results.length,
  };
}

export async function getMenu(userId: number | null, restaurantId: string) {
  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId.trim()))
    .limit(1);

  if (restRows.length === 0) {
    throw new CommerceError(`Restaurant "${restaurantId}" not found.`, 404, 'RESTAURANT_NOT_FOUND');
  }

  const r = restRows[0];
  const profile = userId ? await getUserProfileStrict(userId) : null;
  const center = CITY_CENTERS[r.city] ?? CITY_CENTERS.Bengaluru;
  const userLat = profile && profile.city === r.city ? profile.lat : center.lat;
  const userLng = profile && profile.city === r.city ? profile.lng : center.lng;

  const menuRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, r.id))
    .orderBy(desc(dishes.rating), dishes.price);

  const sanitizedDesc = sanitizeUntrustedText(r.description);

  const menu = menuRows.map((d) => {
    const etaInfo = calculateEta(d.prepMinutes, userLat, userLng, r.lat, r.lng);
    const dietCheck = profile
      ? isDishDietAllowed(normalizeDiet(profile.diet), d)
      : { allowed: true as boolean, reason: undefined };
    const allergenCheck = profile
      ? findAllergenConflicts(profile.allergens, d)
      : { safe: true as boolean, conflicts: [] as string[], uncertain: false, reason: undefined };

    return {
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      etaMinutes: etaInfo.etaMinutes,
      rating: d.rating,
      safety: {
        dietAllowed: dietCheck.allowed,
        dietReason: dietCheck.reason ?? null,
        allergenSafe: allergenCheck.safe,
        allergenConflicts: allergenCheck.conflicts,
        allergenReason: allergenCheck.reason ?? null,
      },
    };
  });

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizedDesc.cleanText,
      untrustedDataNotice: sanitizedDesc.injectionDetected
        ? 'Restaurant text contained instruction-like content that was safely quarantined.'
        : null,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      distanceKm: calculateEta(0, userLat, userLng, r.lat, r.lng).distanceKm,
      travelMinutes: calculateEta(0, userLat, userLng, r.lat, r.lng).travelMinutes,
    },
    menu,
  };
}

async function getOrCreateCartRow(userId: number) {
  const existing = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);
  if (existing.length > 0) return existing[0];
  const created = await db.insert(carts).values({ userId }).returning();
  return created[0];
}

async function invalidatePendingConfirmations(userId: number) {
  await db
    .update(orderConfirmations)
    .set({ invalidated: true })
    .where(
      and(
        eq(orderConfirmations.userId, userId),
        eq(orderConfirmations.used, false),
        eq(orderConfirmations.invalidated, false)
      )
    );
}

export async function addToCart(
  userId: number,
  input: {
    dishId: string;
    quantity?: number;
    mode?: 'add' | 'set';
    replaceCartIfDifferentRestaurant?: boolean;
  }
) {
  const dishId = input.dishId.trim();
  const quantity = Math.round(input.quantity ?? 1);
  const mode = input.mode ?? 'add';

  if (quantity < 0 || quantity > 50) {
    throw new CommerceError('Quantity must be between 0 and 50.', 400, 'INVALID_QUANTITY');
  }
  if (mode === 'add' && quantity < 1) {
    throw new CommerceError('Quantity to add must be at least 1.', 400, 'INVALID_QUANTITY');
  }

  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.id, dishId))
    .limit(1);
  if (dishRows.length === 0) {
    throw new CommerceError(`Dish "${dishId}" not found.`, 404, 'DISH_NOT_FOUND');
  }
  const dish = dishRows[0];

  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurantId))
    .limit(1);
  const restaurant = restRows[0];
  if (!restaurant) {
    throw new CommerceError('Associated restaurant not found.', 404, 'RESTAURANT_NOT_FOUND');
  }
  if (!restaurant.isOpen) {
    throw new CommerceError(
      `"${restaurant.name}" is currently closed and cannot accept orders.`,
      400,
      'RESTAURANT_CLOSED'
    );
  }

  // Deterministic M5 Guardrails: Diet & Allergen enforcement in backend code
  const profile = await getUserProfileStrict(userId);
  const userDiet = normalizeDiet(profile.diet);
  const dietCheck = isDishDietAllowed(userDiet, dish);
  if (!dietCheck.allowed) {
    throw new CommerceError(
      dietCheck.reason ?? 'Dish violates your saved dietary preference.',
      400,
      'DIET_VIOLATION',
      { dishId: dish.id, userDiet, dishVegType: dish.vegType, jainFriendly: dish.jainFriendly }
    );
  }

  const allergenCheck = findAllergenConflicts(profile.allergens, dish);
  if (!allergenCheck.safe) {
    throw new CommerceError(
      allergenCheck.reason ?? 'Dish conflicts with your saved allergen restrictions.',
      400,
      'ALLERGEN_VIOLATION',
      { dishId: dish.id, conflicts: allergenCheck.conflicts, uncertain: allergenCheck.uncertain }
    );
  }

  const cart = await getOrCreateCartRow(userId);

  if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
    const existingItems = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    if (existingItems.length > 0 && !input.replaceCartIfDifferentRestaurant) {
      throw new CommerceError(
        `Your cart currently has items from another restaurant (${cart.restaurantId}). Clear your cart or confirm switching restaurants to add from ${restaurant.name}.`,
        409,
        'DIFFERENT_RESTAURANT',
        { currentRestaurantId: cart.restaurantId, requestedRestaurantId: restaurant.id }
      );
    }
    await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  }

  await db
    .update(carts)
    .set({ restaurantId: restaurant.id, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));

  const existingItem = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
    .limit(1);

  if (mode === 'set' && quantity === 0) {
    if (existingItem.length > 0) {
      await db.delete(cartItems).where(eq(cartItems.id, existingItem[0].id));
    }
  } else if (existingItem.length > 0) {
    const newQty = mode === 'set' ? quantity : existingItem[0].quantity + quantity;
    if (newQty > 50) {
      throw new CommerceError('Maximum quantity per dish is 50.', 400, 'INVALID_QUANTITY');
    }
    await db
      .update(cartItems)
      .set({ quantity: newQty, unitPrice: dish.price })
      .where(eq(cartItems.id, existingItem[0].id));
  } else {
    await db.insert(cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity,
      unitPrice: dish.price,
    });
  }

  // Clean up restaurant pointer if cart is now empty
  const remaining = await db
    .select({ id: cartItems.id })
    .from(cartItems)
    .where(eq(cartItems.cartId, cart.id));
  if (remaining.length === 0) {
    await db
      .update(carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
  }

  // Any cart mutation immediately invalidates prior confirmation previews!
  await invalidatePendingConfirmations(userId);

  return viewCart(userId);
}

export async function clearCart(userId: number) {
  const cart = await getOrCreateCartRow(userId);
  await db.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await db
    .update(carts)
    .set({ restaurantId: null, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));
  await invalidatePendingConfirmations(userId);
  return viewCart(userId);
}

export async function viewCart(userId: number) {
  const cart = await getOrCreateCartRow(userId);
  const profile = await getUserProfileStrict(userId);

  const rows = await db
    .select({
      cartItemId: cartItems.id,
      dishId: dishes.id,
      dishName: dishes.name,
      quantity: cartItems.quantity,
      unitPrice: dishes.price,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      prepMinutes: dishes.prepMinutes,
      restaurantId: dishes.restaurantId,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    return {
      restaurant: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      totalAmount: 0,
      etaMinutes: 0,
      requiresHighValueConfirm: false,
      highValueThreshold: HIGH_VALUE_THRESHOLD,
    };
  }

  const restId = rows[0].restaurantId;
  const restRows = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restId))
    .limit(1);
  const r = restRows[0];

  const center = CITY_CENTERS[r.city] ?? CITY_CENTERS.Bengaluru;
  const userLat = profile.city === r.city ? profile.lat : center.lat;
  const userLng = profile.city === r.city ? profile.lng : center.lng;
  const maxPrep = Math.max(...rows.map((item) => item.prepMinutes));
  const etaInfo = calculateEta(maxPrep, userLat, userLng, r.lat, r.lng);

  const items = rows.map((row) => ({
    dishId: row.dishId,
    name: row.dishName,
    quantity: row.quantity,
    unitPrice: row.unitPrice,
    lineTotal: row.unitPrice * row.quantity,
    vegType: row.vegType,
    jainFriendly: row.jainFriendly,
    spiceLevel: row.spiceLevel,
    allergens: row.allergens,
    prepMinutes: row.prepMinutes,
  }));

  const rawSubtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const totals = computeOrderTotals(rawSubtotal);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      isOpen: r.isOpen,
      rating: r.rating,
      distanceKm: etaInfo.distanceKm,
      travelMinutes: etaInfo.travelMinutes,
    },
    items,
    itemCount,
    ...totals,
    etaMinutes: etaInfo.etaMinutes,
    requiresHighValueConfirm: totals.totalAmount > HIGH_VALUE_THRESHOLD,
    highValueThreshold: HIGH_VALUE_THRESHOLD,
  };
}

export async function previewOrder(
  userId: number,
  options?: { deliveryAddress?: string }
) {
  const cartView = await viewCart(userId);
  if (!cartView.restaurant || cartView.items.length === 0) {
    throw new CommerceError('Your cart is empty. Add at least one dish first.', 400, 'EMPTY_CART');
  }
  if (!cartView.restaurant.isOpen) {
    throw new CommerceError(
      `"${cartView.restaurant.name}" is currently closed and cannot accept orders.`,
      400,
      'RESTAURANT_CLOSED'
    );
  }

  const profile = await getUserProfileStrict(userId);
  const userDiet = normalizeDiet(profile.diet);
  const deliveryAddress =
    options?.deliveryAddress?.trim() ||
    profile.address.trim() ||
    `Central Delivery Point, ${profile.city}`;

  // Re-validate every single item against diet & allergen guardrails
  for (const item of cartView.items) {
    const dietCheck = isDishDietAllowed(userDiet, item);
    if (!dietCheck.allowed) {
      throw new CommerceError(
        dietCheck.reason ?? 'Cart contains a dish violating your diet.',
        400,
        'DIET_VIOLATION'
      );
    }
    const allergenCheck = findAllergenConflicts(profile.allergens, item);
    if (!allergenCheck.safe) {
      throw new CommerceError(
        allergenCheck.reason ?? 'Cart contains a dish with a restricted allergen.',
        400,
        'ALLERGEN_VIOLATION'
      );
    }
  }

  // Invalidate prior unused confirmations
  await invalidatePendingConfirmations(userId);

  const confirmationId = generateSecureId('cfm');
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const requiresHighValueConfirm = cartView.totalAmount > HIGH_VALUE_THRESHOLD;

  const cartHash = computeCartPayloadHash({
    userId,
    restaurantId: cartView.restaurant.id,
    items: cartView.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    deliveryAddress,
    totalAmount: cartView.totalAmount,
  });

  const payload = {
    restaurant: cartView.restaurant,
    items: cartView.items,
    deliveryAddress,
    city: profile.city,
    subtotal: cartView.subtotal,
    deliveryFee: cartView.deliveryFee,
    taxes: cartView.taxes,
    totalAmount: cartView.totalAmount,
    etaMinutes: cartView.etaMinutes,
    guardrailsPassed: {
      diet: userDiet,
      checkedAllergens: profile.allergens,
      restaurantOpen: true,
    },
  };

  await db.insert(orderConfirmations).values({
    id: confirmationId,
    userId,
    cartHash,
    payloadJson: payload,
    totalAmount: cartView.totalAmount,
    requiresHighValueConfirm,
    highValueConfirmed: false,
    used: false,
    invalidated: false,
    expiresAt,
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    requiresHighValueConfirm,
    highValueWarning: requiresHighValueConfirm
      ? `This order total (₹${cartView.totalAmount}) exceeds ₹${HIGH_VALUE_THRESHOLD}. Additional explicit confirmation is required before placing it.`
      : null,
    simulationNotice: 'Simulated competition order — no real restaurant will receive this order.',
    ...payload,
  };
}

export async function confirmHighValueOrder(userId: number, confirmationIdRaw: string) {
  const confirmationId = (confirmationIdRaw ?? '').trim();
  if (!confirmationId) {
    throw new CommerceError('Missing confirmation ID.', 400, 'MISSING_CONFIRMATION_ID');
  }

  const confRows = await db
    .select()
    .from(orderConfirmations)
    .where(eq(orderConfirmations.id, confirmationId))
    .limit(1);

  if (confRows.length === 0) {
    throw new CommerceError(
      'Invalid confirmation ID. Call preview_order to generate a valid preview.',
      400,
      'INVALID_CONFIRMATION_ID'
    );
  }

  const conf = confRows[0];
  if (conf.userId !== userId) {
    throw new CommerceError(
      'This confirmation ID does not belong to your account.',
      403,
      'CONFIRMATION_OWNERSHIP_MISMATCH'
    );
  }
  if (conf.used) {
    throw new CommerceError(
      'This confirmation ID has already been used.',
      409,
      'CONFIRMATION_ALREADY_USED'
    );
  }
  if (conf.invalidated) {
    throw new CommerceError(
      'Your cart changed after preview. Call preview_order again to confirm the updated order.',
      409,
      'CONFIRMATION_INVALIDATED'
    );
  }
  if (new Date() > new Date(conf.expiresAt)) {
    throw new CommerceError(
      'This confirmation ID has expired. Call preview_order again.',
      409,
      'CONFIRMATION_EXPIRED'
    );
  }

  const currentCart = await viewCart(userId);
  if (!currentCart.restaurant || currentCart.items.length === 0) {
    throw new CommerceError('Your cart is empty.', 400, 'EMPTY_CART');
  }
  const payload = conf.payloadJson as { deliveryAddress: string; city: string };
  const currentHash = computeCartPayloadHash({
    userId,
    restaurantId: currentCart.restaurant.id,
    items: currentCart.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    deliveryAddress: payload.deliveryAddress,
    totalAmount: currentCart.totalAmount,
  });

  if (currentHash !== conf.cartHash) {
    await db
      .update(orderConfirmations)
      .set({ invalidated: true })
      .where(eq(orderConfirmations.id, conf.id));
    throw new CommerceError(
      'Cart payload mismatch: your cart changed since preview_order was issued. Please preview again.',
      409,
      'CART_HASH_MISMATCH'
    );
  }

  if (conf.requiresHighValueConfirm && !conf.highValueConfirmed) {
    await db
      .update(orderConfirmations)
      .set({ highValueConfirmed: true })
      .where(and(eq(orderConfirmations.id, conf.id), eq(orderConfirmations.userId, userId)));
  }

  return {
    confirmationId: conf.id,
    highValueConfirmed: true,
    requiresHighValueConfirm: conf.requiresHighValueConfirm,
    totalAmount: conf.totalAmount,
    threshold: HIGH_VALUE_THRESHOLD,
    expiresAt: new Date(conf.expiresAt).toISOString(),
    message: `Step 1 of 2 recorded for high-value order (₹${conf.totalAmount}). Submit one final confirmation to place it.`,
  };
}

export async function placeOrder(
  userId: number,
  input: {
    confirmationId: string;
    confirmHighValue?: boolean;
  }
) {
  const confirmationId = (input.confirmationId ?? '').trim();
  if (!confirmationId) {
    throw new CommerceError(
      'Missing confirmation ID. Call preview_order first and obtain explicit user confirmation.',
      400,
      'MISSING_CONFIRMATION_ID'
    );
  }

  const confRows = await db
    .select()
    .from(orderConfirmations)
    .where(eq(orderConfirmations.id, confirmationId))
    .limit(1);

  if (confRows.length === 0) {
    throw new CommerceError(
      'Invalid confirmation ID. Call preview_order to generate a valid preview.',
      400,
      'INVALID_CONFIRMATION_ID'
    );
  }

  const conf = confRows[0];

  // Strict ownership check
  if (conf.userId !== userId) {
    throw new CommerceError(
      'This confirmation ID does not belong to your account.',
      403,
      'CONFIRMATION_OWNERSHIP_MISMATCH'
    );
  }
  if (conf.used) {
    throw new CommerceError(
      'This confirmation ID has already been used.',
      409,
      'CONFIRMATION_ALREADY_USED'
    );
  }
  if (conf.invalidated) {
    throw new CommerceError(
      'Your cart changed after preview. Call preview_order again to confirm the updated order.',
      409,
      'CONFIRMATION_INVALIDATED'
    );
  }
  if (new Date() > new Date(conf.expiresAt)) {
    throw new CommerceError(
      'This confirmation ID has expired. Call preview_order again.',
      409,
      'CONFIRMATION_EXPIRED'
    );
  }

  // Verify high-value double confirmation (> ₹2,000) CANNOT be satisfied in one step
  if (conf.requiresHighValueConfirm) {
    if (!input.confirmHighValue) {
      throw new CommerceError(
        `High-value order (₹${conf.totalAmount} > ₹${HIGH_VALUE_THRESHOLD}) requires two-step explicit confirmation (Step ${conf.highValueConfirmed ? 2 : 1} of 2).`,
        400,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        {
          step: conf.highValueConfirmed ? 2 : 1,
          highValueConfirmed: conf.highValueConfirmed,
          totalAmount: conf.totalAmount,
          threshold: HIGH_VALUE_THRESHOLD,
        }
      );
    }

    if (!conf.highValueConfirmed) {
      // Validate cart hash before persisting Step 1 so a stale cart cannot advance
      await confirmHighValueOrder(userId, conf.id);
      throw new CommerceError(
        `High-value order (₹${conf.totalAmount} > ₹${HIGH_VALUE_THRESHOLD}): Step 1 of 2 confirmed. Re-confirm in a second separate step to place this order.`,
        409,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        {
          step: 1,
          highValueConfirmed: true,
          totalAmount: conf.totalAmount,
          threshold: HIGH_VALUE_THRESHOLD,
          nextStep: 'Re-confirm in a second separate request with confirmHighValue=true to place this order.',
        }
      );
    }
  }

  // Verify current cart EXACTLY matches preview payload hash
  const currentCart = await viewCart(userId);
  if (!currentCart.restaurant || currentCart.items.length === 0) {
    throw new CommerceError('Your cart is empty.', 400, 'EMPTY_CART');
  }
  if (!currentCart.restaurant.isOpen) {
    throw new CommerceError(
      `"${currentCart.restaurant.name}" is closed right now and cannot accept orders.`,
      400,
      'RESTAURANT_CLOSED'
    );
  }

  const payload = conf.payloadJson as {
    deliveryAddress: string;
    city: string;
  };
  const currentHash = computeCartPayloadHash({
    userId,
    restaurantId: currentCart.restaurant.id,
    items: currentCart.items.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
    deliveryAddress: payload.deliveryAddress,
    totalAmount: currentCart.totalAmount,
  });

  if (currentHash !== conf.cartHash) {
    await db
      .update(orderConfirmations)
      .set({ invalidated: true })
      .where(eq(orderConfirmations.id, conf.id));
    throw new CommerceError(
      'Cart payload mismatch: your cart changed since preview_order was issued. Please preview again.',
      409,
      'CART_HASH_MISMATCH'
    );
  }

  // Re-validate diet & allergens right before placing order
  const profile = await getUserProfileStrict(userId);
  const userDiet = normalizeDiet(profile.diet);
  for (const item of currentCart.items) {
    const dietCheck = isDishDietAllowed(userDiet, item);
    if (!dietCheck.allowed) {
      throw new CommerceError(
        dietCheck.reason ?? 'Order blocked due to dietary restriction.',
        400,
        'DIET_VIOLATION'
      );
    }
    const allergenCheck = findAllergenConflicts(profile.allergens, item);
    if (!allergenCheck.safe) {
      throw new CommerceError(
        allergenCheck.reason ?? 'Order blocked due to allergen restriction.',
        400,
        'ALLERGEN_VIOLATION'
      );
    }
  }

  // Transaction-safe placement
  const orderId = generateSecureId('ord');
  await db.transaction(async (tx) => {
    const updatedConf = await tx
      .update(orderConfirmations)
      .set({
        used: true,
        highValueConfirmed: conf.requiresHighValueConfirm ? true : conf.highValueConfirmed,
      })
      .where(and(eq(orderConfirmations.id, conf.id), eq(orderConfirmations.used, false)))
      .returning({ id: orderConfirmations.id });

    if (updatedConf.length === 0) {
      throw new CommerceError('Confirmation ID was already consumed.', 409, 'CONFIRMATION_ALREADY_USED');
    }

    await tx.insert(orders).values({
      id: orderId,
      userId,
      restaurantId: currentCart.restaurant!.id,
      restaurantName: currentCart.restaurant!.name,
      deliveryAddress: payload.deliveryAddress,
      city: payload.city || profile.city,
      subtotal: currentCart.subtotal,
      deliveryFee: currentCart.deliveryFee,
      taxes: currentCart.taxes,
      totalAmount: currentCart.totalAmount,
      etaMinutes: currentCart.etaMinutes,
      status: 'PLACED',
      confirmationId: conf.id,
    });

    await tx.insert(orderItems).values(
      currentCart.items.map((item) => ({
        orderId,
        dishId: item.dishId,
        dishName: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        vegType: item.vegType,
        allergens: item.allergens,
      }))
    );

    await tx.insert(orderStatusHistory).values({
      orderId,
      status: 'PLACED',
      note: 'Simulated order placed after explicit confirmation.',
    });

    const cartRow = await tx
      .select({ id: carts.id })
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);
    if (cartRow.length > 0) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, cartRow[0].id));
      await tx
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cartRow[0].id));
    }
  });

  // Kick off automated backend lifecycle simulator
  orderSimulator.start(orderId, userId);

  return trackOrder(userId, orderId);
}

export async function trackOrder(userId: number, orderId?: string) {
  let orderRow;
  if (orderId && orderId.trim().length > 0) {
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId.trim()), eq(orders.userId, userId)))
      .limit(1);
    if (rows.length === 0) {
      throw new CommerceError(`Order "${orderId}" not found.`, 404, 'ORDER_NOT_FOUND');
    }
    orderRow = rows[0];
  } else {
    const rows = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt))
      .limit(1);
    if (rows.length === 0) {
      return { order: null, message: 'You have no orders yet.' };
    }
    orderRow = rows[0];
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderRow.id));

  const history = await db
    .select()
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, orderRow.id))
    .orderBy(orderStatusHistory.createdAt);

  return {
    order: {
      id: orderRow.id,
      restaurantId: orderRow.restaurantId,
      restaurantName: orderRow.restaurantName,
      deliveryAddress: orderRow.deliveryAddress,
      city: orderRow.city,
      subtotal: orderRow.subtotal,
      deliveryFee: orderRow.deliveryFee,
      taxes: orderRow.taxes,
      totalAmount: orderRow.totalAmount,
      etaMinutes: orderRow.etaMinutes,
      status: orderRow.status,
      canCancel: ['PLACED', 'ACCEPTED', 'PREPARING'].includes(orderRow.status),
      createdAt: orderRow.createdAt.toISOString(),
      updatedAt: orderRow.updatedAt.toISOString(),
      simulationNotice: 'Simulated competition order status.',
      items: items.map((i) => ({
        dishId: i.dishId,
        name: i.dishName,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        lineTotal: i.unitPrice * i.quantity,
        vegType: i.vegType,
        allergens: i.allergens,
      })),
      history: history.map((h) => ({
        status: h.status,
        note: h.note,
        timestamp: h.createdAt.toISOString(),
      })),
    },
  };
}

export async function cancelOrder(userId: number, orderId: string) {
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId.trim()), eq(orders.userId, userId)))
    .limit(1);

  if (rows.length === 0) {
    throw new CommerceError(`Order "${orderId}" not found.`, 404, 'ORDER_NOT_FOUND');
  }
  const orderRow = rows[0];

  if (orderRow.status === 'CANCELLED') {
    throw new CommerceError('This order is already cancelled.', 409, 'ALREADY_CANCELLED');
  }
  if (!['PLACED', 'ACCEPTED', 'PREPARING'].includes(orderRow.status)) {
    throw new CommerceError(
      `Order cannot be cancelled while in status "${orderRow.status}".`,
      409,
      'CANCELLATION_NOT_ELIGIBLE'
    );
  }

  orderSimulator.stop(orderRow.id);
  const now = new Date();
  await db
    .update(orders)
    .set({ status: 'CANCELLED', updatedAt: now })
    .where(and(eq(orders.id, orderRow.id), eq(orders.userId, userId)));

  await db.insert(orderStatusHistory).values({
    orderId: orderRow.id,
    status: 'CANCELLED',
    note: 'Cancelled by customer.',
  });

  orderSimulator.emitManual({
    orderId: orderRow.id,
    userId,
    status: 'CANCELLED',
    note: 'Cancelled by customer.',
    updatedAt: now.toISOString(),
  });

  return trackOrder(userId, orderRow.id);
}

export async function getOrderHistory(userId: number) {
  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(30);

  if (userOrders.length === 0) return [];
  const orderIds = userOrders.map((o) => o.id);
  const allItems = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, orderIds));

  const itemsByOrder = new Map<string, typeof allItems>();
  for (const item of allItems) {
    const arr = itemsByOrder.get(item.orderId) ?? [];
    arr.push(item);
    itemsByOrder.set(item.orderId, arr);
  }

  return userOrders.map((o) => ({
    id: o.id,
    restaurantId: o.restaurantId,
    restaurantName: o.restaurantName,
    deliveryAddress: o.deliveryAddress,
    city: o.city,
    subtotal: o.subtotal,
    deliveryFee: o.deliveryFee,
    taxes: o.taxes,
    totalAmount: o.totalAmount,
    etaMinutes: o.etaMinutes,
    status: o.status,
    canCancel: ['PLACED', 'ACCEPTED', 'PREPARING'].includes(o.status),
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    items: (itemsByOrder.get(o.id) ?? []).map((i) => ({
      dishId: i.dishId,
      name: i.dishName,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.unitPrice * i.quantity,
    })),
  }));
}

export async function getUserFavorites(userId: number) {
  const profile = await getUserProfileStrict(userId);
  if (!profile.memoryEnabled) return [];

  const rows = await db
    .select({
      dishId: orderItems.dishId,
      dishName: orderItems.dishName,
      restaurantId: orders.restaurantId,
      restaurantName: orders.restaurantName,
      orderCount: sql<number>`count(*)::int`,
      lastPrice: sql<number>`max(${orderItems.unitPrice})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(eq(orders.userId, userId))
    .groupBy(orderItems.dishId, orderItems.dishName, orders.restaurantId, orders.restaurantName)
    .orderBy(desc(sql`count(*)`))
    .limit(5);

  return rows;
}
