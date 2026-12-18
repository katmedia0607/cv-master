(() => {
  const $ = id => document.getElementById(id);
  const editor = $('experience-editor-list');
  const picker = $('star-picker');
  const lines = $('star-lines');
  const send = $('star-send');
  const labels = { situation: 'Tình huống', task: 'Nhiệm vụ', action: 'Hành động', result: 'Kết quả' };
  let draft;

  function closePicker() {
    draft = null;
    if (picker.open) picker.close();
    lines.replaceChildren();
    $('star-context').textContent = '';
    $('star-count').textContent = '';
  }

  function updateCount() {
    const chosen = draft.items.filter(item => item.check.checked);
    const size = chosen.reduce((n, item) => n + item.text.length, 0);
    const invalid = chosen.length === 0 || chosen.length > 5 || size > 4000;
    proposalReview.message($('star-count'),
      `Đã chọn ${chosen.length}/5 dòng • ${size.toLocaleString('vi-VN')}/4.000 ký tự`, invalid);
    send.disabled = invalid;
    return chosen;
  }

  function openPicker(button) {
    if (proposalReview.busy()) return showToast('Hãy hoàn tất yêu cầu AI đang mở.');
    if (!analysisAccount().owner) return openWorkspaceLogin(button, 'Vui lòng đăng nhập để sử dụng tính năng AI.');
    const index = Number(button.dataset.star);
    const experience = cvData.experiences[index];
    const card = editor.children[index];
    const status = card.querySelector('.star-status');
    const input = card.querySelector('textarea');
    proposalReview.message(status);
    const original = input.value;
    const positions = original.split('\n').map((value, position) => ({ value: value.trim(), position })).filter(line => line.value);
    if (!positions.length || !experience.bullets.some(text => /\p{L}/u.test(text))) {
      proposalReview.message(status, 'Hãy nhập ít nhất một dòng mô tả công việc.', true);
      input.focus();
      return;
    }
    if (experience.role.trim().length > 512 || positions.length !== experience.bullets.length ||
        positions.some(({value}, i) => value !== experience.bullets[i].trim())) {
      proposalReview.message(status, 'Hãy kiểm tra chức danh và nhập mỗi thành tựu trên một dòng riêng.', true);
      return;
    }
    const context = `Kinh nghiệm ${index + 1}${experience.role ? ' • ' + experience.role : ''}`;
    $('star-context').textContent = context;
    let remaining = 4000, count = 0;
    const items = positions.map(({ value: text, position }, i) => {
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.disabled = text.length > 2000 || !/\p{L}/u.test(text);
      if (!check.disabled && count < 5 && text.length <= remaining) {
        check.checked = true;
        count++;
        remaining -= text.length;
      }
      const value = document.createElement('span');
      value.textContent = text;
      label.append(check, value);
      if (check.disabled) {
        const info = document.createElement('small');
        info.textContent = 'Cần có chữ và tối đa 2.000 ký tự.';
        value.append(info);
      }
      lines.append(label);
      return { id: 'b' + i, text, index: i, position, check };
    });
    draft = {
      snapshot: analysisSnapshot(true), experience, index, original, input, items, context,
      button, status, cancel: card.querySelector('.star-stop'),
    };
    updateCount();
    picker.showModal();
  }

  function readRows(result, chosen, targetId) {
    if (result.targetId !== targetId || !Array.isArray(result.suggestions) ||
        result.suggestions.length !== chosen.length) return null;
    const byId = new Map(result.suggestions.map(row => [row.id, row]));
    if (!chosen.every(item => byId.has(item.id))) return null;
    return chosen.map(item => {
      const row = byId.get(item.id);
      const base = { item, before: item.text, label: `Dòng ${item.index + 1}` };
      if (row.blocked) return { ...base, blocked: row.blocked };
      if (typeof row.suggestion !== 'string' || !row.suggestion.trim() ||
          row.suggestion.length > 2000 || /[\r\n]/.test(row.suggestion)) {
        throw new Error('Đề xuất chưa đúng định dạng. Hãy thử lại.');
      }
      const keys = Object.keys(labels);
      const absent = keys.filter(key => !row.evidence?.[key]);
      return {
        ...base, after: row.suggestion,
        reason: absent.length ? 'AI chưa nhận diện được ' + absent.map(k => labels[k].toLowerCase()).join(', ') + '.'
          : 'AI đã nhận diện đủ bốn thành phần STAR từ bản gốc.',
        question: row.question,
        details: keys.filter(key => row.evidence?.[key]).map(key => `${labels[key]} — ${row.evidence[key]}`),
      };
    });
  }

  function prepare(source, selected) {
    const { index, experience, original, input } = source;
    if (cvData.experiences[index] !== experience || input.value !== original || !input.isConnected) {
      throw new Error('Kinh nghiệm đã thay đổi. Hãy chọn lại các dòng cần viết.');
    }
    const previous = experience.bullets.slice();
    const next = previous.slice();
    // Preserve blank lines and unselected text exactly as entered in the editor.
    const display = original.split('\n');
    for (const { item, after } of selected) {
      if (previous[item.index].trim() !== item.text) throw new Error('Dòng gốc đã thay đổi.');
      display[item.position] = next[item.index] = after;
    }
    function write(bullets, text) {
      experience.bullets = bullets;
      input.value = text;
      renderA4CV();
    }
    return {
      apply: () => write(next, display.join('\n')),
      restore: () => write(previous, original),
      notice: `Đã cập nhật ${selected.length} dòng kinh nghiệm.`,
    };
  }

  send.addEventListener('click', () => {
    if (!draft || send.disabled) return;
    const source = draft;
    const chosen = updateCount();
    if (send.disabled || !proposalReview.current(source.snapshot)) return closePicker();
    const targetId = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');
    const payload = {
      target: 'experience', targetId, role: source.experience.role,
      bullets: chosen.map(({ id, text }) => ({ id, text })), baseRevision: source.snapshot.revision,
    };
    closePicker();
    proposalReview.start({
      button: source.button, status: source.status, cancel: source.cancel, label: 'Chuẩn hóa STAR',
      title: 'Chuẩn hóa STAR', context: source.context, loading: 'Đang phân tích các dòng đã chọn…',
      choose: true, payload,
      read: result => readRows(result, chosen, targetId),
      prepare: selected => prepare(source, selected),
      editSource({ item }) {
        const { input } = source;
        const end = input.value.split('\n').slice(0, item.position + 1).join('\n').length;
        input.focus();
        input.setSelectionRange(end, end);
      },
    }, source.snapshot);
  });

  editor.addEventListener('click', event => {
    const button = event.target.closest('[data-star]');
    if (button) openPicker(button);
  });
  editor.addEventListener('input', event => {
    const card = event.target.closest('#experience-editor-list > div');
    if (card) proposalReview.message(card.querySelector('.star-status'));
  }, true);
  lines.addEventListener('change', updateCount);
  $('star-cancel').addEventListener('click', closePicker);
  $('star-close').addEventListener('click', closePicker);
  picker.addEventListener('cancel', event => { event.preventDefault(); closePicker(); });
  document.addEventListener('workspace-replaced', closePicker);
  document.addEventListener('builder-left', closePicker);
  function invalidatePicker() {
    if (draft && (!proposalReview.current(draft.snapshot) || !draft.button.isConnected)) closePicker();
  }
  document.addEventListener('cv-rendered', invalidatePicker);
  document.addEventListener('resume-selection-updated', invalidatePicker);
})();
