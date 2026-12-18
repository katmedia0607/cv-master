(() => {
  const $ = id => document.getElementById(id);
  const button = $('ai-summary-button');
  const input = $('inp-summary');
  const status = $('ai-summary-status');

  function write(text) {
    input.value = text;
    updatePersonal('summary', text);
  }

  button.addEventListener('click', () => {
    if (proposalReview.busy()) return;
    if (!analysisAccount().owner) return openWorkspaceLogin(button, 'Vui lòng đăng nhập để sử dụng tính năng AI.');
    const content = input.value;
    if (content.trim().length < 20 || content.trim().length > 2000) {
      proposalReview.message(status, 'Hãy nhập phần giới thiệu từ 20 đến 2.000 ký tự để nhận gợi ý.', true);
      input.focus();
      return;
    }
    const snapshot = analysisSnapshot(true);
    proposalReview.start({
      button, status, cancel: $('ai-summary-cancel'), label: 'Gợi ý viết lại',
      title: 'Viết lại giới thiệu', loading: 'AI đang viết lại phần giới thiệu…',
      payload: { target: 'summary', content, jobTitle: cvData.title, baseRevision: snapshot.revision },
      read({ suggestion }) {
        if (typeof suggestion !== 'string' || !suggestion.trim() || suggestion.length > 2000) return null;
        return [{ before: content, after: suggestion }];
      },
      prepare([row]) {
        if (input.value !== content) throw new Error('Phần giới thiệu đã thay đổi. Hãy tạo gợi ý mới.');
        const original = cvData.summary;
        return {
          apply: () => write(row.after),
          restore: () => write(original),
          notice: 'Đã áp dụng phần giới thiệu mới.',
        };
      },
    }, snapshot);
  });

  input.addEventListener('input', () => proposalReview.message(status), { capture: true });
  input.addEventListener('focus', proposalReview.refreshUsage);
})();
