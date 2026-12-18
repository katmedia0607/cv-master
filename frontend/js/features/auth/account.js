(() => {
  const apiRoot = '/api/v1/auth';
  const sessionSignal = 'cv-master-account-session-change-v1';
  const modes = {
    login: {
      title: 'Đăng nhập',
      description: 'Đăng nhập để tiếp tục với tài khoản CV Master.',
      action: 'Đăng nhập',
      switchLabel: 'Bạn chưa có tài khoản?',
      switchMode: 'register',
    },
    register: {
      title: 'Đăng ký',
      description: 'Tạo tài khoản để lưu và mở lại CV của bạn.',
      action: 'Tạo tài khoản',
      switchLabel: 'Bạn đã có tài khoản?',
      switchMode: 'login',
    },
  };

  const byId = id => document.getElementById(id);
  const state = {
    config: null,
    user: null,
    mode: null,
    trigger: null,
    returnFocus: null,
    returnScroll: 0,
    busy: false,
    revision: 0,
    sessionCheck: null,
    csrfRequest: null,
    statusTimer: null,
  };

  async function accountRequest(path, options) {
    let response;
    try {
      response = await fetch(apiRoot + path, {
        cache: 'no-store',
        credentials: 'same-origin',
        ...options,
      });
    } catch {
      throw new Error('Không kết nối được máy chủ. Hãy thử lại.');
    }
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = new Error(data?.error?.message || 'Dịch vụ tài khoản hiện chưa sẵn sàng.');
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  }

  async function accountPost(path, data) {
    if (!state.csrfRequest) {
      state.csrfRequest = accountRequest('/csrf').finally(() => { state.csrfRequest = null; });
    }
    const { csrfToken } = await state.csrfRequest;
    return accountRequest(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(data),
    });
  }

  function renderAccountIdentity() {
    const user = state.user;
    const initials = user?.name.trim().split(/\s+/)
      .slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('vi');
    for (const id of ['header-avatar', 'sidebar-avatar', 'account-menu-avatar']) {
      const avatar = byId(id);
      if (initials) {
        avatar.textContent = initials;
      } else {
        const icon = document.createElement('i');
        icon.className = 'fa-regular fa-user';
        avatar.replaceChildren(icon);
      }
    }
    byId('sidebar-user-name').textContent = user?.name || 'Tài khoản';
    byId('sidebar-account-label').textContent = user ? 'Workspace cá nhân' : 'Chưa đăng nhập';
    byId('account-menu-name').textContent = user?.name || 'Tài khoản CV Master';
    const email = byId('account-menu-email');
    if (user) {
      const at = user.email.lastIndexOf('@');
      email.replaceChildren(user.email.slice(0, at), document.createElement('wbr'), user.email.slice(at));
    } else {
      email.textContent = 'Đăng nhập để lưu CV và mẫu yêu thích.';
    }
    document.querySelectorAll('[data-account-guest]').forEach(node => { node.hidden = Boolean(user); });
    document.querySelector('[data-import-guest-draft]').hidden = !user || !hasGuestWorkspaceDraft();
    byId('account-menu-sections').hidden = !user;
    byId('account-menu-footer').hidden = !user;
  }

  async function adoptAccount(user) {
    const changed = state.user?.id !== user?.id;
    if (changed) {
      closeAccountMenu(true);
      await transitionWorkspaceAccount(user);
    }
    state.user = user;
    setFavoriteAccount(user?.id ?? null);
    setSavedResumesAccount(user, state.config?.enabled ?? false);
    renderAccountIdentity();
  }

  function publishSessionChange() {
    try { localStorage.setItem(sessionSignal, crypto.randomUUID()); } catch { /* Tabs can still check their session on focus. */ }
  }

  function showAccountStatus(message, tone = 'error') {
    const status = byId('account-status');
    clearTimeout(state.statusTimer);
    status.textContent = message;
    status.dataset.tone = tone;
    status.hidden = false;
    state.statusTimer = setTimeout(() => { status.hidden = true; }, 5500);
  }

  function showFormMessage(message) {
    const alert = byId('account-page-message');
    alert.textContent = message;
    alert.hidden = !message;
  }

  const menu = byId('account-menu');
  const mobileMenu = window.matchMedia('(max-width: 759px)');

  function menuItems() {
    return Array.from(menu.querySelectorAll('summary, button:enabled'))
      .filter(item => item.getClientRects().length);
  }

  function closeAccountMenu(restoreFocus = false) {
    const trigger = state.trigger;
    if (!trigger) return;
    state.trigger = null;
    trigger.setAttribute('aria-expanded', 'false');
    menu.close();
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function positionAccountMenu() {
    if (!state.trigger || mobileMenu.matches) return;
    if (!state.trigger.getClientRects().length) {
      closeAccountMenu();
      return;
    }
    const bounds = state.trigger.getBoundingClientRect();
    const fromSidebar = state.trigger.id === 'sidebar-account';
    const left = fromSidebar ? bounds.left : bounds.right - menu.offsetWidth;
    const available = fromSidebar ? bounds.top : innerHeight - bounds.bottom;
    menu.style.maxHeight = Math.max(180, available - 20) + 'px';
    const top = fromSidebar ? bounds.top - menu.offsetHeight - 8 : bounds.bottom + 8;
    menu.style.left = Math.max(12, Math.min(left, innerWidth - menu.offsetWidth - 12)) + 'px';
    menu.style.top = Math.max(12, Math.min(top, innerHeight - menu.offsetHeight - 12)) + 'px';
  }

  function openAccountMenu(trigger, focusLast = false) {
    closeAccountMenu();
    renderAccountIdentity();
    state.trigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    for (const section of menu.querySelectorAll('details')) {
      section.open = section.hasAttribute('data-default-open');
    }
    if (mobileMenu.matches) {
      menu.removeAttribute('style');
      menu.showModal();
    } else {
      menu.show();
      positionAccountMenu();
    }
    menu.querySelector('.account-menu-scroll').scrollTop = 0;
    const items = menuItems();
    (focusLast ? items.at(-1) : items[0])?.focus({ preventScroll: true });
  }

  function handleMenuKeys(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAccountMenu(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = menuItems();
    const index = items.indexOf(document.activeElement);
    if (!items.length) return;
    if (event.key === 'Home') items[0].focus();
    if (event.key === 'End') items.at(-1).focus();
    if (event.key === 'ArrowDown') items[(index + 1) % items.length].focus();
    if (event.key === 'ArrowUp') items[(index - 1 + items.length) % items.length].focus();
  }

  function setPasswordVisible(button, visible) {
    const input = byId(button.dataset.togglePassword);
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(visible));
    button.textContent = visible ? 'Ẩn' : 'Hiện';
    const field = input.id === 'account-confirm' ? 'mật khẩu xác nhận' : 'mật khẩu';
    button.setAttribute('aria-label', (visible ? 'Ẩn ' : 'Hiện ') + field);
  }

  function resetPasswordFields() {
    document.querySelectorAll('[data-toggle-password]').forEach(button => {
      setPasswordVisible(button, false);
      byId(button.dataset.togglePassword).value = '';
    });
  }

  function updateAccountControls() {
    const submit = byId('account-submit');
    submit.disabled = !state.config?.enabled || state.busy;
    if (state.mode) submit.textContent = state.busy ? 'Đang xử lý…' : modes[state.mode].action;
    byId('account-logout').disabled = state.busy;
  }

  function renderAccountPage(mode) {
    const copy = modes[mode];
    const notice = mode === 'login' && history.state?.loginNotice;
    const description = byId('account-page-description');
    description.textContent = notice || copy.description;
    description.classList.toggle('login-notice', Boolean(notice));

    if (state.mode === mode) return;
    if (!state.mode) state.returnScroll = window.scrollY;

    state.mode = mode;
    const registering = mode === 'register';
    const page = byId('account-page');
    const title = byId('account-page-title');
    title.textContent = copy.title;
    byId('account-back-label').textContent = document.body.dataset.view === 'home'
      ? 'Quay về Trang chủ' : 'Quay lại trang trước';
    showFormMessage('');
    resetPasswordFields();
    document.querySelectorAll('[data-register-field]').forEach(field => {
      field.hidden = !registering;
      const input = field.querySelector('input');
      input.disabled = !registering;
      input.required = registering;
    });
    const password = byId('account-password');
    password.minLength = registering ? 12 : 1;
    password.autocomplete = registering ? 'new-password' : 'current-password';
    byId('account-password-hint').hidden = !registering;
    if (registering) password.setAttribute('aria-describedby', 'account-password-hint');
    else password.removeAttribute('aria-describedby');
    byId('account-switch-label').textContent = copy.switchLabel;
    const switchAction = byId('account-switch-action');
    switchAction.dataset.accountOpen = copy.switchMode;
    switchAction.textContent = modes[copy.switchMode].title;

    page.hidden = false;
    if (document.body.dataset.view === 'builder') document.dispatchEvent(new Event('builder-left'));
    document.body.classList.add('account-page-open');
    byId('page-breadcrumb').textContent = copy.title;
    updateAccountControls();
    updateAccountAvailability();
    window.scrollTo({ top: 0, behavior: 'instant' });
    title.focus({ preventScroll: true });
  }

  function clearAccountUrl() {
    if (!Object.hasOwn(modes, location.hash.slice(1))) return;
    history.replaceState(null, '', location.pathname + location.search);
  }

  function hideAccountPage(restore = false) {
    if (!state.mode) return;
    state.mode = null;
    byId('account-page').hidden = true;
    document.body.classList.remove('account-page-open');
    const tab = byId('tab-' + document.body.dataset.view);
    if (tab) byId('page-breadcrumb').textContent = tab.getAttribute('aria-label');
    byId('account-form').reset();
    resetPasswordFields();
    if (restore) {
      window.scrollTo({ top: state.returnScroll, behavior: 'instant' });
      const target = state.returnFocus;
      const focus = target?.getClientRects().length ? target : tab;
      focus?.focus({ preventScroll: true });
    }
    state.returnFocus = null;
    requestAnimationFrame(fitPreview);
  }

  function leaveAccountPage(restoreFocus) {
    clearAccountUrl();
    hideAccountPage(restoreFocus);
  }

  function returnFromAccountPage() {
    if (history.state?.cvMasterAccountEntry) history.back();
    else leaveAccountPage(true);
  }

  function handleAccountLocation() {
    const mode = location.hash.slice(1);
    if (!Object.hasOwn(modes, mode)) {
      hideAccountPage(true);
      return;
    }
    if (state.user) {
      leaveAccountPage(true);
      return;
    }
    renderAccountPage(mode);
  }

  function showAccountPage(mode, source, loginNotice) {
    const trigger = state.trigger;
    closeAccountMenu();
    if (!state.mode) state.returnFocus = trigger || source;
    const method = state.mode ? 'replaceState' : 'pushState';
    history[method]({ cvMasterAccountEntry: !state.mode || history.state?.cvMasterAccountEntry, loginNotice }, '', '#' + mode);
    handleAccountLocation();
  }

  function updateAccountAvailability() {
    if (!state.mode) return;
    if (state.config?.enabled === false) {
      showFormMessage('Dịch vụ tài khoản chưa sẵn sàng. Bạn vẫn có thể tạo và xuất CV trên thiết bị này.');
    }
  }

  async function runAccountOperation(path, payload, { logout = false } = {}) {
    if (state.busy || !state.config?.enabled) return;
    state.busy = true;
    ++state.revision;
    updateAccountControls();
    showFormMessage('');
    const initialMode = state.mode;
    let sessionNeedsRefresh = false;
    try {
      const data = await accountPost(path, payload);
      await adoptAccount(logout ? null : data.user);
      publishSessionChange();
      if (state.mode === initialMode) leaveAccountPage(true);
      showAccountStatus(logout ? 'Bạn đã đăng xuất.' : 'Bạn đã đăng nhập.', 'success');
    } catch (error) {
      if (state.mode && state.mode === initialMode) showFormMessage(error.message);
      else showAccountStatus(error.message);
      sessionNeedsRefresh = error.code === 'AUTH_REQUIRED' || (error.status === 401 && logout);
    } finally {
      state.busy = false;
      updateAccountControls();
      if (sessionNeedsRefresh) void refreshAccountSession();
    }
  }

  function submitAccountForm(event) {
    event.preventDefault();
    if (state.mode !== 'login' && state.mode !== 'register') return;
    const data = new FormData(event.currentTarget);
    const payload = { email: data.get('email').trim(), password: data.get('password') };
    if (state.mode === 'register') {
      if (payload.password !== data.get('confirmation')) {
        showFormMessage('Hai mật khẩu chưa khớp.');
        byId('account-confirm').focus();
        return;
      }
      payload.name = data.get('name').trim();
    }
    void runAccountOperation('/' + state.mode, payload);
  }

  function refreshAccountSession() {
    if (!state.config?.enabled || state.busy) return;
    if (state.sessionCheck) return state.sessionCheck;
    const revision = state.revision;
    state.sessionCheck = accountRequest('/me').then(
      data => {
        if (revision === state.revision) return adoptAccount(data.user);
      },
      error => {
        if (error.status === 401 && revision === state.revision) return adoptAccount(null);
      },
    ).then(() => handleAccountLocation()).finally(() => { state.sessionCheck = null; });
    return state.sessionCheck;
  }

  window.dismissAccountPage = () => {
    closeAccountMenu();
    leaveAccountPage(false);
  };

  window.openWorkspaceLogin = (source, notice) => showAccountPage('login', source, notice);
  window.refreshWorkspaceAccountSession = refreshAccountSession;

  window.initializeAccount = async () => {
    for (const trigger of document.querySelectorAll('.account-trigger')) {
      trigger.addEventListener('click', () => {
        if (state.trigger === trigger) closeAccountMenu(true);
        else openAccountMenu(trigger);
      });
      trigger.addEventListener('keydown', event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        openAccountMenu(trigger, event.key === 'ArrowUp');
      });
    }

    menu.addEventListener('keydown', handleMenuKeys);
    menu.addEventListener('cancel', event => {
      event.preventDefault();
      closeAccountMenu(true);
    });
    menu.addEventListener('click', event => {
      if (event.target === menu && mobileMenu.matches && event.clientY < menu.getBoundingClientRect().top)
        closeAccountMenu(true);
    });
    mobileMenu.addEventListener('change', () => closeAccountMenu(true));
    new ResizeObserver(positionAccountMenu).observe(menu);
    byId('account-menu-close').addEventListener('click', () => closeAccountMenu(true));
    byId('account-resumes').addEventListener('click', () => {
      closeAccountMenu(true);
      switchTab('builder');
      openSavedResumes();
    });
    byId('account-favorites').addEventListener('click', () => {
      closeAccountMenu();
      switchTab('templates');
      const filter = byId('favorites-filter');
      filterTemplates('favorites', filter);
      filter.focus();
    });
    byId('account-history').addEventListener('click', () => {
      closeAccountMenu(true);
      leaveAccountPage(false);
      void openAnalysisHistory();
    });
    byId('account-theme').addEventListener('click', toggleTheme);
    byId('account-help').addEventListener('click', () => {
      closeAccountMenu(true);
      showHelp();
    });
    document.addEventListener('pointerdown', event => {
      if (state.trigger && !menu.contains(event.target) && !event.target.closest('.account-trigger')) {
        closeAccountMenu();
      }
    });
    document.addEventListener('focusin', event => {
      if (state.trigger && !menu.contains(event.target) && !state.trigger.contains(event.target)) {
        closeAccountMenu();
      }
    });
    document.addEventListener('click', event => {
      const opener = event.target.closest('[data-account-open]');
      if (opener && !opener.hidden) showAccountPage(opener.dataset.accountOpen, opener);
      const toggle = event.target.closest('[data-toggle-password]');
      if (toggle) setPasswordVisible(toggle, toggle.getAttribute('aria-pressed') !== 'true');
    });
    window.addEventListener('resize', positionAccountMenu);
    window.addEventListener('scroll', positionAccountMenu, { passive: true });
    window.addEventListener('popstate', handleAccountLocation);
    window.addEventListener('hashchange', handleAccountLocation);
    byId('account-back').addEventListener('click', returnFromAccountPage);
    byId('account-form').addEventListener('submit', submitAccountForm);
    byId('account-logout').addEventListener('click', () => {
      closeAccountMenu(true);
      void runAccountOperation('/logout', {}, { logout: true });
    });
    document.querySelector('[data-import-guest-draft]').addEventListener('click', () => {
      closeAccountMenu(true);
      importGuestWorkspaceDraft();
      renderAccountIdentity();
    });

    const refreshOnFocus = () => {
      if (document.visibilityState === 'visible') void refreshAccountSession();
    };
    document.addEventListener('visibilitychange', refreshOnFocus);
    window.addEventListener('focus', refreshOnFocus);
    window.addEventListener('pageshow', refreshOnFocus);
    window.addEventListener('storage', event => {
      if (event.key === sessionSignal) void refreshAccountSession();
    });

    renderAccountIdentity();
    handleAccountLocation();
    try {
      state.config = await accountRequest('/config');
    } catch {
      state.config = { enabled: false };
    }
    await refreshAccountSession();
    setSavedResumesAccount(state.user, state.config.enabled);
    handleAccountLocation();
    updateAccountAvailability();
    updateAccountControls();
  };
})();
