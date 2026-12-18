const DRAFT_KEY = 'cv-master-workspace-v1';
const unsavedDrafts = new Map();
let activeDraftKey = DRAFT_KEY;
let workspaceRevision = 0;
let draftTimer;

function scheduleDraftSave() {
  document.dispatchEvent(new Event('cv-rendered'));
  clearTimeout(draftTimer);
  syncPreviewDocumentName();
  document.getElementById('save-status').innerHTML = '<i class="fa-solid fa-ellipsis" aria-hidden="true"></i> Đang lưu nháp trên máy…';
  draftTimer = setTimeout(saveDraft, 500);
  window.queueResumeAutosave();
}

function workspaceSnapshot() {
  return { version: 1, cvData, activeStyle, currentLang, customAvatarUrl };
}

function saveDraft() {
  clearTimeout(draftTimer);
  window.rememberResumeInTab();
  try {
    localStorage.setItem(activeDraftKey, JSON.stringify(workspaceSnapshot()));
    unsavedDrafts.delete(activeDraftKey);
    document.getElementById('save-status').innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i> Đã lưu nháp trên máy';
  } catch {
    unsavedDrafts.set(activeDraftKey, structuredClone(workspaceSnapshot()));
    document.getElementById('save-status').innerHTML = '<i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> Chưa lưu nháp trên máy';
  }
}

function readWorkspaceDraft(key) {
  if (unsavedDrafts.has(key)) return structuredClone(unsavedDrafts.get(key));
  try {
    const draft = JSON.parse(localStorage.getItem(key));
    if (draft?.version !== 1 || !draft.cvData?.education ||
        !Array.isArray(draft.cvData.experiences) || !Array.isArray(draft.cvData.skills) ||
        typeof draft.cvData.name !== 'string' || !draft.activeStyle) return null;
    return draft;
  } catch {
    return null;
  }
}

function applyWorkspaceDraft(draft) {
  cvData = draft?.cvData ?? structuredClone(ROLE_PRESETS.fullstack);
  activeStyle = draft?.activeStyle ?? { ...DEFAULT_CV_STYLE };
  currentLang = draft?.currentLang === 'en' ? 'en' : 'vi';
  document.getElementById('lang-btn-label').textContent = currentLang === 'vi' ? 'Dịch sang EN' : 'Dịch sang VI';
  customAvatarUrl = draft?.customAvatarUrl ?? '';
}

function restoreDraft() {
  applyWorkspaceDraft(readWorkspaceDraft(activeDraftKey));
}

function replaceWorkspaceWithSavedResume(draft) {
  workspaceRevision += 1;
  document.dispatchEvent(new Event('workspace-replaced'));
  applyWorkspaceDraft(draft);
  document.querySelector('#view-builder input[type="file"]').value = '';
  syncFormInputsFromData();
  renderTemplatesGallery();
  resetAnalysisWorkspace();
  syncPreviewDocumentName();
  saveDraft();
}

function transitionWorkspaceAccount(user) {
  const nextKey = user ? DRAFT_KEY + ':account:' + user.id : DRAFT_KEY;
  if (nextKey === activeDraftKey) return;

  saveDraft();
  activeDraftKey = nextKey;
  const jdInput = document.getElementById('jd-input-text');
  jdInput.value = jdInput.defaultValue;
  workspaceRevision += 1;
  document.dispatchEvent(new Event('workspace-replaced'));
  document.querySelector('#view-builder input[type="file"]').value = '';
  document.getElementById('app-toast')?.remove();

  restoreDraft();
  syncFormInputsFromData();
  renderTemplatesGallery();
  resetAnalysisWorkspace();
}

function hasGuestWorkspaceDraft() {
  return Boolean(readWorkspaceDraft(DRAFT_KEY));
}

function importGuestWorkspaceDraft() {
  const guestDraft = readWorkspaceDraft(DRAFT_KEY);
  if (activeDraftKey === DRAFT_KEY || !guestDraft) return false;
  if (!window.confirm('Dùng bản nháp khách cho tài khoản này? Bản nháp hiện tại của tài khoản sẽ được thay thế.')) return false;

  try {
    localStorage.setItem(activeDraftKey, JSON.stringify(guestDraft));
    clearTimeout(draftTimer);
    unsavedDrafts.delete(activeDraftKey);
  } catch {
    showToast('Không lưu được bản nháp. Hãy kiểm tra dung lượng lưu trữ của trình duyệt.');
    return false;
  }
  workspaceRevision += 1;
  document.dispatchEvent(new Event('workspace-replaced'));
  applyWorkspaceDraft(guestDraft);
  clearSavedResumeSelection();
  syncFormInputsFromData();
  renderTemplatesGallery();
  resetAnalysisWorkspace();
  switchTab('builder');
  showToast('Đã dùng bản nháp khách cho tài khoản này.');
  return true;
}
