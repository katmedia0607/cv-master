(() => {
  const $ = id => document.getElementById(id);
  const picker = $('translation-picker');
  const preview = $('translation-preview');
  const master = $('translation-all');
  const trigger = $('translate-cv');
  const direction = $('translation-direction');
  const glossary = $('translation-locks');
  const send = $('translation-send');
  const ready = $('translation-review-ready');
  const status = $('translation-status');
  const lines = $('translation-lines');
  const save = $('translation-save');
  const label = $('translation-name');
  const sheet = $('translation-sheet');
  const back = $('translation-back');
  const saveError = $('translation-save-error');
  let session;

  function matches(s) {
    return s === session && proposalReview.current(s.snapshot) &&
      s.original === JSON.stringify(workspaceSnapshot());
  }

  function clearPaper() {
    if (preview.open) preview.close();
    sheet.replaceChildren();
    label.value = '';
    proposalReview.message(saveError);
  }

  function clear() {
    session?.pending?.abort();
    if (!session?.saved) translationPreview.reset();
    session = null;
    clearPaper();
    if (picker.open) picker.close();
    lines.replaceChildren();
    glossary.value = '';
    ready.hidden = true;
    proposalReview.message(status);
  }

  function cancel() {
    if (!session) return;
    if (session.finish) session.finish();
    else clear();
  }

  function lockPicker(value) {
    for (const el of picker.querySelectorAll('input, select')) el.disabled = value;
    send.disabled = value;
    $('translation-cancel').textContent = value ? 'Dừng dịch' : 'Hủy';
  }

  function plan() {
    const s = session;
    if (!s || s.pending) return;
    const chosen = s.items.filter(item => item.check.checked);
    master.checked = chosen.length > 0 && chosen.length === s.items.length;
    master.indeterminate = chosen.length > 0 && chosen.length < s.items.length;
    s.sourceLang = direction.value;
    s.targetLang = direction.value === 'vi' ? 'en' : 'vi';
    s.completed = 0;
    ready.hidden = true;
    s.translated = new Map();
    proposalReview.message(status);
    try {
      const mask = translationFields.protect(cvData, glossary.value);
      s.fields = s.items.map(mask);
      s.groups = translationFields.batches(s.fields.filter(f => f.check.checked));
      send.disabled = !s.groups.length;
      $('translation-count').textContent = `${chosen.length}/${s.items.length} mục đã chọn • ${s.groups.length} lượt AI dự kiến`;
      if (!s.groups.length) proposalReview.message(status, 'Hãy chọn nội dung cần dịch ngoài các cụm được giữ nguyên.');
      send.textContent = s.groups.length > 1 ? `Dịch ${s.groups.length} đợt` : 'Dịch phần đã chọn';
    } catch (error) {
      send.disabled = true;
      $('translation-count').textContent = '';
      proposalReview.message(status, error.message, true);
    }
  }

  function open() {
    if (proposalReview.busy() || session) return showToast('Hãy hoàn tất yêu cầu AI đang mở.');
    if (!analysisAccount().owner) return openWorkspaceLogin(trigger, 'Vui lòng đăng nhập để sử dụng tính năng AI.');
    const items = translationFields.collect(cvData);
    if (!items.length) return showToast('Hãy nhập nội dung CV trước khi dịch.');
    translationPreview.reset();
    session = { snapshot: analysisSnapshot(true), original: JSON.stringify(workspaceSnapshot()), items };
    for (const item of items) {
      const row = document.createElement('label');
      row.className = 'tool-check';
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = item.label;
      text.append(title, item.value);
      item.check = document.createElement('input');
      item.check.type = 'checkbox';
      item.check.checked = true;
      row.append(item.check, text);
      lines.append(row);
    }
    direction.value = currentLang;
    $('translation-cancel').hidden = false;
    lockPicker(false);
    plan();
    picker.showModal();
    picker.querySelector('.ai-body').scrollTop = 0;
  }

  function readTranslation(field, results) {
    const row = {
      field, before: field.value, label: field.label, after: field.value,
      plain: true, headings: ['Bản gốc', 'Bản dịch'],
    };
    const matches = results.filter(result => result?.id === field.id);
    if (matches.length !== 1) row.warning = 'Không xác định được bản dịch của dòng này.';
    else if (matches[0].warning) row.warning = matches[0].warning;
    else {
      try { row.after = field.restore(matches[0].text); }
      catch (error) { row.warning = error.message; }
    }
    return row;
  }

  function bindTranslation(item, row, sync) {
    const editor = row.editor = document.createElement('textarea');
    const reason = item.querySelector('.ai-reason');
    reason.id = 'translation-issue-' + row.field.id;
    reason.setAttribute('role', 'status');
    editor.className = 'translation-edit';
    editor.setAttribute('aria-label', 'Bản dịch · ' + row.label);
    editor.setAttribute('aria-describedby', reason.id);
    editor.rows = Math.min(7, Math.max(2, Math.ceil(row.after.length / 38)));
    editor.value = row.after;
    item.querySelector('.ai-after').replaceWith(editor);

    function validate() {
      const wasBlocked = row.blocked;
      row.after = editor.value;
      row.blocked = row.warning && row.after.trim() === row.before.trim()
        ? row.warning + ' Đang giữ bản gốc. Bạn có thể sửa hoặc bỏ qua dòng này.'
        : row.field.validate(row.after);
      if (row.blocked && !wasBlocked) {
        row.reselect = row.control.checked;
        row.control.checked = false;
      } else if (!row.blocked && wasBlocked) row.control.checked = row.reselect;
      editor.setAttribute('aria-invalid', String(Boolean(row.blocked)));
      proposalReview.message(reason, row.blocked, true);
    }
    validate();
    editor.addEventListener('input', () => { validate(); sync(); });
  }

  function review(s) {
    if (!s || s.pending || !s.completed || !matches(s)) return;
    picker.close();
    const rows = [...s.translated.values()];
    function context(items) {
      const warnings = items.filter(row => row.blocked).length;
      const parts = [direction.selectedOptions[0].textContent];
      if (warnings) parts.push(`${warnings} dòng cần kiểm tra`);
      if (s.completed < s.groups.length) parts.push(`Đã dịch ${s.completed}/${s.groups.length} đợt`);
      return parts.join(' • ');
    }
    proposalReview.start({
      button: trigger, status, cancel: $('translation-cancel'), label: $('lang-btn-label').textContent,
      title: 'Đối chiếu bản dịch', context, loading: 'Đang chuẩn bị bản dịch…',
      payload: { target: 'translation', baseRevision: s.snapshot.revision },
      choose: true, preselect: true, noRetry: true, actionLabel: n => `Xem và lưu (${n})`,
      inlineBefore: $('right-preview-pane'), onSelection: rows => updatePreview(s, rows),
      note: 'Bản xem trước cập nhật khi bạn sửa hoặc chọn dòng. Các dòng bỏ qua vẫn giữ nội dung gốc.',
      result: s.result, read: () => rows, bindRow: bindTranslation,
      onStart: finish => { s.finish = finish; },
      preview: rows => showPreview(s, rows), dispose: clear,
    }, s.snapshot);
  }

  async function translate() {
    const s = session;
    if (!s || s.pending || send.disabled || !matches(s)) return;
    const task = s.pending = new AbortController();
    ready.hidden = true;
    lockPicker(true);
    try {
      const usage = await aiApi.usage(s.snapshot.owner, task.signal);
      if (!matches(s)) return;
      if (s.groups.length - s.completed > usage.remaining)
        throw new Error(`Bạn còn ${usage.remaining} lượt. Hãy chọn ít mục hơn hoặc đợi cấp lại hạn mức.`);
      while (s.completed < s.groups.length) {
        const group = s.groups[s.completed];
        proposalReview.message(status, `Đang dịch đợt ${s.completed + 1}/${s.groups.length}…`);
        const payload = {
          target: 'translation', baseRevision: s.snapshot.revision, sourceLang: s.sourceLang, targetLang: s.targetLang,
          fields: group.map(({ id, text }) => ({ id, text })),
        };
        const result = await aiApi.translate(s.snapshot.owner, task.signal, payload);
        if (!matches(s)) return;
        if (result.target !== payload.target || result.baseRevision !== payload.baseRevision ||
            result.sourceLang !== s.sourceLang || result.targetLang !== s.targetLang ||
            !Array.isArray(result.fields))
          throw new Error('Bản dịch không khớp yêu cầu.');
        for (const field of group) s.translated.set(field.id, readTranslation(field, result.fields));
        s.completed++;
        s.result = result;
      }
      s.pending = null;
      review(s);
    } catch (error) {
      if (session !== s || task.signal.aborted) return;
      const retry = s.completed ? ` Đã giữ ${s.completed} đợt. Thử lại để tiếp tục. Đổi lựa chọn sẽ bắt đầu lại.` : '';
      const reason = error instanceof TypeError ? 'Không kết nối được máy chủ.' : error.message;
      proposalReview.message(status, reason + retry, true);
      send.textContent = 'Thử lại';
      ready.hidden = !s.completed;
      lockPicker(false);
      s.pending = null;
    }
  }

  function fitPaper() {
    if (!preview.open) return;
    const width = $('translation-paper').clientWidth;
    const scale = Math.min(1, width / sheet.offsetWidth);
    sheet.style.transform = `scale(${scale})`;
    $('translation-paper').style.height = Math.ceil(sheet.scrollHeight * scale) + 'px';
    const overflow = sheet.scrollHeight > 1125 || sheet.scrollWidth > sheet.clientWidth + 1;
    $('translation-note').textContent = session.note + (overflow ? ' Nội dung vượt khổ A4. Hãy kiểm tra các mục dài.' : '');
  }

  function buildCopy(s, rows) {
    const copy = JSON.parse(s.original);
    translationFields.write(copy.cvData, rows);
    const full = rows.length === s.fields.filter(field => !field.onlyLocked).length;
    if (full) copy.currentLang = s.targetLang;
    return { copy, full };
  }

  function updatePreview(s, rows) {
    if (s !== session) return;
    let copy = null;
    const message = $('ai-rewrite-message');
    try {
      if (rows.length) copy = buildCopy(s, rows).copy;
      if (message.classList.contains('ai-error')) proposalReview.message(message);
    } catch (error) {
      // A whole section can exceed its limit even if each edited line fits.
      proposalReview.message(message, error.message, true);
    }
    translationPreview.update(s, copy);
  }

  function showPreview(s, rows) {
    if (!matches(s)) throw new Error('CV đã thay đổi. Hãy dịch lại.');
    const { copy, full } = buildCopy(s, rows);
    s.note = full ? 'Bản dịch toàn bộ, bao gồm tiêu đề các mục.' : 'Dịch một phần. CV có thể gồm hai ngôn ngữ và giữ tiêu đề gốc.';
    const suffix = ' · ' + s.targetLang.toUpperCase() + (full ? '' : ' (một phần)');
    s.defaultName = (analysisAccount().label || cvData.title || 'CV').slice(0, 100 - suffix.length) + suffix;
    label.value = s.name || s.defaultName;
    s.copy = copy;
    sheet.innerHTML = cvDocumentHtml(copy);
    proposalReview.message(saveError);
    setSaving(false);
    preview.showModal();
    preview.querySelector('.ai-body').scrollTop = 0;
    fitPaper();
  }

  function returnToReview() {
    if (!session || session.pending) return;
    session.name = label.value === session.defaultName ? '' : label.value;
    clearPaper();
  }
  function setSaving(busy) {
    save.disabled = label.disabled = back.disabled = busy;
    save.textContent = busy ? 'Đang lưu…' : 'Lưu bản sao';
  }
  async function saveCopy() {
    const s = session;
    if (!s || s.pending || !matches(s)) return;
    if (!label.value.trim()) return proposalReview.message(saveError, 'Nhập tên cho bản sao.', true);
    const controller = s.pending = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    setSaving(true);
    proposalReview.message(saveError);
    try {
      await proposalReview.verify(s.snapshot, controller.signal);
      if (!matches(s)) return;
      // One ID for this review prevents duplicates when retrying a lost response.
      s.copyId ||= crypto.randomUUID();
      const saved = await saveTranslatedCopy({
        owner: s.snapshot.owner, copyId: s.copyId, signal: controller.signal,
      }, { label: label.value.trim(), document: s.copy });
      if (!saved || !matches(s)) return;
      s.saved = true;
      s.finish();
      translationPreview.update(s, s.copy);
      setMobileView('preview');
      showToast('Đã lưu bản dịch thành bản sao. CV gốc được giữ nguyên.');
    } catch (error) {
      if (session !== s) return;
      proposalReview.message(saveError, controller.signal.aborted || error instanceof TypeError
        ? 'Chưa xác nhận được kết quả lưu. Hãy thử lại với cùng tên để tránh trùng bản sao.' : error.message, true);
    } finally {
      clearTimeout(timer);
      if (session === s) {
        s.pending = null;
        setSaving(false);
      }
    }
  }

  master.addEventListener('change', () => {
    for (const item of session.items) item.check.checked = master.checked;
    plan();
  });
  lines.addEventListener('change', plan);
  direction.addEventListener('change', plan);
  glossary.addEventListener('input', plan);
  trigger.addEventListener('click', open);
  send.addEventListener('click', translate);
  ready.addEventListener('click', () => review(session));
  for (const el of picker.querySelectorAll('.ai-tool-close')) el.addEventListener('click', cancel);
  picker.addEventListener('cancel', e => { e.preventDefault(); cancel(); });
  preview.addEventListener('cancel', e => { e.preventDefault(); returnToReview(); });
  back.addEventListener('click', returnToReview);
  save.addEventListener('click', saveCopy);
  new ResizeObserver(fitPaper).observe(sheet);
  window.addEventListener('resize', fitPaper);
  document.addEventListener('workspace-replaced', cancel);
  document.addEventListener('builder-left', cancel);
  for (const name of ['cv-rendered','resume-selection-updated']) document.addEventListener(name, () => {
    if (session && !matches(session)) cancel();
  });
})();
