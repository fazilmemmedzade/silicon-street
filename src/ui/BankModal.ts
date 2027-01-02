import { BankTransferRecord, LeaderboardEntry, TransferKind } from '../types/models';
import { censorProfanity } from '../systems/ProfanityFilter';
import { renderSkinHeadAvatarHtml } from './AvatarPreview';

export type BankTab = 'TRANSFER' | 'LOAN';
export const MAX_BANK_LOAN = 500000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(ts: number): string {
  try {
    const d = new Date(ts);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

export interface BankModalOptions {
  activeTab: BankTab;
  playerName: string;
  playerCash: number;
  bankLoanBalance: number;
  accounts: LeaderboardEntry[];
  onlineUsernames: Set<string>;
  selectedUsername: string | null;
  searchQuery: string;
  amountDraft: string;
  noteDraft: string;
  kindDraft: TransferKind;
  dueDateDraft: string;
  loanAmountDraft: string;
  repayAmountDraft: string;
  history: BankTransferRecord[];
  loading: boolean;
  sending: boolean;
  error: string | null;
  onTabChange: (tab: BankTab) => void;
  onRefresh: () => void;
  onSearchChange: (q: string) => void;
  onSelectRecipient: (username: string | null) => void;
  onDraftChange: (amount: string, note: string) => void;
  onKindChange: (kind: TransferKind) => void;
  onDueDateChange: (dueDate: string) => void;
  onLoanDraftChange: (loanAmount: string, repayAmount: string) => void;
  onBorrow: (amount: number) => void;
  onRepay: (amount: number) => void;
  onSend: (
    targetUsername: string,
    amount: number,
    note: string,
    kind: TransferKind,
    dueDate: string
  ) => void;
  onPayDebt?: (recordId: string) => void;
}

export function renderBankModal(container: HTMLElement, opts: BankModalOptions): void {
  const meLower = opts.playerName.trim().toLowerCase();
  const q = opts.searchQuery.trim().toLowerCase();
  const loanBalance = Math.max(0, Math.floor(opts.bankLoanBalance));
  const remainingLimit = Math.max(0, MAX_BANK_LOAN - loanBalance);

  const otherAccounts = opts.accounts.filter(
    (a) => a.username.trim().toLowerCase() !== meLower
  );
  const filtered = q
    ? otherAccounts.filter((a) => a.username.toLowerCase().includes(q))
    : otherAccounts;

  const selectedEntry = opts.selectedUsername
    ? otherAccounts.find(
        (a) => a.username.toLowerCase() === opts.selectedUsername!.trim().toLowerCase()
      ) ?? null
    : null;

  const preserveFocusId =
    document.activeElement instanceof HTMLElement ? document.activeElement.id : '';
  const preserveSelection =
    document.activeElement instanceof HTMLInputElement
      ? [document.activeElement.selectionStart, document.activeElement.selectionEnd]
      : null;

  const tabsHtml = `
    <div class="tabs" style="margin-bottom:8px;">
      <button type="button" class="tab-btn ${opts.activeTab === 'TRANSFER' ? 'active' : ''}" data-bank-tab="TRANSFER" style="flex:1;">
        Oyunçuya Pul Göndər
      </button>
      <button type="button" class="tab-btn ${opts.activeTab === 'LOAN' ? 'active' : ''}" data-bank-tab="LOAN" style="flex:1;">
        Bankdan Pul Al (0% faiz)
      </button>
    </div>
  `;

  if (opts.activeTab === 'LOAN') {
    const unpaidPlayerDebts = opts.history
      .filter((h) => h.direction === 'RECEIVED' && h.kind === 'DEBT' && !h.settled)
      .reduce((sum, h) => sum + Math.max(0, Math.floor(h.amount)), 0);
    const totalDebt = loanBalance + unpaidPlayerDebts;

    container.innerHTML = `
      ${tabsHtml}
      <div class="box" style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;">
        <div>
          <div style="font-size:11.5px;color:var(--text-muted);">Sənin Kassan</div>
          <div class="mono" style="font-size:20px;font-weight:700;color:var(--accent-copper);">
            ${opts.playerCash.toLocaleString('az-AZ')} ₼
          </div>
        </div>
        <div>
          <div style="font-size:11.5px;color:var(--text-muted);">Aktiv Bank Borcun (0% faiz)</div>
          <div class="mono" style="font-size:20px;font-weight:700;color:${loanBalance > 0 ? '#ffd180' : 'var(--accent-green)'};">
            ${loanBalance.toLocaleString('az-AZ')} ₼
          </div>
        </div>
        <div>
          <div style="font-size:11.5px;color:var(--text-muted);">Qalan Limit</div>
          <div class="mono" style="font-size:20px;font-weight:700;color:var(--text-primary);">
            ${remainingLimit.toLocaleString('az-AZ')} ₼
          </div>
        </div>
      </div>

      ${
        opts.error
          ? `<div id="bank-error" style="color:#ff8a87;font-size:12px;padding:7px 10px;border:1px solid var(--accent-danger);background:#241214;border-radius:4px;margin-bottom:8px;">${escapeHtml(opts.error)}</div>`
          : ''
      }

      <form id="bank-borrow-form" class="box" style="padding:12px;display:flex;flex-direction:column;gap:8px;">
        <div class="box-title">Bankdan Pul Al (0% faiz · əlavə ödəniş yoxdur)</div>
        <div style="font-size:12px;color:var(--text-secondary);">
          Maksimum limit: <strong class="mono">${MAX_BANK_LOAN.toLocaleString('az-AZ')} ₼</strong>. Götürdüyün məbləği elə eyni qədər geri ödəyirsən — heç bir faiz yoxdur.
        </div>
        <input
          id="bank-loan-amount-input"
          type="number"
          min="1"
          max="${remainingLimit}"
          step="1"
          value="${escapeHtml(opts.loanAmountDraft)}"
          placeholder="Məbləği yaz (₼)"
          style="width:100%;padding:8px 10px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:13px;"
        />
        <button
          type="submit"
          class="btn-primary"
          ${remainingLimit <= 0 ? 'disabled' : ''}
          style="padding:9px 14px;font-size:13px;font-weight:700;"
        >
          ${remainingLimit <= 0 ? 'Limit dolub' : 'Bankdan Pul Al (0% faiz)'}
        </button>
      </form>

      <form id="bank-repay-form" class="box" style="padding:12px;display:flex;flex-direction:column;gap:8px;">
        <div class="box-title">Bank Borcunu Qaytar</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input
            id="bank-repay-amount-input"
            type="number"
            min="1"
            max="${loanBalance}"
            step="1"
            value="${escapeHtml(opts.repayAmountDraft)}"
            placeholder="Qaytarılacaq məbləğ (₼)"
            style="flex:1 1 160px;padding:8px 10px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:13px;"
          />
          <button
            type="button"
            id="btn-bank-repay-all"
            class="btn-secondary"
            ${loanBalance <= 0 || opts.playerCash <= 0 ? 'disabled' : ''}
            style="padding:8px 12px;font-size:12px;"
          >
            Hamısını ödə
          </button>
        </div>
        <button
          type="submit"
          class="btn-success"
          ${loanBalance <= 0 ? 'disabled' : ''}
          style="padding:9px 14px;font-size:13px;font-weight:700;"
        >
          ${loanBalance <= 0 ? 'Aktiv borcun yoxdur' : 'Borcu Qaytar'}
        </button>
      </form>

      <div class="box" style="padding:10px 12px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;">
        <div class="box-title">Borc Xülasəsi</div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="color:var(--text-secondary);">Bank borcun (0% faiz):</span>
          <strong class="mono" style="color:${loanBalance > 0 ? '#ffd180' : 'var(--accent-green)'};">${loanBalance.toLocaleString('az-AZ')} ₼</strong>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="color:var(--text-secondary);">Oyunçulara olan borcun:</span>
          <strong class="mono" style="color:${unpaidPlayerDebts > 0 ? '#ffd180' : 'var(--accent-green)'};">${unpaidPlayerDebts.toLocaleString('az-AZ')} ₼</strong>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid var(--border-subtle);font-size:13.5px;">
          <span><strong>Cəmi borcun:</strong></span>
          <strong class="mono" style="color:${totalDebt > 0 ? '#ff9f89' : 'var(--accent-green)'};">${totalDebt.toLocaleString('az-AZ')} ₼</strong>
        </div>
      </div>
    `;

    container.querySelectorAll<HTMLElement>('[data-bank-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-bank-tab') as BankTab;
        if (t === 'TRANSFER' || t === 'LOAN') opts.onTabChange(t);
      });
    });

    const loanInp = container.querySelector<HTMLInputElement>('#bank-loan-amount-input');
    const repayInp = container.querySelector<HTMLInputElement>('#bank-repay-amount-input');
    loanInp?.addEventListener('input', () => {
      opts.onLoanDraftChange(loanInp.value, repayInp?.value ?? '');
    });
    repayInp?.addEventListener('input', () => {
      opts.onLoanDraftChange(loanInp?.value ?? '', repayInp.value);
    });

    container.querySelector('#bank-borrow-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      opts.onBorrow(Math.floor(Number(loanInp?.value ?? 0)));
    });

    container.querySelector('#bank-repay-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      opts.onRepay(Math.floor(Number(repayInp?.value ?? 0)));
    });

    container.querySelector('#btn-bank-repay-all')?.addEventListener('click', () => {
      const payAmt = Math.min(loanBalance, Math.floor(opts.playerCash));
      if (payAmt > 0) opts.onRepay(payAmt);
    });

    return;
  }

  const rowsHtml = filtered
    .map((acc) => {
      const isOnline = opts.onlineUsernames.has(acc.username.trim().toLowerCase());
      const isSelected =
        selectedEntry && selectedEntry.username.toLowerCase() === acc.username.toLowerCase();
      return `
        <div
          class="bank-player-row"
          data-select-user="${escapeHtml(acc.username)}"
          style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border:1px solid ${
            isSelected ? 'var(--accent-copper)' : 'var(--border-subtle)'
          };background:${
            isSelected ? 'rgba(217,130,43,0.16)' : 'rgba(255,255,255,0.02)'
          };cursor:pointer;border-radius:6px;"
        >
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            ${renderSkinHeadAvatarHtml(acc.skinId, 28)}
            <div style="min-width:0;">
              <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(censorProfanity(acc.username))}
              </div>
              <div class="mono" style="font-size:10.5px;color:${
                isOnline ? 'var(--accent-green)' : 'var(--text-muted)'
              };">
                ${isOnline ? '● Online' : '○ Offline'} · Kassa: ${acc.cash.toLocaleString('az-AZ')} ₼
              </div>
            </div>
          </div>
          <button
            type="button"
            class="${isSelected ? 'btn-primary' : 'btn-secondary'}"
            data-select-user="${escapeHtml(acc.username)}"
            style="padding:4px 10px;font-size:11.5px;flex-shrink:0;"
          >
            ${isSelected ? 'Seçildi' : 'Seç'}
          </button>
        </div>
      `;
    })
    .join('');

  const historyHtml = opts.history
    .slice()
    .reverse()
    .slice(0, 20)
    .map((h) => {
      const isSent = h.direction === 'SENT';
      const kindBadge =
        h.kind === 'DEBT'
          ? `<span class="tag warn" style="margin-right:6px;">Borc</span>`
          : h.kind === 'GIFT'
            ? `<span class="tag ok" style="margin-right:6px;">Hədiyyə</span>`
            : '';
      const dueDisplay = h.dueDate ? h.dueDate.split('T')[0] : '';
      const dueText =
        h.kind === 'DEBT' && dueDisplay
          ? `<span class="mono" style="color:#ffd180;margin-left:6px;font-size:11px;">(Son tarix: ${escapeHtml(dueDisplay)})</span>`
          : '';
      const statusBadge = h.settled
        ? `<span class="tag ok" style="margin-left:6px;">Ödənildi</span>`
        : h.penalized
          ? `<span class="tag bad" style="margin-left:6px;">Gecikdi</span>`
          : '';
      const payBtn =
        !isSent && h.kind === 'DEBT' && !h.settled && opts.onPayDebt
          ? `<button type="button" class="btn-primary btn-bank-pay-debt" data-debt-id="${escapeHtml(h.id)}" ${opts.sending ? 'disabled' : ''} style="padding:3px 8px;font-size:11px;margin-left:4px;">Borcu ödə</button>`
          : '';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-bottom:1px solid var(--border-subtle);font-size:12px;">
          <div style="min-width:0;">
            <span class="tag ${isSent ? 'warn' : 'ok'}" style="margin-right:6px;">
              ${isSent ? 'Göndərildi' : 'Gəldi'}
            </span>
            ${kindBadge}
            <strong>${escapeHtml(censorProfanity(h.peerName))}</strong>
            ${dueText}
            ${statusBadge}
            ${h.note ? `<span style="color:var(--text-muted);margin-left:6px;">· ${escapeHtml(censorProfanity(h.note))}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
            <span class="mono" style="font-weight:700;color:${isSent ? '#ff9f89' : 'var(--accent-green)'};">
              ${isSent ? '-' : '+'}${h.amount.toLocaleString('az-AZ')} ₼
            </span>
            ${payBtn}
            <span class="mono" style="font-size:10.5px;color:var(--text-muted);">${formatTime(h.timestamp)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    ${tabsHtml}
    <div class="box" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
      <div>
        <div style="font-size:11.5px;color:var(--text-muted);">Sənin Bank / Kassa Balansın</div>
        <div class="mono" style="font-size:20px;font-weight:700;color:var(--accent-copper);">
          ${opts.playerCash.toLocaleString('az-AZ')} ₼
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="mono" style="font-size:11.5px;color:var(--text-secondary);">
          ${otherAccounts.length} qeydiyyatlı oyunçu
        </span>
        <button type="button" id="btn-bank-refresh" ${opts.loading ? 'disabled' : ''} style="padding:5px 10px;font-size:11.5px;">
          ${opts.loading ? 'Yüklənir...' : 'Yenilə'}
        </button>
      </div>
    </div>

    <div class="box" style="padding:10px 12px;">
      <div class="box-title">1. Alıcını Seç (yalnız real mövcud hesablar)</div>
      <input
        id="bank-search-input"
        type="text"
        value="${escapeHtml(opts.searchQuery)}"
        placeholder="Oyunçu adı ilə axtar..."
        autocomplete="off"
        style="width:100%;padding:7px 10px;margin:6px 0 8px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:12.5px;"
      />
      <div style="display:flex;flex-direction:column;gap:6px;max-height:175px;overflow-y:auto;padding-right:2px;">
        ${
          opts.loading && otherAccounts.length === 0
            ? `<div style="text-align:center;color:var(--text-muted);padding:14px;font-size:12px;">Oyunçular yüklənir...</div>`
            : rowsHtml ||
              `<div style="text-align:center;color:var(--text-muted);padding:14px;font-size:12px;">
                ${
                  q
                    ? `"${escapeHtml(opts.searchQuery)}" adlı oyunçu hesabı tapılmadı.`
                    : 'Köçürmə üçün başqa qeydiyyatlı oyunçu tapılmadı.'
                }
              </div>`
        }
      </div>
    </div>

    <form id="bank-transfer-form" class="box" style="padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
      <div class="box-title">2. Köçürmə Məlumatları</div>

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border:1px dashed ${
        selectedEntry ? 'var(--accent-copper)' : 'var(--border-strong)'
      };border-radius:6px;background:rgba(0,0,0,0.2);font-size:12.5px;">
        ${
          selectedEntry
            ? `<div style="display:flex;align-items:center;gap:8px;">
                ${renderSkinHeadAvatarHtml(selectedEntry.skinId, 24)}
                <span>Alıcı: <strong>${escapeHtml(censorProfanity(selectedEntry.username))}</strong></span>
              </div>
              <button type="button" id="btn-bank-clear-target" style="padding:2px 8px;font-size:11px;">Dəyiş</button>`
            : `<span style="color:var(--text-muted);">Hələ alıcı seçilməyib — yuxarıdakı siyahıdan oyunçu seç.</span>`
        }
      </div>

      <input
        id="bank-amount-input"
        type="number"
        min="1"
        step="1"
        value="${escapeHtml(opts.amountDraft)}"
        placeholder="Məbləği yaz (₼)"
        style="width:100%;padding:8px 10px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:13px;"
      />

      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <button
          type="button"
          class="${opts.kindDraft === 'NORMAL' ? 'btn-primary' : 'btn-secondary'} btn-bank-kind"
          data-kind="NORMAL"
          style="padding:5px 10px;font-size:11.5px;"
        >Adi</button>
        <button
          type="button"
          class="${opts.kindDraft === 'DEBT' ? 'btn-primary' : 'btn-secondary'} btn-bank-kind"
          data-kind="DEBT"
          style="padding:5px 10px;font-size:11.5px;"
        >Borc</button>
        <button
          type="button"
          class="${opts.kindDraft === 'GIFT' ? 'btn-primary' : 'btn-secondary'} btn-bank-kind"
          data-kind="GIFT"
          style="padding:5px 10px;font-size:11.5px;"
        >Hədiyyə</button>
      </div>

      ${
        opts.kindDraft === 'DEBT'
          ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px;">
              <label for="bank-due-date-input" style="color:var(--text-secondary);">Son ödəmə tarixi (istəyə bağlı):</label>
              <input
                id="bank-due-date-input"
                type="date"
                value="${escapeHtml(opts.dueDateDraft)}"
                style="padding:5px 8px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:12px;"
              />
            </div>`
          : ''
      }

      <input
        id="bank-note-input"
        type="text"
        maxlength="60"
        value="${escapeHtml(opts.noteDraft)}"
        placeholder="Qeyd (istəyə bağlı)"
        autocomplete="off"
        style="width:100%;padding:7px 10px;border-radius:6px;border:1px solid var(--border-strong);background:var(--bg-input);color:var(--text-primary);font-size:12.5px;"
      />

      ${
        opts.error
          ? `<div id="bank-error" style="color:#ff8a87;font-size:12px;padding:6px 8px;border:1px solid var(--accent-danger);background:#241214;border-radius:4px;">${escapeHtml(opts.error)}</div>`
          : ''
      }

      <button
        type="submit"
        class="btn-primary"
        id="btn-bank-send"
        ${!selectedEntry || opts.sending ? 'disabled' : ''}
        style="padding:9px 14px;font-size:13px;font-weight:700;"
      >
        ${
          opts.sending
            ? 'Hesab yoxlanılır və göndərilir...'
            : selectedEntry
              ? `${escapeHtml(selectedEntry.username)} hesabına Pul Göndər`
              : 'Əvvəlcə siyahıdan alıcı seç'
        }
      </button>
    </form>

    <div class="box" style="padding:8px 10px;">
      <div class="box-title">Əməliyyat Tarixçəsi</div>
      <div style="max-height:150px;overflow-y:auto;">
        ${
          historyHtml ||
          `<div style="text-align:center;color:var(--text-muted);padding:10px;font-size:12px;">Hələ bank köçürməsi yoxdur.</div>`
        }
      </div>
    </div>
  `;

  if (preserveFocusId) {
    const nextEl = container.querySelector<HTMLInputElement>(`#${preserveFocusId}`);
    if (nextEl) {
      nextEl.focus();
      if (preserveSelection && preserveSelection[0] !== null && preserveSelection[1] !== null) {
        try {
          nextEl.setSelectionRange(preserveSelection[0], preserveSelection[1]);
        } catch {
          // ignore
        }
      }
    }
  }

  container.querySelectorAll<HTMLElement>('[data-bank-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-bank-tab') as BankTab;
      if (t === 'TRANSFER' || t === 'LOAN') opts.onTabChange(t);
    });
  });

  container.querySelector('#btn-bank-refresh')?.addEventListener('click', opts.onRefresh);

  const searchInput = container.querySelector<HTMLInputElement>('#bank-search-input');
  searchInput?.addEventListener('input', () => {
    opts.onSearchChange(searchInput.value);
  });

  container.querySelectorAll<HTMLElement>('[data-select-user]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const uname = el.getAttribute('data-select-user');
      if (uname) opts.onSelectRecipient(uname);
    });
  });

  container.querySelector('#btn-bank-clear-target')?.addEventListener('click', () => {
    opts.onSelectRecipient(null);
  });

  const amountInput = container.querySelector<HTMLInputElement>('#bank-amount-input');
  const noteInput = container.querySelector<HTMLInputElement>('#bank-note-input');
  amountInput?.addEventListener('input', () => {
    opts.onDraftChange(amountInput.value, noteInput?.value ?? '');
  });
  noteInput?.addEventListener('input', () => {
    opts.onDraftChange(amountInput?.value ?? '', noteInput.value);
  });

  container.querySelectorAll<HTMLElement>('.btn-bank-kind').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-kind') as TransferKind | null;
      if (k === 'NORMAL' || k === 'DEBT' || k === 'GIFT') {
        opts.onKindChange(k);
      }
    });
  });

  const dueDateInput = container.querySelector<HTMLInputElement>('#bank-due-date-input');
  dueDateInput?.addEventListener('input', () => {
    opts.onDueDateChange(dueDateInput.value);
  });

  container.querySelectorAll<HTMLElement>('.btn-bank-pay-debt').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-debt-id');
      if (id && opts.onPayDebt) opts.onPayDebt(id);
    });
  });

  container.querySelector('#bank-transfer-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!selectedEntry || opts.sending) return;
    const amount = Math.floor(Number(amountInput?.value ?? 0));
    const note = (noteInput?.value ?? '').trim();
    const dueDate = opts.kindDraft === 'DEBT' ? (dueDateInput?.value ?? opts.dueDateDraft).trim() : '';
    opts.onSend(selectedEntry.username, amount, note, opts.kindDraft, dueDate);
  });
}
