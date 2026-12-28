import { AdminPlayerRow, TradeMessage } from '../types/models';
import { censorProfanity } from '../systems/ProfanityFilter';

export type AdminTab = 'PLAYERS' | 'CHAT_MOD';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRemainingMute(mutedUntil: number): string {
  const diff = mutedUntil - Date.now();
  if (diff <= 0) return '';
  const totalSec = Math.ceil(diff / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}d ${secs}s` : `${secs}s`;
}

let cachedAmount = 1000;

export function renderAdminPanelModal(
  container: HTMLElement,
  opts: {
    activeTab: AdminTab;
    players: AdminPlayerRow[];
    loading: boolean;
    messages: TradeMessage[];
    onTab: (tab: AdminTab) => void;
    onRefresh: () => void;
    onAdjustCash: (username: string, mode: 'ADD' | 'SUB' | 'RESET', amount: number) => void;
    onSetTimeout: (username: string, durationMinutes: number) => void;
    onDeleteMessage: (messageId: string) => void;
  }
): void {
  const tabHeader = `
    <div class="tabs">
      <button class="tab-btn ${opts.activeTab === 'PLAYERS' ? 'active' : ''}" data-adm-tab="PLAYERS">Oyunçular (${opts.players.length})</button>
      <button class="tab-btn ${opts.activeTab === 'CHAT_MOD' ? 'active' : ''}" data-adm-tab="CHAT_MOD">Çat Moderasiya (${opts.messages.length})</button>
    </div>
  `;

  let body = '';
  if (opts.activeTab === 'PLAYERS') {
    const rows = opts.players
      .map((p) => {
        const muteText = formatRemainingMute(p.chatMutedUntil);
        const cashDisplay = p.isOwner ? '∞ ₼' : `${p.cash.toLocaleString('en-US')} ₼`;
        return `
          <tr>
            <td>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong>${escapeHtml(censorProfanity(p.username))}</strong>
                ${p.isOwner ? '<span class="tag warn" style="border-color:#ffbe2e;color:#ffe082;">OWNER</span>' : ''}
                ${muteText ? `<span class="tag bad">Mute: ${muteText}</span>` : ''}
              </div>
            </td>
            <td class="mono" style="color:${p.isOwner ? '#ffe082' : 'var(--accent-green)'};font-weight:700;white-space:nowrap;">${cashDisplay}</td>
            <td>
              ${
                p.isOwner
                  ? `<span style="font-size:11px;color:var(--text-muted);">Sonsuz balans</span>`
                  : `<div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button class="btn-success" data-adm-cash="ADD:${escapeHtml(p.username)}" style="padding:3px 7px;font-size:11px;">+ Pul</button>
                      <button data-adm-cash="SUB:${escapeHtml(p.username)}" style="padding:3px 7px;font-size:11px;">- Pul</button>
                      <button data-adm-cash="RESET:${escapeHtml(p.username)}" style="padding:3px 7px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">0 ₼</button>
                    </div>`
              }
            </td>
            <td>
              ${
                p.isOwner
                  ? `<span style="font-size:11px;color:var(--text-muted);">Toxunulmaz</span>`
                  : `<div style="display:flex;gap:3px;flex-wrap:wrap;">
                      <button data-adm-mute="${escapeHtml(p.username)}:1" style="padding:2px 6px;font-size:10.5px;">1d</button>
                      <button data-adm-mute="${escapeHtml(p.username)}:5" style="padding:2px 6px;font-size:10.5px;">5d</button>
                      <button data-adm-mute="${escapeHtml(p.username)}:15" style="padding:2px 6px;font-size:10.5px;">15d</button>
                      <button data-adm-mute="${escapeHtml(p.username)}:60" style="padding:2px 6px;font-size:10.5px;">1s</button>
                      ${muteText ? `<button class="btn-primary" data-adm-mute="${escapeHtml(p.username)}:0" style="padding:2px 6px;font-size:10.5px;">Aç</button>` : ''}
                    </div>`
              }
            </td>
          </tr>
        `;
      })
      .join('');

    body = `
      <div class="box" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 10px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong style="font-size:12px;">Məbləğ:</strong>
          <input id="adm-amount-input" type="number" min="0" step="100" value="${cachedAmount}" style="width:110px;padding:5px 8px;font-size:12px;" />
          <button type="button" data-adm-preset="1000" style="padding:4px 7px;font-size:11px;">1K</button>
          <button type="button" data-adm-preset="10000" style="padding:4px 7px;font-size:11px;">10K</button>
          <button type="button" data-adm-preset="50000" style="padding:4px 7px;font-size:11px;">50K</button>
          <button type="button" data-adm-preset="100000" style="padding:4px 7px;font-size:11px;">100K</button>
        </div>
        <button id="adm-refresh-btn" style="padding:5px 10px;font-size:11.5px;">${opts.loading ? 'Yüklənir...' : 'Yenilə'}</button>
      </div>
      <div class="box">
        <div class="box-title">Bütün Oyunçular (Owner Moderasiya)</div>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Oyunçu</th><th>Kassa</th><th>Pul İdarəsi</th><th>Çat Timeout</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="4">Oyunçu tapılmadı</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    const msgRows = [...opts.messages]
      .reverse()
      .slice(0, 50)
      .map((m) => {
        const dt = new Date(m.timestamp);
        const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        return `
          <tr>
            <td class="mono" style="font-size:10.5px;color:var(--text-muted);white-space:nowrap;">${timeStr}</td>
            <td><strong>${escapeHtml(censorProfanity(m.senderName))}</strong></td>
            <td style="word-break:break-word;">${escapeHtml(censorProfanity(m.text))}</td>
            <td style="white-space:nowrap;display:flex;gap:4px;">
              <button data-adm-del-msg="${escapeHtml(m.id)}" style="padding:3px 7px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">Sil</button>
              ${
                m.senderId !== 'system'
                  ? `<button data-adm-mute="${escapeHtml(m.senderName)}:5" style="padding:3px 7px;font-size:11px;">5d Susdur</button>`
                  : ''
              }
            </td>
          </tr>
        `;
      })
      .join('');

    body = `
      <div class="box">
        <div class="box-title">Qlobal Çat Mesajları (Son 50)</div>
        <div style="overflow-x:auto;">
          <table class="data-table">
            <thead><tr><th>Saat</th><th>Göndərən</th><th>Mesaj</th><th></th></tr></thead>
            <tbody>${msgRows || '<tr><td colspan="4">Mesaj yoxdur</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  container.innerHTML = tabHeader + body;

  container.querySelectorAll<HTMLButtonElement>('[data-adm-tab]').forEach((b) => {
    b.addEventListener('click', () => opts.onTab(b.dataset.admTab as AdminTab));
  });
  container.querySelector('#adm-refresh-btn')?.addEventListener('click', opts.onRefresh);

  const amtInput = container.querySelector<HTMLInputElement>('#adm-amount-input');
  amtInput?.addEventListener('input', () => {
    const v = Math.max(0, Math.floor(Number(amtInput.value) || 0));
    cachedAmount = v;
  });
  container.querySelectorAll<HTMLButtonElement>('[data-adm-preset]').forEach((b) => {
    b.addEventListener('click', () => {
      const v = Number(b.dataset.admPreset) || 1000;
      cachedAmount = v;
      if (amtInput) amtInput.value = String(v);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-adm-cash]').forEach((b) => {
    b.addEventListener('click', () => {
      const raw = b.dataset.admCash ?? '';
      const idx = raw.indexOf(':');
      if (idx < 0) return;
      const mode = raw.slice(0, idx) as 'ADD' | 'SUB' | 'RESET';
      const username = raw.slice(idx + 1);
      const amount = Math.max(0, Math.floor(Number(amtInput?.value ?? cachedAmount) || 0));
      opts.onAdjustCash(username, mode, amount);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-adm-mute]').forEach((b) => {
    b.addEventListener('click', () => {
      const raw = b.dataset.admMute ?? '';
      const idx = raw.lastIndexOf(':');
      if (idx < 0) return;
      const username = raw.slice(0, idx);
      const mins = Number(raw.slice(idx + 1)) || 0;
      opts.onSetTimeout(username, mins);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-adm-del-msg]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.admDelMsg) opts.onDeleteMessage(b.dataset.admDelMsg);
    });
  });
}
