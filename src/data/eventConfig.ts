import { PlayerSkinItem, ShopThemeItem } from './cosmeticsCatalog';

// --- RTX 5090 Limited-Time Event (14 days / 2 weeks) ---
export const RTX_5090_SPEC_ID = 'gpu-rtx-5090';
export const RTX_5090_FIXED_PRICE = 8500;
export const RTX_5090_TARGET_COUNT = 5000;
// Ends 16 Jan 2027 00:00 UTC (~14 days from 1 Jan 2027)
export const RTX_5090_EVENT_END_MS = Date.UTC(2027, 0, 16, 0, 0, 0);
export const RTX_5090_SKIN_ID = 'nvidia_5090_master';
export const RTX_5090_THEME_ID = 'nvidia_5090_hq';

export function isRtx5090EventActive(nowMs = Date.now()): boolean {
  return nowMs < RTX_5090_EVENT_END_MS;
}

export function getRtx5090EventRemainingMs(nowMs = Date.now()): number {
  return Math.max(0, RTX_5090_EVENT_END_MS - nowMs);
}

// --- Weekly Season Reset (Every Monday 00:00 UTC) ---
export const SEASON_EPOCH_MS = Date.UTC(2026, 11, 28, 0, 0, 0); // Monday 2026-12-28 00:00 UTC
export const SEASON_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface SeasonInfo {
  seasonId: number;
  startsAtMs: number;
  endsAtMs: number;
  remainingMs: number;
}

export function getCurrentSeasonInfo(nowMs = Date.now()): SeasonInfo {
  const elapsed = Math.max(0, nowMs - SEASON_EPOCH_MS);
  const seasonIndex = Math.floor(elapsed / SEASON_DURATION_MS);
  const seasonId = seasonIndex + 1;
  const startsAtMs = SEASON_EPOCH_MS + seasonIndex * SEASON_DURATION_MS;
  const endsAtMs = startsAtMs + SEASON_DURATION_MS;
  return {
    seasonId,
    startsAtMs,
    endsAtMs,
    remainingMs: Math.max(0, endsAtMs - nowMs),
  };
}

// Brawl Stars style tiered weekly score reset floor (mirrors Supabase SQL)
export function computeSeasonResetTarget(oldScore: number): number {
  const s = Math.max(0, Math.floor(oldScore));
  if (s <= 500) return s;
  if (s <= 2000) return 500;
  if (s <= 10000) return 1500;
  if (s <= 50000) return 7500;
  if (s <= 200000) return 35000;
  if (s <= 500000) return 150000;
  return 350000;
}

// Progressive cash payout for cut season points (mirrors Supabase SQL)
export function computeSeasonResetCashReward(pointsCut: number): number {
  const cut = Math.max(0, Math.floor(pointsCut));
  if (cut <= 0) return 0;
  const t1 = Math.min(cut, 1000);
  const t2 = Math.min(Math.max(cut - 1000, 0), 9000);
  const t3 = Math.min(Math.max(cut - 10000, 0), 90000);
  const t4 = Math.max(cut - 100000, 0);
  return t1 * 100 + t2 * 50 + t3 * 20 + t4 * 10;
}

// --- Brawl Stars Style Daily Random Discounted Shop (Resets 00:00 UTC) ---
const DAY_MS = 24 * 60 * 60 * 1000;

export function getDailyShopTimeInfo(nowMs = Date.now()): {
  dayKey: string;
  nextResetMs: number;
  remainingMs: number;
} {
  const dayIndex = Math.floor(nowMs / DAY_MS);
  const nextResetMs = (dayIndex + 1) * DAY_MS;
  const d = new Date(dayIndex * DAY_MS);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return {
    dayKey: `${yyyy}-${mm}-${dd}`,
    nextResetMs,
    remainingMs: Math.max(0, nextResetMs - nowMs),
  };
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DISCOUNT_WEIGHTED_POOL = [15, 15, 20, 20, 25, 25, 30, 30, 35, 40, 50];

export interface DailyShopOffer<T> {
  item: T;
  originalPrice: number;
  discountPct: number;
  finalPrice: number;
  isSuperDeal: boolean;
}

function pickOffersForPool<T extends { id: string; price: number }>(
  pool: T[],
  seedStr: string,
  count: number
): Array<DailyShopOffer<T>> {
  const rng = mulberry32(hashSeed(seedStr));
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  const chosen = copy.slice(0, Math.min(count, copy.length));
  return chosen.map((item) => {
    const discountPct =
      DISCOUNT_WEIGHTED_POOL[Math.floor(rng() * DISCOUNT_WEIGHTED_POOL.length)] ?? 20;
    const rawFinal = item.price * (1 - discountPct / 100);
    const finalPrice = Math.max(100, Math.round(rawFinal / 50) * 50);
    return {
      item,
      originalPrice: item.price,
      discountPct,
      finalPrice,
      isSuperDeal: discountPct >= 40,
    };
  });
}

export function getDailyShopOffers(
  playerId: string,
  dayKey: string,
  allSkins: PlayerSkinItem[],
  allThemes: ShopThemeItem[],
  ownedSkins: string[],
  ownedThemes: string[],
  slotsPerCategory = 3
): {
  skins: Array<DailyShopOffer<PlayerSkinItem>>;
  themes: Array<DailyShopOffer<ShopThemeItem>>;
} {
  const ownedSkinSet = new Set(ownedSkins);
  const ownedThemeSet = new Set(ownedThemes);

  const buyableSkins = allSkins.filter(
    (s) => !s.exclusive && s.price > 0 && !ownedSkinSet.has(s.id)
  );
  const buyableThemes = allThemes.filter(
    (t) => !t.exclusive && t.price > 0 && !ownedThemeSet.has(t.id)
  );

  return {
    skins: pickOffersForPool(buyableSkins, `skin:${playerId}:${dayKey}`, slotsPerCategory),
    themes: pickOffersForPool(buyableThemes, `theme:${playerId}:${dayKey}`, slotsPerCategory),
  };
}

export function formatCountdownAz(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}g ${hours}s`;
  if (hours > 0) return `${hours}s ${mins}d`;
  return `${Math.max(1, mins)}d`;
}
