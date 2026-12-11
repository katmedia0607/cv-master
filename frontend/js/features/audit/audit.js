let importRevision = 0;
let importedName = '';
async function handleFileUpload(event) {
  const file = event.target.files[0];
  event.target.value = '';
  return importCvFile(file);
}
async function importCvFile(file) {
  if (!file) return;
  const ticket = ++importRevision;
  const revision = workspaceRevision;
  const input = document.getElementById('raw-cv-textarea');
  const original = input.value;
  const status = document.getElementById('upload-status-text');
  status.textContent = 'Đang đọc ' + file.name + '…';
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Tệp vượt quá 5 MiB.');
    const ext = file.name.split('.').pop().toLowerCase();
    const response = await fetch('/api/v1/imports?name=cv.' + encodeURIComponent(ext), {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'Không đọc được tệp.');
    if (revision !== workspaceRevision || ticket !== importRevision || input.value !== original) return;
    input.value = data.text;
    importedName = file.name;
    auditBuilder = false;
    resetAudit();
    resetJd();
    status.textContent = 'Đã đọc ' + file.name + '. Kiểm tra văn bản trước khi phân tích.';
  } catch (error) {
    if (revision === workspaceRevision && ticket === importRevision)
      status.textContent = error.message || 'Không đọc được tệp. Vui lòng thử lại.';
  }
}

function loadFlawedSampleCV() {
  document.getElementById('raw-cv-textarea').value = `HỌ TÊN: LÊ VĂN MINH
VỊ TRÍ: Lập trình viên Web
MỤC TIÊU NGHỀ NGHIỆP:
Mong muốn tìm một môi trường làm việc chuyên nghiệp để học hỏi thêm kinh nghiệm và gắn bó lâu dài với công ty.

KINH NGHIỆM LÀM VIỆC:
1. Công ty Giải Pháp Số Việt (2023 - Nay)
- Phụ trách làm web bán hàng và tối ưu tốc độ tải trang cho công ty.
- Làm việc nhóm với các bạn tester để sửa bug trước khi đưa web lên mạng.
- Tham gia họp với khách hàng để lấy yêu cầu làm phần mềm.

KỸ NĂNG: HTML, CSS, JS, làm việc nhóm.`;

  importedName = '';
  auditBuilder = false;
  resetJd();
  ++importRevision;
  return runAiCvAudit();
}

let auditBuilder = false;
let auditTicket = 0;
let displayedAudit = null;
function renderAuditIssues() {
  const result = displayedAudit?.result;
  const container = analysisEl('audit-issues-list');
  container.replaceChildren();
  analysisEl('issues-count-badge').textContent = result
    ? result.issues.length + ' gợi ý cách viết'
    : 'Chưa phân tích';
  analysisEl('fix-all').disabled = !result?.issues.length;
  if (!result) return;
  for (const row of result.evidence) {
    const block = document.createElement('p');
    block.className = 'analysis-evidence';
    block.textContent = [row.label + ' — ' + row.detail, ...row.examples].join('\n');
    container.append(block);
  }
  result.issues.forEach((issue, index) => {
    const item = document.createElement('div');
    item.className = 'audit-issue analysis-evidence';
    const lines = document.createElement('p');
    lines.textContent = [issue.reason, 'Gốc: ' + issue.before, 'Đề xuất: ' + issue.after].join('\n');
    const apply = document.createElement('button');
    apply.className = 'secondary-button';
    apply.textContent = 'Áp dụng gợi ý';
    apply.onclick = () => applySingleFix(index);
    item.append(lines, apply);
    container.append(item);
  });
}

function renderAuditScore(result) {
  const score = result?.score ?? '—';
  analysisEl('audit-total-score').textContent = score;
  analysisEl('header-ats-badge').textContent = result ? score + '/100' : '—';
  analysisEl('toolbar-ats-text').textContent = 'ATS: ' + score;
  analysisEl('audit-rank-badge').textContent = result?.ruleset || 'Chưa phân tích';
  analysisEl('audit-subtext').textContent = result
    ? 'Điểm trung bình của bốn tiêu chí bên dưới.'
    : 'Chọn nguồn CV rồi phân tích.';
  for (const [id, key] of Object.entries({
    ats: 'structure',
    impact: 'impact',
    verbs: 'verbs',
    grammar: 'presentation',
  })) {
    const value = result?.components[key];
    analysisEl('metric-' + id).textContent = value === undefined ? '—' : value + '%';
    analysisEl('bar-' + id).style.width = (value ?? 0) + '%';
  }
}
function resetAudit() {
  ++auditTicket;
  displayedAudit = null;
  renderAuditScore(null);
  renderAuditIssues();
}
function analyzeCurrentBuilderCV() {
  ++importRevision;
  importedName = '';
  auditBuilder = true;
  resetJd();
  analysisEl('raw-cv-textarea').value = formatBuilderText(cvData);
  return runAiCvAudit();
}
async function runAiCvAudit(persist = true) {
  resetAudit();
  const ticket = auditTicket;
  const snapshot = analysisSnapshot(auditBuilder);
  if (auditBuilder) analysisEl('raw-cv-textarea').value = formatBuilderText(cvData);
  const status = analysisEl('upload-status-text');
  if (!analysisEl('raw-cv-textarea').value.trim()) {
    status.textContent = 'Nhập văn bản hoặc chọn Quét CV đang soạn.';
    return;
  }
  status.textContent = 'Đang phân tích…';
  try {
    const data = await executeAnalysis('ats', snapshot, persist);
    if (ticket !== auditTicket) return;
    if (!sameAnalysisInput(snapshot)) {
      status.textContent = 'CV đã thay đổi. Hãy phân tích lại.';
      return;
    }
    displayedAudit = { result: data.result, snapshot };
    renderAuditScore(data.result);
    renderAuditIssues();
    status.textContent = data.run ? 'Đã lưu kết quả vào lịch sử.' : 'Đã phân tích.';
  } catch (error) {
    if (ticket === auditTicket) status.textContent = error.message;
  }
}
async function applyAuditIssues(indices) {
  const run = displayedAudit;
  if (!run || !indices.length) return;
  try {
    await verifySuggestion(run.snapshot);
    if (displayedAudit !== run || !sameAnalysisInput(run.snapshot)) return;
    const items = indices.map((i) => run.result.issues[i]);
    if (run.snapshot.builder) {
      for (const item of items) {
        if (item.path[0] === 'summary') cvData.summary = item.after;
        else cvData.experiences[item.path[1]].bullets[item.path[3]] = item.after;
      }
      syncFormInputsFromData();
    } else {
      let value = run.snapshot.original;
      for (const item of items.sort((a, b) => b.offset - a.offset))
        value = value.slice(0, item.offset) + item.after + value.slice(item.offset + item.before.length);
      analysisEl('raw-cv-textarea').value = value;
    }
    resetJd();
    await runAiCvAudit(false);
  } catch (error) {
    showToast(error.message);
  }
}
function applySingleFix(index) {
  return applyAuditIssues([index]);
}
function fixAllDetectedErrors() {
  return applyAuditIssues(displayedAudit?.result.issues.map((_, i) => i) ?? []);
}
