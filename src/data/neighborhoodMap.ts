import { MapZone, ShopPlot } from '../types/models';

export const TILE_SIZE = 32;
export const MAP_COLS = 150;
export const MAP_ROWS = 130;
export const WORLD_WIDTH = MAP_COLS * TILE_SIZE;
export const WORLD_HEIGHT = MAP_ROWS * TILE_SIZE;
export const MAX_BRANCHES_PER_ACCOUNT = 5;
export const TOTAL_PLOTS_COUNT = 40;

// Tile codes:
// 0 = grass/park, 1 = asphalt road, 2 = sidewalk, 3 = building wall, 4 = shop floor
// 5 = glass storefront, 6 = door, 7 = crosswalk, 8 = wholesale floor, 9 = plaza stone, 10 = alley concrete
export type TileType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const AVENUE_ROWS = [12, 25, 38, 66, 82, 98]; // üfüqi yolların yuxarı sətri
export const STREET_COLS = [43, 78, 113]; // şaquli yolların sol sütunu

/** İçinə girilə bilən evlər və köşklər. Qapı alt divarın ortasındadır. */
export const HOUSES: { x: number; y: number; w: number; h: number; kiosk?: boolean }[] = [];
for (let y = 3; y + 5 < 111; y += 8) {
  for (let x = 4; x + 6 < MAP_COLS - 2; x += 9) {
    const shopArea = x < 103 && y < 58; // dükanlar və park
    const onRoad =
      AVENUE_ROWS.some((a) => y - 1 < a + 3 && y + 6 > a) || STREET_COLS.some((s) => x - 1 < s + 3 && x + 7 > s);
    if (!shopArea && !onRoad) HOUSES.push({ x, y, w: 6, h: 5 });
  }
}

// Cənubda 20 köşk
for (const y of [114, 122]) {
  for (const x of [5, 13, 21, 29, 49, 57, 65, 84, 92, 100]) HOUSES.push({ x, y, w: 5, h: 4, kiosk: true });
}

export function getHouseAtPixel(px: number, py: number) {
  const tx = px / TILE_SIZE;
  const ty = py / TILE_SIZE;
  return HOUSES.find((h) => tx >= h.x && tx < h.x + h.w && ty >= h.y && ty < h.y + h.h) ?? null;
}

export interface WorldProp {
  kind: 'TREE' | 'LAMP' | 'BENCH' | 'TRUCK' | 'CRATE' | 'SIGN' | 'TRASH' | 'SHADY_SPOT' | 'VAN' | 'PARK_SPOT' | 'FOUNTAIN';
  tx: number;
  ty: number;
  label?: string;
  dealerId?: string;
  parkActivityId?: 'wheel' | 'arcade' | 'cafe' | 'shoot';
}

export interface ShopFurniture {
  kind: 'CASH_COUNTER' | 'TEST_BENCH' | 'PC_BUILDER' | 'STORAGE_CABINET' | 'DISPLAY_SHELF' | 'STAIRS';
  tx: number;
  ty: number;
  shelfIndex?: number;
}

export const MAP_ZONES: MapZone[] = [
  { id: 'WHOLESALE', title: 'Topdan Anbar', x: 47, y: 29, w: 8, h: 7, doorTileX: 47, doorTileY: 32 },
  { id: 'CUSTOMS', title: 'Gömrük Meydanı', x: 47, y: 12, w: 18, h: 10 },
  { id: 'BACK_ALLEY', title: 'Arxa Küçə (20:00+)', x: 3, y: 43, w: 10, h: 7 },
  { id: 'PARK', title: 'Məhəllə Parkı', x: 23, y: 50, w: 10, h: 7 },
];

export const DISTRICT_LABELS_AZ: Record<ShopPlot['district'], string> = {
  USTALAR_DONGESI: 'Ustalar Döngəsi',
  MERKEZI_PROSPEKT: 'Mərkəzi Prospekt',
  ARXA_KUCE: 'Arxa Küçə',
  GOMRUK_MEYDANI: 'Gömrük Meydanı',
};

export function createInitialPlots(
  localPlayerId: string,
  localPlayerName: string,
  starterPlotId = 1
): ShopPlot[] {
  const mkLedger = () => ({
    todayRevenue: 0,
    todayExpense: 0,
    totalRevenue: 0,
    totalExpense: 0,
    salesCount: 0,
    repairsCount: 0,
  });

  const plots: ShopPlot[] = [
    // Row 1 — Ustalar Döngəsi (North side of Main Avenue, starter district)
    {
      plotId: 1,
      district: 'USTALAR_DONGESI',
      title: 'Obyekt #1',
      x: 4,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 7,
      doorTileY: 9,
      rentPerDay: 90,
      purchaseDeposit: 750,
      trafficMultiplier: 1.0,
      maxShelves: 4,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#36414f',
      awningColor: '#526578',
      floorTone: '#2a241d',
    },
    {
      plotId: 2,
      district: 'USTALAR_DONGESI',
      title: 'Obyekt #2',
      x: 14,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 17,
      doorTileY: 9,
      rentPerDay: 110,
      purchaseDeposit: 850,
      trafficMultiplier: 1.05,
      maxShelves: 4,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#39434d',
      awningColor: '#526578',
      floorTone: '#24292e',
    },
    {
      plotId: 3,
      district: 'USTALAR_DONGESI',
      title: 'Obyekt #3',
      x: 24,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 27,
      doorTileY: 9,
      rentPerDay: 120,
      purchaseDeposit: 950,
      trafficMultiplier: 1.15,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TEMIR',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#38463e',
      awningColor: '#526578',
      floorTone: '#232b26',
    },
    {
      plotId: 4,
      district: 'USTALAR_DONGESI',
      title: 'Obyekt #4',
      x: 34,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 37,
      doorTileY: 9,
      rentPerDay: 130,
      purchaseDeposit: 1100,
      trafficMultiplier: 1.2,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3b424c',
      awningColor: '#526578',
      floorTone: '#26292e',
    },

    // Row 2 — Mərkəzi Prospekt (South side of Main Avenue, high traffic premium)
    {
      plotId: 5,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #5',
      x: 4,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 7,
      doorTileY: 17,
      rentPerDay: 180,
      purchaseDeposit: 1500,
      trafficMultiplier: 1.45,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3c3e4a',
      awningColor: '#526578',
      floorTone: '#22262e',
    },
    {
      plotId: 6,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #6',
      x: 14,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 17,
      doorTileY: 17,
      rentPerDay: 210,
      purchaseDeposit: 1800,
      trafficMultiplier: 1.65,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3d4550',
      awningColor: '#526578',
      floorTone: '#272a2f',
    },
    {
      plotId: 7,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #7',
      x: 24,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 27,
      doorTileY: 17,
      rentPerDay: 240,
      purchaseDeposit: 2100,
      trafficMultiplier: 1.8,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#433f3b',
      awningColor: '#526578',
      floorTone: '#292520',
    },
    {
      plotId: 8,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #8',
      x: 34,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 37,
      doorTileY: 17,
      rentPerDay: 220,
      purchaseDeposit: 1950,
      trafficMultiplier: 1.7,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#473939',
      awningColor: '#526578',
      floorTone: '#2b2323',
    },

    // Row 3 — Lower Street (South side, mixed wholesale & bargain shops)
    {
      plotId: 9,
      district: 'ARXA_KUCE',
      title: 'Obyekt #9',
      x: 14,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 17,
      doorTileY: 30,
      rentPerDay: 75,
      purchaseDeposit: 620,
      trafficMultiplier: 0.9,
      maxShelves: 4,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'IKINCI_EL',
      reputation: 35,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3a3a3d',
      awningColor: '#526578',
      floorTone: '#242426',
    },
    {
      plotId: 10,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #10',
      x: 24,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 27,
      doorTileY: 30,
      rentPerDay: 145,
      purchaseDeposit: 1250,
      trafficMultiplier: 1.3,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TOPDAN',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3a423e',
      awningColor: '#526578',
      floorTone: '#222826',
    },
    {
      plotId: 11,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #11',
      x: 34,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 37,
      doorTileY: 30,
      rentPerDay: 160,
      purchaseDeposit: 1380,
      trafficMultiplier: 1.35,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3e424c',
      awningColor: '#526578',
      floorTone: '#24272e',
    },
    {
      plotId: 12,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #12',
      x: 47,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 50,
      doorTileY: 9,
      rentPerDay: 300,
      purchaseDeposit: 2700,
      trafficMultiplier: 1.95,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#363d49',
      awningColor: '#526578',
      floorTone: '#1e242d',
    },
    {
      plotId: 13,
      district: 'ARXA_KUCE',
      title: 'Obyekt #13',
      x: 4,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 7,
      doorTileY: 30,
      rentPerDay: 95,
      purchaseDeposit: 780,
      trafficMultiplier: 1.0,
      maxShelves: 4,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#353d47',
      awningColor: '#526578',
      floorTone: '#23282e',
    },
    {
      plotId: 14,
      district: 'ARXA_KUCE',
      title: 'Obyekt #14',
      x: 14,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 17,
      doorTileY: 43,
      rentPerDay: 115,
      purchaseDeposit: 920,
      trafficMultiplier: 1.15,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'IKINCI_EL',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#383d46',
      awningColor: '#526578',
      floorTone: '#24262b',
    },
    {
      plotId: 15,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #15',
      x: 24,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 27,
      doorTileY: 43,
      rentPerDay: 165,
      purchaseDeposit: 1420,
      trafficMultiplier: 1.4,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3a424d',
      awningColor: '#526578',
      floorTone: '#252a30',
    },
    {
      plotId: 16,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #16',
      x: 34,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 37,
      doorTileY: 43,
      rentPerDay: 195,
      purchaseDeposit: 1680,
      trafficMultiplier: 1.55,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3d414b',
      awningColor: '#526578',
      floorTone: '#23262d',
    },
    {
      plotId: 17,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #17',
      x: 47,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 50,
      doorTileY: 43,
      rentPerDay: 230,
      purchaseDeposit: 2050,
      trafficMultiplier: 1.75,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TOPDAN',
      reputation: 50,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#38434a',
      awningColor: '#526578',
      floorTone: '#20272c',
    },
    {
      plotId: 18,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #18',
      x: 57,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 60,
      doorTileY: 43,
      rentPerDay: 270,
      purchaseDeposit: 2450,
      trafficMultiplier: 1.9,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 50,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#333b47',
      awningColor: '#526578',
      floorTone: '#1e242c',
    },
    // New plots #19..#32 filling existing open spaces (old Customs/Auction plaza, south park flank, wholesale side, east block)
    {
      plotId: 19,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #19',
      x: 57,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 60,
      doorTileY: 9,
      rentPerDay: 260,
      purchaseDeposit: 2350,
      trafficMultiplier: 1.85,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 50,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#363f4d',
      awningColor: '#526578',
      floorTone: '#20252e',
    },
    {
      plotId: 20,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #20',
      x: 47,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 50,
      doorTileY: 17,
      rentPerDay: 240,
      purchaseDeposit: 2150,
      trafficMultiplier: 1.8,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TOPDAN',
      reputation: 48,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#38434a',
      awningColor: '#526578',
      floorTone: '#21282d',
    },
    {
      plotId: 21,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #21',
      x: 57,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 60,
      doorTileY: 17,
      rentPerDay: 250,
      purchaseDeposit: 2250,
      trafficMultiplier: 1.85,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 50,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3a414c',
      awningColor: '#526578',
      floorTone: '#22262e',
    },
    {
      plotId: 22,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #22',
      x: 57,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 60,
      doorTileY: 30,
      rentPerDay: 185,
      purchaseDeposit: 1620,
      trafficMultiplier: 1.5,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TOPDAN',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#39444a',
      awningColor: '#526578',
      floorTone: '#222a2e',
    },
    {
      plotId: 23,
      district: 'ARXA_KUCE',
      title: 'Obyekt #23',
      x: 4,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 7,
      doorTileY: 51,
      rentPerDay: 85,
      purchaseDeposit: 720,
      trafficMultiplier: 0.95,
      maxShelves: 4,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'IKINCI_EL',
      reputation: 38,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#373b42',
      awningColor: '#526578',
      floorTone: '#23252a',
    },
    {
      plotId: 24,
      district: 'ARXA_KUCE',
      title: 'Obyekt #24',
      x: 14,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 17,
      doorTileY: 51,
      rentPerDay: 105,
      purchaseDeposit: 880,
      trafficMultiplier: 1.1,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TEMIR',
      reputation: 40,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#37423e',
      awningColor: '#526578',
      floorTone: '#232a27',
    },
    {
      plotId: 25,
      district: 'MERKEZI_PROSPEKT',
      title: 'Obyekt #25',
      x: 34,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 37,
      doorTileY: 51,
      rentPerDay: 155,
      purchaseDeposit: 1320,
      trafficMultiplier: 1.35,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 42,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3b424c',
      awningColor: '#526578',
      floorTone: '#252930',
    },
    {
      plotId: 26,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #26',
      x: 47,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 50,
      doorTileY: 51,
      rentPerDay: 175,
      purchaseDeposit: 1520,
      trafficMultiplier: 1.45,
      maxShelves: 5,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 45,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#3a424d',
      awningColor: '#526578',
      floorTone: '#232830',
    },
    {
      plotId: 27,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #27',
      x: 57,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 60,
      doorTileY: 51,
      rentPerDay: 205,
      purchaseDeposit: 1780,
      trafficMultiplier: 1.6,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 48,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#363d49',
      awningColor: '#526578',
      floorTone: '#20242c',
    },
    {
      plotId: 28,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #28',
      x: 67,
      y: 17,
      w: 8,
      h: 6,
      doorTileX: 70,
      doorTileY: 17,
      rentPerDay: 280,
      purchaseDeposit: 2550,
      trafficMultiplier: 1.9,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 52,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#343c4a',
      awningColor: '#526578',
      floorTone: '#1f2530',
    },
    {
      plotId: 29,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #29',
      x: 67,
      y: 4,
      w: 8,
      h: 6,
      doorTileX: 70,
      doorTileY: 9,
      rentPerDay: 290,
      purchaseDeposit: 2650,
      trafficMultiplier: 1.95,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 52,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#363f4d',
      awningColor: '#526578',
      floorTone: '#1f2530',
    },
    {
      plotId: 30,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #30',
      x: 67,
      y: 30,
      w: 8,
      h: 6,
      doorTileX: 70,
      doorTileY: 30,
      rentPerDay: 215,
      purchaseDeposit: 1900,
      trafficMultiplier: 1.65,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'TOPDAN',
      reputation: 48,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#38434a',
      awningColor: '#526578',
      floorTone: '#21282d',
    },
    {
      plotId: 31,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #31',
      x: 67,
      y: 43,
      w: 8,
      h: 6,
      doorTileX: 70,
      doorTileY: 43,
      rentPerDay: 265,
      purchaseDeposit: 2400,
      trafficMultiplier: 1.85,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'OYUN_SISTEM',
      reputation: 50,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#343c4a',
      awningColor: '#526578',
      floorTone: '#1f242d',
    },
    {
      plotId: 32,
      district: 'GOMRUK_MEYDANI',
      title: 'Obyekt #32',
      x: 67,
      y: 51,
      w: 8,
      h: 6,
      doorTileX: 70,
      doorTileY: 51,
      rentPerDay: 225,
      purchaseDeposit: 1980,
      trafficMultiplier: 1.7,
      maxShelves: 6,
      ownerId: null,
      ownerName: '',
      branchName: '',
      specialty: 'UMUMI',
      reputation: 48,
      isPlayerOwned: false,
      isRivalBot: false,
      staff: { cashier: false, technician: false, manager: false },
      ledger: mkLedger(),
      roofAlpha: 1,
      wallColor: '#363d49',
      awningColor: '#526578',
      floorTone: '#20242c',
    },
  ];

  for (const p of plots) {
    p.floors = 1;
    p.baseMaxShelves = p.maxShelves;
    p.staffCounts = {};
  }

  // Şərq məhəlləsi: 8 yeni bahalı obyekt (#33–#40)
  const template = plots[11]; // #12
  [83, 93].forEach((x, col) => {
    [4, 17, 30, 43].forEach((y, row) => {
      const plotId = 33 + col * 4 + row;
      plots.push({
        ...template,
        plotId,
        title: `Obyekt #${plotId}`,
        x,
        y,
        doorTileX: x + 3,
        doorTileY: row === 0 ? y + 5 : y,
        rentPerDay: 320 + col * 40 + row * 10,
        purchaseDeposit: 3000 + col * 500 + row * 100,
        staff: { ...template.staff },
        ledger: mkLedger(),
      });
    });
  });

  // İcarə hamı üçün 2.5 dəfə baha
  for (const plot of plots) plot.rentPerDay = Math.round(plot.rentPerDay * 2.5);

  const starter = plots.find((p) => p.plotId === starterPlotId);
  if (starter && localPlayerId) {
    starter.ownerId = localPlayerId;
    starter.ownerName = localPlayerName;
    starter.branchName = `${localPlayerName} #1`;
    starter.isPlayerOwned = true;
    starter.isRivalBot = false;
    starter.awningColor = '#d9822b';
    starter.purchaseDeposit = 0;
  }

  return plots;
}

export function getShopFurniture(plot: ShopPlot, floor = 1): ShopFurniture[] {
  const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
  const backRowY = doorAtBottom ? plot.y + 1 : plot.y + plot.h - 2;
  const midY = doorAtBottom ? plot.y + 3 : plot.y + 2;
  const baseMax = plot.baseMaxShelves ?? plot.maxShelves;
  const floors = Math.max(1, Math.min(3, Math.floor(plot.floors ?? 1)));
  const viewFloor = Math.max(1, Math.min(floors, Math.floor(floor)));
  const stairsTile: ShopFurniture = { kind: 'STAIRS', tx: plot.x + 1, ty: backRowY };

  if (viewFloor === 2) {
    return [
      stairsTile,
      { kind: 'TEST_BENCH', tx: plot.x + 2, ty: backRowY },
      { kind: 'STORAGE_CABINET', tx: plot.x + 6, ty: backRowY },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 2, ty: midY, shelfIndex: baseMax },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 3, ty: midY, shelfIndex: baseMax + 1 },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 5, ty: midY, shelfIndex: baseMax + 2 },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 6, ty: midY, shelfIndex: baseMax + 3 },
    ];
  }

  if (viewFloor === 3) {
    return [
      stairsTile,
      { kind: 'PC_BUILDER', tx: plot.x + 3, ty: backRowY },
      { kind: 'STORAGE_CABINET', tx: plot.x + 6, ty: backRowY },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 2, ty: midY, shelfIndex: baseMax + 4 },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 3, ty: midY, shelfIndex: baseMax + 5 },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 5, ty: midY, shelfIndex: baseMax + 6 },
      { kind: 'DISPLAY_SHELF', tx: plot.x + 6, ty: midY, shelfIndex: baseMax + 7 },
    ];
  }

  const shelves: ShopFurniture[] = [];

  const shelfCoords = doorAtBottom
    ? [
        { tx: plot.x + 2, ty: plot.y + 3 },
        { tx: plot.x + 3, ty: plot.y + 3 },
        { tx: plot.x + 5, ty: plot.y + 3 },
        { tx: plot.x + 6, ty: plot.y + 3 },
        { tx: plot.x + 5, ty: plot.y + 2 },
        { tx: plot.x + 6, ty: plot.y + 2 },
      ]
    : [
        { tx: plot.x + 2, ty: plot.y + 2 },
        { tx: plot.x + 3, ty: plot.y + 2 },
        { tx: plot.x + 5, ty: plot.y + 2 },
        { tx: plot.x + 6, ty: plot.y + 2 },
        { tx: plot.x + 5, ty: plot.y + 3 },
        { tx: plot.x + 6, ty: plot.y + 3 },
      ];

  for (let i = 0; i < Math.min(baseMax, shelfCoords.length); i++) {
    shelves.push({
      kind: 'DISPLAY_SHELF',
      tx: shelfCoords[i].tx,
      ty: shelfCoords[i].ty,
      shelfIndex: i,
    });
  }

  const out: ShopFurniture[] = [
    { kind: 'CASH_COUNTER', tx: plot.x + 1, ty: midY },
    { kind: 'TEST_BENCH', tx: plot.x + 2, ty: backRowY },
    { kind: 'PC_BUILDER', tx: plot.x + 4, ty: backRowY },
    { kind: 'STORAGE_CABINET', tx: plot.x + 6, ty: backRowY },
    ...shelves,
  ];
  if (floors >= 2) {
    out.unshift(stairsTile);
  }
  return out;
}

export interface NeighborhoodMapData {
  tiles: TileType[][];
  solid: boolean[][];
  props: WorldProp[];
}

export function buildNeighborhoodMap(plots: ShopPlot[]): NeighborhoodMapData {
  const tiles: TileType[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => 0 as TileType)
  );
  const solid: boolean[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => false)
  );

  const fillRect = (x: number, y: number, w: number, h: number, t: TileType) => {
    for (let ry = y; ry < y + h; ry++) {
      for (let rx = x; rx < x + w; rx++) {
        if (ry >= 0 && ry < MAP_ROWS && rx >= 0 && rx < MAP_COLS) {
          tiles[ry][rx] = t;
        }
      }
    }
  };

  // Sidewalks covering main city blocks
  fillRect(2, 2, MAP_COLS - 3, MAP_ROWS - 4, 2);

  // Main horizontal avenue (y 12..14)
  fillRect(0, 12, MAP_COLS, 3, 1);
  // Second horizontal avenue (y 25..27)
  fillRect(0, 25, MAP_COLS, 3, 1);
  // Third horizontal avenue (y 38..40) separating Wholesale Depot from Row 4 shops
  fillRect(0, 38, MAP_COLS, 3, 1);
  // Vertical connecting road (x 43..45)
  fillRect(43, 0, 3, MAP_ROWS, 1);
  // Şərq məhəlləsinə gedən yol (x 78..80)
  fillRect(78, 0, 3, MAP_ROWS, 1);
  // Yeni cənub və şərq yolları
  for (const a of AVENUE_ROWS.slice(3)) fillRect(0, a, MAP_COLS, 3, 1);
  fillRect(113, 0, 3, MAP_ROWS, 1);
  // West vertical alley road (x 1..2)
  fillRect(1, 0, 2, MAP_ROWS, 1);

  // Crosswalks
  for (let i = 12; i <= 14; i++) {
    tiles[i][8] = 7;
    tiles[i][18] = 7;
    tiles[i][28] = 7;
    tiles[i][38] = 7;
    tiles[i][50] = 7;
    tiles[i][60] = 7;
    tiles[i][70] = 7;
    tiles[i][88] = 7;
    tiles[i][98] = 7;
  }
  for (let i = 25; i <= 27; i++) {
    tiles[i][8] = 7;
    tiles[i][18] = 7;
    tiles[i][28] = 7;
    tiles[i][38] = 7;
    tiles[i][50] = 7;
    tiles[i][60] = 7;
    tiles[i][70] = 7;
    tiles[i][88] = 7;
    tiles[i][98] = 7;
  }
  for (let i = 38; i <= 40; i++) {
    tiles[i][8] = 7;
    tiles[i][18] = 7;
    tiles[i][28] = 7;
    tiles[i][38] = 7;
    tiles[i][50] = 7;
    tiles[i][60] = 7;
    tiles[i][70] = 7;
    tiles[i][88] = 7;
    tiles[i][98] = 7;
  }

  // Green park border south
  fillRect(0, 51, MAP_COLS, 7, 0);

  // Back Alley concrete zone (above south park)
  fillRect(3, 43, 10, 7, 10);

  // Wholesale Depot building (x 47..55, y 29..35)
  const ws = MAP_ZONES[0];
  fillRect(ws.x, ws.y, ws.w, ws.h, 8);
  for (let ry = ws.y; ry < ws.y + ws.h; ry++) {
    for (let rx = ws.x; rx < ws.x + ws.w; rx++) {
      const border = ry === ws.y || ry === ws.y + ws.h - 1 || rx === ws.x || rx === ws.x + ws.w - 1;
      if (border) {
        tiles[ry][rx] = 3;
        solid[ry][rx] = true;
      }
    }
  }
  tiles[ws.doorTileY!][ws.doorTileX!] = 6;
  solid[ws.doorTileY!][ws.doorTileX!] = false;
  tiles[ws.doorTileY! + 1][ws.doorTileX!] = 5;
  tiles[ws.doorTileY! - 1][ws.doorTileX!] = 5;

  // Build all 32 shop plots
  for (const plot of plots) {
    fillRect(plot.x, plot.y, plot.w, plot.h, 4);
    const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
    for (let ry = plot.y; ry < plot.y + plot.h; ry++) {
      for (let rx = plot.x; rx < plot.x + plot.w; rx++) {
        const isTop = ry === plot.y;
        const isBottom = ry === plot.y + plot.h - 1;
        const isLeft = rx === plot.x;
        const isRight = rx === plot.x + plot.w - 1;
        if (isTop || isBottom || isLeft || isRight) {
          if (rx === plot.doorTileX && ry === plot.doorTileY) {
            tiles[ry][rx] = 6;
            solid[ry][rx] = false;
          } else if (
            (doorAtBottom && isBottom && rx > plot.x + 1 && rx < plot.x + plot.w - 1) ||
            (!doorAtBottom && isTop && rx > plot.x + 1 && rx < plot.x + plot.w - 1)
          ) {
            tiles[ry][rx] = 5;
            solid[ry][rx] = true;
          } else {
            tiles[ry][rx] = 3;
            solid[ry][rx] = true;
          }
        }
      }
    }
  }

  for (const h of HOUSES) {
    fillRect(h.x, h.y, h.w, h.h, 3);
    fillRect(h.x + 1, h.y + 1, h.w - 2, h.h - 2, 4);
    for (let ry = h.y; ry < h.y + h.h; ry++) {
      for (let rx = h.x; rx < h.x + h.w; rx++) {
        solid[ry][rx] = rx === h.x || rx === h.x + h.w - 1 || ry === h.y || ry === h.y + h.h - 1;
      }
    }
    const doorX = h.x + Math.floor(h.w / 2);
    tiles[h.y + h.h - 1][doorX] = 6;
    solid[h.y + h.h - 1][doorX] = false;
  }

  // Props (trees, lamps, benches, trucks, shady spot)
  const props: WorldProp[] = [
    // Streetlamps along Avenue 1
    { kind: 'LAMP', tx: 5, ty: 11 },
    { kind: 'LAMP', tx: 15, ty: 11 },
    { kind: 'LAMP', tx: 25, ty: 11 },
    { kind: 'LAMP', tx: 35, ty: 11 },
    { kind: 'LAMP', tx: 48, ty: 11 },
    { kind: 'LAMP', tx: 63, ty: 11 },
    { kind: 'LAMP', tx: 72, ty: 11 },
    { kind: 'LAMP', tx: 11, ty: 15 },
    { kind: 'LAMP', tx: 21, ty: 15 },
    { kind: 'LAMP', tx: 31, ty: 15 },
    { kind: 'LAMP', tx: 41, ty: 15 },
    { kind: 'LAMP', tx: 54, ty: 15 },
    { kind: 'LAMP', tx: 64, ty: 15 },
    { kind: 'LAMP', tx: 74, ty: 15 },
    // Streetlamps along Avenue 2
    { kind: 'LAMP', tx: 11, ty: 28 },
    { kind: 'LAMP', tx: 21, ty: 28 },
    { kind: 'LAMP', tx: 31, ty: 28 },
    { kind: 'LAMP', tx: 41, ty: 28 },
    { kind: 'LAMP', tx: 54, ty: 28 },
    { kind: 'LAMP', tx: 64, ty: 28 },
    { kind: 'LAMP', tx: 73, ty: 28 },
    // Streetlamps along Avenue 3
    { kind: 'LAMP', tx: 6, ty: 41 },
    { kind: 'LAMP', tx: 16, ty: 41 },
    { kind: 'LAMP', tx: 26, ty: 41 },
    { kind: 'LAMP', tx: 36, ty: 41 },
    { kind: 'LAMP', tx: 48, ty: 41 },
    { kind: 'LAMP', tx: 58, ty: 41 },
    { kind: 'LAMP', tx: 73, ty: 41 },

    // Trees & Benches (kept strictly clear of all 32 plots, roads, park, and wholesale)
    { kind: 'TREE', tx: 12, ty: 2 },
    { kind: 'TREE', tx: 22, ty: 2 },
    { kind: 'TREE', tx: 32, ty: 2 },
    { kind: 'TREE', tx: 42, ty: 2 },
    { kind: 'TREE', tx: 55, ty: 2 },
    { kind: 'TREE', tx: 65, ty: 2 },
    { kind: 'TREE', tx: 75, ty: 2 },
    { kind: 'TREE', tx: 75, ty: 24 },
    { kind: 'TREE', tx: 75, ty: 49 },
    { kind: 'TREE', tx: 12, ty: 55 },
    { kind: 'BENCH', tx: 12, ty: 24 },
    { kind: 'BENCH', tx: 55, ty: 24 },
    { kind: 'BENCH', tx: 68, ty: 24 },
    { kind: 'TRASH', tx: 12, ty: 42 },
    { kind: 'VAN', tx: 52, ty: 36 },

    // Back-alley shady vendors (4 distinct night-market dealers)
    { kind: 'SHADY_SPOT', tx: 5, ty: 45, label: 'GPU QAÇAQÇISI', dealerId: 'gpu' },
    { kind: 'SHADY_SPOT', tx: 9, ty: 45, label: 'CPU / PLATA', dealerId: 'cpu' },
    { kind: 'SHADY_SPOT', tx: 5, ty: 48, label: 'RAM / PSU / DISK', dealerId: 'core' },
    { kind: 'SHADY_SPOT', tx: 9, ty: 48, label: 'GECƏ HURDASI', dealerId: 'scrap' },
    { kind: 'CRATE', tx: 4, ty: 44 },
    { kind: 'CRATE', tx: 11, ty: 44 },

    // Məhəllə Parkı (exact same 10x7 size as Back Alley: x=23..32, y=50..56)
    { kind: 'LAMP', tx: 23, ty: 50 },
    { kind: 'LAMP', tx: 32, ty: 50 },
    { kind: 'LAMP', tx: 23, ty: 56 },
    { kind: 'LAMP', tx: 32, ty: 56 },
    { kind: 'FOUNTAIN', tx: 27, ty: 53, label: 'FƏVVARƏ' },
    { kind: 'PARK_SPOT', tx: 24, ty: 51, label: 'BƏXT ÇARXI · 150₼', parkActivityId: 'wheel' },
    { kind: 'PARK_SPOT', tx: 30, ty: 51, label: 'RETRO ARKADA · 80₼', parkActivityId: 'arcade' },
    { kind: 'PARK_SPOT', tx: 24, ty: 55, label: 'KAFE & ÇAY · 60₼', parkActivityId: 'cafe' },
    { kind: 'PARK_SPOT', tx: 30, ty: 55, label: 'HƏDƏF TİR · 100₼', parkActivityId: 'shoot' },
  ];

  // Mark solid props
  for (const p of props) {
    if (p.kind === 'TREE' || p.kind === 'TRUCK' || p.kind === 'VAN' || p.kind === 'CRATE') {
      if (p.ty >= 0 && p.ty < MAP_ROWS && p.tx >= 0 && p.tx < MAP_COLS) {
        solid[p.ty][p.tx] = true;
      }
      if (p.kind === 'TRUCK') {
        for (let dx = 0; dx < 4; dx++) {
          for (let dy = 0; dy < 2; dy++) {
            solid[p.ty + dy][p.tx + dx] = true;
          }
        }
      }
      if (p.kind === 'VAN') {
        solid[p.ty][p.tx + 1] = true;
      }
    }
    if (p.kind === 'FOUNTAIN') {
      solid[p.ty][p.tx] = true;
      solid[p.ty][p.tx + 1] = true;
    }
  }

  return { tiles, solid, props };
}

export function isPointInPlot(plot: ShopPlot, px: number, py: number): boolean {
  const tx = px / TILE_SIZE;
  const ty = py / TILE_SIZE;
  return tx >= plot.x && tx <= plot.x + plot.w && ty >= plot.y && ty <= plot.y + plot.h;
}

export function getPlotAtPixel(plots: ShopPlot[], px: number, py: number): ShopPlot | null {
  for (const p of plots) {
    if (isPointInPlot(p, px, py)) return p;
  }
  return null;
}

export function getDoorEntryPixel(plot: ShopPlot): { x: number; y: number } {
  const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
  return {
    x: (plot.doorTileX + 0.5) * TILE_SIZE,
    y: (plot.doorTileY + (doorAtBottom ? 1.15 : -0.45)) * TILE_SIZE,
  };
}

export function getCounterWaitPixel(plot: ShopPlot): { x: number; y: number } {
  const doorAtBottom = plot.doorTileY === plot.y + plot.h - 1;
  const midY = doorAtBottom ? plot.y + 3 : plot.y + 2;
  return {
    x: (plot.x + 1.5) * TILE_SIZE,
    y: (midY + (doorAtBottom ? 1.0 : 1.0)) * TILE_SIZE,
  };
}
