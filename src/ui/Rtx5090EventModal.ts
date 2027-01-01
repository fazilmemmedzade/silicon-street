import { getPlayerSkin, getShopTheme } from '../data/cosmeticsCatalog';
import {
  RTX_5090_FIXED_PRICE,
  RTX_5090_SKIN_ID,
  RTX_5090_TARGET_COUNT,
  RTX_5090_THEME_ID,
  formatCountdownAz,
  getRtx5090EventRemainingMs,
  isRtx5090EventActive,
} from '../data/eventConfig';
import { PlayerState } from '../types/models';
import {
  NVIDIA_LOGO_SVG,
  renderBranchBuildingPreviewSvg,
  renderSkinMiniPreviewHtml,
} from './AvatarPreview';

let previewBack = false;

export function renderRtx5090EventModal(
  container: HTMLElement,
  player: PlayerState,
  nowMs: number,
  actions: {
    onContribute: (qty: number) => void;
    onEquipPair: () => void;
  }
): void {
  const skin = getPlayerSkin(RTX_5090_SKIN_ID);
  const theme = getShopTheme(RTX_5090_THEME_ID);
  const count = Math.min(RTX_5090_TARGET_COUNT, Math.max(0, player.rtx5090EventCount ?? 0));
  const remainingCount = Math.max(0, RTX_5090_TARGET_COUNT - count);
  const pct = Math.min(100, (count / RTX_5090_TARGET_COUNT) * 100);
  const active = isRtx5090EventActive(nowMs);
  const owned = Boolean(player.cosmetics?.ownedSkins.includes(RTX_5090_SKIN_ID)) || count >= RTX_5090_TARGET_COUNT;
  const maxAffordable = Math.min(remainingCount, Math.floor(player.cash / RTX_5090_FIXED_PRICE));
  const remainingTime = formatCountdownAz(getRtx5090EventRemainingMs(nowMs));

  const defaultQty = Math.min(remainingCount, Math.max(1, Math.min(10, maxAffordable || 1)));

  container.innerHTML = `
    <div class="box rtx5090-hero-box">
      <div class="rtx5090-hero-top">
        <div class="rtx5090-brand-row">
          <span class="rtx5090-logo-badge">${NVIDIA_LOGO_SVG}</span>
          <div>
            <h3 style="margin:0;font-size:16px;color:#ecfccb;">RTX 5090 Ustası Tədbiri</h3>
            <div style="font-size:11.5px;color:#bef264;">
              Sabit qiymət: <strong class="mono">${RTX_5090_FIXED_PRICE.toLocaleString('en-US')} ₼ / ədəd</strong> · Tədbir boyunca dəyişmir
            </div>
          </div>
        </div>
        <span class="rtx5090-timer-pill">
          ${owned ? 'Mükafat Açıldı ✓' : active ? `Qalan vaxt: ${remainingTime}` : 'Tədbir bitdi'}
        </span>
      </div>

      <div class="rtx5090-preview-pair">
        <div class="rtx5090-preview-card">
          <div class="rtx5090-preview-stage">
            ${renderSkinMiniPreviewHtml(skin, { size: 96, backView: previewBack })}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;">
            <strong style="font-size:12px;color:#f8fafc;">${skin.name}</strong>
            <button type="button" class="store-seg-btn" id="btn-5090-flip" style="padding:2px 8px;font-size:10.5px;">${previewBack ? 'Ön' : 'Arxa'}</button>
          </div>
        </div>

        <div class="rtx5090-preview-card">
          <div class="rtx5090-preview-stage building">
            ${renderBranchBuildingPreviewSvg(theme, { view: 'EXTERIOR', floors: 2 })}
          </div>
          <strong style="font-size:12px;color:#f8fafc;">${theme.name}</strong>
        </div>
      </div>

      <div class="rtx5090-progress-wrap">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;">
          <span>İrəliləyiş: <strong class="mono" style="color:#a3e635;">${count.toLocaleString('en-US')} / ${RTX_5090_TARGET_COUNT.toLocaleString('en-US')}</strong></span>
          <strong class="mono" style="color:#ecfccb;">${pct.toFixed(1)}%</strong>
        </div>
        <div class="rtx5090-progress-track">
          <div class="rtx5090-progress-fill" style="width:${pct}%;"></div>
        </div>
      </div>
    </div>

    ${
      owned
        ? `
          <div class="box" style="border-color:#76b900;background:rgba(118,185,0,0.14);text-align:center;display:flex;flex-direction:column;gap:10px;align-items:center;">
            <strong style="color:#d9f99d;font-size:14px;">Təbriklər! RTX 5090 Ustası və RTX 5090 Qərargahı əbədi olaraq sənindir!</strong>
            <button class="btn-success" id="btn-5090-equip-pair" style="padding:9px 18px;font-size:13px;">İndi Geyin və Tətbiq Et</button>
          </div>
        `
        : active
          ? `
            <div class="box" style="border-color:rgba(118,185,0,0.45);display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:12px;">
                <span>Kassan: <strong class="mono" style="color:#4ade80;">${player.cash.toLocaleString('en-US')} ₼</strong></span>
                <span>Qalan hədəf: <strong class="mono">${remainingCount.toLocaleString('en-US')} ədəd</strong></span>
              </div>

              <div class="rtx5090-quick-row">
                <button type="button" data-5090-qty="1">+1</button>
                <button type="button" data-5090-qty="10">+10</button>
                <button type="button" data-5090-qty="100">+100</button>
                <button type="button" data-5090-qty="500">+500</button>
                <button type="button" data-5090-qty="${Math.max(1, maxAffordable)}" ${maxAffordable <= 0 ? 'disabled' : ''}>Maks (${maxAffordable.toLocaleString('en-US')})</button>
              </div>

              <div class="rtx5090-input-row">
                <input
                  id="inp-5090-qty"
                  type="number"
                  min="1"
                  max="${remainingCount}"
                  value="${defaultQty}"
                  style="flex:1;min-width:90px;padding:8px 10px;font-size:14px;"
                />
                <button class="btn-success" id="btn-5090-pay" style="padding:9px 16px;font-size:13px;background:linear-gradient(180deg,#84cc16,#65a30d);border-color:#a3e635;color:#052e16;font-weight:800;">
                  Ödə və İrəlilə
                </button>
              </div>

              <div id="txt-5090-cost" class="mono" style="font-size:12px;color:#cbd5e1;text-align:center;"></div>

              <div style="font-size:11px;color:var(--text-muted);line-height:1.45;border-top:1px solid var(--border-subtle);padding-top:8px;">
                Bu bölmə anbar və satışla əlaqəli deyil. Ödənilən məbləğ geri qaytarılmır; 5,000 ədədə çatdıqda NVIDIA loqolu 5090 cütlüyü Qarderobuna əbədi açılır.
              </div>
            </div>
          `
          : `
            <div class="box" style="text-align:center;color:var(--text-muted);">
              Bu tədbirin müddəti başa çatıb.
            </div>
          `
    }
  `;

  container.querySelector('#btn-5090-flip')?.addEventListener('click', () => {
    previewBack = !previewBack;
    renderRtx5090EventModal(container, player, nowMs, actions);
  });

  container.querySelector('#btn-5090-equip-pair')?.addEventListener('click', () => {
    actions.onEquipPair();
  });

  const qtyInput = container.querySelector<HTMLInputElement>('#inp-5090-qty');
  const payBtn = container.querySelector<HTMLButtonElement>('#btn-5090-pay');
  const costText = container.querySelector<HTMLElement>('#txt-5090-cost');

  const updateCostUi = () => {
    if (!qtyInput || !payBtn || !costText) return;
    const raw = Math.floor(Number(qtyInput.value) || 0);
    const clamped = Math.max(1, Math.min(remainingCount, raw));
    const totalCost = clamped * RTX_5090_FIXED_PRICE;
    const canPay = raw >= 1 && raw <= remainingCount && player.cash >= totalCost;
    payBtn.disabled = !canPay;
    costText.innerHTML =
      player.cash >= totalCost
        ? `${clamped.toLocaleString('en-US')} ədəd × ${RTX_5090_FIXED_PRICE.toLocaleString('en-US')} ₼ = <strong style="color:#a3e635;">${totalCost.toLocaleString('en-US')} ₼</strong>`
        : `${clamped.toLocaleString('en-US')} ədəd = <strong style="color:#f87171;">${totalCost.toLocaleString('en-US')} ₼</strong> (kassada çatmır)`;
  };

  if (qtyInput) {
    updateCostUi();
    qtyInput.addEventListener('input', updateCostUi);
    container.querySelectorAll<HTMLButtonElement>('[data-5090-qty]').forEach((b) => {
      b.addEventListener('click', () => {
        const val = Math.max(1, Math.min(remainingCount, Number(b.dataset['5090Qty'] ?? '1')));
        qtyInput.value = String(val);
        updateCostUi();
      });
    });
    payBtn?.addEventListener('click', () => {
      const qty = Math.max(1, Math.min(remainingCount, Math.floor(Number(qtyInput.value) || 0)));
      if (qty > 0 && player.cash >= qty * RTX_5090_FIXED_PRICE) {
        actions.onContribute(qty);
      }
    });
  }
}
