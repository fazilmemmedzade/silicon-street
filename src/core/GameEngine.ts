import { getSpec } from '../data/hardwareCatalog';
import {
  MAP_ZONES,
  NeighborhoodMapData,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  buildNeighborhoodMap,
  createInitialPlots,
  getDoorEntryPixel,
  getPlotAtPixel,
  getShopFurniture,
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
  generateDailyAuctionLot,
  generateNewWholesaleItem,
  generateUsedHardwareItem,
  nextUid,
  rollDailyNews,
} from '../systems/EconomySystem';
import { estimateItemMarketValue } from '../systems/DiagnosticsSystem';
import { clearGameSnapshot, loadGameSnapshot, saveGameSnapshot } from '../systems/SaveSystem';
import {
  AssembledPC,
  AuctionLot,
  CustomerNPC,
  DelayedReturnEvent,
  HardwareItem,
  InteractTarget,
  LeaderboardEntry,
  MarketNewsEvent,
  MoneyTransferPayload,
  NetworkStatus,
  PartCategory,
  PcPartsMap,
  PlayerState,
  PublicListing,
  RemotePlayerState,
  ShopPlot,
  TradeMessage,
} from '../types/models';
import { renderPcBuilderModal } from '../ui/PcBuilderModal';
import {
  ErpTab,
  renderAuctionModal,
  renderErpModal,
  renderLeaderboardModal,
  renderNavigationModal,
  renderNetworkModal,
  renderRivalShopModal,
  renderShadyDealerModal,
  renderWholesaleModal,
} from '../ui/ShopManagerModal';
import { CatalogTab, renderHardwareGuideModal } from '../ui/HardwareGuideModal';
import { StoreTab, renderStyleStoreModal } from '../ui/StyleStoreModal';
import { PLAYER_SKINS, SHOP_THEMES, getPlayerSkin, getShopTheme } from '../data/cosmeticsCatalog';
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
  | 'AUCTION'
  | 'SHADY'
  | 'RIVAL_SHOP'
  | 'NETWORK'
  | 'LEADERBOARD'
  | 'GIFT';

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
  private shadyInventory: HardwareItem[] = [];
  private activeAuction: AuctionLot | null = null;
  private activeNews: MarketNewsEvent | null = null;
  private marketMultipliers: Record<PartCategory, number>;

  private day = 1;
  private gameMinutes = 540; // 09:00
  private timeSec = 0;
  private lastTs = 0;
  private spawnTimer = 2;
  private saveTimer = 0;
  private autoSaleTimer = 5.5;
  private techAutoTimer = 18;
  private raidCheckedToday = false;
  private auctionStartedToday = false;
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
  private interactTarget: InteractTarget | null = null;

  private activeModal: ModalKind = 'NONE';
  private activeErpTab: ErpTab = 'BRANCHES';
  private activeCatalogTab: CatalogTab = 'GPU';
  private activeStoreTab: StoreTab = 'SHOP_THEME';
  private founderAccounts: FounderAccountRow[] = [];
  private founderLoading = false;
  private pendingOgGift = false;
  private pendingStarterGift = false;
  private pendingGithubNotice = false;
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
    this.player = this.createStarterPlayer('guest', 'Qonaq', 1);
    this.day = 1;
    this.gameMinutes = 540;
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
      onPlotClaimed: (plotId, ownerId, ownerName, branchName) => {
        const plot = this.plots.find((p) => p.plotId === plotId);
        if (!plot) return;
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
      onPlotReleased: (plotId) => {
        const plot = this.plots.find((p) => p.plotId === plotId);
        if (!plot) return;
        plot.isPlayerOwned = false;
        plot.isRivalBot = false;
        plot.isDisabled = false;
        plot.ownerId = null;
        plot.ownerName = '';
        plot.branchName = '';
        plot.staff = { cashier: false, technician: false, manager: false };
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
          true
        );
        if (this.activeModal === 'STORE') this.renderActiveModal();
        this.save(true);
      },
      onMoneyTransfer: (transfer) => this.handleIncomingMoneyTransfer(transfer),
      onAuctionBid: (lotId, bid, bidderId, bidderName) => {
        if (this.activeAuction && this.activeAuction.id === lotId && bid > this.activeAuction.currentBid) {
          this.activeAuction.currentBid = bid;
          this.activeAuction.highestBidderId = bidderId;
          this.activeAuction.highestBidderName = bidderName;
          this.activeAuction.timeRemainingSec = Math.max(this.activeAuction.timeRemainingSec, 20);
          soundEngine.auctionBid();
          if (this.activeModal === 'AUCTION') this.renderActiveModal();
        }
      },
      onListingAdded: (listing) => {
        if (!this.rivalListings.some((l) => l.id === listing.id)) {
          this.rivalListings.push(listing);
        }
      },
      onListingRemoved: (listingId) => {
        this.rivalListings = this.rivalListings.filter((l) => l.id !== listingId);
        if (this.activeModal === 'RIVAL_SHOP') this.renderActiveModal();
      },
      onStatusChange: (status) => {
        this.networkStatus = status;
        this.updateHud();
      },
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
    setIcon('icon-rep', Icons.star);
    setIcon('icon-compass', Icons.compass);
    setIcon('icon-mob-compass', Icons.compass);
    setIcon('icon-mob-menu', Icons.menu);
    setIcon('icon-shop', Icons.shop);
    setIcon('icon-cpu', Icons.cpu);
    setIcon('icon-catalog', Icons.catalog);
    setIcon('icon-store', Icons.store);
    setIcon('icon-gavel', Icons.gavel);
    setIcon('icon-trophy', Icons.trophy);
    setIcon('icon-globe', Icons.globe);
    setIcon('icon-target', Icons.target);
    setIcon('icon-alert', Icons.alert);
    setIcon('icon-chat', Icons.chat);
    setIcon('btn-toggle-sound', Icons.soundOn);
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
      activePlotId: 1,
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
        { id: 'm1', title: 'Müştərinin kartını yoxla [E]', hint: '', done: false },
        { id: 'm2', title: 'Xarab RTX 2060 təmir et', hint: '', done: false },
        { id: 'm3', title: 'İlk kompüteri yığ [B]', hint: '', done: false },
        { id: 'm4', title: '2-ci filialı aç [I]', hint: '', done: false },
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
    this.shadyInventory = Array.from({ length: 4 }, () =>
      generateUsedHardwareItem({
        allowFake: true,
        forceUndocumented: true,
        tier: Math.random() < 0.5 ? 'HIGH' : 'MID',
      })
    );
  }

  private async enterWithSession(auth: AuthResult): Promise<void> {
    if (!auth.ok || !auth.accountId || !auth.username) return;
    const starterId = auth.starterPlotId ?? 1;
    this.starterPlotId = starterId;

    // Fetch authoritative server ownership of all 12 plots FIRST so nobody steals another player's shop
    const serverBranches = await this.supabase.fetchAllBranches();
    this.plots = createInitialPlots(auth.accountId, auth.username, starterId);

    for (const row of serverBranches) {
      const p = this.plots.find((x) => x.plotId === row.plot_id);
      if (!p) continue;
      p.ownerId = row.owner_id;
      p.ownerName = row.owner_name;
      p.branchName = row.branch_name;
      p.isPlayerOwned = row.owner_id === auth.accountId;
      p.isRivalBot = false;
      p.awningColor = p.isPlayerOwned ? '#d9822b' : '#2ea043';
    }

    // Load cloud save if exists, else local save matching this exact accountId, else fresh starter
    const localSnap = loadGameSnapshot();
    const snap =
      auth.saveJson ??
      (localSnap && localSnap.player.id === auth.accountId ? localSnap : null);

    if (snap && snap.player) {
      this.player = snap.player;
      this.player.id = auth.accountId;
      this.player.name = auth.username;
      this.day = snap.day ?? 1;
      this.gameMinutes = snap.gameMinutes ?? 540;
      this.pendingReturns = snap.pendingReturns ?? [];
      // Restore owned branch staff, disabled states & ledgers only for plots still owned by this account
      for (const savedPlot of snap.plots ?? []) {
        const cur = this.plots.find((p) => p.plotId === savedPlot.plotId && p.isPlayerOwned);
        if (cur) {
          cur.staff = savedPlot.staff ?? cur.staff;
          cur.disabledStaff = savedPlot.disabledStaff ?? {};
          cur.isDisabled = Boolean(savedPlot.isDisabled);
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
      this.day = 1;
      this.gameMinutes = 540;
      this.pendingReturns = [];
      this.pendingStarterGift = true;
      this.syncServerExclusiveCosmetics(auth.grantedSkins ?? [], auth.grantedShopThemes ?? []);
      this.applyEquippedShopTheme();
    }

    this.pendingOgGift = Boolean(auth.ogGiftPending);
    this.updateGiftButtonVisibility();

    this.map = buildNeighborhoodMap(this.plots);
    this.rivalListings = this.createInitialRivalListings();
    this.initBotRivals();
    this.customers = [];

    // Spawn starter fake-GPU customer inside THIS player's own starter shop (not hardcoded plot #1!)
    const myPlot = this.plots.find((p) => p.plotId === starterId) ?? this.plots.find((p) => p.isPlayerOwned) ?? this.plots[0];
    if (this.isBlocked(this.player.x, this.player.y)) {
      this.player.x = (myPlot.x + myPlot.w / 2) * TILE_SIZE;
      this.player.y = (myPlot.y + myPlot.h / 2 + 0.5) * TILE_SIZE;
    }
    this.guideSteps = getOnboardingStepsForPlot(myPlot);
    const firstCust = spawnCustomerForPlot(myPlot, this.marketMultipliers, 'SELL_PART', this.player.cash);
    const doorAtBottom = myPlot.doorTileY === myPlot.y + myPlot.h - 1;
    firstCust.x = (myPlot.x + 1.5) * TILE_SIZE;
    firstCust.y = (doorAtBottom ? myPlot.y + 4.1 : myPlot.y + 3.1) * TILE_SIZE;
    firstCust.waypoints = [];
    firstCust.state = 'WAITING_COUNTER';
    firstCust.dir = 'up';
    firstCust.offeredItem = {
      uid: nextUid('starter-fake'),
      specId: 'gpu-rx-580',
      disguisedAsSpecId: 'gpu-rtx-4070',
      condition: 74,
      isUsed: true,
      isTested: false,
      dieInspected: false,
      railsProbed: false,
      stressTested: false,
      fault: 'FAKE_SILICON_DIE',
      undocumented: false,
      costBasis: 160,
    };
    firstCust.askingPrice = 690;
    firstCust.minAcceptablePrice = 75;
    firstCust.dialogue = 'Salam usta! Təmiz RTX 4070 satıram, tələsirəm deyə ucuz (690 ₼) verirəm!';
    this.customers.push(firstCust);

    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    if (this.viewW < 820) {
      this.zoom = 1.15;
    }

    const mobTag = document.getElementById('mob-account-tag');
    if (mobTag) mobTag.textContent = `@${this.player.name} · ${myPlot.title}`;

    document.getElementById('title-overlay')?.classList.add('hidden');
    this.syncBusyUiClass();
    soundEngine.unlock();
    soundEngine.click();
    this.updateHud();
    this.renderMissions();
    void this.supabase.connectFromSavedOrEnv(this.player);

    if (!this.running) {
      this.running = true;
      this.lastTs = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    }
    if (!hasSeenOnboardingGuide()) {
      this.openGuide(0);
    }
    if (this.pendingOgGift || this.pendingStarterGift) {
      this.openModal('GIFT');
    }
    this.toast(`Xoş gəldin, @${this.player.name}! Dükanın: ${myPlot.title}`, 'ok');
  }

  private setWaypoint(dest: 'WHOLESALE' | 'OWN_SHOP' | 'CUSTOMS' | 'BACK_ALLEY' | 'CLEAR'): void {
    if (dest === 'CLEAR') {
      this.activeWaypoint = null;
      this.toast('Yol göstəricisi söndürüldü.', 'info');
      return;
    }
    if (dest === 'WHOLESALE') {
      const ws = MAP_ZONES[0];
      this.activeWaypoint = {
        label: 'Topdan Anbar (Pasta / Detal)',
        x: (ws.x + 4.5) * TILE_SIZE,
        y: (ws.y + 3.5) * TILE_SIZE,
        color: '#4b8bbe',
      };
      this.toast('Topdan Anbar göstərildi — mavi oxu izlə!', 'ok');
    } else if (dest === 'OWN_SHOP') {
      const own = this.plots.find((p) => p.plotId === this.starterPlotId) ?? this.plots.find((p) => p.isPlayerOwned);
      if (own) {
        this.activeWaypoint = {
          label: own.branchName || 'Öz Dükanın',
          x: (own.doorTileX + 0.5) * TILE_SIZE,
          y: (own.doorTileY + 0.5) * TILE_SIZE,
          color: '#d9822b',
        };
        this.toast('Öz dükanına yol göstərildi.', 'ok');
      }
    } else if (dest === 'CUSTOMS') {
      const cu = MAP_ZONES[1];
      this.activeWaypoint = {
        label: 'Gömrük (14:00 Hərrac)',
        x: (cu.x + cu.w / 2 + 0.5) * TILE_SIZE,
        y: (cu.y + 4) * TILE_SIZE,
        color: '#d9822b',
      };
      this.toast('Gömrük Meydanına yol göstərildi.', 'ok');
    } else if (dest === 'BACK_ALLEY') {
      const ba = MAP_ZONES[2];
      this.activeWaypoint = {
        label: 'Arxa Küçə (20:00+)',
        x: (ba.x + ba.w / 2 - 0.5) * TILE_SIZE,
        y: (ba.y + 2.5) * TILE_SIZE,
        color: '#da3633',
      };
      this.toast('Arxa Küçəyə yol göstərildi.', 'ok');
    }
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
        if (!(e.target as HTMLElement)?.closest?.('#modal-body, #chat-log')) e.preventDefault();
      },
      { passive: false }
    );
    window.addEventListener('resize', () => this.handleResize());

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') this.closeModal();
        return;
      }
      const k = e.key.toLowerCase();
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
      } else if (k === '?' || k === '/' || k === 'h') {
        e.preventDefault();
        this.openGuide(0);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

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
      const wx = (sx - this.viewW / 2) / this.zoom + this.cameraX;
      const wy = (sy - this.viewH / 2) / this.zoom + this.cameraY;

      if (this.interactTarget && Math.hypot(wx - this.interactTarget.x, wy - this.interactTarget.y) < 34) {
        this.triggerInteract();
        return;
      }
      this.moveTarget = {
        x: Math.max(TILE_SIZE, Math.min(WORLD_WIDTH - TILE_SIZE, wx)),
        y: Math.max(TILE_SIZE, Math.min(WORLD_HEIGHT - TILE_SIZE, wy)),
      };
    });

    this.minimapCanvas.addEventListener('mousedown', (e) => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const wx = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH;
      const wy = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;
      this.moveTarget = { x: wx, y: wy };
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
      const res =
        this.authMode === 'REGISTER'
          ? await this.supabase.registerAccount(u, p)
          : await this.supabase.loginAccount(u, p);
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
        else if (act === 'PC') this.openModal('PC_BUILDER');
        else if (act === 'CATALOG') this.openModal('CATALOG');
        else if (act === 'STORE') this.openModal('STORE');
        else if (act === 'GIFT') this.openModal('GIFT');
        else if (act === 'AUCTION') this.openModal('AUCTION');
        else if (act === 'LEADERBOARD') this.openLeaderboard();
        else if (act === 'NAV') this.openModal('NAV');
        else if (act === 'NET') this.openModal('NETWORK');
        else if (act === 'GUIDE') this.openGuide(0);
        else if (act === 'CHAT') {
          const chatEl = document.getElementById('hud-chat');
          if (chatEl?.classList.contains('open')) this.closeChatDrawer();
          else this.openChatDrawer();
        }
        else if (act === 'SOUND') {
          const next = !soundEngine.isMuted();
          soundEngine.setMuted(next);
          this.toast(next ? 'Səs söndürüldü' : 'Səs açıldı', 'info');
        } else if (act === 'LOGOUT') {
          void this.performLogout();
        }
      });
    });
    document.getElementById('btn-open-erp')?.addEventListener('click', () => this.openModal('ERP'));
    document.getElementById('btn-open-pc')?.addEventListener('click', () => this.openModal('PC_BUILDER'));
    document.getElementById('btn-open-catalog')?.addEventListener('click', () => this.openModal('CATALOG'));
    document.getElementById('btn-open-store')?.addEventListener('click', () => this.openModal('STORE'));
    document.getElementById('btn-open-gift')?.addEventListener('click', () => this.openModal('GIFT'));
    document.getElementById('hud-lowcash')?.addEventListener('click', () => {
      this.activeErpTab = 'RECOVERY';
      this.openModal('ERP');
    });
    document.getElementById('btn-open-auction')?.addEventListener('click', () => this.openModal('AUCTION'));
    document.getElementById('btn-open-leaderboard')?.addEventListener('click', () => this.openLeaderboard());
    document.getElementById('btn-open-network')?.addEventListener('click', () => this.openModal('NETWORK'));
    document.getElementById('btn-open-guide')?.addEventListener('click', () => {
      this.closeModal();
      this.openGuide(0);
    });
    document.getElementById('btn-guide-prev')?.addEventListener('click', () => this.stepGuide(-1));
    document.getElementById('btn-guide-next')?.addEventListener('click', () => this.stepGuide(1));
    document.getElementById('btn-guide-skip')?.addEventListener('click', () => this.closeGuide());
    document.getElementById('btn-chat-toggle')?.addEventListener('click', () => this.openChatDrawer());
    document.getElementById('btn-chat-close')?.addEventListener('click', () => this.closeChatDrawer());
    document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
      const next = !soundEngine.isMuted();
      soundEngine.setMuted(next);
      const btn = document.getElementById('btn-toggle-sound');
      if (btn) btn.innerHTML = next ? Icons.soundOff : Icons.soundOn;
    });

    document.getElementById('chat-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input') as HTMLInputElement;
      const text = input.value.trim();
      if (!text) return;
      input.value = '';

      const payMatch = text.match(/^\/(?:pul|pay)\s+(\S+)\s+(\d+)$/i);
      if (payMatch) {
        this.sendMoneyToPlayer(payMatch[1], Number(payMatch[2]));
        return;
      }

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
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.dpr = dpr;
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.minimapCanvas.width = Math.round(172 * dpr);
    this.minimapCanvas.height = Math.round(128 * dpr);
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
    // Clock progression (1 real sec = ~2.5 game min; paused while reading onboarding guide)
    if (this.guideActive) {
      // Keep world calm while user reads onboarding tour
    } else if (this.activeModal === 'NONE') {
      this.gameMinutes += dt * 2.5;
    } else {
      this.gameMinutes += dt * 0.4;
    }

    // Trigger 14:00 daily Customs Auction
    if (this.gameMinutes >= 840 && !this.auctionStartedToday) {
      this.auctionStartedToday = true;
      this.startDailyAuction();
    }

    // Random daytime inspection raid if holding undocumented items on public display shelves
    if (this.gameMinutes >= 660 && this.gameMinutes <= 1020 && !this.raidCheckedToday) {
      if (Math.random() < dt * 0.015) {
        this.raidCheckedToday = true;
        this.checkInspectionRaid();
      }
    }

    // Day rollover at 23:30
    if (this.gameMinutes >= 1410) {
      this.advanceDay();
    }

    // Auction timer & bot rival bids
    if (this.activeAuction && this.activeAuction.status === 'LIVE') {
      this.activeAuction.timeRemainingSec -= dt;
      if (
        this.activeAuction.highestBidderId !== 'bot-fuad' &&
        this.activeAuction.currentBid < this.activeAuction.estimatedValue * 0.85 &&
        Math.random() < dt * 0.14
      ) {
        const nextBid = this.activeAuction.currentBid + 60;
        this.activeAuction.currentBid = nextBid;
        this.activeAuction.highestBidderId = 'bot-fuad';
        this.activeAuction.highestBidderName = 'Topdançı Fuad';
        soundEngine.auctionBid();
        if (this.activeModal === 'AUCTION') this.renderActiveModal();
      }
      if (this.activeAuction.timeRemainingSec <= 0) {
        this.finalizeAuction();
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
    if (this.activeModal === 'NONE' && !this.guideActive) {
      this.updatePlayerMovement(dt);
    }

    // Roof fade smoothly when inside any shop (or when onboarding guide reveals a building)
    this.player.activePlotId = getPlotAtPixel(this.plots, this.player.x, this.player.y)?.plotId ?? null;
    const guideRevealPlot = this.guideActive
      ? this.guideSteps[this.guideStepIndex]?.revealPlotId ?? null
      : null;
    for (const plot of this.plots) {
      const open =
        this.player.activePlotId === plot.plotId || guideRevealPlot === plot.plotId;
      const targetAlpha = open ? 0 : 1;
      plot.roofAlpha += (targetAlpha - plot.roofAlpha) * Math.min(1, dt * 8);
    }

    // Spawn customers for active owned plots
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 6.5 + Math.random() * 4.5;
      const owned = this.plots.filter((p) => p.isPlayerOwned && !p.isDisabled);
      if (owned.length > 0 && this.customers.length < owned.length * 4 + 3) {
        const target = owned[Math.floor(Math.random() * owned.length)];
        const mult = target.trafficMultiplier * (this.isStaffActive(target, 'manager') ? 1.45 : 1);
        if (Math.random() < Math.min(0.96, 0.65 * mult)) {
          this.customers.push(spawnCustomerForPlot(target, this.marketMultipliers, undefined, this.player.cash));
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
      const despawn = updateCustomerMovement(c, effectiveDt);
      if (despawn) {
        this.customers.splice(i, 1);
        continue;
      }
      if (c.state === 'WAITING_COUNTER' && c.patience <= 0) {
        this.toast(`${c.name} gözləməkdən bezib getdi.`, 'info');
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
        this.toast(`Çatdın: ${this.activeWaypoint.label}`, 'ok');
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
      this.plots.filter((p) => p.isPlayerOwned).length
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
    let dx = 0;
    let dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) dy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dy += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;

    if (dx !== 0 || dy !== 0) {
      this.moveTarget = null;
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    } else if (Math.hypot(this.joyX, this.joyY) > 0.18) {
      this.moveTarget = null;
      dx = this.joyX;
      dy = this.joyY;
    } else if (this.moveTarget) {
      const tx = this.moveTarget.x - this.player.x;
      const ty = this.moveTarget.y - this.player.y;
      const dist = Math.hypot(tx, ty);
      if (dist < 6) {
        this.moveTarget = null;
      } else {
        dx = tx / dist;
        dy = ty / dist;
      }
    }

    if (dx !== 0 || dy !== 0) {
      const nx = this.player.x + dx * this.player.speed * dt;
      const ny = this.player.y + dy * this.player.speed * dt;
      if (!this.isBlocked(nx, this.player.y)) this.player.x = nx;
      if (!this.isBlocked(this.player.x, ny)) this.player.y = ny;
      this.player.walkFrame += dt * 11;
      if (Math.abs(dx) > Math.abs(dy)) this.player.dir = dx > 0 ? 'right' : 'left';
      else this.player.dir = dy > 0 ? 'down' : 'up';
    }
  }

  private isBlocked(px: number, py: number): boolean {
    if (px < 16 || py < 16 || px > WORLD_WIDTH - 16 || py > WORLD_HEIGHT - 16) return true;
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
        consider({
          type: 'PLOT_SIGN',
          label: plot.title,
          subLabel: `${plot.rentPerDay} ₼/g`,
          x: door.x,
          y: door.y,
          plotId: plot.plotId,
        });
      } else if (plot.isPlayerOwned) {
        for (const f of getShopFurniture(plot)) {
          const fx = (f.tx + 0.5) * TILE_SIZE;
          const fy = (f.ty + 0.5) * TILE_SIZE;
          if (f.kind === 'CASH_COUNTER') {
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
    const ws = MAP_ZONES[0];
    consider({
      type: 'WHOLESALE_DESK',
      label: 'Topdan Anbar',
      subLabel: 'Təzə detal',
      x: (ws.x + 4.5) * TILE_SIZE,
      y: (ws.y + 3.5) * TILE_SIZE,
    });

    // Customs Auction Truck
    const cu = MAP_ZONES[1];
    consider({
      type: 'CUSTOMS_TRUCK',
      label: 'Gömrük Hərracı',
      subLabel: this.activeAuction?.status === 'LIVE' ? `${this.activeAuction.currentBid} ₼` : '14:00',
      x: (cu.x + cu.w / 2 + 0.5) * TILE_SIZE,
      y: (cu.y + 4) * TILE_SIZE,
    });

    // Shady Back-Alley Dealer (20:00+)
    if (this.isShadyActive()) {
      const ba = MAP_ZONES[2];
      consider({
        type: 'SHADY_DEALER',
        label: 'Gecə Bazarı',
        subLabel: 'Gizli mal',
        x: (ba.x + ba.w / 2 - 0.5) * TILE_SIZE,
        y: (ba.y + 2.5) * TILE_SIZE,
      });
    }

    return best;
  }

  private isShadyActive(): boolean {
    return this.gameMinutes >= 1200 || this.gameMinutes < 360;
  }

  private triggerInteract(): void {
    const t = this.interactTarget;
    if (!t) return;
    soundEngine.click();

    if (t.type === 'PLOT_SIGN' && t.plotId) {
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
        soundEngine.raidAlert();
        this.toast(
          `${cust.name} qəzəbli qayıtdı (${cust.angryReturnReason}). -${refund} ₼ və -18 Etibar!`,
          'danger'
        );
        this.sendCustomerAway(cust);
        this.updateHud();
      } else if ((cust.intent === 'SELL_PART' || cust.intent === 'REPAIR_JOB') && cust.offeredItem) {
        this.activeCustomerId = cust.id;
        this.openModal('CUSTOMER_NEGOTIATION');
      } else if (cust.intent === 'ORDER_PC') {
        this.activeCustomerId = cust.id;
        this.openModal('PC_BUILDER');
      } else {
        // BUY_SHELF
        const sold = this.trySellRandomShelfItemToCustomer(t.plotId, cust);
        if (!sold) {
          this.toast('Vitrində uyğun mal yoxdur. I düyməsi ilə vitrinə detal qoy.', 'info');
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
    } else if (t.type === 'CUSTOMS_TRUCK') {
      this.openModal('AUCTION');
    } else if (t.type === 'SHADY_DEALER') {
      this.openModal('SHADY');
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
    document.getElementById('modal-backdrop')?.classList.add('open');
    this.syncBusyUiClass();
    if (kind === 'STORE' && this.isFounderUser()) {
      void this.refreshFounderAccounts();
    }
    this.renderActiveModal();
  }

  public closeModal(): void {
    this.activeModal = 'NONE';
    document.getElementById('modal-backdrop')?.classList.remove('open');
    this.syncBusyUiClass();
  }

  private openLeaderboard(): void {
    this.openModal('LEADERBOARD');
    void this.refreshLeaderboard();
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

  private sendMoneyToPlayer(targetUsername: string, rawAmount: number): void {
    const cleanTarget = targetUsername.trim();
    const amount = Math.floor(rawAmount);

    if (!cleanTarget) {
      this.toast('Alıcının istifadəçi adını daxil et.', 'danger');
      return;
    }
    if (cleanTarget.toLowerCase() === this.player.name.trim().toLowerCase()) {
      this.toast('Özünə pul göndərə bilməzsən.', 'danger');
      return;
    }
    if (!Number.isFinite(amount) || amount < 1) {
      this.toast('Köçürmə məbləği ən azı 1 ₼ olmalıdır.', 'danger');
      return;
    }
    if (this.player.cash < amount) {
      this.toast(`Kassada kifayət qədər pul yoxdur (${this.player.cash} ₼).`, 'danger');
      return;
    }

    this.player.cash -= amount;
    this.updateHud();
    this.save(true);

    const transfer: MoneyTransferPayload = {
      id: nextUid('tx'),
      fromId: this.player.id,
      fromName: this.player.name,
      toUsername: cleanTarget,
      amount,
      timestamp: Date.now(),
    };

    void this.supabase.sendMoneyTransfer(transfer);

    this.pushTradeMessage(
      {
        id: transfer.id,
        senderId: this.player.id,
        senderName: this.player.name,
        text: `💸 ${this.player.name} → ${cleanTarget}: ${amount} ₼ köçürdü`,
        kind: 'TRADE',
        timestamp: transfer.timestamp,
      },
      false
    );

    soundEngine.cashChime();
    this.toast(`${cleanTarget} oyunçusuna ${amount.toLocaleString('az-AZ')} ₼ göndərildi.`, 'ok');
    if (this.activeModal === 'LEADERBOARD') {
      this.renderActiveModal();
    }
  }

  private handleIncomingMoneyTransfer(transfer: MoneyTransferPayload): void {
    if (!transfer?.id || !transfer.toUsername) return;
    if (transfer.toUsername.trim().toLowerCase() !== this.player.name.trim().toLowerCase()) return;
    if (transfer.fromId === this.player.id) return;

    const amount = Math.floor(Number(transfer.amount));
    if (!Number.isFinite(amount) || amount < 1) return;

    const claimed = this.player.claimedTransferIds ?? [];
    if (claimed.includes(transfer.id)) return;

    claimed.push(transfer.id);
    if (claimed.length > 200) claimed.splice(0, claimed.length - 200);
    this.player.claimedTransferIds = claimed;

    this.player.cash += amount;
    this.updateHud();
    this.save(true);
    soundEngine.cashChime();
    this.toast(`${transfer.fromName} sənə ${amount.toLocaleString('az-AZ')} ₼ pul göndərdi!`, 'ok');

    if (this.activeModal === 'LEADERBOARD') {
      this.renderActiveModal();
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
          this.toast(`Təmir təhvil verildi! +${reward} ₼`, 'ok');
          this.sendCustomerAway(cust);
          this.closeModal();
          this.updateHud();
        },
        onReject: () => {
          if (cust.discoveredFaults.includes('FAKE_SILICON_DIE')) {
            this.player.reputation = Math.min(100, this.player.reputation + 5);
            this.toast('Dələduzu ifşa edib qovdun! +5 Etibar.', 'ok');
          } else {
            this.toast(`${cust.name} təklifi bağlayıb çıxdı.`, 'info');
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
        ? this.customers.find((c) => c.id === this.activeCustomerId)
        : undefined;
      titleEl.textContent = 'PC Yığım və Uyğunluq Masası';
      renderPcBuilderModal(bodyEl, {
        player: this.player,
        activeParts: this.activePcParts,
        orderCustomer: cust,
        onRefresh: () => this.renderActiveModal(),
        onToast: (t, tone) => this.toast(t, tone),
        onPcBuilt: (pc, orderCust) => this.handlePcBuilt(pc, orderCust),
        onRejectOrder: (orderCust) => {
          soundEngine.click();
          this.toast(`${orderCust.name} sifarişi rədd edildi.`, 'info');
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
      titleEl.textContent = 'Filiallar, Stok və İşçi İdarəetməsi';
      renderErpModal(bodyEl, this.activeErpTab, this.player, this.plots, this.marketMultipliers, {
        onTab: (t) => {
          this.activeErpTab = t;
          this.renderActiveModal();
        },
        onRentPlot: (plotId, branchName) => this.rentNewBranch(plotId, branchName),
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
            this.player.inventory = this.player.inventory.filter((i) => i.uid !== uid);
          } else {
            this.player.assembledPCs = this.player.assembledPCs.filter((p) => p.uid !== uid);
          }
          this.player.cash += price;
          this.player.stats.partsSold += 1;
          this.recordRevenue(this.plots[0].plotId, price);
          soundEngine.cashChime();
          this.toast(`Təcili satış: +${price} ₼`, 'ok');
          this.renderActiveModal();
          this.updateHud();
        },
        onCalloutJob: () => {
          const used = this.player.dailyCalloutsDone ?? 0;
          if (used >= 2) return;
          this.player.dailyCalloutsDone = used + 1;
          this.gameMinutes += 45;
          this.player.cash += 80;
          this.recordRevenue(this.plots[0].plotId, 80);
          soundEngine.cashChime();
          this.toast('Səyyar diaqnostika tamamlandı: +80 ₼', 'ok');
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
      });
    } else if (this.activeModal === 'CATALOG') {
      titleEl.textContent = 'Detallar və Güc Kataloqu';
      renderHardwareGuideModal(bodyEl, this.activeCatalogTab, this.marketMultipliers, (tab) => {
        this.activeCatalogTab = tab;
        soundEngine.click();
        this.renderActiveModal();
      });
    } else if (this.activeModal === 'STORE') {
      titleEl.textContent = 'Dizayn Mağazası';
      renderStyleStoreModal(bodyEl, this.activeStoreTab, this.player, {
        isFounder: this.isFounderUser(),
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
        onBuyTheme: (themeId) => this.buyShopTheme(themeId),
        onEquipTheme: (themeId) => this.equipShopTheme(themeId),
        onBuySkin: (skinId) => this.buyPlayerSkin(skinId),
        onEquipSkin: (skinId) => this.equipPlayerSkin(skinId),
        onRefreshFounderAccounts: () => {
          void this.refreshFounderAccounts();
        },
        onSetGithubSkin: (username, grant) => {
          void this.setGithubSkinForUser(username, grant);
        },
      });
    } else if (this.activeModal === 'NAV') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Yol Göstər';
      const own = this.plots.find((p) => p.plotId === this.starterPlotId) ?? this.plots.find((p) => p.isPlayerOwned);
      renderNavigationModal(bodyEl, own, this.activeWaypoint?.label ?? null, (dest) => {
        soundEngine.click();
        this.setWaypoint(dest);
        this.closeModal();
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
    } else if (this.activeModal === 'AUCTION') {
      winEl.classList.add('narrow');
      titleEl.textContent = 'Gömrük Konteyner Hərracı';
      renderAuctionModal(
        bodyEl,
        this.activeAuction,
        this.player,
        (amount) => this.placeAuctionBid(amount),
        () => {
          this.startDailyAuction();
          this.renderActiveModal();
        }
      );
    } else if (this.activeModal === 'SHADY') {
      titleEl.textContent = 'Arxa Küçə Gecə Bazarı';
      renderShadyDealerModal(
        bodyEl,
        this.shadyInventory,
        this.player,
        this.marketMultipliers,
        (uid, price) => this.buyShadyItem(uid, price)
      );
    } else if (this.activeModal === 'RIVAL_SHOP') {
      const plot = this.plots.find((p) => p.plotId === this.activeRivalPlotId);
      if (!plot) {
        this.closeModal();
        return;
      }
      titleEl.textContent = `Rəqib Dükanı: ${plot.branchName}`;
      const list = this.rivalListings.filter((l) => l.plotId === plot.plotId);
      renderRivalShopModal(bodyEl, plot, list, this.player, (listingId) =>
        this.buyRivalListing(listingId)
      );
    } else if (this.activeModal === 'LEADERBOARD') {
      titleEl.textContent = 'Liderlər Cədvəli (Online)';
      const onlineSet = new Set<string>([
        ...this.supabase.getOnlineUsernames(),
        ...this.remoteOnlinePlayers
          .filter((p) => !p.isBot)
          .map((p) => p.name.trim().toLowerCase()),
        this.player.name.trim().toLowerCase(),
      ]);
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
        (targetUsername, amount) => {
          this.sendMoneyToPlayer(targetUsername, amount);
        },
        this.player.cash
      );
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
        }
      );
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
    this.toast(`Razılaşma! ${getSpec(item.specId).name} ${offer} ₼-yə alındı.`, 'ok');
    this.sendCustomerAway(cust);
    this.closeModal();
    this.updateHud();
  }

  private handlePcBuilt(pc: AssembledPC, orderCustomer?: CustomerNPC): void {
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
      this.toast(`${orderCustomer.name} sistemi təhvil aldı! +${pay} ₼`, 'ok');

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
      this.toast(`"${pc.name}" anbara əlavə edildi.`, 'ok');
    }
    this.closeModal();
    this.updateHud();
  }

  private async rentNewBranch(plotId: number, branchName: string): Promise<void> {
    const plot = this.plots.find((p) => p.plotId === plotId);
    if (!plot || plot.ownerId) {
      this.toast('Bu obyekt artıq tutulub!', 'danger');
      return;
    }
    if (this.player.cash < plot.purchaseDeposit) {
      soundEngine.errorBuzz();
      this.toast('Depozit üçün kifayət qədər pul yoxdur.', 'danger');
      return;
    }
    const claim = await this.supabase.claimPlotAuthenticated(plot, branchName, this.player);
    if (!claim.ok) {
      soundEngine.errorBuzz();
      this.toast(claim.error ?? 'Bu obyekt artıq başqa oyunçuya aiddir!', 'danger');
      return;
    }
    this.player.cash -= plot.purchaseDeposit;
    plot.ownerId = this.player.id;
    plot.ownerName = this.player.name;
    plot.branchName = branchName;
    plot.isPlayerOwned = true;
    plot.isRivalBot = false;
    this.applyEquippedShopTheme();
    this.player.stats.branchesOpened += 1;
    soundEngine.cashChime();
    this.toast(`Yeni filial açıldı: ${branchName}!`, 'ok');
    this.pushTradeMessage(
      {
        id: nextUid('claim'),
        senderId: 'system',
        senderName: 'Məhəllə',
        text: `${this.player.name} yeni filial açdı: ${branchName} (${plot.title}).`,
        kind: 'SYSTEM',
        timestamp: Date.now(),
      },
      true
    );
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private isStaffActive(plot: ShopPlot, role: 'cashier' | 'technician' | 'manager'): boolean {
    return plot.isPlayerOwned && !plot.isDisabled && Boolean(plot.staff[role]) && !plot.disabledStaff?.[role];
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

  private updateGiftButtonVisibility(): void {
    const hasAny = this.pendingOgGift || this.pendingStarterGift || this.pendingGithubNotice;
    const desktopBtn = document.getElementById('btn-open-gift');
    const mobBtn = document.getElementById('btn-mob-gift');
    if (desktopBtn) desktopBtn.style.display = hasAny ? '' : 'none';
    if (mobBtn) mobBtn.style.display = hasAny ? '' : 'none';
  }

  private renderGiftModal(bodyEl: HTMLElement): void {
    const sections: string[] = [];

    if (this.pendingOgGift) {
      sections.push(`
        <div class="box" style="border-color:#4fd1c5;background:linear-gradient(135deg, rgba(79,209,197,0.16), rgba(15,23,42,0.35));display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:14px;color:#4fd1c5;">İlk 3 Oyunçu Hədiyyə Paketi</strong>
            <span class="tag ok">Özəl OG</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;font-size:12.5px;">
            <div>· <strong class="mono" style="color:var(--accent-green);">+15,000 ₼</strong> Nağd Kassa</div>
            <div>· <strong class="mono" style="color:#ffd04d;">5× RTX 5090 32GB</strong> (100% təzə)</div>
            <div>· <strong>İlk Üçlük OG</strong> Xarakter Skini + <strong>İlk Üçlük Salonu</strong> Dükan Dizaynı</div>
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

    bodyEl.innerHTML =
      sections.length > 0
        ? `<div style="display:flex;flex-direction:column;gap:10px;">${sections.join('')}</div>`
        : `<div class="box" style="text-align:center;color:#9aa7b6;">Gözləyən hədiyyə yoxdur.</div>`;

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
        true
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
  }

  private isFounderUser(): boolean {
    return this.player.name.trim().toLowerCase() === 'fazil';
  }

  private syncServerExclusiveCosmetics(grantedSkins: string[], grantedThemes: string[]): void {
    const cos = this.ensureCosmetics();
    const allowedSkins = new Set(grantedSkins);
    const allowedThemes = new Set(grantedThemes);

    if (this.isFounderUser()) {
      allowedSkins.add('founder_skin');
      allowedThemes.add('founder_hq');
    }

    for (const id of allowedSkins) {
      if (!cos.ownedSkins.includes(id)) cos.ownedSkins.push(id);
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

  private buyShopTheme(themeId: string): void {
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
    if (this.player.cash < theme.price) {
      soundEngine.errorBuzz();
      this.toast('Bu dükan dizaynı üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= theme.price;
    cos.ownedShopThemes.push(theme.id);
    cos.equippedShopTheme = theme.id;
    this.applyEquippedShopTheme();
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true
    );
    soundEngine.cashChime();
    this.toast(`Dükan dizaynı alındı və tətbiq edildi: ${theme.name}`, 'ok');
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
      true
    );
    soundEngine.click();
    this.toast(`Dükan dizaynı dəyişdirildi: ${theme.name}`, 'info');
    this.renderActiveModal();
    this.save(true);
  }

  private buyPlayerSkin(skinId: string): void {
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
    if (this.player.cash < skin.price) {
      soundEngine.errorBuzz();
      this.toast('Bu xarakter dizaynı üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= skin.price;
    cos.ownedSkins.push(skin.id);
    cos.equippedSkin = skin.id;
    this.supabase.broadcastPlayer(
      this.player,
      this.plots.filter((p) => p.isPlayerOwned).length,
      true
    );
    soundEngine.cashChime();
    this.toast(`Xarakter dizaynı alındı və geyinildi: ${skin.name}`, 'ok');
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
      true
    );
    soundEngine.click();
    this.toast(`Xarakter dizaynı dəyişdirildi: ${skin.name}`, 'info');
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
        item.branchPlotId = undefined;
        item.shelfSlotIndex = undefined;
        item.shelfPrice = undefined;
      }
    }
    for (const pc of this.player.assembledPCs) {
      if (pc.branchPlotId === plotId) {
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
    plot.staff = { cashier: false, technician: false, manager: false };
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

  private hireStaff(plotId: number, role: 'cashier' | 'technician' | 'manager'): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot || plot.staff[role]) return;
    const hireCost = role === 'cashier' ? 250 : role === 'technician' ? 400 : 600;
    if (this.player.cash < hireCost) {
      soundEngine.errorBuzz();
      this.toast('İşçi götürmək üçün pul çatmır.', 'danger');
      return;
    }
    this.player.cash -= hireCost;
    plot.staff[role] = true;
    if (!plot.disabledStaff) plot.disabledStaff = {};
    plot.disabledStaff[role] = false;
    this.recordExpense(plotId, hireCost);
    soundEngine.cashChime();
    this.toast(`${plot.branchName} filialına yeni işçi əlavə edildi.`, 'ok');
    this.renderActiveModal();
    this.updateHud();
    this.save(true);
  }

  private fireStaff(plotId: number, role: 'cashier' | 'technician' | 'manager'): void {
    const plot = this.plots.find((p) => p.plotId === plotId && p.isPlayerOwned);
    if (!plot || !plot.staff[role]) return;
    plot.staff[role] = false;
    if (plot.disabledStaff) {
      delete plot.disabledStaff[role];
    }
    soundEngine.click();
    const label = role === 'cashier' ? 'Kassir' : role === 'technician' ? 'Usta' : 'Müdir';
    this.toast(`${plot.branchName}: ${label} işdən çıxarıldı (pul qaytarılmır).`, 'info');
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
        price,
        createdAt: Date.now(),
      });
    }
    soundEngine.click();
    this.toast(`Məhsul vitrinə yerləşdirildi (${price} ₼).`, 'ok');
    this.renderActiveModal();
  }

  private removeFromShelf(uid: string, isPc: boolean): void {
    if (isPc) {
      const pc = this.player.assembledPCs.find((p) => p.uid === uid);
      if (pc) {
        pc.shelfPrice = undefined;
        pc.shelfSlotIndex = undefined;
      }
    } else {
      const item = this.player.inventory.find((i) => i.uid === uid);
      if (item) {
        item.shelfPrice = undefined;
        item.shelfSlotIndex = undefined;
        void this.supabase.markListingSold(item.uid, this.player.id);
      }
    }
    this.renderActiveModal();
  }

  private buyWholesalePart(specId: string, price: number): void {
    if (this.player.cash < price) return;
    this.player.cash -= price;
    this.player.inventory.push(generateNewWholesaleItem(specId, price));
    this.player.stats.partsBought += 1;
    this.recordExpense(this.plots[0].plotId, price);
    soundEngine.cashChime();
    this.toast(`${getSpec(specId).name} alındı (-${price} ₼).`, 'ok');
    this.renderActiveModal();
    this.updateHud();
  }

  private buySupply(kind: 'thermalPaste' | 'capacitors' | 'mosfets', cost: number): void {
    if (this.player.cash < cost) return;
    this.player.cash -= cost;
    this.player.supplies[kind] += kind === 'mosfets' ? 2 : 3;
    soundEngine.cashChime();
    this.toast('Təmir ləvazimatı alındı.', 'ok');
    this.renderActiveModal();
    this.updateHud();
  }

  private buyShadyItem(uid: string, price: number): void {
    const idx = this.shadyInventory.findIndex((i) => i.uid === uid);
    if (idx === -1 || this.player.cash < price) return;
    const item = this.shadyInventory.splice(idx, 1)[0];
    item.costBasis = price;
    item.undocumented = true;
    this.player.cash -= price;
    this.player.inventory.push(item);
    soundEngine.cashChime();
    this.toast('Sənədsiz detal alındı. Yoxlama reydinə diqqət et!', 'info');
    this.renderActiveModal();
    this.updateHud();
  }

  private buyRivalListing(listingId: string): void {
    const idx = this.rivalListings.findIndex((l) => l.id === listingId);
    if (idx === -1) return;
    const lst = this.rivalListings[idx];
    if (this.player.cash < lst.price) {
      soundEngine.errorBuzz();
      return;
    }
    this.rivalListings.splice(idx, 1);
    const bought = { ...lst.item, shelfPrice: undefined, shelfSlotIndex: undefined, costBasis: lst.price };
    this.player.cash -= lst.price;
    this.player.inventory.push(bought);
    soundEngine.cashChime();
    void this.supabase.markListingSold(listingId, this.player.id);
    this.toast(`${lst.ownerName} vitrinindən detal alındı (-${lst.price} ₼).`, 'ok');
    this.renderActiveModal();
    this.updateHud();
  }

  private startDailyAuction(): void {
    this.activeAuction = generateDailyAuctionLot(this.day, this.gameMinutes);
    this.pushTradeMessage(
      {
        id: nextUid('aucsys'),
        senderId: 'system',
        senderName: 'Gömrük',
        text: `Hərrac başladı: ${this.activeAuction.title} (${this.activeAuction.currentBid} ₼).`,
        kind: 'AUCTION',
        timestamp: Date.now(),
      },
      false
    );
    this.toast('Gömrük Meydanında canlı konteyner hərracı açıldı!', 'ok');
    soundEngine.auctionGavel();
  }

  private placeAuctionBid(amount: number): void {
    if (!this.activeAuction || this.activeAuction.status !== 'LIVE') return;
    if (amount <= this.activeAuction.currentBid || this.player.cash < amount) return;
    this.activeAuction.currentBid = amount;
    this.activeAuction.highestBidderId = this.player.id;
    this.activeAuction.highestBidderName = this.player.name;
    this.activeAuction.timeRemainingSec = Math.max(this.activeAuction.timeRemainingSec, 22);
    soundEngine.auctionBid();
    void this.supabase.publishAuctionBid(this.activeAuction, amount, this.player);
    this.renderActiveModal();
  }

  private finalizeAuction(): void {
    if (!this.activeAuction) return;
    this.activeAuction.status = 'SOLD';
    soundEngine.auctionGavel();
    if (this.activeAuction.highestBidderId === this.player.id) {
      const paid = this.activeAuction.currentBid;
      this.player.cash = Math.max(0, this.player.cash - paid);
      this.player.stats.auctionsWon += 1;
      for (const it of this.activeAuction.items) {
        it.costBasis = Math.round(paid / this.activeAuction.items.length);
        this.player.inventory.push(it);
      }
      this.toast(`Təbriklər! Gömrük paletini ${paid} ₼-yə qazandın (${this.activeAuction.items.length} detal)!`, 'ok');
    } else {
      this.toast(`Hərracı ${this.activeAuction.highestBidderName} qazandı.`, 'info');
    }
    this.updateHud();
    if (this.activeModal === 'AUCTION') this.renderActiveModal();
  }

  private trySellRandomShelfItemToCustomer(plotId: number, _cust?: CustomerNPC): boolean {
    const plot = this.plots.find((p) => p.plotId === plotId);
    const managerMult = plot && this.isStaffActive(plot, 'manager') ? 1.15 : 1;
    const item = this.player.inventory.find((i) => i.branchPlotId === plotId && i.shelfPrice);
    if (item) {
      const price = Math.round((item.shelfPrice ?? 100) * managerMult);
      this.player.cash += price;
      this.player.stats.partsSold += 1;
      this.player.inventory = this.player.inventory.filter((i) => i.uid !== item.uid);
      this.recordRevenue(plotId, price);
      soundEngine.cashChime();
      this.toast(`Vitrin satışı: ${getSpec(item.specId).name} (+${price} ₼).`, 'ok');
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
      const price = Math.round((pc.shelfPrice ?? 700) * managerMult);
      this.player.cash += price;
      this.player.stats.partsSold += 1;
      this.player.assembledPCs = this.player.assembledPCs.filter((p) => p.uid !== pc.uid);
      this.recordRevenue(plotId, price);
      soundEngine.cashChime();
      this.toast(`Hazır PC satıldı: ${pc.name} (+${price} ₼).`, 'ok');
      this.updateHud();
      return true;
    }
    return false;
  }

  private runAutomatedShelfSales(): void {
    for (const p of this.plots) {
      if (!this.isStaffActive(p, 'cashier')) continue;
      // Kassada gözləyən BUY_SHELF müştərisinə dərhal xidmət et
      const buyer = this.customers.find(
        (c) => c.targetPlotId === p.plotId && c.state === 'WAITING_COUNTER' && c.intent === 'BUY_SHELF'
      );
      if (buyer && this.trySellRandomShelfItemToCustomer(p.plotId, buyer)) {
        this.sendCustomerAway(buyer);
        continue;
      }
      if (Math.random() < 0.45 * p.trafficMultiplier) {
        this.trySellRandomShelfItemToCustomer(p.plotId);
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
        this.toast(`${p.branchName} ustası ${repairCust.name} təmirini bitirdi (+${pay} ₼).`, 'ok');
        this.sendCustomerAway(repairCust);
        this.updateHud();
        continue;
      }

      // 2) Anbardakı (vitrində olmayan) yoxlanılmamış və ya sadə nasaz detalları avto yoxla / təmir et
      const candidate = this.player.inventory.find(
        (i) =>
          !i.shelfPrice &&
          (!i.isTested ||
            i.fault === 'DRY_PASTE' ||
            i.fault === 'CORRUPT_BIOS' ||
            i.fault === 'BLOWN_CAPACITOR')
      );
      if (!candidate) continue;

      candidate.isTested = true;
      candidate.dieInspected = true;
      candidate.railsProbed = true;
      if (candidate.fault === 'FAKE_SILICON_DIE') {
        this.player.stats.fakesCaught += 1;
        this.toast(`Usta saxta çip aşkar etdi: ${getSpec(candidate.specId).name}!`, 'danger');
      } else if (
        candidate.fault === 'DRY_PASTE' ||
        candidate.fault === 'CORRUPT_BIOS' ||
        candidate.fault === 'BLOWN_CAPACITOR'
      ) {
        if (candidate.fault === 'DRY_PASTE' && this.player.supplies.thermalPaste > 0) {
          this.player.supplies.thermalPaste -= 1;
        } else if (candidate.fault === 'BLOWN_CAPACITOR' && this.player.supplies.capacitors > 0) {
          this.player.supplies.capacitors -= 1;
        }
        candidate.fault = 'NONE';
        candidate.condition = Math.max(candidate.condition, 92);
        this.player.stats.repairedCount += 1;
        p.ledger.repairsCount += 1;
        this.toast(`Usta detalı təmir etdi: ${getSpec(candidate.specId).name} (92%).`, 'ok');
      } else {
        this.player.stats.inspectedCount += 1;
      }
      this.updateHud();
      break;
    }
  }

  private checkInspectionRaid(): void {
    const risky = this.player.inventory.filter((i) => i.undocumented && i.shelfPrice);
    if (risky.length === 0) return;
    const hasActiveManager = this.plots.some((p) => this.isStaffActive(p, 'manager'));
    const fine = Math.round(risky.length * 260 * (hasActiveManager ? 0.5 : 1));
    this.player.inventory = this.player.inventory.filter((i) => !(i.undocumented && i.shelfPrice));
    this.player.cash = Math.max(0, this.player.cash - fine);
    this.player.reputation = Math.max(0, this.player.reputation - (hasActiveManager ? 5 : 10));
    this.player.stats.raidsFined += 1;
    soundEngine.raidAlert();
    this.toast(
      `Yoxlama reydi! ${risky.length} sənədsiz detal müsadirə olundu. Cərimə: -${fine} ₼${hasActiveManager ? ' (Müdir 50% azaltdı)' : ''}!`,
      'danger'
    );
    this.updateHud();
  }

  private advanceDay(): void {
    this.day += 1;
    this.gameMinutes = 510; // 08:30
    this.raidCheckedToday = false;
    this.auctionStartedToday = false;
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
      let cost = p.rentPerDay;
      if (this.isStaffActive(p, 'cashier')) cost += 80;
      if (this.isStaffActive(p, 'technician')) cost += 110;
      if (this.isStaffActive(p, 'manager')) cost += 150;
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
    this.toast(`Gün ${this.day} başladı. İcarə və maaş xərci: -${totalCost} ₼.`, 'info');
    this.updateHud();
    this.save();
  }

  private sendCustomerAway(c: CustomerNPC): void {
    const plot = this.plots.find((p) => p.plotId === c.targetPlotId) ?? this.plots[0];
    const door = getDoorEntryPixel(plot);
    c.state = 'LEAVING';
    c.waypoints = [door, { x: door.x + 280, y: door.y }];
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
    if (!m[0].done && this.player.stats.inspectedCount > 0) {
      m[0].done = true;
      changed = true;
    }
    if (!m[1].done && this.player.stats.repairedCount > 0) {
      m[1].done = true;
      changed = true;
    }
    if (!m[2].done && this.player.stats.pcsBuilt > 0) {
      m[2].done = true;
      changed = true;
    }
    if (!m[3].done && this.plots.filter((p) => p.isPlayerOwned).length >= 2) {
      m[3].done = true;
      changed = true;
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
    const wrap = document.getElementById('toast-container');
    if (!wrap) return;
    const preview = msg.text.length > 68 ? `${msg.text.slice(0, 68)}...` : msg.text;
    const div = document.createElement('div');
    div.className = 'toast chat-notify';
    div.innerHTML = `<span class="chat-notify-tag">ÇAT</span> <strong>${this.escapeChatText(msg.senderName)}:</strong> ${this.escapeChatText(preview)}`;
    div.title = 'Çatı açmaq üçün kliklə';
    div.addEventListener('click', () => {
      this.openChatDrawer();
      div.remove();
    });
    wrap.appendChild(div);
    setTimeout(() => div.remove(), 5200);
  }

  private pushTradeMessage(msg: TradeMessage, publish: boolean, isHistory = false): void {
    if (this.isBotChatMessage(msg)) return;
    if (this.tradeMessages.some((m) => m.id === msg.id)) return;
    this.tradeMessages.push(msg);
    if (this.tradeMessages.length > 60) this.tradeMessages.shift();
    if (publish) void this.supabase.publishTradeMessage(msg);
    this.renderChat();

    if (msg.id.startsWith('tx-')) {
      const m = msg.text.match(/^💸\s+(.+?)\s+→\s+(.+?):\s+(\d+)\s+₼\s+köçürdü$/);
      if (m) {
        this.handleIncomingMoneyTransfer({
          id: msg.id,
          fromId: msg.senderId,
          fromName: m[1],
          toUsername: m[2],
          amount: Number(m[3]),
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
    log.innerHTML = visible
      .map(
        (m) =>
          `<div class="chat-line ${m.kind === 'AUCTION' ? 'auction' : m.kind === 'SYSTEM' ? 'system' : ''}">
            <span class="sender">${this.escapeChatText(m.senderName)}:</span> ${this.escapeChatText(m.text)}
          </div>`
      )
      .join('');
    log.scrollTop = log.scrollHeight;
  }

  private renderMissions(): void {
    const box = document.getElementById('hud-objective');
    const txt = document.getElementById('objective-text');
    const prog = document.getElementById('mission-progress');
    if (!box || !txt || !prog) return;

    const shortTitles: Record<string, string> = {
      m1: 'Müştərinin kartını yoxla [E]',
      m2: 'Xarab RTX 2060 təmir et',
      m3: 'İlk kompüteri yığ [B]',
      m4: '2-ci filialı aç [I]',
    };
    const next = this.player.missions.find((m) => !m.done);
    const done = this.player.missions.filter((m) => m.done).length;
    if (!next) {
      box.classList.add('done');
      return;
    }
    box.classList.remove('done');
    txt.textContent = shortTitles[next.id] ?? next.title;
    prog.textContent = `${done}/${this.player.missions.length}`;
  }

  private updateInteractPrompt(): void {
    const box = document.getElementById('hud-interact');
    const lbl = document.getElementById('interact-label');
    const sub = document.getElementById('interact-sub');
    if (!box || !lbl || !sub) return;
    if (this.interactTarget && this.activeModal === 'NONE' && !this.guideActive) {
      box.classList.add('visible');
      lbl.textContent = this.interactTarget.label;
      sub.textContent = this.interactTarget.subLabel;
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
    el.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private toast(text: string, tone: 'info' | 'ok' | 'danger' = 'info'): void {
    const wrap = document.getElementById('toast-container');
    if (!wrap) return;
    const div = document.createElement('div');
    div.className = `toast ${tone}`;
    div.textContent = text;
    wrap.appendChild(div);
    setTimeout(() => div.remove(), 4200);
  }

  private render(): void {
    const activeGuideStep = this.guideActive ? this.guideSteps[this.guideStepIndex] : null;
    const state = {
      map: this.map,
      plots: this.plots,
      player: this.player,
      customers: this.customers,
      remotePlayers: [...this.botRivals, ...this.remoteOnlinePlayers],
      rivalListings: this.rivalListings,
      activeAuction: this.activeAuction,
      gameMinutes: this.gameMinutes,
      interactTarget: this.guideActive ? null : this.interactTarget,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      timeSec: this.timeSec,
      shadyActive: this.isShadyActive(),
      guideSpotlight: activeGuideStep
        ? {
            x: activeGuideStep.focusX,
            y: activeGuideStep.focusY,
            w: activeGuideStep.boxW,
            h: activeGuideStep.boxH,
          }
        : null,
      activeWaypoint: this.guideActive ? null : this.activeWaypoint,
    };
    this.renderer.render(this.ctx, this.viewW, this.viewH, this.dpr, state);
    this.renderer.renderMinimap(
      this.minimapCtx,
      172,
      128,
      this.dpr,
      state
    );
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
