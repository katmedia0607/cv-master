// The main A4 surface can display a translation without replacing the editable draft.
const translationPreview = (() => {
  const $ = id => document.getElementById(id);
  const controls = $('translation-switch');
  const original = $('translation-original');
  const translated = $('translation-result');
  let state;

  function display(useTranslation) {
    if (!state) return;
    const useCopy = useTranslation && Boolean(state.copy);
    original.setAttribute('aria-pressed', String(!useCopy));
    translated.setAttribute('aria-pressed', String(useCopy));
    renderPreviewDocument(useCopy ? state.copy : workspaceSnapshot());
  }

  function update(s, copy) {
    const initial = !state;
    state = { source: s.original, copy };
    translated.textContent = 'Bản dịch · ' + s.targetLang.toUpperCase();
    translated.disabled = !copy;
    controls.hidden = false;
    display(true);
    if (initial) {
      $('preview-canvas').scrollTo(0, 0);
      $('view-builder').scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }

  function reset() {
    if (!state) return;
    state = null;
    controls.hidden = true;
    renderPreviewDocument(workspaceSnapshot());
  }

  original.addEventListener('click', () => display(false));
  translated.addEventListener('click', () => display(true));
  document.addEventListener('cv-rendered', () => {
    if (!state) return;
    if (state.source !== JSON.stringify(workspaceSnapshot())) reset();
    else if (translated.getAttribute('aria-pressed') === 'true') display(true);
  });
  document.addEventListener('workspace-replaced', reset);
  document.addEventListener('builder-left', reset);
  return { update, reset };
})();
