export function sourceLines(source) {
  if (!source.cvData) {
    return Array.from(source.text.matchAll(/[^\n]+/g), (m) => ({ text: m[0], offset: m.index }));
  }
  const cv = source.cvData;
  const lines = [];
  function add(text, path) {
    if (text?.trim()) lines.push({ text, path });
  }
  ['name', 'title', 'email', 'phone', 'location', 'website'].forEach((key) => add(cv[key]));
  if (cv.summary.trim()) add('Giới thiệu');
  add(cv.summary, ['summary']);
  if (cv.skills.some((s) => s.trim())) add('Kỹ năng: ' + cv.skills.join(', '));
  if (cv.experiences.some((e) => e.company.trim() || e.role.trim() || e.bullets.some((s) => s.trim())))
    add('Kinh nghiệm');
  cv.experiences.forEach((e, i) => {
    add([e.role, e.company, e.period].filter(Boolean).join(' · '));
    e.bullets.forEach((s, j) => add(s, ['experiences', i, 'bullets', j]));
  });
  const education = Object.values(cv.education)
    .filter((s) => s.trim())
    .join(' · ');
  if (education) add('Học vấn: ' + education);
  add(cv.certs);
  add(cv.additionalInfo);
  return lines;
}
