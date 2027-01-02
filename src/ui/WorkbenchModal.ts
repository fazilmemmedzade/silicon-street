import { getSpec } from '../data/hardwareCatalog';
import {
  RepairAction,
  applyRepair,
  ensureDiagnosticState,
  estimateItemMarketValue,
  getDiscoveredFaults,
  getDisplaySpecName,
  getFaultLabelAz,
  inspectSiliconDie,
  probeRail,
  runStressTest,
  unscrewCorner,
} from '../systems/DiagnosticsSystem';
import { soundEngine } from '../audio/SoundEngine';
import { CustomerNPC, FaultType, HardwareItem, HardwareSpec, PartCategory, PlayerState } from '../types/models';
import { getPartPhotoUrl } from './Icons';

export interface WorkbenchContext {
  item: HardwareItem;
  player: PlayerState;
  multipliers: Record<string, number>;
  customer?: CustomerNPC;
  nextFaultyItem?: HardwareItem;
  remainingFaultyCount?: number;
  onNextFaulty?: (uid: string) => void;
  onRefresh: () => void;
  onToast: (text: string, tone?: 'info' | 'ok' | 'danger') => void;
  onComplete: () => void;
  onOfferBuy?: (offer: number) => void;
  onDeliverRepair?: () => void;
  onReject?: () => void;
  onNavigateWholesale?: () => void;
}

interface RepairButtonSpec {
  id: string;
  action: RepairAction;
  label: string;
  highlightFaults: FaultType[];
  supply?: 'thermalPaste' | 'capacitors' | 'mosfets';
  free?: boolean;
}

function getCategoryMeta(cat: PartCategory): {
  panel1Title: string;
  inspectBtn: string;
  panel2Title: string;
  panel3Title: string;
  testBtn: string;
  hint: string;
  repairs: RepairButtonSpec[];
} {
  switch (cat) {
    case 'RAM':
      return {
        panel1Title: '1 · Kontakt və SPD Yoxlanışı',
        inspectBtn: 'Kontaktlara bax',
        panel2Title: '2 · RAM Test Cihazı',
        panel3Title: '3 · MemTest86 Skanı',
        testBtn: 'MemTest Başlat',
        hint: 'RAM-da saxta çip yoxlanmır: qızılı kontaktlara, SPD profilinə və yaddaş bloklarına bax.',
        repairs: [
          { id: 'btn-rep-clean-contacts', action: 'CLEAN_CONTACTS', label: 'Kontakt Təmizlə', highlightFaults: ['OXIDIZED_CONTACTS'], free: true },
          { id: 'btn-rep-flash-spd', action: 'FLASH_SPD', label: 'SPD / XMP Yaz', highlightFaults: ['CORRUPT_SPD'], free: true },
          { id: 'btn-rep-ram-cell', action: 'REPAIR_RAM_CELL', label: 'Çip Dəyiş', highlightFaults: ['BAD_RAM_CELL'], supply: 'mosfets' },
        ],
      };
    case 'CPU':
      return {
        panel1Title: '1 · Pin və Qapaq Yoxlanışı',
        inspectBtn: 'Pinlərə bax',
        panel2Title: '2 · Prosessor Testi',
        panel3Title: '3 · İstilik və Yük Testi',
        testBtn: 'CPU Test Et',
        hint: 'Prosessorun pinlərini, termopastasını və mikrokodunu yoxla.',
        repairs: [
          { id: 'btn-rep-fix-pins', action: 'FIX_PINS', label: 'Pinləri Düzəlt', highlightFaults: ['BENT_PINS'], free: true },
          { id: 'btn-rep-paste', action: 'REPASTE', label: 'Termopasta', highlightFaults: ['DRY_PASTE'], supply: 'thermalPaste' },
          { id: 'btn-rep-bios', action: 'FLASH_BIOS', label: 'Mikrokod / BIOS', highlightFaults: ['CORRUPT_BIOS'], free: true },
        ],
      };
    case 'STORAGE':
      return {
        panel1Title: '1 · Disk və Kontroller Baxışı',
        inspectBtn: 'Diski yoxla',
        panel2Title: '2 · SMART & Gərginlik',
        panel3Title: '3 · Sektor Skanı',
        testBtn: 'Diski Skan Et',
        hint: 'SSD/HDD-də SMART sağlamlığı, zədəli sektorlar və firmware yoxlanılır.',
        repairs: [
          { id: 'btn-rep-sectors', action: 'REPAIR_SECTORS', label: 'Sektorları Bərpa Et', highlightFaults: ['BAD_SECTORS'], free: true },
          { id: 'btn-rep-firmware', action: 'FLASH_FIRMWARE', label: 'Firmware Yaz', highlightFaults: ['CORRUPT_FIRMWARE'], free: true },
          { id: 'btn-rep-cap', action: 'SOLDER_CAP', label: 'Kondensator', highlightFaults: ['BLOWN_CAPACITOR'], supply: 'capacitors' },
        ],
      };
    case 'PSU':
      return {
        panel1Title: '1 · Blok və Fan Baxışı',
        inspectBtn: 'Bloku aç',
        panel2Title: '2 · Gərginlik Xətləri',
        panel3Title: '3 · Yük Testi',
        testBtn: 'Yük Testi Et',
        hint: 'Qida blokunun 12V/5V sabitliyini, ana kondensatorunu və fanını yoxla.',
        repairs: [
          { id: 'btn-rep-fan', action: 'REPAIR_FAN', label: 'Fanı Bərpa Et', highlightFaults: ['DEAD_FAN'], free: true },
          { id: 'btn-rep-cap', action: 'SOLDER_CAP', label: 'Kondensator', highlightFaults: ['BLOWN_CAPACITOR'], supply: 'capacitors' },
          { id: 'btn-rep-rail', action: 'STABILIZE_RAIL', label: 'Xətti Stabilləşdir', highlightFaults: ['UNSTABLE_RAIL'], supply: 'mosfets' },
        ],
      };
    case 'CASE_COOLER':
      return {
        panel1Title: '1 · Korpus və Filtr Baxışı',
        inspectBtn: 'Korpusu yoxla',
        panel2Title: '2 · Fan & Panel Testi',
        panel3Title: '3 · Hava Axını Testi',
        testBtn: 'Hava Testi Et',
        hint: 'Korpusun toz filtrini, fan dövriyyəsini və ön panel düyməsini yoxla.',
        repairs: [
          { id: 'btn-rep-dust', action: 'CLEAN_DUST', label: 'Tozu Təmizlə', highlightFaults: ['DUSTY_FILTER'], free: true },
          { id: 'btn-rep-fan', action: 'REPAIR_FAN', label: 'Fanı Bərpa Et', highlightFaults: ['DEAD_FAN'], free: true },
          { id: 'btn-rep-panel', action: 'REPAIR_PANEL', label: 'Panel Düyməsi', highlightFaults: ['BROKEN_PANEL'], supply: 'capacitors' },
        ],
      };
    case 'MOTHERBOARD':
      return {
        panel1Title: '1 · Plata və VRM Baxışı',
        inspectBtn: 'Plataya bax',
        panel2Title: '2 · Multimetr',
        panel3Title: '3 · POST Test',
        testBtn: 'POST Test Et',
        hint: 'Ana platada kondensatorlar, VRM MOSFET fazaları və BIOS çipi yoxlanılır.',
        repairs: [
          { id: 'btn-rep-cap', action: 'SOLDER_CAP', label: 'Kondensator', highlightFaults: ['BLOWN_CAPACITOR'], supply: 'capacitors' },
          { id: 'btn-rep-vrm', action: 'SOLDER_VRM', label: 'MOSFET', highlightFaults: ['BURNT_VRM'], supply: 'mosfets' },
          { id: 'btn-rep-bios', action: 'FLASH_BIOS', label: 'BIOS Yaz', highlightFaults: ['CORRUPT_BIOS'], free: true },
        ],
      };
    case 'GPU':
    default:
      return {
        panel1Title: '1 · Çip Yoxlanışı',
        inspectBtn: 'Qapağı aç',
        panel2Title: '2 · Multimetr',
        panel3Title: '3 · Stress Test',
        testBtn: 'Test et',
        hint: 'Yalnız ekran kartlarında 4 vinti açıb saxta BIOS yazılmış çipi tuta bilərsən.',
        repairs: [
          { id: 'btn-rep-paste', action: 'REPASTE', label: 'Pasta', highlightFaults: ['DRY_PASTE'], supply: 'thermalPaste' },
          { id: 'btn-rep-cap', action: 'SOLDER_CAP', label: 'Kondensator', highlightFaults: ['BLOWN_CAPACITOR'], supply: 'capacitors' },
          { id: 'btn-rep-vrm', action: 'SOLDER_VRM', label: 'MOSFET', highlightFaults: ['BURNT_VRM'], supply: 'mosfets' },
          { id: 'btn-rep-vram', action: 'REPAIR_VRAM', label: 'VRAM', highlightFaults: ['DEGRADED_VRAM'], supply: 'mosfets' },
          { id: 'btn-rep-bios', action: 'FLASH_BIOS', label: 'BIOS Yaz', highlightFaults: ['CORRUPT_BIOS', 'FAKE_SILICON_DIE'], free: true },
        ],
      };
  }
}

function getPartSpecStamp(cat: PartCategory, spec: HardwareSpec): string {
  switch (cat) {
    case 'CPU': return spec.socket ?? 'CPU';
    case 'MOTHERBOARD': return [spec.formFactor, spec.socket].filter(Boolean).join(' · ') || 'MB';
    case 'RAM': return [spec.ramGb ? `${spec.ramGb}GB` : '', spec.ramType].filter(Boolean).join(' ') || 'RAM';
    case 'STORAGE': return spec.storageGb ? `${spec.storageGb}GB` : 'SSD';
    case 'PSU': return spec.psuWatts ? `${spec.psuWatts}W` : 'PSU';
    case 'CASE_COOLER': return [spec.formFactor, spec.maxGpuLengthMm ? `${spec.maxGpuLengthMm}mm` : ''].filter(Boolean).join(' · ') || 'KORPUS';
    case 'GPU':
    default: return spec.siliconDieCode ?? 'GPU';
  }
}

function renderVisualInspector(
  cat: PartCategory,
  spec: HardwareSpec,
  item: HardwareItem,
  inspected: boolean,
  isFakeRevealed: boolean,
  actualDieCode: string,
  actualName: string
): string {
  const f = item.fault;
  const specStamp = getPartSpecStamp(cat, spec);

  if (cat === 'GPU') {
    const allScrewsOpen = item.unscrewedScrews!.every(Boolean);
    const gpuPhoto = getPartPhotoUrl(allScrewsOpen ? 'gpu-pcb' : 'gpu');
    return `
      <div class="wb-esd-mat ${allScrewsOpen ? 'open' : ''}">
        <span class="wb-spec-chip">${allScrewsOpen ? actualDieCode : specStamp}</span>
        <div class="wb-real-part wb-real-gpu">
          <div class="wb-part-wrap">
            <img src="${gpuPhoto}" class="wb-part-img ${allScrewsOpen ? 'is-pcb' : ''}" alt="${actualName}" draggable="false" />
            ${['tl', 'tr', 'bl', 'br']
              .map((cls, idx) => {
                const rem = item.unscrewedScrews![idx];
                return `<button class="screw-btn ${cls} ${rem ? 'removed' : ''}" data-screw="${idx}" title="${rem ? 'Açılıb' : 'Vinti aç'}">${rem ? '' : '+'}</button>`;
              })
              .join('')}
            ${
              allScrewsOpen
                ? `<div class="wb-die-overlay ${isFakeRevealed ? 'fake' : ''}">
                    <strong>${actualDieCode}</strong>
                    <span>${isFakeRevealed ? `SAXTA (${actualName})` : 'ORİJİNAL'}</span>
                  </div>`
                : `<span class="wb-hint-pill">4 vinti aç · çipi yoxla</span>`
            }
          </div>
        </div>
      </div>
    `;
  }

  const photoMap: Record<Exclude<PartCategory, 'GPU'>, Parameters<typeof getPartPhotoUrl>[0]> = {
    CPU: 'cpu',
    RAM: 'ram',
    MOTHERBOARD: 'motherboard',
    STORAGE: 'storage',
    PSU: 'psu',
    CASE_COOLER: 'case',
  };
  const photoUrl = getPartPhotoUrl(photoMap[cat]);
  const badState = inspected && f !== 'NONE';
  const okBadge = inspected
    ? `<span class="tag ${badState ? 'bad' : 'ok'}">${badState ? getFaultLabelAz(f, cat) : 'Vizual təmizdir'}</span>`
    : `<span class="tag warn">Yoxlanılmayıb</span>`;

  let faultOverlay = '';
  if (badState) {
    if (cat === 'CPU' && f === 'DRY_PASTE') {
      faultOverlay = `<div class="wb-paste-patch" title="Qurumuş termopasta"></div>`;
    } else if (cat === 'RAM' && f === 'OXIDIZED_CONTACTS') {
      faultOverlay = `<div class="wb-oxidized-edge" title="Oksidləşmiş kontaktlar"></div>`;
    } else if (cat === 'CASE_COOLER' && f === 'DUSTY_FILTER') {
      faultOverlay = `<div class="wb-dust-haze" title="Tozlu filtr"></div>`;
    } else if (cat === 'CPU' && f === 'BENT_PINS') {
      faultOverlay = `<span class="wb-hotspot" style="bottom:10%;left:12%;" title="Əyilmiş pin"></span>`;
    } else if (cat === 'CPU' && f === 'CORRUPT_BIOS') {
      faultOverlay = `<span class="wb-hotspot" style="top:50%;left:50%;" title="${getFaultLabelAz(f, cat)}"></span>`;
    } else if (cat === 'RAM') {
      faultOverlay = `<span class="wb-hotspot" style="top:46%;left:52%;" title="${getFaultLabelAz(f, cat)}"></span>`;
    } else if (cat === 'MOTHERBOARD') {
      const pos =
        f === 'BURNT_VRM'
          ? 'top:28%;left:25%;'
          : f === 'BLOWN_CAPACITOR'
            ? 'top:32%;left:37%;'
            : 'top:72%;left:68%;';
      faultOverlay = `<span class="wb-hotspot" style="${pos}" title="${getFaultLabelAz(f, cat)}"></span>`;
    } else if (cat === 'STORAGE') {
      faultOverlay = `<span class="wb-hotspot" style="top:50%;left:38%;" title="${getFaultLabelAz(f, cat)}"></span>`;
    } else if (cat === 'PSU') {
      faultOverlay =
        f === 'DEAD_FAN'
          ? `<span class="wb-hotspot wb-fan-stop" style="top:50%;left:42%;" title="Fan dayanıb"></span>`
          : `<span class="wb-hotspot" style="top:48%;left:72%;" title="${getFaultLabelAz(f, cat)}"></span>`;
    } else if (cat === 'CASE_COOLER' && f === 'DEAD_FAN') {
      faultOverlay = `<span class="wb-hotspot wb-fan-stop" style="top:48%;left:82%;" title="Fan dayanıb"></span>`;
    } else if (cat === 'CASE_COOLER' && f === 'BROKEN_PANEL') {
      faultOverlay = `<span class="wb-hotspot" style="top:12%;left:86%;" title="Ön panel"></span>`;
    } else {
      faultOverlay = `<span class="wb-hotspot" style="top:50%;left:50%;" title="${getFaultLabelAz(f, cat)}"></span>`;
    }
  }

  return `
    <div class="wb-esd-mat ${badState ? 'has-fault' : inspected ? 'is-ok' : ''}">
      <span class="wb-spec-chip">${specStamp}</span>
      <div class="wb-real-part wb-real-${cat.toLowerCase()}">
        <div class="wb-part-wrap">
          <img src="${photoUrl}" class="wb-part-img ${badState ? 'fault-tint' : ''}" alt="${actualName}" draggable="false" />
          ${faultOverlay}
        </div>
      </div>
      <div class="wb-esd-footer">${okBadge}</div>
    </div>
  `;
}

export function renderWorkbenchModal(
  container: HTMLElement,
  ctx: WorkbenchContext
): void {
  const { item, player, multipliers, customer, nextFaultyItem, remainingFaultyCount = 0 } = ctx;
  ensureDiagnosticState(item);

  const actualSpec = getSpec(item.specId);
  const shownSpec = getSpec(item.disguisedAsSpecId ?? item.specId);
  const cat = actualSpec.category;
  const meta = getCategoryMeta(cat);

  const allScrewsOpen = item.unscrewedScrews!.every(Boolean);
  const isInspected = cat === 'GPU' ? allScrewsOpen : Boolean(item.dieInspected);
  const isFakeRevealed =
    cat === 'GPU' &&
    Boolean(item.dieInspected && item.disguisedAsSpecId && item.disguisedAsSpecId !== item.specId);
  const discovered = getDiscoveredFaults(item);
  if (customer) {
    for (const f of discovered) {
      if (!customer.discoveredFaults.includes(f)) {
        customer.discoveredFaults.push(f);
      }
    }
  }

  const perceivedValue = estimateItemMarketValue(item, multipliers, false);
  const trueValue = estimateItemMarketValue(item, multipliers, true);
  const showTrueName = cat !== 'GPU' || item.dieInspected || !item.disguisedAsSpecId;

  const series = item.stressTested
    ? (() => {
        const peak = item.stressTempPeak ?? 65;
        const post = item.stressPostPassed ?? true;
        return Array.from({ length: 12 }, (_, i) =>
          post ? Math.round(36 + (peak - 36) * Math.pow(i / 11, 0.7)) : 36 + (i % 3)
        );
      })()
    : [];

  const needsSupply = meta.repairs.some((r) => r.supply);
  const repairButtonsHtml = meta.repairs
    .map((r) => {
      const supplyCount = r.supply ? player.supplies[r.supply] : null;
      const highlight = r.highlightFaults.some((f) => discovered.includes(f));
      const badgeText = r.free ? 'Pulsuz' : `${supplyCount}`;
      return `<button id="${r.id}" class="${highlight ? 'btn-primary' : ''}">${r.label} (${badgeText})</button>`;
    })
    .join('');

  container.innerHTML = `
    <div class="grid-2">
      <div class="box">
        <div class="box-title">${meta.panel1Title}</div>
        <div style="margin-bottom:7px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <strong class="mono">${getDisplaySpecName(item)}</strong>
          <span class="tag ${item.undocumented ? 'bad' : 'ok'}">${item.undocumented ? 'Sənədsiz' : `${item.condition}%`}</span>
        </div>
        ${renderVisualInspector(cat, actualSpec, item, isInspected, isFakeRevealed, actualSpec.siliconDieCode ?? 'PCB', actualSpec.name)}
        <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <button id="btn-open-cooler" ${isInspected ? 'disabled' : ''}>${isInspected ? 'Yoxlandı' : meta.inspectBtn}</button>
          <span class="mono" style="font-size:11px;color:var(--text-secondary);">
            ${cat === 'GPU' ? shownSpec.siliconDieCode ?? 'STD' : `${item.condition}%`}
          </span>
        </div>
      </div>

      <div class="box">
        <div class="box-title" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span>${meta.panel2Title}</span>
          <button class="btn-primary" id="btn-probe-all" style="padding:4px 10px;font-size:11.5px;">Hamısını Yoxla</button>
        </div>
        <div class="rail-list">
          ${item
            .readings!.map(
              (r) => `
              <div class="rail-row ${r.probed ? (r.healthy ? 'ok' : 'bad') : ''}">
                <span>${r.label}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${
                    r.probed
                      ? `<span class="tag ${r.healthy ? 'ok' : 'bad'}">${r.healthy ? 'OK' : 'Problem'}</span>`
                      : `<button data-rail="${r.railId}" style="padding:3px 10px;font-size:11px;">Yoxla</button>`
                  }
                </div>
              </div>`
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="box-title">${meta.panel3Title}</div>
        <div class="chart-bar-row">
          ${
            series.length > 0
              ? series
                  .map((temp) => {
                    const h = Math.max(8, Math.min(100, temp));
                    const cls = temp >= 88 ? 'hot' : temp >= 74 ? 'warm' : '';
                    return `<div class="chart-bar ${cls}" style="height:${h}%" title="${temp}°C"></div>`;
                  })
                  .join('')
              : `<span class="mono" style="margin:auto;color:var(--text-muted);font-size:11px;">Yoxlanmayıb</span>`
          }
        </div>
        <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <button class="btn-primary" id="btn-run-stress">${meta.testBtn}</button>
          <span class="mono" style="font-size:11px;">
            ${
              item.stressTested
                ? `${item.stressPostPassed ? 'OK' : 'XƏTA'} · ${item.stressTempPeak}°C · Art: ${item.stressArtifacts}`
                : ''
            }
          </span>
        </div>
      </div>

      <div class="box">
        <div class="box-title">4 · ${customer?.intent === 'REPAIR_JOB' ? `Müştəri Təmiri (+${customer.repairReward ?? 130} ₼)` : customer ? 'Alış Qərarı' : 'Təmir'}</div>
        <div style="margin-bottom:8px;display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
          <strong class="mono" style="margin-right:4px;">${showTrueName ? actualSpec.name : getDisplaySpecName(item)}</strong>
          ${
            item.fault === 'NONE' && (item.isTested || customer?.intent === 'REPAIR_JOB')
              ? `<span class="tag ok">Tam Sağlam</span>`
              : discovered.length > 0
                ? discovered.map((f) => `<span class="tag bad">${getFaultLabelAz(f, cat)}</span>`).join('')
                : `<span class="tag ${item.isTested || item.dieInspected || item.railsProbed ? 'ok' : 'warn'}">${item.isTested || item.dieInspected || item.railsProbed ? 'Təmiz' : 'Yoxlanmayıb'}</span>`
          }
        </div>

        ${
          customer && customer.intent !== 'REPAIR_JOB'
            ? `<div style="display:flex;flex-direction:column;gap:8px;">
                <div class="mono" style="display:flex;justify-content:space-between;font-size:12px;">
                  <span>İstəyir: <strong>${customer.askingPrice} ₼</strong></span>
                  <span>Dəyəri: <strong>${discovered.includes('FAKE_SILICON_DIE') ? trueValue : perceivedValue} ₼</strong></span>
                </div>
                <div style="display:flex;gap:6px;">
                  <input id="input-offer-price" type="number" min="10" max="50000" value="${Math.max(25, Math.round((customer.askingPrice ?? 100) * (1 - discovered.length * 0.16)))}" style="width:98px;padding:6px 8px;" class="mono" />
                  <button class="btn-success" id="btn-offer-buy" style="flex:1;">Al</button>
                  <button class="btn-danger" id="btn-reject-cust">Rədd et</button>
                </div>
              </div>`
            : `<div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${repairButtonsHtml}
                ${
                  cat === 'GPU' && item.fault === 'FAKE_SILICON_DIE' && item.dieInspected
                    ? `<button class="btn-danger" id="btn-rep-truebios">Əsl BIOS (${actualSpec.name})</button>`
                    : ''
                }
              </div>
              ${
                customer?.intent === 'REPAIR_JOB'
                  ? `<div style="display:flex;gap:6px;margin-top:8px;">
                      <button class="btn-success" id="btn-deliver-repair" ${item.fault !== 'NONE' ? 'disabled' : ''} style="flex:1;">
                        Təhvil Ver (+${customer.repairReward ?? 130} ₼)
                      </button>
                      <button class="btn-danger" id="btn-reject-cust">İmtina</button>
                    </div>`
                  : ''
              }
              ${
                !customer && item.fault === 'NONE'
                  ? nextFaultyItem
                    ? `<div style="margin-top:10px;padding:9px 10px;border-radius:12px;border:1px solid rgba(74,222,128,0.45);background:rgba(22,163,74,0.14);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                        <div style="font-size:12px;color:#dcfce7;">
                          <strong>Hazırdır!</strong> Daha <strong>${remainingFaultyCount}</strong> xarab detal qalıb.
                        </div>
                        <button class="btn-success" id="btn-next-faulty" data-next-uid="${nextFaultyItem.uid}" style="padding:6px 12px;font-size:12px;">
                          Növbəti: ${getDisplaySpecName(nextFaultyItem)} →
                        </button>
                      </div>`
                    : `<div style="margin-top:10px;padding:8px 10px;border-radius:12px;border:1px solid rgba(74,222,128,0.32);background:rgba(22,163,74,0.1);font-size:12px;color:#bbf7d0;">
                        Anbarda başqa xarab detal qalmayıb.
                      </div>`
                  : !customer && nextFaultyItem
                    ? `<div style="margin-top:8px;">
                        <button id="btn-next-faulty" data-next-uid="${nextFaultyItem.uid}" style="width:100%;font-size:11.5px;border-color:rgba(255,167,38,0.45);color:#fde68a;">
                          Digər xarab detalı düzəlt (${remainingFaultyCount}) →
                        </button>
                      </div>`
                    : ''
              }
              ${
                needsSupply
                  ? `<div style="margin-top:8px;">
                      <button id="btn-nav-ws-wb" style="width:100%;font-size:11.5px;border-color:rgba(56,189,248,0.45);color:#e0f2fe;">
                        Ləvazimat bitdi? Topdan Anbara yol göstər
                      </button>
                    </div>`
                  : ''
              }`
        }
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-screw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.screw);
      soundEngine.screwTurn();
      const opened = unscrewCorner(item, idx);
      if (opened) {
        const res = inspectSiliconDie(item);
        player.stats.inspectedCount += 1;
        if (res.isFake) {
          player.stats.fakesCaught += 1;
          soundEngine.raidAlert();
          ctx.onToast(`Saxta çip: əslində ${actualSpec.name}!`, 'danger');
        } else {
          ctx.onToast(res.pasteDry ? 'Termopasta quruyub.' : 'Çip orijinaldır.', 'ok');
        }
      }
      ctx.onRefresh();
    });
  });

  container.querySelector('#btn-open-cooler')?.addEventListener('click', () => {
    soundEngine.screwTurn();
    const res = inspectSiliconDie(item);
    player.stats.inspectedCount += 1;
    if (cat === 'GPU') {
      if (res.isFake) {
        player.stats.fakesCaught += 1;
        soundEngine.raidAlert();
        ctx.onToast(`Saxta çip: əslində ${actualSpec.name}!`, 'danger');
      } else {
        ctx.onToast(res.pasteDry ? 'Termopasta quruyub.' : 'Çip orijinaldır.', 'ok');
      }
    } else if (item.fault !== 'NONE') {
      soundEngine.probeShort();
      ctx.onToast(`Aşkarlandı: ${getFaultLabelAz(item.fault, cat)}`, 'danger');
    } else {
      soundEngine.probeOk();
      ctx.onToast('Detal vizual olaraq tam sağlamdır!', 'ok');
    }
    ctx.onRefresh();
  });

  container.querySelector('#btn-probe-all')?.addEventListener('click', () => {
    let foundFault = false;
    for (const r of item.readings ?? []) {
      const res = probeRail(item, r.railId);
      if (res && !res.healthy) foundFault = true;
    }
    if (foundFault) {
      soundEngine.probeShort();
      ctx.onToast('Problem tapıldı!', 'danger');
    } else {
      soundEngine.probeOk();
      ctx.onToast('Hamısı normaldır!', 'ok');
    }
    ctx.onRefresh();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-rail]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reading = probeRail(item, btn.dataset.rail ?? '');
      if (!reading) return;
      if (reading.healthy) {
        soundEngine.probeOk();
      } else {
        soundEngine.probeShort();
        ctx.onToast(`${reading.label}: ${reading.note}`, 'danger');
      }
      ctx.onRefresh();
    });
  });

  container.querySelector('#btn-run-stress')?.addEventListener('click', () => {
    soundEngine.fanSpinUp();
    const res = runStressTest(item);
    player.stats.inspectedCount += 1;
    if (res.postPassed) {
      soundEngine.biosPostOk();
      if (item.fault === 'NONE') ctx.onToast('Test uğurla keçdi, detal sağlamdır!', 'ok');
    } else {
      soundEngine.biosPostFail();
      ctx.onToast(res.summary, 'danger');
    }
    ctx.onRefresh();
  });

  for (const r of meta.repairs) {
    container.querySelector(`#${r.id}`)?.addEventListener('click', () => {
      const res = applyRepair(item, r.action, player.supplies);
      if (res.ok) {
        soundEngine.solderSizzle();
        player.stats.repairedCount += 1;
        ctx.onToast(res.message, 'ok');
      } else {
        soundEngine.errorBuzz();
        ctx.onToast(res.message, 'danger');
      }
      ctx.onRefresh();
    });
  }

  container.querySelector('#btn-rep-truebios')?.addEventListener('click', () => {
    const res = applyRepair(item, 'REVEAL_TRUE_BIOS', player.supplies);
    if (res.ok) {
      soundEngine.solderSizzle();
      player.stats.repairedCount += 1;
      ctx.onToast(res.message, 'ok');
    } else {
      soundEngine.errorBuzz();
      ctx.onToast(res.message, 'danger');
    }
    ctx.onRefresh();
  });

  container.querySelector('#btn-offer-buy')?.addEventListener('click', () => {
    const val = Number((container.querySelector('#input-offer-price') as HTMLInputElement).value);
    ctx.onOfferBuy?.(Math.max(10, Math.round(val)));
  });

  container.querySelector('#btn-deliver-repair')?.addEventListener('click', () => {
    ctx.onDeliverRepair?.();
  });

  container.querySelector('#btn-reject-cust')?.addEventListener('click', () => {
    ctx.onReject?.();
  });

  container.querySelector('#btn-next-faulty')?.addEventListener('click', (ev) => {
    const uid = (ev.currentTarget as HTMLButtonElement).dataset.nextUid;
    if (uid) ctx.onNextFaulty?.(uid);
  });

  container.querySelector('#btn-nav-ws-wb')?.addEventListener('click', () => {
    ctx.onNavigateWholesale?.();
  });
}
