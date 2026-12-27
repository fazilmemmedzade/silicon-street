import { HARDWARE_CATALOG, getSpec } from '../data/hardwareCatalog';
import { DISTRICT_LABELS_AZ } from '../data/neighborhoodMap';
import {
  AuctionLot,
  HardwareItem,
  LeaderboardEntry,
  NetworkStatus,
  PartCategory,
  PlayerState,
  PublicListing,
  ShopPlot,
} from '../types/models';
import { estimateItemMarketValue } from '../systems/DiagnosticsSystem';
import { SupabaseService } from '../net/SupabaseService';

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
    onReleaseBranch: (plotId: number) => void;
    onHireStaff: (plotId: number, role: 'cashier' | 'technician' | 'manager') => void;
    onFireStaff: (plotId: number, role: 'cashier' | 'technician' | 'manager') => void;
    onTestItem: (uid: string) => void;
    onPutOnShelf: (uid: string, plotId: number, price: number, isPc: boolean) => void;
    onRemoveFromShelf: (uid: string, isPc: boolean) => void;
    onQuickSell: (uid: string, price: number, isPc: boolean) => void;
    onCalloutJob: () => void;
    onTakeLoan: () => void;
    onRenameBranch: (plotId: number, name: string) => void;
    onTeleportPlot: (plotId: number) => void;
  }
): void {
  const playerPlots = plots.filter((p) => p.isPlayerOwned);
  const freePlots = plots.filter((p) => !p.ownerId);
  const lowCash = player.cash < 120;

  const tabHeader = `
    <div class="tabs">
      <button class="tab-btn ${activeTab === 'BRANCHES' ? 'active' : ''}" data-tab="BRANCHES">Filiallar (${playerPlots.length})</button>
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
        return `
          <tr>
            <td>
              <strong>${p.branchName}</strong>
              <div style="font-size:10px;color:#9aa7b6;">${DISTRICT_LABELS_AZ[p.district]}</div>
            </td>
            <td class="mono">${used}/${p.maxShelves}</td>
            <td class="mono">${p.trafficMultiplier.toFixed(1)}x</td>
            <td class="mono">${p.rentPerDay} ₼</td>
            <td class="mono" style="color:${profit >= 0 ? 'var(--accent-green)' : 'var(--accent-danger)'};">${profit} ₼</td>
            <td style="display:flex;gap:4px;">
              <button data-release-branch="${p.plotId}" title="İcarədən burax (pul qaytarılmır, yenidən almaq lazımdır)" style="padding:3px 7px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">Burax</button>
              <button data-tp="${p.plotId}" style="padding:3px 8px;font-size:11px;">Get</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const rentRows = freePlots
      .map(
        (p) => `
          <tr>
            <td><strong>${p.title}</strong><div style="font-size:10px;color:#9aa7b6;">${DISTRICT_LABELS_AZ[p.district]}</div></td>
            <td class="mono">${p.trafficMultiplier.toFixed(1)}x</td>
            <td class="mono">${p.maxShelves} rəf</td>
            <td class="mono">${p.rentPerDay} ₼/g</td>
            <td class="mono">${p.purchaseDeposit} ₼</td>
            <td>
              <button class="btn-primary" data-rent="${p.plotId}" ${player.cash < p.purchaseDeposit ? 'disabled' : ''} style="padding:3px 8px;font-size:11px;">
                Aç
              </button>
            </td>
          </tr>
        `
      )
      .join('');

    body = `
      <div class="box">
        <div class="box-title">Sizin Filiallar</div>
        <table class="data-table">
          <thead><tr><th>Filial</th><th>Vitrin</th><th>Axın</th><th>İcarə</th><th>Mənfəət</th><th></th></tr></thead>
          <tbody>${ownedRows}</tbody>
        </table>
      </div>
      <div class="box">
        <div class="box-title">Boş Obyektlər</div>
        <table class="data-table">
          <thead><tr><th>Obyekt</th><th>Axın</th><th>Vitrin</th><th>İcarə</th><th>Depozit</th><th></th></tr></thead>
          <tbody>${rentRows || '<tr><td colspan="6">Boş yer yoxdur</td></tr>'}</tbody>
        </table>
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
                    ${p.branchName} <span class="mono">(${used}/${p.maxShelves})</span>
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
        const marketCleanPrice = Math.round(sp.basePrice * mult * (item.condition >= 85 ? 1.0 : 0.92));
        const recPrice =
          item.fault === 'NONE'
            ? Math.max(15, marketCleanPrice)
            : estimateItemMarketValue(item, multipliers, true);
        const quickSellPrice = Math.max(15, Math.round(recPrice * 0.78));
        const onShelf = Boolean(item.shelfPrice);
        const shelfPlot = onShelf ? playerPlots.find((p) => p.plotId === item.branchPlotId) : undefined;
        return `
          <tr>
            <td>
              <strong>${sp.name}</strong> <span class="mono" style="font-size:11px;color:#9aa7b6;">${item.condition}%</span>
              ${shelfPlot ? `<div style="font-size:10px;color:var(--accent-green);">Vitrin: ${shelfPlot.branchName}</div>` : ''}
            </td>
            <td>
              ${item.fault !== 'NONE' && item.isTested ? `<span class="tag bad">Xarab</span>` : item.isTested ? `<span class="tag ok">Təmiz</span>` : `<span class="tag warn">?</span>`}
              ${item.undocumented ? `<span class="tag bad">Gizli</span>` : ''}
            </td>
            <td class="mono">${item.costBasis} ₼</td>
            <td class="mono">${onShelf ? `${item.shelfPrice} ₼` : `${recPrice} ₼`}</td>
            <td style="display:flex;gap:4px;">
              <button data-test="${item.uid}" style="padding:3px 7px;font-size:11px;">Test</button>
              ${
                onShelf
                  ? `<button data-unshelf="${item.uid}" style="padding:3px 7px;font-size:11px;">Götür</button>`
                  : `<button class="btn-success" data-shelf="${item.uid}" data-rec="${recPrice}" style="padding:3px 7px;font-size:11px;">Vitrin</button>`
              }
              <button data-qsell="${item.uid}" data-qprice="${quickSellPrice}" title="Dərhal topdançılara sat" style="padding:3px 7px;font-size:11px;">Sat (${quickSellPrice}₼)</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const pcRows = player.assembledPCs
      .map((pc) => {
        let partsMarketValue = 0;
        for (const part of Object.values(pc.parts)) {
          if (!part) continue;
          const sp = getSpec(part.specId);
          partsMarketValue += Math.round(sp.basePrice * Math.max(1.0, multipliers[sp.category] ?? 1));
        }
        const rec = Math.max(Math.round(partsMarketValue * 1.28), Math.round(pc.costBasis * 1.25));
        const shelfPlot = pc.shelfPrice ? playerPlots.find((p) => p.plotId === pc.branchPlotId) : undefined;
        return `
          <tr>
            <td>
              <strong>${pc.name}</strong> <span class="mono" style="font-size:11px;color:#9aa7b6;">${pc.estFps1080p} FPS</span>
              ${shelfPlot ? `<div style="font-size:10px;color:var(--accent-green);">Vitrin: ${shelfPlot.branchName}</div>` : ''}
            </td>
            <td>${pc.stabilityRisk >= 0.35 ? `<span class="tag bad">Risk</span>` : `<span class="tag ok">OK</span>`}</td>
            <td class="mono">${pc.costBasis} ₼</td>
            <td class="mono">${pc.shelfPrice ? `${pc.shelfPrice} ₼` : `${rec} ₼`}</td>
            <td>
              ${
                pc.shelfPrice
                  ? `<button data-unpc="${pc.uid}" style="padding:3px 7px;font-size:11px;">Götür</button>`
                  : `<button class="btn-primary" data-pcshelf="${pc.uid}" data-rec="${rec}" style="padding:3px 7px;font-size:11px;">Vitrin</button>`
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
    const renderStaffCard = (
      p: ShopPlot,
      role: 'cashier' | 'technician' | 'manager',
      title: string,
      salary: number,
      hirePrice: number,
      desc: string
    ) => {
      const hired = Boolean(p.staff[role]);
      const actionHtml = !hired
        ? `<button class="btn-primary" data-hire="${p.plotId}:${role}" ${player.cash < hirePrice ? 'disabled' : ''}>İşə götür · ${hirePrice} ₼</button>`
        : `<button data-fire-staff="${p.plotId}:${role}" style="border-color:var(--accent-danger);color:#ff9b98;">İşdən çıxar</button>`;
      return `
        <div style="padding:8px;background:var(--bg-panel);border:1px solid ${hired ? 'var(--accent-green)' : 'var(--border-subtle)'};display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
            <strong style="font-size:12.5px;">${title}</strong>
            ${hired ? '<span class="tag ok">İşləyir</span>' : ''}
          </div>
          <div class="mono" style="font-size:11px;color:var(--accent-copper);">${salary} ₼/g</div>
          <span style="font-size:11px;color:#9aa7b6;line-height:1.35;">${desc}</span>
          ${actionHtml}
        </div>
      `;
    };

    body = `
      <div style="font-size:11.5px;color:#9aa7b6;margin-bottom:8px;padding:6px 10px;background:var(--bg-panel);border:1px solid var(--border-subtle);">
        Buraxılan filial və ya işdən çıxarılan işçi tam silinir (pul qaytarılmır). Yenidən lazım olsa sıfırdan almaq lazımdır.
      </div>
      ${playerPlots
        .map(
          (p) => `
          <div class="box">
            <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;">
              <span>${p.branchName}</span>
              <span class="mono" style="font-size:11px;color:#9aa7b6;">İcarə: ${p.rentPerDay} ₼/g</span>
            </div>
            <div class="grid-3">
              ${renderStaffCard(p, 'cashier', 'Kassir', 80, 250, 'Vitrin və PC-ləri avto satır, kassadakı ALIR müştərilərini yola salır, səbri qoruyur.')}
              ${renderStaffCard(p, 'technician', 'Usta', 110, 400, 'Anbardakı detalları avto yoxlayıb təmir edir, saxtanı tapır, TƏMİR müştərisini icra edir.')}
              ${renderStaffCard(p, 'manager', 'Müdir', 150, 600, '+45% müştəri axını, +15% satış bonusu, 15% icarə/maaş endirimi.')}
            </div>
          </div>`
        )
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
  container.querySelectorAll<HTMLButtonElement>('[data-release-branch]').forEach((b) => {
    b.addEventListener('click', () => actions.onReleaseBranch(Number(b.dataset.releaseBranch)));
  });
  container.querySelectorAll<HTMLButtonElement>('[data-hire]').forEach((b) => {
    b.addEventListener('click', () => {
      const [pid, role] = (b.dataset.hire ?? '').split(':');
      actions.onHireStaff(Number(pid), role as 'cashier' | 'technician' | 'manager');
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-fire-staff]').forEach((b) => {
    b.addEventListener('click', () => {
      const [pid, role] = (b.dataset.fireStaff ?? '').split(':');
      actions.onFireStaff(Number(pid), role as 'cashier' | 'technician' | 'manager');
    });
  });
}

let activeWholesaleCat: PartCategory | 'ALL' = 'ALL';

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

  const filtered =
    activeWholesaleCat === 'ALL'
      ? HARDWARE_CATALOG
      : HARDWARE_CATALOG.filter((sp) => sp.category === activeWholesaleCat);

  const rows = filtered.map((sp) => {
    const price = Math.round(sp.basePrice * (multipliers[sp.category] ?? 1) * 0.92);
    const meta =
      sp.socket ??
      sp.ramType ??
      (sp.psuWatts ? `${sp.psuWatts}W` : sp.formFactor ?? (sp.gpuLengthMm ? `${sp.gpuLengthMm}mm` : sp.storageGb ? `${sp.storageGb}GB` : ''));
    return `
      <tr>
        <td><strong>${sp.name}</strong> <span style="font-size:11px;color:#9aa7b6;">${meta}</span></td>
        <td class="mono">${WS_SHORT_CAT[sp.category]}</td>
        <td class="mono">${price} ₼</td>
        <td><button class="btn-primary" data-ws="${sp.id}" data-price="${price}" ${player.cash < price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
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
      <div class="box-title">Zavod Detalları</div>
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px;">
        ${catTabs}
      </div>
      <table class="data-table">
        <thead><tr><th>Model</th><th>Növ</th><th>Qiymət</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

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

export function renderAuctionModal(
  container: HTMLElement,
  lot: AuctionLot | null,
  player: PlayerState,
  onBid: (amount: number) => void,
  onForceStart: () => void
): void {
  if (!lot || lot.status !== 'LIVE') {
    container.innerHTML = `
      <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <span>Növbəti hərrac: <strong>14:00</strong></span>
        <button class="btn-primary" id="btn-start-auc-now">İndi Aç</button>
      </div>
    `;
    container.querySelector('#btn-start-auc-now')?.addEventListener('click', onForceStart);
    return;
  }

  const nextBid = lot.currentBid + 60;
  container.innerHTML = `
    <div class="box" style="border-color:var(--accent-copper);">
      <div class="box-title">${lot.title}</div>
      <div style="margin-bottom:8px;display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--text-secondary);">
        ${lot.manifestClues.map((c) => `<div>· ${c}</div>`).join('')}
      </div>
      <div class="grid-3">
        <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);">
          <div style="font-size:10px;color:#9aa7b6;">Təklif</div>
          <div class="mono" style="font-size:16px;font-weight:700;color:var(--accent-green);">${lot.currentBid} ₼</div>
        </div>
        <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);">
          <div style="font-size:10px;color:#9aa7b6;">Lider</div>
          <div class="mono" style="font-size:13px;font-weight:700;">${lot.highestBidderName}</div>
        </div>
        <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);">
          <div style="font-size:10px;color:#9aa7b6;">Vaxt</div>
          <div class="mono" style="font-size:16px;font-weight:700;color:var(--accent-copper);">${Math.max(0, Math.ceil(lot.timeRemainingSec))}s</div>
        </div>
      </div>
      <div style="margin-top:8px;display:flex;gap:6px;">
        <button class="btn-primary" id="btn-bid-60" ${player.cash < nextBid ? 'disabled' : ''} style="flex:1;">${nextBid} ₼ (+60)</button>
        <button id="btn-bid-150" ${player.cash < lot.currentBid + 150 ? 'disabled' : ''}>${lot.currentBid + 150} ₼ (+150)</button>
      </div>
    </div>
  `;

  container.querySelector('#btn-bid-60')?.addEventListener('click', () => onBid(nextBid));
  container.querySelector('#btn-bid-150')?.addEventListener('click', () => onBid(lot.currentBid + 150));
}

export function renderShadyDealerModal(
  container: HTMLElement,
  items: HardwareItem[],
  player: PlayerState,
  multipliers: Record<PartCategory, number>,
  onBuy: (uid: string, price: number) => void
): void {
  const rows = items
    .map((it) => {
      const sp = getSpec(it.disguisedAsSpecId ?? it.specId);
      const price = Math.max(40, Math.round(estimateItemMarketValue(it, multipliers, false) * 0.46));
      return `
        <tr>
          <td><strong>${sp.name}</strong> <span class="tag bad">Gizli</span></td>
          <td class="mono">${price} ₼</td>
          <td><button class="btn-danger" data-shady="${it.uid}" data-price="${price}" ${player.cash < price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="box" style="border-color:var(--accent-danger);">
      <div class="box-title">Gecə Bazarı (Reyd riski var)</div>
      <table class="data-table">
        <thead><tr><th>Model</th><th>Qiymət</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="3">Bitdi</td></tr>'}</tbody>
      </table>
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
      const sp = getSpec(l.item.disguisedAsSpecId ?? l.item.specId);
      return `
        <tr>
          <td><strong>${sp.name}</strong> <span class="mono" style="font-size:11px;color:#9aa7b6;">${l.item.condition}%</span></td>
          <td class="mono" style="color:var(--accent-green);">${l.price} ₼</td>
          <td><button class="btn-success" data-buy="${l.id}" ${player.cash < l.price ? 'disabled' : ''} style="padding:3px 10px;font-size:11px;">Al</button></td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="box">
      <div class="box-title">${plot.branchName}</div>
      <table class="data-table">
        <thead><tr><th>Detal</th><th>Qiymət</th><th></th></tr></thead>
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
  onPick: (dest: 'WHOLESALE' | 'OWN_SHOP' | 'CUSTOMS' | 'BACK_ALLEY' | 'CLEAR') => void
): void {
  container.innerHTML = `
    <div class="box" style="display:flex;flex-direction:column;gap:8px;">
      <div class="box-title">Haraya Yol Göstərilsin?</div>
      <button class="btn-primary" data-nav="WHOLESALE" style="text-align:left;padding:10px 12px;">
        <strong>Topdan Anbar</strong>
        <div style="font-size:11px;font-weight:400;opacity:0.9;">Termopasta, kondensator, MOSFET və təzə detallar</div>
      </button>
      <button data-nav="OWN_SHOP" style="text-align:left;padding:10px 12px;">
        <strong>${ownPlot ? ownPlot.branchName : 'Öz Dükanın'}</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Kassa, Test Stendi, PC Yığımı və vitrin</div>
      </button>
      <button data-nav="CUSTOMS" style="text-align:left;padding:10px 12px;">
        <strong>Gömrük Meydanı</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Saat 14:00 canlı konteyner hərracı</div>
      </button>
      <button data-nav="BACK_ALLEY" style="text-align:left;padding:10px 12px;">
        <strong>Arxa Küçə Bazarı</strong>
        <div style="font-size:11px;font-weight:400;color:var(--text-secondary);">Saat 20:00 sonrası ucuz gizli mallar</div>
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
      onPick(b.dataset.nav as 'WHOLESALE' | 'OWN_SHOP' | 'CUSTOMS' | 'BACK_ALLEY' | 'CLEAR')
    );
  });
}

export function renderNetworkModal(
  container: HTMLElement,
  supabase: SupabaseService,
  status: NetworkStatus,
  username: string,
  onConnect: (url: string, key: string) => Promise<void>,
  onLogout: () => Promise<void>
): void {
  const saved = supabase.getSavedConfig();
  container.innerHTML = `
    <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
      <div>
        <div style="font-size:11px;color:#9aa7b6;">Aktiv hesab</div>
        <strong class="mono">@${username}</strong>
      </div>
      <button class="btn-danger" id="btn-account-logout">Hesabdan Çıx</button>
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
  onSendMoney?: (targetUsername: string, amount: number) => void,
  playerCash = 0
): void {
  const myRank = entries.findIndex((e) => e.username.toLowerCase() === currentUsername.toLowerCase());
  const datalistOptions = entries
    .filter((e) => e.username.toLowerCase() !== currentUsername.toLowerCase())
    .map((e) => `<option value="${escapeHtml(e.username)}"></option>`)
    .join('');
  const rows = entries
    .map((e, idx) => {
      const isMe = e.username.toLowerCase() === currentUsername.toLowerCase();
      const isOnline = onlineUsernames.has(e.username.trim().toLowerCase());
      const rank = idx + 1;
      const rankColor =
        rank === 1 ? '#f2cc72' : rank === 2 ? '#cbd5e1' : rank === 3 ? '#d9822b' : '#9aa7b6';
      const dotHtml = isOnline
        ? `<span title="Online" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#2ea043;box-shadow:0 0 6px rgba(46,160,67,0.85);margin-left:6px;vertical-align:middle;"></span>`
        : '';
      const transferBtn =
        !isMe && onSendMoney
          ? `<button class="btn-secondary btn-quick-transfer" data-transfer-to="${escapeHtml(e.username)}" style="padding:3px 8px;font-size:11px;">Pul at</button>`
          : '—';
      return `
        <tr style="${isMe ? 'background:rgba(217,130,43,0.14);' : ''}">
          <td class="mono" style="font-weight:700;color:${rankColor};">#${rank}</td>
          <td><strong>${escapeHtml(e.username)}</strong>${dotHtml}${isMe ? ` <span class="tag ok" style="margin-left:4px;">Sən</span>` : ''}</td>
          <td class="mono" style="color:var(--accent-copper);font-weight:700;">${e.score.toLocaleString('az-AZ')}</td>
          <td class="mono">${e.branchesCount}</td>
          <td class="mono">${e.pcsBuilt}</td>
          <td class="mono">${e.repairedCount}</td>
          <td class="mono">${e.reputation}</td>
          <td class="mono">${e.cash.toLocaleString('az-AZ')} ₼</td>
          <td>${transferBtn}</td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="box" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
      <div style="font-size:12px;">
        <strong>Real Online Oyunçular</strong> · Botlar daxil deyil
        ${myRank >= 0 ? ` · Sənin sıran: <strong class="mono" style="color:var(--accent-copper);">#${myRank + 1}</strong>` : ''}
      </div>
      <button class="btn-primary" id="btn-lb-refresh" ${loading ? 'disabled' : ''} style="padding:4px 10px;font-size:11.5px;">
        ${loading ? 'Yüklənir...' : 'Yenilə'}
      </button>
    </div>

    <div class="box" style="padding:8px 10px;">
      <div class="box-title">Xal Hesablama Sistemi (yalnız artan, əsla azalmır)</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:11.5px;color:var(--text-secondary);">
        <span>Filial: <strong class="mono" style="color:var(--text-primary);">+250</strong></span>
        <span>Hazır PC: <strong class="mono" style="color:var(--text-primary);">+90</strong></span>
        <span>Hərrac qələbəsi: <strong class="mono" style="color:var(--text-primary);">+80</strong></span>
        <span>Saxta GPU ifşası: <strong class="mono" style="color:var(--text-primary);">+60</strong></span>
        <span>Təmir: <strong class="mono" style="color:var(--text-primary);">+40</strong></span>
        <span>Satış: <strong class="mono" style="color:var(--text-primary);">+15</strong></span>
        <span>Yoxlama (Test): <strong class="mono" style="color:var(--text-primary);">+10</strong></span>
      </div>
      <div style="margin-top:4px;font-size:11px;color:var(--text-muted);">Kassa və etibar yalnız məlumat kimi göstərilir; pul xərcləmək və ya etibar itirmək xalı azaltmır.</div>
    </div>

    ${
      onSendMoney
        ? `
    <div class="box" style="padding:10px 12px;">
      <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <span>Pul Köçürməsi (Oyunçuya Pul At)</span>
        <span class="mono" style="font-size:11.5px;color:var(--text-secondary);">Kassan: <strong style="color:var(--accent-copper);">${playerCash.toLocaleString('az-AZ')} ₼</strong></span>
      </div>
      <form id="form-money-transfer" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px;">
        <input
          type="text"
          id="transfer-target-input"
          list="transfer-players-list"
          placeholder="Oyunçu adı (məs: Əli)"
          autocomplete="off"
          style="flex:1 1 160px;min-width:140px;padding:6px 9px;border-radius:6px;border:1px solid var(--border);background:var(--bg-elev);color:var(--text-primary);font-size:12.5px;"
        />
        <datalist id="transfer-players-list">${datalistOptions}</datalist>
        <input
          type="number"
          id="transfer-amount-input"
          min="1"
          step="1"
          placeholder="Məbləğ (₼)"
          style="width:120px;padding:6px 9px;border-radius:6px;border:1px solid var(--border);background:var(--bg-elev);color:var(--text-primary);font-size:12.5px;"
        />
        <button type="button" class="btn-secondary btn-preset-amount" data-amount="100" style="padding:5px 8px;font-size:11px;">100 ₼</button>
        <button type="button" class="btn-secondary btn-preset-amount" data-amount="500" style="padding:5px 8px;font-size:11px;">500 ₼</button>
        <button type="button" class="btn-secondary btn-preset-amount" data-amount="1000" style="padding:5px 8px;font-size:11px;">1000 ₼</button>
        <button type="submit" class="btn-primary" id="btn-send-money" style="padding:6px 12px;font-size:12px;">Pul Göndər</button>
      </form>
      <div style="margin-top:5px;font-size:11px;color:var(--text-muted);">Həmçinin çatda <code class="mono">/pul oyunçu məbləğ</code> yaza bilərsən.</div>
    </div>`
        : ''
    }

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
            <th>Köçürmə</th>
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

  if (onSendMoney) {
    const targetInput = container.querySelector('#transfer-target-input') as HTMLInputElement | null;
    const amountInput = container.querySelector('#transfer-amount-input') as HTMLInputElement | null;

    container.querySelectorAll('.btn-quick-transfer').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-transfer-to') ?? '';
        if (targetInput) targetInput.value = name;
        amountInput?.focus();
      });
    });

    container.querySelectorAll('.btn-preset-amount').forEach((btn) => {
      btn.addEventListener('click', () => {
        const amt = btn.getAttribute('data-amount') ?? '';
        if (amountInput) amountInput.value = amt;
      });
    });

    container.querySelector('#form-money-transfer')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const target = targetInput?.value.trim() ?? '';
      const amount = Math.floor(Number(amountInput?.value ?? 0));
      onSendMoney(target, amount);
    });
  }
}
