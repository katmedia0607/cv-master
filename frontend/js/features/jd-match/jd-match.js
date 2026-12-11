function loadSampleJD(type) {
  const textarea = document.getElementById('jd-input-text');
  if (type === 'frontend') {
    textarea.value = `Yêu cầu Senior Full-Stack / Frontend Engineer:
- Thành thạo React.js, Next.js, TypeScript, Node.js và GraphQL.
- Kinh nghiệm làm việc với Docker, Kubernetes, AWS Cloud và CI/CD.
- Có khả năng thiết kế System Design, Microservices và Performance Optimization.`;
  } else if (type === 'marketing') {
    textarea.value = `Yêu cầu Growth Marketing Manager:
- Kinh nghiệm quản lý Performance Marketing (Meta Ads, Google Ads, TikTok).
- Thành thạo Google Analytics 4, CRM HubSpot, Marketing Automation, CRO và A/B Testing.
- Kỹ năng lập kế hoạch ngân sách ROAS, Retention Rate và Brand Positioning.`;
  } else {
    textarea.value = `Yêu cầu Senior Financial Analyst (FP&A):
- Thành thạo Financial Modeling (DCF, LBO), FP&A & Budgeting, Power BI và SQL.
- Nắm vững chuẩn mực kế toán IFRS & VAS Standards, M&A Due Diligence, Risk Management và SAP S/4HANA.`;
  }
  analyzeJdMatch();
}

let jdTicket = 0;
let displayedJd = null;
function resetJd() {
  ++jdTicket;
  displayedJd = null;
  analysisEl('jd-match-percent').textContent = '—';
  analysisEl('jd-match-bar').style.width = '0%';
  analysisEl('jd-matched-keywords').replaceChildren();
  analysisEl('jd-missing-keywords').replaceChildren();
  analysisEl('jd-add-all').disabled = true;
  analysisEl('jd-status').textContent = 'Chọn nguồn CV và phân tích JD.';
}

async function analyzeJdMatch(persist = true) {
  resetJd();
  const ticket = jdTicket;
  const snapshot = analysisSnapshot(
    analysisEl('jd-source').value === 'builder',
    analysisEl('jd-input-text').value,
  );
  const status = analysisEl('jd-status');
  if (!snapshot.jd.trim()) {
    status.textContent = 'Hãy nhập mô tả công việc.';
    return;
  }
  if (!snapshot.builder && !snapshot.original.trim()) {
    status.textContent = 'Hãy nhập CV ở màn hình Kiểm tra ATS.';
    return;
  }
  status.textContent = 'Đang so khớp…';
  try {
    const { result, run } = await executeAnalysis('jd', snapshot, persist);
    if (ticket !== jdTicket) return;
    if (!sameAnalysisInput(snapshot)) {
      status.textContent = 'Nguồn đã thay đổi. Hãy phân tích lại.';
      return;
    }
    displayedJd = { result, snapshot };
    analysisEl('jd-match-percent').textContent = result.score === null ? '—' : result.score + '%';
    analysisEl('jd-match-bar').style.width = (result.score ?? 0) + '%';
    status.textContent =
      (result.score === null
        ? 'JD chưa có kỹ năng trong từ điển.'
        : result.matched.length +
          '/' +
          (result.matched.length + result.missing.length) +
          ' kỹ năng trong JD có bằng chứng trên CV.') + (run ? ' Đã lưu lịch sử.' : '');
    for (const item of result.matched) {
      const p = document.createElement('p');
      p.className = 'analysis-evidence';
      p.textContent = item.name + ' ✓\nCV: ' + item.cv + '\nJD: ' + item.job;
      analysisEl('jd-matched-keywords').append(p);
    }
    for (const item of result.missing) {
      const button = document.createElement('button');
      button.className = 'secondary-button';
      button.textContent = '+ ' + item.name;
      button.onclick = () => applyKeywords([item.name]);
      const evidence = document.createElement('p');
      evidence.className = 'analysis-evidence';
      evidence.textContent = 'JD: ' + item.job;
      evidence.prepend(button);
      analysisEl('jd-missing-keywords').append(evidence);
    }
    analysisEl('jd-add-all').disabled = !result.missing.length;
  } catch (error) {
    if (jdTicket === ticket) status.textContent = error.message;
  }
}
async function applyKeywords(names) {
  const run = displayedJd;
  if (!run || !names.length) return;
  try {
    await verifySuggestion(run.snapshot);
    if (displayedJd !== run || !sameAnalysisInput(run.snapshot)) return;
    if (run.snapshot.builder) {
      cvData.skills.push(...names.filter((name) => !cvData.skills.includes(name)));
      syncFormInputsFromData();
    } else {
      analysisEl('raw-cv-textarea').value += '\nKỹ năng: ' + names.join(', ');
      auditBuilder = false;
    }
    resetAudit();
    await analyzeJdMatch(false);
  } catch (error) {
    showToast(error.message);
  }
}
function addAllMissingKeywordsToCv() {
  return applyKeywords(displayedJd?.result.missing.map((i) => i.name) ?? []);
}
