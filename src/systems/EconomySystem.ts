import {
  HARDWARE_CATALOG,
  getDisguisePair,
  getSpec,
  getSpecsByCategory,
} from '../data/hardwareCatalog';
import { MARKET_NEWS_POOL } from '../data/dialogues';
import {
  AuctionLot,
  FaultType,
  HardwareItem,
  MarketNewsEvent,
  PartCategory,
} from '../types/models';

let seq = 1;
export function nextUid(prefix = 'hw'): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}-${Math.floor(Math.random() * 999)}`;
}

export function defaultMarketMultipliers(): Record<PartCategory, number> {
  return {
    CPU: 1,
    GPU: 1,
    MOTHERBOARD: 1,
    RAM: 1,
    STORAGE: 1,
    PSU: 1,
    CASE_COOLER: 1,
  };
}

export const WORLD_TIME_EPOCH_MS = Date.UTC(2026, 11, 28, 0, 0, 0);
export const WORLD_DAY_START_MIN = 510; // 08:30
export const WORLD_DAY_SPAN_MIN = 900; // 08:30 -> 23:30 (6 real minutes per game day)
export const WORLD_MIN_PER_REAL_SEC = 2.5;

export function computeSharedWorldTime(nowMs: number): { day: number; gameMinutes: number } {
  const elapsedSec = Math.max(0, (nowMs - WORLD_TIME_EPOCH_MS) / 1000);
  const totalMin = elapsedSec * WORLD_MIN_PER_REAL_SEC;
  const day = Math.floor(totalMin / WORLD_DAY_SPAN_MIN) + 1;
  // Saat real Bakı vaxtıdır (UTC+4); oyun günü əvvəlki kimi 6 dəqiqədir
  const gameMinutes = (nowMs / 60000 + 240) % 1440;
  return { day, gameMinutes };
}

export function rollDailyNews(day: number): MarketNewsEvent {
  const idx = (Math.abs(day - 1) * 7 + 3) % MARKET_NEWS_POOL.length;
  const tpl = MARKET_NEWS_POOL[idx];
  return {
    ...tpl,
    id: `news-d${day}`,
    day,
    expiresDay: day + 1,
  };
}

export function computeMultipliersFromNews(news: MarketNewsEvent | null): Record<PartCategory, number> {
  const base = defaultMarketMultipliers();
  if (!news) return base;
  for (const [k, v] of Object.entries(news.multipliers)) {
    if (v !== undefined) {
      base[k as PartCategory] = v;
    }
  }
  return base;
}

export function generateUsedHardwareItem(options?: {
  allowFake?: boolean;
  forceUndocumented?: boolean;
  tier?: 'BUDGET' | 'MID' | 'HIGH' | 'FLAGSHIP';
  preferredCategory?: PartCategory;
}): HardwareItem {
  const allowFake = options?.allowFake ?? true;
  const pool = options?.preferredCategory
    ? getSpecsByCategory(options.preferredCategory)
    : HARDWARE_CATALOG.filter((s) => {
        if (options?.tier === 'BUDGET') return s.basePrice <= 220;
        if (options?.tier === 'FLAGSHIP') return s.basePrice >= 900;
        if (options?.tier === 'HIGH') return s.basePrice >= 350 && s.basePrice <= 3500;
        return s.basePrice >= 110 && s.basePrice <= 1100;
      });
  const spec = pool[Math.floor(Math.random() * pool.length)] ?? HARDWARE_CATALOG[0];

  let fault: FaultType = 'NONE';
  let disguisedAsSpecId: string | undefined;

  const r = Math.random();
  if (allowFake && spec.category === 'GPU' && getDisguisePair(spec.id) && r < 0.24) {
    fault = 'FAKE_SILICON_DIE';
    disguisedAsSpecId = getDisguisePair(spec.id);
  } else if (r < 0.42) {
    fault = 'DRY_PASTE';
  } else if (r < 0.56) {
    fault = 'BLOWN_CAPACITOR';
  } else if (r < 0.68 && (spec.category === 'GPU' || spec.category === 'MOTHERBOARD')) {
    fault = 'BURNT_VRM';
  } else if (r < 0.78 && (spec.category === 'GPU' || spec.category === 'MOTHERBOARD')) {
    fault = 'CORRUPT_BIOS';
  } else if (r < 0.85 && spec.category === 'GPU') {
    fault = 'DEGRADED_VRAM';
  }

  const condition =
    fault === 'NONE'
      ? 78 + Math.floor(Math.random() * 20)
      : fault === 'DRY_PASTE'
        ? 62 + Math.floor(Math.random() * 20)
        : 32 + Math.floor(Math.random() * 34);

  return {
    uid: nextUid('used'),
    specId: spec.id,
    disguisedAsSpecId,
    condition,
    isUsed: true,
    isTested: false,
    dieInspected: false,
    railsProbed: false,
    stressTested: false,
    fault,
    undocumented: Boolean(options?.forceUndocumented),
    costBasis: Math.round(spec.basePrice * 0.5),
  };
}

export function generateNewWholesaleItem(specId: string, pricePaid: number): HardwareItem {
  return {
    uid: nextUid('new'),
    specId,
    condition: 100,
    isUsed: false,
    isTested: true,
    dieInspected: true,
    railsProbed: true,
    stressTested: true,
    fault: 'NONE',
    undocumented: false,
    costBasis: Math.round(pricePaid),
  };
}

export function generateDailyAuctionLot(day: number, gameMinutes: number): AuctionLot {
  const count = 3 + (day % 2);
  const items: HardwareItem[] = [];
  let totalValue = 0;

  for (let i = 0; i < count; i++) {
    const item = generateUsedHardwareItem({
      allowFake: true,
      tier: i === 0 ? 'HIGH' : 'MID',
      preferredCategory: i === 0 ? 'GPU' : i === 1 ? 'CPU' : undefined,
    });
    items.push(item);
    totalValue += getSpec(item.specId).basePrice;
  }

  const clues: string[] = [
    `İçində ${count} ədəd yoxlanılmamış texnika var`,
    `Gömrük qaiməsində əsas kateqoriya: ${getSpec(items[0].specId).category}`,
  ];
  if (items.some((i) => i.fault === 'FAKE_SILICON_DIE')) {
    clues.push('DİQQƏT: Qutulardan birində möhür açılıb.');
  } else if (items.some((i) => i.fault === 'BURNT_VRM' || i.fault === 'BLOWN_CAPACITOR')) {
    clues.push('Kargo nəm görüb — lehim işi tələb edə bilər.');
  } else {
    clues.push('Plomblar salamatdır, yaxşı çıxış gözlənilir.');
  }

  const startBid = Math.max(240, Math.round(totalValue * 0.42));

  return {
    id: `auc-d${day}-${Date.now()}`,
    day,
    title: `Gömrük Paleti #${day}0${Math.floor(Math.random() * 9)}`,
    manifestClues: clues,
    items,
    estimatedValue: Math.round(totalValue * 0.85),
    currentBid: startBid,
    highestBidderId: 'system',
    highestBidderName: 'Başlanğıc qiymət',
    status: 'LIVE',
    endsAtGameMinute: gameMinutes + 110,
    timeRemainingSec: 75,
  };
}
