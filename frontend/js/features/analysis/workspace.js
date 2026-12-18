const analysisEl = (id) => document.getElementById(id);

async function analysisRequest(path, owner, payload) {
  const headers = owner ? { 'X-Workspace-Account': owner } : {};
  const options = { method: payload ? 'POST' : 'GET', headers, cache: 'no-store' };
  if (payload) {
    if (owner) {
      const token = await fetch('/api/v1/auth/csrf', { cache: 'no-store' });
      if (!token.ok) throw new Error('Không xác minh được phiên đăng nhập.');
      headers['X-CSRF-Token'] = (await token.json()).csrfToken;
    }
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(payload);
  }
  const response = await fetch('/api/v1' + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'Không thể phân tích. Hãy thử lại.');
  return data;
}

function analysisSnapshot(builder, jd) {
  const { owner, base, clean } = analysisAccount();
  const raw = analysisEl('raw-cv-textarea').value;
  const source = builder
    ? clean && base
      ? { type: 'saved', base }
      : { type: 'draft', cvData: structuredClone(cvData), base: base ?? undefined }
    : { type: importedName ? 'import' : 'text', text: raw, name: importedName || undefined };
  return {
    source,
    jd,
    builder,
    owner,
    revision: workspaceRevision,
    original: builder ? JSON.stringify(cvData) : raw,
  };
}

function sameAnalysisInput(snapshot) {
  if (!snapshot || workspaceRevision !== snapshot.revision || analysisAccount().owner !== snapshot.owner)
    return false;
  if (
    snapshot.jd !== undefined &&
    (snapshot.jd !== analysisEl('jd-input-text').value ||
      snapshot.builder !== (analysisEl('jd-source').value === 'builder'))
  )
    return false;
  return (
    snapshot.original === (snapshot.builder ? JSON.stringify(cvData) : analysisEl('raw-cv-textarea').value)
  );
}

async function verifySuggestion(snapshot, conflictMessage) {
  if (!sameAnalysisInput(snapshot))
    throw new Error('Nguồn đã thay đổi. Hãy phân tích lại trước khi áp dụng.');
  const base = snapshot.source.base;
  if (base) {
    const { resume } = await analysisRequest('/resumes/' + base.id, snapshot.owner);
    if (
      base.id !== analysisAccount().base?.id ||
      resume.version !== base.version ||
      !sameAnalysisInput(snapshot)
    )
      throw new Error(conflictMessage || 'Phiên bản CV đã thay đổi. Hãy mở lại CV và phân tích lại.');
  }
}

function executeAnalysis(kind, snapshot, persist) {
  const owner = persist ? snapshot.owner : null;
  let source = snapshot.source;
  if (!owner && snapshot.builder) source = { type: 'draft', cvData: structuredClone(cvData) };
  return analysisRequest(
    '/' + (kind === 'ats' ? 'audits' : 'jd-matches') + (owner ? '' : '/preview'),
    owner,
    { source, jd: snapshot.jd },
  );
}

function evidenceText(result) {
  if (result.components)
    return result.evidence.map((e) => [e.label + ' — ' + e.detail, ...e.examples].join('\n')).join('\n\n');
  return (
    [
      ...result.matched.map((i) => i.name + ' ✓\nJD: ' + i.job + '\nCV: ' + i.cv),
      ...result.missing.map((i) => i.name + ' — thiếu\nJD: ' + i.job),
    ].join('\n\n') || 'JD chưa có từ khóa trong bộ quy tắc.'
  );
}

let historyTicket = 0;
async function openAnalysisHistory() {
  const dialog = analysisEl('analysis-history');
  const list = analysisEl('analysis-history-list');
  const detail = analysisEl('analysis-history-detail');
  const status = analysisEl('analysis-history-status');
  const { owner } = analysisAccount();
  const ticket = ++historyTicket;
  const valid = () => ticket === historyTicket && dialog.open && owner === analysisAccount().owner;
  list.replaceChildren();
  detail.textContent = '';
  if (!dialog.open) dialog.showModal();
  if (!owner) {
    status.textContent = 'Đăng nhập để lưu và xem lịch sử phân tích của bạn.';
    return;
  }
  status.textContent = 'Đang tải lịch sử…';
  try {
    const { runs } = await analysisRequest('/analysis-runs', owner);
    if (!valid()) return;
    status.textContent = runs.length
      ? 'Các lần phân tích gần nhất (tối đa 30).'
      : 'Tài khoản chưa có lần phân tích nào.';
    let selection = 0;
    for (const row of runs) {
      const button = document.createElement('button');
      button.className = 'secondary-button';
      button.textContent = [
        row.kind.toUpperCase(),
        row.label,
        row.version && 'v' + row.version,
        row.score === null ? 'Chưa có điểm' : row.score + '/100',
        new Date(row.createdAt).toLocaleString('vi-VN'),
      ]
        .filter(Boolean)
        .join(' · ');
      button.onclick = async () => {
        const choice = ++selection;
        detail.textContent = 'Đang tải…';
        try {
          const { run } = await analysisRequest('/analysis-runs/' + row.id, owner);
          if (!valid() || choice !== selection) return;
          const source = run.input.source;
          detail.textContent = [
            run.result.ruleset,
            evidenceText(run.result),
            'CV đã phân tích',
            source.text ?? formatBuilderText(source.cvData),
            run.input.jd && 'JD đã phân tích\n' + run.input.jd,
          ]
            .filter(Boolean)
            .join('\n\n');
        } catch (error) {
          if (valid() && choice === selection) detail.textContent = error.message;
        }
      };
      list.append(button);
    }
  } catch (error) {
    if (valid()) status.textContent = error.message;
  }
}

function formatBuilderText(cv) {
  return [
    cv.name,
    cv.title,
    cv.email,
    cv.phone,
    cv.location,
    cv.website,
    cv.summary && 'Giới thiệu\n' + cv.summary,
    cv.experiences.length &&
      'Kinh nghiệm\n' +
        cv.experiences
          .map((e) => [e.role, e.company, e.period, ...e.bullets.map((s) => '- ' + s)].join('\n'))
          .join('\n'),
    cv.skills.length && 'Kỹ năng: ' + cv.skills.join(', '),
    Object.values(cv.education).filter(Boolean).join(' · '),
    cv.certs,
    cv.additionalInfo,
  ]
    .filter(Boolean)
    .join('\n');
}

function resetAnalysisWorkspace() {
  ++historyTicket;
  analysisEl('analysis-history').close();
  analysisEl('analysis-history-list').replaceChildren();
  analysisEl('analysis-history-detail').textContent = '';
  analysisEl('raw-cv-textarea').value = '';
  analysisEl('jd-source').value = 'builder';
  analysisEl('upload-status-text').textContent = 'Sẵn sàng nhập CV';
  importedName = '';
  ++importRevision;
  resetAudit();
  resetJd();
}
