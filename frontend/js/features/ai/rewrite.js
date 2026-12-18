(() => {
  const $ = id => document.getElementById(id);
  const button = $('ai-summary-button');
  const input = $('inp-summary');
  const dialog = $('ai-rewrite-dialog');
  const cancel = $('ai-summary-cancel');
  const apply = $('ai-apply');
  const retry = $('ai-regenerate');
  const hint = $('ai-summary-hint');
  const privacy = hint.textContent;
  const stale = 'CV đã thay đổi. Hãy yêu cầu gợi ý mới cho nội dung hiện tại.';
  let active = null;
  let request = null;
  let usageRequest = null;

  function message(text = '', error = false) {
    const node = $(dialog.open ? 'ai-rewrite-message' : 'ai-summary-status');
    node.textContent = text;
    node.hidden = !text;
    node.classList.toggle('ai-error', error);
  }

  function busy(value) {
    button.disabled = value;
    button.setAttribute('aria-busy', String(value));
    button.querySelector('span').textContent = value ? 'Đang xử lý…' : 'Gợi ý viết lại';
    cancel.hidden = !value || dialog.open;
    $('ai-dismiss').textContent = value ? 'Hủy yêu cầu' : 'Bỏ qua';
    retry.disabled = value || active?.remaining === 0;
    apply.disabled = value;
  }

  function clear() {
    request?.abort();
    request = null;
    active = null;
    if (dialog.open) dialog.close();
    $('ai-original').textContent = '';
    $('ai-suggestion').textContent = '';
    $('ai-remaining').textContent = '';
    $('ai-rewrite-message').hidden = true;
    message();
    busy(false);
  }

  function current() {
    return active && sameAnalysisInput(active.snapshot) &&
      (active.snapshot.source.base?.id ?? null) === (analysisAccount().base?.id ?? null);
  }

  function invalidate() {
    if (active && !current()) {
      const changedWorkspace = active.snapshot.revision !== workspaceRevision;
      clear();
      if (!changedWorkspace) message(stale, true);
    }
  }

  function showError(error) {
    message(error instanceof TypeError || error instanceof SyntaxError
      ? 'Không thể kết nối với máy chủ. Hãy kiểm tra mạng và thử lại.'
      : error.message, true);
  }

  async function generate() {
    if (request || !active) return;
    if (!current()) return invalidate();
    usageRequest?.abort();
    const task = request = new AbortController();
    const { snapshot, payload } = active;
    busy(true);
    message('AI đang viết lại phần giới thiệu…');
    try {
      const result = await summaryApi.rewrite(snapshot.owner, task.signal, payload);
      if (request !== task) return;
      if (!current()) return invalidate();
      if (result.target !== 'summary' || result.baseRevision !== payload.baseRevision ||
          typeof result.suggestion !== 'string' || !result.suggestion.trim()) {
        throw new Error('Gợi ý không khớp với nội dung đang sửa. Hãy thử lại.');
      }
      active.suggestion = result.suggestion;
      active.remaining = result.remainingUsage;
      hint.textContent = `Còn ${result.remainingUsage}/${result.limit} lượt hôm nay. ${privacy}`;
      $('ai-original').textContent = payload.content;
      $('ai-suggestion').textContent = result.suggestion;
      $('ai-remaining').textContent = `Còn ${result.remainingUsage}/${result.limit} lượt hôm nay`;
      message();
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('.ai-body').scrollTop = 0;
      if (!result.remainingUsage) message('Bạn đã dùng lượt cuối hôm nay. Bạn vẫn có thể áp dụng đề xuất này.');
    } catch (error) {
      if (request !== task) return;
      showError(error);
      if (!dialog.open) active = null;
    } finally {
      if (request === task) {
        request = null;
        busy(false);
      }
    }
  }

  button.addEventListener('click', () => {
    if (request) return;
    if (!analysisAccount().owner) return openWorkspaceLogin(button, 'Vui lòng đăng nhập để sử dụng tính năng AI.');
    const content = input.value;
    if (content.trim().length < 20 || content.trim().length > 2000) {
      message('Hãy nhập phần giới thiệu từ 20 đến 2.000 ký tự để nhận gợi ý.', true);
      input.focus();
      return;
    }
    const snapshot = analysisSnapshot(true);
    active = { snapshot, payload: { target: 'summary', content, jobTitle: cvData.title, baseRevision: snapshot.revision } };
    void generate();
  });

  apply.addEventListener('click', async () => {
    if (!current()) return invalidate();
    if (request || !active.suggestion) return;
    const task = request = new AbortController();
    busy(true);
    message('Đang kiểm tra phiên bản CV…');
    try {
      // The same text may have autosaved since generation. Verify this tab's latest
      // saved version only after checking the document ID, account and original text.
      await verifySuggestion(analysisSnapshot(true), 'Phiên bản CV đã thay đổi. Hãy mở lại CV trước khi yêu cầu gợi ý mới.');
      if (request !== task) return;
      if (!current()) return invalidate();
      const suggestion = active.suggestion;
      clear();
      input.value = suggestion;
      updatePersonal('summary', suggestion);
      input.focus({ preventScroll: true });
      showToast('Đã áp dụng phần giới thiệu mới.');
    } catch (error) {
      if (request !== task) return;
      request = null;
      busy(false);
      showError(error);
    }
  });

  retry.addEventListener('click', generate);
  dialog.addEventListener('cancel', event => { event.preventDefault(); clear(); });
  for (const item of [cancel, $('ai-rewrite-close'), $('ai-dismiss')]) {
    item.addEventListener('click', () => { clear(); button.focus({ preventScroll: true }); });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && request && !dialog.open) clear();
  });
  input.addEventListener('input', () => { if (!active) message(); });
  document.addEventListener('cv-rendered', invalidate);
  document.addEventListener('workspace-replaced', () => {
    usageRequest?.abort();
    hint.textContent = privacy;
    clear();
  });
  document.addEventListener('builder-left', clear);
  input.addEventListener('focus', async () => {
    const { owner } = analysisAccount();
    if (!owner || request) return;
    usageRequest?.abort();
    const task = usageRequest = new AbortController();
    try {
      const result = await summaryApi.usage(owner, task.signal);
      if (!task.signal.aborted && owner === analysisAccount().owner) {
        hint.textContent = result.enabled ? `Còn ${result.remaining}/${result.limit} lượt hôm nay. ${privacy}` : privacy;
      }
    } catch { /* Quota hints are optional. The server always checks on submission. */ }
  });
})();
