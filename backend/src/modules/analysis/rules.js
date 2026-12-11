import { sourceLines } from '../resumes/resume-text.js';

export const ruleset = 'cv-master-1';
const ratio = (found, total) => (total ? Math.round((100 * found) / total) : 0);

const sections = [
  /kinh nghiệm|experience|dự án|projects?/iu,
  /kỹ năng|kĩ năng|skills?/iu,
  /học vấn|education|đào tạo/iu,
];
const metric = /\d{1,12}(?:[.,]\d{1,6})?[ \t]*(?:%|triệu|tỷ|người dùng|users?\b|giờ|hours?\b|seconds?\b|ms\b|lần)/iu;
const action =
  /(?:phát triển|tối ưu|thiết kế|triển khai|quản lý|xây dựng|phân tích|điều phối|xử lý|developed|built|led|managed|designed|delivered|reduced|implemented)/iu;
const sample = (lines) => lines.slice(0, 3).map((l) => l.text.slice(0, 220));
export function audit(source) {
  const lines = sourceLines(source);
  const text = lines.map((l) => l.text).join('\n');
  const hits = sections.filter((rule) => rule.test(text)).length;
  const contacts = [/[\w.+-]{1,64}@[\w.-]{1,253}\.[a-z]{2,24}/i, /(?:\+?\d[ \t.()-]*){9,14}/].filter((r) =>
    r.test(text),
  ).length;
  const bullets = lines.filter((line) =>
    source.cvData
      ? line.path?.[0] === 'experiences'
      : /^\s*[-•*–]/u.test(line.text) || action.test(line.text),
  );
  const quantified = bullets.filter((l) => metric.test(l.text));
  const actions = bullets.filter((l) => action.test(l.text));
  const issues = [];
  const formattingIssues = [];
  for (const line of lines) {
    if (source.cvData && !line.path) continue;
    const before = line.text;
    const formatted = before
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+([,.;:])/g, '$1')
      .replace(/\bJavascript\b/g, 'JavaScript')
      .trim();
    if (before !== formatted) formattingIssues.push(line);
    const after = formatted
      .replace(/^(\s*[-•*–]?\s*)Làm việc nhóm với /u, '$1Phối hợp với ')
      .replace(/^(\s*[-•*–]?\s*)Phụ trách việc /u, '$1Phụ trách ');
    if (before !== after && after)
      issues.push({
        before,
        after,
        path: line.path,
        offset: line.offset,
        reason:
          after !== formatted
            ? 'Diễn đạt trách nhiệm ngắn gọn, giữ nguyên công việc đã mô tả.'
            : 'Chuẩn hóa khoảng trắng, dấu câu hoặc cách viết JavaScript.',
      });
  }
  const components = {
    structure: ratio(hits + contacts, 5),
    impact: ratio(quantified.length, bullets.length),
    verbs: ratio(actions.length, bullets.length),
    presentation: ratio(lines.length - formattingIssues.length, lines.length),
  };
  const evidence = [
    {
      label: 'Cấu trúc và liên hệ',
      detail: hits + '/3 nhóm mục và ' + contacts + '/2 thông tin liên hệ.',
      examples: sample(lines.filter((l) => sections.some((r) => r.test(l.text)))),
    },
    {
      label: 'Kết quả định lượng',
      detail:
        quantified.length +
        '/' +
        bullets.length +
        ' dòng kinh nghiệm có số liệu kèm đơn vị. Chỉ bổ sung số liệu có thật.',
      examples: sample(quantified),
    },
    {
      label: 'Động từ hành động',
      detail: actions.length + '/' + bullets.length + ' dòng kinh nghiệm có động từ mô tả hành động.',
      examples: sample(actions),
    },
    {
      label: 'Trình bày',
      detail: formattingIssues.length + ' dòng cần chuẩn hóa khoảng trắng, dấu câu hoặc cách viết.',
      examples: sample(formattingIssues),
    },
  ];
  return {
    ruleset,
    score: Math.round(Object.values(components).reduce((a, b) => a + b, 0) / 4),
    components,
    evidence,
    issues,
  };
}

const groups = [
  ['JavaScript', 'JS'],
  ['TypeScript', 'TS'],
  ['React.js', 'React', 'ReactJS'],
  ['Next.js', 'NextJS'],
  ['Node.js', 'NodeJS'],
  ['PostgreSQL', 'Postgres'],
  ['SQL'],
  ['NoSQL'],
  ['MySQL'],
  ['HTML', 'HTML5'],
  ['CSS', 'CSS3'],
  ['Java'],
  ['Python'],
  ['C++'],
  ['C#'],
  ['GraphQL'],
  ['Docker'],
  ['Kubernetes', 'K8s'],
  ['AWS', 'Amazon Web Services'],
  ['Microservices'],
  ['CI/CD'],
  ['Redis'],
  ['REST API', 'RESTful API'],
  ['System Design'],
  ['Performance Optimization', 'tối ưu hiệu năng'],
  ['Agile'],
  ['Scrum'],
  ['Google Analytics 4', 'GA4'],
  ['HubSpot'],
  ['CRM'],
  ['CRO'],
  ['A/B Testing'],
  ['Google Ads'],
  ['Meta Ads'],
  ['TikTok'],
  ['Marketing Automation'],
  ['ROAS'],
  ['Retention Rate'],
  ['Brand Positioning'],
  ['Performance Marketing'],
  ['Financial Modeling'],
  ['DCF'],
  ['LBO'],
  ['FP&A'],
  ['Budgeting'],
  ['Power BI'],
  ['IFRS'],
  ['VAS'],
  ['M&A'],
  ['Risk Management'],
  ['SAP S/4HANA'],
];
const skills = groups.map(([name, ...aliases]) => {
  const alternatives = [name, ...aliases].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return {
    name,
    pattern: new RegExp('(?<![\\p{L}\\p{N}_.])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{N}_])', 'iu'),
  };
});
function excerpt(line, pattern) {
  const index = line.search(pattern);
  return line.slice(Math.max(0, index - 55), index + 105).trim();
}
export function matchJob(source, jd) {
  const cv = sourceLines(source).map((l) => l.text);
  const job = jd.split('\n');
  const matched = [],
    missing = [];
  for (const { name, pattern } of skills) {
    const requirement = job.find((l) => pattern.test(l));
    if (!requirement) continue;
    const found = cv.find((l) => pattern.test(l));
    const item = { name, job: excerpt(requirement, pattern) };
    if (found) matched.push({ ...item, cv: excerpt(found, pattern) });
    else missing.push(item);
  }
  const count = matched.length + missing.length;
  return { ruleset, score: count ? ratio(matched.length, count) : null, matched, missing };
}
