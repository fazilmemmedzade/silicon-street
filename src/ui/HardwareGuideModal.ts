import {
  CATEGORY_BEGINNER_DESC_AZ,
  HARDWARE_CATALOG,
  getEffectivePartPrice,
  getPartTierInfo,
  getSpecsByCategory,
  renderPartTierBadgeHtml,
} from '../data/hardwareCatalog';
import { RTX_5090_SPEC_ID, isRtx5090EventActive } from '../data/eventConfig';
import { PartCategory } from '../types/models';
import { getCategoryIcon } from './Icons';

export type CatalogTab = 'BASICS' | PartCategory | 'COMPAT';

const CATEGORY_ORDER: Array<[PartCategory, string]> = [
  ['GPU', 'Ekran Kartı'],
  ['CPU', 'Prosessor'],
  ['MOTHERBOARD', 'Ana Plata'],
  ['RAM', 'RAM'],
  ['STORAGE', 'Disk'],
  ['PSU', 'Blok / PSU'],
  ['CASE_COOLER', 'Korpus'],
];

export function renderHardwareGuideModal(
  container: HTMLElement,
  activeTab: CatalogTab,
  multipliers: Record<PartCategory, number>,
  onTab: (tab: CatalogTab) => void
): void {
  const tabsHtml = `
    <div class="tabs" style="flex-wrap:wrap;">
      <button class="tab-btn ${activeTab === 'BASICS' ? 'active' : ''}" data-ctab="BASICS">Kompüter Nədir?</button>
      ${CATEGORY_ORDER.map(
        ([id, lbl]) =>
          `<button class="tab-btn ${activeTab === id ? 'active' : ''}" data-ctab="${id}">${lbl} (${getSpecsByCategory(id).length})</button>`
      ).join('')}
      <button class="tab-btn ${activeTab === 'COMPAT' ? 'active' : ''}" data-ctab="COMPAT">Uyğunluq</button>
    </div>
  `;

  if (activeTab === 'BASICS') {
    const cards = CATEGORY_ORDER.map(
      ([cat, lbl]) => `
      <div class="basics-card" data-jump-cat="${cat}">
        <div class="basics-card-head">
          <span class="basics-icon">${getCategoryIcon(cat)}</span>
          <strong>${lbl}</strong>
          <span class="mono" style="margin-left:auto;font-size:10.5px;color:var(--text-muted);">${getSpecsByCategory(cat).length} model →</span>
        </div>
        <p>${CATEGORY_BEGINNER_DESC_AZ[cat]}</p>
      </div>`
    ).join('');

    container.innerHTML = `
      ${tabsHtml}
    <div class="box">
      <div class="box-title">3 sadə qayda</div>
      <div class="basics-steps">
        <div class="basics-step"><span class="step-num">1</span><span>Əvvəl sadə detal al, düzəlt, vitrindən sat.</span></div>
        <div class="basics-step"><span class="step-num">2</span><span>Ulduzlar gücü göstərir (★ Başlanğıc → ★★★★★ Fləqman).</span></div>
        <div class="basics-step"><span class="step-num">3</span><span>PC yığanda CPU və Plata soketi eyni olmalıdır.</span></div>
      </div>
    </div>
    <div class="grid-2">${cards}</div>
    `;

    container.querySelectorAll<HTMLElement>('[data-jump-cat]').forEach((el) => {
      el.addEventListener('click', () => onTab(el.dataset.jumpCat as CatalogTab));
    });
  } else if (activeTab === 'COMPAT') {
    const gpuCodes = getSpecsByCategory('GPU')
      .map(
        (g) =>
          `<tr><td><strong>${g.name}</strong></td><td class="mono" style="color:var(--accent-copper);">${g.siliconDieCode}</td><td class="mono">${g.tdpWatts}W</td><td class="mono">${g.gpuLengthMm}mm</td></tr>`
      )
      .join('');

    container.innerHTML = `
      ${tabsHtml}
      <div class="grid-2">
        <div class="box">
          <div class="box-title">Soket və Yaddaş Qaydaları</div>
          <table class="data-table">
            <thead><tr><th>Soket</th><th>Prosessorlar</th><th>Uyğun RAM</th></tr></thead>
            <tbody>
              <tr><td><strong class="mono">LGA1200</strong></td><td>i3 10100F, i5 10400F</td><td class="mono">DDR4</td></tr>
              <tr><td><strong class="mono">AM4</strong></td><td>Ryzen 3600, 5600, 5800X3D</td><td class="mono">DDR4</td></tr>
              <tr><td><strong class="mono">LGA1700</strong></td><td>i5 13400F, i7 14700K, i9 14900KS, Ultra 9 285K</td><td class="mono">Plata seçiminə görə DDR4 / DDR5</td></tr>
              <tr><td><strong class="mono">AM5</strong></td><td>Ryzen 7600X, 7800X3D, 9950X3D</td><td class="mono">Yalnız DDR5</td></tr>
            </tbody>
          </table>
          <div style="margin-top:8px;display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--text-secondary);">
            <div>· <strong>ATX ana plata</strong> yalnız ATX korpusa sığır (mATX korpusa girmir).</div>
            <div>· <strong>Qida bloku (PSU):</strong> Ümumi sistem gücündən ~30% yüksək və 80+ sertifikatlı seç.</div>
          </div>
        </div>

        <div class="box">
          <div class="box-title">Orijinal GPU Lazer Çip Kodları</div>
          <table class="data-table">
            <thead><tr><th>Model</th><th>Əsl Çip Kodu</th><th>TDP</th><th>Ölçü</th></tr></thead>
            <tbody>${gpuCodes}</tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const list = [...getSpecsByCategory(activeTab)].sort((a, b) => a.perfScore - b.perfScore);
    const maxScore = Math.max(100, ...HARDWARE_CATALOG.filter((s) => s.category === activeTab).map((s) => s.perfScore));

    const rows = list
      .map((sp) => {
        const pct = Math.max(8, Math.min(100, Math.round((sp.perfScore / maxScore) * 100)));
        const tier = getPartTierInfo(sp);
        const marketPrice = getEffectivePartPrice(sp, multipliers);
        const isFixed5090 = sp.id === RTX_5090_SPEC_ID && isRtx5090EventActive();
        const barColor = sp.psuQuality === 'NONAME' ? 'var(--accent-danger)' : tier.color;
        return `
          <tr>
            <td>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${sp.name}</strong>
                ${renderPartTierBadgeHtml(sp)}
                ${isFixed5090 ? `<span class="tag ok" style="font-size:10px;padding:1px 6px;border-color:#76b900;color:#a3e635;">Sabit · Tədbir</span>` : ''}
              </div>
            </td>
            <td style="width:155px;">
              <div style="display:flex;align-items:center;gap:6px;">
                <div style="flex:1;height:10px;background:var(--bg-void);border:1.5px solid var(--border-subtle);border-radius:999px;overflow:hidden;">
                  <div style="width:${pct}%;height:100%;background:${barColor};border-radius:999px;"></div>
                </div>
                <span class="mono" style="font-weight:700;min-width:26px;text-align:right;">${sp.perfScore}</span>
              </div>
            </td>
            <td class="mono" style="font-weight:700;white-space:nowrap;color:var(--accent-green);">${marketPrice.toLocaleString('en-US')} ₼</td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      ${tabsHtml}
      <div class="box" style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Model və Güc</th>
              <th>Bal</th>
              <th>Qiymət</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  container.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((b) => {
    b.addEventListener('click', () => onTab(b.dataset.ctab as CatalogTab));
  });
}
