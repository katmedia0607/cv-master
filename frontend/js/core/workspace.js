    // Workspace UI: container-aware paper, local draft, accessible controls.
    let previewObserver;
    let previewZoomMode = 'fit-width';
    let previewZoomPercent = 100;
    function setEditorTab(tab) {
      document.getElementById('editor-content').classList.toggle('hidden', tab !== 'content');
      document.getElementById('design-controls').classList.toggle('hidden', tab !== 'design');
      ['content', 'design'].forEach(name => {
        const button = document.getElementById('editor-tab-' + name);
        button.classList.toggle('is-active', name === tab);
        button.setAttribute('aria-selected', String(name === tab));
      });
    }
    function setMobileView(view) {
      document.body.dataset.mobileView = view;
      document.querySelectorAll('[data-mobile-view]').forEach(button => {
        if (button.tagName === 'BUTTON') {
          const active = button.dataset.mobileView === view;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        }
      });
      requestAnimationFrame(fitPreview);
    }
    function fitPreview() {
      const canvas = document.getElementById('preview-canvas');
      const sheet = document.getElementById('a4-cv-sheet');
      const wrapper = document.getElementById('a4-Wrapper');
      if (!canvas || !sheet || !wrapper || !canvas.clientWidth || !sheet.offsetWidth) return;
      const style = getComputedStyle(canvas);
      const availableWidth = canvas.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (availableWidth <= 0) return;
      const scale = previewZoomMode === 'fit-width'
        ? Math.min(1, availableWidth / sheet.offsetWidth)
        : previewZoomPercent / 100;
      sheet.style.setProperty('--preview-scale', scale);
      wrapper.style.width = sheet.offsetWidth * scale + 'px';
      wrapper.style.height = sheet.offsetHeight * scale + 'px';
      syncPreviewZoomControls(scale);
    }
    function setPreviewZoom(value) {
      if (value === 'fit') {
        resetPreviewZoom();
        return;
      }
      const percent = Number.parseFloat(value);
      if (!Number.isFinite(percent)) return;
      previewZoomMode = 'manual';
      previewZoomPercent = Math.round(Math.min(200, Math.max(10, percent)));
      fitPreview();
    }
    function stepPreviewZoom(amount) {
      const sheet = document.getElementById('a4-cv-sheet');
      const scale = Number.parseFloat(sheet?.style.getPropertyValue('--preview-scale')) || 1;
      setPreviewZoom(Math.round(scale * 100) + amount);
    }
    function resetPreviewZoom() {
      previewZoomMode = 'fit-width';
      fitPreview();
    }
    function syncPreviewZoomControls(scale) {
      const percent = Math.round(scale * 100);
      const slider = document.getElementById('preview-zoom-slider');
      const select = document.getElementById('preview-zoom-select');
      const isAutomatic = previewZoomMode === 'fit-width';
      slider.value = percent;
      slider.setAttribute('aria-valuetext', percent + ' phần trăm' + (isAutomatic ? ', vừa chiều rộng' : ''));
      select.querySelector('option[value="fit"]').textContent = isAutomatic
        ? percent + '% · Tự động' : 'Vừa chiều rộng';
      let custom = document.getElementById('preview-zoom-custom');
      const hasPreset = [...select.options].some(option => option.id !== 'preview-zoom-custom' && option.value === String(percent));
      if (!isAutomatic && !hasPreset) {
        if (!custom) {
          custom = document.createElement('option');
          custom.id = 'preview-zoom-custom';
          select.appendChild(custom);
        }
        custom.value = percent;
        custom.textContent = percent + '%';
      } else if (custom) {
        custom.remove();
      }
      select.value = isAutomatic ? 'fit' : String(percent);
      document.getElementById('preview-zoom').textContent = percent + '%';
      document.getElementById('preview-zoom-out').disabled = percent <= 10;
      document.getElementById('preview-zoom-in').disabled = percent >= 200;
      document.querySelector('.fit-button').classList.toggle('is-active', isAutomatic);
    }
    function syncPreviewDocumentName() {
      const words = cvData.name.trim().split(/\s+/).filter(Boolean);
      const filename = words.join('_').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
      document.getElementById('preview-document-name').textContent = 'CV_' + (filename || 'cua_ban');
    }
    function exportCvPdf() {
      switchTab('builder');
      requestAnimationFrame(() => window.print());
    }
    function showHelp() {
      document.getElementById('workspace-help').showModal();
    }
