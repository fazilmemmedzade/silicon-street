import { getSpec } from '../data/hardwareCatalog';
import { findPath } from '../systems/Pathfinding';
import {
  MAP_COLS,
  MAP_ROWS,
  MAP_ZONES,
  MAX_BRANCHES_PER_ACCOUNT,
  NeighborhoodMapData,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  buildNeighborhoodMap,
  createInitialPlots,
  getAquaparkSlideGeometry,
  getDoorEntryPixel,
  getPlotAtPixel,
  getShopFurniture,
  sampleCubicBezier,
} from '../data/neighborhoodMap';
import { soundEngine } from '../audio/SoundEngine';
import { WorldRenderer } from '../graphics/Renderer';
import { AuthResult, FounderAccountRow, SupabaseService } from '../net/SupabaseService';
import {
  getOfferAcceptanceChance,
  spawnAngryReturnCustomer,
  spawnCustomerForPlot,
  updateCustomerMovement,
} from '../systems/CustomerAISystem';
import {
  computeMultipliersFromNews,
  computeSharedWorldTime,
  generateNewWholesaleItem,
  generateUsedHardwareItem,
  nextUid,
  rollDailyNews,
} from '../systems/EconomySystem';
import { CATEGORY_FAULTS, createMultimeterReadings, estimateItemMarketValue } from '../systems/DiagnosticsSystem';
import { censorProfanity } from '../systems/ProfanityFilter';
import {
  buildAssembledPC,
  estimateAssembledPcSalePrice,
  planOrderBuild,
  planUltimateBuild,
  resolveBuildWithInventory,
  validatePcBuild,
} from '../systems/PcBuilderSystem';
import {
  FLOOR_NAMES_AZ,
  STAFF_DEFINITIONS,
  getBaseMaxShelves,
  getBranchDepositCost,
  getEffectiveDailyRent,
  getEffectiveMaxShelves,
  getEffectivePlotDailySalary,
  getFloorSaleBonusMultiplier,
  getFloorTrafficMultiplier,
  getFloorUpgradeStatus,
  getNewBranchUnlockStatus,
  getShopFloors,
  getStaffCount,
  getStaffHireCost,
  getStaffMaxForPlot,
} from '../systems/ShopProgressionSystem';
import { clearGameSnapshot, loadGameSnapshot, saveGameSnapshot } from '../systems/SaveSystem';
import {
  AssembledPC,
  CustomerNPC,
  DelayedReturnEvent,
  DirectMessageEntry,
  FriendEntry,
  FriendListState,
  GameIdeaEntry,
  HardwareItem,
  InteractTarget,
  LeaderboardEntry,
  MarketNewsEvent,
  MoneyTransferPayload,
  NetworkStatus,
  PartCategory,
  PcPartsMap,
  PlayerState,
  PoliceOfficerState,
  PublicListing,
  RemotePlayerState,
  SaboteurNPC,
  ShopPlot,
  StaffRole,
  TradeMessage,
  TransferKind,
} from '../types/models';
import { renderPcBuilderModal } from '../ui/PcBuilderModal';
import {
  ErpTab,
  getShadyDealTerms,
  renderErpModal,
  renderLeaderboardModal,
  renderNavigationModal,
  renderNetworkModal,
  renderRivalShopModal,
  renderShadyDealerModal,
  renderWholesaleModal,
} from '../ui/ShopManagerModal';
import { renderParkModal } from '../ui/ParkModal';
import { ParkActivityId, SeasonResetReward } from '../types/models';
import { CatalogTab, renderHardwareGuideModal } from '../ui/HardwareGuideModal';
import { StoreTab, renderStyleStoreModal } from '../ui/StyleStoreModal';
import { renderRtx5090EventModal } from '../ui/Rtx5090EventModal';
import {
  RTX_5090_FIXED_PRICE,
  RTX_5090_SKIN_ID,
  RTX_5090_TARGET_COUNT,
  RTX_5090_THEME_ID,
  formatCountdownAz,
  getRtx5090EventRemainingMs,
  isRtx5090EventActive,
} from '../data/eventConfig';
import { FriendsTab, renderFriendsModal } from '../ui/FriendsModal';
import { BankTab, MAX_BANK_LOAN, renderBankModal } from '../ui/BankModal';
import { IdeasTab, renderIdeasModal } from '../ui/IdeasModal';
import { LIGHTBULB_SVG, renderSkinMiniPreviewHtml, renderThemeMiniPreviewHtml, SNOWFLAKE_SVG, VIZIER_CROWN_SVG } from '../ui/AvatarPreview';
import {
  PLAYER_SKINS,
  SHOP_THEMES,
  getPlayerSkin,
  getShopTheme,
  isWinterGiftActive,
} from '../data/cosmeticsCatalog';
import { GAME_VERSION, LATEST_RELEASE, RELEASE_HISTORY } from '../data/releaseNotes';
import { renderWorkbenchModal } from '../ui/WorkbenchModal';
import { Icons } from '../ui/Icons';
import {
  GuideStep,
  getOnboardingStepsForPlot,
  hasSeenOnboardingGuide,
  markOnboardingGuideSeen,
} from '../ui/OnboardingGuide';

type ModalKind =
  | 'NONE'
  | 'WORKBENCH_ITEM'
  | 'CUSTOMER_NEGOTIATION'
  | 'PC_BUILDER'
  | 'ERP'
  | 'CATALOG'
  | 'STORE'
  | 'NAV'
  | 'WHOLESALE'
  | 'SHADY'
  | 'PARK'
  | 'RIVAL_SHOP'
  | 'NETWORK'
  | 'LEADERBOARD'
  | 'BANK'
  | 'FRIENDS'
  | 'IDEAS'
  | 'GIFT'
  | 'UPDATE_NOTICE'
  | 'RELEASE_NOTES'
  | 'RTX_5090_EVENT'
  | 'SEASON_REWARD'
  | 'SETTINGS';

/** Hərf düymələri fiziki mövqeyinə görə oxunur (AZ düzülüşündə W → Ü problemi olmasın). */
function keyName(e: KeyboardEvent): string {
  return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private renderer: WorldRenderer;
  private supabase: SupabaseService;

  private map: NeighborhoodMapData;
  private plots: ShopPlot[];
  private player: PlayerState;
  private customers: CustomerNPC[] = [];
  private botRivals: RemotePlayerState[] = [];
  private remoteOnlinePlayers: RemotePlayerState[] = [];
  private rivalListings: PublicListing[] = [];
  private pendingReturns: DelayedReturnEvent[] = [];
  private tradeMessages: TradeMessage[] = [];
  private shadyInventories: Record<string, HardwareItem[]> = {};
  private activeShadyDealerId = 'gpu';
  private activeParkActivityId: ParkActivityId = 'wheel';
  private parkDispose: (() => void) | null = null;
  private policeBannerTimer: number | null = null;
  private speedBoostTimer = 0;
  private speedBoostMult = 1;
  private aquaSlideState: {
    t: number;
    dur: number;
    p0: { x: number; y: number };
    p1: { x: number; y: number };
    p2: { x: number; y: number };
    p3: { x: number; y: number };
  } | null = null;
  private aquaSlideCooldown = 0;
  private aquaSplashTimer = 0;
  private activeNews: MarketNewsEvent | null = null;
  private marketMultipliers: Record<PartCategory, number>;

  private day = 1;
  private lastProcessedWorldDay = 0;
  private gameMinutes = 540; // 09:00
  private timeSec = 0;
  private lastTs = 0;
  private spawnTimer = 2;
  private saveTimer = 0;
  private autoSaleTimer = 5.5;
  private techAutoTimer = 18;
  private stockerAutoTimer = 4.5;
  private assemblerAutoTimer = 11;
  private raidCheckedToday = false;
  private lastShadyOpen: boolean | null = null;
  private sittingBench: { returnX: number; returnY: number } | null = null;
  private saboteurs: SaboteurNPC[] = [];
  private saboteurTimer = 55;
  private callingPoliceTimer = 0;
  private lastPlayerPlotId: number | null = null;
  private policeOfficers: PoliceOfficerState[] = [
    {
      id: 'police-1',
      name: 'Polis · Əli',
      x: 29 * TILE_SIZE + 16,
      y: 24.45 * TILE_SIZE,
      dir: 'right',
      walkFrame: 0,
      speed: 52,
      cooldown: 0,
      alertTimer: 0,
      state: 'PATROL',
      inspectTimer: 0,
      wpIndex: 1,
      waypoints: [
        { x: 25 * TILE_SIZE + 16, y: 24.45 * TILE_SIZE },
        { x: 49 * TILE_SIZE + 16, y: 24.45 * TILE_SIZE },
        { x: 49 * TILE_SIZE + 16, y: 28.5 * TILE_SIZE },
        { x: 25 * TILE_SIZE + 16, y: 28.5 * TILE_SIZE },
      ],
    },
    {
      id: 'police-2',
      name: 'Polis · Tural',
      x: 31 * TILE_SIZE + 16,
      y: 37.45 * TILE_SIZE,
      dir: 'left',
      walkFrame: 0,
      speed: 54,
      cooldown: 0,
      alertTimer: 0,
      state: 'PATROL',
      inspectTimer: 0,
      wpIndex: 0,
      waypoints: [
        { x: 27 * TILE_SIZE + 16, y: 37.45 * TILE_SIZE },
        { x: 27 * TILE_SIZE + 16, y: 41.5 * TILE_SIZE },
        { x: 51 * TILE_SIZE + 16, y: 41.5 * TILE_SIZE },
        { x: 51 * TILE_SIZE + 16, y: 37.45 * TILE_SIZE },
      ],
    },
    {
      id: 'police-3',
      name: 'Polis · Kamran',
      x: 65 * TILE_SIZE + 16,
      y: 24.45 * TILE_SIZE,
      dir: 'right',
      walkFrame: 0,
      speed: 52,
      cooldown: 0,
      alertTimer: 0,
      state: 'PATROL',
      inspectTimer: 0,
      wpIndex: 1,
      waypoints: [
        { x: 59 * TILE_SIZE + 16, y: 24.45 * TILE_SIZE },
        { x: 103 * TILE_SIZE + 16, y: 24.45 * TILE_SIZE },
        { x: 103 * TILE_SIZE + 16, y: 28.5 * TILE_SIZE },
        { x: 59 * TILE_SIZE + 16, y: 28.5 * TILE_SIZE },
      ],
    },
    {
      id: 'police-4',
      name: 'Polis · Rəşad',
      x: 39 * TILE_SIZE + 16,
      y: 49.45 * TILE_SIZE,
      dir: 'left',
      walkFrame: 0,
      speed: 50,
      cooldown: 0,
      alertTimer: 0,
      state: 'PATROL',
      inspectTimer: 0,
      wpIndex: 1,
      waypoints: [
        { x: 31 * TILE_SIZE + 16, y: 49.45 * TILE_SIZE },
        { x: 49 * TILE_SIZE + 16, y: 49.45 * TILE_SIZE },
        { x: 49 * TILE_SIZE + 16, y: 41.5 * TILE_SIZE },
        { x: 20 * TILE_SIZE + 16, y: 41.5 * TILE_SIZE },
      ],
    },
  ];
  private running = false;
  private unreadChatCount = 0;
  private leaderboardEntries: LeaderboardEntry[] = [];
  private leaderboardLoading = false;

  private cameraX = 0;
  private cameraY = 0;
  private zoom = 1.5;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private moveTarget: { x: number; y: number } | null = null;
  private movePath: { x: number; y: number }[] = [];
  private minimapTimer = 0;
  private modalRenderTimer = 0;
  private isLowPowerMobile =
    typeof window !== 'undefined' &&
    (window.innerWidth <= 820 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
  private combinedRemotePlayers: RemotePlayerState[] = [];
  private interactTarget: InteractTarget | null = null;

  private activeModal: ModalKind = 'NONE';
  private lastRenderedModal: ModalKind = 'NONE';
  private toastTimer: number | null = null;
  private notificationsEnabled = (() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('silicon_street_notifications_enabled') === '1';
    } catch {
      return false;
    }
  })();
  private activeErpTab: ErpTab = 'BRANCHES';
  private activeCatalogTab: CatalogTab = 'BASICS';
  private activeStoreTab: StoreTab = 'DAILY_SHOP';
  private pendingSeasonReward: SeasonResetReward | null = null;
  private desktopMenuOpen = false;
  private founderAccounts: FounderAccountRow[] = [];
  private founderLoading = false;
  private pendingOgGift = false;
  private pendingWinterGift = false;
  private pendingStarterGift = false;
  private pendingGithubNotice = false;
  private pendingIdeaNotice = false;
  private pendingVizierNotice = false;
  private pendingUpdateNotice = false;
  private activeFriendsTab: FriendsTab = 'FRIENDS';
  private activeIdeasTab: IdeasTab = 'SUBMIT';
  private activeBankTab: BankTab = 'TRANSFER';
  private bankAccounts: LeaderboardEntry[] = [];
  private bankLoading = false;
  private bankSending = false;
  private bankSelectedUsername: string | null = null;
  private bankSearchQuery = '';
  private bankAmountDraft = '';
  private bankNoteDraft = '';
  private bankKindDraft: TransferKind = 'NORMAL';
  private bankDueDateDraft = '';
  private bankLoanAmountDraft = '';
  private bankRepayAmountDraft = '';
  private bankError: string | null = null;
  private debtCheckTimer = 5;
  private myIdeas: GameIdeaEntry[] = [];
  private founderIdeas: GameIdeaEntry[] = [];
  private ideasLoading = false;
  private friendsState: FriendListState = { friends: [], incoming: [], outgoing: [] };
  private friendsLoading = false;
  private activeChatFriend: FriendEntry | null = null;
  private dmMessages: DirectMessageEntry[] = [];
  private dmLoading = false;
  private activeShopFloor = 1;
  private lastFloorSwitcherKey = '';
  private activeBenchItemUid: string | null = null;
  private activeCustomerId: string | null = null;
  private activeRivalPlotId: number | null = null;
  private guideActive = false;
  private guideStepIndex = 0;
  private guideSteps: GuideStep[] = getOnboardingStepsForPlot();
  private savedPreGuideZoom = 1.5;
  private authMode: 'LOGIN' | 'REGISTER' = 'LOGIN';
  private pendingSession: AuthResult | null = null;
  private starterPlotId = 1;
  private activeWaypoint: { label: string; x: number; y: number; color: string } | null = null;
  private mobileDrawerOpen = false;
  private activePcParts: PcPartsMap = {
    CPU: null,
    MOTHERBOARD: null,
    RAM: null,
    GPU: null,
    STORAGE: null,
    PSU: null,
    CASE_COOLER: null,
  };
  private networkStatus: NetworkStatus;

  constructor() {
    this.canvas = document.getElementById('world-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.renderer = new WorldRenderer();

    // Initialize default preview backdrop until authenticated
    const localId = '';
    const localName = '';
    this.plots = createInitialPlots(localId, localName, 0);
    this.map = buildNeighborhoodMap(this.plots);
    for (const cop of this.policeOfficers) {
      const safe = this.snapToWalkable(cop.x, cop.y);
      cop.x = safe.x;
      cop.y = safe.y;
    }
    this.player = this.createStarterPlayer('guest', 'Qonaq', 1);
    const initTime = computeSharedWorldTime(Date.now());
    this.day = initTime.day;
    this.lastProcessedWorldDay = initTime.day;
    this.gameMinutes = initTime.gameMinutes;
    this.activeNews = rollDailyNews(this.day);
    this.marketMultipliers = computeMultipliersFromNews(this.activeNews);
    this.pendingReturns = [];
    this.rivalListings = this.createInitialRivalListings();
    this.tradeMessages = [
      {
        id: 'sys-init',
        senderId: 'system',
        senderName: 'Məhəllə',
        text: 'Xoş gəldin! İlk satıcı müştəri kassa önünə yaxınlaşır.',
        kind: 'SYSTEM',
        timestamp: Date.now(),
      },
    ];

    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.refreshShadyStock();
    this.initBotRivals();

    this.supabase = new SupabaseService({
      onRemotePlayersChange: (players) => {
        this.remoteOnlinePlayers = players;
        for (const rp of players) {
          const theme = getShopTheme(rp.shopThemeId ?? 'classic');
          for (const plot of this.plots) {
            if (plot.ownerId === rp.id && !plot.isPlayerOwned) {
              plot.wallColor = theme.wallColor;
              plot.awningColor = theme.awningColor;
              plot.floorTone = theme.floorTone;
              plot.themeId = theme.id;
            }
          }
        }
      },
      onTradeMessage: (msg, isHistory) => this.pushTradeMessage(msg, false, Boolean(isHistory)),
      onPlotClaimed: (plotId, ownerId, ownerName, branchName, floors) => {
        const plot = this.plots.find((p) => p.plotId === plotId);
        if (!plot) return;
        if (typeof floors === 'number' && floors >= 1) {
          plot.floors = Math.max(1, Math.min(3, Math.floor(floors)));
          plot.maxShelves = getEffectiveMaxShelves(plot);
        }
        if (ownerId === this.player.id) {
          plot.ownerId = ownerId;
          plot.ownerName = ownerName;
          plot.branchName = branchName;
          plot.isPlayerOwned = true;
          plot.isRivalBot = false;
          this.applyEquippedShopTheme();
        } else {
          plot.ownerId = ownerId;
          plot.ownerName = ownerName;
          plot.branchName = branchName;
          plot.isPlayerOwned = false;
          plot.isRivalBot = false;
          const rp = this.remoteOnlinePlayers.find((x) => x.id === ownerId);
          const theme = getShopTheme(rp?.shopThemeId ?? 'classic');
          plot.wallColor = theme.wallColor;
          plot.awningColor = theme.awningColor;
          plot.floorTone = theme.floorTone;
          plot.themeId = theme.id;
        }
      },
      onPlotFloorsChanged: (plotId, floors) => {
        const plot = this.plots.find((p) => p.plotId === plotId);
        if (!plot) return;
        plot.floors = Math.max(1, Math.min(3, Math.floor(floors)));
        plot.maxShelves = getEffectiveMaxShelves(plot);
        if (this.player.activePlotId === plotId) {
          this.renderFloorSwitcher();
        }
      },
      onPlotReleased: (plotId) => {
        const plot = this.plots.find((p) => p.plotId === plotId);
        if (!plot) return;
        plot.isPlayerOwned = false;
        plot.isRivalBot = false;
        plot.isDisabled = false;
        plot.ownerId = null;
        plot.ownerName = '';
        plot.branchName = '';
        plot.floors = 1;
        plot.maxShelves = getEffectiveMaxShelves(plot);
        plot.staff = { cashier: false, technician: false, manager: false, stocker: false, assembler: false };
        plot.disabledStaff = {};
        plot.wallColor = '#36414f';
        plot.awningColor = '#526578';
        plot.floorTone = '#2a241d';
        plot.themeId = undefined;
      },
      onGithubSkinChanged: (targetUsername, granted) => {
        if (targetUsername.trim().toLowerCase() !== this.player.name.trim().toLowerCase()) return;
        const cos = this.ensureCosmetics();
        if (granted) {
          if (!cos.ownedSkins.includes('github_contrib')) cos.ownedSkins.push('github_contrib');
          if (!cos.ownedShopThemes.includes('github_hq')) cos.ownedShopThemes.push('github_hq');
          this.pendingGithubNotice = true;
          this.updateGiftButtonVisibility();
          soundEngine.cashChime();
          this.toast('Founder sənə GitHub Töhfəçisi skin və dükan mövzusu verdi!', 'ok');
          if (this.activeModal === 'NONE') {
            this.openModal('GIFT');
          }
        } else {
          cos.ownedSkins = cos.ownedSkins.filter((id) => id !== 'github_contrib');
          cos.ownedShopThemes = cos.ownedShopThemes.filter((id) => id !== 'github_hq');
          this.pendingGithubNotice = false;
          this.updateGiftButtonVisibility();
          if (cos.equippedSkin === 'github_contrib') cos.equippedSkin = 'classic';
          if (cos.equippedShopTheme === 'github_hq') {
            cos.equippedShopTheme = 'classic';
            this.applyEquippedShopTheme();
          }
          this.toast('GitHub Töhfəçisi skini geri alındı.', 'info');
        }
        this.supabase.broadcastPlayer(
          this.player,
          this.plots.filter((p) => p.isPlayerOwned).length,
          true,
          this.activeShopFloor
        );
        if (this.activeModal === 'STORE') this.renderActiveModal();
        this.save(true);
      },
      onIdeaSkinChanged: (targetUsername, granted) => {
        if (targetUsername.trim().toLowerCase() !== this.player.name.trim().toLowerCase()) return;
        const cos = this.ensureCosmetics();
        if (granted) {
          if (!cos.ownedSkins.includes('idea_innovator')) cos.ownedSkins.push('idea_innovator');
          if (!cos.ownedShopThemes.includes('idea_studio_hq')) cos.ownedShopThemes.push('idea_studio_hq');
          this.pendingIdeaNotice = true;
          this.updateGiftButtonVisibility();
          soundEngine.cashChime();
          this.toast('Founder sənə İdeya İşığı skini və İşıq Studiyası filialı verdi!', 'ok');
          if (this.activeModal === 'NONE') {
            this.openModal('GIFT');
          }
        } else {
          cos.ownedSkins = cos.ownedSkins.filter((id) => id !== 'idea_innovator');
          cos.ownedShopThemes = cos.ownedShopThemes.filter((id) => id !== 'idea_studio_hq');
          this.pendingIdeaNotice = false;
          this.updateGiftButtonVisibility();
          if (cos.equippedSkin === 'idea_innovator') cos.equippedSkin = 'classic';
          if (cos.equippedShopTheme === 'idea_studio_hq') {
            cos.equippedShopTheme = 'classic';
            this.applyEquippedShopTheme();
          }
          this.toast('İdeya İşığı skini geri alındı.', 'info');
        }
        this.supabase.broadcastPlayer(
          this.player,
          this.plots.filter((p) => p.isPlayerOwned).length,
          true,
          this.activeShopFloor
        );
        if (this.activeModal === 'STORE') this.renderActiveModal();
        this.save(true);
      },
      onIdeaSubmitted: (ev) => {
        if (!this.isFounderUser()) return;
        soundEngine.click();
        this.toast(`Yeni fikir (@${ev.username}): ${ev.title}`, 'info');
        void this.refreshIdeasState();
      },
      onListingAdded: (listing) => {
        if (listing.ownerId === this.player.id) return;
        const slotIdx =
          listing.shelfSlotIndex ??
          listing.item?.shelfSlotIndex ??
          listing.assembledPc?.shelfSlotIndex;
        this.rivalListings = this.rivalListings.filter(
          (l) =>
            l.id !== listing.id &&
            !(
              l.plotId === listing.plotId &&
              slotIdx !== undefined &&
              (l.shelfSlotIndex ?? l.item?.shelfSlotIndex ?? l.assembledPc?.shelfSlotIndex) === slotIdx
            )
        );
        this.rivalListings.push(listing);
        if (this.activeModal === 'RIVAL_SHOP' && this.activeRivalPlotId === listing.plotId) {
          this.renderActiveModal();
        }
      },
      onListingsSynced: (listings) => {
        const botIds = new Set(
          this.plots.filter((p) => p.isRivalBot).map((p) => p.ownerId ?? '')
        );
        const botsOnly = this.rivalListings.filter((l) => botIds.has(l.ownerId));
        this.rivalListings = [...botsOnly, ...listings.filter((l) => l.ownerId !== this.player.id)];
        if (this.activeModal === 'RIVAL_SHOP') this.renderActiveModal();
      },
      onFriendEvent: (ev) => {
        if (ev.targetAccountId !== this.player.id) return;
        void this.refreshFriendsState();
        if (ev.kind === 'REQUEST') {
          soundEngine.click();
          this.toast(`${ev.fromUsername} sənə dostluq istəyi göndərdi! [F]`, 'info');
        } else if (ev.kind === 'ACCEPT') {
          soundEngine.cashChime();
          this.toast(`${ev.fromUsername} dostluq istəyini qəbul etdi!`, 'ok');
        }
      },
      onDirectMessage: (msg) => {
        if (msg.receiverId !== this.player.id) return;
        if (
          this.activeModal === 'FRIENDS' &&
          this.activeChatFriend?.accountId === msg.senderId
        ) {
          if (!this.dmMessages.some((m) => m.id === msg.id)) {
            this.dmMessages.push(msg);
          }
          soundEngine.click();
          this.renderActiveModal();
          void this.supabase.fetchDirectMessages(msg.senderId);
          return;
        }
        soundEngine.click();
        this.showDmNotification(msg);
        void this.refreshFriendsState();
      },
      onListingRemoved: (listingId, ownerId, buyerId) => {
        this.rivalListings = this.rivalListings.filter((l) => l.id !== listingId);
        if (this.activeModal === 'RIVAL_SHOP') this.renderActiveModal();
        if (
          ownerId === this.player.id &&
          buyerId &&
          !['npc', 'removed', 'owner_removed', 'raid', 'quick_sell', 'cleanup'].includes(buyerId)
        ) {
          void this.processPendingPlayerSales();
        }
      },
      onPlayerRenamed: ({ accountId, oldUsername, newUsername }) => {
        for (const p of this.plots) {
          if (p.ownerId === accountId) {
            p.ownerName = newUsername;
            if (p.branchName === oldUsername) {
              p.branchName = newUsername;
            } else if (oldUsername && p.branchName.startsWith(`${oldUsername} #`)) {
              p.branchName = `${newUsername}${p.branchName.slice(oldUsername.length)}`;
            }
          }
        }
        for (const rp of this.remoteOnlinePlayers) {
          if (rp.id === accountId) rp.name = newUsername;
        }
        for (const l of this.rivalListings) {
          if (l.ownerId === accountId) l.ownerName = newUsername;
        }
        if (this.activeModal === 'RIVAL_SHOP') this.renderActiveModal();
        if (this.activeModal === 'LEADERBOARD') void this.refreshLeaderboard();
      },
      onStatusChange: (status) => {
        this.networkStatus = status;
        this.updateHud();
      },
      onStaleSave: () => {
        soundEngine.errorBuzz();
        this.toast('Hesab başqa cihaz/tabda yenilənib! Dəyişiklikləri qorumaq üçün səhifəni yenilə.', 'danger');
      },
      onMoneyTransfer: (transfer) => this.handleIncomingMoneyTransfer(transfer),
    });
    this.networkStatus = this.supabase.getStatus();

    this.mountHudIcons();
    this.bindEvents();
    this.handleResize();
    this.syncBusyUiClass();
    this.updateHud();
    this.renderChat();
    this.renderMissions();
    void this.checkSavedAuthSession();
  }

  private async checkSavedAuthSession(): Promise<void> {
    const res = await this.supabase.resumeSession();
    if (res.ok && res.username) {
      this.pendingSession = res;
      const resumeBox = document.getElementById('auth-resume-box');
      const authForm = document.getElementById('auth-form');
      const resumeBtn = document.getElementById('btn-resume-session');
      if (resumeBtn) resumeBtn.textContent = `Davam et (@${res.username})`;
      if (resumeBox) resumeBox.style.display = 'flex';
      if (authForm) authForm.style.display = 'none';
    }
  }

  private mountHudIcons(): void {
    const setIcon = (id: string, svg: string) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = svg;
    };
    setIcon('icon-cash', Icons.cash);
    setIcon('icon-rep', Icons.star);
    setIcon('icon-clock', Icons.clock);
    setIcon('icon-compass', Icons.compass);
    setIcon('icon-mob-compass', Icons.compass);
    setIcon('icon-mob-menu', Icons.menu);
    setIcon('icon-desk-menu', Icons.menu);
    setIcon('icon-desk-chat', Icons.chat);
    setIcon('icon-desk-guide', Icons.target);
    setIcon('icon-desk-logout', Icons.logout);
    setIcon('icon-gift', Icons.gift);
    setIcon('icon-shop', Icons.shop);
    setIcon('icon-catalog', Icons.catalog);
    setIcon('icon-store', Icons.store);
    setIcon('icon-trophy', Icons.trophy);
    setIcon('icon-friends', Icons.users);
    setIcon('icon-bulb', Icons.bulb);
    setIcon('icon-notes', Icons.notes);
    setIcon('icon-code', Icons.code);
    setIcon('icon-globe', Icons.globe);
    setIcon('icon-settings', Icons.settings);
    setIcon('icon-target', Icons.target);
    setIcon('icon-alert', Icons.alert);
    setIcon('icon-chat', Icons.chat);
    // Mobile menu drawer icons
    setIcon('icon-mob-shop', Icons.shop);
    setIcon('icon-mob-catalog', Icons.catalog);
    setIcon('icon-mob-store', Icons.store);
    setIcon('icon-mob-gift', Icons.gift);
    setIcon('icon-mob-trophy', Icons.trophy);
    setIcon('icon-mob-friends', Icons.users);
    setIcon('icon-mob-bulb', Icons.bulb);
    setIcon('icon-mob-notes', Icons.notes);
    setIcon('icon-mob-code', Icons.code);
    setIcon('icon-mob-nav', Icons.compass);
    setIcon('icon-mob-chat', Icons.chat);
    setIcon('icon-mob-guide', Icons.target);
    setIcon('icon-mob-globe', Icons.globe);
    setIcon('icon-mob-settings', Icons.settings);
    setIcon('icon-mob-logout', Icons.logout);
  }

  private createStarterPlayer(id: string, name: string, starterPlotId: number): PlayerState {
    const inv: HardwareItem[] = [
      generateNewWholesaleItem('cpu-r5-5600', 225),
      generateNewWholesaleItem('mb-b550-tomahawk', 235),
      generateNewWholesaleItem('ram-16-d4-3200', 62),
      generateNewWholesaleItem('st-nvme-500', 68),
      generateNewWholesaleItem('psu-550-bronze', 80),
      generateNewWholesaleItem('cc-mesh-matx', 108),
      generateNewWholesaleItem('gpu-rx-6600', 312),
      {
        uid: nextUid('bench-broken'),
        specId: 'gpu-rtx-2060',
        condition: 48,
        isUsed: true,
        isTested: false,
        dieInspected: false,
        railsProbed: false,
        stressTested: false,
        fault: 'BLOWN_CAPACITOR',
        undocumented: false,
        costBasis: 95,
      },
    ];
    inv[0].originNote = 'Başlanğıc stok';

    const plot = this.plots.find((p) => p.plotId === starterPlotId) ?? this.plots[0];
    const spawnX = (plot.x + plot.w / 2) * TILE_SIZE;
    const spawnY = (plot.y + plot.h / 2 + 0.5) * TILE_SIZE;

    return {
      id,
      name,
      x: spawnX,
      y: spawnY,
      dir: 'down',
      walkFrame: 0,
      cash: 2450,
      reputation: 50,
      inventory: inv,
      assembledPCs: [],
      supplies: { thermalPaste: 4, capacitors: 4, mosfets: 3 },
      activeBenchItemUid: null,
      activePlotId: starterPlotId,
      speed: 148,
      stats: {
        inspectedCount: 0,
        fakesCaught: 0,
        repairedCount: 0,
        pcsBuilt: 0,
        partsSold: 0,
        partsBought: 0,
        branchesOpened: 1,
        auctionsWon: 0,
        raidsFined: 0,
      },
      missions: [
        { id: 'm1', title: 'İlk detalı yoxla və al [E]', hint: '', done: false },
        { id: 'm2', title: 'Sadə təmir et', hint: '', done: false },
        { id: 'm3', title: 'Vitrində ilk satış et [I]', hint: '', done: false },
        { id: 'm4', title: 'Detalları tanı · Kataloq [K]', hint: '', done: false },
        { id: 'm5', title: 'İlk kompüteri yığ [B]', hint: '', done: false },
        { id: 'm6', title: '2-ci filialı aç [I]', hint: '', done: false },
      ],
    };
  }

  private createInitialRivalListings(): PublicListing[] {
    const rivalPlots = this.plots.filter((p) => p.isRivalBot);
    const out: PublicListing[] = [];
    for (const rp of rivalPlots) {
      for (let i = 0; i < 3; i++) {
        const it = generateUsedHardwareItem({ allowFake: false, tier: i === 0 ? 'HIGH' : 'MID' });
        it.isTested = true;
        it.fault = 'NONE';
        it.condition = 86;
        it.shelfSlotIndex = i;
        it.branchPlotId = rp.plotId;
        const price = Math.round(estimateItemMarketValue(it, this.marketMultipliers ?? { CPU: 1, GPU: 1, MOTHERBOARD: 1, RAM: 1, STORAGE: 1, PSU: 1, CASE_COOLER: 1 }, true) * 1.06);
        out.push({
          id: nextUid('lst'),
          plotId: rp.plotId,
          ownerId: rp.ownerId ?? 'bot',
          ownerName: rp.ownerName,
          item: it,
          price,
          createdAt: Date.now(),
        });
      }
    }
    return out;
  }

  private initBotRivals(): void {
    const rivalPlots = this.plots.filter((p) => p.isRivalBot);
    this.botRivals = rivalPlots.map((p, idx) => ({
      id: p.ownerId ?? `bot-${idx}`,
      name: p.ownerName,
      x: (p.doorTileX + 0.5) * TILE_SIZE,
      y: (p.doorTileY + (p.doorTileY === p.y + p.h - 1 ? 2.5 : -2)) * TILE_SIZE,
      dir: 'down',
      walkFrame: 0,
      currentPlotId: p.plotId,
      branchCount: 1,
      reputation: p.reputation,
      accentColor: p.awningColor,
      lastSeen: Date.now(),
      isBot: true,
    }));
  }

  private refreshShadyStock(): void {
    const heavyFaults = ['BURNT_VRM', 'BLOWN_CAPACITOR', 'CORRUPT_BIOS'] as const;
    const mkShady = (
      specId: string,
      heavyFault?: (typeof heavyFaults)[number] | 'CORRUPT_SPD' | 'NONE'
    ): HardwareItem => {
      const f = heavyFault ?? (Math.random() < 0.55 ? heavyFaults[Math.floor(Math.random() * heavyFaults.length)] : 'NONE');
      const cond = f === 'NONE' ? 84 + Math.floor(Math.random() * 14) : 20 + Math.floor(Math.random() * 22);
      return {
        uid: nextUid('shady'),
        specId,
        condition: cond,
        isUsed: true,
        isTested: false,
        dieInspected: false,
        railsProbed: false,
        stressTested: false,
        fault: f,
        undocumented: true,
        costBasis: 0,
      };
    };

    // 1) GPU Qaçaqçısı — RTX 5090, 5080, 4090, 4070 / RX 7800 XT
    this.shadyInventories.gpu = [
      mkShady('gpu-rtx-5090', heavyFaults[Math.floor(Math.random() * 3)]),
      mkShady('gpu-rtx-5090', Math.random() < 0.45 ? 'NONE' : 'BLOWN_CAPACITOR'),
      mkShady('gpu-rtx-5080'),
      mkShady('gpu-rtx-4090'),
      mkShady(Math.random() < 0.5 ? 'gpu-rtx-4070' : 'gpu-rx-7800xt', 'NONE'),
    ];

    // 2) Fləqman CPU & Ana Plata satıcısı
    this.shadyInventories.cpu = [
      mkShady('cpu-r9-9950x3d', Math.random() < 0.5 ? 'NONE' : 'CORRUPT_BIOS'),
      mkShady('cpu-ultra-9-285k'),
      mkShady('cpu-i9-14900ks'),
      mkShady('mb-x870e-apex', 'BURNT_VRM'),
      mkShady('mb-z890-godlike', Math.random() < 0.5 ? 'NONE' : 'BLOWN_CAPACITOR'),
    ];

    // 3) Yüksək RAM / Disk / PSU / Custom Loop satıcısı
    this.shadyInventories.core = [
      mkShady('ram-128-d5-6800', Math.random() < 0.5 ? 'NONE' : 'CORRUPT_SPD'),
      mkShady('st-nvme-4tb-gen5', Math.random() < 0.5 ? 'BLOWN_CAPACITOR' : 'NONE'),
      mkShady('psu-1600-titanium', 'NONE'),
      mkShady('cc-custom-loop', 'NONE'),
      mkShady('ram-64-d5-6400', 'NONE'),
    ];

    // 4) Gecə Hurdası — qarışıq çox xarab fləqman/yüksək mallar (ən ucuz)
    this.shadyInventories.scrap = Array.from({ length: 5 }, (_, idx) => {
      if (idx < 3) {
        const it = generateUsedHardwareItem({
          allowFake: false,
          forceUndocumented: true,
          tier: 'FLAGSHIP',
        });
        const catPool = CATEGORY_FAULTS[getSpec(it.specId).category];
        it.fault = catPool[idx % catPool.length];
        it.condition = 20 + Math.floor(Math.random() * 20);
        it.undocumented = true;
        return it;
      }
      return generateUsedHardwareItem({
        allowFake: true,
        forceUndocumented: true,
        tier: 'HIGH',
      });
    });
  }

  private async enterWithSession(auth: AuthResult): Promise<void> {
    if (!auth.ok || !auth.accountId || !auth.username) return;
    const starterId = auth.starterPlotId ?? 1;
    this.starterPlotId = starterId;

    // Fetch authoritative server ownership of all plots FIRST so nobody steals another player's shop
    const serverBranches = await this.supabase.fetchAllBranches();
    const useServerOwnership = this.supabase.isCloudConfigured();
    this.plots = createInitialPlots(auth.accountId, auth.username, useServerOwnership ? 0 : starterId);

    for (const row of serverBranches) {
      const p = this.plots.find((x) => x.plotId === row.plot_id);
      if (!p) continue;
      p.ownerId = row.owner_id;
      p.ownerName = row.owner_name;
      p.branchName = row.branch_name;
      p.isPlayerOwned = row.owner_id === auth.accountId;
      p.isRivalBot = false;
      p.floors = Math.max(1, Math.min(3, Math.floor(row.floors ?? 1)));
      p.maxShelves = getEffectiveMaxShelves(p);
      p.awningColor = p.isPlayerOwned ? '#d9822b' : '#2ea043';
    }
    const firstOwnedPlot = this.plots.find((p) => p.isPlayerOwned);
    this.starterPlotId = firstOwnedPlot ? firstOwnedPlot.plotId : starterId;

    // Load cloud save if exists, else local save matching this exact accountId, else fresh starter
    const localSnap = loadGameSnapshot();
    const snap =
      auth.saveJson ??
      (localSnap && localSnap.player.id === auth.accountId ? localSnap : null);
    this.supabase.setCloudSaveRev(auth.saveJson?._rev ?? 0);

    if (snap && snap.player) {
      this.player = snap.player;
      this.player.id = auth.accountId;
      this.player.name = auth.username;
      this.pendingReturns = snap.pendingReturns ?? [];
      // Restore owned branch staff, disabled states & ledgers only for plots still owned by this account
      for (const savedPlot of snap.plots ?? []) {
        const cur = this.plots.find((p) => p.plotId === savedPlot.plotId && p.isPlayerOwned);
        if (cur) {
          cur.staff = savedPlot.staff ?? cur.staff;
          cur.staffCounts = savedPlot.staffCounts ? { ...savedPlot.staffCounts } : {};
          cur.floors = Math.max(1, Math.min(3, Math.floor(savedPlot.floors ?? 1)));
          cur.baseMaxShelves = savedPlot.baseMaxShelves ?? cur.baseMaxShelves ?? cur.maxShelves;
          cur.maxShelves = getEffectiveMaxShelves(cur);
          // Legacy disable toggle was removed in favor of full release/fire; clear stuck flags on load.
          cur.disabledStaff = {};
          cur.isDisabled = false;
          cur.ledger = savedPlot.ledger ?? cur.ledger;
        }
      }
      if (!this.player.cosmetics) {
        this.player.cosmetics = {
          ownedShopThemes: ['classic'],
          equippedShopTheme: 'classic',
          ownedSkins: ['classic'],
          equippedSkin: 'classic',
        };
      }
      this.syncServerExclusiveCosmetics(auth.grantedSkins ?? [], auth.grantedShopThemes ?? []);
      this.applyEquippedShopTheme();
    } else {
      this.player = this.createStarterPlayer(auth.accountId, auth.username, starterId);
      this.pendingReturns = [];
      this.pendingStarterGift = true;
      this.syncServerExclusiveCosmetics(auth.grantedSkins ?? [], auth.grantedShopThemes ?? []);
      this.applyEquippedShopTheme();
    }

    await this.supabase.syncServerClock();
    const sharedTime = computeSharedWorldTime(this.supabase.getAuthoritativeNowMs());
    this.day = sharedTime.day;
    this.lastProcessedWorldDay = sharedTime.day;
    this.gameMinutes = sharedTime.gameMinutes;
    this.activeNews = rollDailyNews(this.day);
    this.marketMultipliers = computeMultipliersFromNews(this.activeNews);

    this.pendingOgGift = Boolean(auth.ogGiftPending);
    this.pendingWinterGift = Boolean(auth.winterGiftPending) && isWinterGiftActive();
    this.pendingUpdateNotice = await this.supabase.checkUpdateGiftPending(GAME_VERSION);
    const seasonRes = await this.supabase.checkSeasonReward();
    this.pendingSeasonReward = seasonRes.ok ? (seasonRes.pendingReward ?? null) : null;
    this.updateGiftButtonVisibility();
    this.update5090EventButtonVisibility();

    this.map = buildNeighborhoodMap(this.plots);
    this.rivalListings = this.createInitialRivalListings();
    this.initBotRivals();
    this.customers = [];

    // Spawn a friendly beginner first customer inside THIS player's own starter shop
    const myPlot = this.plots.find((p) => p.plotId === starterId) ?? this.plots.find((p) => p.isPlayerOwned) ?? this.plots[0];
    if (this.isBlocked(this.player.x, this.player.y)) {
      this.player.x = (myPlot.x + myPlot.w / 2) * TILE_SIZE;
      this.player.y = (myPlot.y + myPlot.h / 2 + 0.5) * TILE_SIZE;
    }
    this.guideSteps = getOnboardingStepsForPlot(myPlot);
    const firstCust = spawnCustomerForPlot(myPlot, this.marketMultipliers, 'SELL_PART', this.player.cash, this.getPlayerStage());
    const doorAtBottom = myPlot.doorTileY === myPlot.y + myPlot.h - 1;
    firstCust.x = (myPlot.x + 1.5) * TILE_SIZE;
    firstCust.y = (doorAtBottom ? myPlot.y + 4.1 : myPlot.y + 3.1) * TILE_SIZE;
    firstCust.waypoints = [];
    firstCust.state = 'WAITING_COUNTER';
    firstCust.dir = 'up';
    firstCust.offeredItem = {
      uid: nextUid('starter-ram'),
      specId: 'ram-16-d4-3200',
      condition: 70,
      isUsed: true,
      isTested: false,
      dieInspected: false,
      railsProbed: false,
      stressTested: false,
      fault: 'OXIDIZED_CONTACTS',
      undocumented: false,
      costBasis: 45,
    };
    firstCust.askingPrice = 42;
    firstCust.minAcceptablePrice = 24;
    firstCust.dialogue = 'Salam usta! 16GB RAM satıram, kontaktı bir az tozlanıb, ucuz (42 ₼) verirəm.';
    this.customers.push(firstCust);

    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    if (this.viewW < 820) {
      this.zoom = 1.15;
    }

    const mobTag = document.getElementById('mob-account-tag');
    if (mobTag) mobTag.textContent = `@${censorProfanity(this.player.name)} · ${myPlot.title}`;
    const deskTag = document.getElementById('desk-account-tag');
    if (deskTag) deskTag.textContent = `@${censorProfanity(this.player.name)} · ${myPlot.title}`;

    document.getElementById('title-overlay')?.classList.add('hidden');
    this.syncBusyUiClass();
    soundEngine.unlock();
    soundEngine.click();
    this.updateHud();
    this.renderMissions();
    void this.supabase.connectFromSavedOrEnv(this.player);
    await this.processPendingPlayerSales();
    void this.syncMyShelvesToCloud();

    if (!this.running) {
      this.running = true;
      this.lastTs = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }
    if (!hasSeenOnboardingGuide()) {
      this.openGuide(0);
    }
    if (this.pendingUpdateNotice || this.player.economyNotice) {
      this.openModal('UPDATE_NOTICE');
    } else if (this.pendingSeasonReward) {
      this.openModal('SEASON_REWARD');
    } else if (
      this.pendingWinterGift ||
      this.pendingOgGift ||
      this.pendingStarterGift ||
      this.pendingVizierNotice
    ) {
      this.openModal('GIFT');
    }
    void this.refreshFriendsState();
    if (this.isFounderUser()) {
      void this.refreshIdeasState();
    }
    this.toast(`Xoş gəldin, @${this.player.name}! Dükanın: ${myPlot.title}`, 'ok');
    const localPendingTx = this.supabase.consumeLocalPendingTransfers(
      this.player.id,
      this.player.name
    );
    for (const tx of localPendingTx) {
      this.handleIncomingMoneyTransfer(tx);
    }
    this.checkDebtDeadlines();
  }

  private setWaypoint(dest: 'WHOLESALE' | 'BANK' | 'OWN_SHOP' | 'BACK_ALLEY' | 'PARK' | 'CLEAR'): void {
    if (dest === 'CLEAR') {
      this.activeWaypoint = null;
      this.toast('Yol göstəricisi söndürüldü.', 'info');
      return;
    }
    if (dest === 'WHOLESALE') {
      const ws = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
      this.activeWaypoint = {
        label: 'Topdan Anbar (Pasta / Detal)',
        x: (ws.x + ws.w / 2) * TILE_SIZE,
        y: (ws.y + ws.h / 2) * TILE_SIZE,
        color: '#38bdf8',
      };
      this.toast('Topdan Anbar göstərildi — mavi oxu izlə!', 'ok');
    } else if (dest === 'BANK') {
      const bank = MAP_ZONES.find((z) => z.id === 'BANK');
      if (bank) {
        this.activeWaypoint = {
          label: 'Bank (Pul Köçürməsi / 0% Kredit)',
          x: (bank.x + bank.w / 2) * TILE_SIZE,
          y: (bank.y + bank.h / 2) * TILE_SIZE,
          color: '#f59e0b',
        };
        this.toast('Bank göstərildi — sarı oxu izlə!', 'ok');
      }
    } else if (dest === 'OWN_SHOP') {
      const own = this.plots.find((p) => p.plotId === this.starterPlotId) ?? this.plots.find((p) => p.isPlayerOwned);
      if (own) {
        this.activeWaypoint = {
          label: own.branchName || 'Öz Dükanın',
          x: (own.doorTileX + 0.5) * TILE_SIZE,
          y: (own.doorTileY + 0.5) * TILE_SIZE,
          color: '#f59e0b',
        };
        this.toast('Öz dükanına yol göstərildi.', 'ok');
      }
    } else if (dest === 'PARK') {
      const park = MAP_ZONES.find((z) => z.id === 'PARK');
      if (park) {
        this.activeWaypoint = {
          label: 'Məhəllə Parkı (Əyləncələr)',
          x: (park.x + park.w / 2) * TILE_SIZE,
          y: (park.y + 1.5) * TILE_SIZE,
          color: '#34d399',
        };
        this.toast('Məhəllə Parkına yol göstərildi.', 'ok');
      }
    } else if (dest === 'BACK_ALLEY') {
      const ba = MAP_ZONES.find((z) => z.id === 'BACK_ALLEY')!;
      this.activeWaypoint = {
        label: 'Arxa Küçə (20:00+)',
        x: (ba.x + ba.w / 2) * TILE_SIZE,
        y: (ba.y + 2.5) * TILE_SIZE,
        color: '#f87171',
      };
      this.toast('Arxa Küçəyə yol göstərildi.', 'ok');
    }
  }

  private setDesktopMenu(open: boolean): void {
    this.desktopMenuOpen = open;
    document.getElementById('desktop-menu-popover')?.classList.toggle('open', open);
  }

  private getPlayerStage(): 1 | 2 | 3 {
    const ownedCount = this.plots.filter((p) => p.isPlayerOwned).length;
    const progress = this.player.stats.partsSold + this.player.stats.repairedCount;
    if (progress < 3 && this.player.stats.pcsBuilt === 0 && ownedCount === 1) {
      return 1;
    }
    if (this.player.stats.pcsBuilt < 2 && ownedCount === 1 && this.player.stats.partsSold < 8) {
      return 2;
    }
    return 3;
  }

  private setMobileDrawer(open: boolean): void {
    this.mobileDrawerOpen = open;
    document.getElementById('mobile-drawer')?.classList.toggle('open', open);
    this.syncBusyUiClass();
  }

  private syncBusyUiClass(): void {
    const titleVisible = !document.getElementById('title-overlay')?.classList.contains('hidden');
    const busy =
      titleVisible ||
      this.activeModal !== 'NONE' ||
      this.guideActive ||
      this.mobileDrawerOpen;
    document.getElementById('game-root')?.classList.toggle('ui-busy', busy);
  }

  private bindJoystick(): void {
    const base = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (!base || !knob) return;
    const radius = 46;
    let activeId: number | null = null;

    const update = (e: PointerEvent) => {
      const r = base.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > radius) {
        dx = (dx / len) * radius;
        dy = (dy / len) * radius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyX = dx / radius;
      this.joyY = dy / radius;
    };
    const reset = () => {
      activeId = null;
      this.joyX = 0;
      this.joyY = 0;
      knob.style.transform = 'translate(0px, 0px)';
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      soundEngine.unlock();
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      this.moveTarget = null;
      this.movePath = [];
      update(e);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeId) update(e);
    });
    base.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) reset();
    });
    base.addEventListener('pointercancel', reset);
  }

  private bindEvents(): void {
    this.bindJoystick();
    // Safari: block pinch / double-tap page zoom and rubber-band scrolling
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
      document.addEventListener(ev, (e) => e.preventDefault());
    }
    document.addEventListener(
      'touchmove',
      (e) => {
        if (!(e.target as HTMLElement)?.closest?.('#modal-body, #chat-log, #dm-chat-log, #ideas-editor')) e.preventDefault();
      },
      { passive: false }
    );
    window.addEventListener('resize', () => this.handleResize());

    window.addEventListener('keydown', (e) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.tagName === 'INPUT' || targetEl?.tagName === 'TEXTAREA' || targetEl?.isContentEditable) {
        if (e.key === 'Escape') this.closeModal();
        return;
      }
      if (e.ctrlKey || e.metaKey) return;
      const k = keyName(e);
      if (k === 'escape') {
        if (this.guideActive) {
          this.closeGuide();
          return;
        }
        this.closeModal();
        return;
      }
      if (this.guideActive) {
        if (k === 'arrowright' || k === 'enter' || k === ' ') {
          e.preventDefault();
          this.stepGuide(1);
        } else if (k === 'arrowleft') {
          e.preventDefault();
          this.stepGuide(-1);
        }
        return;
      }
      if (this.activeModal !== 'NONE') return;

      this.keys.add(k);
      if (k === 'e' || k === ' ') {
        e.preventDefault();
        this.triggerInteract();
      } else if (k === 'i' || k === 'tab') {
        e.preventDefault();
        this.openModal('ERP');
      } else if (k === 'b') {
        e.preventDefault();
        this.activeCustomerId = null;
        this.openModal('PC_BUILDER');
      } else if (k === 'k') {
        e.preventDefault();
        this.openModal('CATALOG');
      } else if (k === 'm') {
        e.preventDefault();
        this.openModal('STORE');
      } else if (k === 'n') {
        e.preventDefault();
        this.openModal('NAV');
      } else if (k === 'l') {
        e.preventDefault();
        this.openLeaderboard();
      } else if (k === 'f') {
        e.preventDefault();
        this.openFriends();
      } else if (k === '?' || k === '/' || k === 'h') {
        e.preventDefault();
        this.openGuide(0);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(keyName(e));
    });

    // Pəncərə dəyişəndə basılı qalan düymələri burax və irəliləyişi saxla
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.keys.clear();
        this.save(true);
      }
    });
    window.addEventListener('pagehide', () => this.save(true));

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.75, Math.min(2.25, Number((this.zoom - Math.sign(e.deltaY) * 0.15).toFixed(2))));
    }, { passive: false });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.activeModal !== 'NONE' || !this.running) return;
      soundEngine.unlock();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.activeWaypoint && this.renderer.isPointOnWaypointCancel(sx, sy)) {
        this.activeWaypoint = null;
        this.moveTarget = null;
        this.movePath = [];
        soundEngine.click();
        this.toast('Yol bələdçisi ləğv edildi.', 'info', true);
        return;
      }

      const wx = (sx - this.viewW / 2) / this.zoom + this.cameraX;
      const wy = (sy - this.viewH / 2) / this.zoom + this.cameraY;

      if (this.interactTarget && Math.hypot(wx - this.interactTarget.x, wy - this.interactTarget.y) < 34) {
        this.triggerInteract();
        return;
      }
      this.walkTo(wx, wy);
    });

    this.minimapCanvas.addEventListener('mousedown', (e) => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const wx = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH;
      const wy = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;
      if (this.activeModal !== 'NONE' || this.guideActive || !this.running) return;
      this.walkTo(wx, wy);
    });

    // Auth screen handlers (Login / Register / Resume)
    const tabLogin = document.getElementById('tab-auth-login');
    const tabReg = document.getElementById('tab-auth-register');
    const authSubmitBtn = document.getElementById('btn-auth-submit') as HTMLButtonElement | null;
    const authErr = document.getElementById('auth-error');
    const setAuthMode = (mode: 'LOGIN' | 'REGISTER') => {
      this.authMode = mode;
      tabLogin?.classList.toggle('active', mode === 'LOGIN');
      tabReg?.classList.toggle('active', mode === 'REGISTER');
      if (authSubmitBtn) authSubmitBtn.textContent = mode === 'LOGIN' ? 'Daxil Ol' : 'Qeydiyyatdan Keç';
      if (authErr) authErr.style.display = 'none';
    };
    tabLogin?.addEventListener('click', () => setAuthMode('LOGIN'));
    tabReg?.addEventListener('click', () => setAuthMode('REGISTER'));

    document.getElementById('btn-resume-session')?.addEventListener('click', () => {
      if (this.pendingSession) void this.enterWithSession(this.pendingSession);
    });
    document.getElementById('btn-switch-account')?.addEventListener('click', () => {
      const resumeBox = document.getElementById('auth-resume-box');
      const authForm = document.getElementById('auth-form');
      if (resumeBox) resumeBox.style.display = 'none';
      if (authForm) authForm.style.display = 'flex';
    });

    document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = (document.getElementById('input-player-name') as HTMLInputElement).value.trim();
      const p = (document.getElementById('input-player-pass') as HTMLInputElement).value;
      if (authErr) authErr.style.display = 'none';
      if (authSubmitBtn) {
        authSubmitBtn.disabled = true;
        authSubmitBtn.textContent = 'Yoxlanılır...';
      }
      let res: AuthResult;
      try {
        res =
          this.authMode === 'REGISTER'
            ? await this.supabase.registerAccount(u, p)
            : await this.supabase.loginAccount(u, p);
      } catch {
        res = { ok: false, error: 'Şəbəkə xətası baş verdi. Yenidən cəhd et.' };
      }
      if (authSubmitBtn) {
        authSubmitBtn.disabled = false;
        authSubmitBtn.textContent = this.authMode === 'LOGIN' ? 'Daxil Ol' : 'Qeydiyyatdan Keç';
      }
      if (!res.ok) {
        if (authErr) {
          authErr.textContent = res.error ?? 'Giriş alınmadı.';
          authErr.style.display = 'block';
        }
        soundEngine.errorBuzz();
        return;
      }
      await this.enterWithSession(res);
    });

    document.getElementById('modal-close')?.addEventListener('click', () => this.closeModal());
    document.getElementById('btn-interact-trigger')?.addEventListener('click', () => this.triggerInteract());
    document.getElementById('btn-open-nav')?.addEventListener('click', () => this.openModal('NAV'));
    document.getElementById('btn-mob-nav')?.addEventListener('click', () => {
      this.setMobileDrawer(false);
      this.openModal('NAV');
    });
    document.getElementById('btn-mob-menu')?.addEventListener('click', () => {
      this.setMobileDrawer(!this.mobileDrawerOpen);
    });
    document.getElementById('btn-mob-close')?.addEventListener('click', () => this.setMobileDrawer(false));
    document.querySelectorAll<HTMLButtonElement>('[data-mob]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.mob;
        this.setMobileDrawer(false);
        if (act === 'ERP') this.openModal('ERP');
        else if (act === 'CATALOG') this.openModal('CATALOG');
        else if (act === 'STORE') this.openModal('STORE');
        else if (act === 'EVENT_5090') this.openModal('RTX_5090_EVENT');
        else if (act === 'GIFT') {
          this.openModal(this.pendingUpdateNotice ? 'UPDATE_NOTICE' : 'GIFT');
        }
        else if (act === 'LEADERBOARD') this.openLeaderboard();
        else if (act === 'FRIENDS') this.openFriends();
        else if (act === 'IDEAS') this.openIdeas();
        else if (act === 'NOTES') this.openModal('RELEASE_NOTES');
        else if (act === 'CODE') {
          window.open('https://github.com/fazilmemmedzade/silicon-street', '_blank', 'noopener,noreferrer');
        }
        else if (act === 'NAV') this.openModal('NAV');
        else if (act === 'NET') this.openModal('NETWORK');
        else if (act === 'GUIDE') this.openGuide(0);
        else if (act === 'CHAT') {
          const chatEl = document.getElementById('hud-chat');
          if (chatEl?.classList.contains('open')) this.closeChatDrawer();
          else this.openChatDrawer();
        }
        else if (act === 'SETTINGS') {
          this.openModal('SETTINGS');
        } else if (act === 'LOGOUT') {
          void this.performLogout();
        }
      });
    });
    document.getElementById('btn-open-erp')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openModal('ERP'); });
    document.getElementById('btn-open-catalog')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openModal('CATALOG'); });
    document.getElementById('btn-open-store')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openModal('STORE'); });
    document.getElementById('btn-open-5090')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openModal('RTX_5090_EVENT'); });
    document.getElementById('btn-open-gift')?.addEventListener('click', () => {
      this.setDesktopMenu(false);
      this.openModal(this.pendingUpdateNotice ? 'UPDATE_NOTICE' : 'GIFT');
    });
    document.getElementById('hud-lowcash')?.addEventListener('click', () => {
      this.activeErpTab = 'RECOVERY';
      this.openModal('ERP');
    });
    document.getElementById('hud-objective')?.addEventListener('click', () => {
      const next = this.player.missions.find((m) => !m.done);
      if (!next) return;
      if (next.id === 'm3') { this.activeErpTab = 'INVENTORY'; this.openModal('ERP'); }
      else if (next.id === 'm4') { this.activeCatalogTab = 'BASICS'; this.openModal('CATALOG'); }
      else if (next.id === 'm5') { this.activeCustomerId = null; this.openModal('PC_BUILDER'); }
      else if (next.id === 'm6') { this.activeErpTab = 'BRANCHES'; this.openModal('ERP'); }
      else { this.setWaypoint('OWN_SHOP'); this.toast('Müştəri və ya test stendinə yaxınlaşıb [E] bas.', 'info'); }
    });
    document.getElementById('btn-open-leaderboard')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openLeaderboard(); });
    document.getElementById('btn-open-friends')?.addEventListener('click', () => { this.setDesktopMenu(false); this.openFriends(); });
    document.getElementById('btn-desktop-menu')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setDesktopMenu(!this.desktopMenuOpen);
    });
    document.getElementById('btn-desk-menu-close')?.addEventListener('click', () => this.setDesktopMenu(false));
    document.addEventListener('click', (e) => {
      if (!this.desktopMenuOpen) return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest('#desktop-menu-popover') && !target?.closest('#btn-desktop-menu')) {
        this.setDesktopMenu(false);
      }
    });
    document.querySelectorAll<HTMLButtonElement>('[data-desk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.desk;
        this.setDesktopMenu(false);
        if (act === 'IDEAS') this.openIdeas();
        else if (act === 'NOTES') this.openModal('RELEASE_NOTES');
        else if (act === 'CHAT') {
          const chatEl = document.getElementById('hud-chat');
          if (chatEl?.classList.contains('open')) this.closeChatDrawer();
          else this.openChatDrawer();
        }
        else if (act === 'GUIDE') { this.closeModal(); this.openGuide(0); }
        else if (act === 'SETTINGS') this.openModal('SETTINGS');
        else if (act === 'NET') this.openModal('NETWORK');
        else if (act === 'CODE') {
          window.open('https://github.com/fazilmemmedzade/silicon-street', '_blank', 'noopener,noreferrer');
        }
        else if (act === 'LOGOUT') void this.performLogout();
      });
    });
    document.getElementById('btn-guide-prev')?.addEventListener('click', () => this.stepGuide(-1));
    document.getElementById('btn-guide-next')?.addEventListener('click', () => this.stepGuide(1));
    document.getElementById('btn-guide-skip')?.addEventListener('click', () => this.closeGuide());
    document.getElementById('btn-chat-toggle')?.addEventListener('click', () => this.openChatDrawer());
    document.getElementById('btn-chat-close')?.addEventListener('click', () => this.closeChatDrawer());
    document.getElementById('btn-open-settings')?.addEventListener('click', () => this.openModal('SETTINGS'));

    document.getElementById('chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input') as HTMLInputElement;
      const text = censorProfanity(input.value.trim());
      if (!text) return;
      input.value = '';
      const msg: TradeMessage = {
        id: nextUid('msg'),
        senderId: this.player.id,
        senderName: this.player.name,
        text,
        kind: 'CHAT',
        timestamp: Date.now(),
      };
      this.pushTradeMessage(msg, true);
    });
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isCoarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this.isLowPowerMobile = w <= 820 || isCoarse;
    const maxDpr = this.isLowPowerMobile ? 1.5 : 2;
    const dpr = Math.max(1, Math.min(maxDpr, window.devicePixelRatio || 1));
    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    // Keep minimap crisp at 1x (never 2x/3x wasted pixels!)
    this.minimapCanvas.width = 168;
    this.minimapCanvas.height = 100;
    this.minimapTimer = -1;
    this.modalRenderTimer = -1;
  }

  private loop(ts: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.timeSec += dt;

    this.update(dt);
    this.render();
    requestAnimationFrame((t) => this.loop(t));
  }

  private update(dt: number): void {
    // Global shared world clock synced to server UTC
    const wt = computeSharedWorldTime(this.supabase.getAuthoritativeNowMs());
    this.gameMinutes = wt.gameMinutes;
    if (this.lastProcessedWorldDay === 0) {
      this.lastProcessedWorldDay = wt.day;
      this.day = wt.day;
    } else if (wt.day > this.lastProcessedWorldDay) {
      this.day = wt.day;
      this.lastProcessedWorldDay = wt.day;
      this.onSharedDayRollover();
    }

    // Random daytime inspection raid if holding undocumented items on public display shelves
    if (this.gameMinutes >= 660 && this.gameMinutes <= 1020 && !this.raidCheckedToday) {
      if (Math.random() < dt * 0.015) {
        this.raidCheckedToday = true;
        this.checkInspectionRaid();
      }
    }

    // Check delayed angry customer returns
    for (let i = this.pendingReturns.length - 1; i >= 0; i--) {
      const ev = this.pendingReturns[i];
      if (this.day > ev.triggerDay || (this.day === ev.triggerDay && this.gameMinutes >= ev.triggerMinute)) {
        const plot = this.plots.find((p) => p.plotId === ev.targetPlotId) ?? this.plots[0];
        this.customers.push(spawnAngryReturnCustomer(plot, ev.customerName, ev.reason, ev.refundAmount));
        this.toast(`Qəzəbli müştəri (${ev.customerName}) dükana qayıdır!`, 'danger');
        soundEngine.raidAlert();
        this.pendingReturns.splice(i, 1);
      }
    }

    // Player movement
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
      if (this.speedBoostTimer === 0) {
        this.speedBoostMult = 1;
        this.toast('Kafe sürət bonusu bitdi.', 'info', true);
      }
    }
    if (this.activeModal === 'NONE' && !this.guideActive) {
      this.updatePlayerMovement(dt);
    }

    // Roof fade smoothly when inside any shop (or when onboarding guide reveals a building)
    const nextPlotId = getPlotAtPixel(this.plots, this.player.x, this.player.y)?.plotId ?? null;
    if (nextPlotId !== this.lastPlayerPlotId) {
      if (this.lastPlayerPlotId !== null || nextPlotId !== null) {
        soundEngine.doorBell();
      }
      this.lastPlayerPlotId = nextPlotId;
    }
    this.player.activePlotId = nextPlotId;

    const shadyNow = this.isShadyActive();
    if (this.lastShadyOpen !== null && shadyNow !== this.lastShadyOpen) {
      if (shadyNow) {
        this.toast('Saat 20:00 — Arxa Küçə Gecə Bazarı açıldı! Polis patrulları küçəyə çıxdı.', 'info', true);
      }
    }
    this.lastShadyOpen = shadyNow;

    if (this.callingPoliceTimer > 0) {
      this.callingPoliceTimer = Math.max(0, this.callingPoliceTimer - dt);
    }
    const guideRevealPlot = this.guideActive
      ? this.guideSteps[this.guideStepIndex]?.revealPlotId ?? null
      : null;
    for (const plot of this.plots) {
      const open =
        this.player.activePlotId === plot.plotId || guideRevealPlot === plot.plotId;
      const targetAlpha = open ? 0 : 1;
      plot.roofAlpha += (targetAlpha - plot.roofAlpha) * Math.min(1, dt * 8);
    }

    this.debtCheckTimer -= dt;
    if (this.debtCheckTimer <= 0) {
      this.debtCheckTimer = 30;
      this.checkDebtDeadlines();
    }

    // Spawn customers for active owned plots
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const owned = this.plots.filter((p) => p.isPlayerOwned && !p.isDisabled);
      const emptyOwned = owned.filter(
        (p) => !this.customers.some((c) => c.targetPlotId === p.plotId && c.state !== 'LEAVING')
      );
      this.spawnTimer = emptyOwned.length > 0 ? 3.5 : 6.5 + Math.random() * 4.5;
      if (owned.length > 0 && this.customers.length < owned.length * 4 + 3) {
        const pool = emptyOwned.length > 0 ? emptyOwned : owned;
        const target = pool[Math.floor(Math.random() * pool.length)];
        const floors = getShopFloors(target);
        const marketerCount = this.isStaffActive(target, 'marketer') ? getStaffCount(target, 'marketer') : 0;
        const hasVip = this.isStaffActive(target, 'vip_consultant');
        const mult =
          target.trafficMultiplier *
          getFloorTrafficMultiplier(floors) *
          (this.isStaffActive(target, 'manager') ? 1.45 : 1) *
          (1 + marketerCount * 0.12) *
          (hasVip ? 1.15 : 1);
        const chance = emptyOwned.length > 0 ? 1 : Math.min(0.96, 0.72 * mult);
        if (Math.random() < chance) {
          this.customers.push(spawnCustomerForPlot(target, this.marketMultipliers, undefined, this.player.cash, this.getPlayerStage()));
          if (Math.hypot(this.player.x - (target.doorTileX + 0.5) * TILE_SIZE, this.player.y - (target.doorTileY + 0.5) * TILE_SIZE) < 360) {
            soundEngine.doorBell();
          }
        }
      }
    }

    // Update customers
    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      if (this.guideActive && c.state === 'WAITING_COUNTER') {
        continue;
      }
      const cPlot = this.plots.find((p) => p.plotId === c.targetPlotId);
      const effectiveDt =
        c.state === 'WAITING_COUNTER' && cPlot && this.isStaffActive(cPlot, 'cashier') ? dt * 0.65 : dt;
      const prevState = c.state;
      const despawn = updateCustomerMovement(c, effectiveDt);
      if (despawn) {
        this.customers.splice(i, 1);
        continue;
      }
      if (prevState !== 'WAITING_COUNTER' && c.state === 'WAITING_COUNTER') {
        if (Math.hypot(this.player.x - c.x, this.player.y - c.y) < 280) {
          soundEngine.mumble(c.intent === 'ANGRY_RETURN' ? 'angry' : 'friendly');
        }
      }
      if (c.state === 'WAITING_COUNTER' && c.patience <= 0) {
        this.toast(`${c.name} gözləməkdən bezib getdi.`, 'info', true);
        soundEngine.customerLeave();
        this.sendCustomerAway(c);
      }
    }

    // Automated cashier sales for displayed shelf items & waiting BUY_SHELF customers
    this.autoSaleTimer -= dt;
    if (this.autoSaleTimer <= 0) {
      this.autoSaleTimer = 5.5;
      this.runAutomatedShelfSales();
    }

    // Automated technician diagnostics, repairs & REPAIR_JOB customers
    this.techAutoTimer -= dt;
    if (this.techAutoTimer <= 0) {
      this.techAutoTimer = 18;
      this.runAutomatedTechnicianWork();
    }

    // Automated stocker places ready PCs and clean parts on free shelves
    this.stockerAutoTimer -= dt;
    if (this.stockerAutoTimer <= 0) {
      this.stockerAutoTimer = 4.5;
      this.runAutomatedShelfStocking();
    }

    // Automated assembler runs "Ən Güclünü Al və Yığ"
    this.assemblerAutoTimer -= dt;
    if (this.assemblerAutoTimer <= 0) {
      this.assemblerAutoTimer = 11;
      this.runAutomatedPcAssembly();
    }

    // Gently move bot rivals outside their shops
    for (let i = 0; i < this.botRivals.length; i++) {
      const bot = this.botRivals[i];
      const plot = this.plots.find((p) => p.plotId === bot.currentPlotId);
      if (!plot) continue;
      const anchorX = (plot.doorTileX + 0.5) * TILE_SIZE;
      bot.x = anchorX + Math.sin(this.timeSec * 0.55 + i * 2) * 34;
      bot.dir = Math.cos(this.timeSec * 0.55 + i * 2) >= 0 ? 'right' : 'left';
      bot.walkFrame += dt * 4;
    }

    this.updatePolicePatrols(dt);
    this.updateSaboteurs(dt);

    // Camera follow smoothly (pans to onboarding target when guide is open)
    if (this.guideActive) {
      const step = this.guideSteps[this.guideStepIndex];
      if (step) {
        this.cameraX += (step.focusX - this.cameraX) * Math.min(1, dt * 5.5);
        this.cameraY += (step.focusY - this.cameraY) * Math.min(1, dt * 5.5);
        this.zoom += (step.zoom - this.zoom) * Math.min(1, dt * 5);
      }
    } else {
      this.cameraX += (this.player.x - this.cameraX) * Math.min(1, dt * 6);
      this.cameraY += (this.player.y - this.cameraY) * Math.min(1, dt * 6);
    }

    // Auto-clear waypoint upon arrival
    if (this.activeWaypoint) {
      if (Math.hypot(this.player.x - this.activeWaypoint.x, this.player.y - this.activeWaypoint.y) < 76) {
        this.toast(`Çatdın: ${this.activeWaypoint.label}`, 'ok', true);
        this.activeWaypoint = null;
      }
    }

    // Find nearest interactable
    this.interactTarget = this.findNearestInteractable();
    this.updateInteractPrompt();
    this.updateMissionState();

    // Sync online presence
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      false,
      this.activeShopFloor
    );

    // Periodic autosave + HUD refresh
    this.saveTimer += dt;
    if (this.saveTimer >= 4) {
      this.saveTimer = 0;
      this.save();
    }
    this.updateHudClock();
  }

  private updatePlayerMovement(dt: number): void {
    if (this.aquaSlideCooldown > 0) this.aquaSlideCooldown = Math.max(0, this.aquaSlideCooldown - dt);
    if (this.aquaSplashTimer > 0) this.aquaSplashTimer = Math.max(0, this.aquaSplashTimer - dt);

    if (this.aquaSlideState) {
      const st = this.aquaSlideState;
      st.t += dt;
      const p = Math.min(1, st.t / st.dur);
      // Smooth S-curve acceleration down the glossy water slide!
      const ease = p * p * (1.8 - 0.8 * p);
      const pos = sampleCubicBezier(st.p0, st.p1, st.p2, st.p3, ease);
      this.player.x = pos.x;
      this.player.y = pos.y;
      this.player.dir = 'down';
      this.player.walkFrame = 0;
      if (p >= 1) {
        this.aquaSlideState = null;
        this.aquaSlideCooldown = 1.1;
        this.aquaSplashTimer = 0.9;
        soundEngine.waterSplash();
      }
      return;
    }

    let dx = 0;
    let dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;

    if (dx !== 0 || dy !== 0) {
      this.moveTarget = null;
      this.movePath = [];
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    } else if (Math.hypot(this.joyX, this.joyY) > 0.18) {
      this.moveTarget = null;
      this.movePath = [];
      dx = this.joyX;
      dy = this.joyY;
    } else if (this.moveTarget) {
      const tx = this.moveTarget.x - this.player.x;
      const ty = this.moveTarget.y - this.player.y;
      const dist = Math.hypot(tx, ty);
      if (dist < 6) {
        this.moveTarget = this.movePath.shift() ?? null;
      } else {
        dx = tx / dist;
        dy = ty / dist;
      }
    }

    if (dx !== 0 || dy !== 0) {
      if (this.sittingBench) {
        this.standUpFromBench();
      }
      const moveSpeed = this.player.speed * this.speedBoostMult;
      // Hədəf nöqtəsini ötüb keçmə
      const step = this.moveTarget
        ? Math.min(moveSpeed * dt, Math.hypot(this.moveTarget.x - this.player.x, this.moveTarget.y - this.player.y))
        : moveSpeed * dt;
      const nx = this.player.x + dx * step;
      const ny = this.player.y + dy * step;
      if (!this.isBlocked(nx, this.player.y)) this.player.x = nx;
      if (!this.isBlocked(this.player.x, ny)) this.player.y = ny;
      this.player.walkFrame += dt * 11;
      if (Math.abs(dx) > Math.abs(dy)) this.player.dir = dx > 0 ? 'right' : 'left';
      else this.player.dir = dy > 0 ? 'down' : 'up';
    } else if (this.sittingBench) {
      this.player.walkFrame += dt * 3;
    }

    // Keep player cleanly outside moving traffic cars without trapping inside walls
    const pad = 10;
    for (const car of this.renderer.getTrafficCarRects()) {
      if (
        this.player.x >= car.x - pad &&
        this.player.x <= car.x + car.w + pad &&
        this.player.y >= car.y - pad &&
        this.player.y <= car.y + car.h + pad
      ) {
        const candidates: Array<[number, number]> = [
          [this.player.x, car.y - pad - 1],
          [this.player.x, car.y + car.h + pad + 1],
          [car.x - pad - 1, this.player.y],
          [car.x + car.w + pad + 1, this.player.y],
        ];
        candidates.sort(
          (a, b) =>
            Math.hypot(a[0] - this.player.x, a[1] - this.player.y) -
            Math.hypot(b[0] - this.player.x, b[1] - this.player.y)
        );
        const safe = candidates.find(([cx, cy]) => !this.isBlocked(cx, cy));
        if (safe) {
          this.player.x = safe[0];
          this.player.y = safe[1];
        }
      }
    }
    if (this.renderer.consumeBrakeSound()) {
      soundEngine.carBrake();
    }
    if (this.renderer.consumeCarHornSound()) {
      soundEngine.carHorn();
    }
    const carPassBy = this.renderer.consumeCarPassBySound();
    if (carPassBy > 0) {
      soundEngine.carPassBy(carPassBy);
    }

    // Free walk-on Aquapark S-curve water slide: step onto the wooden tower launch mat to slide into the pool!
    if (!this.aquaSlideState && this.aquaSlideCooldown <= 0) {
      const aq = this.map.props.find((p) => p.kind === 'AQUAPARK');
      if (aq) {
        const g = getAquaparkSlideGeometry(aq.tx, aq.ty);
        if (Math.abs(this.player.x - g.padX) <= 15 && Math.abs(this.player.y - g.padY) <= 13) {
          this.moveTarget = null;
          this.movePath = [];
          this.aquaSlideState = {
            t: 0,
            dur: 0.92,
            p0: g.p0,
            p1: g.p1,
            p2: g.p2,
            p3: g.p3,
          };
          this.player.dir = 'down';
          soundEngine.waterSplash();
        }
      }
    }
  }

  private walkTo(x: number, y: number): void {
    this.movePath = findPath(this.map.solid, TILE_SIZE, this.player, { x, y });
    this.moveTarget = this.movePath.shift() ?? null;
  }

  private standUpFromBench(): void {
    if (!this.sittingBench) return;
    this.player.x = this.sittingBench.returnX;
    this.player.y = this.sittingBench.returnY;
    this.sittingBench = null;
  }

  private isBlocked(px: number, py: number): boolean {
    if (px < 16 || py < 16 || px > WORLD_WIDTH - 16 || py > WORLD_HEIGHT - 16) return true;
    const pad = 10;
    for (const car of this.renderer.getTrafficCarRects()) {
      if (
        px >= car.x - pad &&
        px <= car.x + car.w + pad &&
        py >= car.y - pad &&
        py <= car.y + car.h + pad
      ) {
        return true;
      }
    }
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    return Boolean(this.map.solid[ty]?.[tx]);
  }

  private findNearestInteractable(): InteractTarget | null {
    const px = this.player.x;
    const py = this.player.y;
    let best: InteractTarget | null = null;
    let bestDist = 56;

    const consider = (t: InteractTarget) => {
      const d = Math.hypot(px - t.x, py - t.y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    };

    // Plot interactions
    for (const plot of this.plots) {
      const door = getDoorEntryPixel(plot);
      if (!plot.ownerId) {
        const ownedCount = this.plots.filter((p) => p.isPlayerOwned).length;
        const nextDeposit = getBranchDepositCost(plot, ownedCount);
        consider({
          type: 'PLOT_SIGN',
          label: plot.title,
          subLabel: `${nextDeposit.toLocaleString('en-US')} ₼ · 3F tələb`,
          x: door.x,
          y: door.y,
          plotId: plot.plotId,
        });
      } else if (plot.isPlayerOwned) {
        const floors = getShopFloors(plot);
        const viewFloor =
          this.player.activePlotId === plot.plotId
            ? Math.max(1, Math.min(floors, this.activeShopFloor))
            : 1;
        for (const f of getShopFurniture(plot, viewFloor)) {
          const fx = (f.tx + 0.5) * TILE_SIZE;
          const fy = (f.ty + 0.5) * TILE_SIZE;
          if (f.kind === 'STAIRS') {
            const nextFloor = viewFloor >= floors ? 1 : viewFloor + 1;
            consider({
              type: 'FLOOR_STAIRS',
              label: 'Pilləkən',
              subLabel: `${nextFloor}F keç`,
              x: fx,
              y: fy,
              plotId: plot.plotId,
            });
          } else if (f.kind === 'CASH_COUNTER') {
            const cust = this.customers.find(
              (c) => c.targetPlotId === plot.plotId && c.state === 'WAITING_COUNTER'
            );
            consider({
              type: 'CASH_COUNTER',
              label: cust ? cust.name : 'Kassa',
              subLabel: cust
                ? cust.intent === 'SELL_PART'
                  ? 'Satır'
                  : cust.intent === 'ORDER_PC'
                    ? 'PC sifarişi'
                    : cust.intent === 'REPAIR_JOB'
                      ? `Təmir (+${cust.repairReward ?? 130} ₼)`
                      : cust.intent === 'ANGRY_RETURN'
                        ? 'Şikayət!'
                        : 'Alır'
                : 'Boş',
              x: fx,
              y: fy,
              plotId: plot.plotId,
            });
          } else if (f.kind === 'TEST_BENCH') {
            consider({
              type: 'TEST_BENCH',
              label: 'Test Stendi',
              subLabel: 'Yoxla / Təmir',
              x: fx,
              y: fy,
              plotId: plot.plotId,
            });
          } else if (f.kind === 'PC_BUILDER') {
            consider({
              type: 'PC_BUILDER',
              label: 'PC Yığımı',
              subLabel: 'Sistem yığ',
              x: fx,
              y: fy,
              plotId: plot.plotId,
            });
          } else if (f.kind === 'STORAGE_CABINET') {
            consider({
              type: 'STORAGE_CABINET',
              label: 'Stok',
              subLabel: 'Vitrinə düz',
              x: fx,
              y: fy,
              plotId: plot.plotId,
            });
          }
        }
      } else {
        const floors = getShopFloors(plot);
        const viewFloor =
          this.player.activePlotId === plot.plotId
            ? Math.max(1, Math.min(floors, this.activeShopFloor))
            : 1;
        if (floors >= 2 && this.player.activePlotId === plot.plotId) {
          for (const f of getShopFurniture(plot, viewFloor)) {
            if (f.kind === 'STAIRS') {
              const nextFloor = viewFloor >= floors ? 1 : viewFloor + 1;
              consider({
                type: 'FLOOR_STAIRS',
                label: 'Pilləkən',
                subLabel: `${nextFloor}F keç`,
                x: (f.tx + 0.5) * TILE_SIZE,
                y: (f.ty + 0.5) * TILE_SIZE,
                plotId: plot.plotId,
              });
            }
          }
        }
        const centerX = (plot.x + plot.w / 2) * TILE_SIZE;
        const centerY = (plot.y + plot.h / 2) * TILE_SIZE;
        consider({
          type: 'RIVAL_SHELF',
          label: plot.branchName,
          subLabel: 'Vitrinə bax',
          x: centerX,
          y: centerY,
          plotId: plot.plotId,
        });
      }
    }

    // Wholesale Desk
    const ws = MAP_ZONES.find((z) => z.id === 'WHOLESALE')!;
    const deskX = ws.x + Math.floor(ws.w / 2);
    const deskY = ws.y + Math.floor(ws.h / 2) + 1;
    consider({
      type: 'WHOLESALE_DESK',
      label: 'Topdan Anbar',
      subLabel: 'Təzə detal',
      x: (deskX + 0.5) * TILE_SIZE,
      y: (deskY + 0.5) * TILE_SIZE,
    });

    // Physical Bank Desk
    const bank = MAP_ZONES.find((z) => z.id === 'BANK');
    if (bank) {
      const bDeskX = bank.x + Math.floor(bank.w / 2);
      const bDeskY = bank.y + Math.floor(bank.h / 2) + 1;
      consider({
        type: 'BANK_DESK',
        label: 'Bankomat',
        subLabel: 'Pul göndər / 0% Kredit',
        x: (bDeskX + 0.5) * TILE_SIZE,
        y: (bDeskY + 0.5) * TILE_SIZE,
      });
    }

    // Shady Back-Alley Dealers (20:00+, 4 distinct dealers)
    if (this.isShadyActive()) {
      for (const p of this.map.props) {
        if (p.kind !== 'SHADY_SPOT') continue;
        consider({
          type: 'SHADY_DEALER',
          label: p.label ?? 'Gecə Bazarı',
          subLabel: 'Gizli mal',
          x: (p.tx + 0.5) * TILE_SIZE,
          y: (p.ty + 0.5) * TILE_SIZE,
          dealerId: p.dealerId ?? 'gpu',
        });
      }
    }

    // Məhəllə Parkı attractions (open 24/7)
    for (const p of this.map.props) {
      if (p.kind === 'RTX_5090_STAND' && isRtx5090EventActive(this.supabase.getAuthoritativeNowMs())) {
        consider({
          type: 'RTX_5090_STAND',
          label: 'RTX 5090 Tədbiri',
          subLabel: '5,000 Hədəf · NVIDIA Skini',
          x: (p.tx + 0.5) * TILE_SIZE,
          y: (p.ty + 0.5) * TILE_SIZE,
        });
        continue;
      }
      if (p.kind !== 'PARK_SPOT' || !p.parkActivityId) continue;
      consider({
        type: 'PARK_ATTRACTION',
        label: p.label ?? 'Park Əyləncəsi',
        subLabel: 'Oyna / Al',
        x: (p.tx + 0.5) * TILE_SIZE,
        y: (p.ty + 0.5) * TILE_SIZE,
        parkActivityId: p.parkActivityId,
      });
    }

    // Catch fleeing saboteur/thief
    for (const thief of this.saboteurs) {
      if (thief.state !== 'FLEEING') continue;
      consider({
        type: 'CATCH_THIEF',
        label: 'Sabotajçı / Oğru',
        subLabel: 'Tut və Polis Çağır!',
        x: thief.x,
        y: thief.y,
        thiefId: thief.id,
      });
    }

    // Street benches (purely visual/rest)
    for (const p of this.map.props) {
      if (p.kind !== 'BENCH') continue;
      consider({
        type: 'BENCH_REST',
        label: this.sittingBench ? 'Qalx' : 'Skameyka',
        subLabel: this.sittingBench ? 'Ayağa qalx' : 'Otur · Dincəl',
        x: (p.tx + 0.5) * TILE_SIZE,
        y: (p.ty + 0.48) * TILE_SIZE,
      });
    }

    return best;
  }

  private isShadyActive(): boolean {
    return this.gameMinutes >= 1200 || this.gameMinutes < 360;
  }

  private isPoliceActive(): boolean {
    return true;
  }

  private triggerInteract(): void {
    const t = this.interactTarget;
    if (!t) return;
    soundEngine.click();

    if (t.type === 'FLOOR_STAIRS' && t.plotId) {
      const plot = this.plots.find((p) => p.plotId === t.plotId && Boolean(p.ownerId));
      if (plot) {
        const floors = getShopFloors(plot);
        if (floors >= 2) {
          this.activeShopFloor = this.activeShopFloor >= floors ? 1 : this.activeShopFloor + 1;
          this.renderFloorSwitcher();
          this.supabase.broadcastPlayer(
            this.player,
            this.plots.filter((p) => p.isPlayerOwned).length,
            true,
            this.activeShopFloor
          );
          this.toast(`${plot.branchName}: ${FLOOR_NAMES_AZ[this.activeShopFloor]}`, 'info');
        }
      }
      return;
    } else if (t.type === 'CATCH_THIEF' && t.thiefId) {
      this.catchSaboteur(t.thiefId);
      return;
    } else if (t.type === 'BENCH_REST') {
      if (this.sittingBench) {
        this.standUpFromBench();
        this.toast('Skameykadan qalxdın.', 'info', true);
        return;
      }
      this.sittingBench = { returnX: this.player.x, returnY: this.player.y };
      this.player.x = t.x;
      this.player.y = t.y + 3;
      this.player.dir = 'down';
      this.toast('Skameykada əyləşib dincəlirsən. Qalxmaq üçün hərəkət et və ya [E] bas.', 'info', true);
      return;
    } else if (t.type === 'PLOT_SIGN' && t.plotId) {
      this.activeErpTab = 'BRANCHES';
      this.openModal('ERP');
    } else if (t.type === 'CASH_COUNTER' && t.plotId) {
      const cust = this.customers.find(
        (c) => c.targetPlotId === t.plotId && c.state === 'WAITING_COUNTER'
      );
      if (!cust) {
        this.toast('Kassa önündə hazırda gözləyən müştəri yoxdur.', 'info');
        return;
      }
      if (cust.intent === 'ANGRY_RETURN') {
        const refund = cust.angryRefundAmount ?? 250;
        this.player.cash = Math.max(0, this.player.cash - refund);
        this.player.reputation = Math.max(0, this.player.reputation - 18);
        this.recordExpense(t.plotId, refund);
        soundEngine.mumble('angry');
        soundEngine.raidAlert();
        this.toast(
          `${cust.name} qəzəbli qayıtdı (${cust.angryReturnReason}). -${refund} ₼ və -18 Etibar!`,
          'danger'
        );
        this.sendCustomerAway(cust);
        this.updateHud();
      } else if ((cust.intent === 'SELL_PART' || cust.intent === 'REPAIR_JOB') && cust.offeredItem) {
        this.activeCustomerId = cust.id;
        soundEngine.mumble('friendly');
        this.openModal('CUSTOMER_NEGOTIATION');
      } else if (cust.intent === 'ORDER_PC') {
        this.activeCustomerId = cust.id;
        soundEngine.mumble('friendly');
        this.openModal('PC_BUILDER');
      } else {
        // BUY_SHELF
        soundEngine.mumble('friendly');
        const sold = this.trySellRandomShelfItemToCustomer(t.plotId, cust);
        if (!sold) {
          this.toast('Vitrində uyğun mal yoxdur. I düyməsi ilə vitrinə detal qoy.', 'info');
          soundEngine.customerLeave();
        }
        this.sendCustomerAway(cust);
      }
    } else if (t.type === 'TEST_BENCH') {
      const candidate =
        this.player.inventory.find((i) => i.fault !== 'NONE' && !i.shelfPrice) ??
        this.player.inventory.find((i) => !i.shelfPrice);
      if (!candidate) {
        this.toast('Test stendinə qoymaq üçün anbarında detal yoxdur.', 'info');
        return;
      }
      this.activeBenchItemUid = candidate.uid;
      this.openModal('WORKBENCH_ITEM');
    } else if (t.type === 'PC_BUILDER') {
      this.activeCustomerId = null;
      this.openModal('PC_BUILDER');
    } else if (t.type === 'STORAGE_CABINET') {
      this.activeErpTab = 'INVENTORY';
      this.openModal('ERP');
    } else if (t.type === 'WHOLESALE_DESK') {
      this.openModal('WHOLESALE');
    } else if (t.type === 'BANK_DESK') {
      this.openBank();
    } else if (t.type === 'SHADY_DEALER') {
      this.activeShadyDealerId = t.dealerId ?? 'gpu';
      this.openModal('SHADY');
    } else if (t.type === 'RTX_5090_STAND') {
      this.openModal('RTX_5090_EVENT');
    } else if (t.type === 'PARK_ATTRACTION') {
      this.activeParkActivityId = t.parkActivityId ?? 'wheel';
      this.openModal('PARK');
    } else if (t.type === 'RIVAL_SHELF' && t.plotId) {
      this.activeRivalPlotId = t.plotId;
      this.openModal('RIVAL_SHOP');
    }
  }

  private openModal(kind: ModalKind): void {
    this.setMobileDrawer(false);
    this.activeModal = kind;
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.moveTarget = null;
    this.movePath = [];
    document.getElementById('modal-backdrop')?.classList.add('open');
    this.syncBusyUiClass();
    if (kind === 'STORE' && this.isFounderUser()) {
      void this.refreshFounderAccounts();
    }
    if (kind === 'PC_BUILDER') {
      // Remove stale or shelf-placed references from activePcParts
      const validIds = new Set(
        this.player.inventory.filter((i) => !i.shelfPrice).map((i) => i.uid)
      );
      for (const k of Object.keys(this.activePcParts) as Array<keyof PcPartsMap>) {
        const cur = this.activePcParts[k];
        if (cur && !validIds.has(cur.uid)) {
          this.activePcParts[k] = null;
        }
      }
      // If all slots are empty, auto-populate from inventory so owned parts are immediately selected
      if (Object.values(this.activePcParts).every((v) => !v)) {
        const cust = this.activeCustomerId
          ? this.customers.find(
              (c) =>
                c.id === this.activeCustomerId &&
                c.state === 'WAITING_COUNTER' &&
                c.intent === 'ORDER_PC'
            )
          : undefined;
        const initPlan = resolveBuildWithInventory(
          this.activePcParts,
          this.player.inventory,
          this.marketMultipliers,
          cust?.pcRequirement
        );
        Object.assign(this.activePcParts, initPlan.fromInventory);
      }
    }
    if (kind === 'RIVAL_SHOP' && this.activeRivalPlotId !== null) {
      const targetPlotId = this.activeRivalPlotId;
      void this.supabase.fetchUnsoldListings(this.player.id, targetPlotId).then((fresh) => {
        this.rivalListings = [
          ...this.rivalListings.filter((l) => l.plotId !== targetPlotId || this.plots.find((p) => p.plotId === targetPlotId)?.isRivalBot),
          ...fresh,
        ];
        if (this.activeModal === 'RIVAL_SHOP' && this.activeRivalPlotId === targetPlotId) {
          this.renderActiveModal();
        }
      });
    }
    this.renderActiveModal();
  }

  public closeModal(): void {
    if (this.parkDispose) {
      this.parkDispose();
      this.parkDispose = null;
    }
    this.activeModal = 'NONE';
    this.lastRenderedModal = 'NONE';
    this.activeCustomerId = null;
    document.getElementById('modal-backdrop')?.classList.remove('open');
    this.syncBusyUiClass();
  }

  private openLeaderboard(): void {
    this.openModal('LEADERBOARD');
    void this.refreshLeaderboard();
    void this.refreshFriendsState();
  }

  private openFriends(): void {
    this.activeChatFriend = null;
    this.openModal('FRIENDS');
    void this.refreshFriendsState();
  }

  private openIdeas(): void {
    this.activeIdeasTab = this.isFounderUser() ? 'FOUNDER_INBOX' : 'SUBMIT';
    this.openModal('IDEAS');
    void this.refreshIdeasState();
  }

  private updateIdeasBadge(): void {
    const pending = this.isFounderUser()
      ? this.founderIdeas.filter((i) => i.status === 'pending').length
      : 0;
    const label = pending > 0 ? (pending > 9 ? '9+' : String(pending)) : '';
    const desk = document.getElementById('ideas-badge');
    const deskInner = document.getElementById('desk-ideas-badge');
    const mob = document.getElementById('mob-ideas-badge');
    for (const el of [desk, deskInner, mob]) {
      if (el) {
        el.textContent = label;
        el.classList.toggle('visible', pending > 0);
      }
    }
  }

  private async refreshIdeasState(): Promise<void> {
    if (!this.player.id || this.player.id === 'guest') return;
    this.ideasLoading = true;
    const mineRes = await this.supabase.listMyIdeas();
    if (mineRes.ok) this.myIdeas = mineRes.ideas;
    if (this.isFounderUser()) {
      const fRes = await this.supabase.listIdeasForFounder();
      if (fRes.ok) this.founderIdeas = fRes.ideas;
    }
    this.ideasLoading = false;
    this.updateIdeasBadge();
    if (this.activeModal === 'IDEAS' && !this.isUserTypingInForm()) {
      this.renderActiveModal();
    }
  }

  private updateFriendsBadge(): void {
    const incoming = this.friendsState.incoming.length;
    const unread = this.friendsState.friends.reduce((sum, f) => sum + (f.unreadCount || 0), 0);
    const total = incoming + unread;
    const label = total > 0 ? (total > 9 ? '9+' : String(total)) : '';
    const desk = document.getElementById('friends-badge');
    const mob = document.getElementById('mob-friends-badge');
    if (desk) {
      desk.textContent = label;
      desk.classList.toggle('visible', total > 0);
    }
    if (mob) {
      mob.textContent = label;
      mob.classList.toggle('visible', total > 0);
    }
  }

  private async refreshFriendsState(): Promise<void> {
    if (!this.player.id || this.player.id === 'guest') return;
    this.friendsLoading = true;
    const res = await this.supabase.fetchFriendsState();
    this.friendsLoading = false;
    if (res.ok) {
      this.friendsState = res.state;
      this.updateFriendsBadge();
    }
    if (
      (this.activeModal === 'FRIENDS' || this.activeModal === 'LEADERBOARD') &&
      !this.isUserTypingInForm()
    ) {
      this.renderActiveModal();
    }
  }

  private async sendFriendRequestFromUi(targetUsername: string): Promise<void> {
    const res = await this.supabase.sendFriendRequest(targetUsername);
    if (!res.ok) {
      soundEngine.errorBuzz();
      this.toast(res.error ?? 'Dostluq istəyi göndərilmədi.', 'danger');
      return;
    }
    soundEngine.cashChime();
    this.toast(
      res.status === 'accepted'
        ? `${res.targetUsername ?? targetUsername} ilə dost oldunuz!`
        : `${res.targetUsername ?? targetUsername} üçün dostluq istəyi göndərildi.`,
      'ok'
    );
    await this.refreshFriendsState();
  }

  private async openFriendChat(friend: FriendEntry): Promise<void> {
    this.activeChatFriend = friend;
    this.dmLoading = true;
    if (this.activeModal !== 'FRIENDS') {
      this.openModal('FRIENDS');
    } else {
      this.renderActiveModal();
    }
    const res = await this.supabase.fetchDirectMessages(friend.accountId, 80);
    this.dmLoading = false;
    if (res.ok) {
      this.dmMessages = res.messages;
      friend.unreadCount = 0;
      const inState = this.friendsState.friends.find((x) => x.accountId === friend.accountId);
      if (inState) inState.unreadCount = 0;
      this.updateFriendsBadge();
    } else if (res.error) {
      this.toast(res.error, 'danger');
    }
    if (this.activeModal === 'FRIENDS') this.renderActiveModal();
  }

  private isUserTypingInForm(): boolean {
    const el = document.activeElement as HTMLElement | null;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
  }

  private showDmNotification(msg: DirectMessageEntry): void {
    const friend = this.friendsState.friends.find((f) => f.accountId === msg.senderId);
    const senderName = censorProfanity(msg.senderName ?? friend?.username ?? 'Dost');
    const safeBody = censorProfanity(msg.body);
    const preview = safeBody.length > 64 ? `${safeBody.slice(0, 64)}...` : safeBody;
    const div = document.createElement('div');
    div.className = 'toast chat-notify';
    div.innerHTML = `<span class="chat-notify-tag" style="background:#2ea043;">DM</span> <strong>${this.escapeChatText(senderName)}:</strong> ${this.escapeChatText(preview)}`;
    div.title = 'Xüsusi çatı açmaq üçün kliklə';
    div.addEventListener('click', () => {
      if (friend) {
        void this.openFriendChat(friend);
      } else {
        this.openFriends();
      }
      div.remove();
    });
    this.showSingleToast(div, 5000);
  }

  private async refreshLeaderboard(): Promise<void> {
    this.leaderboardLoading = true;
    if (this.activeModal === 'LEADERBOARD') this.renderActiveModal();
    this.save(true);
    const list = await this.supabase.fetchLeaderboard(50);
    this.leaderboardEntries = list;
    this.leaderboardLoading = false;
    if (this.activeModal === 'LEADERBOARD') this.renderActiveModal();
  }

  private openBank(): void {
    this.bankError = null;
    this.openModal('BANK');
    void this.refreshBankAccounts();
  }

  private async refreshBankAccounts(): Promise<void> {
    this.bankLoading = true;
    if (this.activeModal === 'BANK') this.renderActiveModal();
    const list = await this.supabase.fetchLeaderboard(200);
    this.bankAccounts = list;
    this.bankLoading = false;
    if (this.activeModal === 'BANK') this.renderActiveModal();
  }

  private recordBankHistory(
    id: string,
    direction: 'SENT' | 'RECEIVED',
    peerName: string,
    amount: number,
    timestamp: number,
    note?: string,
    kind?: TransferKind,
    dueDate?: string
  ): void {
    const hist = this.player.bankHistory ?? [];
    if (hist.some((h) => h.id === id)) return;
    hist.push({ id, direction, peerName, amount, note, kind, dueDate, timestamp });
    if (hist.length > 50) hist.splice(0, hist.length - 50);
    this.player.bankHistory = hist;
  }

  private borrowFromBank(rawAmount: number): void {
    this.bankError = null;
    const amount = Math.floor(rawAmount);
    const loanBal = Math.max(0, Math.floor(this.player.bankLoanBalance ?? 0));
    const remaining = Math.max(0, MAX_BANK_LOAN - loanBal);

    if (!Number.isFinite(amount) || amount < 1) {
      this.bankError = 'Məbləğ ən azı 1 ₼ olmalıdır.';
      this.renderActiveModal();
      return;
    }
    if (amount > remaining) {
      this.bankError = `Maksimum götürə biləcəyin məbləğ: ${remaining.toLocaleString('az-AZ')} ₼.`;
      soundEngine.errorBuzz();
      this.renderActiveModal();
      return;
    }

    this.player.cash += amount;
    this.player.bankLoanBalance = loanBal + amount;
    this.bankLoanAmountDraft = '';
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(`Bankdan ${amount.toLocaleString('az-AZ')} ₼ götürdün (0% faiz).`, 'ok');
    if (this.activeModal === 'BANK') this.renderActiveModal();
  }

  private repayBankLoan(rawAmount: number): void {
    this.bankError = null;
    const amount = Math.floor(rawAmount);
    const loanBal = Math.max(0, Math.floor(this.player.bankLoanBalance ?? 0));

    if (loanBal <= 0) {
      this.bankError = 'Aktiv bank borcun yoxdur.';
      this.renderActiveModal();
      return;
    }
    if (!Number.isFinite(amount) || amount < 1) {
      this.bankError = 'Məbləğ ən azı 1 ₼ olmalıdır.';
      this.renderActiveModal();
      return;
    }
    const payAmt = Math.min(amount, loanBal);
    if (this.player.cash < payAmt) {
      this.bankError = `Kassada kifayət qədər pul yoxdur (${this.player.cash.toLocaleString('az-AZ')} ₼).`;
      soundEngine.errorBuzz();
      this.renderActiveModal();
      return;
    }

    this.player.cash -= payAmt;
    this.player.bankLoanBalance = Math.max(0, loanBal - payAmt);
    this.bankRepayAmountDraft = '';
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(
      this.player.bankLoanBalance === 0
        ? `Bank borcunun hamısı (${payAmt.toLocaleString('az-AZ')} ₼) ödənildi!`
        : `Bank borcundan ${payAmt.toLocaleString('az-AZ')} ₼ ödənildi (Qalıq: ${this.player.bankLoanBalance.toLocaleString('az-AZ')} ₼).`,
      'ok'
    );
    if (this.activeModal === 'BANK') this.renderActiveModal();
  }

  private async sendMoneyFromBank(
    targetUsername: string,
    rawAmount: number,
    note: string,
    kind: TransferKind = 'NORMAL',
    dueDate = ''
  ): Promise<void> {
    if (this.bankSending) return;
    this.bankError = null;

    const cleanTarget = targetUsername.trim();
    const amount = Math.floor(rawAmount);

    if (!cleanTarget) {
      this.bankError = 'Əvvəlcə siyahıdan alıcı seç.';
      this.renderActiveModal();
      return;
    }
    if (cleanTarget.toLowerCase() === this.player.name.trim().toLowerCase()) {
      this.bankError = 'Öz hesabına pul göndərə bilməzsən.';
      this.renderActiveModal();
      return;
    }
    if (!Number.isFinite(amount) || amount < 1) {
      this.bankError = 'Köçürmə məbləği ən azı 1 ₼ olmalıdır.';
      this.renderActiveModal();
      return;
    }
    if (this.player.cash < amount) {
      this.bankError = `Kassada kifayət qədər pul yoxdur (${this.player.cash.toLocaleString('az-AZ')} ₼).`;
      this.renderActiveModal();
      return;
    }

    this.bankSending = true;
    if (this.activeModal === 'BANK') this.renderActiveModal();

    const check = await this.supabase.verifyPlayerAccount(cleanTarget);
    if (!check.ok || !check.username) {
      this.bankSending = false;
      this.bankSelectedUsername = null;
      this.bankError = check.error ?? `"${cleanTarget}" adlı oyunçu hesabı tapılmadı.`;
      soundEngine.errorBuzz();
      this.toast(this.bankError, 'danger');
      if (this.activeModal === 'BANK') this.renderActiveModal();
      return;
    }

    const cleanDue =
      kind === 'DEBT' && dueDate.trim() ? dueDate.split('T')[0].trim() : undefined;
    const transfer: MoneyTransferPayload = {
      id: nextUid('banktx'),
      fromId: this.player.id,
      fromName: this.player.name,
      toId: check.accountId,
      toUsername: check.username,
      amount,
      kind,
      dueDate: cleanDue,
      note: note.trim().slice(0, 60) || undefined,
      timestamp: Date.now(),
    };

    const res = await this.supabase.sendMoneyTransfer(transfer);
    this.bankSending = false;
    if (!res.ok) {
      this.bankError = res.error ?? 'Köçürmə alınmadı.';
      soundEngine.errorBuzz();
      this.toast(this.bankError, 'danger');
      if (this.activeModal === 'BANK') this.renderActiveModal();
      return;
    }

    this.player.cash -= amount;
    this.recordBankHistory(
      transfer.id,
      'SENT',
      check.username,
      amount,
      transfer.timestamp,
      transfer.note,
      transfer.kind,
      transfer.dueDate
    );
    this.bankAmountDraft = '';
    this.bankNoteDraft = '';
    this.bankKindDraft = 'NORMAL';
    this.bankDueDateDraft = '';
    this.bankError = null;
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(
      `Bank: ${check.username} hesabına ${amount.toLocaleString('az-AZ')} ₼ göndərildi.`,
      'ok'
    );
    if (this.activeModal === 'BANK') {
      this.renderActiveModal();
      void this.refreshBankAccounts();
    }
  }

  private handleIncomingMoneyTransfer(transfer: MoneyTransferPayload): void {
    if (!transfer?.id || !transfer.toUsername) return;
    if (transfer.fromId === this.player.id) return;

    const isForMe =
      (transfer.toId && transfer.toId === this.player.id) ||
      transfer.toUsername.trim().toLowerCase() === this.player.name.trim().toLowerCase();
    if (!isForMe) return;

    const amount = Math.floor(Number(transfer.amount));
    if (!Number.isFinite(amount) || amount < 1) return;

    const claimed = this.player.claimedTransferIds ?? [];
    if (claimed.includes(transfer.id)) return;

    claimed.push(transfer.id);
    if (claimed.length > 200) claimed.splice(0, claimed.length - 200);
    this.player.claimedTransferIds = claimed;

    this.player.cash += amount;
    this.recordBankHistory(
      transfer.id,
      'RECEIVED',
      transfer.fromName,
      amount,
      transfer.timestamp || Date.now(),
      transfer.note,
      transfer.kind,
      transfer.dueDate
    );
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(
      `Bank: ${transfer.fromName} sənə ${amount.toLocaleString('az-AZ')} ₼ göndərdi!`,
      'ok'
    );
    this.checkDebtDeadlines();

    if (this.activeModal === 'BANK') {
      this.renderActiveModal();
    }
  }

  private computeDebtPenalty(amount: number): number {
    return Math.max(5, Math.min(35, Math.round(5 + amount / 300)));
  }

  private parseDueEndMs(dueDate: string): number {
    const clean = dueDate.split('T')[0];
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return NaN;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999).getTime();
  }

  private checkDebtDeadlines(): void {
    const hist = this.player.bankHistory;
    if (!hist || hist.length === 0) return;
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    let changed = false;

    for (const h of hist) {
      if (h.direction !== 'RECEIVED' || h.kind !== 'DEBT' || !h.dueDate || h.settled) continue;
      const dueMs = this.parseDueEndMs(h.dueDate);
      if (!Number.isFinite(dueMs)) continue;
      const remainingMs = dueMs - now;
      const displayDate = h.dueDate.split('T')[0];

      if (remainingMs <= 0 && !h.penalized) {
        const penalty = this.computeDebtPenalty(h.amount);
        h.penalized = true;
        h.warnedSoon = true;
        this.player.reputation = Math.max(0, this.player.reputation - penalty);
        soundEngine.errorBuzz();
        this.toast(
          `Borc gecikdi! ${h.peerName} üçün ${h.amount.toLocaleString('az-AZ')} ₼ borcun vaxtı bitdi (-${penalty} etibar).`,
          'danger'
        );
        changed = true;
      } else if (remainingMs > 0 && remainingMs <= oneDayMs && !h.warnedSoon) {
        h.warnedSoon = true;
        const hoursLeft = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
        this.toast(
          `Borc xəbərdarlığı! ${h.peerName} üçün ${h.amount.toLocaleString('az-AZ')} ₼ borca ~${hoursLeft} saat qalıb (${displayDate}).`,
          'info'
        );
        changed = true;
      }
    }

    if (changed) {
      this.updateHud();
      this.save(true);
      if (this.activeModal === 'BANK') this.renderActiveModal();
    }
  }

  private async payDebtFromBank(recordId: string): Promise<void> {
    if (this.bankSending) return;
    const hist = this.player.bankHistory ?? [];
    const rec = hist.find(
      (h) => h.id === recordId && h.direction === 'RECEIVED' && h.kind === 'DEBT' && !h.settled
    );
    if (!rec) return;
    if (this.player.cash < rec.amount) {
      this.bankError = `Borcu ödəmək üçün kassada pul çatmır (${rec.amount.toLocaleString('az-AZ')} ₼ lazımdır).`;
      soundEngine.errorBuzz();
      this.renderActiveModal();
      return;
    }

    this.bankSending = true;
    this.bankError = null;
    if (this.activeModal === 'BANK') this.renderActiveModal();

    const check = await this.supabase.verifyPlayerAccount(rec.peerName);
    if (!check.ok || !check.username) {
      this.bankSending = false;
      this.bankError = check.error ?? `"${rec.peerName}" hesabı tapılmadı.`;
      soundEngine.errorBuzz();
      if (this.activeModal === 'BANK') this.renderActiveModal();
      return;
    }

    const transfer: MoneyTransferPayload = {
      id: nextUid('banktx'),
      fromId: this.player.id,
      fromName: this.player.name,
      toId: check.accountId,
      toUsername: check.username,
      amount: rec.amount,
      kind: 'NORMAL',
      note: 'Borc ödənişi',
      timestamp: Date.now(),
    };

    const res = await this.supabase.sendMoneyTransfer(transfer);
    this.bankSending = false;
    if (!res.ok) {
      this.bankError = res.error ?? 'Borc ödənişi alınmadı.';
      soundEngine.errorBuzz();
      if (this.activeModal === 'BANK') this.renderActiveModal();
      return;
    }

    rec.settled = true;
    this.player.cash -= rec.amount;
    this.recordBankHistory(
      transfer.id,
      'SENT',
      check.username,
      rec.amount,
      transfer.timestamp,
      transfer.note,
      'NORMAL'
    );
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(`${check.username} üçün ${rec.amount.toLocaleString('az-AZ')} ₼ borc ödənildi.`, 'ok');
    if (this.activeModal === 'BANK') {
      this.renderActiveModal();
      void this.refreshBankAccounts();
    }
  }

  private async performLogout(): Promise<void> {
    this.save(true);
    await this.supabase.logout();
    clearGameSnapshot();
    window.location.reload();
  }

  private renderActiveModal(): void {
    const titleEl = document.getElementById('modal-title')!;
    const bodyEl = document.getElementById('modal-body')!;
    const winEl = document.getElementById('modal-window')!;
    const sameModal = this.lastRenderedModal === this.activeModal;
    const prevScroll = sameModal ? bodyEl.scrollTop : 0;
    this.lastRenderedModal = this.activeModal;
    if (this.parkDispose) {
      this.parkDispose();
      this.parkDispose = null;
    }
    winEl.classList.remove('narrow');

    if (this.activeModal === 'WORKBENCH_ITEM') {
      const item = this.player.inventory.find((i) => i.uid === this.activeBenchItemUid);
      if (!item) {
        this.closeModal();
        return;
      }
      titleEl.textContent = 'Test və Təmir Stendi';
      renderWorkbenchModal(bodyEl, {
        item,
        player: this.player,
        multipliers: this.marketMultipliers,
        onRefresh: () => {
          this.renderActiveModal();
          this.updateHud();
        },
        onToast: (t, tone) => this.toast(t, tone),
        onComplete: () => this.closeModal(),
        onNavigateWholesale: () => {
          this.closeModal();
          this.setWaypoint('WHOLESALE');
        },
      });
    } else if (this.activeModal === 'CUSTOMER_NEGOTIATION') {
      const cust = this.customers.find((c) => c.id === this.activeCustomerId);
      if (!cust || !cust.offeredItem) {
        this.closeModal();
        return;
      }
      titleEl.textContent = `Müştəri Testi: ${cust.name}`;
      renderWorkbenchModal(bodyEl, {
        item: cust.offeredItem,
        player: this.player,
        multipliers: this.marketMultipliers,
        customer: cust,
        onRefresh: () => {
          this.renderActiveModal();
          this.updateHud();
        },
        onToast: (t, tone) => this.toast(t, tone),
        onComplete: () => this.closeModal(),
        onOfferBuy: (offer) => this.handleCustomerBuyOffer(cust, offer),
        onDeliverRepair: () => {
          if (!cust.offeredItem || cust.offeredItem.fault !== 'NONE') return;
          const reward = cust.repairReward ?? 135;
          this.player.cash += reward;
          this.player.reputation = Math.min(100, this.player.reputation + 4);
          this.recordRevenue(cust.targetPlotId, reward);
          soundEngine.cashChime();
          this.toast(`Təmir təhvil verildi! +${reward} ₼`, 'ok', true);
          this.sendCustomerAway(cust);
          this.closeModal();
          this.updateHud();
        },
        onReject: () => {
          if (cust.discoveredFaults.includes('FAKE_SILICON_DIE')) {
            this.player.reputation = Math.min(100, this.player.reputation + 5);
            this.toast('Dələduzu ifşa edib qovdun! +5 Etibar.', 'ok');
          } else {
            this.toast(`${cust.name} təklifi bağlayıb çıxdı.`, 'info', true);
          }
          this.sendCustomerAway(cust);
          this.closeModal();
          this.updateHud();
        },
        onNavigateWholesale: () => {
          this.closeModal();
          this.setWaypoint('WHOLESALE');
        },
      });
    } else if (this.activeModal === 'PC_BUILDER') {
      const cust = this.activeCustomerId
        ? this.customers.find(
            (c) =>
              c.id === this.activeCustomerId &&
              c.state === 'WAITING_COUNTER' &&
              c.intent === 'ORDER_PC'
          )
        : undefined;
      titleEl.textContent = 'PC Yığım və Uyğunluq Masası';
      renderPcBuilderModal(bodyEl, {
        player: this.player,
        activeParts: this.activePcParts,
        marketMultipliers: this.marketMultipliers,
        orderCustomer: cust,
        onRefresh: () => this.renderActiveModal(),
        onToast: (t, tone) => this.toast(t, tone),
        onPcBuilt: (pc, orderCust) => this.handlePcBuilt(pc, orderCust),
        onQuickBuyParts: (items) => this.quickBuyPartsForBuilder(items),
        onAutoBuildUltimate: (pcName, orderCust) => this.autoBuildUltimatePc(pcName, orderCust),
        onAutoBuildForOrder: (pcName, orderCust) => this.autoBuildOrderPc(pcName, orderCust),
        onRepairItem: (uid) => {
          this.activeBenchItemUid = uid;
          this.openModal('WORKBENCH_ITEM');
        },
        onRejectOrder: (orderCust) => {
          soundEngine.click();
          this.toast(`${orderCust.name} sifarişi rədd edildi.`, 'info', true);
          this.sendCustomerAway(orderCust);
          this.activeCustomerId = null;
          this.closeModal();
          this.updateHud();
        },
        onNavigateWholesale: () => {
          this.closeModal();
          this.setWaypoint('WHOLESALE');
        },
      });
    } else if (this.activeModal === 'ERP') {
      titleEl.innerHTML = `<span class="erp-brand-header"><img src="./stoksy-erp-logo.png" alt="Stoksy ERP" class="erp-brand-logo" width="22" height="22" /><span class="erp-brand-name">Stoksy ERP</span><span class="erp-brand-sep">·</span><span class="erp-brand-sub">Filiallar, Stok və İşçilər</span></span>`;
      renderErpModal(bodyEl, this.activeErpTab, this.player, this.plots, this.marketMultipliers, {
        onTab: (t) => {
          this.activeErpTab = t;
          this.renderActiveModal();
        },
        onRentPlot: (plotId, branchName) => this.rentNewBranch(plotId, branchName),
        onUpgradeFloor: (plotId) => this.upgradeBranchFloor(plotId),
        onReleaseBranch: (plotId) => {
          void this.releaseBranch(plotId);
        },
        onHireStaff: (plotId, role) => this.hireStaff(plotId, role),
        onFireStaff: (plotId, role) => this.fireStaff(plotId, role),
        onTestItem: (uid) => {
          this.activeBenchItemUid = uid;
          this.openModal('WORKBENCH_ITEM');
        },
        onPutOnShelf: (uid, plotId, price, isPc) => this.putOnShelf(uid, plotId, price, isPc),
        onRemoveFromShelf: (uid, isPc) => this.removeFromShelf(uid, isPc),
        onQuickSell: (uid, price, isPc) => {
          if (!isPc) {
            const target = this.player.inventory.find((i) => i.uid === uid);
            if (target?.shelfPrice) void this.supabase.removeOwnListing(uid, 'quick_sell');
            this.player.inventory = this.player.inventory.filter((i) => i.uid !== uid);
          } else {
            const target = this.player.assembledPCs.find((p) => p.uid === uid);
            if (target?.shelfPrice) void this.supabase.removeOwnListing(uid, 'quick_sell');
            this.player.assembledPCs = this.player.assembledPCs.filter((p) => p.uid !== uid);
          }
          this.player.cash += price;
          this.player.stats.partsSold += 1;
          this.recordRevenue(this.getPrimaryOwnedPlotId(), price);
          soundEngine.cashChime();
          this.toast(`Təcili satış: +${price} ₼`, 'ok', true);
          this.renderActiveModal();
          this.updateHud();
        },
        onCalloutJob: () => {
          const used = this.player.dailyCalloutsDone ?? 0;
          if (used >= 2) return;
          this.player.dailyCalloutsDone = used + 1;
          this.player.cash += 80;
          this.recordRevenue(this.getPrimaryOwnedPlotId(), 80);
          soundEngine.cashChime();
          this.toast('Səyyar diaqnostika tamamlandı: +80 ₼', 'ok', true);
          this.renderActiveModal();
          this.updateHud();
        },
        onTakeLoan: () => {
          if ((this.player.loanDaysRemaining ?? 0) > 0) return;
          this.player.cash += 450;
          this.player.loanDaysRemaining = 6;
          soundEngine.cashChime();
          this.toast('Dövriyyə avansı kassaya köçdü: +450 ₼', 'ok');
          this.renderActiveModal();
          this.updateHud();
        },
        onRenameBranch: () => undefined,
        onTeleportPlot: (plotId) => {
          const p = this.plots.find((x) => x.plotId === plotId);
          if (p) {
            this.player.x = (p.doorTileX + 0.5) * TILE_SIZE;
            this.player.y = (p.doorTileY + (p.doorTileY === p.y + p.h - 1 ? -1.1 : 1.1)) * TILE_SIZE;
            this.closeModal();
          }
        },
        onBuyDetector: (plotId) => this.buyShopDetector(plotId),
      });
    } else if (this.activeModal === 'CATALOG') {
      titleEl.textContent = 'Detallar və Güc Kataloqu';
      renderHardwareGuideModal(bodyEl, this.activeCatalogTab, this.marketMultipliers, (tab) => {
        this.activeCatalogTab = tab;
        soundEngine.click();
        this.renderActiveModal();
      });
    } else if (this.activeModal === 'STORE') {
      titleEl.textContent = 'Gündəlik Dükan və Qarderob';
      renderStyleStoreModal(bodyEl, this.activeStoreTab, this.player, {
        isFounder: this.isFounderUser(),
        nowMs: this.supabase.getAuthoritativeNowMs(),
        founderAccounts: this.founderAccounts,
        founderLoading: this.founderLoading,
        onTab: (tab) => {
          this.activeStoreTab = tab;
          soundEngine.click();
          if (tab === 'FOUNDER_ADMIN' && this.isFounderUser()) {
            void this.refreshFounderAccounts();
          } else {
            this.renderActiveModal();
          }
        },
        onBuyTheme: (themeId, price) => this.buyShopTheme(themeId, price),
        onEquipTheme: (themeId) => this.equipShopTheme(themeId),
        onBuySkin: (skinId, price) => this.buyPlayerSkin(skinId, price),
        onEquipSkin: (skinId) => this.equipPlayerSkin(skinId),
        onOpen5090Event: () => {
          soundEngine.click();
          this.openModal('RTX_5090_EVENT');
        },
        onRefreshFounderAccounts: () => {
          void this.refreshFounderAccounts();
        },
        onSetGithubSkin: (username, grant) => {
          void this.setGithubSkinForUser(username, grant);
        },
        onSetIdeaSkin: (username, grant) => {
          void this.setIdeaSkinForUser(username, grant);
        },
      });
    } else if (this.activeModal === 'RTX_5090_EVENT') {
      titleEl.textContent = 'RTX 5090 Ustası Tədbiri';
      renderRtx5090EventModal(
        bodyEl,
        this.player,
        this.supabase.getAuthoritativeNowMs(),
        {
          onContribute: (qty) => this.contributeRtx5090Event(qty),
          onEquipPair: () => {
            this.equipPlayerSkin(RTX_5090_SKIN_ID);
            this.equipShopTheme(RTX_5090_THEME_ID);
            this.toast('RTX 5090 Ustası və Qərargahı aktiv edildi!', 'ok');
            this.closeModal();
          },
        }
      );
    } else if (this.activeModal === 'SEASON_REWARD') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Həftəlik Mövsüm Bitdi!';
      this.renderSeasonRewardModal(bodyEl);
    } else if (this.activeModal === 'NAV') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Yol Göstər';
      const own = this.plots.find((p) => p.plotId === this.starterPlotId) ?? this.plots.find((p) => p.isPlayerOwned);
      renderNavigationModal(bodyEl, own, this.activeWaypoint?.label ?? null, (dest) => {
        soundEngine.click();
        this.setWaypoint(dest);
        this.closeModal();
      });
    } else if (this.activeModal === 'BANK') {
      titleEl.textContent = 'Bank';
      const onlineSet = new Set<string>([
        ...this.supabase.getOnlineUsernames(),
        ...this.remoteOnlinePlayers
          .filter((p) => !p.isBot)
          .map((p) => p.name.trim().toLowerCase()),
        this.player.name.trim().toLowerCase(),
      ]);
      renderBankModal(bodyEl, {
        activeTab: this.activeBankTab,
        playerName: this.player.name,
        playerCash: this.player.cash,
        bankLoanBalance: this.player.bankLoanBalance ?? 0,
        accounts: this.bankAccounts,
        onlineUsernames: onlineSet,
        selectedUsername: this.bankSelectedUsername,
        searchQuery: this.bankSearchQuery,
        amountDraft: this.bankAmountDraft,
        noteDraft: this.bankNoteDraft,
        kindDraft: this.bankKindDraft,
        dueDateDraft: this.bankDueDateDraft,
        loanAmountDraft: this.bankLoanAmountDraft,
        repayAmountDraft: this.bankRepayAmountDraft,
        history: this.player.bankHistory ?? [],
        loading: this.bankLoading,
        sending: this.bankSending,
        error: this.bankError,
        onTabChange: (tab) => {
          soundEngine.click();
          this.activeBankTab = tab;
          this.bankError = null;
          this.renderActiveModal();
        },
        onRefresh: () => {
          soundEngine.click();
          void this.refreshBankAccounts();
        },
        onSearchChange: (q) => {
          this.bankSearchQuery = q;
          this.renderActiveModal();
        },
        onSelectRecipient: (username) => {
          soundEngine.click();
          this.bankSelectedUsername = username;
          this.bankError = null;
          this.renderActiveModal();
        },
        onDraftChange: (amount, note) => {
          this.bankAmountDraft = amount;
          this.bankNoteDraft = note;
        },
        onKindChange: (kind) => {
          soundEngine.click();
          this.bankKindDraft = kind;
          if (kind !== 'DEBT') this.bankDueDateDraft = '';
          this.renderActiveModal();
        },
        onDueDateChange: (dueDate) => {
          this.bankDueDateDraft = dueDate;
        },
        onLoanDraftChange: (loanAmt, repayAmt) => {
          this.bankLoanAmountDraft = loanAmt;
          this.bankRepayAmountDraft = repayAmt;
        },
        onBorrow: (amount) => {
          this.borrowFromBank(amount);
        },
        onRepay: (amount) => {
          this.repayBankLoan(amount);
        },
        onSend: (targetUsername, amount, note, kind, dueDate) => {
          void this.sendMoneyFromBank(targetUsername, amount, note, kind, dueDate);
        },
        onPayDebt: (recordId) => {
          void this.payDebtFromBank(recordId);
        },
      });
    } else if (this.activeModal === 'WHOLESALE') {
      titleEl.textContent = 'Topdan Anbar (Zavod Detalları)';
      renderWholesaleModal(
        bodyEl,
        this.marketMultipliers,
        this.player,
        (specId, price) => this.buyWholesalePart(specId, price),
        (kind, cost) => this.buySupply(kind, cost)
      );
    } else if (this.activeModal === 'SHADY') {
      const titles: Record<string, string> = {
        gpu: 'Arxa Küçə · GPU Qaçaqçısı',
        cpu: 'Arxa Küçə · Fləqman CPU & Plata',
        core: 'Arxa Küçə · RAM, Disk, PSU & Soyutma',
        scrap: 'Arxa Küçə · Gecə Hurdası (Çox Xarab / Ucuz)',
      };
      const dealerTitle = titles[this.activeShadyDealerId] ?? 'Arxa Küçə Gecə Bazarı';
      titleEl.textContent = dealerTitle;
      renderShadyDealerModal(
        bodyEl,
        this.shadyInventories[this.activeShadyDealerId] ?? [],
        this.player,
        this.marketMultipliers,
        (uid, price) => this.buyShadyItem(uid, price),
        dealerTitle,
        this.activeShadyDealerId
      );
    } else if (this.activeModal === 'PARK') {
      titleEl.textContent = 'Məhəllə Parkı · Əyləncələr';
      this.parkDispose = renderParkModal(bodyEl, this.activeParkActivityId, this.player, {
        onSpend: (amount, reason) => {
          if (this.player.cash < amount) {
            soundEngine.errorBuzz();
            this.toast(`${reason} üçün pul çatmır.`, 'danger');
            return false;
          }
          this.player.cash -= amount;
          this.updateHud();
          return true;
        },
        onReward: (cash, rep, message) => {
          if (cash > 0) this.player.cash += cash;
          if (rep > 0) this.player.reputation = Math.min(100, this.player.reputation + rep);
          this.toast(message, 'ok');
          this.updateHud();
          this.save(true);
        },
        onSpeedBoost: (mult, sec, label) => {
          this.speedBoostMult = Math.max(this.speedBoostMult, mult);
          this.speedBoostTimer = Math.max(this.speedBoostTimer, sec);
          this.toast(`${label}: ${sec}s sürət bonusu!`, 'ok');
        },
        onRefreshHud: () => this.updateHud(),
        onSwitchActivity: (id) => {
          this.activeParkActivityId = id;
          this.renderActiveModal();
        },
      });
    } else if (this.activeModal === 'RIVAL_SHOP') {
      const plot = this.plots.find((p) => p.plotId === this.activeRivalPlotId);
      if (!plot) {
        this.closeModal();
        return;
      }
      titleEl.textContent = `Rəqib Dükanı: ${plot.branchName}`;
      const list = this.rivalListings.filter((l) => l.plotId === plot.plotId);
      renderRivalShopModal(bodyEl, plot, list, this.player, (listingId) => {
        void this.buyRivalListing(listingId);
      });
    } else if (this.activeModal === 'LEADERBOARD') {
      titleEl.textContent = 'Liderlər Cədvəli (Online)';
      const onlineSet = new Set<string>([
        ...this.supabase.getOnlineUsernames(),
        ...this.remoteOnlinePlayers
          .filter((p) => !p.isBot)
          .map((p) => p.name.trim().toLowerCase()),
        this.player.name.trim().toLowerCase(),
      ]);
      const friendStatuses = new Map<string, 'FRIEND' | 'PENDING'>();
      for (const f of this.friendsState.friends) {
        friendStatuses.set(f.username.trim().toLowerCase(), 'FRIEND');
      }
      for (const r of this.friendsState.incoming) {
        friendStatuses.set(r.username.trim().toLowerCase(), 'PENDING');
      }
      for (const r of this.friendsState.outgoing) {
        friendStatuses.set(r.username.trim().toLowerCase(), 'PENDING');
      }
      renderLeaderboardModal(
        bodyEl,
        this.leaderboardEntries,
        this.player.name,
        onlineSet,
        this.leaderboardLoading,
        () => {
          soundEngine.click();
          void this.refreshLeaderboard();
        },
        friendStatuses,
        (username) => {
          void this.sendFriendRequestFromUi(username);
        }
      );
    } else if (this.activeModal === 'FRIENDS') {
      winEl.classList.add('narrow');
      titleEl.textContent = this.activeChatFriend
        ? `Xüsusi Çat · ${this.activeChatFriend.username}`
        : 'Dostlar və Xüsusi Çat';
      const onlineSet = new Set<string>([
        ...this.supabase.getOnlineUsernames(),
        ...this.remoteOnlinePlayers
          .filter((p) => !p.isBot)
          .map((p) => p.name.trim().toLowerCase()),
        this.player.name.trim().toLowerCase(),
      ]);
      renderFriendsModal(bodyEl, {
        activeTab: this.activeFriendsTab,
        state: this.friendsState,
        loading: this.friendsLoading,
        myAccountId: this.player.id,
        onlineUsernames: onlineSet,
        activeChatFriend: this.activeChatFriend,
        messages: this.dmMessages,
        chatLoading: this.dmLoading,
        onTab: (tab) => {
          this.activeFriendsTab = tab;
          soundEngine.click();
          this.renderActiveModal();
        },
        onRefresh: () => {
          soundEngine.click();
          void this.refreshFriendsState();
        },
        onSendRequest: (username) => {
          void this.sendFriendRequestFromUi(username);
        },
        onRespondRequest: async (requestId, accept) => {
          const res = await this.supabase.respondFriendRequest(requestId, accept);
          if (!res.ok) {
            soundEngine.errorBuzz();
            this.toast(res.error ?? 'Əməliyyat alınmadı.', 'danger');
            return;
          }
          soundEngine.click();
          this.toast(accept ? 'Dostluq qəbul edildi!' : 'İstək silindi.', accept ? 'ok' : 'info');
          await this.refreshFriendsState();
        },
        onRemoveFriend: async (friendAccountId) => {
          const res = await this.supabase.removeFriend(friendAccountId);
          if (!res.ok) {
            soundEngine.errorBuzz();
            this.toast(res.error ?? 'Dost silinmədi.', 'danger');
            return;
          }
          soundEngine.click();
          this.toast('Dostluq siyahısından silindi.', 'info');
          await this.refreshFriendsState();
        },
        onOpenChat: (friend) => {
          void this.openFriendChat(friend);
        },
        onCloseChat: () => {
          this.activeChatFriend = null;
          this.dmMessages = [];
          this.renderActiveModal();
          void this.refreshFriendsState();
        },
        onSendMessage: async (friendAccountId, body) => {
          const res = await this.supabase.sendDirectMessage(friendAccountId, body);
          if (!res.ok || !res.message) {
            soundEngine.errorBuzz();
            this.toast(res.error ?? 'Mesaj göndərilmədi.', 'danger');
            return;
          }
          this.dmMessages.push(res.message);
          const f = this.friendsState.friends.find((x) => x.accountId === friendAccountId);
          if (f) {
            f.lastMessage = res.message.body;
            f.lastAt = res.message.createdAt;
          }
          this.renderActiveModal();
        },
      });
    } else if (this.activeModal === 'IDEAS') {
      titleEl.textContent = this.isFounderUser() ? 'Fikirlər və İdeya İşığı' : 'Fikir Göndər';
      renderIdeasModal(bodyEl, {
        activeTab: this.activeIdeasTab,
        isFounder: this.isFounderUser(),
        myIdeas: this.myIdeas,
        founderIdeas: this.founderIdeas,
        loading: this.ideasLoading,
        onTab: (tab) => {
          this.activeIdeasTab = tab;
          soundEngine.click();
          this.renderActiveModal();
        },
        onRefresh: () => {
          soundEngine.click();
          void this.refreshIdeasState();
        },
        onSubmitIdea: async (title, bodyHtml) => {
          const res = await this.supabase.submitGameIdea(title, bodyHtml);
          if (!res.ok) {
            soundEngine.errorBuzz();
            this.toast(res.error ?? 'Fikir göndərilmədi.', 'danger');
            return;
          }
          soundEngine.cashChime();
          this.toast('Fikrin Fazilə göndərildi! Təşəkkürlər.', 'ok');
          await this.refreshIdeasState();
        },
        onReviewIdea: async (ideaId, status) => {
          const res = await this.supabase.reviewIdeaForFounder(ideaId, status);
          if (!res.ok) {
            soundEngine.errorBuzz();
            this.toast(res.error ?? 'Status dəyişdirilmədi.', 'danger');
            return;
          }
          soundEngine.click();
          this.toast(
            status === 'approved' ? 'Fikir bəyənildi.' : 'Fikir rədd edildi.',
            status === 'approved' ? 'ok' : 'info'
          );
          await this.refreshIdeasState();
        },
        onSetIdeaSkin: (username, grant) => {
          void this.setIdeaSkinForUser(username, grant);
        },
      });
    } else if (this.activeModal === 'UPDATE_NOTICE') {
      winEl.classList.add('narrow');
      titleEl.textContent = `${LATEST_RELEASE.title} · v${LATEST_RELEASE.version}`;
      this.renderUpdateNoticeModal(bodyEl);
    } else if (this.activeModal === 'RELEASE_NOTES') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Güncəlləmə Notları';
      this.renderReleaseNotesModal(bodyEl);
    } else if (this.activeModal === 'SETTINGS') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Ayarlar';
      this.renderSettingsModal(bodyEl);
    } else if (this.activeModal === 'GIFT') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Gözləyən Hədiyyələr';
      this.renderGiftModal(bodyEl);
    } else if (this.activeModal === 'NETWORK') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Hesab və Online Bağlantı';
      renderNetworkModal(
        bodyEl,
        this.supabase,
        this.networkStatus,
        this.player.name,
        async (url, key) => {
          await this.supabase.saveAndConnect(url, key, this.player);
          this.renderActiveModal();
          this.updateHud();
          this.toast(
            url ? 'Supabase bağlantısı yeniləndi.' : 'Yerli məhəllə rejiminə qayıdıldı.',
            'ok'
          );
        },
        async () => {
          await this.performLogout();
        },
        async (newName) => {
          await this.renamePlayerAccount(newName);
        }
      );
    }

    if (sameModal && prevScroll > 0) {
      bodyEl.scrollTop = prevScroll;
    }
  }

  private handleCustomerBuyOffer(cust: CustomerNPC, offer: number): void {
    if (offer > this.player.cash) {
      soundEngine.errorBuzz();
      this.toast('Kassada kifayət qədər pul yoxdur.', 'danger');
      return;
    }
    const res = getOfferAcceptanceChance(cust, offer);
    if (!res.accepted) {
      cust.dialogue = res.reply;
      soundEngine.errorBuzz();
      this.toast(res.reply, 'info');
      this.renderActiveModal();
      return;
    }
    const item = cust.offeredItem!;
    item.costBasis = offer;
    this.player.cash -= offer;
    this.player.inventory.push(item);
    this.player.stats.partsBought += 1;
    this.recordExpense(cust.targetPlotId, offer);
    soundEngine.cashChime();
    this.toast(`Razılaşma! ${getSpec(item.specId).name} ${offer} ₼-yə alındı.`, 'ok', true);
    this.sendCustomerAway(cust);
    this.closeModal();
    this.updateHud();
  }

  private quickBuyPartsForBuilder(
    items: Array<{ category: PartCategory; specId: string; price: number }>
  ): void {
    if (items.length === 0) return;
    const total = items.reduce((sum, it) => sum + it.price, 0);
    if (this.player.cash < total) {
      soundEngine.errorBuzz();
      this.toast('Kassada kifayət qədər pul yoxdur.', 'danger');
      return;
    }
    this.player.cash -= total;
    for (const it of items) {
      const created = generateNewWholesaleItem(it.specId, it.price);
      this.player.inventory.push(created);
      this.activePcParts[it.category] = created;
      this.player.stats.partsBought += 1;
    }
    this.recordExpense(this.player.activePlotId ?? this.starterPlotId, total);
    soundEngine.cashChime();
    this.toast(`${items.length} çatışmayan detal alındı və slotlara yerləşdirildi (-${total} ₼).`, 'ok');
    this.updateHud();
    this.renderActiveModal();
    this.save(true);
  }

  private autoBuildUltimatePc(pcName: string, orderCustomer?: CustomerNPC): void {
    const plan = planUltimateBuild(this.player.inventory, this.marketMultipliers);
    if (this.player.cash < plan.totalCost) {
      Object.assign(this.activePcParts, plan.fromInventory);
      soundEngine.errorBuzz();
      this.toast(
        `Ən güclü PC üçün çatışmayan detallara ${plan.totalCost.toLocaleString('en-US')} ₼ lazımdır (kassa çatmır).`,
        'danger'
      );
      this.renderActiveModal();
      return;
    }

    const finalParts: PcPartsMap = { ...plan.fromInventory };
    if (plan.totalCost > 0) {
      this.player.cash -= plan.totalCost;
      for (const m of plan.missingToBuy) {
        const bought = generateNewWholesaleItem(m.spec.id, m.price);
        this.player.inventory.push(bought);
        finalParts[m.category] = bought;
        this.player.stats.partsBought += 1;
      }
      this.recordExpense(this.player.activePlotId ?? this.starterPlotId, plan.totalCost);
    }

    const report = validatePcBuild(finalParts);
    if (!report.compatible) {
      Object.assign(this.activePcParts, finalParts);
      soundEngine.errorBuzz();
      this.toast('Uyğunluq xətası baş verdi.', 'danger');
      this.renderActiveModal();
      return;
    }

    const pc = buildAssembledPC(censorProfanity(pcName), finalParts, report);
    soundEngine.biosPostOk();
    soundEngine.cashChime();
    if (plan.missingToBuy.length > 0) {
      this.toast(
        `Çatışmayan ${plan.missingToBuy.length} fləqman detal alındı (-${plan.totalCost.toLocaleString('en-US')} ₼) və ən güclü PC yığıldı!`,
        'ok'
      );
    }
    this.handlePcBuilt(pc, orderCustomer);
    this.save(true);
  }

  private autoBuildOrderPc(pcName: string, orderCustomer: CustomerNPC): void {
    const req = orderCustomer.pcRequirement;
    if (!req) return;
    const plan = planOrderBuild(this.player.inventory, this.marketMultipliers, req);
    if (!plan.meetsRequirement) {
      soundEngine.errorBuzz();
      this.toast('Bu sifariş üçün uyğun kombinasiya tapılmadı.', 'danger');
      return;
    }
    if (this.player.cash < plan.totalCost) {
      Object.assign(this.activePcParts, plan.fromInventory);
      soundEngine.errorBuzz();
      this.toast(
        `Sifariş üçün çatışmayan detallara ${plan.totalCost.toLocaleString('en-US')} ₼ lazımdır (kassa çatmır).`,
        'danger'
      );
      this.renderActiveModal();
      return;
    }

    const finalParts: PcPartsMap = { ...plan.fromInventory };
    if (plan.totalCost > 0) {
      this.player.cash -= plan.totalCost;
      for (const m of plan.missingToBuy) {
        const bought = generateNewWholesaleItem(m.spec.id, m.price);
        this.player.inventory.push(bought);
        finalParts[m.category] = bought;
        this.player.stats.partsBought += 1;
      }
      this.recordExpense(this.getPrimaryOwnedPlotId(), plan.totalCost);
    }

    const report = validatePcBuild(finalParts);
    if (!report.compatible || report.benchmarkScore < req.minBenchmark) {
      Object.assign(this.activePcParts, finalParts);
      soundEngine.errorBuzz();
      this.toast('Yığım sifariş tələbinə cavab vermədi.', 'danger');
      this.renderActiveModal();
      return;
    }

    const pc = buildAssembledPC(censorProfanity(pcName), finalParts, report);
    soundEngine.biosPostOk();
    soundEngine.cashChime();
    this.handlePcBuilt(pc, orderCustomer);
    this.save(true);
  }

  private handlePcBuilt(pc: AssembledPC, orderCustomer?: CustomerNPC): void {
    pc.name = censorProfanity(pc.name);
    // Consume parts from player inventory
    const usedIds = new Set(
      Object.values(pc.parts)
        .filter(Boolean)
        .map((i) => i!.uid)
    );
    this.player.inventory = this.player.inventory.filter((i) => !usedIds.has(i.uid));
    this.activePcParts = {
      CPU: null,
      MOTHERBOARD: null,
      RAM: null,
      GPU: null,
      STORAGE: null,
      PSU: null,
      CASE_COOLER: null,
    };
    this.player.stats.pcsBuilt += 1;

    if (orderCustomer?.pcRequirement) {
      const pay = orderCustomer.pcRequirement.budget;
      this.player.cash += pay;
      this.player.reputation = Math.min(100, this.player.reputation + 6);
      this.recordRevenue(orderCustomer.targetPlotId, pay);
      this.toast(`${orderCustomer.name} sistemi təhvil aldı! +${pay} ₼`, 'ok', true);

      // Delayed consequence if player cut corners (cheap PSU / degraded VRAM / fake GPU)
      if (pc.stabilityRisk >= 0.35 && pc.riskReasons.length > 0) {
        this.pendingReturns.push({
          id: nextUid('ret'),
          customerName: orderCustomer.name,
          targetPlotId: orderCustomer.targetPlotId,
          triggerDay: this.day + 1,
          triggerMinute: Math.min(1100, this.gameMinutes + 120),
          reason: pc.riskReasons[0],
          refundAmount: Math.round(pay * 0.9),
        });
        this.toast('Xəbərdarlıq: Riskli yığım! Müştəri sabah problemlə qayıda bilər.', 'danger');
      }
      this.sendCustomerAway(orderCustomer);
    } else {
      this.player.assembledPCs.push(pc);
      this.toast(`"${pc.name}" anbara əlavə edildi.`, 'ok', true);
    }
    this.closeModal();
    this.updateHud();
  }

  private upgradeBranchFloor(plotId: number): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot) return;
    const status = getFloorUpgradeStatus(plot, this.player);
    if (!status.canUpgrade || !status.nextFloor) {
      soundEngine.errorBuzz();
      this.toast(status.reasons[0] ?? 'Mərtəbə artırmaq üçün şərtlər ödənmir.', 'danger');
      return;
    }
    this.player.cash -= status.cost;
    plot.floors = status.nextFloor;
    plot.baseMaxShelves = getBaseMaxShelves(plot);
    plot.maxShelves = getEffectiveMaxShelves(plot);
    void this.supabase.updateBranchFloorsAuthenticated(plotId, plot.floors);
    this.recordExpense(plotId, status.cost);
    soundEngine.cashChime();
    this.toast(
      `${plot.branchName}: ${FLOOR_NAMES_AZ[status.nextFloor]} açıldı! (+4 vitrin rəfi, yeni işçi yuvaları)`,
      'ok'
    );
    if (this.player.activePlotId === plotId) {
      this.activeShopFloor = status.nextFloor;
    }
    this.renderFloorSwitcher();
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private async rentNewBranch(plotId: number, branchName: string): Promise<void> {
    const ownedPlots = this.plots.filter((p) => p.isPlayerOwned);
    if (ownedPlots.length >= MAX_BRANCHES_PER_ACCOUNT) {
      soundEngine.errorBuzz();
      this.toast(`Bir hesabla maksimum ${MAX_BRANCHES_PER_ACCOUNT} filial aça bilərsən!`, 'danger');
      return;
    }
    const plot = this.plots.find((p) => p.plotId === plotId);
    if (!plot || plot.ownerId) {
      this.toast('Bu obyekt artıq tutulub!', 'danger');
      return;
    }
    const unlock = getNewBranchUnlockStatus(plot, ownedPlots, this.player);
    if (!unlock.canRent) {
      soundEngine.errorBuzz();
      this.toast(unlock.reasons[0] ?? 'Yeni filial üçün şərtlər ödənmir.', 'danger');
      return;
    }
    const claim = await this.supabase.claimPlotAuthenticated(plot, censorProfanity(branchName), this.player);
    if (!claim.ok) {
      soundEngine.errorBuzz();
      this.toast(claim.error ?? 'Bu obyekt artıq başqa oyunçuya aiddir!', 'danger');
      return;
    }
    this.player.cash -= unlock.deposit;
    const safeBranchName = censorProfanity(branchName);
    plot.ownerId = this.player.id;
    plot.ownerName = this.player.name;
    plot.branchName = safeBranchName;
    plot.isPlayerOwned = true;
    plot.isRivalBot = false;
    plot.floors = 1;
    plot.baseMaxShelves = getBaseMaxShelves(plot);
    plot.maxShelves = getEffectiveMaxShelves(plot);
    plot.staffCounts = {};
    this.applyEquippedShopTheme();
    this.player.stats.branchesOpened += 1;
    soundEngine.cashChime();
    this.toast(`Yeni filial açıldı: ${safeBranchName}! (-${unlock.deposit.toLocaleString('en-US')} ₼)`, 'ok');
    this.pushTradeMessage(
      {
        id: nextUid('claim'),
        senderId: 'system',
        senderName: 'Məhəllə',
        text: `${this.player.name} yeni filial açdı: ${safeBranchName} (${plot.title}).`,
        kind: 'SYSTEM',
        timestamp: Date.now(),
      },
      true
    );
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private isStaffActive(plot: ShopPlot, role: StaffRole): boolean {
    return plot.isPlayerOwned && !plot.isDisabled && getStaffCount(plot, role) > 0 && !plot.disabledStaff?.[role];
  }

  private ensureCosmetics() {
    if (!this.player.cosmetics) {
      this.player.cosmetics = {
        ownedShopThemes: ['classic'],
        equippedShopTheme: 'classic',
        ownedSkins: ['classic'],
        equippedSkin: 'classic',
      };
    }
    return this.player.cosmetics;
  }

  private async renamePlayerAccount(newName: string): Promise<void> {
    const res = await this.supabase.changeUsernameAuthenticated(newName, this.player.id);
    if (!res.ok || !res.username) {
      soundEngine.errorBuzz();
      this.toast(res.error ?? 'Oyunçu adı dəyişdirilə bilmədi.', 'danger');
      if (this.activeModal === 'NETWORK') this.renderActiveModal();
      return;
    }
    const oldName = res.oldUsername || this.player.name;
    this.player.name = res.username;
    for (const p of this.plots) {
      if (p.isPlayerOwned) {
        p.ownerName = this.player.name;
        if (p.branchName === oldName) {
          p.branchName = this.player.name;
        } else if (oldName && p.branchName.startsWith(`${oldName} #`)) {
          p.branchName = `${this.player.name}${p.branchName.slice(oldName.length)}`;
        }
      }
    }
    const myPlot =
      this.plots.find((p) => p.plotId === this.starterPlotId) ??
      this.plots.find((p) => p.isPlayerOwned);
    const mobTag = document.getElementById('mob-account-tag');
    if (mobTag && myPlot) {
      mobTag.textContent = `@${censorProfanity(this.player.name)} · ${myPlot.title}`;
    }
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true,
      this.activeShopFloor
    );
    soundEngine.cashChime();
    this.toast(`Oyunçu adın dəyişdirildi: @${this.player.name}`, 'ok');
    this.updateHud();
    if (this.activeModal === 'NETWORK') this.renderActiveModal();
    this.save(true);
  }

  private update5090EventButtonVisibility(): void {
    const nowMs = this.supabase.getAuthoritativeNowMs();
    const active = isRtx5090EventActive(nowMs);
    const owned = Boolean(this.player.cosmetics?.ownedSkins.includes(RTX_5090_SKIN_ID));
    const show = active || owned;
    const deskBtn = document.getElementById('btn-open-5090');
    const mobBtn = document.getElementById('btn-mob-5090');
    const badgeEl = document.getElementById('hud-5090-badge');
    if (deskBtn) deskBtn.style.display = show ? '' : 'none';
    if (mobBtn) mobBtn.style.display = show ? '' : 'none';
    if (badgeEl) {
      badgeEl.textContent = owned ? '✓' : formatCountdownAz(getRtx5090EventRemainingMs(nowMs));
    }
  }

  private contributeRtx5090Event(qty: number): void {
    const nowMs = this.supabase.getAuthoritativeNowMs();
    if (!isRtx5090EventActive(nowMs)) {
      soundEngine.errorBuzz();
      this.toast('RTX 5090 tədbirinin müddəti bitib.', 'danger');
      return;
    }
    const current = Math.max(0, this.player.rtx5090EventCount ?? 0);
    const remaining = Math.max(0, RTX_5090_TARGET_COUNT - current);
    const cleanQty = Math.max(0, Math.min(remaining, Math.floor(qty)));
    if (cleanQty <= 0) return;

    const totalCost = cleanQty * RTX_5090_FIXED_PRICE;
    if (this.player.cash < totalCost) {
      soundEngine.errorBuzz();
      this.toast('Kassada kifayət qədər pul yoxdur.', 'danger');
      return;
    }

    this.player.cash -= totalCost;
    const nextCount = current + cleanQty;
    this.player.rtx5090EventCount = nextCount;

    if (nextCount >= RTX_5090_TARGET_COUNT) {
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes(RTX_5090_SKIN_ID)) {
        cos.ownedSkins.push(RTX_5090_SKIN_ID);
      }
      if (!cos.ownedShopThemes.includes(RTX_5090_THEME_ID)) {
        cos.ownedShopThemes.push(RTX_5090_THEME_ID);
      }
      soundEngine.cashChime();
      this.toast('TƏBRİKLƏR! RTX 5090 Ustası və Qərargahı əbədi açıldı!', 'ok');
    } else {
      soundEngine.cashChime();
      this.toast(
        `+${cleanQty.toLocaleString('en-US')}× RTX 5090 əlavə edildi (${nextCount.toLocaleString('en-US')}/${RTX_5090_TARGET_COUNT.toLocaleString('en-US')})`,
        'ok'
      );
    }

    this.update5090EventButtonVisibility();
    this.updateHud();
    this.renderActiveModal();
    this.save(true);
  }

  private renderSeasonRewardModal(bodyEl: HTMLElement): void {
    const rw = this.pendingSeasonReward;
    if (!rw) {
      bodyEl.innerHTML = `<div class="box" style="text-align:center;color:var(--text-muted);">Gözləyən mövsüm mükafatı yoxdur.</div>`;
      return;
    }
    bodyEl.innerHTML = `
      <div class="box" style="border-color:#facc15;background:linear-gradient(145deg,rgba(180,120,16,0.22),rgba(15,23,42,0.92));display:flex;flex-direction:column;gap:12px;text-align:center;">
        <div style="font-size:13px;color:#fde68a;font-weight:700;">Mövsüm #${rw.endedSeasonId} yekunlaşdı · Mövsüm #${rw.seasonId} başladı!</div>
        <div style="display:flex;justify-content:center;align-items:center;gap:12px;font-size:15px;">
          <span class="mono" style="color:#94a3b8;">${rw.oldScore.toLocaleString('en-US')} xal</span>
          <span style="color:#facc15;font-weight:800;">→</span>
          <strong class="mono" style="color:#38bdf8;">${rw.newScore.toLocaleString('en-US')} xal</strong>
        </div>
        <div style="font-size:12px;color:#cbd5e1;">
          Kəsilən <strong class="mono">${rw.pointsCut.toLocaleString('en-US')}</strong> xal əvəzinə kassana mükafat:
        </div>
        <div class="mono" style="font-size:24px;font-weight:900;color:#4ade80;">+${rw.cashReward.toLocaleString('en-US')} ₼</div>
        <button class="btn-success" id="btn-claim-season-reward" style="padding:10px 18px;font-size:13.5px;">Mükafatı Kassaya Al</button>
      </div>
    `;
    bodyEl.querySelector('#btn-claim-season-reward')?.addEventListener('click', async () => {
      const btn = bodyEl.querySelector<HTMLButtonElement>('#btn-claim-season-reward');
      if (btn) btn.disabled = true;
      const res = await this.supabase.claimSeasonReward();
      if (res.ok && res.claimed && res.reward) {
        this.player.cash += res.reward.cashReward;
        this.pendingSeasonReward = null;
        soundEngine.cashChime();
        this.toast(`Mövsüm mükafatı alındı: +${res.reward.cashReward.toLocaleString('en-US')} ₼`, 'ok');
        this.updateHud();
        this.save(true);
        this.closeModal();
      } else {
        this.pendingSeasonReward = null;
        this.closeModal();
      }
    });
  }

  private updateGiftButtonVisibility(): void {
    const hasUpdateGift = (LATEST_RELEASE.gifts?.length ?? 0) > 0 || LATEST_RELEASE.giftQty > 0;
    const hasAny =
      (this.pendingUpdateNotice && hasUpdateGift) ||
      this.pendingWinterGift ||
      this.pendingOgGift ||
      this.pendingStarterGift ||
      this.pendingGithubNotice ||
      this.pendingIdeaNotice ||
      this.pendingVizierNotice;
    const desktopBtn = document.getElementById('btn-open-gift');
    const mobBtn = document.getElementById('btn-mob-gift');
    if (desktopBtn) desktopBtn.style.display = hasAny ? '' : 'none';
    if (mobBtn) mobBtn.style.display = hasAny ? '' : 'none';
  }

  private renderReleaseNotesModal(bodyEl: HTMLElement): void {
    const cardsHtml = RELEASE_HISTORY.map((rel, idx) => {
      const isLatest = idx === 0;
      const highlightsHtml = rel.highlights
        .map(
          (line) =>
            `<div style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:#e6edf3;line-height:1.4;">
              <span style="color:var(--accent-copper);font-weight:700;">•</span>
              <span>${line}</span>
            </div>`
        )
        .join('');
      const borderStyle = isLatest
        ? 'border-color:var(--accent-copper);background:linear-gradient(135deg,#181d26 0%,#12161d 100%);'
        : 'border-color:var(--border-subtle);background:var(--bg-panel);';
      const badgeHtml = isLatest
        ? `<span class="tag ok mono" style="border-color:var(--accent-copper);color:#ffd04d;">v${rel.version} · Canlı</span>`
        : `<span class="tag mono" style="color:var(--text-muted);">v${rel.version}</span>`;
      const contributorsHtml = rel.contributors?.length
        ? `<div class="mono" style="margin-top:4px;padding-top:7px;border-top:1px solid var(--border-subtle);font-size:11px;color:var(--text-muted);display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span>GitHub:</span>
            ${rel.contributors
              .map(
                (u) =>
                  `<a href="https://github.com/${u}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-copper);text-decoration:none;">@${u}</a>`
              )
              .join('<span style="opacity:0.5;">·</span>')}
          </div>`
        : '';

      return `
        <div class="box" style="${borderStyle}display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:#f8fafc;">Silikon Məhəlləsi · ${rel.title}</strong>
            ${badgeHtml}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:2px;">
            ${highlightsHtml}
          </div>
          ${contributorsHtml}
        </div>
      `;
    }).join('');

    bodyEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">${cardsHtml}</div>`;
  }

  private renderSettingsModal(bodyEl: HTMLElement): void {
    const soundEnabled = !soundEngine.isMuted();
    const notifEnabled = this.notificationsEnabled;
    bodyEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;">
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong style="font-size:13px;color:#f8fafc;">Oyun Səsləri</strong>
            <span id="settings-sound-label" class="mono" style="font-size:11px;color:${soundEnabled ? 'var(--accent-green)' : 'var(--text-muted)'};">${soundEnabled ? 'Açıq' : 'Bağlı'}</span>
          </div>
          <label class="toggle-switch" title="Səsi aç / bağla">
            <input type="checkbox" id="toggle-sound-setting" ${soundEnabled ? 'checked' : ''} />
            <span class="toggle-track"></span>
          </label>
        </div>
        <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;">
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong style="font-size:13px;color:#f8fafc;">Bildirişlər (satış / təmir)</strong>
            <span id="settings-notif-label" class="mono" style="font-size:11px;color:${notifEnabled ? 'var(--accent-green)' : 'var(--text-muted)'};">${notifEnabled ? 'Açıq' : 'Bağlı (vacib mesajlar həmişə görünür)'}</span>
          </div>
          <label class="toggle-switch" title="Bildirişləri aç / bağla">
            <input type="checkbox" id="toggle-notif-setting" ${notifEnabled ? 'checked' : ''} />
            <span class="toggle-track"></span>
          </label>
        </div>
      </div>
    `;

    const chk = bodyEl.querySelector<HTMLInputElement>('#toggle-sound-setting');
    const lbl = bodyEl.querySelector<HTMLElement>('#settings-sound-label');
    chk?.addEventListener('change', () => {
      const enabled = chk.checked;
      soundEngine.setMuted(!enabled);
      if (enabled) soundEngine.click();
      if (lbl) {
        lbl.textContent = enabled ? 'Açıq' : 'Bağlı';
        lbl.style.color = enabled ? 'var(--accent-green)' : 'var(--text-muted)';
      }
    });

    const notifChk = bodyEl.querySelector<HTMLInputElement>('#toggle-notif-setting');
    const notifLbl = bodyEl.querySelector<HTMLElement>('#settings-notif-label');
    notifChk?.addEventListener('change', () => {
      const enabled = notifChk.checked;
      this.notificationsEnabled = enabled;
      try {
        localStorage.setItem('silicon_street_notifications_enabled', enabled ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      soundEngine.click();
      if (notifLbl) {
        notifLbl.textContent = enabled ? 'Açıq' : 'Bağlı (vacib mesajlar həmişə görünür)';
        notifLbl.style.color = enabled ? 'var(--accent-green)' : 'var(--text-muted)';
      }
      if (!enabled) {
        if (this.toastTimer !== null) {
          window.clearTimeout(this.toastTimer);
          this.toastTimer = null;
        }
        document.getElementById('toast-container')?.replaceChildren();
      }
    });
  }

  private renderUpdateNoticeModal(bodyEl: HTMLElement): void {
    const gifts =
      LATEST_RELEASE.gifts && LATEST_RELEASE.gifts.length > 0
        ? LATEST_RELEASE.gifts
        : LATEST_RELEASE.giftQty > 0 && LATEST_RELEASE.giftSpecId
          ? [{ specId: LATEST_RELEASE.giftSpecId, qty: LATEST_RELEASE.giftQty, label: LATEST_RELEASE.giftLabel }]
          : [];
    const hasGift = this.pendingUpdateNotice && gifts.length > 0;
    const notice = this.player.economyNotice;

    const economyBoxHtml = notice
      ? `<div class="box" style="padding:10px 12px;background:rgba(217,130,43,0.1);border-color:var(--accent-copper);display:flex;flex-direction:column;gap:6px;">
          <strong style="font-size:13px;color:#ffd04d;">${notice.title || 'İqtisadi Tarazlama · Şəxsi Bildiriş'}</strong>
          <div class="mono" style="font-size:13px;color:#f8fafc;">
            Köhnə balansın: <strong>${notice.oldCash.toLocaleString('en-US')} ₼</strong> → Yeni balansın: <strong style="color:var(--accent-green);">${notice.newCash.toLocaleString('en-US')} ₼</strong>
          </div>
          <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">${notice.reason}</div>
        </div>`
      : '';

    const highlightsHtml = LATEST_RELEASE.highlights
      .map(
        (line) =>
          `<div style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:#e6edf3;line-height:1.4;">
            <span style="color:var(--accent-copper);font-weight:700;flex-shrink:0;">·</span>
            <span>${line}</span>
          </div>`
      )
      .join('');

    const giftBoxHtml = hasGift
      ? `<div class="box" style="padding:10px 12px;background:rgba(11,15,20,0.75);border-color:#d9822b;display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:12.5px;color:#f8fafc;">Pulsuz Fləqman Hədiyyə Dəsti</strong>
            <strong class="mono" style="color:#ffd04d;font-size:12px;">${gifts.length}× HƏDİYYƏ</strong>
          </div>
          ${gifts
            .map(
              (g) =>
                `<div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:#e6edf3;">
                  <span>${g.label}</span>
                  <span class="mono" style="color:var(--accent-green);font-weight:700;">+${g.qty}×</span>
                </div>`
            )
            .join('')}
        </div>`
      : '';

    const btnLabel = hasGift
      ? 'Hədiyyə Dəstini Götür (3 Fləqman Detal)'
      : 'Davam Et';

    const contributorsHtml = LATEST_RELEASE.contributors?.length
      ? `<div class="mono" style="margin-top:4px;padding-top:7px;border-top:1px solid var(--border-subtle);font-size:11px;color:var(--text-muted);display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span>GitHub:</span>
          ${LATEST_RELEASE.contributors
            .map(
              (u) =>
                `<a href="https://github.com/${u}" target="_blank" rel="noopener noreferrer" style="color:var(--accent-copper);text-decoration:none;">@${u}</a>`
            )
            .join('<span style="opacity:0.5;">·</span>')}
        </div>`
      : '';

    bodyEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${economyBoxHtml}
        <div class="box" style="display:flex;flex-direction:column;gap:8px;border-color:var(--accent-copper);background:linear-gradient(135deg, #131a24, #1e1913);">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:#f8fafc;">Silikon Məhəlləsi</strong>
            <span class="tag ok mono" style="border-color:var(--accent-copper);color:#ffd04d;">v${LATEST_RELEASE.version} · Canlı</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:2px;">
            ${highlightsHtml}
          </div>
          ${contributorsHtml}
        </div>
        ${giftBoxHtml}
        <button class="btn-primary" id="btn-claim-update-gift" style="width:100%;padding:10px 14px;font-size:13px;">
          ${btnLabel}
        </button>
      </div>
    `;

    bodyEl
      .querySelector<HTMLButtonElement>('#btn-claim-update-gift')
      ?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = hasGift ? 'Götürülür...' : 'Yadda saxlanılır...';
        if (this.pendingUpdateNotice) {
          const res = await this.supabase.claimUpdateGiftAuthenticated(GAME_VERSION);
          if (hasGift) {
            if (res.ok && res.claimed) {
              for (const item of gifts) {
                for (let i = 0; i < item.qty; i++) {
                  const g = generateNewWholesaleItem(item.specId, 0);
                  g.originNote = `v${GAME_VERSION} güncəlləmə hədiyyəsi`;
                  this.player.inventory.push(g);
                }
              }
              soundEngine.cashChime();
              this.toast(
                `v${GAME_VERSION} hədiyyə dəsti alındı: 1× Ryzen 9 9950X3D, 1× RTX 5080, 1× X870E!`,
                'ok'
              );
            } else {
              this.toast('Bu güncəlləmə hədiyyəsi artıq götürülüb.', 'info');
            }
          } else {
            soundEngine.click();
          }
        } else {
          soundEngine.click();
        }
        this.player.economyNotice = null;
        this.pendingUpdateNotice = false;
        this.updateGiftButtonVisibility();
        this.updateHud();
        this.save(true);
        if (
          this.pendingWinterGift ||
          this.pendingOgGift ||
          this.pendingStarterGift ||
          this.pendingGithubNotice ||
          this.pendingIdeaNotice ||
          this.pendingVizierNotice
        ) {
          this.openModal('GIFT');
        } else {
          this.closeModal();
        }
      });
  }

  private renderGiftModal(bodyEl: HTMLElement): void {
    const sections: string[] = [];

    if (this.pendingWinterGift && isWinterGiftActive()) {
      const winterSkin = getPlayerSkin('winter_frost_skin');
      const winterTheme = getShopTheme('winter_frost_hq');
      sections.push(`
        <div class="box" style="border-color:#7dd3fc;background:linear-gradient(135deg, #102437, #19344f);display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:#e0f2fe;display:flex;align-items:center;gap:6px;">${SNOWFLAKE_SVG} Hamıya Pulsuz Qış Hədiyyəsi</strong>
            <span class="tag ok" style="border-color:#7dd3fc;color:#7dd3fc;">PULSUZ · 01.03.2027-dək</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div style="padding:8px;background:rgba(11,15,20,0.62);border:1px solid #355470;display:flex;align-items:center;gap:8px;">
              ${renderSkinMiniPreviewHtml(winterSkin)}
              <div style="font-size:11.5px;">
                <strong style="color:#f8fafc;display:block;">Qış Ustası</strong>
                <span style="color:#7dd3fc;">Pulsuz skin</span>
              </div>
            </div>
            <div style="padding:8px;background:rgba(11,15,20,0.62);border:1px solid #355470;display:flex;flex-direction:column;gap:5px;">
              ${renderThemeMiniPreviewHtml(winterTheme, SNOWFLAKE_SVG)}
              <div style="font-size:11.5px;">
                <strong style="color:#f8fafc;">Qış Emalatxanası</strong>
                <span style="color:#7dd3fc;display:block;">Pulsuz filial</span>
              </div>
            </div>
          </div>
          <div style="padding:8px 10px;background:rgba(11,15,20,0.7);border:1px solid #d9822b;display:flex;justify-content:space-between;align-items:center;font-size:12.5px;">
            <span><strong>RTX 5090 32GB</strong> · Təzə (100%)</span>
            <strong class="mono" style="color:#ffd04d;font-size:14px;">20× PULSUZ</strong>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-primary" id="btn-claim-winter-equip" style="flex:1;min-width:160px;padding:9px 12px;font-size:12.5px;">Pulsuz Götür və Tax</button>
            <button id="btn-claim-winter-only" style="padding:9px 12px;font-size:12.5px;">Yalnız Götür</button>
          </div>
        </div>
      `);
    }

    if (this.pendingOgGift) {
      sections.push(`
        <div class="box" style="border-color:#4fd1c5;background:linear-gradient(135deg, rgba(79,209,197,0.16), rgba(15,23,42,0.35));display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#4fd1c5;">Özəl 4-lü Hədiyyə Paketi</strong>
            <span class="tag ok">Özəl OG</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;">
            <div>· <strong class="mono" style="color:var(--accent-green);">+15,000 ₼</strong> Nağd Kassa</div>
            <div>· <strong class="mono" style="color:#ffd04d;">5× RTX 5090 32GB</strong> (100% təzə)</div>
            <div>· <strong>Özəl 4-lü OG</strong> Xarakter Skini + <strong>Özəl 4-lü Salonu</strong> Dükan Dizaynı</div>
          </div>
          <button class="btn-primary" id="btn-claim-og-gift" style="padding:9px 14px;font-size:13px;">Hədiyyələri Götür</button>
        </div>
      `);
    }

    if (this.pendingStarterGift) {
      sections.push(`
        <div class="box" style="border-color:#ffbe2e;background:linear-gradient(135deg, rgba(255,190,46,0.16), rgba(15,23,42,0.35));display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#ffe082;">Yeni Hesab Hədiyyəsi</strong>
            <span class="tag warn">Xoş gəldin</span>
          </div>
          <div style="font-size:12.5px;">
            · <strong class="mono" style="color:#ffd04d;">1× RTX 5090 32GB</strong> (100% təzə)
          </div>
          <button class="btn-primary" id="btn-claim-starter-gift" style="padding:9px 14px;font-size:13px;">Hədiyyəni Götür</button>
        </div>
      `);
    }

    if (this.pendingGithubNotice) {
      sections.push(`
        <div class="box" style="border-color:#f0f6fc;background:linear-gradient(135deg, #0d1117, #1c2128);display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#ffffff;">GitHub Töhfəçisi Mükafatı</strong>
            <span class="tag" style="border-color:#f0f6fc;color:#f0f6fc;">Ağ / Qara</span>
          </div>
          <div style="font-size:12.5px;color:#cbd5e1;">
            · <strong>GitHub Töhfəçisi</strong> Xarakter Skini + <strong>GitHub Emalatxanası</strong> Dükan Dizaynı
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn-primary" id="btn-equip-gh-gift" style="flex:1;padding:8px 12px;">Dərhal Geyin</button>
            <button id="btn-close-gh-gift" style="padding:8px 14px;">Bağla</button>
          </div>
        </div>
      `);
    }

    if (this.pendingIdeaNotice) {
      sections.push(`
        <div class="box" style="border-color:#fbbf24;background:linear-gradient(135deg, #161f2e, #242116);display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#fef08a;display:flex;align-items:center;gap:6px;">${LIGHTBULB_SVG} İdeya İşığı Mükafatı</strong>
            <span class="tag ok" style="border-color:#fbbf24;color:#fef08a;">Özəl İşıq</span>
          </div>
          <div style="font-size:12.5px;color:#cbd5e1;">
            · <strong>İdeya İşığı</strong> Xarakter Skini + <strong>İşıq Studiyası</strong> Filial Görünüşü
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn-primary" id="btn-equip-idea-gift" style="flex:1;padding:8px 12px;">Dərhal Geyin</button>
            <button id="btn-close-idea-gift" style="padding:8px 14px;">Bağla</button>
          </div>
        </div>
      `);
    }

    if (this.pendingVizierNotice) {
      const vizierSkin = getPlayerSkin('vizier_skin');
      const vizierTheme = getShopTheme('vizier_hq');
      sections.push(`
        <div class="box" style="border-color:#93c5fd;background:linear-gradient(135deg, #121824, #1e2a3f);display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:#f1f5f9;display:flex;align-items:center;gap:6px;">${VIZIER_CROWN_SVG} Baş Vəzir Dəsti Sizə Verildi!</strong>
            <span class="tag" style="border-color:#93c5fd;color:#e0f2fe;">Platin · Özəl</span>
          </div>
          <div class="grid-2" style="gap:8px;">
            <div style="padding:8px;background:rgba(11,15,20,0.62);border:1px solid #475569;border-radius:10px;display:flex;align-items:center;gap:10px;">
              ${renderSkinMiniPreviewHtml(vizierSkin)}
              <div style="font-size:11.5px;color:#cbd5e1;line-height:1.35;">
                <strong style="color:#f8fafc;display:block;">Baş Vəzir</strong>
                <span>Yenilənmiş platin və sapfir xarakter libası.</span>
              </div>
            </div>
            <div style="padding:8px;background:rgba(11,15,20,0.62);border:1px solid #475569;border-radius:10px;display:flex;flex-direction:column;gap:4px;">
              ${renderThemeMiniPreviewHtml(vizierTheme, VIZIER_CROWN_SVG)}
              <strong style="font-size:11.5px;color:#f8fafc;">Vəzir Divanı</strong>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn-primary" id="btn-equip-vizier-gift" style="flex:1;padding:8px 12px;">Dərhal Geyin və Tətbiq Et</button>
            <button id="btn-close-vizier-gift" style="padding:8px 14px;">Bağla</button>
          </div>
        </div>
      `);
    }

    bodyEl.innerHTML =
      sections.length > 0
        ? `<div style="display:flex;flex-direction:column;gap:10px;">${sections.join('')}</div>`
        : `<div class="box" style="text-align:center;color:#9aa7b6;">Gözləyən hədiyyə yoxdur.</div>`;

    const claimWinter = async (equipNow: boolean) => {
      if (!isWinterGiftActive()) {
        this.pendingWinterGift = false;
        this.updateGiftButtonVisibility();
        this.toast('Qış hədiyyəsi 2027 qış fəslinin sonunda bitib.', 'info');
        this.closeModal();
        return;
      }
      const b1 = bodyEl.querySelector<HTMLButtonElement>('#btn-claim-winter-equip');
      const b2 = bodyEl.querySelector<HTMLButtonElement>('#btn-claim-winter-only');
      if (b1) b1.disabled = true;
      if (b2) b2.disabled = true;
      const res = await this.supabase.claimWinterGiftAuthenticated();
      if (!res.ok || !res.claimed) {
        this.pendingWinterGift = false;
        this.updateGiftButtonVisibility();
        this.toast('Qış hədiyyəsi artıq götürülüb.', 'info');
        if (this.pendingOgGift || this.pendingStarterGift || this.pendingGithubNotice) {
          this.renderActiveModal();
        } else {
          this.closeModal();
        }
        return;
      }
      for (let i = 0; i < 20; i++) {
        const g = generateNewWholesaleItem('gpu-rtx-5090', 0);
        g.originNote = 'Pulsuz Qış hədiyyəsi';
        this.player.inventory.push(g);
      }
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes('winter_frost_skin')) cos.ownedSkins.push('winter_frost_skin');
      if (!cos.ownedShopThemes.includes('winter_frost_hq')) cos.ownedShopThemes.push('winter_frost_hq');
      if (equipNow) {
        cos.equippedSkin = 'winter_frost_skin';
        cos.equippedShopTheme = 'winter_frost_hq';
        this.applyEquippedShopTheme();
        this.supabase.broadcastPlayer(
          this.player,
          this.plots.filter((p) => p.isPlayerOwned).length,
          true,
          this.activeShopFloor
        );
      }
      this.pendingWinterGift = false;
      this.updateGiftButtonVisibility();
      soundEngine.cashChime();
      this.toast('Qış hədiyyəsi alındı: Qış skini, filialı və 20× RTX 5090!', 'ok');
      this.updateHud();
      this.save(true);
      if (this.pendingOgGift || this.pendingStarterGift || this.pendingGithubNotice) {
        this.renderActiveModal();
      } else {
        this.closeModal();
      }
    };
    bodyEl.querySelector('#btn-claim-winter-equip')?.addEventListener('click', () => {
      void claimWinter(true);
    });
    bodyEl.querySelector('#btn-claim-winter-only')?.addEventListener('click', () => {
      void claimWinter(false);
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-claim-og-gift')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      btn.textContent = 'Götürülür...';
      const ogRes = await this.supabase.claimOgGiftAuthenticated();
      if (!ogRes.ok || !ogRes.claimed) {
        this.pendingOgGift = false;
        this.updateGiftButtonVisibility();
        this.toast('Bu hədiyyə artıq götürülüb.', 'info');
        this.closeModal();
        return;
      }
      this.player.cash += 15000;
      for (let i = 0; i < 5; i++) {
        const giftGpu = generateNewWholesaleItem('gpu-rtx-5090', 0);
        giftGpu.originNote = 'İlk 3 oyunçu hədiyyəsi';
        this.player.inventory.push(giftGpu);
      }
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes('og_pioneer')) cos.ownedSkins.push('og_pioneer');
      if (!cos.ownedShopThemes.includes('og_pioneer_hq')) cos.ownedShopThemes.push('og_pioneer_hq');
      this.pendingOgGift = false;
      this.updateGiftButtonVisibility();
      soundEngine.cashChime();
      this.toast('Hədiyyə götürüldü: +15,000 ₼, 5× RTX 5090 və OG Skini!', 'ok');
      this.updateHud();
      this.save(true);
      if (this.pendingStarterGift || this.pendingGithubNotice) {
        this.renderActiveModal();
      } else {
        this.closeModal();
      }
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-claim-starter-gift')?.addEventListener('click', () => {
      const starter5090 = generateNewWholesaleItem('gpu-rtx-5090', 0);
      starter5090.originNote = 'Yeni hesab hədiyyəsi';
      this.player.inventory.push(starter5090);
      this.pendingStarterGift = false;
      this.updateGiftButtonVisibility();
      soundEngine.cashChime();
      this.toast('Yeni hesab hədiyyəsi götürüldü: 1× RTX 5090 32GB!', 'ok');
      this.updateHud();
      this.save(true);
      if (this.pendingOgGift || this.pendingGithubNotice) {
        this.renderActiveModal();
      } else {
        this.closeModal();
      }
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-equip-gh-gift')?.addEventListener('click', () => {
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes('github_contrib')) cos.ownedSkins.push('github_contrib');
      if (!cos.ownedShopThemes.includes('github_hq')) cos.ownedShopThemes.push('github_hq');
      cos.equippedSkin = 'github_contrib';
      cos.equippedShopTheme = 'github_hq';
      this.applyEquippedShopTheme();
      this.supabase.broadcastPlayer(
        this.player,
        this.plots.filter((p) => p.isPlayerOwned).length,
        true,
        this.activeShopFloor
      );
      this.pendingGithubNotice = false;
      this.updateGiftButtonVisibility();
      soundEngine.click();
      this.toast('GitHub Töhfəçisi skini və dükan dizaynı aktiv edildi!', 'ok');
      this.save(true);
      this.closeModal();
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-close-gh-gift')?.addEventListener('click', () => {
      this.pendingGithubNotice = false;
      this.updateGiftButtonVisibility();
      this.closeModal();
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-equip-idea-gift')?.addEventListener('click', () => {
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes('idea_innovator')) cos.ownedSkins.push('idea_innovator');
      if (!cos.ownedShopThemes.includes('idea_studio_hq')) cos.ownedShopThemes.push('idea_studio_hq');
      cos.equippedSkin = 'idea_innovator';
      cos.equippedShopTheme = 'idea_studio_hq';
      this.applyEquippedShopTheme();
      this.supabase.broadcastPlayer(
        this.player,
        this.plots.filter((p) => p.isPlayerOwned).length,
        true,
        this.activeShopFloor
      );
      this.pendingIdeaNotice = false;
      this.updateGiftButtonVisibility();
      soundEngine.click();
      this.toast('İdeya İşığı skini və İşıq Studiyası aktiv edildi!', 'ok');
      this.save(true);
      this.closeModal();
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-close-idea-gift')?.addEventListener('click', () => {
      this.pendingIdeaNotice = false;
      this.updateGiftButtonVisibility();
      this.closeModal();
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-equip-vizier-gift')?.addEventListener('click', () => {
      const cos = this.ensureCosmetics();
      if (!cos.ownedSkins.includes('vizier_skin')) cos.ownedSkins.push('vizier_skin');
      if (!cos.ownedShopThemes.includes('vizier_hq')) cos.ownedShopThemes.push('vizier_hq');
      cos.equippedSkin = 'vizier_skin';
      cos.equippedShopTheme = 'vizier_hq';
      cos.vizierNoticeSeen = true;
      this.applyEquippedShopTheme();
      this.supabase.broadcastPlayer(
        this.player,
        this.plots.filter((p) => p.isPlayerOwned).length,
        true,
        this.activeShopFloor
      );
      this.pendingVizierNotice = false;
      this.updateGiftButtonVisibility();
      soundEngine.cashChime();
      this.toast('Baş Vəzir skini və Vəzir Divanı aktiv edildi!', 'ok');
      this.save(true);
      if (this.pendingWinterGift || this.pendingOgGift || this.pendingStarterGift || this.pendingGithubNotice || this.pendingIdeaNotice) {
        this.renderActiveModal();
      } else {
        this.closeModal();
      }
    });

    bodyEl.querySelector<HTMLButtonElement>('#btn-close-vizier-gift')?.addEventListener('click', () => {
      const cos = this.ensureCosmetics();
      cos.vizierNoticeSeen = true;
      this.pendingVizierNotice = false;
      this.updateGiftButtonVisibility();
      this.save(true);
      if (this.pendingWinterGift || this.pendingOgGift || this.pendingStarterGift || this.pendingGithubNotice || this.pendingIdeaNotice) {
        this.renderActiveModal();
      } else {
        this.closeModal();
      }
    });
  }

  private isFounderUser(): boolean {
    return (
      this.player.id === '86cc36c7-0da7-47d1-98a1-2be662d8450d' ||
      this.player.name.trim().toLowerCase() === 'fazil'
    );
  }

  private syncServerExclusiveCosmetics(grantedSkins: string[], grantedThemes: string[]): void {
    const cos = this.ensureCosmetics();
    const allowedSkins = new Set(grantedSkins);
    const allowedThemes = new Set(grantedThemes);

    if (this.isFounderUser()) {
      allowedSkins.add('founder_skin');
      allowedThemes.add('founder_hq');
    }
    if (this.player.id === '33cdc120-a5a2-4ce7-8bdb-03ff8bc80bd3' || allowedSkins.has('vizier_skin')) {
      allowedSkins.add('vizier_skin');
      allowedThemes.add('vizier_hq');
    }
    if (this.player.id === 'd0a71019-d737-4d82-9a5f-9ae30156ff05') {
      allowedSkins.add('og_pioneer');
      allowedThemes.add('og_pioneer_hq');
    }
    if (this.player.id === '4332ae66-2416-43ae-a24d-d835e4d90910') {
      allowedSkins.add('og_rose');
      allowedThemes.add('og_rose_hq');
    }
    if ((this.player.rtx5090EventCount ?? 0) >= RTX_5090_TARGET_COUNT) {
      allowedSkins.add(RTX_5090_SKIN_ID);
      allowedThemes.add(RTX_5090_THEME_ID);
    }

    for (const id of allowedSkins) {
      if (!cos.ownedSkins.includes(id)) cos.ownedSkins.push(id);
    }
    if (cos.ownedSkins.includes('vizier_skin') && !cos.vizierNoticeSeen) {
      this.pendingVizierNotice = true;
    }
    for (const id of allowedThemes) {
      if (!cos.ownedShopThemes.includes(id)) cos.ownedShopThemes.push(id);
    }

    const exclusiveSkinIds = new Set(PLAYER_SKINS.filter((s) => s.exclusive).map((s) => s.id));
    const exclusiveThemeIds = new Set(SHOP_THEMES.filter((t) => t.exclusive).map((t) => t.id));

    cos.ownedSkins = cos.ownedSkins.filter(
      (id) => !exclusiveSkinIds.has(id) || allowedSkins.has(id)
    );
    cos.ownedShopThemes = cos.ownedShopThemes.filter(
      (id) => !exclusiveThemeIds.has(id) || allowedThemes.has(id)
    );

    if (exclusiveSkinIds.has(cos.equippedSkin) && !allowedSkins.has(cos.equippedSkin)) {
      cos.equippedSkin = 'classic';
    }
    if (exclusiveThemeIds.has(cos.equippedShopTheme) && !allowedThemes.has(cos.equippedShopTheme)) {
      cos.equippedShopTheme = 'classic';
    }
  }

  private async refreshFounderAccounts(): Promise<void> {
    if (!this.isFounderUser()) return;
    this.founderLoading = true;
    if (this.activeModal === 'STORE') this.renderActiveModal();
    const res = await this.supabase.listAccountsForFounder();
    this.founderLoading = false;
    if (res.ok) {
      this.founderAccounts = res.accounts;
    } else if (res.error) {
      this.toast(res.error, 'danger');
    }
    if (this.activeModal === 'STORE') this.renderActiveModal();
  }

  private async setGithubSkinForUser(targetUsername: string, grant: boolean): Promise<void> {
    if (!this.isFounderUser()) return;
    const res = await this.supabase.setGithubSkinForUser(targetUsername, grant);
    if (!res.ok) {
      soundEngine.errorBuzz();
      this.toast(res.error ?? 'GitHub skini dəyişdirilə bilmədi.', 'danger');
      return;
    }
    soundEngine.cashChime();
    this.toast(
      grant
        ? `${res.username} üçün GitHub skini verildi.`
        : `${res.username} hesabından GitHub skini geri alındı.`,
      'ok'
    );
    if (targetUsername.trim().toLowerCase() === this.player.name.trim().toLowerCase()) {
      const cos = this.ensureCosmetics();
      if (grant) {
        if (!cos.ownedSkins.includes('github_contrib')) cos.ownedSkins.push('github_contrib');
        if (!cos.ownedShopThemes.includes('github_hq')) cos.ownedShopThemes.push('github_hq');
      } else {
        cos.ownedSkins = cos.ownedSkins.filter((id) => id !== 'github_contrib');
        cos.ownedShopThemes = cos.ownedShopThemes.filter((id) => id !== 'github_hq');
        if (cos.equippedSkin === 'github_contrib') cos.equippedSkin = 'classic';
        if (cos.equippedShopTheme === 'github_hq') {
          cos.equippedShopTheme = 'classic';
          this.applyEquippedShopTheme();
        }
      }
      this.save(true);
    }
    await this.refreshFounderAccounts();
  }

  private async setIdeaSkinForUser(targetUsername: string, grant: boolean): Promise<void> {
    if (!this.isFounderUser()) return;
    const res = await this.supabase.setIdeaSkinForUser(targetUsername, grant);
    if (!res.ok) {
      soundEngine.errorBuzz();
      this.toast(res.error ?? 'İşıq skini dəyişdirilə bilmədi.', 'danger');
      return;
    }
    soundEngine.cashChime();
    this.toast(
      grant
        ? `${res.username} üçün İdeya İşığı skini verildi.`
        : `${res.username} hesabından İdeya İşığı skini geri alındı.`,
      'ok'
    );
    if (targetUsername.trim().toLowerCase() === this.player.name.trim().toLowerCase()) {
      const cos = this.ensureCosmetics();
      if (grant) {
        if (!cos.ownedSkins.includes('idea_innovator')) cos.ownedSkins.push('idea_innovator');
        if (!cos.ownedShopThemes.includes('idea_studio_hq')) cos.ownedShopThemes.push('idea_studio_hq');
      } else {
        cos.ownedSkins = cos.ownedSkins.filter((id) => id !== 'idea_innovator');
        cos.ownedShopThemes = cos.ownedShopThemes.filter((id) => id !== 'idea_studio_hq');
        if (cos.equippedSkin === 'idea_innovator') cos.equippedSkin = 'classic';
        if (cos.equippedShopTheme === 'idea_studio_hq') {
          cos.equippedShopTheme = 'classic';
          this.applyEquippedShopTheme();
        }
      }
      this.save(true);
    }
    await this.refreshFounderAccounts();
    if (this.activeModal === 'IDEAS') {
      await this.refreshIdeasState();
    }
  }

  private applyEquippedShopTheme(): void {
    const theme = getShopTheme(this.player.cosmetics?.equippedShopTheme);
    for (const p of this.plots) {
      if (p.isPlayerOwned) {
        p.wallColor = theme.wallColor;
        p.awningColor = theme.awningColor;
        p.floorTone = theme.floorTone;
        p.themeId = theme.id;
      }
    }
  }

  private buyShopTheme(themeId: string, overridePrice?: number): void {
    const theme = getShopTheme(themeId);
    const cos = this.ensureCosmetics();
    if (cos.ownedShopThemes.includes(theme.id)) {
      this.equipShopTheme(theme.id);
      return;
    }
    if (theme.exclusive) {
      soundEngine.errorBuzz();
      this.toast('Bu eksklüziv dükan dizaynı pulla satılmır.', 'danger');
      return;
    }
    const finalPrice =
      overridePrice !== undefined && overridePrice > 0 && overridePrice <= theme.price
        ? Math.round(overridePrice)
        : theme.price;
    if (this.player.cash < finalPrice) {
      soundEngine.errorBuzz();
      this.toast('Bu dükan dizaynı üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= finalPrice;
    cos.ownedShopThemes.push(theme.id);
    cos.equippedShopTheme = theme.id;
    this.applyEquippedShopTheme();
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true,
      this.activeShopFloor
    );
    soundEngine.cashChime();
    this.toast(`Dükan dizaynı alındı və tətbiq edildi: ${theme.name}`, 'ok', true);
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private equipShopTheme(themeId: string): void {
    const theme = getShopTheme(themeId);
    const cos = this.ensureCosmetics();
    if (!cos.ownedShopThemes.includes(theme.id) && (theme.exclusive || theme.price > 0)) return;
    cos.equippedShopTheme = theme.id;
    this.applyEquippedShopTheme();
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true,
      this.activeShopFloor
    );
    soundEngine.click();
    this.toast(`Dükan dizaynı dəyişdirildi: ${theme.name}`, 'info', true);
    this.renderActiveModal();
    this.save(true);
  }

  private buyPlayerSkin(skinId: string, overridePrice?: number): void {
    const skin = getPlayerSkin(skinId);
    const cos = this.ensureCosmetics();
    if (cos.ownedSkins.includes(skin.id)) {
      this.equipPlayerSkin(skin.id);
      return;
    }
    if (skin.exclusive) {
      soundEngine.errorBuzz();
      this.toast('Bu eksklüziv xarakter dizaynı pulla satılmır.', 'danger');
      return;
    }
    const finalPrice =
      overridePrice !== undefined && overridePrice > 0 && overridePrice <= skin.price
        ? Math.round(overridePrice)
        : skin.price;
    if (this.player.cash < finalPrice) {
      soundEngine.errorBuzz();
      this.toast('Bu xarakter dizaynı üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= finalPrice;
    cos.ownedSkins.push(skin.id);
    cos.equippedSkin = skin.id;
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true,
      this.activeShopFloor
    );
    soundEngine.cashChime();
    this.toast(`Xarakter dizaynı alındı və geyinildi: ${skin.name}`, 'ok', true);
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private equipPlayerSkin(skinId: string): void {
    const skin = getPlayerSkin(skinId);
    const cos = this.ensureCosmetics();
    if (!cos.ownedSkins.includes(skin.id) && (skin.exclusive || skin.price > 0)) return;
    cos.equippedSkin = skin.id;
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true,
      this.activeShopFloor
    );
    soundEngine.click();
    this.toast(`Xarakter dizaynı dəyişdirildi: ${skin.name}`, 'info', true);
    this.renderActiveModal();
    this.save(true);
  }

  private async releaseBranch(plotId: number): Promise<void> {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot) return;
    const oldName = plot.branchName || plot.title;

    const releaseRes = await this.supabase.releasePlotAuthenticated(plotId);
    if (!releaseRes.ok) {
      soundEngine.errorBuzz();
      this.toast(releaseRes.error ?? 'Filialı bazadan buraxmaq mümkün olmadı.', 'danger');
      return;
    }

    // Vitrindəki detalları və hazır PC-ləri anbara qaytar (silmə)
    for (const item of this.player.inventory) {
      if (item.branchPlotId === plotId) {
        if (item.shelfPrice) void this.supabase.removeOwnListing(item.uid, 'owner_removed');
        item.branchPlotId = undefined;
        item.shelfSlotIndex = undefined;
        item.shelfPrice = undefined;
      }
    }
    for (const pc of this.player.assembledPCs) {
      if (pc.branchPlotId === plotId) {
        if (pc.shelfPrice) void this.supabase.removeOwnListing(pc.uid, 'owner_removed');
        pc.branchPlotId = undefined;
        pc.shelfSlotIndex = undefined;
        pc.shelfPrice = undefined;
      }
    }

    // Həmin filialda gözləyən müştəriləri uzaqlaşdır
    for (const c of this.customers) {
      if (c.targetPlotId === plotId) {
        this.sendCustomerAway(c);
      }
    }

    // Filialı tam boş obyekt kimi sıfırla (pul qaytarılmır)
    plot.isPlayerOwned = false;
    plot.isRivalBot = false;
    plot.isDisabled = false;
    plot.ownerId = null;
    plot.ownerName = '';
    plot.branchName = '';
    plot.floors = 1;
    plot.baseMaxShelves = getBaseMaxShelves(plot);
    plot.maxShelves = plot.baseMaxShelves;
    plot.staff = { cashier: false, technician: false, manager: false, stocker: false, assembler: false, marketer: false, security: false, vip_consultant: false };
    plot.staffCounts = {};
    plot.disabledStaff = {};
    plot.wallColor = '#36414f';
    plot.awningColor = '#526578';
    plot.floorTone = '#2a241d';
    plot.themeId = undefined;
    plot.ledger = {
      todayRevenue: 0,
      todayExpense: 0,
      totalRevenue: 0,
      totalExpense: 0,
      salesCount: 0,
      repairsCount: 0,
    };

    soundEngine.click();
    this.toast(`${oldName} icarədən buraxıldı. Detallar anbara qaytarıldı (pul qaytarılmır).`, 'info');
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private hireStaff(plotId: number, role: StaffRole): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot) return;
    const def = STAFF_DEFINITIONS[role];
    const currentCount = getStaffCount(plot, role);
    const maxCount = getStaffMaxForPlot(plot, role);
    if (maxCount <= 0) {
      soundEngine.errorBuzz();
      this.toast(`${def.title} üçün ${def.minFloor}F mərtəbəsi açılmalıdır!`, 'danger');
      return;
    }
    if (currentCount >= maxCount) {
      soundEngine.errorBuzz();
      this.toast(`${def.title} limiti dolub (${currentCount}/${maxCount}). Daha çox işçi üçün mərtəbə artır!`, 'danger');
      return;
    }
    const hireCost = getStaffHireCost(role, currentCount);
    if (this.player.cash < hireCost) {
      soundEngine.errorBuzz();
      this.toast('İşçi götürmək üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= hireCost;
    if (!plot.staffCounts) plot.staffCounts = {};
    const nextCount = currentCount + 1;
    plot.staffCounts[role] = nextCount;
    plot.staff[role] = true;
    if (!plot.disabledStaff) plot.disabledStaff = {};
    plot.disabledStaff[role] = false;
    this.recordExpense(plotId, hireCost);
    soundEngine.cashChime();
    this.toast(`${plot.branchName}: ${def.title} işə götürüldü (${nextCount}/${maxCount}).`, 'ok');
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private fireStaff(plotId: number, role: StaffRole): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot) return;
    const currentCount = getStaffCount(plot, role);
    if (currentCount <= 0) return;
    if (!plot.staffCounts) plot.staffCounts = {};
    const nextCount = Math.max(0, currentCount - 1);
    plot.staffCounts[role] = nextCount;
    plot.staff[role] = nextCount > 0;
    if (nextCount === 0 && plot.disabledStaff) {
      delete plot.disabledStaff[role];
    }
    soundEngine.click();
    const def = STAFF_DEFINITIONS[role];
    this.toast(`${plot.branchName}: 1× ${def.title} işdən çıxarıldı (${nextCount} qaldı).`, 'info');
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private putOnShelf(uid: string, plotId: number, price: number, isPc: boolean): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot) return;
    const usedSlots = new Set<number>();
    for (const i of this.player.inventory) {
      if (i.branchPlotId === plotId && i.shelfSlotIndex !== undefined) usedSlots.add(i.shelfSlotIndex);
    }
    for (const p of this.player.assembledPCs) {
      if (p.branchPlotId === plotId && p.shelfSlotIndex !== undefined) usedSlots.add(p.shelfSlotIndex);
    }
    let freeSlot = -1;
    for (let s = 0; s < plot.maxShelves; s++) {
      if (!usedSlots.has(s)) {
        freeSlot = s;
        break;
      }
    }
    if (freeSlot === -1) {
      this.toast(`${plot.branchName} vitrin rəfləri doludur (${plot.maxShelves}/${plot.maxShelves})! Başqa filial seç.`, 'danger');
      return;
    }

    if (isPc) {
      const pc = this.player.assembledPCs.find((p) => p.uid === uid);
      if (!pc) return;
      pc.branchPlotId = plotId;
      pc.shelfSlotIndex = freeSlot;
      pc.shelfPrice = price;
      void this.supabase.publishListing({
        id: pc.uid,
        plotId,
        ownerId: this.player.id,
        ownerName: this.player.name,
        assembledPc: pc,
        shelfSlotIndex: freeSlot,
        price,
        createdAt: Date.now(),
      });
    } else {
      const item = this.player.inventory.find((i) => i.uid === uid);
      if (!item) return;
      item.branchPlotId = plotId;
      item.shelfSlotIndex = freeSlot;
      item.shelfPrice = price;
      void this.supabase.publishListing({
        id: item.uid,
        plotId,
        ownerId: this.player.id,
        ownerName: this.player.name,
        item,
        shelfSlotIndex: freeSlot,
        price,
        createdAt: Date.now(),
      });
    }
    soundEngine.click();
    this.toast(`Məhsul vitrinə yerləşdirildi (${price} ₼).`, 'ok', true);
    this.renderActiveModal();
    this.save(true);
  }

  private removeFromShelf(uid: string, isPc: boolean): void {
    if (isPc) {
      const pc = this.player.assembledPCs.find((p) => p.uid === uid);
      if (pc) {
        pc.shelfPrice = undefined;
        pc.shelfSlotIndex = undefined;
        pc.branchPlotId = undefined;
        void this.supabase.removeOwnListing(pc.uid, 'removed');
      }
    } else {
      const item = this.player.inventory.find((i) => i.uid === uid);
      if (item) {
        item.shelfPrice = undefined;
        item.shelfSlotIndex = undefined;
        item.branchPlotId = undefined;
        void this.supabase.removeOwnListing(item.uid, 'removed');
      }
    }
    this.renderActiveModal();
    this.save(true);
  }

  private async processPendingPlayerSales(): Promise<void> {
    const res = await this.supabase.claimPlayerSalesAuthenticated();
    if (!res.ok || res.sales.length === 0) return;
    let totalEarned = 0;
    for (const s of res.sales) {
      this.player.inventory = this.player.inventory.filter((i) => i.uid !== s.id);
      this.player.assembledPCs = this.player.assembledPCs.filter((p) => p.uid !== s.id);
      this.player.cash += s.price;
      this.player.stats.partsSold += 1;
      this.recordRevenue(s.plotId, s.price);
      totalEarned += s.price;
      this.toast(`${s.buyerName} vitrinindən məhsul aldı! +${s.price.toLocaleString('en-US')} ₼`, 'ok', true);
    }
    if (totalEarned > 0) {
      soundEngine.cashChime();
      this.updateHud();
      this.save(true);
    }
  }

  private async syncMyShelvesToCloud(): Promise<void> {
    const activeListings: PublicListing[] = [];
    for (const item of this.player.inventory) {
      if (item.shelfPrice && item.shelfPrice > 0 && item.branchPlotId) {
        activeListings.push({
          id: item.uid,
          plotId: item.branchPlotId,
          ownerId: this.player.id,
          ownerName: this.player.name,
          item,
          shelfSlotIndex: item.shelfSlotIndex,
          price: item.shelfPrice,
          createdAt: Date.now(),
        });
      }
    }
    for (const pc of this.player.assembledPCs) {
      if (pc.shelfPrice && pc.shelfPrice > 0 && pc.branchPlotId) {
        activeListings.push({
          id: pc.uid,
          plotId: pc.branchPlotId,
          ownerId: this.player.id,
          ownerName: this.player.name,
          assembledPc: pc,
          shelfSlotIndex: pc.shelfSlotIndex,
          price: pc.shelfPrice,
          createdAt: Date.now(),
        });
      }
    }
    await this.supabase.syncOwnShelfListings(activeListings);
  }

  private getPrimaryOwnedPlotId(): number {
    if (
      this.player.activePlotId &&
      this.plots.some((p) => p.plotId === this.player.activePlotId && p.isPlayerOwned)
    ) {
      return this.player.activePlotId;
    }
    const starter = this.plots.find((p) => p.plotId === this.starterPlotId && p.isPlayerOwned);
    if (starter) return starter.plotId;
    const first = this.plots.find((p) => p.isPlayerOwned);
    return first ? first.plotId : this.starterPlotId;
  }

  private buyWholesalePart(specId: string, price: number): void {
    if (this.player.cash < price) return;
    this.player.cash -= price;
    this.player.inventory.push(generateNewWholesaleItem(specId, price));
    this.player.stats.partsBought += 1;
    this.recordExpense(this.getPrimaryOwnedPlotId(), price);
    soundEngine.cashChime();
    this.toast(`${getSpec(specId).name} alındı (-${price} ₼).`, 'ok', true);
    this.renderActiveModal();
    this.updateHud();
  }

  private buySupply(kind: 'thermalPaste' | 'capacitors' | 'mosfets', cost: number): void {
    if (this.player.cash < cost) return;
    this.player.cash -= cost;
    this.player.supplies[kind] += kind === 'mosfets' ? 2 : 3;
    soundEngine.cashChime();
    this.toast('Təmir ləvazimatı alındı.', 'ok', true);
    this.renderActiveModal();
    this.updateHud();
  }

  private buyShadyItem(uid: string, price: number): void {
    const stock = this.shadyInventories[this.activeShadyDealerId] ?? [];
    const idx = stock.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const item = stock[idx];
    const terms = getShadyDealTerms(item, this.marketMultipliers, this.activeShadyDealerId);
    const chargePrice = terms.price || price;
    if (this.player.cash < chargePrice) return;

    stock.splice(idx, 1);
    this.player.cash -= chargePrice;

    const specName = getSpec(item.disguisedAsSpecId ?? item.specId).name;
    item.costBasis = chargePrice;
    item.undocumented = true;
    this.player.inventory.push(item);

    const caught = Math.random() < terms.raidChance;
    if (caught) {
      soundEngine.raidAlert();
      this.toast(
        `${specName} alındı, amma polis patrulu xəbərdar oldu (${Math.round(terms.raidChance * 100)}% risk)! Patrul yaxınlaşır!`,
        'danger'
      );
      this.dispatchNearestPoliceOfficer();
      this.save(true);
    } else {
      soundEngine.cashChime();
      this.toast(
        `${specName} alındı! Polis şübhələnmədi (${Math.round(terms.raidChance * 100)}% risk).`,
        'ok'
      );
    }

    this.renderActiveModal();
    this.updateHud();
  }

  private async buyRivalListing(listingId: string): Promise<void> {
    const idx = this.rivalListings.findIndex((l) => l.id === listingId);
    if (idx === -1) return;
    const lst = this.rivalListings[idx];
    if (this.player.cash < lst.price) {
      soundEngine.errorBuzz();
      return;
    }
    const isBot = Boolean(this.plots.find((p) => p.plotId === lst.plotId)?.isRivalBot);
    if (!isBot) {
      const res = await this.supabase.purchaseListingAuthenticated(listingId);
      if (!res.ok) {
        this.rivalListings = this.rivalListings.filter((l) => l.id !== listingId);
        soundEngine.errorBuzz();
        this.toast(res.error ?? 'Bu məhsul artıq satılıb.', 'danger');
        this.renderActiveModal();
        return;
      }
    }
    this.rivalListings = this.rivalListings.filter((l) => l.id !== listingId);
    this.player.cash -= lst.price;
    if (lst.assembledPc) {
      const boughtPc = {
        ...lst.assembledPc,
        shelfPrice: undefined,
        shelfSlotIndex: undefined,
        branchPlotId: undefined,
        costBasis: lst.price,
      };
      this.player.assembledPCs.push(boughtPc);
      this.toast(`${lst.ownerName} vitrinindən hazır PC alındı: ${boughtPc.name} (-${lst.price.toLocaleString('en-US')} ₼).`, 'ok');
    } else if (lst.item) {
      const bought = {
        ...lst.item,
        shelfPrice: undefined,
        shelfSlotIndex: undefined,
        branchPlotId: undefined,
        costBasis: lst.price,
      };
      this.player.inventory.push(bought);
      this.toast(`${lst.ownerName} vitrinindən detal alındı (-${lst.price.toLocaleString('en-US')} ₼).`, 'ok');
    }
    soundEngine.cashChime();
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private trySellRandomShelfItemToCustomer(plotId: number, _cust?: CustomerNPC): boolean {
    const plot = this.plots.find((p) => p.plotId === plotId);
    const floors = plot ? getShopFloors(plot) : 1;
    const managerMult = plot && this.isStaffActive(plot, 'manager') ? 1.15 : 1;
    const marketerCount = plot && this.isStaffActive(plot, 'marketer') ? getStaffCount(plot, 'marketer') : 0;
    const vipMult = plot && this.isStaffActive(plot, 'vip_consultant') ? 1.12 : 1;
    const saleMult = managerMult * getFloorSaleBonusMultiplier(floors) * (1 + Math.min(0.16, marketerCount * 0.08));
    const item = this.player.inventory.find((i) => i.branchPlotId === plotId && i.shelfPrice);
    if (item) {
      const price = Math.round((item.shelfPrice ?? 100) * saleMult);
      this.player.cash += price;
      this.player.stats.partsSold += 1;
      this.player.inventory = this.player.inventory.filter((i) => i.uid !== item.uid);
      void this.supabase.removeOwnListing(item.uid, 'npc');
      this.recordRevenue(plotId, price);
      soundEngine.cashChime();
      this.toast(`Vitrin satışı: ${getSpec(item.specId).name} (+${price} ₼).`, 'ok', true);
      if (item.fault === 'FAKE_SILICON_DIE' || item.fault === 'DEGRADED_VRAM' || item.fault === 'BURNT_VRM') {
        this.pendingReturns.push({
          id: nextUid('bad-shelf'),
          customerName: 'Alıcı',
          targetPlotId: plotId,
          triggerDay: this.day + 1,
          triggerMinute: 620,
          reason: 'Satılan detal nasaz / saxta çıxdı!',
          refundAmount: price,
        });
      }
      this.updateHud();
      return true;
    }
    const pc = this.player.assembledPCs.find((p) => p.branchPlotId === plotId && p.shelfPrice);
    if (pc) {
      const price = Math.round((pc.shelfPrice ?? 700) * saleMult * vipMult);
      this.player.cash += price;
      this.player.stats.partsSold += 1;
      this.player.assembledPCs = this.player.assembledPCs.filter((p) => p.uid !== pc.uid);
      void this.supabase.removeOwnListing(pc.uid, 'npc');
      this.recordRevenue(plotId, price);
      soundEngine.cashChime();
      this.toast(`Hazır PC satıldı: ${pc.name} (+${price} ₼).`, 'ok', true);
      this.updateHud();
      return true;
    }
    return false;
  }

  private runAutomatedShelfSales(): void {
    for (const p of this.plots) {
      if (!this.isStaffActive(p, 'cashier')) continue;
      const cashierCount = Math.max(1, getStaffCount(p, 'cashier'));
      for (let i = 0; i < cashierCount; i++) {
        const buyer = this.customers.find(
          (c) => c.targetPlotId === p.plotId && c.state === 'WAITING_COUNTER' && c.intent === 'BUY_SHELF'
        );
        if (buyer && this.trySellRandomShelfItemToCustomer(p.plotId, buyer)) {
          this.sendCustomerAway(buyer);
          continue;
        }
        if (Math.random() < 0.45 * p.trafficMultiplier * getFloorTrafficMultiplier(getShopFloors(p))) {
          this.trySellRandomShelfItemToCustomer(p.plotId);
        }
      }
    }
  }

  private runAutomatedTechnicianWork(): void {
    for (const p of this.plots) {
      if (!this.isStaffActive(p, 'technician')) continue;

      // 1) Kassada gözləyən TƏMİR müştərisinə avtomatik xidmət (usta haqqının 75%-i dükana qalır)
      const repairCust = this.customers.find(
        (c) => c.targetPlotId === p.plotId && c.state === 'WAITING_COUNTER' && c.intent === 'REPAIR_JOB'
      );
      if (repairCust) {
        const pay = Math.round((repairCust.repairReward ?? 120) * 0.75);
        this.player.cash += pay;
        this.player.stats.repairedCount += 1;
        this.player.reputation = Math.min(100, this.player.reputation + 1);
        p.ledger.repairsCount += 1;
        this.recordRevenue(p.plotId, pay);
        soundEngine.cashChime();
        this.toast(`${p.branchName} ustası ${repairCust.name} təmirini bitirdi (+${pay} ₼).`, 'ok', true);
        this.sendCustomerAway(repairCust);
        this.updateHud();
        continue;
      }

      // 2) Anbardakı (vitrində olmayan) yoxlanılmamış və ya nasaz detalları avto yoxla / təmir et
      const candidate = this.player.inventory.find(
        (i) => !i.shelfPrice && (!i.isTested || (i.fault !== 'NONE' && i.fault !== 'FAKE_SILICON_DIE'))
      );
      if (!candidate) continue;

      candidate.isTested = true;
      candidate.dieInspected = true;
      candidate.railsProbed = true;
      if (candidate.fault === 'FAKE_SILICON_DIE') {
        this.player.stats.fakesCaught += 1;
        this.toast(`Usta saxta çip aşkar etdi: ${getSpec(candidate.specId).name}!`, 'danger');
      } else if (candidate.fault !== 'NONE') {
        if (candidate.fault === 'DRY_PASTE' && this.player.supplies.thermalPaste > 0) {
          this.player.supplies.thermalPaste -= 1;
        } else if (
          (candidate.fault === 'BLOWN_CAPACITOR' || candidate.fault === 'BROKEN_PANEL') &&
          this.player.supplies.capacitors > 0
        ) {
          this.player.supplies.capacitors -= 1;
        } else if (
          (candidate.fault === 'BURNT_VRM' ||
            candidate.fault === 'DEGRADED_VRAM' ||
            candidate.fault === 'BAD_RAM_CELL' ||
            candidate.fault === 'UNSTABLE_RAIL') &&
          this.player.supplies.mosfets > 0
        ) {
          this.player.supplies.mosfets -= 1;
        }
        candidate.fault = 'NONE';
        candidate.condition = Math.max(candidate.condition, 92);
        candidate.readings = createMultimeterReadings(candidate);
        candidate.stressPostPassed = true;
        candidate.stressArtifacts = 0;
        candidate.stressTempPeak = 65;
        this.player.stats.repairedCount += 1;
        p.ledger.repairsCount += 1;
        this.toast(`Usta detalı təmir etdi: ${getSpec(candidate.specId).name} (92%).`, 'ok', true);
      } else {
        this.player.stats.inspectedCount += 1;
      }
      this.updateHud();
      break;
    }
  }

  private runAutomatedShelfStocking(): void {
    let changed = false;
    for (const p of this.plots) {
      if (!this.isStaffActive(p, 'stocker')) continue;
      const usedSlots = new Set<number>();
      for (const i of this.player.inventory) {
        if (i.branchPlotId === p.plotId && i.shelfSlotIndex !== undefined) usedSlots.add(i.shelfSlotIndex);
      }
      for (const pc of this.player.assembledPCs) {
        if (pc.branchPlotId === p.plotId && pc.shelfSlotIndex !== undefined) usedSlots.add(pc.shelfSlotIndex);
      }
      let freeSlot = -1;
      for (let s = 0; s < p.maxShelves; s++) {
        if (!usedSlots.has(s)) {
          freeSlot = s;
          break;
        }
      }
      if (freeSlot === -1) continue;

      // Priority 1: ready assembled PCs
      const unshelvedPc = this.player.assembledPCs.find(
        (pc) => !pc.shelfPrice && pc.shelfSlotIndex === undefined
      );
      if (unshelvedPc) {
        const { salePrice } = estimateAssembledPcSalePrice(
          unshelvedPc.parts,
          unshelvedPc.benchmarkScore,
          this.marketMultipliers,
          unshelvedPc.costBasis
        );
        unshelvedPc.branchPlotId = p.plotId;
        unshelvedPc.shelfSlotIndex = freeSlot;
        unshelvedPc.shelfPrice = salePrice;
        void this.supabase.publishListing({
          id: unshelvedPc.uid,
          plotId: p.plotId,
          ownerId: this.player.id,
          ownerName: this.player.name,
          assembledPc: unshelvedPc,
          shelfSlotIndex: freeSlot,
          price: salePrice,
          createdAt: Date.now(),
        });
        changed = true;
        continue;
      }

      // Priority 2: clean, documented hardware parts (never steal parts currently selected in PC Builder)
      if (this.activeModal === 'PC_BUILDER') continue;
      const reservedIds = new Set(
        Object.values(this.activePcParts)
          .filter(Boolean)
          .map((i) => i!.uid)
      );
      const unshelvedPart = this.player.inventory.find(
        (i) =>
          !i.shelfPrice &&
          i.shelfSlotIndex === undefined &&
          !i.undocumented &&
          i.fault === 'NONE' &&
          !reservedIds.has(i.uid)
      );
      if (unshelvedPart) {
        const sp = getSpec(unshelvedPart.specId);
        const mult = Math.max(1.0, this.marketMultipliers[sp.category] ?? 1);
        const recPrice = Math.max(
          15,
          Math.round(sp.basePrice * mult * (unshelvedPart.condition >= 85 ? 1.15 : 1.0))
        );
        unshelvedPart.branchPlotId = p.plotId;
        unshelvedPart.shelfSlotIndex = freeSlot;
        unshelvedPart.shelfPrice = recPrice;
        void this.supabase.publishListing({
          id: unshelvedPart.uid,
          plotId: p.plotId,
          ownerId: this.player.id,
          ownerName: this.player.name,
          item: unshelvedPart,
          shelfSlotIndex: freeSlot,
          price: recPrice,
          createdAt: Date.now(),
        });
        changed = true;
      }
    }
    void changed;
  }

  private runAutomatedPcAssembly(): void {
    if (this.activeModal === 'PC_BUILDER') return;
    const plot = this.plots.find((p) => this.isStaffActive(p, 'assembler'));
    if (!plot) return;

    // Backpressure: stop spending cash if all shelves are full and 2+ PCs wait in stock
    const unshelvedPcs = this.player.assembledPCs.filter((pc) => !pc.shelfPrice).length;
    const hasFreeShelf = this.plots.some((p) => {
      if (!p.isPlayerOwned || p.isDisabled) return false;
      let used = 0;
      for (const i of this.player.inventory) {
        if (i.branchPlotId === p.plotId && i.shelfSlotIndex !== undefined) used += 1;
      }
      for (const pc of this.player.assembledPCs) {
        if (pc.branchPlotId === p.plotId && pc.shelfSlotIndex !== undefined) used += 1;
      }
      return used < p.maxShelves;
    });
    if (!hasFreeShelf && unshelvedPcs >= 2) return;

    const plan = planUltimateBuild(this.player.inventory, this.marketMultipliers);
    if (this.player.cash < plan.totalCost) return;

    const finalParts: PcPartsMap = { ...plan.fromInventory };
    const newlyBought: HardwareItem[] = [];
    if (plan.totalCost > 0) {
      this.player.cash -= plan.totalCost;
      for (const m of plan.missingToBuy) {
        const bought = generateNewWholesaleItem(m.spec.id, m.price);
        this.player.inventory.push(bought);
        newlyBought.push(bought);
        finalParts[m.category] = bought;
        this.player.stats.partsBought += 1;
      }
      this.recordExpense(plot.plotId, plan.totalCost);
    }

    const report = validatePcBuild(finalParts);
    if (!report.compatible) {
      if (plan.totalCost > 0) {
        this.player.cash += plan.totalCost;
        const boughtIds = new Set(newlyBought.map((b) => b.uid));
        this.player.inventory = this.player.inventory.filter((i) => !boughtIds.has(i.uid));
        this.player.stats.partsBought = Math.max(0, this.player.stats.partsBought - newlyBought.length);
      }
      return;
    }

    const usedIds = new Set(
      Object.values(finalParts)
        .filter(Boolean)
        .map((i) => i!.uid)
    );
    this.player.inventory = this.player.inventory.filter((i) => !usedIds.has(i.uid));
    for (const k of Object.keys(this.activePcParts) as Array<keyof PcPartsMap>) {
      const cur = this.activePcParts[k];
      if (cur && usedIds.has(cur.uid)) {
        this.activePcParts[k] = null;
      }
    }

    this.player.stats.pcsBuilt += 1;
    const pcName = `Fləqman PC #${this.player.stats.pcsBuilt}`;
    const pc = buildAssembledPC(pcName, finalParts, report);
    this.player.assembledPCs.push(pc);
    soundEngine.biosPostOk();
    this.toast(
      `${plot.branchName} yığımçısı ${pcName} yığdı${plan.totalCost > 0 ? ` (-${plan.totalCost.toLocaleString('en-US')} ₼)` : ' (stokdan)'}!`,
      'ok',
      true
    );
    this.updateHud();
    this.save(false);
  }

  private checkInspectionRaid(): void {
    const risky = this.player.inventory.filter((i) => i.undocumented && i.shelfPrice);
    if (risky.length === 0) return;
    const hasActiveManager = this.plots.some((p) => this.isStaffActive(p, 'manager'));
    const hasActiveSecurity = this.plots.some((p) => this.isStaffActive(p, 'security'));
    const fineMult = hasActiveSecurity && hasActiveManager ? 0.18 : hasActiveSecurity ? 0.35 : hasActiveManager ? 0.5 : 1;
    const repLoss = hasActiveSecurity && hasActiveManager ? 2 : hasActiveSecurity ? 3 : hasActiveManager ? 5 : 10;
    const note =
      hasActiveSecurity && hasActiveManager
        ? ' (Mühafizəçi + Müdir 82% azaltdı)'
        : hasActiveSecurity
          ? ' (Mühafizəçi 65% azaltdı)'
          : hasActiveManager
            ? ' (Müdir 50% azaltdı)'
            : '';
    const rawFine = risky.reduce(
      (sum, it) => sum + getShadyDealTerms(it, this.marketMultipliers).fineAmount,
      0
    );
    const fine = Math.max(risky.length * 260, Math.round(rawFine * fineMult));
    for (const rItem of risky) {
      void this.supabase.removeOwnListing(rItem.uid, 'raid');
    }
    this.player.inventory = this.player.inventory.filter((i) => !(i.undocumented && i.shelfPrice));
    this.player.cash = Math.max(0, this.player.cash - fine);
    this.player.reputation = Math.max(0, this.player.reputation - repLoss);
    this.player.stats.raidsFined += 1;
    soundEngine.policeSiren();
    this.showPoliceAlertBanner(
      'YOXLAMA REYDİ!',
      `${risky.length} sənədsiz detal müsadirə olundu${note}`,
      fine,
      repLoss
    );
    this.updateHud();
  }

  private showPoliceAlertBanner(
    title: string,
    subtitle: string,
    fineAmount: number,
    repLoss: number
  ): void {
    const el = document.getElementById('police-alert-banner');
    if (!el) return;
    el.innerHTML = `
      <div class="police-stripe"></div>
      <div class="police-banner-body">
        <div class="police-banner-left">
          <span class="police-banner-kicker">Polis Bildirimi</span>
          <strong class="police-banner-title">${title}</strong>
          <span class="police-banner-sub">${subtitle}</span>
        </div>
        <div class="police-banner-fine">
          <strong>-${fineAmount.toLocaleString('en-US')} ₼</strong>
          <span>-${repLoss} Etibar</span>
        </div>
      </div>
    `;
    el.classList.add('open');
    if (this.policeBannerTimer !== null) {
      window.clearTimeout(this.policeBannerTimer);
    }
    this.policeBannerTimer = window.setTimeout(() => {
      el.classList.remove('open');
      this.policeBannerTimer = null;
    }, 6200);
  }

  private onSharedDayRollover(): void {
    this.raidCheckedToday = false;
    this.player.dailyCalloutsDone = 0;

    // Collect daily rent & active staff salaries (disabled branches/staff pay 0; no refunds)
    let totalCost = 0;
    for (const p of this.plots) {
      if (!p.isPlayerOwned) continue;
      p.ledger.todayRevenue = 0;
      if (p.isDisabled) {
        p.ledger.todayExpense = 0;
        continue;
      }
      let cost = getEffectiveDailyRent(p) + getEffectivePlotDailySalary(p);
      if (this.isStaffActive(p, 'manager')) {
        cost = Math.round(cost * 0.85);
      }
      totalCost += cost;
      p.ledger.todayExpense = cost;
    }
    if ((this.player.loanDaysRemaining ?? 0) > 0) {
      totalCost += 80;
      this.player.loanDaysRemaining = (this.player.loanDaysRemaining ?? 1) - 1;
    }
    this.player.cash = Math.max(0, this.player.cash - totalCost);

    this.activeNews = rollDailyNews(this.day);
    this.marketMultipliers = computeMultipliersFromNews(this.activeNews);
    this.refreshShadyStock();
    this.toast(`Gün ${this.day} başladı. İcarə və maaş xərci: -${totalCost} ₼.`, 'info', true);
    this.updateHud();
    this.save();
  }

  private snapToWalkable(wx: number, wy: number): { x: number; y: number } {
    const tx0 = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(wx / TILE_SIZE)));
    const ty0 = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(wy / TILE_SIZE)));
    if (!this.map.solid[ty0]?.[tx0]) {
      return { x: wx, y: wy };
    }
    let bestX = (tx0 + 0.5) * TILE_SIZE;
    let bestY = (ty0 + 0.5) * TILE_SIZE;
    let bestDist = Infinity;
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = tx0 + dx;
          const ny = ty0 + dy;
          if (nx < 1 || nx >= MAP_COLS - 1 || ny < 1 || ny >= MAP_ROWS - 1) continue;
          if (this.map.solid[ny]?.[nx]) continue;
          const cx = (nx + 0.5) * TILE_SIZE;
          const cy = (ny + 0.5) * TILE_SIZE;
          const d = Math.hypot(cx - wx, cy - wy);
          if (d < bestDist) {
            bestDist = d;
            bestX = cx;
            bestY = cy;
          }
        }
      }
      if (bestDist < Infinity) break;
    }
    return { x: bestX, y: bestY };
  }

  private dispatchNearestPoliceOfficer(): void {
    let best = this.policeOfficers[0];
    let bestDist = Infinity;
    for (const cop of this.policeOfficers) {
      const d = Math.hypot(cop.x - this.player.x, cop.y - this.player.y);
      if (d < bestDist) {
        bestDist = d;
        best = cop;
      }
    }
    if (!best) return;
    const carPos = this.renderer.getNearestPoliceCarPos(this.player.x, this.player.y);
    if (carPos && bestDist > 220) {
      const safe = this.snapToWalkable(carPos.x, carPos.y);
      best.x = safe.x;
      best.y = safe.y;
    }
    if (Math.hypot(best.x - this.player.x, best.y - this.player.y) > 280) {
      const near = this.snapToWalkable(this.player.x + 180, this.player.y - 96);
      best.x = near.x;
      best.y = near.y;
    }
    best.state = 'APPROACHING';
    best.alertTimer = 16;
    best.cooldown = 0;
  }

  private updatePolicePatrols(dt: number): void {
    const policeOnDuty = this.isPoliceActive();
    const insideShop = this.plots.some(
      (p) =>
        this.player.x >= p.x * TILE_SIZE &&
        this.player.x <= (p.x + p.w) * TILE_SIZE &&
        this.player.y >= p.y * TILE_SIZE &&
        this.player.y <= (p.y + p.h) * TILE_SIZE
    );

    for (const cop of this.policeOfficers) {
      if (cop.cooldown > 0) cop.cooldown = Math.max(0, cop.cooldown - dt);
      if (cop.alertTimer > 0) cop.alertTimer = Math.max(0, cop.alertTimer - dt);

      // Unstick officer if ever overlapping a solid wall/glass/shop tile
      const copTx = Math.max(0, Math.min(MAP_COLS - 1, Math.floor(cop.x / TILE_SIZE)));
      const copTy = Math.max(0, Math.min(MAP_ROWS - 1, Math.floor(cop.y / TILE_SIZE)));
      if (this.map.solid[copTy]?.[copTx]) {
        const safe = this.snapToWalkable(cop.x, cop.y);
        cop.x = safe.x;
        cop.y = safe.y;
      }

      if (!policeOnDuty && cop.state === 'PATROL') continue;

      if (cop.state === 'INSPECTING') {
        cop.inspectTimer = Math.max(0, cop.inspectTimer - dt);
        if (cop.inspectTimer <= 0) {
          cop.state = 'PATROL';
          cop.cooldown = 22;
          cop.alertTimer = 2.5;
          const carriedIllegal = this.player.inventory.filter((i) => i.undocumented && !i.shelfPrice);
          if (carriedIllegal.length > 0) {
            const seized = carriedIllegal.slice(0, 2);
            const seizedIds = new Set(seized.map((i) => i.uid));
            this.player.inventory = this.player.inventory.filter((i) => !seizedIds.has(i.uid));

            const rawFine = seized.reduce(
              (sum, it) => sum + getShadyDealTerms(it, this.marketMultipliers).fineAmount,
              0
            );
            const hasSecurity = this.plots.some((p) => this.isStaffActive(p, 'security'));
            const hasManager = this.plots.some((p) => this.isStaffActive(p, 'manager'));
            const fineMult = hasSecurity && hasManager ? 0.35 : hasSecurity ? 0.5 : hasManager ? 0.7 : 1;
            const fine = Math.max(250, Math.round(rawFine * fineMult));
            const repLoss = hasSecurity && hasManager ? 3 : hasSecurity ? 5 : hasManager ? 8 : 12;

            this.player.cash = Math.max(0, this.player.cash - fine);
            this.player.reputation = Math.max(0, this.player.reputation - repLoss);
            this.player.stats.raidsFined += 1;
            soundEngine.policeSiren();
            this.showPoliceAlertBanner(
              'POLİS PATRULU · YOXLANDIN!',
              `${cop.name} üzərindəki ${seized.length} sənədsiz detalı müsadirə etdi.`,
              fine,
              repLoss
            );
            this.updateHud();
            this.save(true);
          } else {
            this.toast(`${cop.name}: Yoxlama təmiz çıxdı.`, 'info', true);
          }
        }
        continue;
      }

      if (cop.state === 'ARRESTING') {
        const thief = this.saboteurs.find((s) => s.id === cop.arrestThiefId);
        if (!thief) {
          cop.state = 'PATROL';
          cop.arrestThiefId = undefined;
          cop.alertTimer = 0;
          continue;
        }
        if (thief.state === 'CAUGHT') {
          const d = Math.hypot(thief.x - cop.x, thief.y - cop.y);
          if (d < 26) {
            thief.state = 'ESCORTED';
            thief.arrestTimer = 2.6;
            soundEngine.mumble('stern');
            this.toast(`${cop.name}: Sabotajçı həbs olundu!`, 'ok');
          } else {
            this.moveNpcAvoidingWalls(cop, thief.x, thief.y, 78, dt);
          }
        } else if (thief.state === 'ESCORTED') {
          const dest = thief.carPos ?? this.snapToWalkable(cop.x + 120, cop.y);
          const d = Math.hypot(dest.x - cop.x, dest.y - cop.y);
          if (d > 8) {
            this.moveNpcAvoidingWalls(cop, dest.x, dest.y, 64, dt);
            thief.x = cop.x + (cop.dir === 'right' ? -14 : 14);
            thief.y = cop.y + 2;
            thief.dir = cop.dir;
            thief.walkFrame += dt * 6;
          }
          thief.arrestTimer -= dt;
          if (d <= 12 || thief.arrestTimer <= 0) {
            this.saboteurs = this.saboteurs.filter((s) => s.id !== thief.id);
            cop.state = 'PATROL';
            cop.arrestThiefId = undefined;
            cop.alertTimer = 0;
          }
        }
        continue;
      }

      if (cop.state === 'APPROACHING') {
        const playerDist = Math.hypot(this.player.x - cop.x, this.player.y - cop.y);
        if (playerDist > 420 || cop.alertTimer <= 0 || insideShop) {
          cop.state = 'PATROL';
          cop.alertTimer = 0;
          for (const other of this.policeOfficers) {
            other.cooldown = Math.max(other.cooldown, 50);
          }
          this.toast('Polis patrulundan yayınmağı bacardın!', 'ok');
          continue;
        }
        if (playerDist < 42) {
          cop.state = 'INSPECTING';
          cop.inspectTimer = 1.6;
          cop.alertTimer = 3.0;
          soundEngine.policeSiren();
          continue;
        }
        const path = findPath(this.map.solid, TILE_SIZE, cop, this.player);
        const nextPt = path[0] ?? this.player;
        this.moveNpcAvoidingWalls(cop, nextPt.x, nextPt.y, 102, dt);
        continue;
      }

      const target = cop.waypoints[cop.wpIndex];
      if (target) {
        const dx = target.x - cop.x;
        const dy = target.y - cop.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 8) {
          cop.wpIndex = (cop.wpIndex + 1) % cop.waypoints.length;
        } else {
          const prevX = cop.x;
          const prevY = cop.y;
          this.moveNpcAvoidingWalls(cop, target.x, target.y, cop.speed, dt);
          if (Math.hypot(cop.x - prevX, cop.y - prevY) < 0.2) {
            const route = findPath(this.map.solid, TILE_SIZE, cop, target);
            const nextPt = route[0];
            if (nextPt) {
              this.moveNpcAvoidingWalls(cop, nextPt.x, nextPt.y, cop.speed, dt);
            } else {
              cop.wpIndex = (cop.wpIndex + 1) % cop.waypoints.length;
            }
          }
        }
      }

      if (this.guideActive || insideShop || cop.cooldown > 0) continue;

      const playerDist = Math.hypot(this.player.x - cop.x, this.player.y - cop.y);
      if (playerDist < 220) {
        const carriedIllegal = this.player.inventory.filter((i) => i.undocumented && !i.shelfPrice);
        if (carriedIllegal.length > 0) {
          if (playerDist < 56) {
            cop.state = 'INSPECTING';
            cop.inspectTimer = 1.6;
            cop.alertTimer = 3.0;
          } else {
            cop.state = 'APPROACHING';
            cop.alertTimer = 10;
            this.toast(`${cop.name} şübhəli detal gördü, yaxınlaşır!`, 'danger');
          }
          soundEngine.policeSiren();
        }
      }
    }
  }

  private moveNpcAvoidingWalls(
    npc: { x: number; y: number; dir: 'up' | 'down' | 'left' | 'right'; walkFrame: number },
    tx: number,
    ty: number,
    speed: number,
    dt: number
  ): void {
    const dx = tx - npc.x;
    const dy = ty - npc.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;
    const step = Math.min(dist, speed * dt);
    const vx = (dx / dist) * step;
    const vy = (dy / dist) * step;
    const canWalk = (px: number, py: number): boolean => {
      const tileX = Math.floor(px / TILE_SIZE);
      const tileY = Math.floor(py / TILE_SIZE);
      return !this.map.solid[tileY]?.[tileX];
    };
    let moved = false;
    if (canWalk(npc.x + vx, npc.y)) {
      npc.x += vx;
      moved = true;
    }
    if (canWalk(npc.x, npc.y + vy)) {
      npc.y += vy;
      moved = true;
    }
    if (!moved) {
      const altX = dx >= 0 ? step : -step;
      const altY = dy >= 0 ? step : -step;
      if (canWalk(npc.x + altX, npc.y)) npc.x += altX;
      else if (canWalk(npc.x, npc.y + altY)) npc.y += altY;
    }
    npc.walkFrame += dt * 6.5;
    npc.dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
  }

  private buyShopDetector(plotId: number): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot || plot.hasDetector) return;
    if (this.player.cash < 1400) {
      soundEngine.errorBuzz();
      this.toast('Detektor üçün 1,400 ₼ lazımdır.', 'danger');
      return;
    }
    this.player.cash -= 1400;
    plot.hasDetector = true;
    soundEngine.cashChime();
    this.toast(`${plot.branchName} üçün Oğurluq Detektoru quraşdırıldı (-1,400 ₼)!`, 'ok');
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private updateSaboteurs(dt: number): void {
    this.saboteurTimer -= dt;
    if (this.saboteurTimer <= 0) {
      this.saboteurTimer = 50 + Math.random() * 35;
      const owned = this.plots.filter((p) => p.isPlayerOwned);
      if (owned.length > 0 && this.saboteurs.length === 0 && !this.guideActive) {
        const target = owned[Math.floor(Math.random() * owned.length)];
        const hasSec = this.isStaffActive(target, 'security');
        const baseRisk = hasSec ? 0.1 : 0.18;
        const risk = target.hasDetector ? baseRisk * 0.4 : baseRisk;
        if (Math.random() < risk) {
          const shelfItem = this.player.inventory.find((i) => i.branchPlotId === target.plotId && i.shelfPrice);
          let stolenItem: HardwareItem | undefined;
          let stolenCash = 0;
          let stolenLabel = '';
          if (shelfItem) {
            this.player.inventory = this.player.inventory.filter((i) => i.uid !== shelfItem.uid);
            stolenItem = shelfItem;
            stolenLabel = getSpec(shelfItem.specId).name;
          } else {
            stolenCash = Math.min(this.player.cash, 120 + Math.floor(Math.random() * 140));
            if (stolenCash > 0) {
              this.player.cash -= stolenCash;
              stolenLabel = `${stolenCash} ₼ kassa pulu`;
              this.updateHud();
            }
          }

          if (stolenItem || stolenCash > 0) {
            const doorX = (target.doorTileX + 0.5) * TILE_SIZE;
            const doorY = (target.doorTileY + 0.5) * TILE_SIZE;
            const escapeLeft = doorX < WORLD_WIDTH / 2;
            const thief: SaboteurNPC = {
              id: `thief-${Date.now()}`,
              plotId: target.plotId,
              x: doorX,
              y: doorY,
              dir: escapeLeft ? 'left' : 'right',
              walkFrame: 0,
              state: 'FLEEING',
              stolenLabel,
              stolenItem,
              stolenCash,
              escapeX: escapeLeft ? 28 : WORLD_WIDTH - 28,
              escapeY: doorY + (target.doorTileY === target.y + target.h - 1 ? 26 : -26),
              arrestTimer: 0,
            };
            this.saboteurs.push(thief);

            const nearPlayer = Math.hypot(this.player.x - doorX, this.player.y - doorY) < 260;
            if (target.hasDetector) {
              soundEngine.alarmDetector();
              this.toast(
                `SİQNALİZASİYA! ${target.branchName} dükanına oğru girdi (${stolenLabel})! Tutmaq üçün qaç!`,
                'danger'
              );
            } else {
              if (nearPlayer) soundEngine.mumble('thief');
              this.toast(
                `OĞURLUQ! ${target.branchName} dükanından ${stolenLabel} oğurlandı!`,
                'danger'
              );
            }
          }
        }
      }
    }

    for (let i = this.saboteurs.length - 1; i >= 0; i--) {
      const thief = this.saboteurs[i];
      if (thief.state !== 'FLEEING') continue;
      const stepY = Math.abs(thief.escapeY - thief.y) > 4;
      const targetX = stepY ? thief.x : thief.escapeX;
      const targetY = thief.escapeY;
      const dx = targetX - thief.x;
      const dy = targetY - thief.y;
      const dist = Math.hypot(dx, dy);
      if (!stepY && Math.abs(thief.escapeX - thief.x) < 16) {
        this.toast(`Oğru (${thief.stolenLabel}) ilə qaçdı!`, 'danger');
        this.saboteurs.splice(i, 1);
        continue;
      }
      if (dist > 0.5) {
        const step = Math.min(dist, 58 * dt);
        thief.x += (dx / dist) * step;
        thief.y += (dy / dist) * step;
        thief.walkFrame += dt * 10;
        thief.dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'down' : 'up';
      }
    }
  }

  private catchSaboteur(thiefId: string): void {
    const thief = this.saboteurs.find((s) => s.id === thiefId && s.state === 'FLEEING');
    if (!thief) return;
    thief.state = 'CAUGHT';
    this.callingPoliceTimer = 2.4;
    soundEngine.phoneCall();
    soundEngine.carBrake();

    if (thief.stolenItem) {
      this.player.inventory.push(thief.stolenItem);
    }
    if (thief.stolenCash > 0) {
      this.player.cash += thief.stolenCash;
    }
    this.player.cash += 350;
    this.player.reputation = Math.min(100, this.player.reputation + 3);
    this.updateHud();
    this.save(true);

    const rawCarPos = this.renderer.getNearestPoliceCarPos(thief.x, thief.y) ?? {
      x: thief.x + 120,
      y: thief.y,
    };
    const safeCarPos = this.snapToWalkable(rawCarPos.x, rawCarPos.y);
    thief.carPos = safeCarPos;
    const cop = this.policeOfficers[0];
    if (cop) {
      cop.x = safeCarPos.x;
      cop.y = safeCarPos.y;
      cop.state = 'ARRESTING';
      cop.arrestThiefId = thief.id;
      cop.alertTimer = 10;
    }
    soundEngine.policeSiren();
    this.toast(`Oğru yaxalandı! "${thief.stolenLabel}" qaytarıldı (+350 ₼ mükafat). Polis aparır...`, 'ok');
  }

  private sendCustomerAway(c: CustomerNPC): void {
    const plot =
      this.plots.find((p) => p.plotId === c.targetPlotId) ??
      this.plots.find((p) => p.plotId === this.getPrimaryOwnedPlotId()) ??
      this.plots[0];
    const door = getDoorEntryPixel(plot);
    const outsideTileY = plot.doorTileY === plot.y + plot.h - 1 ? plot.doorTileY + 1 : plot.doorTileY - 1;
    const doorOutside = {
      x: (plot.doorTileX + 0.5) * TILE_SIZE,
      y: (outsideTileY + 0.5) * TILE_SIZE,
    };
    c.state = 'LEAVING';
    c.waypoints = [door, doorOutside, { x: doorOutside.x + 280, y: doorOutside.y }];
  }

  private recordRevenue(plotId: number, amount: number): void {
    const p = this.plots.find((x) => x.plotId === plotId);
    if (!p) return;
    p.ledger.todayRevenue += amount;
    p.ledger.totalRevenue += amount;
    p.ledger.salesCount += 1;
  }

  private recordExpense(plotId: number, amount: number): void {
    const p = this.plots.find((x) => x.plotId === plotId);
    if (!p) return;
    p.ledger.todayExpense += amount;
    p.ledger.totalExpense += amount;
  }

  private updateMissionState(): void {
    const m = this.player.missions;
    let changed = false;
    const byId = (id: string) => m.find((x) => x.id === id);
    const m1 = byId('m1');
    const m2 = byId('m2');
    const m3 = byId('m3');
    const m4 = byId('m4');
    const m5 = byId('m5');
    const m6 = byId('m6');
    if (m1 && !m1.done && this.player.stats.inspectedCount > 0) { m1.done = true; changed = true; }
    if (m2 && !m2.done && this.player.stats.repairedCount > 0) { m2.done = true; changed = true; }
    if (m.length >= 6) {
      if (m3 && !m3.done && this.player.stats.partsSold > 0) { m3.done = true; changed = true; }
      if (m4 && !m4.done && this.activeModal === 'CATALOG') { m4.done = true; changed = true; }
      if (m5 && !m5.done && this.player.stats.pcsBuilt > 0) { m5.done = true; changed = true; }
      if (m6 && !m6.done && this.plots.filter((p) => p.isPlayerOwned).length >= 2) { m6.done = true; changed = true; }
    } else {
      if (m3 && !m3.done && this.player.stats.pcsBuilt > 0) { m3.done = true; changed = true; }
      if (m4 && !m4.done && this.plots.filter((p) => p.isPlayerOwned).length >= 2) { m4.done = true; changed = true; }
    }
    if (changed) {
      this.renderMissions();
      soundEngine.cashChime();
    }
  }

  private isBotChatMessage(msg: TradeMessage): boolean {
    return msg.id.startsWith('botmsg') || msg.senderId === 'bot' || msg.senderId.startsWith('bot-');
  }

  private escapeChatText(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  private openChatDrawer(): void {
    document.getElementById('hud-chat')?.classList.add('open');
    document.getElementById('btn-chat-toggle')?.classList.add('hidden');
    this.unreadChatCount = 0;
    this.updateChatUnreadBadge();
    const log = document.getElementById('chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  }

  private closeChatDrawer(): void {
    document.getElementById('hud-chat')?.classList.remove('open');
    document.getElementById('btn-chat-toggle')?.classList.remove('hidden');
  }

  private updateChatUnreadBadge(): void {
    const label = this.unreadChatCount > 0 ? (this.unreadChatCount > 9 ? '9+' : String(this.unreadChatCount)) : '';
    const desk = document.getElementById('chat-unread-badge');
    const mob = document.getElementById('mob-chat-badge');
    if (desk) {
      desk.textContent = label;
      desk.classList.toggle('visible', this.unreadChatCount > 0);
    }
    if (mob) {
      mob.textContent = label;
      mob.classList.toggle('visible', this.unreadChatCount > 0);
    }
  }

  private showChatNotification(msg: TradeMessage): void {
    const cleanText = censorProfanity(msg.text);
    const preview = cleanText.length > 68 ? `${cleanText.slice(0, 68)}...` : cleanText;
    const div = document.createElement('div');
    div.className = 'toast chat-notify';
    div.innerHTML = `<span class="chat-notify-tag">ÇAT</span> <strong>${this.escapeChatText(censorProfanity(msg.senderName))}:</strong> ${this.escapeChatText(preview)}`;
    div.title = 'Çatı açmaq üçün kliklə';
    div.addEventListener('click', () => {
      this.openChatDrawer();
      div.remove();
    });
    this.showSingleToast(div, 4800);
  }

  private pushTradeMessage(msg: TradeMessage, publish: boolean, isHistory = false): void {
    if (this.isBotChatMessage(msg)) return;
    if (this.tradeMessages.some((m) => m.id === msg.id)) return;
    this.tradeMessages.push(msg);
    if (this.tradeMessages.length > 60) this.tradeMessages.shift();
    if (publish) void this.supabase.publishTradeMessage(msg);
    this.renderChat();

    if (msg.id.startsWith('banktx-')) {
      const m = msg.text.match(
        /^🏦 \[Bank\] (.+?) → (.+?): (\d+) ₼(?:\s\[(Borc|Hədiyyə)(?:\s·\sson:\s([^\]\s]+))?\])?(?:\s·\s(.+))?$/
      );
      if (m) {
        const parsedKind: TransferKind =
          m[4] === 'Borc' ? 'DEBT' : m[4] === 'Hədiyyə' ? 'GIFT' : 'NORMAL';
        this.handleIncomingMoneyTransfer({
          id: msg.id,
          fromId: msg.senderId,
          fromName: m[1],
          toUsername: m[2],
          amount: Number(m[3]),
          kind: parsedKind,
          dueDate: m[5],
          note: m[6],
          timestamp: msg.timestamp,
        });
      }
    }

    if (!isHistory && !publish && msg.senderId !== this.player.id && msg.kind === 'CHAT') {
      soundEngine.click();
      this.showChatNotification(msg);
      const isOpen = document.getElementById('hud-chat')?.classList.contains('open');
      if (!isOpen) {
        this.unreadChatCount += 1;
        this.updateChatUnreadBadge();
      }
    }
  }

  private renderChat(): void {
    const log = document.getElementById('chat-log');
    if (!log) return;
    const visible = this.tradeMessages.filter((m) => !this.isBotChatMessage(m)).slice(-40);
    if (visible.length === 0) {
      log.innerHTML = `<div class="chat-line" style="color:var(--text-muted);">Hələ mesaj yoxdur. İlk mesajı siz yazın.</div>`;
      return;
    }
    const monthsAz = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];
    let lastDayKey = '';
    log.innerHTML = visible
      .map((m) => {
        const d = new Date(m.timestamp || Date.now());
        const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        let sep = '';
        if (dayKey !== lastDayKey) {
          lastDayKey = dayKey;
          sep = `<div class="chat-date-sep"><span>${d.getDate()} ${monthsAz[d.getMonth()] ?? ''} ${d.getFullYear()}</span></div>`;
        }
        const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return `${sep}<div class="chat-line ${m.kind === 'AUCTION' ? 'auction' : m.kind === 'SYSTEM' ? 'system' : ''}">
            <span class="chat-time mono">${hm}</span>
            <span class="sender">${this.escapeChatText(censorProfanity(m.senderName))}:</span> ${this.escapeChatText(censorProfanity(m.text))}
          </div>`;
      })
      .join('');
    log.scrollTop = log.scrollHeight;
  }

  private renderMissions(): void {
    const box = document.getElementById('hud-objective');
    const txt = document.getElementById('objective-text');
    const prog = document.getElementById('mission-progress');
    if (!box || !txt || !prog) return;

    const shortTitles: Record<string, string> = {
      m1: 'İlk detalı yoxla və al [E]',
      m2: 'Sadə təmir et',
      m3: 'Vitrində ilk satış et [I]',
      m4: 'Detalları tanı · Kataloq [K]',
      m5: 'İlk kompüteri yığ [B]',
      m6: '2-ci filialı aç [I]',
    };
    const next = this.player.missions.find((m) => !m.done);
    const done = this.player.missions.filter((m) => m.done).length;
    if (!next) {
      box.classList.add('done');
      return;
    }
    box.classList.remove('done');
    txt.textContent = (this.player.missions.length >= 6 ? shortTitles[next.id] : undefined) ?? next.title;
    prog.textContent = `${done}/${this.player.missions.length}`;
  }

  private updateInteractPrompt(): void {
    const box = document.getElementById('hud-interact');
    const lbl = document.getElementById('interact-label');
    const sub = document.getElementById('interact-sub');
    if (!box || !lbl || !sub) return;
    if (this.interactTarget && this.activeModal === 'NONE' && !this.guideActive) {
      box.classList.add('visible');
      if (lbl.textContent !== this.interactTarget.label) lbl.textContent = this.interactTarget.label;
      if (sub.textContent !== this.interactTarget.subLabel) sub.textContent = this.interactTarget.subLabel;
    } else {
      box.classList.remove('visible');
    }
  }

  private openGuide(index = 0): void {
    if (!this.guideActive) {
      this.savedPreGuideZoom = this.zoom;
    }
    this.guideActive = true;
    this.guideStepIndex = Math.max(0, Math.min(this.guideSteps.length - 1, index));
    this.keys.clear();
    this.moveTarget = null;
    this.movePath = [];
    document.getElementById('guide-card')?.classList.add('active');
    this.syncBusyUiClass();
    this.renderGuideCard();
  }

  private stepGuide(delta: number): void {
    soundEngine.click();
    const next = this.guideStepIndex + delta;
    if (next >= this.guideSteps.length) {
      this.closeGuide();
      return;
    }
    this.guideStepIndex = Math.max(0, next);
    this.renderGuideCard();
  }

  private closeGuide(): void {
    if (!this.guideActive) return;
    this.guideActive = false;
    this.zoom = this.savedPreGuideZoom;
    markOnboardingGuideSeen();
    soundEngine.click();
    document.getElementById('guide-card')?.classList.remove('active');
    this.syncBusyUiClass();
  }

  private renderGuideCard(): void {
    const step = this.guideSteps[this.guideStepIndex];
    if (!step) return;
    const badgeEl = document.getElementById('guide-badge');
    const titleEl = document.getElementById('guide-title');
    const descEl = document.getElementById('guide-desc');
    const prevBtn = document.getElementById('btn-guide-prev') as HTMLButtonElement | null;
    const nextBtn = document.getElementById('btn-guide-next') as HTMLButtonElement | null;
    const dotsEl = document.getElementById('guide-dots');

    if (badgeEl) badgeEl.textContent = step.badge;
    if (titleEl) titleEl.textContent = step.title;
    if (descEl) descEl.textContent = step.description;
    if (prevBtn) prevBtn.disabled = this.guideStepIndex === 0;
    if (nextBtn) {
      nextBtn.textContent =
        this.guideStepIndex === this.guideSteps.length - 1 ? 'Başla' : 'İrəli →';
    }
    if (dotsEl) {
      dotsEl.innerHTML = this.guideSteps.map(
        (_, i) =>
          `<div class="guide-dot ${i === this.guideStepIndex ? 'current' : i < this.guideStepIndex ? 'visited' : ''}" data-gstep="${i}" title="Addım ${i + 1}"></div>`
      ).join('');
      dotsEl.querySelectorAll<HTMLElement>('[data-gstep]').forEach((el) => {
        el.addEventListener('click', () => {
          soundEngine.click();
          this.guideStepIndex = Number(el.dataset.gstep);
          this.renderGuideCard();
        });
      });
    }
  }

  private updateHud(): void {
    const cashEl = document.getElementById('hud-cash');
    const repEl = document.getElementById('hud-rep');
    const dayEl = document.getElementById('hud-day');
    const chipEl = document.getElementById('news-chip');
    const netBtn = document.getElementById('btn-open-network');
    const netLbl = document.getElementById('net-btn-label');
    const onlEl = document.getElementById('online-count');
    const lowEl = document.getElementById('hud-lowcash');

    if (cashEl) cashEl.textContent = `${this.player.cash} ₼`;
    if (lowEl) lowEl.classList.toggle('visible', this.player.cash < 100);
    if (repEl) repEl.textContent = String(this.player.reputation);
    if (dayEl) dayEl.textContent = `G${this.day}`;
    if (chipEl && this.activeNews) {
      const entries = Object.entries(this.activeNews.multipliers)
        .filter(([, v]) => v !== undefined && v !== 1)
        .map(([k, v]) => {
          const pct = Math.round(((v ?? 1) - 1) * 100);
          const shortK = k === 'MOTHERBOARD' ? 'MB' : k === 'STORAGE' ? 'SSD' : k === 'CASE_COOLER' ? 'KORPUS' : k;
          return `${shortK} ${pct > 0 ? '+' : ''}${pct}%`;
        });
      chipEl.textContent = entries.join(' · ') || 'Bazar sabit';
      chipEl.title = `${this.activeNews.title}: ${this.activeNews.description}`;
    }
    if (netBtn) netBtn.classList.toggle('online', this.networkStatus.connected);
    if (netLbl) netLbl.textContent = this.networkStatus.connected ? 'Canlı' : 'Yerli';
    if (onlEl) onlEl.textContent = String(this.networkStatus.onlinePlayers + this.botRivals.length);
    this.updateHudClock();
  }

  private updateHudClock(): void {
    const el = document.getElementById('hud-clock');
    if (!el) return;
    const h = Math.floor(this.gameMinutes / 60) % 24;
    const m = Math.floor(this.gameMinutes % 60);
    const text = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    if (el.textContent !== text) el.textContent = text;
  }

  private showSingleToast(el: HTMLElement, durationMs: number, passive = false): void {
    if (passive && !this.notificationsEnabled) return;
    const wrap = document.getElementById('toast-container');
    if (!wrap) return;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    wrap.replaceChildren(el);
    this.toastTimer = window.setTimeout(() => {
      wrap.replaceChildren();
      this.toastTimer = null;
    }, durationMs);
  }

  private toast(text: string, tone: 'info' | 'ok' | 'danger' = 'info', passive = false): void {
    if (passive && !this.notificationsEnabled) return;
    const div = document.createElement('div');
    div.className = `toast ${tone}`;
    div.textContent = text;
    this.showSingleToast(div, 3600, passive);
  }

  private renderFloorSwitcher(): void {
    const el = document.getElementById('hud-floor-switcher');
    if (!el) return;
    const plot = this.plots.find((p) => p.plotId === this.player.activePlotId && Boolean(p.ownerId));
    const floors = plot ? getShopFloors(plot) : 1;
    if (!plot || floors < 2) {
      if (this.activeShopFloor !== 1) this.activeShopFloor = 1;
      if (this.lastFloorSwitcherKey !== 'hidden') {
        el.classList.remove('visible');
        el.innerHTML = '';
        this.lastFloorSwitcherKey = 'hidden';
      }
      return;
    }
    if (this.activeShopFloor > floors) this.activeShopFloor = floors;
    const occupiedFloors = new Set<number>();
    for (const rp of this.remoteOnlinePlayers) {
      if (rp.currentPlotId === plot.plotId) {
        occupiedFloors.add(Math.max(1, Math.min(floors, Math.floor(rp.activeFloor ?? 1))));
      }
    }
    const occKey = Array.from(occupiedFloors).sort().join(',');
    const key = `${plot.plotId}:${floors}:${this.activeShopFloor}:${occKey}`;
    if (key === this.lastFloorSwitcherKey) return;
    this.lastFloorSwitcherKey = key;
    el.classList.add('visible');
    el.innerHTML = Array.from({ length: floors }, (_, i) => {
      const f = floors - i;
      const dot = occupiedFloors.has(f) ? `<span class="floor-presence-dot" title="Bu mərtəbədə oyunçu var"></span>` : '';
      return `<button type="button" data-floor-btn="${f}" class="${f === this.activeShopFloor ? 'active' : ''}">${f}F${dot}</button>`;
    }).join('');
    el.querySelectorAll<HTMLButtonElement>('[data-floor-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextF = Number(btn.dataset.floorBtn);
        if (nextF >= 1 && nextF <= floors) {
          this.activeShopFloor = nextF;
          soundEngine.click();
          this.renderFloorSwitcher();
          this.supabase.broadcastPlayer(
            this.player,
            this.plots.filter((p) => p.isPlayerOwned).length,
            true,
            this.activeShopFloor
          );
          this.toast(`${plot.branchName}: ${FLOOR_NAMES_AZ[nextF]}`, 'info');
        }
      });
    });
  }

  private render(): void {
    this.renderFloorSwitcher();
    // On mobile full-screen modals cover the entire world; throttle background canvas to 4fps for silky scrolling!
    if (this.isLowPowerMobile && this.activeModal !== 'NONE') {
      if (this.timeSec - this.modalRenderTimer < 0.25) return;
      this.modalRenderTimer = this.timeSec;
    }
    const activeGuideStep = this.guideActive ? this.guideSteps[this.guideStepIndex] : null;
    this.combinedRemotePlayers.length = 0;
    for (let i = 0; i < this.botRivals.length; i++) this.combinedRemotePlayers.push(this.botRivals[i]);
    for (let i = 0; i < this.remoteOnlinePlayers.length; i++) this.combinedRemotePlayers.push(this.remoteOnlinePlayers[i]);
    const state = {
      map: this.map,
      plots: this.plots,
      player: this.player,
      customers: this.customers,
      remotePlayers: this.combinedRemotePlayers,
      rivalListings: this.rivalListings,
      gameMinutes: this.gameMinutes,
      interactTarget: this.guideActive ? null : this.interactTarget,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      timeSec: this.timeSec,
      shadyActive: this.isShadyActive(),
      activeShopFloor: this.activeShopFloor,
      guideSpotlight: activeGuideStep
        ? {
            x: activeGuideStep.focusX,
            y: activeGuideStep.focusY,
            w: activeGuideStep.boxW,
            h: activeGuideStep.boxH,
          }
        : null,
      activeWaypoint: this.guideActive ? null : this.activeWaypoint,
      aquaSplashProgress: this.aquaSplashTimer > 0 ? this.aquaSplashTimer / 0.85 : 0,
      lowPower: this.isLowPowerMobile,
      policeOfficers: this.policeOfficers,
      saboteurs: this.saboteurs,
      isSitting: Boolean(this.sittingBench),
      isCallingPolice: this.callingPoliceTimer > 0,
    };
    this.renderer.render(this.ctx, this.viewW, this.viewH, this.dpr, state);
    // Skip minimap completely on narrow mobile screens where #hud-minimap-wrap is hidden!
    if (this.viewW > 820 && this.timeSec - this.minimapTimer >= 0.12) {
      this.minimapTimer = this.timeSec;
      this.renderer.renderMinimap(this.minimapCtx, 168, 100, 1, state);
    }
  }

  private save(forceCloud = false): void {
    if (!this.running || this.player.id === 'guest') return;
    const snap = {
      version: 1,
      savedAt: Date.now(),
      day: this.day,
      gameMinutes: this.gameMinutes,
      player: this.player,
      plots: this.plots,
      marketMultipliers: this.marketMultipliers,
      activeNews: this.activeNews,
      pendingReturns: this.pendingReturns,
      rivalListings: this.rivalListings,
      tradeMessages: this.tradeMessages,
    };
    saveGameSnapshot(snap);
    void this.supabase.saveCloudState(snap, forceCloud);
  }
}
