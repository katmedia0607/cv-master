let favoriteAccount = null;

// A signal only invalidates the cache. Each tab reads its own authenticated list.
const favoriteSignal = 'cv-master-favorites-change-v1';
const favoriteChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(favoriteSignal) : null;
if (favoriteChannel) {
  favoriteChannel.onmessage = event => {
    if (event.data === favoriteAccount?.owner) void loadFavorites();
  };
} else {
  window.addEventListener('storage', event => {
    if (event.key === favoriteSignal) void loadFavorites();
  });
  window.addEventListener('focus', () => void loadFavorites());
}
window.addEventListener('online', () => void loadFavorites());
window.addEventListener('pageshow', event => {
  if (event.persisted) void loadFavorites();
});

function notifyFavoriteChange(owner) {
  if (favoriteChannel) {
    favoriteChannel.postMessage(owner);
    return;
  }
  try {
    localStorage.setItem(favoriteSignal, crypto.randomUUID());
  } catch {
    // When storage is unavailable, the focus listener refreshes the list.
  }
}

function favoriteButton(template) {
  const saved = favoriteAccount?.ids.has(template.id) ?? false;
  const busy = favoriteAccount?.loading || favoriteAccount?.pending.has(template.id);
  return `<button type="button" class="template-heart" data-favorite-id="${template.id}"
    onclick="toggleFavorite(this)" aria-pressed="${saved}" aria-label="Yêu thích mẫu ${escapeHtml(template.name)}"
    title="Yêu thích mẫu ${escapeHtml(template.name)}" ${busy ? 'disabled' : ''}>
    <span aria-hidden="true">${saved ? '♥' : '♡'}</span></button>`;
}

function refreshFavoriteDisplay() {
  for (const button of document.querySelectorAll('[data-favorite-id]')) {
    const id = Number(button.dataset.favoriteId);
    const saved = favoriteAccount?.ids.has(id) ?? false;
    button.setAttribute('aria-pressed', String(saved));
    button.firstElementChild.textContent = saved ? '♥' : '♡';
    button.disabled = Boolean(favoriteAccount?.loading || favoriteAccount?.pending.has(id));
  }
  if (currentTemplateFilter === 'favorites') renderTemplatesGallery();
}

function favoriteEmptyMessage() {
  if (!favoriteAccount) return '<p>Đăng nhập để lưu và xem mẫu yêu thích của bạn.</p><button type="button" class="secondary-button" onclick="openWorkspaceLogin(this)">Đăng nhập</button>';
  if (favoriteAccount.loading) return 'Đang tải mẫu yêu thích…';
  if (!favoriteAccount.ready) return '<p>Chưa tải được mẫu yêu thích.</p><button type="button" class="secondary-button" onclick="loadFavorites()">Thử lại</button>';
  return 'Bạn chưa lưu mẫu nào. Nhấn vào trái tim trên mẫu bạn thích.';
}

function setFavoriteAccount(owner) {
  if ((favoriteAccount?.owner ?? null) === owner) return;
  favoriteAccount = owner ? {
    owner, ids: new Set(), pending: new Set(), ready: false, loading: false, refreshQueued: false,
  } : null;
  refreshFavoriteDisplay();
  if (owner) void loadFavorites();
}

async function loadFavorites() {
  const account = favoriteAccount;
  if (!account) return;
  if (account.loading || account.pending.size) {
    account.refreshQueued = true;
    return;
  }
  account.refreshQueued = false;
  account.loading = true;
  refreshFavoriteDisplay();
  try {
    const response = await fetch('/api/v1/template-favorites', {
      cache: 'no-store', headers: { 'X-Workspace-Account': account.owner },
    });
    if (response.status === 401 || response.status === 409) void refreshWorkspaceAccountSession();
    if (!response.ok) throw new Error();
    const { templateIds } = await response.json();
    if (account.refreshQueued) return;
    account.ids = new Set(templateIds);
    account.ready = true;
  } catch {
    account.ids.clear();
    account.ready = false;
  } finally {
    account.loading = false;
    if (favoriteAccount === account) {
      if (account.refreshQueued) void loadFavorites();
      else refreshFavoriteDisplay();
    }
  }
}

async function toggleFavorite(button) {
  const account = favoriteAccount;
  if (!account) return openWorkspaceLogin(button, 'Vui lòng đăng nhập để lưu mẫu yêu thích.');
  if (!account.ready) {
    await loadFavorites();
    if (favoriteAccount !== account) return;
    if (!account.ready) return showToast('Chưa tải được mẫu yêu thích. Vui lòng thử lại.');
  }
  const id = Number(button.dataset.favoriteId);
  if (account.pending.has(id)) return;
  const removing = account.ids.has(id);
  account.pending.add(id);
  refreshFavoriteDisplay();
  try {
    const csrf = await fetch('/api/v1/auth/csrf', { cache: 'no-store' });
    if (!csrf.ok) throw new Error('Phiên đăng nhập cần được kiểm tra lại.');
    const { csrfToken } = await csrf.json();
    const response = await fetch('/api/v1/template-favorites/' + id, {
      method: removing ? 'DELETE' : 'PUT',
      headers: { 'X-Workspace-Account': account.owner, 'X-CSRF-Token': csrfToken },
    });
    if (!response.ok) throw new Error((await response.json()).error?.message || 'Không lưu được thay đổi.');
    if (removing) account.ids.delete(id);
    else account.ids.add(id);
    notifyFavoriteChange(account.owner);
  } catch (error) {
    if (favoriteAccount === account) showToast(error.message || 'Vui lòng thử lại.');
  } finally {
    account.pending.delete(id);
    if (favoriteAccount === account) {
      if (account.refreshQueued && !account.pending.size) void loadFavorites();
      else refreshFavoriteDisplay();
      if (currentTemplateFilter === 'favorites' && document.activeElement === document.body)
        (document.querySelector('#templates-50-grid .template-heart') || document.getElementById('favorites-filter')).focus();
    }
  }
}
