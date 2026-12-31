import {
  CATEGORY_BEGINNER_DESC_AZ,
  getPartTierInfo,
  getSpec,
  renderPartTierBadgeHtml,
} from '../data/hardwareCatalog';
import { getCategoryIcon, getPartPhotoUrl } from './Icons';
import {
  buildAssembledPC,
  estimateAssembledPcSalePrice,
  planOrderBuild,
  planUltimateBuild,
  resolveBuildWithInventory,
  validatePcBuild,
} from '../systems/PcBuilderSystem';
import { censorProfanity } from '../systems/ProfanityFilter';
import { soundEngine } from '../audio/SoundEngine';
import {
  AssembledPC,
  CustomerNPC,
  PartCategory,
  PcPartsMap,
  PlayerState,
} from '../types/models';

export interface PcBuilderContext {
  player: PlayerState;
  activeParts: PcPartsMap;
  marketMultipliers: Record<PartCategory, number>;
  orderCustomer?: CustomerNPC;
  onRefresh: () => void;
  onToast: (text: string, tone?: 'info' | 'ok' | 'danger') => void;
  onPcBuilt: (pc: AssembledPC, deliverToCustomer?: CustomerNPC) => void;
  onQuickBuyParts: (items: Array<{ category: PartCategory; specId: string; price: number }>) => void;
  onAutoBuildUltimate: (pcName: string, deliverToCustomer?: CustomerNPC) => void;
  onAutoBuildForOrder?: (pcName: string, orderCustomer: CustomerNPC) => void;
  onRepairItem?: (uid: string) => void;
  onRejectOrder?: (customer: CustomerNPC) => void;
  onNavigateWholesale?: () => void;
}

const SLOTS: Array<[PartCategory, string]> = [
  ['CPU', 'CPU'],
  ['MOTHERBOARD', 'Ana plata'],
  ['RAM', 'RAM'],
  ['GPU', 'GPU'],
  ['STORAGE', 'Disk'],
  ['PSU', 'Blok (PSU)'],
  ['CASE_COOLER', 'Korpus'],
];

const lastRenderedUids: Partial<Record<PartCategory, string | null>> = {};

function renderVisualPcRigHtml(
  activeParts: PcPartsMap,
  report: ReturnType<typeof validatePcBuild>,
  realErrors: string[],
  justAddedSlots: Set<PartCategory>
): string {
  const installedCount = SLOTS.filter(([cat]) => Boolean(activeParts[cat])).length;
  const poweredOn = installedCount === SLOTS.length && report.compatible;

  const errorSlots = new Set<PartCategory>();
  for (const err of realErrors) {
    if (err.startsWith('Soket:')) {
      errorSlots.add('CPU');
      errorSlots.add('MOTHERBOARD');
    } else if (err.startsWith('RAM:')) {
      errorSlots.add('RAM');
      errorSlots.add('MOTHERBOARD');
    } else if (err.includes('mATX korpusa')) {
      errorSlots.add('MOTHERBOARD');
      errorSlots.add('CASE_COOLER');
    } else if (err.startsWith('GPU uzundur')) {
      errorSlots.add('GPU');
      errorSlots.add('CASE_COOLER');
    }
  }
  for (const [cat] of SLOTS) {
    const item = activeParts[cat];
    if (
      item &&
      (item.fault === 'BURNT_VRM' ||
        item.fault === 'BLOWN_CAPACITOR' ||
        item.fault === 'CORRUPT_BIOS')
    ) {
      errorSlots.add(cat);
    }
  }

  let maxTier = 1;
  for (const [cat] of SLOTS) {
    const item = activeParts[cat];
    if (item) {
      const lv = getPartTierInfo(getSpec(item.specId)).level;
      if (lv > maxTier) maxTier = lv;
    }
  }
  const rigAccent =
    maxTier >= 5 ? '#c084fc' : maxTier === 4 ? '#f59e0b' : maxTier === 3 ? '#4ade80' : '#38bdf8';

  const slotClass = (cat: PartCategory, base: string): string => {
    const parts = ['pc-layer', base];
    parts.push(activeParts[cat] ? 'installed' : 'empty');
    if (errorSlots.has(cat)) parts.push('error');
    if (justAddedSlots.has(cat)) parts.push('just-added');
    return parts.join(' ');
  };

  const cpuSpec = activeParts.CPU ? getSpec(activeParts.CPU.specId) : null;
  const mbSpec = activeParts.MOTHERBOARD ? getSpec(activeParts.MOTHERBOARD.specId) : null;
  const ramSpec = activeParts.RAM ? getSpec(activeParts.RAM.specId) : null;
  const gpuSpec = activeParts.GPU ? getSpec(activeParts.GPU.specId) : null;
  const stSpec = activeParts.STORAGE ? getSpec(activeParts.STORAGE.specId) : null;
  const psuSpec = activeParts.PSU ? getSpec(activeParts.PSU.specId) : null;
  const ccSpec = activeParts.CASE_COOLER ? getSpec(activeParts.CASE_COOLER.specId) : null;

  const statusTag =
    realErrors.length > 0
      ? `<span class="tag bad">Uyğunsuzluq</span>`
      : poweredOn
        ? `<span class="tag ok">Hazırdır</span>`
        : installedCount === 0
          ? `<span class="tag">Boş</span>`
          : `<span class="tag warn">Yığılır</span>`;

  const dotsHtml = SLOTS.map(([cat]) => {
    const cls = errorSlots.has(cat) ? 'err' : activeParts[cat] ? 'filled' : '';
    return `<span class="pc-rig-dot ${cls}" title="${cat}"></span>`;
  }).join('');

  return `
    <div class="pc-rig-stage">
      <div class="pc-rig-header">
        <div class="pc-rig-progress">
          <span class="mono">${installedCount}/${SLOTS.length} detal</span>
          <div class="pc-rig-dots">${dotsHtml}</div>
        </div>
        ${statusTag}
      </div>
      <div class="pc-rig-canvas ${ccSpec ? 'has-case' : ''} ${poweredOn ? 'powered-on' : ''}" style="--rig-accent:${rigAccent};">
        <div class="pc-rig-power-led" title="${poweredOn ? 'Sistem hazırdır' : 'Bütün detallar seçilməyib'}"></div>

        <div class="${slotClass('CASE_COOLER', 'pc-layer-case')}" data-rig-slot="CASE_COOLER" title="${ccSpec ? ccSpec.name : 'Korpus seç'}">
          ${
            ccSpec
              ? `<img src="${getPartPhotoUrl('case')}" class="pc-layer-img fill-stretch" alt="" draggable="false" />`
              : `<span class="pc-empty-label pc-empty-case">Korpus</span>`
          }
        </div>

        <div class="${slotClass('PSU', 'pc-layer-psu')}" data-rig-slot="PSU" title="${psuSpec ? `${psuSpec.name} (${psuSpec.psuWatts ?? ''}W)` : 'Blok (PSU) seç'}">
          ${
            psuSpec
              ? `<img src="${getPartPhotoUrl('psu')}" class="pc-layer-img fill-cover" alt="" draggable="false" />`
              : `<span class="pc-empty-label">PSU</span>`
          }
        </div>

        <div class="${slotClass('MOTHERBOARD', 'pc-layer-mb')}" data-rig-slot="MOTHERBOARD" title="${mbSpec ? mbSpec.name : 'Ana plata seç'}">
          ${
            mbSpec
              ? `<img src="${getPartPhotoUrl('motherboard')}" class="pc-layer-img fill-stretch" alt="" draggable="false" />`
              : `<span class="pc-empty-label pc-empty-mb">Ana plata</span>`
          }
        </div>

        <div class="${slotClass('CPU', 'pc-layer-cpu')}" data-rig-slot="CPU" title="${cpuSpec ? cpuSpec.name : 'CPU seç'}">
          ${
            cpuSpec
              ? `<img src="${getPartPhotoUrl('cpu')}" class="pc-layer-img fill-contain" alt="" draggable="false" />`
              : `<span class="pc-empty-label">CPU</span>`
          }
        </div>

        <div class="${slotClass('RAM', 'pc-layer-ram')}" data-rig-slot="RAM" title="${ramSpec ? ramSpec.name : 'RAM seç'}">
          ${
            ramSpec
              ? `<img src="${getPartPhotoUrl('ram')}" class="pc-layer-img pc-ram-rot" alt="" draggable="false" /><img src="${getPartPhotoUrl('ram')}" class="pc-layer-img pc-ram-rot second" alt="" draggable="false" />`
              : `<span class="pc-empty-label">RAM</span>`
          }
        </div>

        <div class="${slotClass('STORAGE', 'pc-layer-storage')}" data-rig-slot="STORAGE" title="${stSpec ? stSpec.name : 'Disk seç'}">
          ${
            stSpec
              ? `<img src="${getPartPhotoUrl('storage')}" class="pc-layer-img fill-contain" alt="" draggable="false" />`
              : `<span class="pc-empty-label">Disk</span>`
          }
        </div>

        <div class="${slotClass('GPU', 'pc-layer-gpu')}" data-rig-slot="GPU" title="${gpuSpec ? gpuSpec.name : 'GPU seç'}">
          ${
            gpuSpec
              ? `<img src="${getPartPhotoUrl('gpu')}" class="pc-layer-img fill-contain" alt="" draggable="false" />`
              : `<span class="pc-empty-label">GPU</span>`
          }
        </div>
      </div>
    </div>
  `;
}

export function renderPcBuilderModal(container: HTMLElement, ctx: PcBuilderContext): void {
  const { player, activeParts, orderCustomer } = ctx;
  // Keep activeParts strictly synchronized with available (non-shelved) inventory items
  for (const [cat] of SLOTS) {
    const cur = activeParts[cat];
    if (!cur) continue;
    const live = player.inventory.find((i) => i.uid === cur.uid && !i.shelfPrice);
    activeParts[cat] = live ?? null;
  }
  const justAddedSlots = new Set<PartCategory>();
  for (const [cat] of SLOTS) {
    const uid = activeParts[cat]?.uid ?? null;
    if (uid && lastRenderedUids[cat] !== uid) {
      justAddedSlots.add(cat);
    }
    lastRenderedUids[cat] = uid;
  }
  const report = validatePcBuild(activeParts);
  const realErrors = report.hardErrors.filter((e) => !e.startsWith('Seçilməyib:'));
  const visualRigHtml = renderVisualPcRigHtml(activeParts, report, realErrors, justAddedSlots);
  const plan = resolveBuildWithInventory(
    activeParts,
    player.inventory,
    ctx.marketMultipliers,
    orderCustomer?.pcRequirement
  );
  const missingList = plan.missingToBuy;
  const missingByCat = new Map(missingList.map((m) => [m.category, m]));
  const missingTotal = missingList.reduce((sum, m) => sum + m.price, 0);
  const orderPlan = orderCustomer?.pcRequirement
    ? planOrderBuild(player.inventory, ctx.marketMultipliers, orderCustomer.pcRequirement)
    : null;
  const ultimatePlan = planUltimateBuild(player.inventory, ctx.marketMultipliers);
  const autoBtnDisabled = orderPlan
    ? !orderPlan.meetsRequirement || player.cash < orderPlan.totalCost
    : player.cash < ultimatePlan.totalCost;
  const autoBtnLabel = orderPlan
    ? orderPlan.missingToBuy.length === 0
      ? `Sifarişi Avto Yığ və Ver (Anbardan · ${orderPlan.report.benchmarkScore} Xal)`
      : `Sifarişi Al və Ver (+${orderPlan.missingToBuy.length} · ${orderPlan.totalCost.toLocaleString('en-US')} ₼ · ${orderPlan.report.benchmarkScore} Xal)`
    : ultimatePlan.missingToBuy.length === 0
      ? 'Avtomatik Ən Güclünü Yığ (Anbardan)'
      : `Ən Güclünü Al və Yığ (+${ultimatePlan.missingToBuy.length} · ${ultimatePlan.totalCost.toLocaleString('en-US')} ₼)`;

  const slotsHtml = SLOTS.map(([cat, shortLabel]) => {
    const chosen = activeParts[cat];
    const invCandidate = !chosen ? plan.fromInventory[cat] : null;
    const sug = !chosen ? missingByCat.get(cat) : undefined;
    const skipReason = !chosen ? plan.skipReasons[cat] : undefined;
    const brokenUid = !chosen ? plan.brokenUidByCat[cat] : undefined;
    const available = player.inventory.filter(
      (i) => !i.shelfPrice && getSpec(i.specId).category === cat
    );
    const brokenCount = available.filter(
      (i) =>
        i.fault === 'BURNT_VRM' ||
        i.fault === 'BLOWN_CAPACITOR' ||
        i.fault === 'CORRUPT_BIOS' ||
        i.fault === 'FAKE_SILICON_DIE'
    ).length;
    const healthyCount = available.length - brokenCount;
    const emptyLabel =
      brokenCount > 0
        ? `Seç (${healthyCount} sağlam, ${brokenCount} xarab)`
        : `Seç (${available.length})`;

    const options = available
      .map((item) => {
        const sp = getSpec(item.specId);
        const tag = item.fault !== 'NONE' ? ' [XARAB]' : '';
        const meta =
          sp.socket ??
          sp.ramType ??
          (sp.psuWatts ? `${sp.psuWatts}W` : sp.formFactor ?? (sp.gpuLengthMm ? `${sp.gpuLengthMm}mm` : sp.storageGb ? `${sp.storageGb}GB` : ''));
        return `<option value="${item.uid}" ${chosen?.uid === item.uid ? 'selected' : ''}>${sp.name}${meta ? ` · ${meta}` : ''}${tag}</option>`;
      })
      .join('');

    const repairBtn = brokenUid
      ? `<button data-repair-slot-uid="${brokenUid}" title="Xarab detalı test stendində təmir et" style="padding:4px 7px;font-size:11px;white-space:nowrap;flex-shrink:0;border-color:var(--accent-copper);color:var(--accent-copper);">Təmir</button>`
      : '';
    const rightBtn = invCandidate
      ? `<button data-pick-inv-slot="${cat}" title="Anbardan uyğun detalı tax: ${getSpec(invCandidate.specId).name}" style="padding:4px 8px;font-size:11px;white-space:nowrap;flex-shrink:0;border-color:var(--accent-green);color:var(--accent-green);">Tax</button>`
      : sug
        ? `${repairBtn}<button data-quick-buy-slot="${cat}" ${player.cash < sug.price ? 'disabled' : ''} title="${player.cash < sug.price ? `Kassada ${(sug.price - player.cash).toLocaleString('en-US')} ₼ çatmır` : `${sug.spec.name} al`}" style="padding:4px 7px;font-size:11px;white-space:nowrap;flex-shrink:0;">+ Al · ${sug.price.toLocaleString('en-US')} ₼</button>`
        : repairBtn;

    return `
      <div class="pc-slot-row" data-slot-row="${cat}" style="display:flex;flex-direction:column;gap:4px;padding:7px 9px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:10px;">
        <div style="display:flex;align-items:center;gap:7px;">
          <span class="basics-icon sm">${getCategoryIcon(cat)}</span>
          <strong style="width:70px;font-size:12px;flex-shrink:0;">${shortLabel}</strong>
          <select data-slot="${cat}" style="flex:1;min-width:0;padding:5px 7px;font-size:12px;">
            <option value="">${emptyLabel}</option>
            ${options}
          </select>
          ${rightBtn}
        </div>
        <div style="display:flex;align-items:center;gap:6px;padding-left:28px;flex-wrap:wrap;font-size:10.5px;">
          ${chosen ? renderPartTierBadgeHtml(getSpec(chosen.specId)) : `<span style="color:var(--text-muted);">${CATEGORY_BEGINNER_DESC_AZ[cat]}</span>`}
          ${skipReason ? `<span style="color:#fbbf24;">· ${skipReason}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const fillFromInvCount = SLOTS.filter(([cat]) => !activeParts[cat] && Boolean(plan.fromInventory[cat])).length;
  const fillFromInvBtnHtml =
    fillFromInvCount > 0
      ? `<button class="btn-success" id="btn-fill-compatible-pc" style="padding:3px 9px;font-size:11px;" title="Anbardakı bir-birinə uyğun detalları avtomatik taxır">Uyğunları Tax (${fillFromInvCount})</button>`
      : '';

  container.innerHTML = `
    ${
      orderCustomer?.pcRequirement
        ? `<div class="box" style="border-color:var(--accent-copper);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;">
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px;">
              <strong>Sifariş: ${orderCustomer.name}</strong>
              <span class="mono">Xal ≥ ${orderCustomer.pcRequirement.minBenchmark}</span>
              <span class="mono">RAM ≥ ${orderCustomer.pcRequirement.minRamGb}GB</span>
              <strong class="mono" style="color:var(--accent-green);">${orderCustomer.pcRequirement.budget} ₼</strong>
            </div>
            <button class="btn-danger" data-reject-order style="padding:4px 10px;font-size:11.5px;">Sifarişi Rədd Et</button>
          </div>`
        : ''
    }
    <div class="grid-2">
      <div class="box">
        <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span>Hissələr</span>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${fillFromInvBtnHtml}
            <button id="btn-clear-pc-parts" style="padding:3px 8px;font-size:11px;">Təmizlə</button>
            <button class="btn-success" id="btn-auto-build-pc" ${autoBtnDisabled ? 'disabled' : ''} title="${orderPlan ? 'Müştəri sifarişinə uyğun ən sərfəli etibarlı sistemi yığıb təhvil verir' : 'Əlində olan fləqman detalları istifadə edir, çatışmayanları pulla alıb ən güclü PC-ni yaradır'}" style="padding:3px 9px;font-size:11px;">${autoBtnLabel}</button>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${slotsHtml}
        </div>
      </div>

      <div class="box" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
        <div>
          <div class="box-title">Göstəricilər</div>
          <div class="grid-3" style="margin-bottom:8px;">
            <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;">
              <div style="font-size:10px;color:#9aa7b6;">Güc</div>
              <div class="mono" style="font-size:15px;font-weight:700;">${report.totalWatts}W</div>
            </div>
            <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;">
              <div style="font-size:10px;color:#9aa7b6;">Xal / FPS</div>
              <div class="mono" style="font-size:15px;font-weight:700;color:var(--accent-copper);">${report.benchmarkScore} · ${report.estFps1080p}</div>
            </div>
            <div style="padding:6px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;">
              <div style="font-size:10px;color:#9aa7b6;">İstilik</div>
              <div class="mono" style="font-size:15px;font-weight:700;color:${report.stabilityRisk >= 0.35 ? 'var(--accent-danger)' : 'var(--accent-green)'};">${report.peakTempC}°C</div>
            </div>
          </div>

          <div style="margin-bottom:8px;">${visualRigHtml}</div>

          ${
            realErrors.length > 0
              ? `<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px;">
                  ${realErrors.map((e) => `<div class="tag bad" style="padding:4px 8px;font-size:11px;">${e}</div>`).join('')}
                </div>`
              : ''
          }

          ${
            report.warnings.length > 0
              ? `<div style="display:flex;flex-direction:column;gap:4px;">
                  ${report.warnings.map((w) => `<div class="tag warn" style="padding:4px 6px;font-size:11px;">${w}</div>`).join('')}
                </div>`
              : ''
          }
          ${(() => {
            const hasAnyPart = Object.values(activeParts).some(Boolean);
            if (!hasAnyPart) {
              return `<div style="padding:7px 9px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;font-size:11.5px;color:#9aa7b6;margin-top:6px;">
                ${
                  fillFromInvCount > 0
                    ? `Anbarda bir-birinə uyğun <strong style="color:var(--accent-green);">${fillFromInvCount} detal</strong> hazırdır. Yuxarıdakı <strong>Uyğunları Tax</strong> düyməsinə bas.`
                    : 'Sol tərəfdən detal seçərək yığıma başla.'
                }
              </div>`;
            }
            const estRep = validatePcBuild(activeParts);
            const { partsMarketValue, salePrice } = estimateAssembledPcSalePrice(
              activeParts,
              estRep.benchmarkScore,
              ctx.marketMultipliers
            );
            return `<div style="padding:6px 8px;background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-top:6px;">
              <span style="color:#9aa7b6;">Bazar maya: <strong class="mono">${partsMarketValue.toLocaleString('en-US')} ₼</strong></span>
              <span style="color:var(--accent-green);">Satış: <strong class="mono">${salePrice.toLocaleString('en-US')} ₼</strong></span>
            </div>`;
          })()}
          ${
            missingList.length > 0
              ? `<div style="padding:7px 8px;background:var(--bg-panel);border:1px solid ${player.cash < missingTotal ? 'rgba(251,191,36,0.45)' : 'var(--accent-green)'};border-radius:12px;display:flex;flex-direction:column;gap:6px;margin-top:8px;">
                  <div style="font-size:11px;color:#cbd5e1;line-height:1.35;">
                    <strong>Çatışmayan ${missingList.length} detal:</strong> ${missingList.map((m) => m.spec.name).join(', ')}
                  </div>
                  <button class="btn-success" id="btn-buy-all-missing" ${player.cash < missingTotal ? 'disabled' : ''} style="padding:6px 10px;font-size:12px;">
                    Çatışmayan Detalları Al (${missingList.length} ədəd · ${missingTotal.toLocaleString('en-US')} ₼)
                  </button>
                  ${
                    player.cash < missingTotal
                      ? `<div style="font-size:11px;color:#fbbf24;">Kassada <strong class="mono">${(missingTotal - player.cash).toLocaleString('en-US')} ₼</strong> çatmır. Tək-tək ala və ya Topdan Anbardan ucuz detal gətirə bilərsən.</div>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;">
          <input id="input-pc-name" type="text" maxlength="24" value="${orderCustomer ? `${orderCustomer.name} PC` : 'Sistem #' + (player.stats.pcsBuilt + 1)}" style="padding:6px 8px;" />
          <button class="btn-primary" id="btn-build-save" ${!report.compatible ? 'disabled' : ''}>
            ${orderCustomer ? 'Yığ və Təhvil Ver' : 'Yığ'}
          </button>
          ${
            orderCustomer
              ? `<button class="btn-danger" data-reject-order>Sifarişi Rədd Et</button>`
              : ''
          }
          <button id="btn-nav-ws-pc" style="font-size:11.5px;border-color:rgba(56,189,248,0.45);color:#e0f2fe;">
            Çatışmayan detal al → Topdan Anbara yol göstər
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLElement>('[data-rig-slot]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const cat = el.dataset.rigSlot as PartCategory;
      const sel = container.querySelector<HTMLSelectElement>(`select[data-slot="${cat}"]`);
      const row = container.querySelector<HTMLElement>(`[data-slot-row="${cat}"]`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        row.classList.remove('focus-flash');
        void row.offsetWidth;
        row.classList.add('focus-flash');
      }
      sel?.focus();
    });
  });

  container.querySelectorAll<HTMLSelectElement>('[data-slot]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const cat = sel.dataset.slot as PartCategory;
      const uid = sel.value;
      activeParts[cat] = uid ? player.inventory.find((i) => i.uid === uid) ?? null : null;
      soundEngine.click();
      ctx.onRefresh();
    });
  });

  container.querySelector('#btn-fill-compatible-pc')?.addEventListener('click', () => {
    for (const [cat] of SLOTS) {
      if (!activeParts[cat] && plan.fromInventory[cat]) {
        activeParts[cat] = plan.fromInventory[cat];
      }
    }
    soundEngine.click();
    ctx.onRefresh();
  });

  container.querySelector('#btn-clear-pc-parts')?.addEventListener('click', () => {
    for (const [cat] of SLOTS) {
      activeParts[cat] = null;
    }
    soundEngine.click();
    ctx.onRefresh();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-repair-slot-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.repairSlotUid ?? '';
      if (uid) ctx.onRepairItem?.(uid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-pick-inv-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.pickInvSlot as PartCategory;
      const item = plan.fromInventory[cat];
      if (!item) return;
      activeParts[cat] = item;
      soundEngine.click();
      ctx.onRefresh();
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-quick-buy-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.quickBuySlot as PartCategory;
      const sug = missingByCat.get(cat);
      if (!sug) return;
      ctx.onQuickBuyParts([{ category: sug.category, specId: sug.spec.id, price: sug.price }]);
    });
  });

  container.querySelector('#btn-buy-all-missing')?.addEventListener('click', () => {
    if (missingList.length === 0) return;
    Object.assign(activeParts, plan.fromInventory);
    ctx.onQuickBuyParts(
      missingList.map((m) => ({ category: m.category, specId: m.spec.id, price: m.price }))
    );
  });

  container.querySelector('#btn-auto-build-pc')?.addEventListener('click', () => {
    const rawName = container.querySelector<HTMLInputElement>('#input-pc-name')?.value.trim();
    const pcName = censorProfanity(
      rawName || (orderCustomer ? `${orderCustomer.name} PC` : `Sistem #${player.stats.pcsBuilt + 1}`)
    );
    if (orderCustomer?.pcRequirement && ctx.onAutoBuildForOrder) {
      ctx.onAutoBuildForOrder(pcName, orderCustomer);
    } else {
      ctx.onAutoBuildUltimate(pcName, orderCustomer);
    }
  });

  container.querySelector('#btn-nav-ws-pc')?.addEventListener('click', () => {
    ctx.onNavigateWholesale?.();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-reject-order]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (orderCustomer) {
        ctx.onRejectOrder?.(orderCustomer);
      }
    });
  });

  container.querySelector('#btn-build-save')?.addEventListener('click', () => {
    if (!report.compatible) {
      soundEngine.errorBuzz();
      return;
    }
    const rawName = (container.querySelector('#input-pc-name') as HTMLInputElement).value.trim();
    const pcName = censorProfanity(rawName || 'Sistem');
    if (orderCustomer?.pcRequirement) {
      const ramSpec = activeParts.RAM ? getSpec(activeParts.RAM.specId) : null;
      if (report.benchmarkScore < orderCustomer.pcRequirement.minBenchmark) {
        soundEngine.errorBuzz();
        ctx.onToast(`Xal azdır (min ${orderCustomer.pcRequirement.minBenchmark})`, 'danger');
        return;
      }
      if ((ramSpec?.ramGb ?? 0) < orderCustomer.pcRequirement.minRamGb) {
        soundEngine.errorBuzz();
        ctx.onToast(`RAM azdır (min ${orderCustomer.pcRequirement.minRamGb}GB)`, 'danger');
        return;
      }
    }
    const pc = buildAssembledPC(pcName, activeParts, report);
    soundEngine.biosPostOk();
    soundEngine.cashChime();
    ctx.onPcBuilt(pc, orderCustomer);
  });
}
