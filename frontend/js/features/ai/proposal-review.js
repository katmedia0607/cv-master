// Adapters supply the source fields and the only permitted write operation.
// Never interpret a model response as a path into cvData.
const proposalReview = (() => {
  const $ = id => document.getElementById(id);
  const dialog = $('ai-rewrite-dialog');
  const dialogParent = dialog.parentElement;
  const list = $('ai-review-list');
  const apply = $('ai-apply');
  const retry = $('ai-regenerate');
  const hint = $('ai-summary-hint');
  const privacy = hint.textContent;
  const stale = 'CV đã thay đổi. Hãy yêu cầu gợi ý mới cho nội dung hiện tại.';
  const conflict = 'Phiên bản CV đã thay đổi. Hãy mở lại CV trước khi yêu cầu gợi ý mới.';
  let active, pending, usageRequest, undo;
  const undoBar = document.createElement('div');
  undoBar.className = 'ai-undo';
  undoBar.innerHTML = '<span role="status"></span><button id="ai-undo" type="button">Hoàn tác</button>';
  const undoButton = undoBar.querySelector('button');

  function message(node, text = '', error = false) {
    node.textContent = text;
    node.hidden = !text;
    node.classList.toggle('ai-error', error);
  }

  function errorText(error) {
    return error instanceof TypeError || error instanceof SyntaxError
      ? 'Không thể kết nối với máy chủ. Hãy kiểm tra mạng và thử lại.' : error.message;
  }

  function current(snapshot) {
    return sameAnalysisInput(snapshot) &&
      (snapshot.source.base?.id ?? null) === (analysisAccount().base?.id ?? null);
  }

  // Compare words, retaining punctuation and whitespace. Bound work for long inputs.
  function compare(item, before, after) {
    const tokens = text => text.match(/\s+|[\p{L}\p{M}\p{N}]+|[^\s]/gu) ?? [];
    const a = tokens(before), b = tokens(after);
    const matches = [new Set(), new Set()];
    if (a.length * b.length <= 300000) {
      const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
      for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
          lengths[i][j] = a[i] === b[j] ? 1 + lengths[i+1][j+1] : Math.max(lengths[i+1][j], lengths[i][j+1]);
        }
      }
      let i = 0, j = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
          matches[0].add(i++);
          matches[1].add(j++);
        } else if (lengths[i+1][j] >= lengths[i][j+1]) i++;
        else j++;
      }
    } else {
      // Avoid marking long, unchanged passages as removed and reinserted.
      let start = 0;
      while (start < Math.min(a.length, b.length) && a[start] === b[start]) {
        matches[0].add(start);
        matches[1].add(start++);
      }
      let i = a.length - 1, j = b.length - 1;
      while (i >= start && j >= start && a[i] === b[j]) {
        matches[0].add(i--);
        matches[1].add(j--);
      }
    }
    [a, b].forEach((words, side) => {
      const node = item.querySelector(side ? '.ai-after' : '.ai-before');
      let run;
      words.forEach((word, index) => {
        const tag = /\p{N}/u.test(word) ? 'strong' : matches[side].has(index) ? 'span' : side ? 'ins' : 'del';
        if (run?.localName !== tag) {
          run = document.createElement(tag);
          node.append(run);
        }
        run.append(word);
      });
    });
  }

  function resetRows() {
    const item = $('ai-review-item').content.firstElementChild.cloneNode(true);
    item.querySelector('.ai-before').id = 'ai-original';
    item.querySelector('.ai-after').id = 'ai-suggestion';
    list.replaceChildren(item);
  }

  function selected() {
    return active.rows.filter(row => !row.blocked && row.control.checked);
  }

  function selectionChanged() {
    syncControls();
    active.job.onSelection?.(selected());
  }

  function syncControls() {
    const count = selected().length;
    const { job, rows } = active;
    const context = typeof job.context === 'function' ? job.context(rows) : job.context;
    $('ai-review-context').textContent = [active.label, context].filter(Boolean).join(' • ');
    retry.hidden = Boolean(active.job.noRetry);
    retry.disabled = Boolean(pending) || active.remaining === 0;
    apply.disabled = Boolean(pending) || !count || count > (active.job.maxChoices ?? Infinity);
    apply.textContent = active.job.actionLabel?.(count) || (active.job.choose ? `Áp dụng ${count} mục` : 'Áp dụng');
    $('ai-dismiss').textContent = pending ? 'Hủy yêu cầu' : 'Bỏ qua';
    for (const row of active.rows) {
      row.control.disabled = Boolean(pending || row.blocked);
      if (row.editor) row.editor.disabled = Boolean(pending);
    }
    for (const edit of list.querySelectorAll('.ai-edit-source')) edit.disabled = Boolean(pending);
  }

  function render(rows) {
    const { job } = active;
    resetRows();
    $('ai-rewrite-title').textContent = job.title;
    active.rows = rows.map((row, index) => {
      const item = index ? $('ai-review-item').content.firstElementChild.cloneNode(true) : list.firstElementChild;
      if (index) list.append(item);
      const control = item.querySelector('input');
      item.querySelector('label').hidden = !job.choose;
      item.querySelector('label span').textContent = row.label || job.title;
      control.checked = (!job.choose || job.preselect) && !row.blocked;
      if (row.headings) item.querySelectorAll('h3').forEach((h, i) => { h.textContent = row.headings[i]; });
      if (row.blocked) {
        item.querySelector('.ai-before').textContent = row.before;
        item.querySelector('.ai-after').textContent = row.blocked;
        item.classList.add('ai-blocked');
      } else if (row.plain) {
        item.querySelector('.ai-before').textContent = row.before;
        item.querySelector('.ai-after').textContent = row.after;
      } else compare(item, row.before, row.after);
      message(item.querySelector('.ai-reason'), row.reason);
      message(item.querySelector('.ai-question'), row.question);
      if (row.question && job.editSource) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'ai-edit-source';
        edit.textContent = 'Đóng và bổ sung vào dòng gốc';
        edit.addEventListener('click', () => {
          if (!active || !current(active.snapshot)) return invalidate();
          clear();
          job.editSource(row);
        });
        item.append(edit);
      }
      if (row.details?.length) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Xem căn cứ từ bản gốc';
        details.append(summary);
        for (const text of row.details) {
          const line = document.createElement('p');
          line.textContent = text;
          details.append(line);
        }
        item.append(details);
      }
      const review = { ...row, control };
      job.bindRow?.(item, review, selectionChanged);
      return review;
    });
    $('ai-review-note').textContent = job.note || (job.choose
      ? 'Hãy kiểm tra vai trò và số liệu. Chỉ các dòng bạn chọn mới thay đổi.'
      : 'Hãy kiểm tra kỹ thông tin và số liệu trước khi áp dụng.');
    if (!dialog.open) {
      if (job.inlineBefore) {
        job.inlineBefore.before(dialog);
        dialog.show();
      } else dialog.showModal();
    }
    dialog.querySelector('.ai-body').scrollTop = 0;
    job.onSelection?.(selected());
  }

  function setBusy(value) {
    const { job } = active;
    job.button.disabled = value;
    job.button.setAttribute('aria-busy', String(value));
    job.button.querySelector('span').textContent = value ? 'Đang xử lý…' : job.label;
    job.cancel.hidden = !value || dialog.open;
    undoButton.disabled = value;
    syncControls();
  }

  function clear() {
    if (!active) return;
    active.job.dispose?.();
    pending?.abort();
    pending = null;
    setBusy(false);
    message(active.job.status);
    message($('ai-rewrite-message'));
    $('ai-remaining').textContent = '';
    $('ai-review-context').textContent = '';
    active = null;
    if (dialog.open) dialog.close();
    if (dialog.parentElement !== dialogParent) dialogParent.append(dialog);
    resetRows();
  }

  function dismiss() {
    const opener = active?.job.button;
    clear();
    opener?.focus({ preventScroll: true });
  }

  function clearUndo() {
    if (!undo) return;
    undo.request?.abort();
    undo = null;
    undoBar.remove();
    undoButton.disabled = false;
  }

  function invalidate() {
    if (undo && (!undo.button.isConnected || !current(undo.snapshot))) clearUndo();
    if (active && (!current(active.snapshot) || !active.job.button.isConnected)) {
      const status = active.job.status;
      clear();
      message(status, stale, true);
    }
  }

  async function generate() {
    if (pending || !active) return;
    if (!current(active.snapshot)) return invalidate();
    usageRequest?.abort();
    const task = pending = new AbortController();
    const { job, snapshot } = active;
    const { payload } = job;
    setBusy(true);
    message(dialog.open ? $('ai-rewrite-message') : job.status, job.loading);
    try {
      const result = job.result ?? await (job.request || aiApi.rewrite)(snapshot.owner, task.signal, payload);
      if (pending !== task) return;
      if (!current(snapshot)) return invalidate();
      const rows = result.target === payload.target && result.baseRevision === payload.baseRevision && job.read(result);
      if (!rows?.length) throw new Error('Gợi ý không khớp với nội dung đang sửa. Hãy thử lại.');
      active.remaining = result.remainingUsage;
      const quota = `Còn ${result.remainingUsage}/${result.limit} lượt hôm nay`;
      hint.textContent = quota + '. ' + privacy;
      $('ai-remaining').textContent = quota;
      message(job.status);
      message($('ai-rewrite-message'), !active.remaining ? 'Bạn đã dùng lượt cuối hôm nay. Bạn vẫn có thể áp dụng đề xuất này.' : '');
      render(rows);
    } catch (error) {
      if (pending !== task) return;
      const status = dialog.open ? $('ai-rewrite-message') : job.status;
      if (!dialog.open) clear();
      message(status, errorText(error), true);
    } finally {
      if (pending === task) {
        pending = null;
        setBusy(false);
      }
    }
  }

  // A local autosave of the same text can advance the server version while the AI works.
  async function verify(snapshot, signal) {
    if (!current(snapshot)) throw new Error(stale);
    if (snapshot.source.base) await verifySuggestion(analysisSnapshot(true), conflict);
    else await aiApi.usage(snapshot.owner, signal); // Recheck the account even on unsaved drafts.
    signal.throwIfAborted();
    if (!current(snapshot)) throw new Error(stale);
  }

  async function accept() {
    if (!active || pending || !selected().length) return;
    const { job, snapshot } = active;
    const choice = selected();
    const task = pending = new AbortController();
    setBusy(true);
    message($('ai-rewrite-message'), 'Đang kiểm tra phiên bản CV…');
    try {
      await verify(snapshot, task.signal);
      if (pending !== task || !current(snapshot)) return invalidate();
      if (job.preview) {
        job.preview(choice, clear);
        pending = null;
        setBusy(false);
        message($('ai-rewrite-message'));
        return;
      }
      // Prepare the entire change before touching the editor or triggering autosave.
      const change = job.prepare(choice);
      clear();
      clearUndo();
      change.apply();
      undo = { snapshot: analysisSnapshot(true), restore: change.restore, button: job.button };
      undoBar.querySelector('span').textContent = change.notice;
      job.status.after(undoBar);
      job.button.focus({ preventScroll: true });
    } catch (error) {
      if (pending !== task) return;
      pending = null;
      setBusy(false);
      message($('ai-rewrite-message'), errorText(error), true);
    }
  }

  undoButton.addEventListener('click', async () => {
    if (!undo || undo.request || active) return;
    const entry = undo;
    entry.request = new AbortController();
    undoButton.disabled = true;
    try {
      await verify(entry.snapshot, entry.request.signal);
      if (undo !== entry || !current(entry.snapshot)) return invalidate();
      clearUndo();
      entry.restore();
      entry.button.focus({ preventScroll: true });
      showToast('Đã hoàn tác thay đổi từ AI.');
    } catch (error) {
      if (undo !== entry) return;
      entry.request = null;
      undoButton.disabled = false;
      undoBar.querySelector('span').textContent = errorText(error);
    }
  });

  function start(job, snapshot) {
    if (active || undo?.request) return;
    if (!current(snapshot)) return message(job.status, stale, true);
    active = { job, snapshot, label: analysisAccount().label || 'CV đang soạn', rows: [] };
    job.onStart?.(clear);
    job.cancel.onclick = dismiss;
    void generate();
  }

  async function refreshUsage() {
    const { owner } = analysisAccount();
    if (!owner || pending) return;
    usageRequest?.abort();
    const task = usageRequest = new AbortController();
    try {
      const result = await aiApi.usage(owner, task.signal);
      if (!task.signal.aborted && owner === analysisAccount().owner) {
        hint.textContent = result.enabled ? `Còn ${result.remaining}/${result.limit} lượt hôm nay. ${privacy}` : privacy;
      }
    } catch { /* The server checks quota again on submission. */ }
  }

  resetRows();
  list.addEventListener('change', event => {
    if (event.target.type === 'checkbox') selectionChanged();
  });
  retry.addEventListener('click', generate);
  apply.addEventListener('click', accept);
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  $('ai-rewrite-close').addEventListener('click', dismiss);
  $('ai-dismiss').addEventListener('click', dismiss);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (pending && !dialog.open) dismiss();
    else if (active?.job.inlineBefore && !document.querySelector(':modal') &&
             !document.body.classList.contains('account-page-open')) dismiss();
  });
  document.addEventListener('cv-rendered', invalidate);
  // Whitespace-only edits can be normalized away by the experience editor.
  $('editor-content').addEventListener('input', clearUndo);
  document.addEventListener('resume-selection-updated', invalidate);
  document.addEventListener('workspace-replaced', () => {
    usageRequest?.abort();
    hint.textContent = privacy;
    clearUndo();
    clear();
  });
  document.addEventListener('builder-left', clear);
  return { start, refreshUsage, message, current, verify, busy: () => Boolean(active || undo?.request) };
})();
