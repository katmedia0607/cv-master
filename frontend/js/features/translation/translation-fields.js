// Field writers are created locally. Gemini only ever receives opaque IDs and masked text.
const translationFields = (() => {
  function collect(cv) {
    const fields = [];
    function add(label, value, max, set) {
      if (!value?.trim()) return;
      const section = { label, max, set, parts: value.split(/(\r\n|[\r\n\u2028\u2029])/) };
      section.parts.forEach((part, index) => {
        if (index % 2 || !part.trim()) return;
        const lineLabel = section.parts.length > 1 ? `${label} · Dòng ${index / 2 + 1}` : label;
        fields.push({ id: 'f' + fields.length, label: lineLabel, value: part, section, index });
      });
    }
    add('Vị trí ứng tuyển', cv.title, 256, (data, value) => { data.title = value; });
    add('Giới thiệu', cv.summary, 8000, (data, value) => { data.summary = value; });
    cv.experiences.forEach((entry, i) => {
      const group = `Kinh nghiệm ${i + 1}`;
      add(group + ' · Chức danh', entry.role, 512, (data, value) => { data.experiences[i].role = value; });
      entry.bullets.forEach((line, j) => add(`${group} · Dòng ${j + 1}`, line, 2000,
        (data, value) => { data.experiences[i].bullets[j] = value; }));
    });
    cv.skills.forEach((skill, i) => add(`Kỹ năng ${i + 1}`, skill, 160,
      (data, value) => { data.skills[i] = value; }));
    add('Học vấn · Chuyên ngành', cv.education.degree, 512, (data, value) => { data.education.degree = value; });
    add('Thông tin bổ sung', cv.additionalInfo, 2000, (data, value) => { data.additionalInfo = value; });
    return fields;
  }

  // Merge into a fresh copy, keeping the original line endings, blank and unchecked lines.
  function write(data, rows) {
    const changes = new Map();
    for (const { field, after } of rows) {
      const { section, index } = field;
      const problem = field.validate(after);
      if (problem) throw new Error(`${field.label}. ${problem}`);
      if (!changes.has(section)) changes.set(section, section.parts.slice());
      changes.get(section)[index] = after.trim();
    }
    for (const [section, parts] of changes) {
      const value = parts.join('');
      if (value.length > section.max) throw new Error(`${section.label} vượt giới hạn ${section.max} ký tự. Hãy rút gọn các dòng đã chọn.`);
      section.set(data, value);
    }
  }

  function sameValues(a, b) {
    if (a.length !== b.length) return false;
    const sorted = [...b].sort();
    return [...a].sort().every((v, i) => v === sorted[i]);
  }

  function protect(cv, glossary) {
    const terms = [
      cv.name, cv.email, cv.phone, cv.location, ...cv.website.split('|'), cv.education.school,
      ...cv.experiences.map(e => e.company), ...cv.certs.split(';'),
      ...glossary.split(','), 'JavaScript', 'TypeScript', 'React Native', 'Node.js', 'PostgreSQL', 'MySQL',
      'Docker', 'GitHub', 'React.js', 'React', 'Python', 'Java', 'C++', 'C#', 'Figma', 'SQL', 'Git',
      'Next.js', 'NestJS', 'Redis', 'Kubernetes', 'MongoDB', 'AWS', 'HTML', 'CSS',
    ].map(s => s.trim()).filter(Boolean);
    const names = [...new Set(terms)].sort((a,b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const term = new RegExp('(?<![\\p{L}\\p{N}])(?:' + names.join('|') + ')(?![\\p{L}\\p{N}])', 'iu');
    const special = /\[\[K[^\]\n]*\]\]|(?:https?:\/\/|www\.)[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\d(). -]{7,}\d)|[+-]?\p{Nd}+(?:[.,/:–-]\p{Nd}+)*(?:[ \t]*[%‰+])?/iu;
    const protectedText = new RegExp(term.source + '|' + special.source, 'giu');
    return field => {
      const replacements = new Map();
      const text = field.value.trim().replace(protectedText, raw => {
        let marker;
        do {
          const key = crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
          marker = `[[K${/^[+-]?\p{Nd}/u.test(raw) ? '1' : '0'}${key}]]`;
        } while (replacements.has(marker) || field.value.includes(marker));
        replacements.set(marker, raw);
        return marker;
      });
      const onlyLocked = !/\p{L}/u.test(text.replace(/\[\[K[a-f0-9]+\]\]/g, ''));
      const protectedValues = [...replacements.values()];
      const symbols = value => value.match(/[%‰]/gu) || [];
      function validate(value) {
        if (typeof value !== 'string' || !value.trim()) return 'Hãy nhập bản dịch.';
        if (!value.isWellFormed() || /[\u0000-\u0008\u000a-\u001f\u007f\u2028\u2029]|<\/?[a-z][^>]*>|```/iu.test(value))
          return 'Chỉ nhập văn bản thuần trên một dòng.';
        if (value.trim().length > field.section.max) return `Tối đa ${field.section.max} ký tự.`;
        const actual = value.match(protectedText) || [];
        if (!sameValues(protectedValues, actual) || !sameValues(symbols(field.value), symbols(value)))
          return 'Hãy giữ nguyên số liệu, tên và thuật ngữ trong dòng gốc, kể cả số lần xuất hiện.';
        return '';
      }
      return {
        ...field, text, onlyLocked, validate,
        restore(result) {
          if (typeof result !== 'string') throw new Error('Không có bản dịch cho dòng này.');
          const received = result.match(/\[\[K[a-f0-9]+\]\]/g) || [];
          if (!sameValues([...replacements.keys()], received) ||
              /\[\[K/i.test(result.replace(/\[\[K[a-f0-9]+\]\]/g, '')))
            throw new Error('Số liệu hoặc cụm từ cần giữ không khớp với bản gốc.');
          const restored = result.replace(/\[\[K[a-f0-9]+\]\]/g, key => replacements.get(key));
          const problem = validate(restored);
          if (problem) throw new Error(problem);
          return restored;
        },
      };
    };
  }

  function batches(items) {
    const groups = [];
    let size = 0;
    for (const item of items) {
      if (item.onlyLocked) continue;
      if (item.text.length > 10000) throw new Error(`${item.label} quá dài sau khi bảo vệ dữ kiện. Hãy chia nhỏ nội dung.`);
      if (!groups.length || groups.at(-1).length === 80 || size + item.text.length > 10000) {
        groups.push([]);
        size = 0;
      }
      groups.at(-1).push(item);
      size += item.text.length;
    }
    return groups;
  }
  return { collect, protect, batches, write };
})();
