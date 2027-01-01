import {
  HARDWARE_CATALOG,
  getEffectivePartPrice,
  getSpec,
  renderPartTierBadgeHtml,
} from '../data/hardwareCatalog';
import {
  RTX_5090_SPEC_ID,
  formatCountdownAz,
  getCurrentSeasonInfo,
  isRtx5090EventActive,
} from '../data/eventConfig';
import { getCategoryIcon, getPartPhotoKey, getPartPhotoUrl } from './Icons';
import { DISTRICT_LABELS_AZ, MAX_BRANCHES_PER_ACCOUNT } from '../data/neighborhoodMap';
import {
  HardwareItem,
  LeaderboardEntry,
  NetworkStatus,
  PartCategory,
  PlayerState,
  PublicListing,
  ShopPlot,
  StaffRole,
} from '../types/models';
import { estimateItemMarketValue } from '../systems/DiagnosticsSystem';
import { estimateAssembledPcSalePrice } from '../systems/PcBuilderSystem';
import { censorProfanity } from '../systems/ProfanityFilter';
import {
  FLOOR_NAMES_AZ,
  MAX_SHOP_FLOORS,
  STAFF_DEFINITIONS,
  STAFF_ROLE_ORDER,
  getEffectiveDailyRent,
  getFloorTrafficMultiplier,
  getFloorUpgradeStatus,
  getNewBranchUnlockStatus,
  getShopFloors,
  getStaffCount,
  getStaffHireCost,
  getStaffMaxForPlot,
  getTotalStaffCount,
} from '../systems/ShopProgressionSystem';
import { SupabaseService } from '../net/SupabaseService';
import { renderSkinHeadAvatarHtml } from './AvatarPreview';

export type ErpTab = 'BRANCHES' | 'INVENTORY' | 'STAFF' | 'RECOVERY';

let selectedShelfPlotId: number | null = null;
let lastObservedActivePlotId: number | null = null;

function countUsedShelves(player: PlayerState, plotId: number): number {
  let count = 0;
  for (const i of player.inventory) {
    if (i.branchPlotId === plotId && i.shelfSlotIndex !== undefined) count += 1;
  }
  for (const p of player.assembledPCs) {
    if (p.branchPlotId === plotId && p.shelfSlotIndex !== undefined) count += 1;
  }
  return count;
}

export function renderErpModal(
  container: HTMLElement,
  activeTab: ErpTab,
  player: PlayerState,
  plots: ShopPlot[],
  multipliers: Record<PartCategory, number>,
  actions: {
    onTab: (t: ErpTab) => void;
    onRentPlot: (plotId: number, branchName: string) => void;
    onUpgradeFloor: (plotId: number) => void;
    onReleaseBranch: (plotId: number) => void;
    onHireStaff: (plotId: number, role: StaffRole) => void;
    onFireStaff: (plotId: number, role: StaffRole) => void;
    onTestItem: (uid: string) => void;
    onPutOnShelf: (uid: string, plotId: number, price: number, isPc: boolean) => void;
    onRemoveFromShelf: (uid: string, isPc: boolean) => void;
    onQuickSell: (uid: string, price: number, isPc: boolean) => void;
    onCalloutJob: () => void;
    onTakeLoan: () => void;
    onRenameBranch: (plotId: number, name: string) => void;
    onTeleportPlot: (plotId: number) => void;
    onBuyDetector?: (plotId: number) => void;
  }
): void {
  const playerPlots = plots.filter((p) => p.isPlayerOwned);
  const freePlots = plots.filter((p) => !p.ownerId);
  const reachedBranchLimit = playerPlots.length >= MAX_BRANCHES_PER_ACCOUNT;
  const lowCash = player.cash < 120;

  const tabHeader = `
    <div class="tabs">
      <button class="tab-btn ${activeTab === 'BRANCHES' ? 'active' : ''}" data-tab="BRANCHES">Filiallar (${playerPlots.length}/${MAX_BRANCHES_PER_ACCOUNT})</button>
      <button class="tab-btn ${activeTab === 'INVENTORY' ? 'active' : ''}" data-tab="INVENTORY">Stok (${player.inventory.length + player.assembledPCs.length})</button>
      <button class="tab-btn ${activeTab === 'STAFF' ? 'active' : ''}" data-tab="STAFF">İşçilər</button>
      <button class="tab-btn ${activeTab === 'RECOVERY' ? 'active' : ''}" data-tab="RECOVERY" style="${lowCash ? 'color:var(--accent-copper);' : ''}">Təcili Qazanc</button>
    </div>
  `;

  let body = '';

  if (activeTab === 'BRANCHES') {
    const ownedRows = playerPlots
      .map((p) => {
        const profit = p.ledger.todayRevenue - p.ledger.todayExpense;
        const used = countUsedShelves(player, p.plotId);
        const floors = getShopFloors(p);
        const effRent = getEffectiveDailyRent(p);
        const effTraffic = p.trafficMultiplier * getFloorTrafficMultiplier(floors);
        const upg = getFloorUpgradeStatus(p, player);
        const upgCell = upg.nextFloor
          ? `<button class="btn-success" data-upgrade-floor="${p.plotId}" ${upg.canUpgrade ? '' : 'disabled'} title="${upg.canUpgrade ? FLOOR_NAMES_AZ[upg.nextFloor] : upg.reasons.join(' · ')}" style="padding:3px 7px;font-size:11px;white-space:nowrap;">${upg.nextFloor}F Aç · ${upg.cost.toLocaleString('en-US')} ₼</button>`
          : `<span class="tag ok">MAX 3F</span>`;
        const upgHint =
          upg.nextFloor && !upg.canUpgrade
            ? `<div style="font-size:10px;color:#f59e0b;margin-top:2px;">${upg.nextFloor}F üçün: ${upg.reasons.join(' · ')}</div>`
            : '';
        return `
          <tr>
            <td>
              <strong>${escapeHtml(censorProfanity(p.branchName))}</strong>
              <span class="tag ${floors >= 3 ? 'ok' : floors === 2 ? 'warn' : ''}" style="margin-left:4px;">${floors}F/${MAX_SHOP_FLOORS}F</span>
              <div style="font-size:10px;color:#9aa7b6;">${DISTRICT_LABELS_AZ[p.district]}</div>
              ${upgHint}
            </td>
            <td class="mono">${used}/${p.maxShelves}</td>
            <td class="mono">${effTraffic.toFixed(2)}x</td>
            <td class="mono">${effRent} ₼</td>
            <td class="mono" style="color:${profit >= 0 ? 'var(--accent-green)' : 'var(--accent-danger)'};">${profit} ₼</td>
            <td>
              <div class="table-actions">
                ${upgCell}
                ${
                  p.hasDetector
                    ? `<span class="tag ok mono" title="Oğurluq riskini 60% azaldır və həyəcan siqnalı çalır">Detektor ✓ (-60%)</span>`
                    : `<button class="btn" data-buy-detector="${p.plotId}" ${player.cash < 1400 ? 'disabled' : ''} title="Oğurluq riskini 60% azaldır və oğru girəndə həyəcan siqnalı çalır">Detektor · 1,400 ₼</button>`
                }
                <button data-release-branch="${p.plotId}" title="İcarədən burax (pul qaytarılmır, yenidən almaq lazımdır)" style="padding:3px 7px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">Burax</button>
                <button data-tp="${p.plotId}" style="padding:3px 8px;font-size:11px;">Get</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const incompleteOwned = playerPlots.filter((p) => getShopFloors(p) < MAX_SHOP_FLOORS);
    const gateBanner =
      incompleteOwned.length > 0
        ? `<div style="font-size:11.5px;color:#ffd48a;padding:7px 10px;margin-bottom:8px;background:rgba(217,130,43,0.12);border:1px solid var(--accent-copper);border-radius:12px;">
            Yeni filial açmaq üçün əvvəlcə mövcud dükanların hamısında <strong>3 mərtəbə (3F)</strong> açılmalıdır:
            ${incompleteOwned.map((p) => `<strong>${escapeHtml(censorProfanity(p.branchName))}</strong> (${getShopFloors(p)}F/3F)`).join(', ')}
          </div>`
        : '';

    const rentRows = freePlots
      .map((p) => {
        const unlock = getNewBranchUnlockStatus(p, playerPlots, player);
        return `
          <tr>
            <td>
              <strong>${p.title}</strong>
              <div style="font-size:10px;color:#9aa7b6;">${DISTRICT_LABELS_AZ[p.district]} · Etibar ≥ ${unlock.minRep}</div>
            </td>
            <td class="mono">${p.trafficMultiplier.toFixed(1)}x</td>
            <td class="mono">${p.maxShelves} rəf</td>
            <td class="mono">${p.rentPerDay} ₼/g</td>
            <td class="mono">${unlock.deposit.toLocaleString('en-US')} ₼</td>
            <td>
              <button class="btn-primary" data-rent="${p.plotId}" ${unlock.canRent ? '' : 'disabled'} title="${unlock.canRent ? 'Yeni filial aç' : unlock.reasons.join(' · ')}" style="padding:3px 8px;font-size:11px;">
                ${reachedBranchLimit ? 'Limit' : incompleteOwned.length > 0 ? '3F?' : 'Aç'}
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    body = `
      <div class="box">
        <div class="box-title">Sizin Filiallar (Hər dükanda max 3 mərtəbə)</div>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Filial</th><th>Vitrin</th><th>Axın</th><th>İcarə</th><th>Mənfəət</th><th></th></tr></thead>
            <tbody>${ownedRows}</tbody>
          </table>
        </div>
      </div>
      <div class="box">
        <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;">
          <span>Boş Obyektlər (${freePlots.length})</span>
          ${reachedBranchLimit ? `<span class="tag bad">MAX ${MAX_BRANCHES_PER_ACCOUNT} FİLİAL</span>` : `<span class="mono" style="font-size:11px;color:#9aa7b6;">Limit: ${playerPlots.length}/${MAX_BRANCHES_PER_ACCOUNT}</span>`}
        </div>
        ${gateBanner}
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Obyekt</th><th>Axın</th><th>Vitrin</th><th>İcarə</th><th>Depozit</th><th></th></tr></thead>
            <tbody>${rentRows || '<tr><td colspan="6">Boş yer yoxdur</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'INVENTORY') {
    const insideOwnedPlot = playerPlots.find((p) => p.plotId === player.activePlotId);
    if (player.activePlotId !== lastObservedActivePlotId) {
      lastObservedActivePlotId = player.activePlotId;
      if (insideOwnedPlot) {
        selectedShelfPlotId = insideOwnedPlot.plotId;
      }
    }
    const currentSelected = playerPlots.find((p) => p.plotId === selectedShelfPlotId);
    const firstWithSpace = playerPlots.find((p) => countUsedShelves(player, p.plotId) < p.maxShelves);
    const targetPlot =
      currentSelected ??
      insideOwnedPlot ??
      firstWithSpace ??
      playerPlots[0];
    const targetPlotId = targetPlot?.plotId ?? 1;
    selectedShelfPlotId = targetPlotId;

    const totalUsed = playerPlots.reduce((sum, p) => sum + countUsedShelves(player, p.plotId), 0);
    const totalMax = playerPlots.reduce((sum, p) => sum + p.maxShelves, 0);

    const branchSelectorHtml =
      playerPlots.length > 0
        ? `<div class="box" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 10px;">
            <strong style="font-size:12px;">Vitrin hədəfi <span class="mono" style="color:var(--accent-copper);">(Cəmi ${totalUsed}/${totalMax})</span>:</strong>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${playerPlots
                .map((p) => {
                  const used = countUsedShelves(player, p.plotId);
                  const full = used >= p.maxShelves;
                  const active = p.plotId === targetPlotId;
                  return `<button class="${active ? 'btn-primary' : ''}" data-shelf-plot="${p.plotId}" style="padding:4px 9px;font-size:11.5px;${!active && full ? 'opacity:0.65;' : ''}">
                    ${escapeHtml(censorProfanity(p.branchName))} <span class="mono">(${used}/${p.maxShelves})</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

    const partRows = player.inventory
      .map((item) => {
        const sp = getSpec(item.dieInspected ? item.specId : item.disguisedAsSpecId ?? item.specId);
        const mult = Math.max(1.0, multipliers[sp.category] ?? 1);
        const marketCleanPrice = Math.round(sp.basePrice * mult * (item.condition >= 85 ? 1.15 : 1.0));
        const recPrice =
          item.fault === 'NONE'
            ? Math.max(15, marketCleanPrice)
            : estimateItemMarketValue(item, multipliers, true);
        const quickSellPrice = Math.max(
          15,
          item.fault === 'NONE'
            ? Math.round(sp.basePrice * mult * 0.85)
            : Math.round(recPrice * 0.78)
        );
        const onShelf = Boolean(item.shelfPrice);
        const shelfPlot = onShelf ? playerPlots.find((p) => p.plotId === item.branchPlotId) : undefined;
        return `
          <tr>
            <td>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="basics-icon sm">${getCategoryIcon(sp.category)}</span>
                <strong>${sp.name}</strong>
                ${renderPartTierBadgeHtml(sp)}
                <span class="mono" style="font-size:11px;color:var(--text-muted);">${item.condition}%</span>
              </div>
              ${shelfPlot ? `<div style="font-size:10px;color:var(--accent-green);margin-top:2px;">Vitrin: ${shelfPlot.branchName}</div>` : ''}
            </td>
            <td>
              ${item.fault !== 'NONE' && item.isTested ? `<span class="tag bad">Xarab</span>` : item.isTested ? `<span class="tag ok">Təmiz</span>` : `<span class="tag warn">?</span>`}
              ${item.undocumented ? `<span class="tag bad">Gizli</span>` : ''}
            </td>
            <td class="mono">${item.costBasis} ₼</td>
            <td class="mono">${onShelf ? `${item.shelfPrice} ₼` : `${recPrice} ₼`}</td>
            <td>
              <div class="table-actions">
                <button data-test="${item.uid}" style="padding:3px 7px;font-size:11px;">Test</button>
                ${
                  onShelf
                    ? `<button data-unshelf="${item.uid}" style="padding:3px 7px;font-size:11px;">Götür</button>`
                    : `<button class="btn-success" data-shelf="${item.uid}" data-rec="${recPrice}" style="padding:3px 7px;font-size:11px;">Vitrin</button>`
                }
                <button data-qsell="${item.uid}" data-qprice="${quickSellPrice}" title="Dərhal topdançılara sat" style="padding:3px 7px;font-size:11px;">Sat (${quickSellPrice}₼)</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const pcRows = player.assembledPCs
      .map((pc) => {
        const { partsMarketValue, salePrice } = estimateAssembledPcSalePrice(
          pc.parts,
          pc.benchmarkScore,
          multipliers,
          pc.costBasis
        );
        const shelfPlot = pc.shelfPrice ? playerPlots.find((p) => p.plotId === pc.branchPlotId) : undefined;
        return `
          <tr>
            <td>
              <strong>${pc.name}</strong> <span class="mono" style="font-size:11px;color:#9aa7b6;">${pc.estFps1080p} FPS</span>
              ${shelfPlot ? `<div style="font-size:10px;color:var(--accent-green);">Vitrin: ${shelfPlot.branchName}</div>` : ''}
            </td>
            <td>${pc.stabilityRisk >= 0.35 ? `<span class="tag bad">Risk</span>` : `<span class="tag ok">OK</span>`}</td>
            <td class="mono">
              ${partsMarketValue.toLocaleString('en-US')} ₼
              ${pc.costBasis < partsMarketValue ? `<div style="font-size:10px;color:#9aa7b6;">Alış: ${pc.costBasis.toLocaleString('en-US')} ₼</div>` : ''}
            </td>
            <td class="mono">${(pc.shelfPrice ? pc.shelfPrice : salePrice).toLocaleString('en-US')} ₼</td>
            <td>
              ${
                pc.shelfPrice
                  ? `<button data-unpc="${pc.uid}" style="padding:3px 7px;font-size:11px;">Götür</button>`
                  : `<button class="btn-primary" data-pcshelf="${pc.uid}" data-rec="${salePrice}" style="padding:3px 7px;font-size:11px;">Vitrin</button>`
              }
            </td>
          </tr>
        `;
      })
      .join('');

    body = `
      ${branchSelectorHtml}
      <div class="box">
        <div class="box-title">Detallar (${player.inventory.length})</div>
        <table class="data-table">
          <thead><tr><th>Model</th><th>Hal</th><th>Maya</th><th>Dəyər</th><th></th></tr></thead>
          <tbody>${partRows || '<tr><td colspan="5">Boşdur</td></tr>'}</tbody>
        </table>
      </div>
      ${
        player.assembledPCs.length > 0
          ? `<div class="box">
              <div class="box-title">Hazır Sistemlər (${player.assembledPCs.length})</div>
              <table class="data-table">
                <thead><tr><th>Sistem</th><th>Hal</th><th>Maya</th><th>Dəyər</th><th></th></tr></thead>
                <tbody>${pcRows}</tbody>
              </table>
            </div>`
          : ''
      }
    `;
  } else if (activeTab === 'STAFF') {
    const renderStaffCard = (p: ShopPlot, role: StaffRole) => {
      const def = STAFF_DEFINITIONS[role];
      const count = getStaffCount(p, role);
      const maxCount = getStaffMaxForPlot(p, role);
      const locked = maxCount <= 0;
      const atMax = count >= maxCount && maxCount > 0;
      const nextHirePrice = getStaffHireCost(role, count);

      let actionsHtml = '';
      if (locked) {
        actionsHtml = `<span class="tag warn" style="align-self:flex-start;">${def.minFloor}F tələb olunur</span>`;
      } else {
        const hireBtn = atMax
          ? `<button disabled style="flex:1;padding:4px 6px;font-size:11px;">Limit (${count}/${maxCount})</button>`
          : `<button class="btn-primary" data-hire="${p.plotId}:${role}" ${player.cash < nextHirePrice ? 'disabled' : ''} style="flex:1;padding:4px 6px;font-size:11px;">+ İşə götür · ${nextHirePrice.toLocaleString('en-US')} ₼</button>`;
        const fireBtn =
          count > 0
            ? `<button data-fire-staff="${p.plotId}:${role}" title="1 işçi çıxar" style="padding:4px 7px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">-1</button>`
            : '';
        actionsHtml = `<div style="display:flex;gap:4px;align-items:center;">${hireBtn}${fireBtn}</div>`;
      }

      return `
        <div style="padding:8px;background:var(--bg-panel);border:1px solid ${count > 0 ? 'var(--accent-green)' : locked ? 'var(--border-subtle)' : 'var(--border-strong)'};display:flex;flex-direction:column;gap:6px;${locked ? 'opacity:0.62;' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
            <strong style="font-size:12.5px;">${def.title}</strong>
            <span class="tag ${count > 0 ? 'ok' : ''}">${count}/${maxCount}</span>
          </div>
          <div class="mono" style="font-size:11px;color:var(--accent-copper);">${def.dailySalary} ₼/g · ${def.minFloor}F+</div>
          <span style="font-size:11px;color:#9aa7b6;line-height:1.35;">${def.desc}</span>
          ${actionsHtml}
        </div>
      `;
    };

    body = `
      <div style="font-size:11.5px;color:#9aa7b6;margin-bottom:8px;padding:6px 10px;background:var(--bg-panel);border:1px solid var(--border-subtle);">
        Mərtəbə artdıqca həm eyni roldan daha çox işçi (<strong>2× / 3×</strong>), həm də yeni rollar (<strong>Marketoloq 2F</strong>, <strong>Mühafizəçi & VIP Konsultant 3F</strong>) açılır.
      </div>
      ${playerPlots
        .map((p) => {
          const floors = getShopFloors(p);
          const totalStaff = getTotalStaffCount(p);
          return `
          <div class="box">
            <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;">
              <span>${escapeHtml(censorProfanity(p.branchName))} <span class="tag ${floors >= 3 ? 'ok' : floors === 2 ? 'warn' : ''}">${floors}F</span></span>
              <span class="mono" style="font-size:11px;color:#9aa7b6;">İşçi: ${totalStaff} · İcarə: ${getEffectiveDailyRent(p)} ₼/g</span>
            </div>
            <div class="grid-3">
              ${STAFF_ROLE_ORDER.map((role) => renderStaffCard(p, role)).join('')}
            </div>
          </div>`;
        })
        .join('')}
    `;
  } else {
    const calloutsLeft = Math.max(0, 2 - (player.dailyCalloutsDone ?? 0));
    const loanLeft = player.loanDaysRemaining ?? 0;
    body = `
      <div class="box" style="border-color:var(--accent-copper);">
        <div class="box-title">Pul Bitdikdə 3 Çıxış Yolu</div>
        <div style="display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--text-secondary);">
          <div>1 · <strong>Səyyar Diaqnostika:</strong> Sərmayəsiz qonşu ofislərə gedib nağd +80 ₼ usta haqqı qazan.</div>
          <div>2 · <strong>TƏMİR Müştərisi:</strong> Kassadakı <span class="tag ok">TƏMİR</span> müştərisinin kartını pulsuz <strong>BIOS Yaz</strong> ilə düzəlt (+120..190 ₼).</div>
          <div>3 · <strong>Nağd Satış və Avans:</strong> Lazımsız detalları <strong>Stok → Sat</strong> ilə dərhal pula çevir və ya avans götür.</div>
        </div>
      </div>
      <div class="grid-2">
        <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
          <div>
            <div class="box-title">Səyyar Diaqnostika</div>
            <div style="font-size:12px;color:var(--text-secondary);">Bu gün qalan çağırış: <strong class="mono">${calloutsLeft}/2</strong></div>
          </div>
          <button class="btn-success" id="btn-do-callout" ${calloutsLeft <= 0 ? 'disabled' : ''}>Xidmətə Get (+80 ₼)</button>
        </div>
        <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
          <div>
            <div class="box-title">Dövriyyə Avansı</div>
            <div style="font-size:12px;color:var(--text-secondary);">
              ${loanLeft > 0 ? `Qalan borc: <strong class="mono">${loanLeft} gün × 80 ₼</strong>` : 'Dərhal +450 ₼ (6 gün × 80 ₼ geri ödəniş)'}
            </div>
          </div>
          <button class="btn-primary" id="btn-take-loan" ${loanLeft > 0 ? 'disabled' : ''}>${loanLeft > 0 ? 'Aktivdir' : 'Avans Götür (+450 ₼)'}</button>
        </div>
      </div>
    `;
  }

  container.innerHTML = tabHeader + body;

  container.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
    b.addEventListener('click', () => actions.onTab(b.dataset.tab as ErpTab));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-qsell]').forEach((b) => {
    b.addEventListener('click', () => {
      actions.onQuickSell(b.dataset.qsell ?? '', Number(b.dataset.qprice ?? 20), false);
    });
  });
  container.querySelector('#btn-do-callout')?.addEventListener('click', () => actions.onCalloutJob());
  container.querySelector('#btn-take-loan')?.addEventListener('click', () => actions.onTakeLoan());
  container.querySelectorAll<HTMLButtonElement>('[data-rent]').forEach((b) => {
    b.addEventListener('click', () => {
      const plotId = Number(b.dataset.rent);
      const count = playerPlots.length + 1;
      actions.onRentPlot(plotId, `${player.name} #${count}`);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) => {
    b.addEventListener('click', () => actions.onTeleportPlot(Number(b.dataset.tp)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-test]').forEach((b) => {
    b.addEventListener('click', () => actions.onTestItem(b.dataset.test ?? ''));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-shelf-plot]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedShelfPlotId = Number(b.dataset.shelfPlot);
      renderErpModal(container, activeTab, player, plots, multipliers, actions);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-shelf]').forEach((b) => {
    b.addEventListener('click', () => {
      const rec = Number(b.dataset.rec ?? 100);
      const targetId = selectedShelfPlotId ?? playerPlots[0]?.plotId ?? 1;
      actions.onPutOnShelf(b.dataset.shelf ?? '', targetId, rec, false);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-unshelf]').forEach((b) => {
    b.addEventListener('click', () => actions.onRemoveFromShelf(b.dataset.unshelf ?? '', false));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-pcshelf]').forEach((b) => {
    b.addEventListener('click', () => {
      const rec = Number(b.dataset.rec ?? 600);
      const targetId = selectedShelfPlotId ?? playerPlots[0]?.plotId ?? 1;
      actions.onPutOnShelf(b.dataset.pcshelf ?? '', targetId, rec, true);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-unpc]').forEach((b) => {
    b.addEventListener('click', () => actions.onRemoveFromShelf(b.dataset.unpc ?? '', true));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-upgrade-floor]').forEach((b) => {
    b.addEventListener('click', () => actions.onUpgradeFloor(Number(b.dataset.upgradeFloor)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-release-branch]').forEach((b) => {
    b.addEventListener('click', () => actions.onReleaseBranch(Number(b.dataset.releaseBranch)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-buy-detector]').forEach((b) => {
    b.addEventListener('click', () => actions.onBuyDetector?.(Number(b.dataset.buyDetector)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hire]').forEach((b) => {
    b.addEventListener('click', () => {
      const [pid, role] = (b.dataset.hire ?? '').split(':');
      actions.onHireStaff(Number(pid), role as StaffRole);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-fire-staff]').forEach((b) => {
    b.addEventListener('click', () => {
      const [pid, role] = (b.dataset.fireStaff ?? '').split(':');
      actions.onFireStaff(Number(pid), role as StaffRole);
    });
  });
}

let activeWholesaleCat: PartCategory | 'ALL' = 'ALL';
let wholesaleViewMode: 'SIMPLE' | 'ALL' = 'SIMPLE';

const SIMPLE_WHOLESALE_IDS = new Set([
  'cpu-i3-10100f', 'cpu-r5-5600', 'cpu-r9-9950x3d',
  'gpu-gtx-1050ti', 'gpu-rx-6600', 'gpu-rtx-5090',
  'mb-a520m', 'mb-b550-tomahawk', 'mb-x870e-apex',
  'ram-8-d4-2666', 'ram-16-d4-3200', 'ram-32-d5-6000',
  'st-ssd-256', 'st-nvme-1tb', 'st-nvme-4tb-gen5',
  'psu-550-bronze', 'psu-750-gold', 'psu-1600-titanium',
  'cc-office-matx', 'cc-air-atx', 'cc-custom-loop',
]);

const WS_SHORT_CAT: Record<PartCategory, string> = {
  CPU: 'CPU',
  GPU: 'GPU',
  MOTHERBOARD: 'Ana plata',
  RAM: 'RAM',
  STORAGE: 'Disk',
  PSU: 'PSU',
  CASE_COOLER: 'Korpus',
};

export function renderWholesaleModal(
  container: HTMLElement,
  multipliers: Record<PartCategory, number>,
  player: PlayerState,
  onBuyPart: (specId: string, price: number) => void,
  onBuySupply: (kind: 'thermalPaste' | 'capacitors' | 'mosfets', cost: number) => void
): void {
  const cats: Array<[PartCategory | 'ALL', string]> = [
    ['ALL', 'Hamısı'],
    ['CPU', 'CPU'],
    ['GPU', 'GPU'],
    ['MOTHERBOARD', 'Ana plata'],
    ['RAM', 'RAM'],
    ['STORAGE', 'Disk'],
    ['PSU', 'PSU (Blok)'],
    ['CASE_COOLER', 'Korpus'],
  ];

  const basePool =
    wholesaleViewMode === 'SIMPLE'
      ? HARDWARE_CATALOG.filter((sp) => SIMPLE_WHOLESALE_IDS.has(sp.id))
      : HARDWARE_CATALOG;

  const filtered =
    activeWholesaleCat === 'ALL'
      ? basePool
      : basePool.filter((sp) => sp.category === activeWholesaleCat);

  const rows = filtered.map((sp) => {
    const price = getEffectivePartPrice(sp, multipliers);
    const isFixed5090 = sp.id === RTX_5090_SPEC_ID && isRtx5090EventActive();
    const meta =
      sp.socket ??
      sp.ramType ??
      (sp.psuWatts ? `${sp.psuWatts}W` : sp.formFactor ?? (sp.gpuLengthMm ? `${sp.gpuLengthMm}mm` : sp.storageGb ? `${sp.storageGb}GB` : ''));
    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="basics-icon sm">${getCategoryIcon(sp.category)}</span>
            <strong>${sp.name}</strong>
            ${renderPartTierBadgeHtml(sp)}
            ${isFixed5090 ? `<span class="tag ok" style="font-size:10px;padding:1px 6px;border-color:#76b900;color:#a3e635;">Sabit · Tədbir</span>` : ''}
            <span style="font-size:11px;color:var(--text-muted);">${meta}</span>
          </div>
        </td>
        <td class="mono">${WS_SHORT_CAT[sp.category]}</td>
        <td class="mono">${price.toLocaleString('en-US')} ₼</td>
        <td><button class="btn-primary" data-ws="${sp.id}" data-price="${price}" ${player.cash < price ? 'disabled' : ''} style="padding:4px 11px;font-size:11px;">Al</button></td>
      </tr>
    `;
  }).join('');

  const catTabs = cats
    .map(
      ([id, label]) =>
        `<button class="${activeWholesaleCat === id ? 'btn-primary' : ''}" data-wscat="${id}" style="padding:4px 8px;font-size:11.5px;">${label}</button>`
    )
    .join('');

  container.innerHTML = `
    <div class="box">
      <div class="box-title">Ləvazimatlar</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button data-sup="thermalPaste:25">Pasta +3 (25 ₼) · [${player.supplies.thermalPaste}]</button>
        <button data-sup="capacitors:35">Kondensator +3 (35 ₼) · [${player.supplies.capacitors}]</button>
        <button data-sup="mosfets:60">MOSFET +2 (60 ₼) · [${player.supplies.mosfets}]</button>
      </div>
    </div>
    <div class="box">
      <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span>Zavod Detalları</span>
        <div style="display:flex;gap:4px;">
          <button class="${wholesaleViewMode === 'SIMPLE' ? 'btn-success' : ''}" data-wsmode="SIMPLE" style="padding:3px 10px;font-size:11px;">Sadə (${SIMPLE_WHOLESALE_IDS.size})</button>
          <button class="${wholesaleViewMode === 'ALL' ? 'btn-primary' : ''}" data-wsmode="ALL" style="padding:3px 10px;font-size:11px;">Hamısı (${HARDWARE_CATALOG.length})</button>
        </div>
      </div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
        ${catTabs}
      </div>
      <table class="data-table">
        <thead><tr><th>Model</th><th>Növ</th><th>Qiymət</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-wsmode]').forEach((b) => {
    b.addEventListener('click', () => {
      wholesaleViewMode = (b.dataset.wsmode as 'SIMPLE' | 'ALL') ?? 'SIMPLE';
      renderWholesaleModal(container, multipliers, player, onBuyPart, onBuySupply);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-wscat]').forEach((b) => {
    b.addEventListener('click', () => {
      activeWholesaleCat = (b.dataset.wscat as PartCategory | 'ALL') ?? 'ALL';
      renderWholesaleModal(container, multipliers, player, onBuyPart, onBuySupply);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-ws]').forEach((b) => {
    b.addEventListener('click', () => {
      onBuyPart(b.dataset.ws ?? '', Number(b.dataset.price ?? 0));
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-sup]').forEach((b) => {
    b.addEventListener('click', () => {
      const [kind, cost] = (b.dataset.sup ?? '').split(':');
      onBuySupply(kind as 'thermalPaste' | 'capacitors' | 'mosfets', Number(cost));
    });
  });
}

export interface ShadyDealTerms {
  price: number;
  marketValue: number;
  fineAmount: number;
  raidChance: number;
  isHeavilyDamaged: boolean;
}

export function getShadyDealTerms(
  it: HardwareItem,
  multipliers: Record<PartCategory, number>,
  dealerId = 'gpu'
): ShadyDealTerms {
  const sp = getSpec(it.disguisedAsSpecId ?? it.specId);
  const mult = multipliers[sp.category] ?? 1.0;
  const marketValue = Math.max(100, Math.round(sp.basePrice * mult));
  const isHeavilyDamaged =
    it.condition <= 45 ||
    it.fault === 'BURNT_VRM' ||
    it.fault === 'BLOWN_CAPACITOR' ||
    it.fault === 'CORRUPT_BIOS';
  const price = Math.max(
    isHeavilyDamaged ? 25 : 35,
    Math.round(estimateItemMarketValue(it, multipliers, false) * (isHeavilyDamaged ? 0.22 : 0.35))
  );
  // Dynamic raid probability around ~50% (40%..60%)
  const baseChance =
    dealerId === 'gpu'
      ? 0.55
      : dealerId === 'cpu'
        ? 0.5
        : dealerId === 'core'
          ? 0.45
          : 0.4;
  const raidChance = Math.min(0.65, Math.max(0.35, baseChance + (isHeavilyDamaged ? -0.05 : 0.05)));
  // Heavy penalty: 1.5x true market value (e.g. 10,000 market -> 15,000 fine)
  const fineAmount = Math.round(marketValue * 1.5);
  return { price, marketValue, fineAmount, raidChance, isHeavilyDamaged };
}

export function renderShadyDealerModal(
  container: HTMLElement,
  items: HardwareItem[],
  player: PlayerState,
  multipliers: Record<PartCategory, number>,
  onBuy: (uid: string, price: number) => void,
  dealerTitle = 'Gecə Bazarı',
  dealerId = 'gpu'
): void {
  const rows = items
    .map((it) => {
      const sp = getSpec(it.disguisedAsSpecId ?? it.specId);
      const t = getShadyDealTerms(it, multipliers, dealerId);
      const pct = Math.round(t.raidChance * 100);
      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <img src="${getPartPhotoUrl(getPartPhotoKey(sp.category))}" class="part-mini-thumb" alt="" draggable="false" />
              <strong>${sp.name}</strong>
              ${t.isHeavilyDamaged ? '<span class="tag warn">Xarab</span>' : '<span class="tag ok">Sağlam</span>'}
            </div>
          </td>
          <td class="mono" style="color:var(--accent-green);font-weight:700;">${t.price.toLocaleString('en-US')} ₼</td>
          <td class="mono" style="color:#9aa7b6;">${t.marketValue.toLocaleString('en-US')} ₼</td>
          <td class="mono" style="color:${pct >= 50 ? '#ff6b6b' : '#f2cc72'};font-weight:700;">${pct}%</td>
          <td class="mono" style="color:#ff6b6b;font-weight:700;">-${t.fineAmount.toLocaleString('en-US')} ₼</td>
          <td><button class="btn-danger" data-shady="${it.uid}" data-price="${t.price}" ${player.cash < t.price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="box" style="border-color:var(--accent-danger);">
      <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;">
        <span>${dealerTitle}</span>
        <span class="tag bad">POLİS REYDİ · 1.5× CƏRİMƏ</span>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead><tr><th>Model</th><th>Qiymət</th><th>Bazar</th><th>Risk</th><th>Cərimə</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6">Bitdi</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-shady]').forEach((b) => {
    b.addEventListener('click', () => {
      onBuy(b.dataset.shady ?? '', Number(b.dataset.price ?? 0));
    });
  });
}

export function renderRivalShopModal(
  container: HTMLElement,
  plot: ShopPlot,
  listings: PublicListing[],
  player: PlayerState,
  onBuyListing: (listingId: string) => void
): void {
  const rows = listings
    .map((l) => {
      if (l.assembledPc) {
        const pc = l.assembledPc;
        return `
          <tr>
            <td>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <img src="${getPartPhotoUrl('case')}" class="part-mini-thumb" alt="" draggable="false" />
                <strong>${escapeHtml(pc.name)}</strong>
                <span class="tag ok">Hazır PC</span>
                <span class="mono" style="font-size:11px;color:#9aa7b6;">${pc.estFps1080p} FPS · ${pc.benchmarkScore} Xal</span>
              </div>
            </td>
            <td class="mono" style="color:var(--accent-green);">${l.price.toLocaleString('en-US')} ₼</td>
            <td><button class="btn-success" data-buy="${l.id}" ${player.cash < l.price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
          </tr>
        `;
      }
      if (!l.item) return '';
      const sp = getSpec(l.item.disguisedAsSpecId ?? l.item.specId);
      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <img src="${getPartPhotoUrl(getPartPhotoKey(sp.category))}" class="part-mini-thumb" alt="" draggable="false" />
              <strong>${escapeHtml(sp.name)}</strong>
              <span class="mono" style="font-size:11px;color:#9aa7b6;">${l.item.condition}%</span>
            </div>
          </td>
          <td class="mono" style="color:var(--accent-green);">${l.price.toLocaleString('en-US')} ₼</td>
          <td><button class="btn-success" data-buy="${l.id}" ${player.cash < l.price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="box">
      <div class="box-title">${escapeHtml(censorProfanity(plot.branchName))}</div>
      <table class="data-table">
        <thead><tr><th>Məhsul</th><th>Qiymət</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="3">Boşdur</td></tr>'}</tbody>
      </table>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => {
    b.addEventListener('click', () => onBuyListing(b.dataset.buy ?? ''));
  });
}

export function renderNavigationModal(
  container: HTMLElement,
  ownPlot: ShopPlot | undefined,
  activeLabel: string | null,
  onPick: (dest: 'WHOLESALE' | 'BANK' | 'OWN_SHOP' | 'BACK_ALLEY' | 'PARK' | 'CLEAR') => void
): void {
  container.innerHTML = `
    <div class="box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="box-title">Haraya Yol Göstərilsin?</div>
      <button class="btn-primary" data-nav="WHOLESALE" style="text-align:left;padding:10px 12px;">
        <strong>Topdan Anbar</strong>
        <div style="font-size:11px;font-weight:400;opacity:0.9;">Termopasta, kondensator, MOSFET və təzə detallar</div>
      </button>
      <button data-nav="BANK" style="text-align:left;padding:10px 12px;border-color:#f59e0b;">
        <strong>Bank</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Oyunçulara pul göndər və 0% faizlə pul al</div>
      </button>
      <button data-nav="OWN_SHOP" style="text-align:left;padding:10px 12px;">
        <strong>${ownPlot ? escapeHtml(censorProfanity(ownPlot.branchName)) : 'Öz Dükanın'}</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Kassa, Test Stendi, PC Yığımı və vitrin</div>
      </button>
      <button data-nav="PARK" style="text-align:left;padding:10px 12px;border-color:var(--accent-green);">
        <strong>Məhəllə Parkı</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Bəxt Çarxı, Arkada, Kafe, Tir əyləncələri</div>
      </button>
      <button data-nav="BACK_ALLEY" style="text-align:left;padding:10px 12px;">
        <strong>Arxa Küçə Bazarı</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">20:00+ · Ucuz gizli mallar · Reyd riski</div>
      </button>
      ${
        activeLabel
          ? `<button class="btn-danger" data-nav="CLEAR" style="margin-top:4px;">Yol Göstəricisini Söndür (${activeLabel})</button>`
          : ''
      }
    </div>
  `;
  container.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach((b) => {
    b.addEventListener('click', () =>
      onPick(b.dataset.nav as 'WHOLESALE' | 'BANK' | 'OWN_SHOP' | 'BACK_ALLEY' | 'PARK' | 'CLEAR')
    );
  });
}

export function renderNetworkModal(
  container: HTMLElement,
  supabase: SupabaseService,
  status: NetworkStatus,
  username: string,
  onConnect: (url: string, key: string) => Promise<void>,
  onLogout: () => Promise<void>,
  onRenameUsername: (newName: string) => Promise<void>
): void {
  const saved = supabase.getSavedConfig();
  container.innerHTML = `
    <div class="box" style="display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <div style="font-size:11px;color:#9aa7b6;">Aktiv hesab</div>
          <strong class="mono">@${escapeHtml(censorProfanity(username))}</strong>
        </div>
        <button class="btn-danger" id="btn-account-logout">Hesabdan Çıx</button>
      </div>
      <form id="account-rename-form" style="display:flex;gap:6px;">
        <input id="inp-new-username" type="text" maxlength="18" value="${escapeHtml(username)}" placeholder="Yeni oyunçu adı (3-18)" style="flex:1;min-width:0;padding:6px 8px;" />
        <button type="submit" class="btn-primary" id="btn-save-username" style="padding:6px 11px;white-space:nowrap;">Adı Dəyiş</button>
      </form>
    </div>
    <div class="box">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span class="tag ${status.connected ? 'ok' : 'warn'}">${status.label}</span>
        <span class="mono" style="font-size:11px;">Oyunçu: ${status.onlinePlayers}</span>
      </div>
      ${status.error ? `<div style="color:#ff8a87;font-size:11px;margin-bottom:8px;">${status.error}</div>` : ''}
      <div style="display:flex;flex-direction:column;gap:6px;">
        <input id="inp-sb-url" type="text" value="${saved.url}" placeholder="Supabase Project URL" style="width:100%;padding:7px 8px;" />
        <input id="inp-sb-key" type="text" value="${saved.anonKey}" placeholder="Supabase Anon Key" style="width:100%;padding:7px 8px;" />
        <div style="display:flex;gap:6px;">
          <button class="btn-primary" id="btn-sb-connect" style="flex:1;">Qoşul</button>
          <button id="btn-sb-clear">Yerli Rejim</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-account-logout')?.addEventListener('click', () => {
    void onLogout();
  });
  container.querySelector('#account-rename-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = container.querySelector<HTMLInputElement>('#inp-new-username');
    const btn = container.querySelector<HTMLButtonElement>('#btn-save-username');
    const val = inp?.value.trim() ?? '';
    if (!val) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Dəyişilir...';
    }
    await onRenameUsername(val);
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Adı Dəyiş';
    }
  });
  container.querySelector('#btn-sb-connect')?.addEventListener('click', () => {
    const url = (container.querySelector('#inp-sb-url') as HTMLInputElement).value;
    const key = (container.querySelector('#inp-sb-key') as HTMLInputElement).value;
    void onConnect(url, key);
  });
  container.querySelector('#btn-sb-clear')?.addEventListener('click', () => {
    void onConnect('', '');
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderLeaderboardModal(
  container: HTMLElement,
  entries: LeaderboardEntry[],
  currentUsername: string,
  onlineUsernames: Set<string>,
  loading: boolean,
  onRefresh: () => void,
  friendStatuses?: Map<string, 'FRIEND' | 'PENDING'>,
  onAddFriend?: (username: string) => void
): void {
  const rows = entries
    .map((e, idx) => {
      const lower = e.username.trim().toLowerCase();
      const isMe = lower === currentUsername.trim().toLowerCase();
      const isOnline = onlineUsernames.has(lower);
      const rank = idx + 1;
      const rankColor =
        rank === 1 ? '#f2cc72' : rank === 2 ? '#cbd5e1' : rank === 3 ? '#d9822b' : '#9aa7b6';
      const dotHtml = isOnline
        ? `<span title="Online" style="display:inline-block;width:7px;height:7px;background:#2ea043;margin-left:5px;vertical-align:middle;"></span>`
        : '';
      const fStatus = friendStatuses?.get(lower);
      const friendCell = isMe
        ? `<span class="tag ok">Sən</span>`
        : fStatus === 'FRIEND'
          ? `<span class="tag ok">Dost</span>`
          : fStatus === 'PENDING'
            ? `<span class="tag warn">Gözləyir</span>`
            : `<button class="btn-primary" data-lb-add="${escapeHtml(e.username)}" style="padding:3px 7px;font-size:10.5px;">+ Dost</button>`;
      return `
        <tr style="${isMe ? 'background:rgba(217,130,43,0.14);' : ''}">
          <td class="mono" style="font-weight:700;color:${rankColor};">#${rank}</td>
          <td>
            <div class="lb-player-cell">
              ${renderSkinHeadAvatarHtml(e.skinId, 26)}
              <strong>${escapeHtml(censorProfanity(e.username))}</strong>${dotHtml}
            </div>
          </td>
          <td class="mono" style="color:var(--accent-copper);font-weight:700;">${e.score.toLocaleString('az-AZ')}</td>
          <td class="mono">${e.branchesCount}</td>
          <td class="mono">${e.pcsBuilt}</td>
          <td class="mono">${e.repairedCount}</td>
          <td class="mono">${e.reputation}</td>
          <td class="mono">${e.cash.toLocaleString('az-AZ')} ₼</td>
          <td>${friendCell}</td>
        </tr>
      `;
    })
    .join('');

  const season = getCurrentSeasonInfo();
  const seasonCountdown = formatCountdownAz(season.remainingMs);

  container.innerHTML = `
    <div class="box" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 12px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="tag warn" style="font-size:11.5px;padding:4px 9px;">Mövsüm #${season.seasonId} · Sıfırlanmaya: <strong class="mono">${seasonCountdown}</strong></span>
        <button id="btn-lb-info" class="lb-info-icon-btn" type="button" title="Xal və Həftəlik Sıfırlanma Məlumatı" aria-label="Xal hesablama məlumatı">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="6.8" stroke="currentColor" stroke-width="1.5"/>
            <rect x="7.2" y="7" width="1.6" height="4.8" rx="0.8" fill="currentColor"/>
            <circle cx="8" cy="4.7" r="1" fill="currentColor"/>
          </svg>
        </button>
      </div>
      <button class="btn-primary" id="btn-lb-refresh" ${loading ? 'disabled' : ''} style="padding:4px 10px;font-size:11.5px;">
        ${loading ? 'Yüklənir...' : 'Yenilə'}
      </button>
    </div>

    <div class="box" id="lb-info-panel" style="display:none;padding:10px 12px;border-color:rgba(56,189,248,0.42);">
      <div class="box-title" style="margin-bottom:6px;">Xal Hesablama və Həftəlik Mövsüm</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:11.5px;color:var(--text-secondary);">
        <span>Filial: <strong class="mono" style="color:var(--text-primary);">+250</strong></span>
        <span>Hazır PC: <strong class="mono" style="color:var(--text-primary);">+90</strong></span>
        <span>Saxta GPU ifşası: <strong class="mono" style="color:var(--text-primary);">+60</strong></span>
        <span>Təmir: <strong class="mono" style="color:var(--text-primary);">+40</strong></span>
        <span>Satış: <strong class="mono" style="color:var(--text-primary);">+15</strong></span>
        <span>Yoxlama (Test): <strong class="mono" style="color:var(--text-primary);">+10</strong></span>
      </div>
      <div style="margin-top:7px;font-size:11.5px;color:var(--text-muted);line-height:1.45;">
        Hər bazar ertəsi (00:00 UTC) 500 xaldan yuxarı oyunçular pilləli şəkildə yeni mövsüm bazasına düşür (500 / 1.5K / 7.5K / 35K / 150K / 350K) və kəsilən xalların əvəzində kassaya pul mükafatı verilir.
      </div>
    </div>

    <div class="box" style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Oyunçu</th>
            <th>Xal</th>
            <th>Filial</th>
            <th>PC</th>
            <th>Təmir</th>
            <th>Etibar</th>
            <th>Kassa</th>
            <th>Dost</th>
          </tr>
        </thead>
        <tbody>
          ${
            loading && entries.length === 0
              ? '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);">Yüklənir...</td></tr>'
              : rows || '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);">Hələ qeydiyyatlı oyunçu yoxdur</td></tr>'
          }
        </tbody>
      </table>
    </div>
  `;

  container.querySelector('#btn-lb-refresh')?.addEventListener('click', onRefresh);
  container.querySelector('#btn-lb-info')?.addEventListener('click', () => {
    const panel = container.querySelector<HTMLElement>('#lb-info-panel');
    if (panel) {
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    }
  });
  if (onAddFriend) {
    container.querySelectorAll<HTMLButtonElement>('[data-lb-add]').forEach((b) => {
      b.addEventListener('click', () => {
        const name = b.dataset.lbAdd;
        if (name) onAddFriend(name);
      });
    });
  }
}
