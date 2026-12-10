
    // Resolve the saved theme before styles paint to avoid a bright flash.
    const CV_THEME_KEY = 'cv-master-theme-v1';
    (() => {
      const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      let theme = systemTheme;
      try {
        const saved = localStorage.getItem(CV_THEME_KEY);
        if (saved === 'light' || saved === 'dark') theme = saved;
      } catch { /* Theme switching remains available when storage is restricted. */ }
      document.documentElement.dataset.theme = theme;
      document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#14141b' : '#f8f9fb';
    })();
