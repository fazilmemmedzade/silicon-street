import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getPlayerSkin } from '../data/cosmeticsCatalog';
import {
  AuctionLot,
  GameSnapshot,
  LeaderboardEntry,
  MoneyTransferPayload,
  NetworkStatus,
  PlayerState,
  PublicListing,
  RemotePlayerState,
  ShopPlot,
  TradeMessage,
} from '../types/models';

const CONFIG_KEY = 'silicon_street_supabase_cfg_v1';
const SESSION_TOKEN_KEY = 'silicon_street_auth_token_v1';
const LOCAL_ACCOUNTS_KEY = 'silicon_street_local_accounts_v1';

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
}

export interface SupabaseCallbacks {
  onRemotePlayersChange: (players: RemotePlayerState[]) => void;
  onTradeMessage: (msg: TradeMessage, isHistory?: boolean) => void;
  onPlotClaimed: (plotId: number, ownerId: string, ownerName: string, branchName: string) => void;
  onPlotReleased: (plotId: number) => void;
  onGithubSkinChanged?: (targetUsername: string, granted: boolean) => void;
  onAuctionBid: (lotId: string, bid: number, bidderId: string, bidderName: string) => void;
  onListingAdded: (listing: PublicListing) => void;
  onListingRemoved: (listingId: string) => void;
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
      };
    }

    // Offline fallback auth
    const list = readLocalAccounts();
    if (list.some((a) => a.username.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: 'Bu istifadəçi adı artıq tutulub.' };
    }
    const priority = [1, 2, 4, 6, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18, 3, 5, 8, 10];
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
        ownedPlots: Array.isArray(res.owned_plots) ? (res.owned_plots as number[]) : [Number(res.starter_plot_id ?? 1)],
        saveJson: (res.save_json as GameSnapshot | null) ?? null,
        grantedSkins: Array.isArray(res.granted_skins) ? (res.granted_skins as string[]) : [],
        grantedShopThemes: Array.isArray(res.granted_shop_themes) ? (res.granted_shop_themes as string[]) : [],
        ogGiftPending: Boolean(res.og_gift_pending),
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
        ownedPlots: Array.isArray(res.owned_plots) ? (res.owned_plots as number[]) : [Number(res.starter_plot_id ?? 1)],
        saveJson: (res.save_json as GameSnapshot | null) ?? null,
        grantedSkins: Array.isArray(res.granted_skins) ? (res.granted_skins as string[]) : [],
        grantedShopThemes: Array.isArray(res.granted_shop_themes) ? (res.granted_shop_themes as string[]) : [],
        ogGiftPending: Boolean(res.og_gift_pending),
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

  public async fetchLeaderboard(limit = 50): Promise<LeaderboardEntry[]> {
    const client = this.ensureClient();
    if (client) {
      const { data, error } = await client.rpc('get_leaderboard', { p_limit: limit });
      if (error || !Array.isArray(data)) return [];
      return (data as Array<Record<string, unknown>>).map((row) => ({
        username: String(row.username ?? ''),
        score: Number(row.score ?? 0),
        cash: Number(row.cash ?? 0),
        reputation: Number(row.reputation ?? 0),
        branchesCount: Number(row.branches_count ?? 1),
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
        const branchesCount = Math.max(1, acc.ownedPlots.length);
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
          username: acc.username,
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

  public async saveCloudState(snapshot: GameSnapshot, force = false): Promise<void> {
    const token = this.sessionToken;
    if (!token) return;
    const now = Date.now();
    if (!force && now - this.lastCloudSaveAt < 7000) return;
    this.lastCloudSaveAt = now;

    const client = this.ensureClient();
    if (client && !token.startsWith('local:')) {
      await client
        .rpc('save_account_state', { p_token: token, p_save_json: snapshot })
        .then(() => undefined, () => undefined);
      return;
    }

    if (token.startsWith('local:')) {
      const id = token.slice(6);
      const list = readLocalAccounts();
      const acc = list.find((a) => a.id === id);
      if (acc) {
        acc.saveJson = snapshot;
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

  // --- Realtime Channel & Neighborhood Sync ---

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
          const p = payload as { plotId: number; ownerId: string; ownerName: string; branchName: string };
          if (p) this.callbacks.onPlotClaimed(p.plotId, p.ownerId, p.ownerName, p.branchName);
        })
        .on('broadcast', { event: 'plot_release' }, ({ payload }) => {
          const p = payload as { plotId: number };
          if (p?.plotId) this.callbacks.onPlotReleased(p.plotId);
        })
        .on('broadcast', { event: 'github_skin_grant' }, ({ payload }) => {
          const p = payload as { username: string; granted: boolean };
          if (p?.username) this.callbacks.onGithubSkinChanged?.(p.username, Boolean(p.granted));
        })
        .on('broadcast', { event: 'auction_bid' }, ({ payload }) => {
          const b = payload as { lotId: string; bid: number; bidderId: string; bidderName: string };
          if (b) this.callbacks.onAuctionBid(b.lotId, b.bid, b.bidderId, b.bidderName);
        })
        .on('broadcast', { event: 'listing_add' }, ({ payload }) => {
          const l = payload as PublicListing;
          if (l) this.callbacks.onListingAdded(l);
        })
        .on('broadcast', { event: 'listing_buy' }, ({ payload }) => {
          const p = payload as { listingId: string };
          if (p?.listingId) this.callbacks.onListingRemoved(p.listingId);
        })
        .on('broadcast', { event: 'money_transfer' }, ({ payload }) => {
          const t = payload as MoneyTransferPayload;
          if (t?.id && t.toUsername && t.amount > 0) {
            this.callbacks.onMoneyTransfer?.(t);
          }
        })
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
              this.callbacks.onPlotClaimed(row.plot_id, row.owner_id, row.owner_name, row.branch_name);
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

  private async pullPersistedWorld(localPlayerId: string): Promise<void> {
    if (!this.client) return;
    try {
      const { data: branches } = await this.client.from('branches').select('*');
      if (branches) {
        for (const b of branches as PersistedBranchRow[]) {
          this.callbacks.onPlotClaimed(b.plot_id, b.owner_id, b.owner_name, b.branch_name);
        }
      }

      const { data: listings } = await this.client
        .from('shop_listings')
        .select('*')
        .eq('sold', false)
        .limit(40);
      if (listings) {
        for (const row of listings as Array<{
          id: string;
          plot_id: number;
          owner_id: string;
          owner_name: string;
          item_json: PublicListing['item'];
          price: number;
          created_at: string;
        }>) {
          if (row.owner_id !== localPlayerId && row.item_json) {
            this.callbacks.onListingAdded({
              id: row.id,
              plotId: row.plot_id,
              ownerId: row.owner_id,
              ownerName: row.owner_name,
              item: row.item_json,
              price: row.price,
              createdAt: new Date(row.created_at).getTime() || Date.now(),
            });
          }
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

  public broadcastPlayer(player: PlayerState, branchCount: number, force = false): void {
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
    if (!this.channel || !this.status.connected) return;
    void this.channel.send({ type: 'broadcast', event: 'listing_add', payload: listing });
    if (this.client) {
      await this.client
        .from('shop_listings')
        .upsert({
          id: listing.id,
          plot_id: listing.plotId,
          owner_id: listing.ownerId,
          owner_name: listing.ownerName,
          item_json: listing.item,
          price: listing.price,
          sold: false,
        })
        .then(() => undefined, () => undefined);
    }
  }

  public async markListingSold(listingId: string, buyerId: string): Promise<void> {
    if (!this.channel || !this.status.connected) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'listing_buy',
      payload: { listingId, buyerId },
    });
    if (this.client) {
      await this.client
        .rpc('purchase_listing', { p_listing_id: listingId, p_buyer_id: buyerId })
        .then(() => undefined, () => undefined);
    }
  }

  public async publishAuctionBid(lot: AuctionLot, bid: number, player: PlayerState): Promise<void> {
    if (!this.channel || !this.status.connected) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'auction_bid',
      payload: { lotId: lot.id, bid, bidderId: player.id, bidderName: player.name },
    });
    if (this.client) {
      await this.client
        .rpc('place_auction_bid', {
          p_lot_id: lot.id,
          p_bid: bid,
          p_bidder_id: player.id,
          p_bidder_name: player.name,
        })
        .then(() => undefined, () => undefined);
    }
  }

  public async publishTradeMessage(msg: TradeMessage): Promise<void> {
    if (!this.channel || !this.status.connected) return;
    void this.channel.send({ type: 'broadcast', event: 'trade_msg', payload: msg });
    if (this.client) {
      await this.client
        .from('trade_messages')
        .insert({
          id: msg.id,
          sender_id: msg.senderId,
          sender_name: msg.senderName,
          text: msg.text,
          kind: msg.kind,
        })
        .then(() => undefined, () => undefined);
    }
  }

  public async sendMoneyTransfer(
    transfer: MoneyTransferPayload
  ): Promise<{ ok: boolean; mode: 'ONLINE' | 'LOCAL' }> {
    const summaryText = `💸 ${transfer.fromName} → ${transfer.toUsername}: ${transfer.amount} ₼ köçürdü`;

    if (this.channel && this.status.connected) {
      void this.channel.send({ type: 'broadcast', event: 'money_transfer', payload: transfer });
      if (this.client) {
        await this.client
          .from('trade_messages')
          .insert({
            id: transfer.id,
            sender_id: transfer.fromId,
            sender_name: transfer.fromName,
            text: summaryText,
            kind: 'TRADE',
          })
          .then(() => undefined, () => undefined);
      }
      return { ok: true, mode: 'ONLINE' };
    }

    // Local fallback: credit local account if present in localStorage
    const list = readLocalAccounts();
    const target = list.find(
      (a) => a.username.toLowerCase() === transfer.toUsername.trim().toLowerCase()
    );
    if (target?.saveJson?.player) {
      target.saveJson.player.cash += transfer.amount;
      writeLocalAccounts(list);
    }
    return { ok: true, mode: 'LOCAL' };
  }
}
