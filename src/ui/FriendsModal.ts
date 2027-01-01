import { DirectMessageEntry, FriendEntry, FriendListState } from '../types/models';
import { censorProfanity } from '../systems/ProfanityFilter';
import { renderSkinHeadAvatarHtml } from './AvatarPreview';

export type FriendsTab = 'FRIENDS' | 'REQUESTS';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MONTHS_AZ = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'İyun',
  'İyul',
  'Avqust',
  'Sentyabr',
  'Oktyabr',
  'Noyabr',
  'Dekabr',
];

function getDateKey(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

function formatDateLabelAz(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const day = d.getDate();
    const month = MONTHS_AZ[d.getMonth()] ?? '';
    const year = d.getFullYear();
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
    const key = getDateKey(iso);
    const base = `${day} ${month} ${year}`;
    if (key === todayKey) return `Bu gün · ${day} ${month}`;
    if (key === yestKey) return `Dünən · ${day} ${month}`;
    return base;
  } catch {
    return '';
  }
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export function renderFriendsModal(
  container: HTMLElement,
  opts: {
    activeTab: FriendsTab;
    state: FriendListState;
    loading: boolean;
    myAccountId: string;
    onlineUsernames: Set<string>;
    activeChatFriend: FriendEntry | null;
    messages: DirectMessageEntry[];
    chatLoading: boolean;
    onTab: (tab: FriendsTab) => void;
    onRefresh: () => void;
    onSendRequest: (username: string) => void;
    onRespondRequest: (requestId: string, accept: boolean) => void;
    onRemoveFriend: (friendAccountId: string) => void;
    onOpenChat: (friend: FriendEntry) => void;
    onCloseChat: () => void;
    onSendMessage: (friendAccountId: string, body: string) => void;
  }
): void {
  if (opts.activeChatFriend) {
    const f = opts.activeChatFriend;
    const isOnline = opts.onlineUsernames.has(f.username.trim().toLowerCase());
    let lastDateKey = '';
    const msgRows = opts.messages
      .map((m) => {
        const mine = m.senderId === opts.myAccountId;
        const dateKey = getDateKey(m.createdAt);
        let sepHtml = '';
        if (dateKey && dateKey !== lastDateKey) {
          lastDateKey = dateKey;
          sepHtml = `<div class="dm-date-sep"><span>${escapeHtml(formatDateLabelAz(m.createdAt))}</span></div>`;
        }
        return `
          ${sepHtml}
          <div class="dm-msg ${mine ? 'mine' : ''}">
            <div class="dm-msg-body">${escapeHtml(censorProfanity(m.body))}</div>
            <div class="dm-msg-time mono">${formatTime(m.createdAt)}</div>
          </div>
        `;
      })
      .join('');
    const nextLogHtml =
      opts.chatLoading && opts.messages.length === 0
        ? `<div style="text-align:center;color:var(--text-muted);font-size:12px;margin:auto;">Yüklənir...</div>`
        : msgRows || `<div style="text-align:center;color:var(--text-muted);font-size:12px;margin:auto;">Hələ mesaj yoxdur. İlk mesajı yaz!</div>`;

    // Preserve #dm-input value and focus when this same friend's chat is already open
    const existingLog = container.querySelector<HTMLElement>('#dm-chat-log');
    if (existingLog && existingLog.dataset.friendId === f.accountId) {
      const wasNearBottom = existingLog.scrollHeight - existingLog.scrollTop - existingLog.clientHeight < 64;
      const prevCount = Number(existingLog.dataset.msgCount ?? '0');
      existingLog.innerHTML = nextLogHtml;
      existingLog.dataset.msgCount = String(opts.messages.length);
      if (wasNearBottom || opts.messages.length > prevCount) {
        existingLog.scrollTop = existingLog.scrollHeight;
      }
      const statusEl = container.querySelector<HTMLElement>('#dm-online-status');
      if (statusEl) {
        statusEl.textContent = isOnline ? 'Online' : 'Offline';
        statusEl.style.color = isOnline ? 'var(--accent-green)' : 'var(--text-muted)';
      }
      return;
    }

    container.innerHTML = `
      <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <button id="btn-dm-back" style="padding:4px 8px;font-size:12px;">←</button>
          ${renderSkinHeadAvatarHtml(f.skinId, 30)}
          <div style="display:flex;flex-direction:column;min-width:0;">
            <strong style="font-size:13px;">${escapeHtml(censorProfanity(f.username))}</strong>
            <span id="dm-online-status" class="mono" style="font-size:10.5px;color:${isOnline ? 'var(--accent-green)' : 'var(--text-muted)'};">${isOnline ? 'Online' : 'Offline'}</span>
          </div>
        </div>
        <button id="btn-dm-refresh" style="padding:4px 9px;font-size:11px;">Yenilə</button>
      </div>
      <div id="dm-chat-log" class="dm-log" data-friend-id="${f.accountId}" data-msg-count="${opts.messages.length}">
        ${nextLogHtml}
      </div>
      <form id="dm-form" class="dm-form">
        <input id="dm-input" type="text" maxlength="400" placeholder="Xüsusi mesaj yaz..." autocomplete="off" />
        <button type="submit" class="btn-primary">Göndər</button>
      </form>
    `;

    const logEl = container.querySelector<HTMLElement>('#dm-chat-log');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;

    container.querySelector('#btn-dm-back')?.addEventListener('click', opts.onCloseChat);
    container.querySelector('#btn-dm-refresh')?.addEventListener('click', () => opts.onOpenChat(f));
    container.querySelector('#dm-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = container.querySelector<HTMLInputElement>('#dm-input');
      const val = inp?.value.trim() ?? '';
      if (!val) return;
      if (inp) inp.value = '';
      opts.onSendMessage(f.accountId, val);
    });
    return;
  }

  const incomingCount = opts.state.incoming.length;
  const unreadTotal = opts.state.friends.reduce((sum, f) => sum + (f.unreadCount || 0), 0);

  const friendsHtml = opts.state.friends
    .map((f) => {
      const isOnline = opts.onlineUsernames.has(f.username.trim().toLowerCase());
      const dot = `<span title="${isOnline ? 'Online' : 'Offline'}" style="display:inline-block;width:7px;height:7px;background:${isOnline ? '#2ea043' : '#475569'};margin-left:5px;vertical-align:middle;"></span>`;
      const unread = f.unreadCount > 0 ? `<span class="chat-badge visible">${f.unreadCount}</span>` : '';
      const snippet = f.lastMessage
        ? `<div style="font-size:11px;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px;">${escapeHtml(censorProfanity(f.lastMessage))}</div>`
        : `<div style="font-size:11px;color:var(--text-muted);">Söhbətə başla</div>`;
      return `
        <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
            ${renderSkinHeadAvatarHtml(f.skinId, 32)}
            <div style="min-width:0;flex:1;">
              <div style="display:flex;align-items:center;gap:4px;">
                <strong style="font-size:13px;">${escapeHtml(censorProfanity(f.username))}</strong>${dot} ${unread}
              </div>
              ${snippet}
            </div>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0;">
            <button class="btn-primary" data-dm-open="${f.accountId}" style="padding:5px 10px;font-size:11.5px;">Söhbət</button>
            <button data-friend-rm="${f.accountId}" title="Dostluqdan sil" style="padding:5px 8px;font-size:11.5px;border-color:var(--accent-danger);color:#ff9b98;">Sil</button>
          </div>
        </div>
      `;
    })
    .join('');

  const incomingHtml = opts.state.incoming
    .map(
      (r) => `
      <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-color:var(--accent-copper);">
        <div style="display:flex;align-items:center;gap:9px;">
          ${renderSkinHeadAvatarHtml(r.skinId, 28)}
          <strong>${escapeHtml(censorProfanity(r.username))}</strong>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="btn-success" data-req-accept="${r.requestId}" style="padding:4px 9px;font-size:11px;">Qəbul Et</button>
          <button data-req-decline="${r.requestId}" style="padding:4px 9px;font-size:11px;border-color:var(--accent-danger);color:#ff9b98;">Rədd Et</button>
        </div>
      </div>
    `
    )
    .join('');

  const outgoingHtml = opts.state.outgoing
    .map(
      (r) => `
      <div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;">
        <div style="display:flex;align-items:center;gap:9px;">
          ${renderSkinHeadAvatarHtml(r.skinId, 28)}
          <strong>${escapeHtml(censorProfanity(r.username))}</strong>
          <span class="tag warn">Gözlənilir</span>
        </div>
        <button data-req-decline="${r.requestId}" style="padding:4px 9px;font-size:11px;">Ləğv Et</button>
      </div>
    `
    )
    .join('');

  container.innerHTML = `
    <div class="tabs">
      <button class="tab-btn ${opts.activeTab === 'FRIENDS' ? 'active' : ''}" data-fr-tab="FRIENDS">
        Dostlar (${opts.state.friends.length})${unreadTotal > 0 ? ` <span class="chat-badge visible">${unreadTotal}</span>` : ''}
      </button>
      <button class="tab-btn ${opts.activeTab === 'REQUESTS' ? 'active' : ''}" data-fr-tab="REQUESTS">
        İstəklər (${incomingCount + opts.state.outgoing.length})${incomingCount > 0 ? ` <span class="chat-badge visible">${incomingCount}</span>` : ''}
      </button>
    </div>

    <form id="fr-add-form" class="box" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 10px;">
      <input id="fr-add-input" type="text" maxlength="18" placeholder="Oyunçu adı..." style="flex:1;min-width:140px;padding:6px 9px;" />
      <button type="submit" class="btn-primary" style="padding:6px 12px;font-size:12px;">Dostluq At</button>
      <button type="button" id="fr-refresh-btn" style="padding:6px 10px;font-size:12px;">${opts.loading ? '...' : 'Yenilə'}</button>
    </form>

    ${
      opts.activeTab === 'FRIENDS'
        ? `<div style="display:flex;flex-direction:column;gap:6px;">
            ${friendsHtml || `<div class="box" style="text-align:center;color:var(--text-muted);font-size:12px;">Hələ dostun yoxdur. İstifadəçi adı yaz və ya Liderlər cədvəlindən + Dost bas.</div>`}
          </div>`
        : `<div style="display:flex;flex-direction:column;gap:8px;">
            <div class="box-title">Gələn İstəklər (${opts.state.incoming.length})</div>
            ${incomingHtml || `<div class="box" style="color:var(--text-muted);font-size:12px;">Gələn istək yoxdur.</div>`}
            <div class="box-title" style="margin-top:6px;">Göndərilən İstəklər (${opts.state.outgoing.length})</div>
            ${outgoingHtml || `<div class="box" style="color:var(--text-muted);font-size:12px;">Göndərilən istək yoxdur.</div>`}
          </div>`
    }
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-fr-tab]').forEach((b) => {
    b.addEventListener('click', () => opts.onTab(b.dataset.frTab as FriendsTab));
  });
  container.querySelector('#fr-refresh-btn')?.addEventListener('click', opts.onRefresh);
  container.querySelector('#fr-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = container.querySelector<HTMLInputElement>('#fr-add-input');
    const name = inp?.value.trim() ?? '';
    if (!name) return;
    if (inp) inp.value = '';
    opts.onSendRequest(name);
  });
  container.querySelectorAll<HTMLButtonElement>('[data-dm-open]').forEach((b) => {
    b.addEventListener('click', () => {
      const f = opts.state.friends.find((x) => x.accountId === b.dataset.dmOpen);
      if (f) opts.onOpenChat(f);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-friend-rm]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.friendRm) opts.onRemoveFriend(b.dataset.friendRm);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-req-accept]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.reqAccept) opts.onRespondRequest(b.dataset.reqAccept, true);
    });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-req-decline]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.reqDecline) opts.onRespondRequest(b.dataset.reqDecline, false);
    });
  });
}
