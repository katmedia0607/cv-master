let favoriteAccount = null;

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
  favoriteAccount = owner ? { owner, ids: new Set(), pending: new Set(), ready: false, loading: false } : null;
  refreshFavoriteDisplay();
  if (owner) void loadFavorites();
}

async function loadFavorites() {
  const account = favoriteAccount;
  if (!account || account.loading || account.pending.size) return;
  account.loading = true;
  refreshFavoriteDisplay();
  try {
    const response = await fetch('/api/v1/template-favorites', {
      cache: 'no-store', headers: { 'X-Workspace-Account': account.owner },
    });
    if (!response.ok) throw new Error();
    account.ids = new Set((await response.json()).templateIds);
    account.ready = true;
  } catch {
    account.ids.clear();
    account.ready = false;
  } finally {
    account.loading = false;
    if (favoriteAccount === account) refreshFavoriteDisplay();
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
  } catch (error) {
    if (favoriteAccount === account) showToast(error.message || 'Vui lòng thử lại.');
  } finally {
    account.pending.delete(id);
    if (favoriteAccount === account) {
      refreshFavoriteDisplay();
      if (currentTemplateFilter === 'favorites' && document.activeElement === document.body)
        (document.querySelector('#templates-50-grid .template-heart') || document.getElementById('favorites-filter')).focus();
    }
  }
}
