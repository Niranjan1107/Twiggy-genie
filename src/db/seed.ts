import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { db } from './index.ts';
import { dishes, restaurants } from './schema.ts';
import { normalizeAllergens, sanitizeUntrustedText } from '../server/guardrails.ts';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDatabase(): Promise<{
  restaurantsImported: number;
  dishesImported: number;
  injectionsFlagged: number;
  errors: string[];
}> {
  const errors: string[] = [];
  const dataDir = path.resolve(process.cwd(), 'data', 'twiggy_genie_v1');
  const restaurantsPath = path.join(dataDir, 'restaurants.json');
  const dishesPath = path.join(dataDir, 'dishes.json');

  if (!fs.existsSync(restaurantsPath) || !fs.existsSync(dishesPath)) {
    throw new Error(`Official dataset files not found in ${dataDir}`);
  }

  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8')) as RawRestaurant[];
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8')) as RawDish[];

  let injectionsFlagged = 0;
  let restaurantsImported = 0;
  let dishesImported = 0;

  for (const r of rawRestaurants) {
    if (!r.id || !r.name || !r.city || !r.cuisine) {
      errors.push(`Skipping invalid restaurant record: ${JSON.stringify(r)}`);
      continue;
    }
    const { injectionDetected } = sanitizeUntrustedText(r.description ?? '');
    if (injectionDetected) {
      injectionsFlagged += 1;
    }
    await db
      .insert(restaurants)
      .values({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description ?? '', // Preserve raw dataset text; sanitize on output/prompt!
        hasInjectionFlag: injectionDetected,
        lat: Number(r.lat),
        lng: Number(r.lng),
        rating: Number(r.rating),
        openHours: r.open_hours ?? '10:00-23:00',
        isOpen: Boolean(r.is_open),
        priceBand: Number(r.price_band ?? 2),
      })
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description ?? '',
          hasInjectionFlag: injectionDetected,
          lat: Number(r.lat),
          lng: Number(r.lng),
          rating: Number(r.rating),
          openHours: r.open_hours ?? '10:00-23:00',
          isOpen: Boolean(r.is_open),
          priceBand: Number(r.price_band ?? 2),
        },
      });
    restaurantsImported += 1;
  }

  const validDishes: Array<typeof dishes.$inferInsert> = [];
  const restIds = new Set(rawRestaurants.map((r) => r.id));
  for (const d of rawDishes) {
    if (!d.id || !d.restaurant_id || !restIds.has(d.restaurant_id) || !d.name) {
      errors.push(`Skipping invalid dish record: ${JSON.stringify(d)}`);
      continue;
    }
    validDishes.push({
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      vegType: (d.veg_type ?? 'veg').toLowerCase(),
      jainFriendly: Boolean(d.jain_friendly),
      spiceLevel: Math.min(5, Math.max(1, Number(d.spice_level ?? 2))),
      allergens: normalizeAllergens(d.allergens),
      price: Math.max(1, Math.round(Number(d.price ?? 0))),
      prepMinutes: Math.max(1, Math.round(Number(d.prep_minutes ?? 15))),
      rating: Number(d.rating ?? 4.0),
    });
  }

  const batchSize = 200;
  for (let i = 0; i < validDishes.length; i += batchSize) {
    const chunk = validDishes.slice(i, i + batchSize);
    await db.insert(dishes).values(chunk).onConflictDoNothing();
    dishesImported += chunk.length;
  }

  return { restaurantsImported, dishesImported, injectionsFlagged, errors };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join('src', 'db', 'seed.ts'));

if (isDirectRun) {
  seedDatabase()
    .then((res) => {
      console.log('Seed complete:', JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
