export type PartCategory =
  | 'CPU'
  | 'GPU'
  | 'MOTHERBOARD'
  | 'RAM'
  | 'STORAGE'
  | 'PSU'
  | 'CASE_COOLER';

export type SocketType = 'AM4' | 'AM5' | 'LGA1200' | 'LGA1700';
export type RamType = 'DDR4' | 'DDR5';
export type FormFactor = 'mATX' | 'ATX';
export type PsuQuality = 'NONAME' | 'BRONZE' | 'GOLD' | 'PLATINUM';

export type FaultType =
  | 'NONE'
  | 'DRY_PASTE'
  | 'BLOWN_CAPACITOR'
  | 'BURNT_VRM'
  | 'CORRUPT_BIOS'
  | 'FAKE_SILICON_DIE'
  | 'DEGRADED_VRAM'
  | 'BENT_PINS'
  | 'OXIDIZED_CONTACTS'
  | 'BAD_RAM_CELL'
  | 'CORRUPT_SPD'
  | 'BAD_SECTORS'
  | 'CORRUPT_FIRMWARE'
  | 'UNSTABLE_RAIL'
  | 'DEAD_FAN'
  | 'DUSTY_FILTER'
  | 'BROKEN_PANEL';

export type DistrictId =
  | 'USTALAR_DONGESI'
  | 'MERKEZI_PROSPEKT'
  | 'ARXA_KUCE'
  | 'GOMRUK_MEYDANI';

export type ShopSpecialty = 'UMUMI' | 'TEMIR' | 'OYUN_SISTEM' | 'TOPDAN' | 'IKINCI_EL';

export type CustomerIntent =
  | 'SELL_PART'
  | 'BUY_SHELF'
  | 'ORDER_PC'
  | 'REPAIR_JOB'
  | 'ANGRY_RETURN';

export type CustomerPersonality = 'TELESEN' | 'INADKAR' | 'FIRILDAQCI' | 'SADE';

export type Direction = 'down' | 'up' | 'left' | 'right';

export interface HardwareSpec {
  id: string;
  name: string;
  brand: string;
  category: PartCategory;
  basePrice: number;
  socket?: SocketType;
  ramType?: RamType;
  ramGb?: number;
  ramMhz?: number;
  storageGb?: number;
  storageKind?: 'SATA_SSD' | 'NVME_GEN3' | 'NVME_GEN4' | 'HDD';
  formFactor?: FormFactor;
  vrmTier?: number; // 1 = weak office, 2 = mid, 3 = strong, 4 = flagship
  tdpWatts: number;
  psuWatts?: number;
  psuQuality?: PsuQuality;
  gpuLengthMm?: number;
  maxGpuLengthMm?: number;
  coolingTdp?: number;
  perfScore: number;
  siliconDieCode?: string;
}

export interface MultimeterReading {
  railId: string;
  label: string;
  voltage: string;
  resistance: string;
  healthy: boolean;
  probed: boolean;
  note: string;
}

export interface HardwareItem {
  uid: string;
  specId: string;
  disguisedAsSpecId?: string;
  condition: number; // 0..100
  isUsed: boolean;
  isTested: boolean;
  dieInspected: boolean;
  railsProbed: boolean;
  stressTested: boolean;
  fault: FaultType;
  undocumented: boolean;
  costBasis: number;
  shelfPrice?: number;
  branchPlotId?: number;
  shelfSlotIndex?: number;
  unscrewedScrews?: boolean[];
  readings?: MultimeterReading[];
  stressTempPeak?: number;
  stressArtifacts?: number;
  stressPostPassed?: boolean;
  originNote?: string;
}

export interface PcPartsMap {
  CPU: HardwareItem | null;
  MOTHERBOARD: HardwareItem | null;
  RAM: HardwareItem | null;
  GPU: HardwareItem | null;
  STORAGE: HardwareItem | null;
  PSU: HardwareItem | null;
  CASE_COOLER: HardwareItem | null;
}

export interface PcValidationReport {
  compatible: boolean;
  hardErrors: string[];
  warnings: string[];
  totalWatts: number;
  recommendedPsuWatts: number;
  cpuScore: number;
  gpuScore: number;
  bottleneckPct: number;
  bottleneckSide: 'NONE' | 'CPU' | 'GPU';
  benchmarkScore: number;
  estFps1080p: number;
  estFps1440p: number;
  peakTempC: number;
  stabilityRisk: number; // 0..1
  riskReasons: string[];
}

export interface AssembledPC {
  uid: string;
  name: string;
  parts: PcPartsMap;
  totalWatts: number;
  benchmarkScore: number;
  estFps1080p: number;
  peakTempC: number;
  stabilityRisk: number;
  riskReasons: string[];
  costBasis: number;
  shelfPrice?: number;
  branchPlotId?: number;
  shelfSlotIndex?: number;
}

export interface StaffState {
  cashier: boolean;
  technician: boolean;
  manager: boolean;
  stocker?: boolean;
  assembler?: boolean;
  marketer?: boolean;
  security?: boolean;
  vip_consultant?: boolean;
}

export type StaffRole =
  | 'cashier'
  | 'technician'
  | 'manager'
  | 'stocker'
  | 'assembler'
  | 'marketer'
  | 'security'
  | 'vip_consultant';

export interface PlayerCosmetics {
  ownedShopThemes: string[];
  equippedShopTheme: string;
  ownedSkins: string[];
  equippedSkin: string;
  vizierNoticeSeen?: boolean;
}

export interface BranchLedger {
  todayRevenue: number;
  todayExpense: number;
  totalRevenue: number;
  totalExpense: number;
  salesCount: number;
  repairsCount: number;
}

export interface ShopPlot {
  plotId: number;
  district: DistrictId;
  title: string;
  x: number; // tile x
  y: number; // tile y
  w: number; // tile width
  h: number; // tile height
  doorTileX: number;
  doorTileY: number;
  rentPerDay: number;
  purchaseDeposit: number;
  trafficMultiplier: number;
  maxShelves: number;
  ownerId: string | null;
  ownerName: string;
  branchName: string;
  specialty: ShopSpecialty;
  reputation: number;
  isPlayerOwned: boolean;
  isRivalBot: boolean;
  isDisabled?: boolean;
  floors?: number;
  baseMaxShelves?: number;
  staff: StaffState;
  staffCounts?: Partial<Record<StaffRole, number>>;
  disabledStaff?: Partial<Record<StaffRole, boolean>>;
  ledger: BranchLedger;
  roofAlpha: number;
  wallColor: string;
  awningColor: string;
  floorTone: string;
  themeId?: string;
  hasDetector?: boolean;
}

export interface PoliceOfficerState {
  id: string;
  name: string;
  x: number;
  y: number;
  dir: 'up' | 'down' | 'left' | 'right';
  walkFrame: number;
  speed: number;
  cooldown: number;
  alertTimer: number;
  state: 'PATROL' | 'APPROACHING' | 'INSPECTING' | 'ARRESTING';
  inspectTimer: number;
  arrestThiefId?: string;
  wpIndex: number;
  waypoints: Array<{ x: number; y: number }>;
}

export interface SaboteurNPC {
  id: string;
  plotId: number;
  x: number;
  y: number;
  dir: 'up' | 'down' | 'left' | 'right';
  walkFrame: number;
  state: 'FLEEING' | 'CAUGHT' | 'ESCORTED';
  stolenLabel: string;
  stolenItem?: HardwareItem;
  stolenCash: number;
  escapeX: number;
  escapeY: number;
  carPos?: { x: number; y: number };
  arrestTimer: number;
}

export interface PcRequirement {
  purpose: string;
  minBenchmark: number;
  minRamGb: number;
  budget: number;
  preferredCategory?: 'GAMING' | 'WORKSTATION' | 'OFFICE';
}

export interface CustomerNPC {
  id: string;
  name: string;
  x: number; // pixel x
  y: number; // pixel y
  vx: number;
  vy: number;
  dir: Direction;
  walkFrame: number;
  targetX: number;
  targetY: number;
  waypoints: Array<{ x: number; y: number }>;
  targetPlotId: number;
  state: 'WALKING_TO_SHOP' | 'WAITING_COUNTER' | 'BROWSING_SHELF' | 'LEAVING' | 'STROLLING';
  intent: CustomerIntent;
  personality: CustomerPersonality;
  budget: number;
  offeredItem?: HardwareItem;
  askingPrice?: number;
  minAcceptablePrice?: number;
  discoveredFaults: FaultType[];
  pcRequirement?: PcRequirement;
  repairReward?: number;
  angryReturnReason?: string;
  angryRefundAmount?: number;
  patience: number; // 0..100
  maxPatience: number;
  dialogue: string;
  paletteIndex: number;
  waitTimer: number;
}

export interface DelayedReturnEvent {
  id: string;
  customerName: string;
  targetPlotId: number;
  triggerDay: number;
  triggerMinute: number;
  reason: string;
  refundAmount: number;
}

export interface MarketNewsEvent {
  id: string;
  day: number;
  title: string;
  description: string;
  multipliers: Partial<Record<PartCategory, number>>;
  stockMultiplier: number;
  expiresDay: number;
}

export interface AuctionLot {
  id: string;
  day: number;
  title: string;
  manifestClues: string[];
  items: HardwareItem[];
  estimatedValue: number;
  currentBid: number;
  highestBidderId: string;
  highestBidderName: string;
  status: 'PENDING' | 'LIVE' | 'SOLD';
  endsAtGameMinute: number;
  timeRemainingSec: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  dir: Direction;
  walkFrame: number;
  currentPlotId: number | null;
  activeFloor?: number;
  branchCount: number;
  reputation: number;
  accentColor: string;
  skinId?: string;
  shopThemeId?: string;
  lastSeen: number;
  isBot?: boolean;
}

export interface PublicListing {
  id: string;
  plotId: number;
  ownerId: string;
  ownerName: string;
  item?: HardwareItem;
  assembledPc?: AssembledPC;
  shelfSlotIndex?: number;
  price: number;
  createdAt: number;
}

export interface TradeMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'CHAT' | 'TRADE' | 'AUCTION' | 'SYSTEM';
  timestamp: number;
}

export interface MissionStep {
  id: string;
  title: string;
  hint: string;
  done: boolean;
}

export interface WorkshopSupplies {
  thermalPaste: number;
  capacitors: number;
  mosfets: number;
}

export interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  dir: Direction;
  walkFrame: number;
  cash: number;
  reputation: number; // 0..100
  inventory: HardwareItem[];
  assembledPCs: AssembledPC[];
  supplies: WorkshopSupplies;
  activeBenchItemUid: string | null;
  activePlotId: number | null;
  speed: number;
  loanDaysRemaining?: number;
  dailyCalloutsDone?: number;
  cosmetics?: PlayerCosmetics;
  rtx5090EventCount?: number;
  bankLoanBalance?: number;
  claimedTransferIds?: string[];
  bankHistory?: BankTransferRecord[];
  economyNotice?: {
    version: string;
    title?: string;
    oldCash: number;
    newCash: number;
    reason: string;
  } | null;
  stats: {
    inspectedCount: number;
    fakesCaught: number;
    repairedCount: number;
    pcsBuilt: number;
    partsSold: number;
    partsBought: number;
    branchesOpened: number;
    auctionsWon: number;
    raidsFined: number;
  };
  missions: MissionStep[];
}

export type InteractTargetType =
  | 'CASH_COUNTER'
  | 'TEST_BENCH'
  | 'PC_BUILDER'
  | 'STORAGE_CABINET'
  | 'DISPLAY_SHELF'
  | 'FLOOR_STAIRS'
  | 'RIVAL_SHELF'
  | 'PLOT_SIGN'
  | 'WHOLESALE_DESK'
  | 'BANK_DESK'
  | 'CUSTOMS_TRUCK'
  | 'SHADY_DEALER'
  | 'PARK_ATTRACTION'
  | 'BENCH_REST'
  | 'CATCH_THIEF'
  | 'RTX_5090_STAND';

export type ParkActivityId = 'wheel' | 'arcade' | 'cafe' | 'shoot';

export interface InteractTarget {
  type: InteractTargetType;
  label: string;
  subLabel: string;
  x: number;
  y: number;
  plotId?: number;
  shelfIndex?: number;
  listingId?: string;
  dealerId?: string;
  parkActivityId?: ParkActivityId;
  thiefId?: string;
}

export interface GameSnapshot {
  version: number;
  _rev?: number;
  savedAt: number;
  day: number;
  gameMinutes: number; // 480 = 08:00, 1380 = 23:00
  player: PlayerState;
  plots: ShopPlot[];
  marketMultipliers: Record<PartCategory, number>;
  activeNews: MarketNewsEvent | null;
  pendingReturns: DelayedReturnEvent[];
  rivalListings: PublicListing[];
  tradeMessages: TradeMessage[];
}

export type NetworkMode = 'ONLINE_SUPABASE' | 'HYBRID_LOCAL';

export interface NetworkStatus {
  mode: NetworkMode;
  connected: boolean;
  label: string;
  url: string;
  onlinePlayers: number;
  lastSyncAt: number | null;
  error?: string;
}

export interface MapZone {
  id: 'WHOLESALE' | 'BANK' | 'CUSTOMS' | 'BACK_ALLEY' | 'PARK';
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  doorTileX?: number;
  doorTileY?: number;
}

export interface SeasonResetReward {
  seasonId: number;
  endedSeasonId: number;
  oldScore: number;
  newScore: number;
  pointsCut: number;
  cashReward: number;
}

export interface LeaderboardEntry {
  accountId?: string;
  username: string;
  skinId?: string;
  score: number;
  cash: number;
  reputation: number;
  branchesCount: number;
  pcsBuilt: number;
  repairedCount: number;
  fakesCaught: number;
  inspectedCount: number;
  partsSold: number;
  auctionsWon: number;
  day: number;
  updatedAt?: string;
}

export interface FriendEntry {
  accountId: string;
  username: string;
  skinId: string;
  unreadCount: number;
  lastMessage: string | null;
  lastAt: string | null;
}

export interface FriendRequestEntry {
  requestId: string;
  accountId: string;
  username: string;
  skinId: string;
  createdAt: string;
}

export interface FriendListState {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export interface DirectMessageEntry {
  id: string;
  senderId: string;
  senderName?: string;
  receiverId: string;
  body: string;
  createdAt: string;
}

export interface GameIdeaEntry {
  id: string;
  accountId?: string;
  username: string;
  skinId?: string;
  hasIdeaSkin?: boolean;
  title: string;
  bodyHtml: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type TransferKind = 'NORMAL' | 'DEBT' | 'GIFT';

export interface MoneyTransferPayload {
  id: string;
  fromId: string;
  fromName: string;
  toId?: string;
  toUsername: string;
  amount: number;
  kind?: TransferKind;
  dueDate?: string;
  note?: string;
  timestamp: number;
}

export interface BankTransferRecord {
  id: string;
  direction: 'SENT' | 'RECEIVED';
  peerName: string;
  amount: number;
  kind?: TransferKind;
  dueDate?: string;
  settled?: boolean;
  warnedSoon?: boolean;
  penalized?: boolean;
  note?: string;
  timestamp: number;
}
