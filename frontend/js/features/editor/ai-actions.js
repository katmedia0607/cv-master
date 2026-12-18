(() => {
  const $ = id => document.getElementById(id);
  const button = $('ai-skills-button');
  const dialog = $('skills-picker');
  const input = $('inp-skills');
  const status = $('ai-skills-status');
  const role = $('skills-role');
  const experience = $('skills-experience');
  let snapshot;

  function close() {
    if (dialog.open) dialog.close();
    snapshot = null;
    role.value = experience.value = $('skills-known').textContent = '';
    proposalReview.message($('skills-error'));
  }

  button.addEventListener('click', () => {
    if (proposalReview.busy()) return showToast('Hãy hoàn tất yêu cầu AI đang mở.');
    if (!analysisAccount().owner) return openWorkspaceLogin(button, 'Vui lòng đăng nhập để sử dụng tính năng AI.');
    proposalReview.message(status);
    if (cvData.skills.length >= 100) return proposalReview.message(status, 'CV đã đạt giới hạn 100 kỹ năng.', true);
    snapshot = analysisSnapshot(true);
    role.value = cvData.title;
    experience.value = cvData.experiences.flatMap(item => item.bullets).join('\n');
    $('skills-known').textContent = cvData.skills.length ? 'Kỹ năng đã có — ' + cvData.skills.join(', ') : 'Bạn chưa thêm kỹ năng nào.';
    dialog.showModal();
  });

  function write(skills, display) {
    cvData.skills = skills;
    input.value = display;
    renderA4CV();
  }

  $('skills-send').addEventListener('click', () => {
    if (!snapshot || !proposalReview.current(snapshot)) return close();
    const jobTitle = role.value.trim();
    const context = experience.value.trim();
    if (!/\p{L}/u.test(jobTitle + context) || context.length > 4000 || jobTitle.length > 256)
      return proposalReview.message($('skills-error'), 'Nhập vị trí (tối đa 256 ký tự) hoặc kinh nghiệm (tối đa 4.000 ký tự).', true);
    const source = snapshot;
    const previous = cvData.skills.slice();
    const raw = input.value;
    const maxChoices = 100 - previous.length;
    close();
    proposalReview.start({
      button, status, cancel: $('ai-skills-cancel'), label: 'Gợi ý kỹ năng',
      loading: 'Đang phân tích kỹ năng…', title: 'Gợi ý kỹ năng', context: jobTitle,
      payload: { target: 'skills', baseRevision: source.revision, jobTitle, experience: context, skills: previous },
      request: aiApi.skills, choose: true, maxChoices,
      actionLabel: n => n > maxChoices ? `Tối đa ${maxChoices} kỹ năng` : `Thêm ${n} kỹ năng`,
      note: 'Chỉ thêm những kỹ năng bạn thực sự sử dụng được và có thể trình bày khi phỏng vấn.',
      read(result) {
        if (!Array.isArray(result.suggestions)) return null;
        return result.suggestions.map(({ skill, reason }) => {
          if (!skill?.trim() || skill.length > 80 || /[,\n]/.test(skill) || !reason?.trim())
            throw new Error('Danh sách kỹ năng không hợp lệ.');
          return { label: skill, headings: ['Lý do gợi ý', 'Kỹ năng mới'], before: reason, after: skill, plain: true };
        });
      },
      prepare(rows) {
        const next = [...previous, ...rows.map(row => row.after)];
        if (input.value !== raw || next.length > 100) throw new Error('Hãy kiểm tra lại danh sách kỹ năng.');
        return {
          apply: () => write(next, next.join(', ')), restore: () => write(previous, raw),
          notice: `Đã thêm ${rows.length} kỹ năng.`,
        };
      },
    }, source);
  });

  for (const el of dialog.querySelectorAll('.ai-tool-close')) el.addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  input.addEventListener('input', () => proposalReview.message(status), { capture: true });
  for (const name of ['workspace-replaced','builder-left']) document.addEventListener(name, () => {
    close();
    proposalReview.message(status);
  });
  document.addEventListener('cv-rendered', () => { if (snapshot && !proposalReview.current(snapshot)) close(); });
})();
