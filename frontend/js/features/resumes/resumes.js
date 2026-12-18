(() => {
  const apiRoot = '/api/v1/resumes';
  const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });
  const avatarError = 'Ảnh đại diện cần là PNG, JPEG, WebP, GIF hoặc AVIF tối đa 512 KiB. Bản nháp trên máy vẫn còn.';
  const $ = id => document.getElementById(id);
  let accountId = null;
  let accountsEnabled = null;
  let csrfToken;
  let pending = null;
  let current = null;
  let resumes = [];
  let listLoaded = false;
  let dialogRevision = 0;
  let autosave = false;
  let autoTimer;
  let writeInFlight = false;
  let issue = null;

  function updateSyncStatus(message = '') {
    const text = issue?.message || (autosave ? message : '');
    const status = $('resume-sync-status');
    status.hidden = !text;
    status.textContent = text;
    status.dataset.problem = String(Boolean(issue));
    $('resume-sync-detail').hidden = !text;
    $('resume-sync-detail').dataset.problem = status.dataset.problem;
    $('resume-sync-message').textContent = text;
    const needsCopy = issue?.kind === 'conflict' || issue?.kind === 'missing';
    $('resume-sync-retry').hidden = !issue || needsCopy;
    $('resume-sync-latest').hidden = issue?.kind !== 'conflict';
    $('saved-resume-update').disabled = needsCopy;
  }

  // A tab keeps its document and base version together, even if another tab edits the account draft.
  const tabKey = owner => 'cv-master:resume-tab:v1:' + owner;
  window.rememberResumeInTab = () => {
    if ((!autosave && !issue) || !current || activeDraftKey !== DRAFT_KEY + ':account:' + accountId) return;
    const document = workspaceSnapshot();
    const { id, label, version } = current;
    try {
      sessionStorage.setItem(tabKey(accountId), JSON.stringify({
        id, label, version, document, autosave, issue, dirty: JSON.stringify(document) !== current.snapshot,
      }));
    } catch { /* The local workspace draft has a separate storage fallback. */ }
  };

  function forgetTab() {
    try { sessionStorage.removeItem(tabKey(accountId)); } catch { /* Storage may be disabled. */ }
  }

  function restoreTab() {
    let tab;
    try { tab = JSON.parse(sessionStorage.getItem(tabKey(accountId))); } catch { return; }
    if (!tab?.id || !Number.isSafeInteger(tab.version) || tab.document?.version !== 1 ||
        !tab.document.cvData?.education || !tab.document.activeStyle) return;
    replaceWorkspaceWithSavedResume(tab.document);
    current = { id: tab.id, label: tab.label, version: tab.version, snapshot: tab.dirty ? null : JSON.stringify(workspaceSnapshot()) };
    autosave = tab.autosave === true;
    issue = tab.issue;
    if (autosave && issue?.kind === 'offline' && navigator.onLine) issue = null;
    renderCurrent();
    updateSyncStatus();
    queueResumeAutosave();
  }

  window.queueResumeAutosave = () => {
    clearTimeout(autoTimer);
    if (!autosave || !current || issue || writeInFlight) return;
    if (JSON.stringify(workspaceSnapshot()) === current.snapshot) {
      updateSyncStatus('Đã lưu vào tài khoản');
      return;
    }
    if (navigator.onLine === false) {
      setWriteIssue('offline', 'Mất kết nối. CV sẽ được lưu vào tài khoản khi có mạng.');
      return;
    }
    updateSyncStatus('Đang chờ lưu vào tài khoản…');
    autoTimer = setTimeout(() => {
      if (!pending) storeResume(current, true);
    }, 1200);
  };

  function setWriteIssue(kind, message) {
    clearTimeout(autoTimer);
    issue = { kind, message };
    updateSyncStatus();
    rememberResumeInTab();
  }

  function recordWriteError(error) {
    if (error.code === 'RESUME_VERSION_CONFLICT') {
      setWriteIssue('conflict', 'CV đã thay đổi ở một tab khác. Trong CV đã lưu, chọn Mở bản mới nhất hoặc Lưu bản mới để giữ phần vừa sửa.');
    } else if (error.code === 'RESUME_NOT_FOUND') {
      setWriteIssue('missing', 'CV này đã bị xóa. Chọn Lưu bản mới để giữ phần vừa sửa trong tài khoản.');
    } else if (!error.status) {
      setWriteIssue('offline', 'Chưa kết nối được máy chủ. Mở CV đã lưu để thử lại.');
    } else {
      setWriteIssue('retry', error.message + ' Mở CV đã lưu để thử lại.');
    }
  }

  function setStatus(message, tone = '') {
    const status = $('saved-resumes-status');
    status.textContent = message;
    status.dataset.tone = tone;
  }

  function renderAccess() {
    $('saved-resumes-account').hidden = !accountId;
    $('saved-resumes-guest').hidden = Boolean(accountId);
    $('saved-resumes-login').hidden = accountsEnabled !== true;
    const messages = {
      null: 'Đang kiểm tra tài khoản…',
      true: 'Đăng nhập để lưu và mở lại CV trong tài khoản của bạn.',
      false: 'Dịch vụ tài khoản hiện chưa sẵn sàng. Bạn vẫn có thể tạo, chỉnh sửa và xuất CV trên máy này.',
    };
    $('saved-resumes-guest-message').textContent = messages[accountsEnabled];
  }

  function renderCurrent() {
    const indicator = $('saved-resume-current');
    indicator.textContent = current ? `Đang chỉnh sửa bản «${current.label}».` : '';
    indicator.hidden = !current;
    $('saved-resume-update').hidden = !current;
    $('resume-autosave-option').hidden = !current;
    $('resume-autosave').checked = autosave;
    document.dispatchEvent(new Event('resume-selection-updated'));
  }

  function renderBusy() {
    const busy = Boolean(pending);
    $('saved-resume-fields').disabled = busy;
    $('saved-resumes-refresh').disabled = busy;
    $('resume-sync-retry').disabled = busy;
    $('resume-sync-latest').disabled = busy;
    $('saved-resumes-list').setAttribute('aria-busy', String(busy));
    $('saved-resumes-list').querySelectorAll('button').forEach(button => { button.disabled = busy; });
  }

  function rowButton(text, resume, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = text;
    button.setAttribute('aria-label', `${text} CV ${resume.label}`);
    button.addEventListener('click', () => action(resume));
    return button;
  }

  function renderList() {
    const rows = resumes.map(resume => {
      const row = document.createElement('li');
      row.className = 'saved-resumes-row';
      const details = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = resume.label;
      const updated = document.createElement('time');
      updated.dateTime = resume.updatedAt;
      updated.textContent = dateFormat.format(new Date(resume.updatedAt));
      details.append(label, updated);

      const actions = document.createElement('div');
      actions.className = 'saved-resumes-actions';
      const open = rowButton('Mở', resume, openResume);
      const remove = rowButton('Xóa', resume, deleteResume);
      remove.classList.add('saved-resumes-delete');
      actions.append(open, remove);
      row.append(details, actions);
      return row;
    });
    $('saved-resumes-list').replaceChildren(...rows);
    $('saved-resumes-empty').hidden = !listLoaded || resumes.length !== 0;
    renderBusy();
  }

  async function request(url, signal, options) {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal, ...options });
    signal.throwIfAborted();
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (!response.ok || !data) {
      const error = new Error(data?.error?.message || 'Không kết nối được với dịch vụ lưu CV.');
      error.status = response.status;
      error.code = data?.error?.code;
      throw error;
    }
    return data;
  }

  async function resumeRequest(path, context, method = 'GET', payload) {
    const { signal, owner } = context;
    const headers = { 'X-Workspace-Account': owner };
    if (context.copyId) headers['X-Resume-Copy-Id'] = context.copyId;
    const options = { method, headers };
    if (method !== 'GET') {
      if (!csrfToken) csrfToken = (await request('/api/v1/auth/csrf', signal)).csrfToken;
      headers['X-CSRF-Token'] = csrfToken;
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(payload);
    }
    try {
      return await request(apiRoot + path, signal, options);
    } catch (error) {
      if (error.code !== 'CSRF_INVALID' || method === 'GET') throw error;
      // The server rejected this write before it reached the CV. Renew once after a session rotation.
      csrfToken = (await request('/api/v1/auth/csrf', signal)).csrfToken;
      headers['X-CSRF-Token'] = csrfToken;
      return request(apiRoot + path, signal, options);
    }
  }

  // Save an independent copy without switching the open CV or changing its autosave target.
  window.saveTranslatedCopy = async (context, payload) => {
    if (!accountId || accountId !== context.owner) throw new Error('Tài khoản đã thay đổi.');
    const { resume } = await resumeRequest('', context, 'POST', payload);
    if (accountId !== context.owner) return;
    const { document: savedDocument, ...metadata } = resume;
    resumes = [metadata, ...resumes.filter(item => item.id !== metadata.id)];
    renderList();
    return metadata;
  };

  async function run(message, action, onError) {
    if (!accountId || pending) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    pending = controller;
    renderBusy();
    setStatus(message);
    try {
      await action({ signal, owner: accountId });
    } catch (error) {
      if (pending !== controller) return;
      onError?.(error);
      if (error.status === 401 || error.code === 'ACCOUNT_CHANGED') {
        setStatus('Phiên tài khoản đã thay đổi. Bản nháp trên máy vẫn còn.', 'error');
        void refreshWorkspaceAccountSession();
      } else if (error.code === 'RESUME_VERSION_CONFLICT') {
        setStatus('Bản lưu đã thay đổi ở một phiên khác. Hãy làm mới danh sách hoặc lưu thành bản mới. Bản nháp trên máy vẫn còn.', 'error');
      } else if (error.code === 'INVALID_AVATAR') {
        setStatus(avatarError, 'error');
      } else if (error.status === 413) {
        setStatus('CV vượt quá dung lượng lưu vào tài khoản. Hãy giảm kích thước ảnh hoặc nội dung. Bản nháp trên máy vẫn còn.', 'error');
      } else {
        const detail = error.status ? error.message : 'Không kết nối được với dịch vụ lưu CV.';
        setStatus(`${signal.aborted ? 'Máy chủ chưa phản hồi. Hãy làm mới danh sách trước khi thử lại.' : detail} Bản nháp trên máy vẫn còn.`, 'error');
      }
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = null;
        renderBusy();
        queueResumeAutosave();
      }
    }
  }

  function defaultLabel() {
    const name = cvData.name.trim();
    return (name ? `CV ${name}` : 'CV của tôi').slice(0, $('saved-resume-label').maxLength);
  }

  function loadResumes() {
    return run('Đang tải danh sách CV…', async context => {
      const data = await resumeRequest('', context);
      if (context.signal.aborted) return;
      resumes = data.resumes;
      listLoaded = true;
      renderList();
      setStatus('');
    });
  }

  function fitsAvatar(url) {
    if (!url) return true;
    const match = /^data:image\/(?:png|jpeg|webp|gif|avif);base64,([a-z\d+/]+={0,2})$/i.exec(url);
    if (!match) return false;
    const encoded = match[1];
    return encoded.length * 3 / 4 - (encoded.endsWith('==') ? 2 : Number(encoded.endsWith('='))) <= 512 * 1024;
  }

  function storeResume(existing, automatic = false) {
    if (pending) return;
    const input = $('saved-resume-label');
    const label = automatic ? existing.label : input.value.trim();
    if (!automatic) {
      input.value = label;
      if (!input.reportValidity()) return;
    }
    saveDraft();
    const documentToSave = structuredClone(workspaceSnapshot());
    if (!fitsAvatar(documentToSave.customAvatarUrl)) {
      setStatus(avatarError, 'error');
      if (existing) setWriteIssue('retry', avatarError);
      return;
    }
    const initialRevision = workspaceRevision;
    const snapshot = JSON.stringify(documentToSave);
    const method = existing ? 'PUT' : 'POST';
    const payload = { label, document: documentToSave };
    if (existing) payload.version = existing.version;
    clearTimeout(autoTimer);
    writeInFlight = true;
    updateSyncStatus('Đang lưu vào tài khoản…');
    void run('Đang lưu CV vào tài khoản…', async context => {
      const { resume } = await resumeRequest(existing ? '/' + encodeURIComponent(existing.id) : '', context, method, payload);
      if (context.signal.aborted) return;
      const metadata = { id: resume.id, label: resume.label, version: resume.version, updatedAt: resume.updatedAt };
      resumes = [metadata, ...resumes.filter(item => item.id !== metadata.id)];
      if (initialRevision === workspaceRevision) {
        issue = null;
        if (!existing) autosave = false;
        if (!autosave) forgetTab();
        current = { ...metadata, snapshot };
        if (!automatic) input.value = metadata.label;
        rememberResumeInTab();
        updateSyncStatus(snapshot === JSON.stringify(workspaceSnapshot())
          ? 'Đã lưu vào tài khoản' : 'Đang chờ lưu vào tài khoản…');
      }
      renderCurrent();
      renderList();
      setStatus(existing ? 'Đã cập nhật bản lưu trong tài khoản.' : 'Đã lưu bản mới vào tài khoản.');
    }, error => {
      if (existing && initialRevision === workspaceRevision) recordWriteError(error);
    }).finally(() => {
      if (initialRevision !== workspaceRevision) return;
      writeInFlight = false;
      queueResumeAutosave();
    });
  }

  function openResume(entry) {
    if (pending) return;
    const snapshot = JSON.stringify(workspaceSnapshot());
    if (snapshot !== current?.snapshot && !window.confirm(`Mở CV «${entry.label}» sẽ thay thế bản nháp đang chỉnh sửa trên máy. Bạn có muốn tiếp tục?`)) return;
    const initialRevision = workspaceRevision;
    const initialDialogRevision = dialogRevision;
    void run('Đang mở CV…', async context => {
      const { resume } = await resumeRequest('/' + encodeURIComponent(entry.id), context);
      if (context.signal.aborted) return;
      if (initialDialogRevision !== dialogRevision || !$('saved-resumes-dialog').open ||
          initialRevision !== workspaceRevision || snapshot !== JSON.stringify(workspaceSnapshot())) {
        setStatus('Bản nháp đã thay đổi hoặc bạn đã đóng hộp thoại. Hãy mở lại CV khi sẵn sàng.', 'error');
        return;
      }
      const { document: cvDocument, ...metadata } = resume;
      const keepAutosave = current?.id === metadata.id && autosave;
      clearSavedResumeSelection();
      replaceWorkspaceWithSavedResume(cvDocument);
      current = { ...metadata, snapshot: JSON.stringify(workspaceSnapshot()) };
      autosave = keepAutosave;
      rememberResumeInTab();
      $('saved-resume-label').value = metadata.label;
      renderCurrent();
      $('saved-resumes-dialog').close();
      showToast('Đã mở CV «' + metadata.label + '».');
    });
  }

  function deleteResume(entry) {
    if (pending || !window.confirm(`Xóa CV «${entry.label}» khỏi tài khoản?`)) return;
    void run('Đang xóa bản lưu…', async context => {
      await resumeRequest('/' + encodeURIComponent(entry.id), context, 'DELETE', { version: entry.version });
      if (context.signal.aborted) return;
      resumes = resumes.filter(item => item.id !== entry.id);
      if (current?.id === entry.id) clearSavedResumeSelection();
      renderList();
      setStatus('Đã xóa bản lưu khỏi tài khoản. Bản nháp trên máy vẫn còn.');
    });
  }

  function resetSelection() {
    clearTimeout(autoTimer);
    autosave = false;
    writeInFlight = false;
    issue = null;
    current = null;
    $('saved-resume-label').value = defaultLabel();
    renderCurrent();
    updateSyncStatus();
  }

  window.clearSavedResumeSelection = () => {
    forgetTab();
    resetSelection();
  };

  window.setSavedResumesAccount = (user, enabled) => {
    const nextAccountId = user?.id ?? null;
    if (accountId !== nextAccountId) {
      pending?.abort();
      pending = null;
      csrfToken = null;
      accountId = nextAccountId;
      resumes = [];
      listLoaded = false;
      resetSelection();
      if (accountId) restoreTab();
      renderList();
      $('saved-resumes-dialog').close();
      setStatus('');
    }
    accountsEnabled = enabled;
    renderAccess();
  };

  window.analysisAccount = () => ({
    owner: accountId,
    label: current?.label,
    base: current ? {id:current.id, version:current.version} : null,
    clean: Boolean(current && current.snapshot === JSON.stringify(workspaceSnapshot())),
  });

  window.initializeSavedResumes = () => {
    const dialog = $('saved-resumes-dialog');
    const opener = $('open-saved-resumes');
    renderAccess();
    window.openSavedResumes = () => {
      if (dialog.open) return;
      if (!pending) $('saved-resume-label').value = current?.label ?? defaultLabel();
      dialogRevision += 1;
      dialog.showModal();
      if (accountId) void loadResumes();
    };
    opener.addEventListener('click', openSavedResumes);
    $('saved-resumes-login').addEventListener('click', () => {
      dialog.close();
      openWorkspaceLogin(opener);
    });
    $('saved-resume-form').addEventListener('submit', event => {
      event.preventDefault();
      storeResume(null);
    });
    $('saved-resume-update').addEventListener('click', () => {
      if (current) storeResume(current);
    });
    $('saved-resumes-refresh').addEventListener('click', () => void loadResumes());
    $('resume-autosave').addEventListener('change', event => {
      autosave = Boolean(current && event.target.checked);
      if (autosave || issue) rememberResumeInTab();
      else forgetTab();
      updateSyncStatus();
      queueResumeAutosave();
    });
    $('resume-sync-retry').addEventListener('click', () => {
      if (current && !pending) storeResume(current, true);
    });
    $('resume-sync-latest').addEventListener('click', () => {
      if (current) openResume(current);
    });
    window.addEventListener('online', () => {
      if (autosave && issue?.kind === 'offline' && !pending) {
        issue = null;
        rememberResumeInTab();
        queueResumeAutosave();
      }
    });
  };
})();
