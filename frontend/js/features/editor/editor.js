    // =========================================================================
    // 4. FORM BINDING AND EDITING
    // =========================================================================
    function syncFormInputsFromData() {
      document.getElementById('inp-name').value = cvData.name;
      document.getElementById('inp-title').value = cvData.title;
      document.getElementById('inp-email').value = cvData.email;
      document.getElementById('inp-phone').value = cvData.phone;
      document.getElementById('inp-location').value = cvData.location;
      document.getElementById('inp-website').value = cvData.website;
      document.getElementById('inp-summary').value = cvData.summary;
      document.getElementById('inp-skills').value = cvData.skills.join(', ');
      document.getElementById('inp-edu-school').value = cvData.education.school;
      document.getElementById('inp-edu-degree').value = cvData.education.degree;
      document.getElementById('inp-edu-period').value = cvData.education.period;
      document.getElementById('inp-edu-gpa').value = cvData.education.gpa;
      document.getElementById('inp-certs').value = cvData.certs;
      document.getElementById('inp-additional-info').value = cvData.additionalInfo ?? '';
      document.getElementById('additional-info-editor').open = Boolean(cvData.additionalInfo);

      renderExperienceEditors();
      renderA4CV();
    }

    function renderExperienceEditors() {
      const container = document.getElementById('experience-editor-list');
      container.innerHTML = cvData.experiences.map((exp, idx) => `
        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-indigo-700">Kinh nghiệm #${idx + 1}</span>
            <div class="flex items-center gap-2">
              <button type="button" data-star="${idx}" aria-haspopup="dialog" class="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 transition shadow-sm">
                <i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i><span>Chuẩn hóa STAR</span>
              </button>
              ${cvData.experiences.length > 1 ? `<button onclick="removeExperienceItem(${idx})" aria-label="Xóa kinh nghiệm ${idx + 1}" class="text-rose-500 hover:text-rose-700 text-xs px-1.5"><i class="fa-solid fa-trash"></i></button>` : ''}
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" value="${escapeHtml(exp.company)}" oninput="updateExpField(${idx}, 'company', this.value)" aria-label="Tên công ty" placeholder="Tên công ty" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white" />
            <input type="text" value="${escapeHtml(exp.role)}" oninput="updateExpField(${idx}, 'role', this.value)" aria-label="Chức danh" placeholder="Chức danh" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white" />
            <input type="text" value="${escapeHtml(exp.period)}" oninput="updateExpField(${idx}, 'period', this.value)" aria-label="Thời gian" placeholder="Thời gian" class="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white" />
          </div>
          <textarea rows="3" oninput="updateExpBullets(${idx}, this.value)" class="w-full p-2.5 text-xs rounded-lg border border-slate-300 bg-white leading-relaxed" aria-label="Thành tựu kinh nghiệm ${idx + 1}" placeholder="Mỗi dòng là 1 thành tựu...">${escapeHtml(exp.bullets.join('\n'))}</textarea>
          <button type="button" class="star-stop" hidden>Hủy yêu cầu</button>
          <p class="star-status" role="status" hidden></p>
        </div>
      `).join('');
    }

    function handleAvatarUpload(event) {
      const file = event.target.files[0];
      if (!file) return;
      const revision = workspaceRevision;
      const reader = new FileReader();
      reader.onload = function(e) {
        if (revision !== workspaceRevision) return;
        customAvatarUrl = e.target.result;
        renderA4CV();
        showToast('📸 Đã cập nhật ảnh đại diện lên CV A4!');
      };
      reader.readAsDataURL(file);
    }

    function updatePersonal(field, val) { cvData[field] = val; renderA4CV(); }
    function updateEducation(field, val) { cvData.education[field] = val; renderA4CV(); }
    function updateCertifications(val) { cvData.certs = val; renderA4CV(); }
    function updateSkillsFromInput(val) { cvData.skills = val.split(',').map(s => s.trim()).filter(Boolean); renderA4CV(); }
    function updateExpField(idx, field, val) { cvData.experiences[idx][field] = val; renderA4CV(); }
    function updateExpBullets(idx, val) { cvData.experiences[idx].bullets = val.split('\n').map(s => s.trim()).filter(Boolean); renderA4CV(); }

    function addExperienceItem() {
      cvData.experiences.unshift({
        company: 'Công ty Công nghệ Đổi Mới Số',
        role: 'Product / Project Lead',
        period: '01/2025 - Hiện tại',
        bullets: [
          'Điều chỉnh bước thanh toán để khách hàng hoàn tất đơn hàng trên thiết bị di động.',
          'Điều phối đội ngũ liên phòng ban 10 thành viên bàn giao dự án vượt tiến độ 2 tuần.'
        ]
      });
      renderExperienceEditors();
      renderA4CV();
      showToast('➕ Đã thêm mục Kinh nghiệm làm việc mới!');
    }

    function removeExperienceItem(idx) {
      cvData.experiences.splice(idx, 1);
      renderExperienceEditors();
      renderA4CV();
    }

    function loadRolePreset(roleKey) {
      if (ROLE_PRESETS[roleKey]) {
        cvData = JSON.parse(JSON.stringify(ROLE_PRESETS[roleKey]));
        syncFormInputsFromData();
        showToast(`⚡ Đã nạp bộ dữ liệu mẫu: ${cvData.title}`);
      }
    }

    function changeLayoutStructure(layoutName) { activeStyle.layout = layoutName; renderA4CV(); }
    function changeFontFamily(fontClass) { activeStyle.fontClass = fontClass; renderA4CV(); }
    function changeThemeColor(primaryHex, accentHex) {
      activeStyle.color = primaryHex;
      activeStyle.accent = accentHex || primaryHex;
      renderA4CV();
    }
