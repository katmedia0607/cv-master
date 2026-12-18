    // =========================================================================
    // 10. TAB NAVIGATION & TOAST HELPER
    // =========================================================================
    function switchTab(tabName) {
      if (!['home', 'builder', 'templates', 'fixer', 'jd'].includes(tabName)) return;
      dismissAccountPage();
      const changedView = document.body.dataset.view !== tabName;
      if (changedView && document.body.dataset.view === 'builder') document.dispatchEvent(new Event('builder-left'));
      const pages = {
        home: ['Trang chủ', 'Trang chủ', 'Chào mừng bạn đến với CV Master.'],
        builder: ['Trình tạo CV', 'Hồ sơ của tôi', 'Kể câu chuyện của bạn. Tạo dấu ấn riêng.'],
        templates: ['Thư viện mẫu', 'Thư viện thiết kế', 'Một khởi đầu đẹp cho hành trình mới.'],
        fixer: ['Kiểm tra ATS', 'Nâng tầm hồ sơ', 'Nhìn lại từng chi tiết. Tự tin với bước tiếp theo.'],
        jd: ['So khớp công việc', 'Tìm điểm kết nối', 'Đưa kinh nghiệm của bạn đến gần cơ hội phù hợp.']
      };
      ['home', 'builder', 'templates', 'fixer', 'jd'].forEach(t => {
        document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tabName);
        const button = document.getElementById(`tab-${t}`);
        button.classList.toggle('is-active', t === tabName);
        if (t === tabName) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      });
      document.body.dataset.view = tabName;
      if (changedView) window.scrollTo({ top: 0, behavior: 'instant' });
      document.getElementById('page-breadcrumb').textContent = pages[tabName][0];
      document.getElementById('page-title').innerHTML = pages[tabName][1] + '<span class="title-dot">.</span>';
      document.getElementById('page-description').textContent = pages[tabName][2];
      if (tabName === 'templates') renderTemplatesGallery();
      if (tabName === 'fixer') renderAuditIssues();
      if (tabName === 'jd' && displayedJd && !sameAnalysisInput(displayedJd.snapshot)) resetJd();
      if (tabName === 'builder') requestAnimationFrame(fitPreview);
    }

    function showToast(message) {
      const existing = document.getElementById('app-toast');
      if (existing) existing.remove();
      const toast = document.createElement('div');
      toast.id = 'app-toast';
      toast.className = 'fixed bottom-6 left-6 z-50 bg-[#0F172A] text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 text-xs font-semibold flex items-center gap-2.5 transition-all';
      toast.innerHTML = '<i class="fa-solid fa-circle-check text-emerald-400 text-sm" aria-hidden="true"></i><span></span>';
      toast.lastElementChild.textContent = message;
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 3200);
    }
