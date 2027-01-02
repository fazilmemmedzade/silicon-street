import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { MAX_BRANCHES_PER_ACCOUNT, TOTAL_PLOTS_COUNT } from '../data/neighborhoodMap';
import { getPlayerSkin, isWinterGiftActive } from '../data/cosmeticsCatalog';
import {
  censorProfanity,
  censorProfanityHtml,
  containsProfanity,
} from '../systems/ProfanityFilter';
import {
  AssembledPC,
  DirectMessageEntry,
  FriendEntry,
  FriendListState,
  FriendRequestEntry,
  GameIdeaEntry,
  GameSnapshot,
  HardwareItem,
  LeaderboardEntry,
  MoneyTransferPayload,
  NetworkStatus,
  PlayerState,
  PublicListing,
  RemotePlayerState,
  SeasonResetReward,
  ShopPlot,
  TradeMessage,
} from '../types/models';

const CONFIG_KEY = 'silicon_street_supabase_cfg_v1';
const SESSION_TOKEN_KEY = 'silicon_street_auth_token_v1';
const LOCAL_ACCOUNTS_KEY = 'silicon_street_local_accounts_v1';
const LOCAL_PENDING_TRANSFERS_KEY = 'silicon_street_local_pending_transfers_v1';

interface StoredConfig {
  url: string;
  anonKey: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  accountId?: string;
  username?: string;
  sessionToken?: string;
  starterPlotId?: number;
  ownedPlots?: number[];
  saveJson?: GameSnapshot | null;
  grantedSkins?: string[];
  grantedShopThemes?: string[];
  ogGiftPending?: boolean;
  winterGiftPending?: boolean;
}

export interface FounderAccountRow {
  id: string;
  username: string;
  grantedSkins: string[];
  grantedShopThemes: string[];
}

export interface PersistedBranchRow {
  plot_id: number;
  owner_id: string;
  owner_name: string;
  branch_name: string;
  rent_per_day: number;
  floors?: number;
}

export interface SupabaseCallbacks {
  onRemotePlayersChange: (players: RemotePlayerState[]) => void;
  onTradeMessage: (msg: TradeMessage, isHistory?: boolean) => void;
  onPlotClaimed: (plotId: number, ownerId: string, ownerName: string, branchName: string, floors?: number) => void;
  onPlotFloorsChanged?: (plotId: number, floors: number) => void;
  onPlotReleased: (plotId: number) => void;
  onGithubSkinChanged?: (targetUsername: string, granted: boolean) => void;
  onIdeaSkinChanged?: (targetUsername: string, granted: boolean) => void;
  onIdeaSubmitted?: (ev: { username: string; title: string }) => void;
  onFriendEvent?: (ev: { kind: 'REQUEST' | 'ACCEPT' | 'REMOVE'; targetAccountId: string; fromUsername: string }) => void;
  onDirectMessage?: (msg: DirectMessageEntry) => void;
  onListingAdded: (listing: PublicListing) => void;
  onListingRemoved: (listingId: string, ownerId?: string, buyerId?: string) => void;
  onListingsSynced?: (listings: PublicListing[]) => void;
  onPlayerRenamed?: (ev: { accountId: string; oldUsername: string; newUsername: string }) => void;
  onStaleSave?: () => void;
  onMoneyTransfer?: (transfer: MoneyTransferPayload) => void;
  onStatusChange: (status: NetworkStatus) => void;
}

function readEnvCredentials(): StoredConfig {
  const envUrl = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? '';
  const envKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
  if (envUrl.trim() && envKey.trim()) {
    return { url: envUrl.trim(), anonKey: envKey.trim() };
  }
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredConfig;
      if (parsed.url && parsed.anonKey) return parsed;
    }
  } catch {
    // ignore
  }
  return { url: '', anonKey: '' };
}

interface LocalAccountRecord {
  id: string;
  username: string;
  password: string;
  starterPlotId: number;
  ownedPlots: number[];
  saveJson: GameSnapshot | null;
}

function readLocalAccounts(): LocalAccountRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as LocalAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAccounts(list: LocalAccountRecord[]): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export class SupabaseService {
  private client: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private remoteMap = new Map<string, RemotePlayerState>();
  private lastBroadcastAt = 0;
  private lastCloudSaveAt = 0;
  private cloudSaveRev = 0;
  private staleSaveBlocked = false;
  private serverClockOffsetMs = 0;
  private sessionToken: string | null = null;
  private callbacks: SupabaseCallbacks;
  private status: NetworkStatus = {
    mode: 'HYBRID_LOCAL',
    connected: false,
    label: 'Yerli Məhəllə',
    url: '',
    onlinePlayers: 1,
    lastSyncAt: null,
  };

  constructor(callbacks: SupabaseCallbacks) {
    this.callbacks = callbacks;
    try {
      this.sessionToken = localStorage.getItem(SESSION_TOKEN_KEY);
    } catch {
      this.sessionToken = null;
    }
    this.ensureClient();
    void this.syncServerClock();
  }

  public async syncServerClock(): Promise<number> {
    const client = this.ensureClient();
    if (!client) return this.serverClockOffsetMs;
    try {
      const t0 = Date.now();
      const { data, error } = await client.rpc('get_server_time');
      const t1 = Date.now();
      if (!error && data !== null && data !== undefined) {
        const serverMs = Number(data);
        if (Number.isFinite(serverMs) && serverMs > 1_600_000_000_000) {
          this.serverClockOffsetMs = serverMs - Math.round((t0 + t1) / 2);
        }
      }
    } catch {
      // ignore transient clock sync failure
    }
    return this.serverClockOffsetMs;
  }

  public getAuthoritativeNowMs(): number {
    return Date.now() + this.serverClockOffsetMs;
  }

  private parseListingRow(row: {
    id: string;
    plot_id: number;
    owner_id: string;
    owner_name: string;
    item_json: Record<string, unknown> | null;
    price: number;
    created_at: string;
  }): PublicListing | null {
    const raw = row.item_json;
    if (!raw || typeof raw !== 'object') return null;
    const isPc = raw.__kind === 'PC' || Boolean(raw.parts);
    const slotIdx = typeof raw.shelfSlotIndex === 'number' ? raw.shelfSlotIndex : undefined;
    if (isPc) {
      const { __kind: _k, ...pcRest } = raw;
      return {
        id: row.id,
        plotId: row.plot_id,
        ownerId: row.owner_id,
        ownerName: row.owner_name,
        assembledPc: pcRest as unknown as AssembledPC,
        shelfSlotIndex: slotIdx,
        price: row.price,
        createdAt: new Date(row.created_at).getTime() || Date.now(),
      };
    }
    return {
      id: row.id,
      plotId: row.plot_id,
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      item: raw as unknown as HardwareItem,
      shelfSlotIndex: slotIdx,
      price: row.price,
      createdAt: new Date(row.created_at).getTime() || Date.now(),
    };
  }

  private ensureClient(): SupabaseClient | null {
    if (this.client) return this.client;
    const cfg = readEnvCredentials();
    if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://')) {
      return null;
    }
    try {
      this.client = createClient(cfg.url, cfg.anonKey, {
        realtime: { params: { eventsPerSecond: 10 } },
      });
      return this.client;
    } catch {
      return null;
    }
  }

  public isCloudConfigured(): boolean {
    return this.ensureClient() !== null;
  }

  public getStatus(): NetworkStatus {
    return { ...this.status };
  }

  public getSavedConfig(): StoredConfig {
    return readEnvCredentials();
  }

  public getSessionToken(): string | null {
    return this.sessionToken;
  }

  private setSessionToken(token: string | null): void {
    this.sessionToken = token;
    try {
      if (token) localStorage.setItem(SESSION_TOKEN_KEY, token);
      else localStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // ignore
    }
  }

  // --- Authentication & Server-Authoritative Plot Allocation ---

  public async registerAccount(username: string, password: string): Promise<AuthResult> {
    const clean = username.trim();
    if (clean.length < 3 || clean.length > 18) {
      return { ok: false, error: 'İstifadəçi adı 3 ilə 18 simvol arası olmalıdır.' };
    }
    if (containsProfanity(clean)) {
      return { ok: false, error: 'İstifadəçi adında qadağan olunmuş 18+ söz ola bilməz.' };
    }
    if (password.length < 4) {
      return { ok: false, error: 'Şifrə ən azı 4 simvol olmalıdır.' };
    }

    const client = this.ensureClient();
    if (client) {
      const { data, error } = await client.rpc('register_account', {
        p_username: clean,
        p_password: password,
      });
      if (error) {
        return { ok: false, error: 'Server xətası: ' + error.message };
      }
      const res = data as Record<string, unknown> | null;
      if (!res || !res.ok) {
        return { ok: false, error: String(res?.error ?? 'Qeydiyyat alınmadı.') };
      }
      const token = String(res.session_token ?? '');
      this.setSessionToken(token);
      return {
        ok: true,
        accountId: String(res.account_id),
        username: String(res.username),
        sessionToken: token,
        starterPlotId: Number(res.starter_plot_id ?? 1),
        ownedPlots: Array.isArray(res.owned_plots) ? (res.owned_plots as number[]) : [Number(res.starter_plot_id ?? 1)],
        saveJson: (res.save_json as GameSnapshot | null) ?? null,
        grantedSkins: Array.isArray(res.granted_skins) ? (res.granted_skins as string[]) : [],
        grantedShopThemes: Array.isArray(res.granted_shop_themes) ? (res.granted_shop_themes as string[]) : [],
        ogGiftPending: Boolean(res.og_gift_pending),
        winterGiftPending: Boolean(res.winter_gift_pending),
      };
    }

    // Offline fallback auth
    const list = readLocalAccounts();
    if (list.some((a) => a.username.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: 'Bu istifadəçi adı artıq tutulub.' };
    }
    const priority = Array.from({ length: TOTAL_PLOTS_COUNT }, (_, i) => i + 1);
    const taken = new Set(list.flatMap((a) => a.ownedPlots));
    const starterPlotId = priority.find((p) => !taken.has(p));
    if (!starterPlotId) {
      return { ok: false, error: 'Məhəllədə boş obyekt qalmayıb.' };
    }
    const rec: LocalAccountRecord = {
      id: `local-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      username: clean,
      password,
      starterPlotId,
      ownedPlots: [starterPlotId],
      saveJson: null,
    };
    list.push(rec);
    writeLocalAccounts(list);
    this.setSessionToken(`local:${rec.id}`);
    return {
      ok: true,
      accountId: rec.id,
      username: rec.username,
      sessionToken: `local:${rec.id}`,
      starterPlotId: rec.starterPlotId,
      ownedPlots: [...rec.ownedPlots],
      saveJson: null,
      winterGiftPending: isWinterGiftActive(),
    };
  }

  public async loginAccount(username: string, password: string): Promise<AuthResult> {
    const clean = username.trim();
    if (!clean || !password) {
      return { ok: false, error: 'İstifadəçi adı və şifrəni daxil et.' };
    }

    const client = this.ensureClient();
    if (client) {
      const { data, error } = await client.rpc('login_account', {
        p_username: clean,
        p_password: password,
      });
      if (error) {
        return { ok: false, error: 'Server xətası: ' + error.message };
      }
      const res = data as Record<string, unknown> | null;
      if (!res || !res.ok) {
        return { ok: false, error: String(res?.error ?? 'İstifadəçi adı və ya şifrə yanlışdır.') };
      }
      const token = String(res.session_token ?? '');
      this.setSessionToken(token);
      return {
        ok: true,
        accountId: String(res.account_id),
        username: String(res.username),
        sessionToken: token,
        starterPlotId: Number(res.starter_plot_id ?? 1),
        ownedPlots: Array.isArray(res.owned_plots) ? (res.owned_plots as number[]) : [],
        saveJson: (res.save_json as GameSnapshot | null) ?? null,
        grantedSkins: Array.isArray(res.granted_skins) ? (res.granted_skins as string[]) : [],
        grantedShopThemes: Array.isArray(res.granted_shop_themes) ? (res.granted_shop_themes as string[]) : [],
        ogGiftPending: Boolean(res.og_gift_pending),
        winterGiftPending: Boolean(res.winter_gift_pending),
      };
    }

    const list = readLocalAccounts();
    const acc = list.find(
      (a) => a.username.toLowerCase() === clean.toLowerCase() && a.password === password
    );
    if (!acc) {
      return { ok: false, error: 'İstifadəçi adı və ya şifrə yanlışdır.' };
    }
    this.setSessionToken(`local:${acc.id}`);
    return {
      ok: true,
      accountId: acc.id,
      username: acc.username,
      sessionToken: `local:${acc.id}`,
      starterPlotId: acc.starterPlotId,
      ownedPlots: [...acc.ownedPlots],
      saveJson: acc.saveJson,
      winterGiftPending: isWinterGiftActive() && !localStorage.getItem(`silicon_street_winter_claimed_${acc.id}`),
    };
  }

  public async resumeSession(): Promise<AuthResult> {
    const token = this.sessionToken;
    if (!token) return { ok: false };

    const client = this.ensureClient();
    if (client && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('resume_session', { p_token: token });
      if (error || !data || !(data as Record<string, unknown>).ok) {
        this.setSessionToken(null);
        return { ok: false };
      }
      const res = data as Record<string, unknown>;
      return {
        ok: true,
        accountId: String(res.account_id),
        username: String(res.username),
        sessionToken: token,
        starterPlotId: Number(res.starter_plot_id ?? 1),
        ownedPlots: Array.isArray(res.owned_plots) ? (res.owned_plots as number[]) : [],
        saveJson: (res.save_json as GameSnapshot | null) ?? null,
        grantedSkins: Array.isArray(res.granted_skins) ? (res.granted_skins as string[]) : [],
        grantedShopThemes: Array.isArray(res.granted_shop_themes) ? (res.granted_shop_themes as string[]) : [],
        ogGiftPending: Boolean(res.og_gift_pending),
        winterGiftPending: Boolean(res.winter_gift_pending),
      };
    }

    if (token.startsWith('local:')) {
      const id = token.slice(6);
      const acc = readLocalAccounts().find((a) => a.id === id);
      if (!acc) {
        this.setSessionToken(null);
        return { ok: false };
      }
      return {
        ok: true,
        accountId: acc.id,
        username: acc.username,
        sessionToken: token,
        starterPlotId: acc.starterPlotId,
        ownedPlots: [...acc.ownedPlots],
        saveJson: acc.saveJson,
        winterGiftPending: isWinterGiftActive() && !localStorage.getItem(`silicon_street_winter_claimed_${acc.id}`),
      };
    }
    return { ok: false };
  }

  public async logout(): Promise<void> {
    const token = this.sessionToken;
    this.setSessionToken(null);
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      await client.rpc('logout_session', { p_token: token }).then(() => undefined, () => undefined);
    }
    await this.disconnect();
  }

  public async fetchAllBranches(): Promise<PersistedBranchRow[]> {
    const client = this.ensureClient();
    if (client) {
      const { data } = await client.from('branches').select('*');
      if (Array.isArray(data)) return data as PersistedBranchRow[];
      return [];
    }
    const list = readLocalAccounts();
    const out: PersistedBranchRow[] = [];
    for (const acc of list) {
      for (const pid of acc.ownedPlots) {
        out.push({
          plot_id: pid,
          owner_id: acc.id,
          owner_name: acc.username,
          branch_name: `${acc.username} #${acc.ownedPlots.indexOf(pid) + 1}`,
          rent_per_day: 90,
        });
      }
    }
    return out;
  }

  public async checkSeasonReward(): Promise<{
    ok: boolean;
    seasonId?: number;
    bestScore?: number;
    pendingReward?: SeasonResetReward | null;
  }> {
    const client = this.ensureClient();
    if (!client || !this.sessionToken) return { ok: false };
    try {
      const { data, error } = await client.rpc('check_season_reward_auth', {
        p_token: this.sessionToken,
      });
      if (error || !data) return { ok: false };
      const res = data as Record<string, unknown>;
      if (!res.ok) return { ok: false };
      const raw = res.pending_reward as Record<string, unknown> | null | undefined;
      const pendingReward: SeasonResetReward | null =
        raw && typeof raw === 'object'
          ? {
              seasonId: Number(raw.seasonId ?? 1),
              endedSeasonId: Number(raw.endedSeasonId ?? 1),
              oldScore: Number(raw.oldScore ?? 0),
              newScore: Number(raw.newScore ?? 0),
              pointsCut: Number(raw.pointsCut ?? 0),
              cashReward: Number(raw.cashReward ?? 0),
            }
          : null;
      return {
        ok: true,
        seasonId: Number(res.season_id ?? 1),
        bestScore: Number(res.best_score ?? 0),
        pendingReward,
      };
    } catch {
      return { ok: false };
    }
  }

  public async claimSeasonReward(): Promise<{
    ok: boolean;
    claimed: boolean;
    reward?: SeasonResetReward | null;
    error?: string;
  }> {
    const client = this.ensureClient();
    if (!client || !this.sessionToken) {
      return { ok: false, claimed: false, error: 'Giriş tələb olunur.' };
    }
    try {
      const { data, error } = await client.rpc('claim_season_reward_auth', {
        p_token: this.sessionToken,
      });
      if (error || !data) {
        return { ok: false, claimed: false, error: error?.message ?? 'Xəta baş verdi.' };
      }
      const res = data as Record<string, unknown>;
      const raw = res.reward as Record<string, unknown> | null | undefined;
      const reward: SeasonResetReward | null =
        raw && typeof raw === 'object'
          ? {
              seasonId: Number(raw.seasonId ?? 1),
              endedSeasonId: Number(raw.endedSeasonId ?? 1),
              oldScore: Number(raw.oldScore ?? 0),
              newScore: Number(raw.newScore ?? 0),
              pointsCut: Number(raw.pointsCut ?? 0),
              cashReward: Number(raw.cashReward ?? 0),
            }
          : null;
      return {
        ok: Boolean(res.ok),
        claimed: Boolean(res.claimed),
        reward,
        error: res.error ? String(res.error) : undefined,
      };
    } catch {
      return { ok: false, claimed: false, error: 'Şəbəkə xətası.' };
    }
  }

  public async fetchLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const client = this.ensureClient();
    if (client) {
      const { data, error } = await client.rpc('get_leaderboard', { p_limit: limit });
      if (error || !Array.isArray(data)) return [];
      return (data as Array<Record<string, unknown>>).map((row) => ({
        accountId: row.account_id ? String(row.account_id) : undefined,
        username: String(row.username ?? ''),
        skinId: row.skin_id ? String(row.skin_id) : 'classic',
        score: Number(row.score ?? 0),
        cash: Number(row.cash ?? 0),
        reputation: Number(row.reputation ?? 0),
        branchesCount: Number(row.branches_count ?? 0),
        pcsBuilt: Number(row.pcs_built ?? 0),
        repairedCount: Number(row.repaired_count ?? 0),
        fakesCaught: Number(row.fakes_caught ?? 0),
        inspectedCount: Number(row.inspected_count ?? 0),
        partsSold: Number(row.parts_sold ?? 0),
        auctionsWon: Number(row.auctions_won ?? 0),
        day: Number(row.day ?? 1),
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      }));
    }

    const list = readLocalAccounts();
    return list
      .map((acc) => {
        const snap = acc.saveJson;
        const cash = Math.max(0, snap?.player.cash ?? 0);
        const reputation = Math.max(0, snap?.player.reputation ?? 50);
        const branchesCount = Math.max(0, acc.ownedPlots.length);
        const pcsBuilt = Math.max(0, snap?.player.stats.pcsBuilt ?? 0);
        const repairedCount = Math.max(0, snap?.player.stats.repairedCount ?? 0);
        const fakesCaught = Math.max(0, snap?.player.stats.fakesCaught ?? 0);
        const inspectedCount = Math.max(0, snap?.player.stats.inspectedCount ?? 0);
        const partsSold = Math.max(0, snap?.player.stats.partsSold ?? 0);
        const auctionsWon = Math.max(0, snap?.player.stats.auctionsWon ?? 0);
        // Strictly monotonic score: spending cash or losing reputation never reduces leaderboard points.
        const score =
          branchesCount * 250 +
          pcsBuilt * 90 +
          auctionsWon * 80 +
          fakesCaught * 60 +
          repairedCount * 40 +
          partsSold * 15 +
          inspectedCount * 10;
        return {
          accountId: acc.id,
          username: acc.username,
          skinId: snap?.player.cosmetics?.equippedSkin ?? 'classic',
          score,
          cash,
          reputation,
          branchesCount,
          pcsBuilt,
          repairedCount,
          fakesCaught,
          inspectedCount,
          partsSold,
          auctionsWon,
          day: snap?.day ?? 1,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  public setCloudSaveRev(rev?: number): void {
    this.cloudSaveRev = typeof rev === 'number' && Number.isFinite(rev) && rev >= 0 ? Math.floor(rev) : 0;
    this.staleSaveBlocked = false;
  }

  public async saveCloudState(snapshot: GameSnapshot, force = false): Promise<void> {
    const token = this.sessionToken;
    if (!token || this.staleSaveBlocked) return;
    const now = Date.now();
    if (!force && now - this.lastCloudSaveAt < 7000) return;
    this.lastCloudSaveAt = now;

    const payload: GameSnapshot = {
      ...snapshot,
      _rev: this.cloudSaveRev,
    };

    const client = this.ensureClient();
    if (client && !token.startsWith('local:')) {
      try {
        const { data, error } = await client.rpc('save_account_state', {
          p_token: token,
          p_save_json: payload,
        });
        if (!error) {
          if (data === true) {
            this.cloudSaveRev += 1;
          } else if (data === false) {
            this.staleSaveBlocked = true;
            this.callbacks.onStaleSave?.();
          }
        }
      } catch {
        // ignore transient network failure
      }
      return;
    }

    if (token.startsWith('local:')) {
      const id = token.slice(6);
      const list = readLocalAccounts();
      const acc = list.find((a) => a.id === id);
      if (acc) {
        acc.saveJson = payload;
        writeLocalAccounts(list);
      }
    }
  }

  public async claimPlotAuthenticated(
    plot: ShopPlot,
    branchName: string,
    player: PlayerState
  ): Promise<{ ok: boolean; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client) {
      if (!token || token.startsWith('local:')) {
        return { ok: false, error: 'Online obyekt açmaq üçün hesabla daxil ol.' };
      }
      const { data, error } = await client.rpc('claim_plot_auth', {
        p_token: token,
        p_plot_id: plot.plotId,
        p_branch_name: branchName,
        p_rent_per_day: plot.rentPerDay,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) {
        return { ok: false, error: res?.error ?? 'Bu obyekt artıq başqa oyunçuya aiddir.' };
      }
      if (this.channel && this.status.connected) {
        void this.channel.send({
          type: 'broadcast',
          event: 'plot_claim',
          payload: {
            plotId: plot.plotId,
            ownerId: player.id,
            ownerName: player.name,
            branchName,
            floors: Math.max(1, Math.min(3, Math.floor(plot.floors ?? 1))),
          },
        });
      }
      return { ok: true };
    }

    // Local multi-account fallback
    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      const list = readLocalAccounts();
      const conflict = list.find((a) => a.id !== id && a.ownedPlots.includes(plot.plotId));
      if (conflict) {
        return { ok: false, error: `Bu obyekt artıq ${conflict.username} adlı oyunçuya aiddir!` };
      }
      const mine = list.find((a) => a.id === id);
      if (mine && !mine.ownedPlots.includes(plot.plotId)) {
        if (mine.ownedPlots.length >= MAX_BRANCHES_PER_ACCOUNT) {
          return { ok: false, error: `Bir hesabla maksimum ${MAX_BRANCHES_PER_ACCOUNT} filial aça bilərsən!` };
        }
        mine.ownedPlots.push(plot.plotId);
        writeLocalAccounts(list);
      }
    }
    return { ok: true };
  }

  public async releasePlotAuthenticated(plotId: number): Promise<{ ok: boolean; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('release_plot_auth', {
        p_token: token,
        p_plot_id: plotId,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) {
        return { ok: false, error: res?.error ?? 'Filialı bazadan silmək mümkün olmadı.' };
      }
      if (this.channel && this.status.connected) {
        void this.channel.send({
          type: 'broadcast',
          event: 'plot_release',
          payload: { plotId },
        });
      }
      return { ok: true };
    }

    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      const list = readLocalAccounts();
      const mine = list.find((a) => a.id === id);
      if (mine) {
        mine.ownedPlots = mine.ownedPlots.filter((p) => p !== plotId);
        writeLocalAccounts(list);
      }
    }
    return { ok: true };
  }

  public async claimOgGiftAuthenticated(): Promise<{ ok: boolean; claimed: boolean }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('claim_og_gift_auth', { p_token: token });
      if (error) return { ok: false, claimed: false };
      const res = data as { ok?: boolean; claimed?: boolean } | null;
      return { ok: Boolean(res?.ok), claimed: Boolean(res?.claimed) };
    }
    return { ok: true, claimed: false };
  }

  public async claimWinterGiftAuthenticated(): Promise<{ ok: boolean; claimed: boolean }> {
    if (!isWinterGiftActive()) {
      return { ok: false, claimed: false };
    }
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('claim_winter_gift_auth', { p_token: token });
      if (error) return { ok: false, claimed: false };
      const res = data as { ok?: boolean; claimed?: boolean } | null;
      return { ok: Boolean(res?.ok), claimed: Boolean(res?.claimed) };
    }
    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      const key = `silicon_street_winter_claimed_${id}`;
      if (localStorage.getItem(key)) return { ok: true, claimed: false };
      localStorage.setItem(key, '1');
      return { ok: true, claimed: true };
    }
    return { ok: true, claimed: false };
  }

  public async checkUpdateGiftPending(version: string): Promise<boolean> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('check_update_gift_pending_auth', {
        p_token: token,
        p_version: version,
      });
      if (error || !data) return false;
      const res = data as { ok?: boolean; pending?: boolean };
      return Boolean(res.ok && res.pending);
    }
    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      return !localStorage.getItem(`silicon_street_update_claimed_${version}_${id}`);
    }
    return false;
  }

  public async claimUpdateGiftAuthenticated(
    version: string
  ): Promise<{ ok: boolean; claimed: boolean }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('claim_update_gift_auth', {
        p_token: token,
        p_version: version,
      });
      if (error) return { ok: false, claimed: false };
      const res = data as { ok?: boolean; claimed?: boolean } | null;
      return { ok: Boolean(res?.ok), claimed: Boolean(res?.claimed) };
    }
    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      const key = `silicon_street_update_claimed_${version}_${id}`;
      if (localStorage.getItem(key)) return { ok: true, claimed: false };
      localStorage.setItem(key, '1');
      return { ok: true, claimed: true };
    }
    return { ok: true, claimed: false };
  }

  public async changeUsernameAuthenticated(
    newUsername: string,
    accountId: string
  ): Promise<{ ok: boolean; username?: string; oldUsername?: string; error?: string }> {
    const clean = newUsername.trim();
    if (clean.length < 3 || clean.length > 18) {
      return { ok: false, error: 'İstifadəçi adı 3 ilə 18 simvol arası olmalıdır.' };
    }
    if (containsProfanity(clean)) {
      return { ok: false, error: 'İstifadəçi adında qadağan olunmuş söz ola bilməz.' };
    }

    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('change_username_auth', {
        p_token: token,
        p_new_username: clean,
      });
      if (error) return { ok: false, error: error.message };
      const res = data as { ok?: boolean; username?: string; old_username?: string; error?: string } | null;
      if (!res?.ok || !res.username) {
        return { ok: false, error: res?.error ?? 'Ad dəyişdirilə bilmədi.' };
      }
      if (this.channel && this.status.connected) {
        void this.channel.track({ id: accountId, name: res.username, onlineAt: Date.now() });
        void this.channel.send({
          type: 'broadcast',
          event: 'player_rename',
          payload: {
            accountId,
            oldUsername: res.old_username ?? '',
            newUsername: res.username,
          },
        });
      }
      return { ok: true, username: res.username, oldUsername: res.old_username };
    }

    if (token?.startsWith('local:')) {
      const id = token.slice(6);
      const list = readLocalAccounts();
      if (list.some((a) => a.id !== id && a.username.toLowerCase() === clean.toLowerCase())) {
        return { ok: false, error: 'Bu istifadəçi adı artıq tutulub.' };
      }
      const mine = list.find((a) => a.id === id);
      if (!mine) return { ok: false, error: 'Hesab tapılmadı.' };
      const oldUsername = mine.username;
      if (oldUsername === clean) {
        return { ok: false, error: 'Yeni ad köhnə adla eynidir.' };
      }
      mine.username = clean;
      writeLocalAccounts(list);
      return { ok: true, username: clean, oldUsername };
    }

    return { ok: false, error: 'Giriş tələb olunur.' };
  }

  // --- Friends & Private Direct Messages ---

  public async fetchFriendsState(): Promise<{ ok: boolean; state: FriendListState; error?: string }> {
    const empty: FriendListState = { friends: [], incoming: [], outgoing: [] };
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true, state: empty };
    }
    const { data, error } = await client.rpc('friend_list_state', { p_token: token });
    if (error) return { ok: false, state: empty, error: error.message };
    const res = data as {
      ok?: boolean;
      error?: string;
      friends?: Array<Record<string, unknown>>;
      incoming?: Array<Record<string, unknown>>;
      outgoing?: Array<Record<string, unknown>>;
    } | null;
    if (!res?.ok) return { ok: false, state: empty, error: res?.error ?? 'Dost siyahısı yüklənmədi.' };

    const mapReq = (r: Record<string, unknown>): FriendRequestEntry => ({
      requestId: String(r.request_id ?? ''),
      accountId: String(r.account_id ?? ''),
      username: String(r.username ?? ''),
      skinId: String(r.skin_id ?? 'classic'),
      createdAt: String(r.created_at ?? ''),
    });
    const mapFriend = (f: Record<string, unknown>): FriendEntry => ({
      accountId: String(f.account_id ?? ''),
      username: String(f.username ?? ''),
      skinId: String(f.skin_id ?? 'classic'),
      unreadCount: Number(f.unread_count ?? 0),
      lastMessage: f.last_message ? String(f.last_message) : null,
      lastAt: f.last_at ? String(f.last_at) : null,
    });
    return {
      ok: true,
      state: {
        friends: (res.friends ?? []).map(mapFriend),
        incoming: (res.incoming ?? []).map(mapReq),
        outgoing: (res.outgoing ?? []).map(mapReq),
      },
    };
  }

  public async sendFriendRequest(
    targetUsername: string
  ): Promise<{ ok: boolean; status?: string; targetUsername?: string; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Dostluq sistemi online rejim üçündür.' };
    }
    const { data, error } = await client.rpc('friend_send_request', {
      p_token: token,
      p_target_username: targetUsername.trim(),
    });
    if (error) return { ok: false, error: error.message };
    const res = data as {
      ok?: boolean;
      error?: string;
      status?: string;
      target_account_id?: string;
      target_username?: string;
      from_username?: string;
    } | null;
    if (!res?.ok) return { ok: false, error: res?.error ?? 'İstək göndərilmədi.' };

    if (this.channel && this.status.connected && res.target_account_id) {
      void this.channel.send({
        type: 'broadcast',
        event: 'friend_event',
        payload: {
          kind: res.status === 'accepted' ? 'ACCEPT' : 'REQUEST',
          targetAccountId: res.target_account_id,
          fromUsername: res.from_username ?? '',
        },
      });
    }
    return { ok: true, status: res.status, targetUsername: res.target_username };
  }

  public async respondFriendRequest(
    requestId: string,
    accept: boolean
  ): Promise<{ ok: boolean; status?: string; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Online bağlantı tələb olunur.' };
    }
    const { data, error } = await client.rpc('friend_respond_request', {
      p_token: token,
      p_request_id: requestId,
      p_accept: accept,
    });
    if (error) return { ok: false, error: error.message };
    const res = data as {
      ok?: boolean;
      error?: string;
      status?: string;
      other_account_id?: string;
      from_username?: string;
    } | null;
    if (!res?.ok) return { ok: false, error: res?.error ?? 'Əməliyyat alınmadı.' };

    if (this.channel && this.status.connected && res.other_account_id) {
      void this.channel.send({
        type: 'broadcast',
        event: 'friend_event',
        payload: {
          kind: accept ? 'ACCEPT' : 'REMOVE',
          targetAccountId: res.other_account_id,
          fromUsername: res.from_username ?? '',
        },
      });
    }
    return { ok: true, status: res.status };
  }

  public async removeFriend(friendAccountId: string): Promise<{ ok: boolean; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Online bağlantı tələb olunur.' };
    }
    const { data, error } = await client.rpc('friend_remove', {
      p_token: token,
      p_friend_account_id: friendAccountId,
    });
    if (error) return { ok: false, error: error.message };
    const res = data as { ok?: boolean; error?: string } | null;
    if (!res?.ok) return { ok: false, error: res?.error ?? 'Silinmədi.' };

    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'friend_event',
        payload: {
          kind: 'REMOVE',
          targetAccountId: friendAccountId,
          fromUsername: '',
        },
      });
    }
    return { ok: true };
  }

  public async fetchDirectMessages(
    friendAccountId: string,
    limit = 60
  ): Promise<{ ok: boolean; messages: DirectMessageEntry[]; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true, messages: [] };
    }
    const { data, error } = await client.rpc('dm_fetch_messages', {
      p_token: token,
      p_friend_account_id: friendAccountId,
      p_limit: limit,
    });
    if (error) return { ok: false, messages: [], error: error.message };
    const res = data as {
      ok?: boolean;
      error?: string;
      messages?: Array<Record<string, unknown>>;
    } | null;
    if (!res?.ok) return { ok: false, messages: [], error: res?.error ?? 'Mesajlar yüklənmədi.' };
    return {
      ok: true,
      messages: (res.messages ?? []).map((m) => ({
        id: String(m.id ?? ''),
        senderId: String(m.sender_id ?? ''),
        receiverId: String(m.receiver_id ?? ''),
        body: String(m.body ?? ''),
        createdAt: String(m.created_at ?? ''),
      })),
    };
  }

  public async sendDirectMessage(
    friendAccountId: string,
    body: string
  ): Promise<{ ok: boolean; message?: DirectMessageEntry; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Online bağlantı tələb olunur.' };
    }
    const { data, error } = await client.rpc('dm_send_message', {
      p_token: token,
      p_friend_account_id: friendAccountId,
      p_body: censorProfanity(body.trim()),
    });
    if (error) return { ok: false, error: error.message };
    const res = data as {
      ok?: boolean;
      error?: string;
      message?: Record<string, unknown>;
    } | null;
    if (!res?.ok || !res.message) return { ok: false, error: res?.error ?? 'Mesaj göndərilmədi.' };

    const msg: DirectMessageEntry = {
      id: String(res.message.id ?? ''),
      senderId: String(res.message.sender_id ?? ''),
      senderName: res.message.sender_name ? String(res.message.sender_name) : undefined,
      receiverId: String(res.message.receiver_id ?? ''),
      body: String(res.message.body ?? ''),
      createdAt: String(res.message.created_at ?? ''),
    };
    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'dm_event',
        payload: msg,
      });
    }
    return { ok: true, message: msg };
  }

  public async listAccountsForFounder(): Promise<{
    ok: boolean;
    accounts: FounderAccountRow[];
    error?: string;
  }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('founder_list_accounts', { p_token: token });
      if (error) return { ok: false, accounts: [], error: error.message };
      const res = data as {
        ok?: boolean;
        error?: string;
        accounts?: Array<{
          id: string;
          username: string;
          granted_skins?: string[];
          granted_shop_themes?: string[];
        }>;
      } | null;
      if (!res?.ok) {
        return { ok: false, accounts: [], error: res?.error ?? 'İcazə yoxdur.' };
      }
      const rows = (res.accounts ?? []).map((a) => ({
        id: a.id,
        username: a.username,
        grantedSkins: Array.isArray(a.granted_skins) ? a.granted_skins : [],
        grantedShopThemes: Array.isArray(a.granted_shop_themes) ? a.granted_shop_themes : [],
      }));
      return { ok: true, accounts: rows };
    }
    const localRows: FounderAccountRow[] = readLocalAccounts().map((a) => ({
      id: a.id,
      username: a.username,
      grantedSkins: a.saveJson?.player?.cosmetics?.ownedSkins ?? [],
      grantedShopThemes: a.saveJson?.player?.cosmetics?.ownedShopThemes ?? [],
    }));
    return { ok: true, accounts: localRows };
  }

  public async setGithubSkinForUser(
    targetUsername: string,
    grant: boolean
  ): Promise<{ ok: boolean; username?: string; granted?: boolean; error?: string }> {
    const clean = targetUsername.trim();
    if (!clean) return { ok: false, error: 'İstifadəçi adı yaz.' };

    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('founder_set_github_skin', {
        p_token: token,
        p_target_username: clean,
        p_grant: grant,
      });
      if (error) return { ok: false, error: error.message };
      const res = data as { ok?: boolean; username?: string; granted?: boolean; error?: string } | null;
      if (!res?.ok) {
        return { ok: false, error: res?.error ?? 'Əməliyyat alınmadı.' };
      }
      if (this.channel && this.status.connected) {
        void this.channel.send({
          type: 'broadcast',
          event: 'github_skin_grant',
          payload: { username: res.username ?? clean, granted: Boolean(res.granted) },
        });
      }
      return { ok: true, username: res.username ?? clean, granted: Boolean(res.granted) };
    }

    return { ok: false, error: 'Online bağlantı tələb olunur.' };
  }

  public async setIdeaSkinForUser(
    targetUsername: string,
    grant: boolean
  ): Promise<{ ok: boolean; username?: string; granted?: boolean; error?: string }> {
    const clean = targetUsername.trim();
    if (!clean) return { ok: false, error: 'İstifadəçi adı yaz.' };

    const token = this.sessionToken;
    const client = this.ensureClient();
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('founder_set_idea_skin', {
        p_token: token,
        p_target_username: clean,
        p_grant: grant,
      });
      if (error) return { ok: false, error: error.message };
      const res = data as { ok?: boolean; username?: string; granted?: boolean; error?: string } | null;
      if (!res?.ok) {
        return { ok: false, error: res?.error ?? 'Əməliyyat alınmadı.' };
      }
      if (this.channel && this.status.connected) {
        void this.channel.send({
          type: 'broadcast',
          event: 'idea_skin_grant',
          payload: { username: res.username ?? clean, granted: Boolean(res.granted) },
        });
      }
      return { ok: true, username: res.username ?? clean, granted: Boolean(res.granted) };
    }

    return { ok: false, error: 'Online bağlantı tələb olunur.' };
  }

  // --- Player Ideas Submission & Founder Review ---

  public async submitGameIdea(
    title: string,
    bodyHtml: string
  ): Promise<{ ok: boolean; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Fikir göndərmək üçün online bağlantı lazımdır.' };
    }
    const { data, error } = await client.rpc('submit_game_idea', {
      p_token: token,
      p_title: censorProfanity(title),
      p_body_html: censorProfanityHtml(bodyHtml),
    });
    if (error) return { ok: false, error: error.message };
    const res = data as { ok?: boolean; username?: string; title?: string; error?: string } | null;
    if (!res?.ok) return { ok: false, error: res?.error ?? 'Fikir göndərilmədi.' };

    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'idea_submitted',
        payload: { username: res.username ?? '', title: res.title ?? title },
      });
    }
    return { ok: true };
  }

  public async listMyIdeas(): Promise<{ ok: boolean; ideas: GameIdeaEntry[]; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true, ideas: [] };
    }
    const { data, error } = await client.rpc('list_my_ideas', { p_token: token });
    if (error) return { ok: false, ideas: [], error: error.message };
    const res = data as { ok?: boolean; ideas?: Array<Record<string, unknown>>; error?: string } | null;
    if (!res?.ok) return { ok: false, ideas: [], error: res?.error ?? 'Fikirlər yüklənmədi.' };
    return {
      ok: true,
      ideas: (res.ideas ?? []).map((r) => ({
        id: String(r.id ?? ''),
        username: String(r.username ?? ''),
        title: String(r.title ?? ''),
        bodyHtml: String(r.body_html ?? ''),
        status: (r.status as GameIdeaEntry['status']) ?? 'pending',
        createdAt: String(r.created_at ?? ''),
      })),
    };
  }

  public async listIdeasForFounder(): Promise<{ ok: boolean; ideas: GameIdeaEntry[]; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true, ideas: [] };
    }
    const { data, error } = await client.rpc('founder_list_ideas', { p_token: token });
    if (error) return { ok: false, ideas: [], error: error.message };
    const res = data as { ok?: boolean; ideas?: Array<Record<string, unknown>>; error?: string } | null;
    if (!res?.ok) return { ok: false, ideas: [], error: res?.error ?? 'İcazə yoxdur.' };
    return {
      ok: true,
      ideas: (res.ideas ?? []).map((r) => ({
        id: String(r.id ?? ''),
        accountId: r.account_id ? String(r.account_id) : undefined,
        username: String(r.username ?? ''),
        skinId: r.skin_id ? String(r.skin_id) : 'classic',
        hasIdeaSkin: Boolean(r.has_idea_skin),
        title: String(r.title ?? ''),
        bodyHtml: String(r.body_html ?? ''),
        status: (r.status as GameIdeaEntry['status']) ?? 'pending',
        createdAt: String(r.created_at ?? ''),
      })),
    };
  }

  public async reviewIdeaForFounder(
    ideaId: string,
    status: 'pending' | 'approved' | 'rejected'
  ): Promise<{ ok: boolean; error?: string }> {
    const token = this.sessionToken;
    const client = this.ensureClient();
    if (!client || !token || token.startsWith('local:')) {
      return { ok: false, error: 'Online bağlantı tələb olunur.' };
    }
    const { data, error } = await client.rpc('founder_review_idea', {
      p_token: token,
      p_idea_id: ideaId,
      p_status: status,
    });
    if (error) return { ok: false, error: error.message };
    const res = data as { ok?: boolean; error?: string } | null;
    if (!res?.ok) return { ok: false, error: res?.error ?? 'Status dəyişdirilmədi.' };
    return { ok: true };
  }

  public async connectFromSavedOrEnv(localPlayer: PlayerState): Promise<void> {
    const cfg = readEnvCredentials();
    if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://')) {
      this.status = {
        mode: 'HYBRID_LOCAL',
        connected: false,
        label: 'Yerli Məhəllə',
        url: '',
        onlinePlayers: 1,
        lastSyncAt: null,
      };
      this.callbacks.onStatusChange(this.getStatus());
      return;
    }
    await this.connect(cfg.url, cfg.anonKey, localPlayer);
  }

  public async saveAndConnect(url: string, anonKey: string, localPlayer: PlayerState): Promise<void> {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanKey = anonKey.trim();
    if (!cleanUrl || !cleanKey) {
      localStorage.removeItem(CONFIG_KEY);
      await this.disconnect();
      this.status = {
        mode: 'HYBRID_LOCAL',
        connected: false,
        label: 'Yerli Məhəllə',
        url: '',
        onlinePlayers: 1,
        lastSyncAt: null,
      };
      this.callbacks.onStatusChange(this.getStatus());
      return;
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));
    await this.connect(cleanUrl, cleanKey, localPlayer);
  }

  private async disconnect(): Promise<void> {
    if (this.channel && this.client) {
      try {
        await this.client.removeChannel(this.channel);
      } catch {
        // ignore
      }
    }
    this.channel = null;
    this.remoteMap.clear();
    this.callbacks.onRemotePlayersChange([]);
  }

  private async connect(url: string, anonKey: string, localPlayer: PlayerState): Promise<void> {
    await this.disconnect();
    try {
      this.client = createClient(url, anonKey, {
        realtime: { params: { eventsPerSecond: 10 } },
      });

      this.channel = this.client.channel('silicon-street-world', {
        config: { broadcast: { self: false }, presence: { key: localPlayer.id } },
      });

      this.channel
        .on('broadcast', { event: 'player_move' }, ({ payload }) => {
          const rp = payload as RemotePlayerState;
          if (!rp || rp.id === localPlayer.id) return;
          this.remoteMap.set(rp.id, { ...rp, lastSeen: Date.now() });
          this.emitPlayers();
        })
        .on('broadcast', { event: 'trade_msg' }, ({ payload }) => {
          const msg = payload as TradeMessage;
          if (msg) this.callbacks.onTradeMessage(msg, false);
        })
        .on('broadcast', { event: 'plot_claim' }, ({ payload }) => {
          const p = payload as { plotId: number; ownerId: string; ownerName: string; branchName: string; floors?: number };
          if (p) this.callbacks.onPlotClaimed(p.plotId, p.ownerId, p.ownerName, p.branchName, p.floors);
        })
        .on('broadcast', { event: 'plot_floors' }, ({ payload }) => {
          const p = payload as { plotId: number; floors: number };
          if (p?.plotId && typeof p.floors === 'number') {
            this.callbacks.onPlotFloorsChanged?.(p.plotId, p.floors);
          }
        })
        .on('broadcast', { event: 'plot_release' }, ({ payload }) => {
          const p = payload as { plotId: number };
          if (p?.plotId) this.callbacks.onPlotReleased(p.plotId);
        })
        .on('broadcast', { event: 'github_skin_grant' }, ({ payload }) => {
          const p = payload as { username: string; granted: boolean };
          if (p?.username) this.callbacks.onGithubSkinChanged?.(p.username, Boolean(p.granted));
        })
        .on('broadcast', { event: 'idea_skin_grant' }, ({ payload }) => {
          const p = payload as { username: string; granted: boolean };
          if (p?.username) this.callbacks.onIdeaSkinChanged?.(p.username, Boolean(p.granted));
        })
        .on('broadcast', { event: 'idea_submitted' }, ({ payload }) => {
          const p = payload as { username: string; title: string };
          if (p?.title) this.callbacks.onIdeaSubmitted?.(p);
        })
        .on('broadcast', { event: 'friend_event' }, ({ payload }) => {
          const p = payload as { kind: 'REQUEST' | 'ACCEPT' | 'REMOVE'; targetAccountId: string; fromUsername: string };
          if (p?.targetAccountId) this.callbacks.onFriendEvent?.(p);
        })
        .on('broadcast', { event: 'dm_event' }, ({ payload }) => {
          const m = payload as DirectMessageEntry;
          if (m?.senderId && m?.receiverId) this.callbacks.onDirectMessage?.(m);
        })
        .on('broadcast', { event: 'listing_add' }, ({ payload }) => {
          const l = payload as PublicListing;
          if (l) this.callbacks.onListingAdded(l);
        })
        .on('broadcast', { event: 'player_rename' }, ({ payload }) => {
          const p = payload as { accountId: string; oldUsername: string; newUsername: string };
          if (p?.accountId && p?.newUsername) this.callbacks.onPlayerRenamed?.(p);
        })
        .on('broadcast', { event: 'listing_buy' }, ({ payload }) => {
          const p = payload as { listingId: string; ownerId?: string; buyerId?: string };
          if (p?.listingId) this.callbacks.onListingRemoved(p.listingId, p.ownerId, p.buyerId);
        })
        .on('broadcast', { event: 'money_transfer' }, ({ payload }) => {
          const t = payload as MoneyTransferPayload;
          if (t?.id && t.toUsername && t.amount > 0) {
            this.callbacks.onMoneyTransfer?.(t);
          }
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'shop_listings' },
          (change) => {
            if (change.eventType === 'DELETE') {
              const oldRow = change.old as { id?: string; owner_id?: string } | undefined;
              if (oldRow?.id) {
                this.callbacks.onListingRemoved(oldRow.id, oldRow.owner_id, 'owner_removed');
              }
              return;
            }
            const row = change.new as {
              id: string;
              plot_id: number;
              owner_id: string;
              owner_name: string;
              item_json: Record<string, unknown> | null;
              price: number;
              sold: boolean;
              buyer_id?: string;
              created_at: string;
            } | undefined;
            if (!row?.id) return;
            if (row.sold) {
              this.callbacks.onListingRemoved(row.id, row.owner_id, row.buyer_id);
              return;
            }
            if (row.owner_id !== localPlayer.id) {
              const parsed = this.parseListingRow(row);
              if (parsed) this.callbacks.onListingAdded(parsed);
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'branches' },
          (change) => {
            if (change.eventType === 'DELETE') {
              const oldRow = change.old as Partial<PersistedBranchRow> | undefined;
              if (oldRow?.plot_id) {
                this.callbacks.onPlotReleased(oldRow.plot_id);
              }
              return;
            }
            const row = change.new as PersistedBranchRow | undefined;
            if (row && row.plot_id && row.owner_id) {
              this.callbacks.onPlotClaimed(row.plot_id, row.owner_id, row.owner_name, row.branch_name, row.floors);
            }
          }
        )
        .on('presence', { event: 'sync' }, () => {
          this.emitPlayers();
        })
        .subscribe((state) => {
          if (state === 'SUBSCRIBED') {
            this.status = {
              mode: 'ONLINE_SUPABASE',
              connected: true,
              label: 'Canlı · Supabase',
              url,
              onlinePlayers: 1 + this.remoteMap.size,
              lastSyncAt: Date.now(),
            };
            void this.channel?.track({ id: localPlayer.id, name: localPlayer.name, onlineAt: Date.now() });
            void this.syncServerClock();
            void this.pullPersistedWorld(localPlayer.id);
          } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
            this.status = {
              mode: 'HYBRID_LOCAL',
              connected: false,
              label: 'Yerli Məhəllə',
              url,
              onlinePlayers: 1,
              lastSyncAt: null,
              error: 'Realtime kanalına qoşulmaq alınmadı.',
            };
          }
          this.callbacks.onStatusChange(this.getStatus());
        });
    } catch (err) {
      this.status = {
        mode: 'HYBRID_LOCAL',
        connected: false,
        label: 'Yerli Məhəllə',
        url,
        onlinePlayers: 1,
        lastSyncAt: null,
        error: err instanceof Error ? err.message : 'Qoşulma xətası',
      };
      this.callbacks.onStatusChange(this.getStatus());
    }
  }

  public getOnlineUsernames(): string[] {
    const names = new Set<string>();
    for (const rp of this.remoteMap.values()) {
      if (!rp.isBot && rp.name) names.add(rp.name.trim().toLowerCase());
    }
    if (this.channel) {
      const state = this.channel.presenceState() as Record<string, Array<{ name?: string }>>;
      for (const list of Object.values(state)) {
        for (const entry of list) {
          if (entry?.name) names.add(String(entry.name).trim().toLowerCase());
        }
      }
    }
    return Array.from(names);
  }

  private emitPlayers(): void {
    const cutoff = Date.now() - 12000;
    for (const [k, v] of this.remoteMap.entries()) {
      if (v.lastSeen < cutoff) this.remoteMap.delete(k);
    }
    this.status.onlinePlayers = 1 + this.remoteMap.size;
    this.callbacks.onRemotePlayersChange(Array.from(this.remoteMap.values()));
    this.callbacks.onStatusChange(this.getStatus());
  }

  public async fetchUnsoldListings(
    excludeOwnerId?: string,
    plotId?: number
  ): Promise<PublicListing[]> {
    const client = this.ensureClient();
    if (!client) return [];
    try {
      let query = client
        .from('shop_listings')
        .select('*')
        .eq('sold', false)
        .order('created_at', { ascending: false })
        .limit(500);
      if (plotId !== undefined) {
        query = query.eq('plot_id', plotId);
      }
      const { data } = await query;
      if (!Array.isArray(data)) return [];
      const out: PublicListing[] = [];
      for (const row of data as Array<{
        id: string;
        plot_id: number;
        owner_id: string;
        owner_name: string;
        item_json: Record<string, unknown> | null;
        price: number;
        created_at: string;
      }>) {
        if (excludeOwnerId && row.owner_id === excludeOwnerId) continue;
        const parsed = this.parseListingRow(row);
        if (parsed) out.push(parsed);
      }
      return out;
    } catch {
      return [];
    }
  }

  public async updateBranchFloorsAuthenticated(
    plotId: number,
    floors: number
  ): Promise<{ ok: boolean; error?: string }> {
    const clamped = Math.max(1, Math.min(3, Math.floor(floors)));
    const client = this.ensureClient();
    const token = this.sessionToken;
    if (client && token && !token.startsWith('local:')) {
      const { data, error } = await client.rpc('update_branch_floors_auth', {
        p_token: token,
        p_plot_id: plotId,
        p_floors: clamped,
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) {
        return { ok: false, error: res?.error ?? 'Mərtəbə yenilənmədi.' };
      }
    }
    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'plot_floors',
        payload: { plotId, floors: clamped },
      });
    }
    return { ok: true };
  }

  public async pullPersistedWorld(localPlayerId: string): Promise<void> {
    if (!this.client) return;
    try {
      const { data: branches } = await this.client.from('branches').select('*');
      if (branches) {
        for (const b of branches as PersistedBranchRow[]) {
          this.callbacks.onPlotClaimed(b.plot_id, b.owner_id, b.owner_name, b.branch_name, b.floors);
        }
      }

      const listings = await this.fetchUnsoldListings(localPlayerId);
      if (this.callbacks.onListingsSynced) {
        this.callbacks.onListingsSynced(listings);
      } else {
        for (const l of listings) {
          this.callbacks.onListingAdded(l);
        }
      }

      const { data: messages } = await this.client
        .from('trade_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(15);
      if (messages) {
        for (const m of (messages as Array<{
          id: string;
          sender_id: string;
          sender_name: string;
          text: string;
          kind: TradeMessage['kind'];
          created_at: string;
        }>).reverse()) {
          this.callbacks.onTradeMessage(
            {
              id: m.id,
              senderId: m.sender_id,
              senderName: m.sender_name,
              text: m.text,
              kind: m.kind,
              timestamp: new Date(m.created_at).getTime() || Date.now(),
            },
            true
          );
        }
      }
      this.status.lastSyncAt = Date.now();
      this.callbacks.onStatusChange(this.getStatus());
    } catch {
      // ignore transient errors
    }
  }

  public broadcastPlayer(player: PlayerState, branchCount: number, force = false, activeFloor = 1): void {
    if (!this.channel || !this.status.connected) return;
    const now = Date.now();
    if (!force && now - this.lastBroadcastAt < 110) return;
    this.lastBroadcastAt = now;

    const skinId = player.cosmetics?.equippedSkin ?? 'classic';
    const shopThemeId = player.cosmetics?.equippedShopTheme ?? 'classic';
    const skin = getPlayerSkin(skinId);

    const payload: RemotePlayerState = {
      id: player.id,
      name: player.name,
      x: Math.round(player.x),
      y: Math.round(player.y),
      dir: player.dir,
      walkFrame: Number(player.walkFrame.toFixed(2)),
      currentPlotId: player.activePlotId,
      activeFloor: Math.max(1, Math.min(3, Math.floor(activeFloor || 1))),
      branchCount,
      reputation: player.reputation,
      accentColor: skin.palette.jacket,
      skinId,
      shopThemeId,
      lastSeen: now,
    };
    void this.channel.send({ type: 'broadcast', event: 'player_move', payload });
  }

  public async publishListing(listing: PublicListing): Promise<void> {
    const itemJson = listing.assembledPc
      ? { ...listing.assembledPc, __kind: 'PC' }
      : listing.item;
    if (!itemJson) return;

    const client = this.ensureClient();
    const token = this.sessionToken;
    if (client && token && !token.startsWith('local:')) {
      await client
        .rpc('upsert_shelf_listing_auth', {
          p_token: token,
          p_id: listing.id,
          p_plot_id: listing.plotId,
          p_item_json: itemJson,
          p_price: listing.price,
        })
        .then(() => undefined, () => undefined);
    }
    if (this.channel && this.status.connected) {
      void this.channel.send({ type: 'broadcast', event: 'listing_add', payload: listing });
    }
  }

  public async removeOwnListing(listingId: string, reason = 'removed'): Promise<void> {
    const client = this.ensureClient();
    const token = this.sessionToken;
    if (client && token && !token.startsWith('local:')) {
      await client
        .rpc('remove_shelf_listing_auth', {
          p_token: token,
          p_listing_id: listingId,
          p_reason: reason,
        })
        .then(() => undefined, () => undefined);
    }
    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'listing_buy',
        payload: { listingId, buyerId: reason },
      });
    }
  }

  public async syncOwnShelfListings(activeListings: PublicListing[]): Promise<void> {
    const client = this.ensureClient();
    const token = this.sessionToken;
    if (!client || !token || token.startsWith('local:')) return;
    await client
      .rpc('sync_my_shelf_listings_auth', {
        p_token: token,
        p_active_ids: activeListings.map((l) => l.id),
      })
      .then(() => undefined, () => undefined);
    for (const lst of activeListings) {
      await this.publishListing(lst);
    }
  }

  public async purchaseListingAuthenticated(
    listingId: string
  ): Promise<{ ok: boolean; error?: string; ownerId?: string }> {
    const client = this.ensureClient();
    const token = this.sessionToken;
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true };
    }
    const { data, error } = await client.rpc('purchase_listing_auth', {
      p_token: token,
      p_listing_id: listingId,
    });
    if (error) return { ok: false, error: error.message };
    const res = data as { ok?: boolean; error?: string; owner_id?: string } | null;
    if (!res?.ok) {
      return { ok: false, error: res?.error ?? 'Bu məhsul artıq satılıb.' };
    }
    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'listing_buy',
        payload: { listingId, ownerId: res.owner_id, buyerId: 'player' },
      });
    }
    return { ok: true, ownerId: res.owner_id };
  }

  public async claimPlayerSalesAuthenticated(): Promise<{
    ok: boolean;
    sales: Array<{ id: string; plotId: number; price: number; buyerName: string }>;
  }> {
    const client = this.ensureClient();
    const token = this.sessionToken;
    if (!client || !token || token.startsWith('local:')) {
      return { ok: true, sales: [] };
    }
    const { data, error } = await client.rpc('claim_player_sales_auth', {
      p_token: token,
    });
    if (error) return { ok: false, sales: [] };
    const res = data as {
      ok?: boolean;
      sales?: Array<{ id: string; plot_id: number; price: number; buyer_name?: string }>;
    } | null;
    if (!res?.ok || !Array.isArray(res.sales)) return { ok: true, sales: [] };
    return {
      ok: true,
      sales: res.sales.map((s) => ({
        id: String(s.id),
        plotId: Number(s.plot_id),
        price: Number(s.price),
        buyerName: String(s.buyer_name ?? 'Oyunçu'),
      })),
    };
  }

  public async markListingSold(listingId: string, buyerId: string): Promise<void> {
    if (this.channel && this.status.connected) {
      void this.channel.send({
        type: 'broadcast',
        event: 'listing_buy',
        payload: { listingId, buyerId },
      });
    }
    const client = this.ensureClient();
    if (client) {
      await client
        .rpc('purchase_listing', { p_listing_id: listingId, p_buyer_id: buyerId })
        .then(() => undefined, () => undefined);
    }
  }

  public async publishTradeMessage(msg: TradeMessage): Promise<void> {
    const cleanMsg: TradeMessage = { ...msg, text: censorProfanity(msg.text) };
    if (!this.channel || !this.status.connected) return;
    void this.channel.send({ type: 'broadcast', event: 'trade_msg', payload: cleanMsg });
    if (this.client) {
      await this.client
        .from('trade_messages')
        .insert({
          id: cleanMsg.id,
          sender_id: cleanMsg.senderId,
          sender_name: cleanMsg.senderName,
          text: cleanMsg.text,
          kind: cleanMsg.kind,
        })
        .then(() => undefined, () => undefined);
    }
  }

  public async verifyPlayerAccount(
    targetUsername: string
  ): Promise<{ ok: boolean; accountId?: string; username?: string; error?: string }> {
    const clean = targetUsername.trim();
    if (!clean) {
      return { ok: false, error: 'Alıcı seçilməyib.' };
    }
    const list = await this.fetchLeaderboard(200);
    const match = list.find((e) => e.username.trim().toLowerCase() === clean.toLowerCase());
    if (!match) {
      return { ok: false, error: `"${clean}" adlı oyunçu hesabı tapılmadı.` };
    }
    return { ok: true, accountId: match.accountId, username: match.username };
  }

  public consumeLocalPendingTransfers(
    accountId: string,
    username: string
  ): MoneyTransferPayload[] {
    try {
      const raw = localStorage.getItem(LOCAL_PENDING_TRANSFERS_KEY);
      if (!raw) return [];
      const all = JSON.parse(raw) as MoneyTransferPayload[];
      if (!Array.isArray(all) || all.length === 0) return [];
      const mine: MoneyTransferPayload[] = [];
      const rest: MoneyTransferPayload[] = [];
      const lower = username.trim().toLowerCase();
      for (const tx of all) {
        if (
          (tx.toId && tx.toId === accountId) ||
          tx.toUsername.trim().toLowerCase() === lower
        ) {
          mine.push(tx);
        } else {
          rest.push(tx);
        }
      }
      if (mine.length > 0) {
        localStorage.setItem(LOCAL_PENDING_TRANSFERS_KEY, JSON.stringify(rest));
      }
      return mine;
    } catch {
      return [];
    }
  }

  public async sendMoneyTransfer(
    transfer: MoneyTransferPayload
  ): Promise<{ ok: boolean; mode: 'ONLINE' | 'LOCAL'; error?: string }> {
    const safeNote = transfer.note ? censorProfanity(transfer.note.trim()).slice(0, 60) : '';
    const kind = transfer.kind ?? 'NORMAL';
    const dueDate = kind === 'DEBT' && transfer.dueDate ? transfer.dueDate.split('T')[0].trim() : '';
    const payload: MoneyTransferPayload = {
      ...transfer,
      kind,
      dueDate: dueDate || undefined,
      note: safeNote || undefined,
    };
    const kindTag =
      kind === 'DEBT'
        ? ` [Borc${dueDate ? ` · son: ${dueDate}` : ''}]`
        : kind === 'GIFT'
          ? ' [Hədiyyə]'
          : '';
    const summaryText = `🏦 [Bank] ${payload.fromName} → ${payload.toUsername}: ${payload.amount} ₼${kindTag}${
      payload.note ? ` · ${payload.note}` : ''
    }`;

    if (this.channel && this.status.connected) {
      void this.channel.send({ type: 'broadcast', event: 'money_transfer', payload });
      if (this.client) {
        await this.client
          .from('trade_messages')
          .insert({
            id: payload.id,
            sender_id: payload.fromId,
            sender_name: payload.fromName,
            text: summaryText,
            kind: 'TRADE',
          })
          .then(() => undefined, () => undefined);
      }
      return { ok: true, mode: 'ONLINE' };
    }

    const list = readLocalAccounts();
    const target = list.find(
      (a) =>
        (payload.toId && a.id === payload.toId) ||
        a.username.trim().toLowerCase() === payload.toUsername.trim().toLowerCase()
    );
    if (!target) {
      return {
        ok: false,
        mode: 'LOCAL',
        error: `"${payload.toUsername}" adlı oyunçu hesabı tapılmadı.`,
      };
    }

    if (target.saveJson?.player) {
      const claimed = target.saveJson.player.claimedTransferIds ?? [];
      if (!claimed.includes(payload.id)) {
        claimed.push(payload.id);
        if (claimed.length > 200) claimed.splice(0, claimed.length - 200);
        target.saveJson.player.claimedTransferIds = claimed;
        target.saveJson.player.cash += payload.amount;
        const hist = target.saveJson.player.bankHistory ?? [];
        hist.push({
          id: payload.id,
          direction: 'RECEIVED',
          peerName: payload.fromName,
          amount: payload.amount,
          kind: payload.kind,
          dueDate: payload.dueDate,
          note: payload.note,
          timestamp: payload.timestamp,
        });
        if (hist.length > 50) hist.splice(0, hist.length - 50);
        target.saveJson.player.bankHistory = hist;
        writeLocalAccounts(list);
      }
    } else {
      try {
        const raw = localStorage.getItem(LOCAL_PENDING_TRANSFERS_KEY);
        const queue = raw ? (JSON.parse(raw) as MoneyTransferPayload[]) : [];
        queue.push(payload);
        localStorage.setItem(LOCAL_PENDING_TRANSFERS_KEY, JSON.stringify(queue));
      } catch {
        // ignore
      }
    }
    return { ok: true, mode: 'LOCAL' };
  }
}
