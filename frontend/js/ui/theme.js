    function applyTheme(theme, persist = false) {
      const isDark = theme === 'dark';
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
      const button = document.getElementById('theme-toggle');
      const label = isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
      button.setAttribute('aria-pressed', String(isDark));
      button.setAttribute('aria-label', label);
      button.title = label;
      document.getElementById('account-theme').setAttribute('aria-checked', String(isDark));
      document.querySelector('meta[name="theme-color"]').content = isDark ? '#14141b' : '#f8f9fb';
      if (persist) {
        try { localStorage.setItem(CV_THEME_KEY, isDark ? 'dark' : 'light'); } catch { /* Keep the chosen theme for this session. */ }
        document.getElementById('theme-status').textContent = isDark ? 'Đã bật giao diện tối' : 'Đã bật giao diện sáng';
      }
    }
    function toggleTheme() {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
    }
    function initializeTheme() {
      applyTheme(document.documentElement.dataset.theme);
      const systemPreference = window.matchMedia('(prefers-color-scheme: dark)');
      systemPreference.addEventListener('change', event => {
        let saved;
        try { saved = localStorage.getItem(CV_THEME_KEY); } catch { /* Follow the system when there is no saved preference. */ }
        if (saved !== 'light' && saved !== 'dark') applyTheme(event.matches ? 'dark' : 'light');
      });
      window.addEventListener('storage', event => {
        if (event.key !== CV_THEME_KEY && event.key !== null) return;
        const theme = event.newValue === 'light' || event.newValue === 'dark'
          ? event.newValue : (systemPreference.matches ? 'dark' : 'light');
        applyTheme(theme);
      });
    }
