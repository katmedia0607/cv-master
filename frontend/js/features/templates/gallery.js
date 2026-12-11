    // =========================================================================
    // 5. 50-TEMPLATE GALLERY RENDERER
    // =========================================================================
    let currentTemplateFilter = 'all';

    function renderTemplatesGallery(filterCat = currentTemplateFilter) {
      currentTemplateFilter = filterCat;
      const grid = document.getElementById('templates-50-grid');
      const filtered = filterCat === 'all'
        ? TEMPLATES_50
        : TEMPLATES_50.filter(t => filterCat === 'favorites' ? favoriteAccount?.ids.has(t.id) : t.category === filterCat);
      if (filterCat === 'favorites' && !filtered.length) {
        grid.innerHTML = '<div class="favorite-empty" role="status">' + favoriteEmptyMessage() + '</div>';
        return;
      }

      grid.innerHTML = filtered.map(t => {
        const isCurrent = t.id === activeStyle.templateId;
        return `
          <div class="template-card group cursor-pointer rounded-2xl bg-white border-2 ${isCurrent ? 'border-indigo-600 ring-4 ring-indigo-500/20' : 'border-slate-200 hover:border-indigo-400'} overflow-hidden shadow-sm hover:shadow-xl transition-all flex flex-col justify-between">
            <div class="p-3 bg-slate-100 relative">
              <div class="aspect-[1/1.32] rounded-xl bg-white shadow-sm overflow-hidden border border-slate-200 flex flex-col">
                ${renderMiniTemplateGraphic(t)}
              </div>
              <span class="absolute top-5 left-5 px-2 py-0.5 rounded text-[10px] font-extrabold bg-slate-900/85 text-white">#${t.code}</span>
              <span class="template-preview-badge absolute bottom-5 right-5 px-2 py-0.5 rounded text-[10px] font-bold text-white shadow" style="background:${t.accentColor}">${t.badge}</span>
            </div>
            <button type="button" class="template-select-overlay" onclick="selectTemplateById(${t.id})" aria-label="Chọn mẫu ${t.name}"></button>
            ${favoriteButton(t)}
            <div class="p-3.5">
              <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${t.category}</div>
              <h4 class="text-xs font-extrabold text-slate-900 mt-0.5 group-hover:text-indigo-600 transition truncate">${t.name}</h4>
              <div class="mt-2.5 flex items-center justify-between">
                <div class="flex items-center gap-1.5">
                  <span class="w-3 h-3 rounded-full" style="background:${t.primaryColor}"></span>
                  <span class="w-3 h-3 rounded-full" style="background:${t.accentColor}"></span>
                  <span class="text-[10px] text-slate-500">${t.layout}</span>
                </div>
                <span class="text-[11px] font-bold ${isCurrent ? 'text-emerald-600' : 'text-indigo-600'}">
                  ${isCurrent ? '✓ Đang dùng' : 'Chọn mẫu →'}
                </span>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderMiniTemplateGraphic(t) {
      if (t.layout === 'sidebar-left') {
        return `
          <div class="grid grid-cols-12 h-full">
            <div class="col-span-4 p-2 space-y-1.5" style="background:${t.primaryColor}">
              <div class="w-5 h-5 rounded bg-white/30"></div>
              <div class="h-1.5 w-full bg-white/40 rounded"></div>
              <div class="h-1 w-2/3 bg-white/25 rounded"></div>
              <div class="pt-2 space-y-1">
                <div class="h-1 w-full bg-white/20 rounded"></div>
                <div class="h-1 w-4/5 bg-white/20 rounded"></div>
              </div>
            </div>
            <div class="col-span-8 p-2.5 space-y-2">
              <div class="h-1.5 w-1/2 rounded" style="background:${t.accentColor}"></div>
              <div class="space-y-1">
                <div class="h-1 w-full bg-slate-200 rounded"></div>
                <div class="h-1 w-5/6 bg-slate-200 rounded"></div>
              </div>
              <div class="h-1.5 w-2/5 rounded mt-2" style="background:${t.accentColor}"></div>
              <div class="space-y-1">
                <div class="h-1 w-full bg-slate-200 rounded"></div>
                <div class="h-1 w-4/5 bg-slate-200 rounded"></div>
                <div class="h-1 w-full bg-slate-200 rounded"></div>
              </div>
            </div>
          </div>
        `;
      }
      if (t.layout === 'sidebar-right' || t.layout === 'creative-banner') {
        return `
          <div class="flex flex-col h-full">
            <div class="p-2.5" style="background: linear-gradient(135deg, ${t.primaryColor}, ${t.accentColor})">
              <div class="h-2 w-1/2 bg-white rounded"></div>
              <div class="h-1 w-1/3 bg-white/60 rounded mt-1"></div>
            </div>
            <div class="grid grid-cols-12 flex-1 p-2 gap-1.5">
              <div class="col-span-8 space-y-1.5">
                <div class="h-1.5 w-1/2 rounded" style="background:${t.primaryColor}"></div>
                <div class="h-1 w-full bg-slate-200 rounded"></div>
                <div class="h-1 w-5/6 bg-slate-200 rounded"></div>
                <div class="h-1 w-full bg-slate-200 rounded"></div>
              </div>
              <div class="col-span-4 bg-slate-100 rounded p-1.5 space-y-1">
                <div class="h-1 w-full bg-slate-300 rounded"></div>
                <div class="h-1 w-3/4 bg-slate-300 rounded"></div>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div class="p-3 space-y-2 h-full flex flex-col justify-between">
          <div>
            <div class="border-b-2 pb-1.5" style="border-color:${t.primaryColor}">
              <div class="h-2.5 w-2/3 rounded" style="background:${t.primaryColor}"></div>
              <div class="h-1.5 w-1/3 rounded mt-1" style="background:${t.accentColor}"></div>
            </div>
            <div class="mt-2 space-y-1">
              <div class="h-1.5 w-1/3 rounded" style="background:${t.primaryColor}"></div>
              <div class="h-1 w-full bg-slate-200 rounded"></div>
              <div class="h-1 w-11/12 bg-slate-200 rounded"></div>
            </div>
            <div class="mt-2.5 space-y-1">
              <div class="h-1.5 w-2/5 rounded" style="background:${t.primaryColor}"></div>
              <div class="h-1 w-full bg-slate-200 rounded"></div>
              <div class="h-1 w-4/5 bg-slate-200 rounded"></div>
              <div class="h-1 w-full bg-slate-200 rounded"></div>
            </div>
          </div>
          <div class="flex gap-1 pt-1">
            <span class="h-2 w-6 rounded" style="background:${t.accentColor}40"></span>
            <span class="h-2 w-8 rounded" style="background:${t.accentColor}40"></span>
            <span class="h-2 w-6 rounded" style="background:${t.accentColor}40"></span>
          </div>
        </div>
      `;
    }

    function filterTemplates(cat, btnEl) {
      document.querySelectorAll('.tpl-filter-btn').forEach(btn => {
        btn.classList.remove('bg-indigo-600', 'text-white');
        btn.classList.add('bg-slate-800', 'text-slate-300');
      });
      if (btnEl) {
        btnEl.classList.remove('bg-slate-800', 'text-slate-300');
        btnEl.classList.add('bg-indigo-600', 'text-white');
      }
      document.querySelectorAll('.tpl-filter-btn').forEach(btn => btn.setAttribute('aria-pressed', String(btn === btnEl)));
      renderTemplatesGallery(cat);
      if (cat === 'favorites') void loadFavorites();
    }

    function selectTemplateById(id) {
      const tpl = TEMPLATES_50.find(t => t.id === id);
      if (!tpl) return;
      activeStyle = {
        templateId: tpl.id,
        templateName: tpl.name,
        layout: tpl.layout,
        color: tpl.primaryColor,
        accent: tpl.accentColor,
        fontClass: tpl.fontClass
      };
      renderA4CV();
      renderTemplatesGallery();
      switchTab('builder');
      showToast(`🎨 Đã áp dụng Mẫu #${tpl.code}: ${tpl.name}`);
    }

    function prevTemplate() {
      const prevId = activeStyle.templateId <= 1 ? 50 : activeStyle.templateId - 1;
      selectTemplateById(prevId);
    }
    function nextTemplate() {
      const nextId = activeStyle.templateId >= 50 ? 1 : activeStyle.templateId + 1;
      selectTemplateById(nextId);
    }
