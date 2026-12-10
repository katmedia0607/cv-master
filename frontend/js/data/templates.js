    // =========================================================================
    // 2. 50-TEMPLATE ENGINE DEFINITIONS
    // =========================================================================
    const LAYOUT_CYCLE = ['ats-classic', 'sidebar-left', 'sidebar-right', 'executive-split', 'modern-timeline', 'creative-banner'];
    const FONT_CYCLE = ['font-sans', 'font-display', 'font-serif', 'font-mono'];
    const COLOR_PALETTES = [
      { primary: '#0f172a', accent: '#3b82f6' },
      { primary: '#1e1b4b', accent: '#6366f1' },
      { primary: '#064e3b', accent: '#10b981' },
      { primary: '#881337', accent: '#e11d48' },
      { primary: '#0c4a6e', accent: '#0284c7' },
      { primary: '#4c1d95', accent: '#7c3aed' },
      { primary: '#1c1917', accent: '#d97706' },
      { primary: '#134e4a', accent: '#0d9488' },
      { primary: '#31102f', accent: '#d946ef' },
      { primary: '#111827', accent: '#2563eb' }
    ];

    const TEMPLATE_DEFINITIONS = [
      // Công nghệ thông tin (10)
      { name: 'Tech Classic', cat: 'Công nghệ thông tin', badge: 'Cổ điển' },
      { name: 'Silicon Valley Standard', cat: 'Công nghệ thông tin', badge: 'BigTech' },
      { name: 'Full-Stack Minimal', cat: 'Công nghệ thông tin', badge: 'Tối giản' },
      { name: 'DevOps Terminal Grid', cat: 'Công nghệ thông tin', badge: 'Cloud/SRE' },
      { name: 'Cloud Architect Clean', cat: 'Công nghệ thông tin', badge: 'System' },
      { name: 'AI Engineer Matrix', cat: 'Công nghệ thông tin', badge: 'AI/ML' },
      { name: 'CyberSecurity Shield', cat: 'Công nghệ thông tin', badge: 'SecOps' },
      { name: 'Data Scientist Quant', cat: 'Công nghệ thông tin', badge: 'Data' },
      { name: 'Mobile Dev Swiss', cat: 'Công nghệ thông tin', badge: 'iOS/Android' },
      { name: 'Product Manager Agile', cat: 'Công nghệ thông tin', badge: 'PM/PO' },
      // Marketing & Sales (10)
      { name: 'Growth Hacker Impact', cat: 'Marketing & Sales', badge: 'Top ROI' },
      { name: 'Brand Manager Luxe', cat: 'Marketing & Sales', badge: 'Branding' },
      { name: 'Digital Performance Pro', cat: 'Marketing & Sales', badge: 'Ads/ROAS' },
      { name: 'Sales Director Closer', cat: 'Marketing & Sales', badge: 'B2B Sales' },
      { name: 'E-Commerce Strategist', cat: 'Marketing & Sales', badge: 'Retail' },
      { name: 'PR & Communications', cat: 'Marketing & Sales', badge: 'Media' },
      { name: 'Social Media Viral', cat: 'Marketing & Sales', badge: 'Creative' },
      { name: 'Key Account Executive', cat: 'Marketing & Sales', badge: 'KAM' },
      { name: 'SEO & Content Lead', cat: 'Marketing & Sales', badge: 'Inbound' },
      { name: 'Trade Marketing Bold', cat: 'Marketing & Sales', badge: 'FMCG' },
      // Executive / Quản lý (8)
      { name: 'Harvard Executive Classic', cat: 'Executive / Quản lý', badge: 'C-Level' },
      { name: 'CEO & Board Director', cat: 'Executive / Quản lý', badge: 'VIP' },
      { name: 'VP of Operations', cat: 'Executive / Quản lý', badge: 'COO' },
      { name: 'Country Manager Elite', cat: 'Executive / Quản lý', badge: 'MNCs' },
      { name: 'Head of Engineering', cat: 'Executive / Quản lý', badge: 'VP Eng' },
      { name: 'Chief Marketing Officer', cat: 'Executive / Quản lý', badge: 'CMO' },
      { name: 'HR Director PeopleFirst', cat: 'Executive / Quản lý', badge: 'CHRO' },
      { name: 'Supply Chain Director', cat: 'Executive / Quản lý', badge: 'Logistics' },
      // Tài chính & Ngân hàng (8)
      { name: 'Wall Street Investment', cat: 'Tài chính & Ngân hàng', badge: 'IB/PE' },
      { name: 'Big4 Audit & Advisory', cat: 'Tài chính & Ngân hàng', badge: 'Big4' },
      { name: 'CFA Financial Analyst', cat: 'Tài chính & Ngân hàng', badge: 'FP&A' },
      { name: 'Chief Accountant Pro', cat: 'Tài chính & Ngân hàng', badge: 'Kế toán' },
      { name: 'Commercial Banker', cat: 'Tài chính & Ngân hàng', badge: 'Banking' },
      { name: 'Risk & Compliance Officer', cat: 'Tài chính & Ngân hàng', badge: 'Risk' },
      { name: 'FinTech Quant Analyst', cat: 'Tài chính & Ngân hàng', badge: 'FinTech' },
      { name: 'M&A Deal Maker', cat: 'Tài chính & Ngân hàng', badge: 'M&A' },
      // Creative & Design (7)
      { name: 'UI/UX Product Studio', cat: 'Creative & Design', badge: 'Product' },
      { name: 'Art Director AvantGarde', cat: 'Creative & Design', badge: 'Art' },
      { name: 'Graphic Designer Grid', cat: 'Creative & Design', badge: 'Visual' },
      { name: 'Architect & Interior', cat: 'Creative & Design', badge: 'Kiến trúc' },
      { name: 'Video Producer & Motion', cat: 'Creative & Design', badge: 'Motion' },
      { name: 'Fashion & Luxury Brand', cat: 'Creative & Design', badge: 'Editorial' },
      { name: 'Copywriter Storyteller', cat: 'Creative & Design', badge: 'Creative' },
      // Fresher / Sinh viên (7)
      { name: 'Management Trainee (MT)', cat: 'Fresher / Sinh viên', badge: 'MT FastTrack' },
      { name: 'Fresher IT Bootcamp', cat: 'Fresher / Sinh viên', badge: 'Junior IT' },
      { name: 'Campus Scholar GPA+', cat: 'Fresher / Sinh viên', badge: 'Học bổng' },
      { name: 'Business Analyst Intern', cat: 'Fresher / Sinh viên', badge: 'BA Intern' },
      { name: 'Marketing Trainee Dynamic', cat: 'Fresher / Sinh viên', badge: 'Trainee' },
      { name: 'Finance Graduate Pro', cat: 'Fresher / Sinh viên', badge: 'New Grad' },
      { name: 'Global Exchange Student', cat: 'Fresher / Sinh viên', badge: 'Bilingual' }
    ];

    const TEMPLATES_50 = TEMPLATE_DEFINITIONS.map((item, idx) => {
      const id = idx + 1;
      const palette = COLOR_PALETTES[idx % COLOR_PALETTES.length];
      const layout = LAYOUT_CYCLE[idx % LAYOUT_CYCLE.length];
      const fontClass = FONT_CYCLE[idx % FONT_CYCLE.length];
      return {
        id,
        code: String(id).padStart(2, '0'),
        name: item.name,
        category: item.cat,
        badge: item.badge,
        layout,
        primaryColor: palette.primary,
        accentColor: palette.accent,
        fontClass
      };
    });
