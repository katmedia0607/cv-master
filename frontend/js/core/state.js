
    // =========================================================================
    // 1. ROLE PRESETS & EDITABLE CV DATA
    // =========================================================================
    let currentLang = 'vi';
    let customAvatarUrl = '';

    const DEFAULT_CV_STYLE = {
      templateId: 1,
      templateName: 'Tech Classic',
      layout: 'ats-classic', // 'ats-classic' | 'sidebar-left' | 'sidebar-right' | 'executive-split' | 'modern-timeline' | 'creative-banner'
      color: '#0f172a',
      accent: '#4f46e5',
      fontClass: 'font-sans'
    };

    let activeStyle = { ...DEFAULT_CV_STYLE };
    let cvData = structuredClone(ROLE_PRESETS.fullstack);

    function escapeHtml(text) {
      const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return String(text).replace(/[&<>"']/g, character => entities[character]);
    }
