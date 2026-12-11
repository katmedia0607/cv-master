    function initializeWorkspace() {
      initializeTheme();
      document.getElementById('design-controls').insertAdjacentHTML('beforeend', '<p class="design-note"><i class="fa-solid fa-lightbulb"></i> Một thiết kế tốt giúp kinh nghiệm tỏa sáng. Chọn kiểu chữ dễ đọc và giữ bảng màu nhất quán.</p>');
      document.querySelectorAll('.nav-tab').forEach(button => button.title = button.querySelector('span').textContent);
      document.querySelectorAll('#editor-content label').forEach(label => {
        if (label.htmlFor) return;
        const input = label.parentElement.querySelector('input:not([type=file]), textarea');
        if (input?.id) label.htmlFor = input.id;
      });
      document.querySelectorAll('button:not([type])').forEach(button => button.type = 'button');
      document.querySelectorAll('#experience-editor-list input').forEach(input => input.setAttribute('aria-label', input.placeholder));
      document.querySelector('.tpl-filter-btn').setAttribute('aria-pressed', 'true');
      previewObserver = new ResizeObserver(() => requestAnimationFrame(fitPreview));
      previewObserver.observe(document.getElementById('preview-canvas'));
      previewObserver.observe(document.getElementById('a4-cv-sheet'));
      window.addEventListener('resize', fitPreview);
      window.addEventListener('pagehide', saveDraft);
      document.addEventListener('keydown', event => {
        if ((event.metaKey || event.ctrlKey) && /^[1-4]$/.test(event.key) &&
            !document.body.classList.contains('account-page-open') && !document.querySelector('dialog[open]')) {
          event.preventDefault();
          switchTab(['builder', 'templates', 'fixer', 'jd'][Number(event.key) - 1]);
        }
      });
      document.querySelectorAll('i.fa-solid, i.fa-regular').forEach(icon => icon.setAttribute('aria-hidden', 'true'));
      document.querySelectorAll('.editor-tabs button').forEach(button => button.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const next = button.id.endsWith('content') ? 'design' : 'content';
          setEditorTab(next);
          document.getElementById('editor-tab-' + next).focus();
        }
      }));
      syncPreviewDocumentName();
      fitPreview();
    }

    window.addEventListener('DOMContentLoaded', () => {
      restoreDraft();
      syncFormInputsFromData();
      renderTemplatesGallery();
      renderHomeFeaturedTemplates();
      resetAnalysisWorkspace();
      initializeWorkspace();
      initializeSavedResumes();
      initializeAccount();
    });
