    // =========================================================================
    // 3. RENDER LIVE A4 CV SHEET
    // =========================================================================
    function renderA4CV() {
      const { layout, templateId, templateName } = activeStyle;
      const codeStr = String(templateId).padStart(2, '0');
      // Sync badges
      document.getElementById('current-template-badge').textContent = `#${codeStr} - ${templateName}`;
      document.getElementById('toolbar-template-indicator').textContent = `Mẫu ${codeStr}/50`;
      const galName = document.getElementById('gallery-active-name');
      if (galName) galName.textContent = `#${codeStr} - ${templateName}`;
      document.getElementById('layout-selector').value = layout;
      document.getElementById('font-selector').value = FONT_CYCLE.includes(activeStyle.fontClass) ? activeStyle.fontClass : DEFAULT_CV_STYLE.fontClass;

      renderPreviewDocument(workspaceSnapshot());
      if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
    }

    // Painting a translation must not queue an editor draft or account autosave.
    function renderPreviewDocument(data) {
      document.getElementById('a4-cv-sheet').innerHTML = cvDocumentHtml(data);
      if (typeof fitPreview === 'function') requestAnimationFrame(fitPreview);
    }


    // Independent previews must never trigger draft saves or change global editor state.
    function cvDocumentHtml({ cvData, activeStyle, currentLang, customAvatarUrl }) {
      function getAvatarOrInitialsHtml(sizeClasses = 'w-16 h-16', bgStyle = '') {
        const initials = cvData.name.trim().split(/\s+/).slice(-2).map(w => w[0] || '').join('').toUpperCase();
        if (typeof customAvatarUrl === 'string' && customAvatarUrl.startsWith('data:image/')) {
          return `<img src="${escapeHtml(customAvatarUrl)}" alt="Avatar" class="${sizeClasses} rounded-2xl object-cover border-2 border-white shadow-md shrink-0" />`;
        }
        return `<div class="${sizeClasses} rounded-2xl flex items-center justify-center text-xl font-extrabold text-white shadow-md shrink-0" style="${bgStyle}">${escapeHtml(initials)}</div>`;
      }

      const { layout, templateId } = activeStyle;
      const color = /^#[0-9a-f]{6}$/i.test(activeStyle.color) ? activeStyle.color : DEFAULT_CV_STYLE.color;
      const accent = /^#[0-9a-f]{6}$/i.test(activeStyle.accent) ? activeStyle.accent : DEFAULT_CV_STYLE.accent;
      const fontClass = FONT_CYCLE.includes(activeStyle.fontClass) ? activeStyle.fontClass : DEFAULT_CV_STYLE.fontClass;
      const codeStr = String(templateId).padStart(2, '0');

      const certsList = cvData.certs.split(';').map(s => s.trim()).filter(Boolean);
      const extra = cvData.additionalInfo?.trim();
      const extraSection = extra ? `<section class="cv-additional-info">
        <h2 style="color:${accent}">${currentLang === 'vi' ? 'Thông tin bổ sung' : 'Additional information'}</h2>
        <p>${escapeHtml(extra)}</p>
      </section>` : '';
      let html = '';

      // 1. ATS CLASSIC (Single Column)
      if (layout === 'ats-classic') {
        html = `
          <div class="${fontClass} p-10 text-slate-800 leading-relaxed">
            <div class="border-b-4 pb-5 mb-6 flex items-center justify-between gap-4" style="border-color: ${color}">
              <div>
                <h1 class="text-3xl font-extrabold tracking-tight uppercase" style="color: ${color}">${escapeHtml(cvData.name)}</h1>
                <p class="text-base font-bold mt-1" style="color: ${accent}">${escapeHtml(cvData.title)}</p>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-3">
                  <span><i class="fa-solid fa-envelope mr-1" style="color:${accent}"></i>${escapeHtml(cvData.email)}</span>
                  <span><i class="fa-solid fa-phone mr-1" style="color:${accent}"></i>${escapeHtml(cvData.phone)}</span>
                  <span><i class="fa-solid fa-location-dot mr-1" style="color:${accent}"></i>${escapeHtml(cvData.location)}</span>
                  <span><i class="fa-solid fa-globe mr-1" style="color:${accent}"></i>${escapeHtml(cvData.website)}</span>
                </div>
              </div>
              ${customAvatarUrl ? getAvatarOrInitialsHtml('w-20 h-20', `background:${accent}`) : ''}
            </div>

            <div class="mb-6">
              <h2 class="text-xs font-extrabold uppercase tracking-widest border-b pb-1.5 mb-2.5" style="color: ${color}; border-color: #cbd5e1">
                ${currentLang === 'vi' ? 'TÓM TẮT CHUYÊN MÔN' : 'PROFESSIONAL SUMMARY'}
              </h2>
              <p class="text-xs text-slate-700 leading-relaxed text-justify">${escapeHtml(cvData.summary)}</p>
            </div>

            <div class="mb-6">
              <h2 class="text-xs font-extrabold uppercase tracking-widest border-b pb-1.5 mb-3" style="color: ${color}; border-color: #cbd5e1">
                ${currentLang === 'vi' ? 'KINH NGHIỆM LÀM VIỆC' : 'WORK EXPERIENCE'}
              </h2>
              <div class="space-y-4">
                ${cvData.experiences.map(exp => `
                  <div>
                    <div class="flex justify-between items-baseline">
                      <h3 class="text-sm font-bold text-slate-900">${escapeHtml(exp.role)} — <span style="color:${accent}">${escapeHtml(exp.company)}</span></h3>
                      <span class="text-xs font-semibold text-slate-500">${escapeHtml(exp.period)}</span>
                    </div>
                    <ul class="list-disc pl-5 mt-1.5 space-y-1 text-xs text-slate-700">
                      ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                    </ul>
                  </div>
                `).join('')}
              </div>
              ${extraSection}
            </div>

            <div class="mb-6">
              <h2 class="text-xs font-extrabold uppercase tracking-widest border-b pb-1.5 mb-2.5" style="color: ${color}; border-color: #cbd5e1">
                ${currentLang === 'vi' ? 'KỸ NĂNG & CÔNG NGHỆ CỐT LÕI' : 'CORE COMPETENCIES & SKILLS'}
              </h2>
              <div class="flex flex-wrap gap-1.5">
                ${cvData.skills.map(sk => `<span class="px-2.5 py-1 rounded text-xs font-semibold border" style="border-color:${accent}40; background:${accent}12; color:${color}">${escapeHtml(sk)}</span>`).join('')}
              </div>
            </div>

            <div class="grid grid-cols-12 gap-6">
              <div class="col-span-7">
                <h2 class="text-xs font-extrabold uppercase tracking-widest border-b pb-1.5 mb-2.5" style="color: ${color}; border-color: #cbd5e1">
                  ${currentLang === 'vi' ? 'HỌC VẤN' : 'EDUCATION'}
                </h2>
                <h3 class="text-xs font-bold text-slate-900">${escapeHtml(cvData.education.school)}</h3>
                <p class="text-xs text-slate-700">${escapeHtml(cvData.education.degree)}</p>
                <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(cvData.education.period)} • <b style="color:${accent}">${escapeHtml(cvData.education.gpa)}</b></p>
              </div>
              <div class="col-span-5">
                <h2 class="text-xs font-extrabold uppercase tracking-widest border-b pb-1.5 mb-2.5" style="color: ${color}; border-color: #cbd5e1">
                  ${currentLang === 'vi' ? 'CHỨNG CHỈ' : 'CERTIFICATIONS'}
                </h2>
                <ul class="list-disc pl-4 space-y-1 text-xs text-slate-700">
                  ${certsList.map(c => `<li>${escapeHtml(c)}</li>`).join('')}
                </ul>
              </div>
            </div>
          </div>
        `;
      }

      // 2. SIDEBAR LEFT
      else if (layout === 'sidebar-left') {
        html = `
          <div class="${fontClass} grid grid-cols-12 min-h-[297mm]">
            <div class="col-span-4 text-white p-7 flex flex-col justify-between" style="background-color: ${color}">
              <div class="space-y-6">
                <div>
                  <div class="mb-4">${getAvatarOrInitialsHtml('w-16 h-16', `background-color: ${accent}`)}</div>
                  <h1 class="text-xl font-extrabold leading-tight uppercase">${escapeHtml(cvData.name)}</h1>
                  <p class="text-xs font-semibold mt-1 text-indigo-200">${escapeHtml(cvData.title)}</p>
                </div>

                <div class="space-y-2 text-xs text-slate-200 border-t border-white/15 pt-4">
                  <div class="flex items-center gap-2"><i class="fa-solid fa-envelope w-4 text-indigo-300"></i><span class="break-all">${escapeHtml(cvData.email)}</span></div>
                  <div class="flex items-center gap-2"><i class="fa-solid fa-phone w-4 text-indigo-300"></i><span>${escapeHtml(cvData.phone)}</span></div>
                  <div class="flex items-center gap-2"><i class="fa-solid fa-location-dot w-4 text-indigo-300"></i><span>${escapeHtml(cvData.location)}</span></div>
                  <div class="flex items-center gap-2"><i class="fa-solid fa-link w-4 text-indigo-300"></i><span class="break-all">${escapeHtml(cvData.website)}</span></div>
                </div>

                <div class="border-t border-white/15 pt-4">
                  <h3 class="text-xs font-extrabold uppercase tracking-wider text-indigo-300 mb-2.5">${currentLang === 'vi' ? 'KỸ NĂNG CHUYÊN MÔN' : 'SKILLS'}</h3>
                  <div class="flex flex-wrap gap-1.5">
                    ${cvData.skills.map(sk => `<span class="px-2 py-1 rounded bg-white/10 text-[11px] font-medium">${escapeHtml(sk)}</span>`).join('')}
                  </div>
                </div>

                <div class="border-t border-white/15 pt-4">
                  <h3 class="text-xs font-extrabold uppercase tracking-wider text-indigo-300 mb-2">${currentLang === 'vi' ? 'HỌC VẤN' : 'EDUCATION'}</h3>
                  <p class="text-xs font-bold">${escapeHtml(cvData.education.school)}</p>
                  <p class="text-[11px] text-slate-300 mt-0.5">${escapeHtml(cvData.education.degree)}</p>
                  <p class="text-[11px] text-indigo-200 mt-1">${escapeHtml(cvData.education.period)} | ${escapeHtml(cvData.education.gpa)}</p>
                </div>

                <div class="border-t border-white/15 pt-4">
                  <h3 class="text-xs font-extrabold uppercase tracking-wider text-indigo-300 mb-2">${currentLang === 'vi' ? 'CHỨNG CHỈ' : 'CERTIFICATIONS'}</h3>
                  <ul class="space-y-1 text-[11px] text-slate-200 list-disc pl-4">
                    ${certsList.map(c => `<li>${escapeHtml(c)}</li>`).join('')}
                  </ul>
                </div>
              </div>
              <div class="text-[10px] text-white/40 pt-6">Template #${codeStr} • CV Master</div>
            </div>

            <div class="col-span-8 p-8 bg-white text-slate-800 space-y-6">
              <div>
                <h2 class="text-xs font-extrabold uppercase tracking-widest mb-2 flex items-center gap-2" style="color:${color}">
                  <span class="w-2 h-2 rounded-full" style="background:${accent}"></span>
                  <span>${currentLang === 'vi' ? 'TÓM TẮT HỒ SƠ NĂNG LỰC' : 'EXECUTIVE SUMMARY'}</span>
                </h2>
                <p class="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-100">${escapeHtml(cvData.summary)}</p>
              </div>

              <div>
                <h2 class="text-xs font-extrabold uppercase tracking-widest mb-3.5 flex items-center gap-2" style="color:${color}">
                  <span class="w-2 h-2 rounded-full" style="background:${accent}"></span>
                  <span>${currentLang === 'vi' ? 'KINH NGHIỆM LÀM VIỆC TRỌNG TÂM' : 'PROFESSIONAL EXPERIENCE'}</span>
                </h2>
                <div class="space-y-5">
                  ${cvData.experiences.map(exp => `
                    <div class="border-l-2 pl-4" style="border-color:${accent}">
                      <div class="flex justify-between items-baseline">
                        <h3 class="text-sm font-bold text-slate-900">${escapeHtml(exp.role)}</h3>
                        <span class="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">${escapeHtml(exp.period)}</span>
                      </div>
                      <p class="text-xs font-bold mt-0.5" style="color:${accent}">${escapeHtml(exp.company)}</p>
                      <ul class="list-disc pl-4 mt-2 space-y-1.5 text-xs text-slate-700 leading-relaxed">
                        ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                      </ul>
                    </div>
                  `).join('')}
                </div>
                ${extraSection}
              </div>
            </div>
          </div>
        `;
      }

      // 3. SIDEBAR RIGHT
      else if (layout === 'sidebar-right') {
        html = `
          <div class="${fontClass} min-h-[297mm] flex flex-col">
            <div class="p-8 text-white flex justify-between items-center gap-4" style="background: ${color}">
              <div class="flex items-center gap-4">
                ${getAvatarOrInitialsHtml('w-14 h-14', `background:${accent}`)}
                <div>
                  <h1 class="text-2xl font-extrabold uppercase tracking-wide">${escapeHtml(cvData.name)}</h1>
                  <p class="text-sm font-semibold mt-0.5 text-indigo-200">${escapeHtml(cvData.title)}</p>
                </div>
              </div>
              <div class="text-right text-xs text-slate-300 space-y-0.5">
                <p>${escapeHtml(cvData.email)} • ${escapeHtml(cvData.phone)}</p>
                <p>${escapeHtml(cvData.location)}</p>
                <p class="text-indigo-300">${escapeHtml(cvData.website)}</p>
              </div>
            </div>

            <div class="grid grid-cols-12 flex-1">
              <div class="col-span-8 p-8 space-y-6">
                <div>
                  <h2 class="text-xs font-extrabold uppercase tracking-wider pb-1.5 border-b-2 mb-2.5" style="color:${color}; border-color:${accent}">
                    ${currentLang === 'vi' ? 'MỤC TIÊU & TÓM TẮT' : 'SUMMARY'}
                  </h2>
                  <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(cvData.summary)}</p>
                </div>
                <div>
                  <h2 class="text-xs font-extrabold uppercase tracking-wider pb-1.5 border-b-2 mb-3" style="color:${color}; border-color:${accent}">
                    ${currentLang === 'vi' ? 'KINH NGHIỆM LÀM VIỆC' : 'EXPERIENCE'}
                  </h2>
                  <div class="space-y-4">
                    ${cvData.experiences.map(exp => `
                      <div>
                        <div class="flex justify-between">
                          <h3 class="text-sm font-bold text-slate-900">${escapeHtml(exp.role)}</h3>
                          <span class="text-xs font-semibold" style="color:${accent}">${escapeHtml(exp.period)}</span>
                        </div>
                        <p class="text-xs font-semibold text-slate-500">${escapeHtml(exp.company)}</p>
                        <ul class="list-disc pl-4 mt-1.5 space-y-1 text-xs text-slate-700">
                          ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                        </ul>
                      </div>
                    `).join('')}
                  </div>
                  ${extraSection}
                </div>
              </div>

              <div class="col-span-4 bg-slate-50 border-l border-slate-200 p-6 space-y-6">
                <div>
                  <h3 class="text-xs font-extrabold uppercase tracking-wider mb-3" style="color:${color}">${currentLang === 'vi' ? 'KỸ NĂNG CỐT LÕI' : 'SKILLS'}</h3>
                  <div class="space-y-1.5">
                    ${cvData.skills.map(sk => `
                      <div class="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 shadow-sm flex items-center gap-2">
                        <span class="w-1.5 h-1.5 rounded-full" style="background:${accent}"></span>
                        <span>${escapeHtml(sk)}</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
                <div>
                  <h3 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:${color}">${currentLang === 'vi' ? 'HỌC VẤN' : 'EDUCATION'}</h3>
                  <div class="bg-white p-3 rounded-xl border border-slate-200">
                    <p class="text-xs font-bold text-slate-900">${escapeHtml(cvData.education.school)}</p>
                    <p class="text-xs text-slate-600 mt-0.5">${escapeHtml(cvData.education.degree)}</p>
                    <p class="text-[11px] font-bold mt-1" style="color:${accent}">${escapeHtml(cvData.education.gpa)}</p>
                  </div>
                </div>
                <div>
                  <h3 class="text-xs font-extrabold uppercase tracking-wider mb-2" style="color:${color}">${currentLang === 'vi' ? 'CHỨNG CHỈ' : 'CERTIFICATIONS'}</h3>
                  <ul class="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                    ${certsList.map(c => `<li>${escapeHtml(c)}</li>`).join('')}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      // 4. EXECUTIVE SPLIT
      else if (layout === 'executive-split') {
        html = `
          <div class="${fontClass} p-10 text-slate-800">
            <div class="text-center pb-6 border-b-2" style="border-color:${color}">
              <h1 class="text-3xl font-extrabold tracking-widest uppercase" style="color:${color}">${escapeHtml(cvData.name)}</h1>
              <p class="text-sm font-bold tracking-wider uppercase mt-1.5" style="color:${accent}">${escapeHtml(cvData.title)}</p>
              <p class="text-xs text-slate-500 mt-2">${escapeHtml(cvData.location)} &nbsp;|&nbsp; ${escapeHtml(cvData.phone)} &nbsp;|&nbsp; ${escapeHtml(cvData.email)} &nbsp;|&nbsp; ${escapeHtml(cvData.website)}</p>
            </div>

            <div class="my-5 p-4 rounded-xl bg-slate-50 border-l-4 text-xs text-slate-700 leading-relaxed italic" style="border-color:${color}">
              "${escapeHtml(cvData.summary)}"
            </div>

            <div class="mb-6">
              <h2 class="text-center text-xs font-extrabold uppercase tracking-widest py-1.5 mb-4 text-white rounded" style="background:${color}">
                ${currentLang === 'vi' ? 'LỊCH SỬ CÔNG TÁC & THÀNH TỰU LÃNH ĐẠO' : 'LEADERSHIP & CAREER TRACK RECORD'}
              </h2>
              <div class="space-y-5">
                ${cvData.experiences.map(exp => `
                  <div>
                    <div class="flex justify-between items-center border-b border-slate-200 pb-1">
                      <span class="text-sm font-extrabold" style="color:${color}">${escapeHtml(exp.company)}</span>
                      <span class="text-xs font-bold text-slate-500">${escapeHtml(exp.period)}</span>
                    </div>
                    <p class="text-xs font-bold mt-1" style="color:${accent}">${escapeHtml(exp.role)}</p>
                    <ul class="list-disc pl-5 mt-1.5 space-y-1 text-xs text-slate-700">
                      ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                    </ul>
                  </div>
                `).join('')}
              </div>
              ${extraSection}
            </div>

            <div class="grid grid-cols-2 gap-6">
              <div>
                <h2 class="text-xs font-extrabold uppercase tracking-widest py-1 px-3 mb-2.5 text-white rounded" style="background:${color}">
                  ${currentLang === 'vi' ? 'NĂNG LỰC CỐT LÕI' : 'CORE COMPETENCIES'}
                </h2>
                <div class="flex flex-wrap gap-1.5">
                  ${cvData.skills.map(sk => `<span class="text-xs px-2.5 py-1 rounded bg-slate-100 font-semibold text-slate-800">${escapeHtml(sk)}</span>`).join('')}
                </div>
              </div>
              <div>
                <h2 class="text-xs font-extrabold uppercase tracking-widest py-1 px-3 mb-2.5 text-white rounded" style="background:${color}">
                  ${currentLang === 'vi' ? 'HỌC VẤN & CHỨNG CHỈ' : 'EDUCATION & CREDENTIALS'}
                </h2>
                <p class="text-xs font-bold text-slate-900">${escapeHtml(cvData.education.school)} (${escapeHtml(cvData.education.period)})</p>
                <p class="text-xs text-slate-700">${escapeHtml(cvData.education.degree)} — ${escapeHtml(cvData.education.gpa)}</p>
                <p class="text-[11px] text-slate-600 mt-2"><b>${currentLang === 'vi' ? 'Chứng chỉ' : 'Certifications'}</b> ${escapeHtml(cvData.certs)}</p>
              </div>
            </div>
          </div>
        `;
      }

      // 5. MODERN TIMELINE
      else if (layout === 'modern-timeline') {
        html = `
          <div class="${fontClass} p-9 text-slate-800">
            <div class="flex items-center justify-between pb-6 mb-6 border-b border-slate-200">
              <div class="flex items-center gap-4">
                ${getAvatarOrInitialsHtml('w-16 h-16', `background:${color}`)}
                <div>
                  <span class="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase text-white" style="background:${accent}">Timeline</span>
                  <h1 class="text-2xl font-extrabold mt-1" style="color:${color}">${escapeHtml(cvData.name)}</h1>
                  <p class="text-sm font-bold text-slate-500">${escapeHtml(cvData.title)}</p>
                </div>
              </div>
              <div class="text-right text-xs space-y-1 text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div><b>Email:</b> ${escapeHtml(cvData.email)}</div>
                <div><b>${currentLang === 'vi' ? 'Điện thoại:' : 'Phone:'}</b> ${escapeHtml(cvData.phone)}</div>
                <div><b>${currentLang === 'vi' ? 'Địa chỉ:' : 'Location:'}</b> ${escapeHtml(cvData.location)}</div>
              </div>
            </div>

            <p class="text-xs text-slate-700 leading-relaxed mb-6">${escapeHtml(cvData.summary)}</p>

            <h2 class="text-xs font-extrabold uppercase tracking-widest mb-4" style="color:${accent}">
              <i class="fa-solid fa-clock-rotate-left mr-1"></i> ${currentLang === 'vi' ? 'TIMELINE KINH NGHIỆM' : 'CAREER TIMELINE'}
            </h2>
            <div class="relative border-l-2 ml-3 pl-6 space-y-6 mb-6" style="border-color:${accent}">
              ${cvData.experiences.map(exp => `
                <div class="relative">
                  <span class="w-3.5 h-3.5 rounded-full absolute -left-[31px] top-1 border-2 border-white" style="background:${color}"></span>
                  <span class="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100" style="color:${accent}">${escapeHtml(exp.period)}</span>
                  <h3 class="text-sm font-extrabold text-slate-900 mt-1">${escapeHtml(exp.role)} <span class="font-normal text-slate-500">@ ${escapeHtml(exp.company)}</span></h3>
                  <ul class="list-disc pl-4 mt-1.5 space-y-1 text-xs text-slate-700">
                    ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                  </ul>
                </div>
              `).join('')}
            </div>
            ${extraSection}

            <div class="grid grid-cols-12 gap-6 pt-4 border-t border-slate-200">
              <div class="col-span-7">
                <h3 class="text-xs font-extrabold uppercase tracking-widest mb-2" style="color:${accent}">${currentLang === 'vi' ? 'CÔNG NGHỆ VÀ KỸ NĂNG' : 'TECH & SKILLS STACK'}</h3>
                <div class="flex flex-wrap gap-1.5">
                  ${cvData.skills.map(sk => `<span class="px-2.5 py-1 rounded-full text-xs font-bold text-white" style="background:${color}">${escapeHtml(sk)}</span>`).join('')}
                </div>
              </div>
              <div class="col-span-5">
                <h3 class="text-xs font-extrabold uppercase tracking-widest mb-2" style="color:${accent}">${currentLang === 'vi' ? 'HỌC VẤN' : 'EDUCATION'}</h3>
                <p class="text-xs font-bold">${escapeHtml(cvData.education.school)}</p>
                <p class="text-xs text-slate-600">${escapeHtml(cvData.education.degree)}</p>
                <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(cvData.education.gpa)}</p>
              </div>
            </div>
          </div>
        `;
      }

      // 6. CREATIVE BANNER
      else {
        html = `
          <div class="${fontClass}">
            <div class="p-9 text-white" style="background: linear-gradient(135deg, ${color} 0%, ${accent} 100%)">
              <div class="flex justify-between items-center gap-4">
                <div class="flex items-center gap-4">
                  ${getAvatarOrInitialsHtml('w-16 h-16', 'background:rgba(255,255,255,0.2)')}
                  <div>
                    <h1 class="text-3xl font-extrabold tracking-tight">${escapeHtml(cvData.name)}</h1>
                    <p class="text-base font-medium text-white/90 mt-0.5">${escapeHtml(cvData.title)}</p>
                  </div>
                </div>
                <span class="text-xs px-3 py-1 rounded-full bg-white/20 backdrop-blur font-semibold">${escapeHtml(cvData.location)}</span>
              </div>
              <p class="text-xs text-white/90 mt-4 leading-relaxed border-t border-white/20 pt-3">${escapeHtml(cvData.summary)}</p>
              <div class="flex flex-wrap gap-4 text-[11px] text-white/90 mt-3 pt-1">
                <span><i class="fa-solid fa-envelope mr-1"></i>${escapeHtml(cvData.email)}</span>
                <span><i class="fa-solid fa-phone mr-1"></i>${escapeHtml(cvData.phone)}</span>
                <span><i class="fa-solid fa-globe mr-1"></i>${escapeHtml(cvData.website)}</span>
              </div>
            </div>

            <div class="p-9 space-y-6">
              <div>
                <h2 class="text-xs font-extrabold uppercase tracking-wider mb-3" style="color:${accent}">
                  ${currentLang === 'vi' ? 'KINH NGHIỆM NỔI BẬT' : 'FEATURED EXPERIENCE'}
                </h2>
                <div class="space-y-4">
                  ${cvData.experiences.map(exp => `
                    <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <div class="flex justify-between items-center">
                        <h3 class="text-sm font-bold text-slate-900">${escapeHtml(exp.role)} — <span style="color:${accent}">${escapeHtml(exp.company)}</span></h3>
                        <span class="text-xs font-bold text-slate-500">${escapeHtml(exp.period)}</span>
                      </div>
                      <ul class="list-disc pl-4 mt-2 space-y-1 text-xs text-slate-700">
                        ${exp.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}
                      </ul>
                    </div>
                  `).join('')}
                </div>
                ${extraSection}
              </div>

              <div class="grid grid-cols-2 gap-6">
                <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <h3 class="text-xs font-extrabold uppercase mb-2.5" style="color:${accent}">${currentLang === 'vi' ? 'KỸ NĂNG CHUYÊN MÔN' : 'SKILLS'}</h3>
                  <div class="flex flex-wrap gap-1.5">
                    ${cvData.skills.map(sk => `<span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold">${escapeHtml(sk)}</span>`).join('')}
                  </div>
                </div>
                <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <h3 class="text-xs font-extrabold uppercase mb-2" style="color:${accent}">${currentLang === 'vi' ? 'HỌC VẤN & CHỨNG CHỈ' : 'EDUCATION'}</h3>
                  <p class="text-xs font-bold text-slate-900">${escapeHtml(cvData.education.school)}</p>
                  <p class="text-xs text-slate-600">${escapeHtml(cvData.education.degree)} (${escapeHtml(cvData.education.gpa)})</p>
                  <p class="text-[11px] text-slate-500 mt-2"><b>${currentLang === 'vi' ? 'Chứng chỉ' : 'Certifications'}</b> ${escapeHtml(cvData.certs)}</p>
                </div>
              </div>
            </div>
          </div>
        `;
      }

      return html;
    }
