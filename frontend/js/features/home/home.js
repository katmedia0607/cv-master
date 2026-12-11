// Curated examples from the same catalog used by the template gallery.
function renderHomeFeaturedTemplates() {
  const featuredIds = [1, 11, 21, 37];
  const grid = document.getElementById('home-featured-templates');
  grid.innerHTML = featuredIds.map(id => {
    const template = TEMPLATES_50.find(item => item.id === id);
    if (!template) return '';
    return `
      <div class="home-template">
        <button class="template-select-overlay" type="button" onclick="selectTemplateById(${template.id})" aria-label="Chọn mẫu ${template.name}"></button>
        ${favoriteButton(template)}
        <span class="home-template-preview"><span class="home-template-paper">${renderMiniTemplateGraphic(template)}</span><span class="home-template-number">${template.code}</span><span class="home-template-choose">Dùng mẫu này <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span></span>
        <span class="home-template-details"><span><small>${template.category}</small><strong>${template.name}</strong></span><span class="home-template-arrow"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></span></span>
      </div>`;
  }).join('');
}
