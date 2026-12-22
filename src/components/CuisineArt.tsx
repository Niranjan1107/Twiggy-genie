import React, { useState } from 'react';
import { Flame } from 'lucide-react';

// 12 distinct editorial food photographs generated for Twiggy Genie
export const FOOD_IMAGES = {
  heroFeast: '/src/assets/images/hero_indian_feast_1797858104083.jpg',
  southIndianDosa: '/src/assets/images/cuisine_south_indian_1797858103261.jpg',
  southIndianIdli: '/src/assets/images/cuisine_south_indian_idli_1797859911037.jpg',
  biryaniHandi: '/src/assets/images/cuisine_biryani_1797858106066.jpg',
  biryaniHyderabadi: '/src/assets/images/cuisine_biryani_hyderabadi_1797859912003.jpg',
  northIndianPaneer: '/src/assets/images/cuisine_north_indian_1797858105913.jpg',
  chineseWok: '/src/assets/images/cuisine_chinese_street_1797858106611.jpg',
  streetFoodChaat: '/src/assets/images/cuisine_street_food_chaat_1797859910158.jpg',
  healthySalad: '/src/assets/images/cuisine_healthy_salad_1797859909604.jpg',
  dessertsHealthy: '/src/assets/images/cuisine_desserts_healthy_1797858106471.jpg',
  dessertMithai: '/src/assets/images/cuisine_dessert_mithai_1797859911765.jpg',
  seafoodCurry: '/src/assets/images/cuisine_seafood_curry_1797859909679.jpg',
} as const;

interface PhotoVariant {
  src: string;
  objectPosition: string;
}

// Each cuisine gets multiple visually distinct single-dish frames so cards don't look identical
const CUISINE_PHOTO_POOLS: Record<string, PhotoVariant[]> = {
  'South Indian': [
    { src: FOOD_IMAGES.southIndianDosa, objectPosition: 'center center' },
    { src: FOOD_IMAGES.southIndianIdli, objectPosition: 'center center' },
  ],
  'North Indian': [
    { src: FOOD_IMAGES.northIndianPaneer, objectPosition: 'center center' },
    { src: FOOD_IMAGES.heroFeast, objectPosition: 'center bottom' },
    { src: FOOD_IMAGES.northIndianPaneer, objectPosition: 'left center' },
  ],
  Biryani: [
    { src: FOOD_IMAGES.biryaniHandi, objectPosition: 'center center' },
    { src: FOOD_IMAGES.biryaniHyderabadi, objectPosition: 'center center' },
  ],
  Chinese: [
    { src: FOOD_IMAGES.chineseWok, objectPosition: 'left center' },
    { src: FOOD_IMAGES.chineseWok, objectPosition: 'right center' },
  ],
  'Street Food': [
    { src: FOOD_IMAGES.streetFoodChaat, objectPosition: 'center center' },
    { src: FOOD_IMAGES.streetFoodChaat, objectPosition: 'right bottom' },
    { src: FOOD_IMAGES.streetFoodChaat, objectPosition: 'left center' },
  ],
  Healthy: [
    { src: FOOD_IMAGES.healthySalad, objectPosition: 'center center' },
    { src: FOOD_IMAGES.dessertsHealthy, objectPosition: 'left center' },
  ],
  Desserts: [
    { src: FOOD_IMAGES.dessertMithai, objectPosition: '18% center' },
    { src: FOOD_IMAGES.dessertMithai, objectPosition: '82% center' },
    { src: FOOD_IMAGES.dessertsHealthy, objectPosition: '82% 40%' },
  ],
  Seafood: [
    { src: FOOD_IMAGES.seafoodCurry, objectPosition: '18% 60%' },
    { src: FOOD_IMAGES.seafoodCurry, objectPosition: '82% 60%' },
  ],
};

interface PaletteConfig {
  bg: string;
  accent: string;
  plate: string;
  detail: string;
}

const CUISINE_PALETTES: Record<string, PaletteConfig> = {
  'South Indian': { bg: '#F4EDE1', accent: '#D95514', plate: '#FFFFFF', detail: '#13866B' },
  'North Indian': { bg: '#F5E8DC', accent: '#B45309', plate: '#FFFDF9', detail: '#9A3412' },
  Biryani: { bg: '#F3ECE2', accent: '#F26722', plate: '#FFFBF5', detail: '#78350F' },
  Chinese: { bg: '#EFECE6', accent: '#991B1B', plate: '#FFFFFF', detail: '#17233B' },
  Desserts: { bg: '#F6ECE9', accent: '#BE123C', plate: '#FFFDFB', detail: '#92400E' },
  Healthy: { bg: '#EAF7F3', accent: '#13866B', plate: '#FFFFFF', detail: '#17233B' },
  Seafood: { bg: '#E8EFF3', accent: '#17233B', plate: '#FFFFFF', detail: '#F26722' },
  'Street Food': { bg: '#F6EFE0', accent: '#D97706', plate: '#FFFFFF', detail: '#13866B' },
};

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getPhotoForCuisine(
  cuisine: string,
  seed = '',
  dishName?: string
): PhotoVariant {
  const lower = (dishName ?? '').toLowerCase();
  const h = stableHash(seed || dishName || cuisine);

  // Dish-specific matching for maximum visual accuracy & variety
  if (lower.includes('idli') || lower.includes('vada') || lower.includes('pongal') || lower.includes('upma')) {
    return { src: FOOD_IMAGES.southIndianIdli, objectPosition: 'center center' };
  }
  if (lower.includes('dosa') || lower.includes('uttapam') || lower.includes('appam') || lower.includes('pesarattu')) {
    return { src: FOOD_IMAGES.southIndianDosa, objectPosition: 'center center' };
  }
  if (lower.includes('rasmalai') || lower.includes('payasam') || lower.includes('kheer') || lower.includes('shrikhand')) {
    return { src: FOOD_IMAGES.dessertMithai, objectPosition: '18% center' };
  }
  if (lower.includes('brownie') || lower.includes('kulfi') || lower.includes('cake') || lower.includes('ice cream') || lower.includes('mousse')) {
    return { src: FOOD_IMAGES.dessertMithai, objectPosition: '82% center' };
  }
  if (lower.includes('jamun') || lower.includes('halwa') || lower.includes('jalebi') || lower.includes('ladoo') || lower.includes('sweet')) {
    return { src: FOOD_IMAGES.dessertsHealthy, objectPosition: '82% 40%' };
  }
  if (lower.includes('prawn') || lower.includes('shrimp') || lower.includes('crab') || lower.includes('curry')) {
    if (cuisine === 'Seafood' || lower.includes('prawn') || lower.includes('shrimp') || lower.includes('crab')) {
      return { src: FOOD_IMAGES.seafoodCurry, objectPosition: '82% 60%' };
    }
  }
  if (lower.includes('fish') || lower.includes('pomfret') || lower.includes('kingfish') || lower.includes('fry')) {
    if (cuisine === 'Seafood' || lower.includes('fish') || lower.includes('pomfret') || lower.includes('kingfish')) {
      return { src: FOOD_IMAGES.seafoodCurry, objectPosition: '18% 60%' };
    }
  }
  if (lower.includes('puri') || lower.includes('chaat') || lower.includes('pav') || lower.includes('samosa') || lower.includes('bhel') || lower.includes('vada pav')) {
    return {
      src: FOOD_IMAGES.streetFoodChaat,
      objectPosition: h % 2 === 0 ? 'center center' : 'right bottom',
    };
  }
  if (lower.includes('noodle') || lower.includes('hakka') || lower.includes('chow')) {
    return { src: FOOD_IMAGES.chineseWok, objectPosition: 'left center' };
  }
  if (lower.includes('manchurian') || lower.includes('chilli') || lower.includes('momos') || lower.includes('spring roll')) {
    return { src: FOOD_IMAGES.chineseWok, objectPosition: 'right center' };
  }
  if (lower.includes('salad') || lower.includes('avocado') || lower.includes('tikka bowl')) {
    return { src: FOOD_IMAGES.healthySalad, objectPosition: 'center center' };
  }
  if (lower.includes('quinoa') || lower.includes('sprout') || lower.includes('oats') || lower.includes('bowl')) {
    return { src: FOOD_IMAGES.dessertsHealthy, objectPosition: 'left center' };
  }
  if (lower.includes('biryani') || lower.includes('pulao') || lower.includes('khichdi')) {
    return h % 2 === 0
      ? { src: FOOD_IMAGES.biryaniHandi, objectPosition: 'center center' }
      : { src: FOOD_IMAGES.biryaniHyderabadi, objectPosition: 'center center' };
  }
  if (lower.includes('paneer') || lower.includes('naan') || lower.includes('roti') || lower.includes('dal') || lower.includes('masala') || lower.includes('tikka')) {
    return { src: FOOD_IMAGES.northIndianPaneer, objectPosition: 'center center' };
  }

  const pool = CUISINE_PHOTO_POOLS[cuisine] ?? [
    { src: FOOD_IMAGES.heroFeast, objectPosition: 'center center' },
  ];
  return pool[h % pool.length];
}

export const CuisineArt: React.FC<{
  cuisine: string;
  seed?: string;
  className?: string;
  label?: string;
}> = ({ cuisine, seed = '', className = '', label }) => {
  const palette = CUISINE_PALETTES[cuisine] ?? CUISINE_PALETTES['North Indian'];
  const hash = stableHash(seed || cuisine);
  const rotation = (hash % 5) * 8 - 16;

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ backgroundColor: palette.bg }}
      aria-label={label ?? `${cuisine} culinary illustration`}
    >
      <svg
        viewBox="0 0 320 200"
        className="h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="275" cy="24" r="78" fill={palette.accent} opacity="0.09" />
        <circle cx="42" cy="184" r="64" fill={palette.detail} opacity="0.08" />
        <g transform={`translate(160 100) rotate(${rotation})`}>
          <circle cx="0" cy="4" r="64" fill="#17233B" opacity="0.06" />
          <circle cx="0" cy="0" r="62" fill={palette.plate} />
          <circle
            cx="0"
            cy="0"
            r="51"
            fill="none"
            stroke={palette.accent}
            strokeWidth="1.25"
            opacity="0.28"
          />
          <circle cx="-12" cy="2" r="24" fill={palette.accent} opacity="0.82" />
          <circle cx="18" cy="-14" r="16" fill="#E7C89E" opacity="0.92" />
          <circle cx="16" cy="20" r="12" fill={palette.detail} opacity="0.78" />
        </g>
        <text
          x="18"
          y="26"
          fill="#17233B"
          opacity="0.7"
          fontSize="11"
          fontWeight="600"
          fontFamily="Manrope, sans-serif"
          letterSpacing="0.06em"
        >
          {cuisine.toUpperCase()}
        </text>
      </svg>
    </div>
  );
};

export const RestaurantCover: React.FC<{
  cuisine: string;
  seed: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  children?: React.ReactNode;
}> = ({ cuisine, seed, alt, className = '', imgClassName = '', children }) => {
  const [failed, setFailed] = useState(false);
  const { src, objectPosition } = getPhotoForCuisine(cuisine, seed);

  const isHalfFrame =
    src === FOOD_IMAGES.seafoodCurry || src === FOOD_IMAGES.dessertMithai;

  return (
    <div className={`relative overflow-hidden bg-[#F5EFE6] ${className}`}>
      {failed ? (
        <CuisineArt cuisine={cuisine} seed={seed} className="h-full w-full" label={alt} />
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{
            objectPosition,
            transformOrigin: isHalfFrame ? objectPosition : 'center center',
            transform: isHalfFrame ? 'scale(2.05)' : undefined,
          }}
          className={`h-full w-full object-cover transition-transform duration-500 ease-out ${
            isHalfFrame ? '' : imgClassName
          }`}
        />
      )}
      {children}
    </div>
  );
};

export const DishThumb: React.FC<{
  cuisine: string;
  dishName: string;
  seed: string;
  className?: string;
}> = ({ cuisine, dishName, seed, className = '' }) => {
  const [failed, setFailed] = useState(false);
  const { src, objectPosition } = getPhotoForCuisine(cuisine, seed, dishName);
  const isHalfFrame =
    src === FOOD_IMAGES.seafoodCurry || src === FOOD_IMAGES.dessertMithai;

  return (
    <div className={`relative overflow-hidden rounded-xl bg-[#F5EFE6] shrink-0 ${className}`}>
      {failed ? (
        <CuisineArt cuisine={cuisine} seed={seed} className="h-full w-full" label={dishName} />
      ) : (
        <img
          src={src}
          alt={dishName}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          style={{
            objectPosition,
            transformOrigin: isHalfFrame ? objectPosition : 'center center',
            transform: isHalfFrame ? 'scale(2.05)' : undefined,
          }}
          className={`h-full w-full object-cover transition-transform duration-500 ease-out ${
            isHalfFrame ? '' : 'group-hover:scale-105'
          }`}
        />
      )}
    </div>
  );
};

export const VegMark: React.FC<{ vegType: string; size?: 'sm' | 'md' }> = ({
  vegType,
  size = 'sm',
}) => {
  const normalized = vegType.toLowerCase();
  const color =
    normalized === 'veg' ? '#13866B' : normalized === 'egg' ? '#B45309' : '#B91C1C';
  const label =
    normalized === 'veg' ? 'Vegetarian' : normalized === 'egg' ? 'Contains egg' : 'Non-vegetarian';
  const box = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const dot = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2';

  return (
    <span
      className={`inline-flex ${box} shrink-0 items-center justify-center rounded-[3px] border bg-white`}
      style={{ borderColor: color }}
      title={label}
      aria-label={label}
    >
      <span className={`${dot} rounded-full`} style={{ backgroundColor: color }} />
    </span>
  );
};

export const SpiceMeter: React.FC<{ level: number }> = ({ level }) => {
  const clamped = Math.max(1, Math.min(5, Math.round(level)));
  const label =
    clamped <= 1 ? 'Mild' : clamped === 2 ? 'Gentle' : clamped === 3 ? 'Medium' : clamped === 4 ? 'Spicy' : 'Fiery';
  return (
    <span
      className="inline-flex items-center gap-0.5 text-xs text-[#687386]"
      title={`Spice level ${clamped} of 5 (${label})`}
      aria-label={`Spice level ${clamped} of 5`}
    >
      <span className="mr-1 inline-flex items-center -space-x-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Flame
            key={n}
            className={`h-3 w-3 ${
              n <= clamped ? 'fill-[#F26722] text-[#F26722]' : 'text-[#CBD5E1]'
            }`}
          />
        ))}
      </span>
      <span className="font-medium tabular-nums">{label}</span>
    </span>
  );
};

export const EmptyCartArt: React.FC<{ className?: string }> = ({ className = 'w-28 h-28' }) => (
  <svg viewBox="0 0 120 120" className={className} fill="none" aria-hidden="true">
    <circle cx="60" cy="60" r="52" fill="#F5EFE6" />
    <ellipse cx="60" cy="86" rx="34" ry="6" fill="#17233B" opacity="0.06" />
    <path
      d="M28 74 C28 52, 42 40, 60 40 C78 40, 92 52, 92 74 Z"
      fill="#FFFFFF"
      stroke="#CBD5E1"
      strokeWidth="2"
    />
    <circle cx="60" cy="36" r="5" fill="#F26722" />
    <rect x="22" y="74" width="76" height="6" rx="3" fill="#17233B" />
    <path d="M50 28 C50 23, 54 22, 54 17" stroke="#F26722" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
    <path d="M68 29 C68 24, 72 23, 72 18" stroke="#13866B" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
  </svg>
);
