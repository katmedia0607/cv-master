import { z } from 'zod';
import { HttpError } from '../../middleware/error-handler.js';

const plain = z.string().trim().refine(value => value.isWellFormed() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value));
const summary = z.strictObject({
  target: z.literal('summary'),
  content: plain.min(20).max(2000),
  jobTitle: plain.max(256).default(''),
  baseRevision: z.number().int().nonnegative(),
});
const itemId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const experience = z.strictObject({
  target: z.literal('experience'),
  targetId: itemId,
  baseRevision: z.number().int().nonnegative(),
  role: plain.max(512),
  bullets: z.array(z.strictObject({
    id: itemId, text: plain.min(1).max(2000).regex(/\p{L}/u).regex(/^[^\r\n]+$/u),
  })).min(1).max(5),
}).refine(({ bullets }) => new Set(bullets.map(b => b.id)).size === bullets.length &&
  bullets.reduce((size, b) => size + b.text.length, 0) <= 4000);
const output = z.strictObject({ suggestion: plain.min(10).max(2000).regex(/\p{L}/u) });

export function parseRewrite(body) {
  const star = body?.target === 'experience';
  const result = (star ? experience : summary).safeParse(body);
  if (!result.success) throw new HttpError(400, 'AI_INVALID_INPUT',
    star ? 'Hãy chọn từ 1 đến 5 dòng kinh nghiệm, tối đa 2.000 ký tự mỗi dòng và 4.000 ký tự tổng cộng.'
      : 'Hãy kiểm tra vị trí ứng tuyển và nhập phần giới thiệu từ 20 đến 2.000 ký tự.');
  return result.data;
}

// Compare multisets, including percentages and decimals. Qualitative claims still need a human review.
function figures(text) {
  return (text.normalize('NFKC').match(/[+-]?\p{Nd}+(?:[.,]\p{Nd}+)*(?:\s*[%‰+])?/gu) ?? [])
    .map(value => value.replace(/\s/g, '')).sort().join('|');
}

export function validateSuggestion(text, original) {
  let json;
  try { json = JSON.parse(text); } catch { /* invalid JSON is handled below */ }
  const result = output.safeParse(json);
  if (!result.success || /<\/?[a-z][^>]*>|```/i.test(result.data.suggestion)) {
    throw new HttpError(502, 'AI_INVALID_OUTPUT', 'AI trả về nội dung chưa hợp lệ. Hãy thử lại.');
  }
  if (figures(original) !== figures(result.data.suggestion)) {
    throw new HttpError(502, 'AI_CHANGED_NUMBERS', 'AI đã thay đổi số liệu gốc. Đề xuất này đã bị loại. Hãy thử lại.');
  }
  return result.data.suggestion;
}

const fragment = plain.max(2000).regex(/^[^\r\n<>]*$/u);
const starResponse = z.strictObject({
  suggestions: z.array(z.strictObject({
    id: itemId, suggestion: fragment.min(1).regex(/\p{L}/u),
    situation: fragment, task: fragment, action: fragment, result: fragment,
  })).min(1).max(5),
});
const prompts = {
  result: 'Sau khi thực hiện, bạn hoặc nhóm ghi nhận thay đổi cụ thể nào?',
  action: 'Bạn đã trực tiếp thực hiện những bước nào?',
  task: 'Bạn chịu trách nhiệm về phần việc nào?',
  situation: 'Nhóm của bạn cần giải quyết vấn đề gì?',
};

// Keep order as well as values, so that changing "15 → 5" to "5 → 15" fails.
// Known unit and direction checks are a guardrail, not a semantic proof.
function metrics(text) {
  const normalized = text.normalize('NFKC').toLowerCase();
  const values = [...normalized.matchAll(/[+-]?\p{Nd}+(?:[.,]\p{Nd}+)*(?:\s*(?:[%‰+]|(?:triệu|tỷ|nghìn|vnd|usd|đồng|giờ|phút|giây|ngày|tuần|tháng|năm|lần|người|thành viên|trang|dự án|khách hàng|ms|gb|mb|kg|km|hours?|minutes?|seconds?|days?|weeks?|months?|years?|users?|times?)(?!\p{L})))?/gu)];
  return values.map(([value]) => value.replace(/\s/g, '')).join('|');
}

function risks(original, row) {
  const before = original.toLowerCase(), after = row.suggestion.toLowerCase();
  // For Vietnamese/English CVs, keep foreign names but reject stray letters added by the model.
  if ([...after].some(c => /\p{L}/u.test(c) && !/\p{Script=Latin}/u.test(c) && !before.includes(c)))
    return 'Câu đề xuất chứa ký tự lạ so với bản gốc.';
  if (metrics(before) !== metrics(after)) return 'Số liệu hoặc đơn vị khác bản gốc.';
  const pattern = /tăng|giảm|increase\w*|decrease\w*|reduc\w*|improv\w*/gu;
  const directions = text => (text.match(pattern) ?? []).map(w => /^(giảm|decrease|reduc)/u.test(w) ? '-' : '+').join('');
  if (directions(before) !== directions(after)) return 'Cần kiểm tra lại chiều tăng hoặc giảm.';
  const leadership = /chủ trì|dẫn dắt|lãnh đạo|chỉ đạo|trưởng nhóm|đứng đầu|\b(?:led|spearheaded|headed)\b/u;
  if (!leadership.test(before) && leadership.test(after)) return 'Vai trò trong câu mới chưa có căn cứ.';
  const support = /tham gia|phối hợp|hỗ trợ|cùng nhóm|\b(?:assisted|helped|contributed|participated)\b/u;
  if (support.test(before) && !support.test(after) && /phụ trách|chịu trách nhiệm|độc lập|\b(?:owned|managed|independently)\b/u.test(after))
    return 'Cần kiểm tra lại trách nhiệm cá nhân trong nhóm.';
  const impact = /giúp |góp phần |mang lại |đạt được |tiết kiệm |cải thiện |\b(?:achieved|resulting in|saved)\b/u;
  if (!row.result && !impact.test(before) && impact.test(after)) return 'Kết quả mới chưa có căn cứ trong bản gốc.';
  if (/```|[?？]|^(?:[-*•]\s|[star]\s*:)/iu.test(after)) return 'Câu đề xuất chưa đúng định dạng CV.';
  return '';
}

// A measured outcome sometimes comes back bundled with the action. Only split
// explicit, completed outcomes quoted verbatim from that action, never a goal.
function measuredOutcome(source, action) {
  if (!action || /(?:chưa|không|nhằm|mục tiêu|kỳ vọng|dự kiến|cố gắng|mong muốn|có thể|sẽ|để)\s/iu.test(source))
    return '';
  return action.match(/(?:\s+và\s+|,\s*)((?:phát hiện|tìm thấy|xác định|khắc phục|xử lý)(?: được)? \d+ (?:lỗi|sự cố|vấn đề|yêu cầu|trường hợp|phản hồi))(?=[\s.,!]|$)/iu)?.[1] ?? '';
}

export function validateExperience(text, bullets) {
  let json;
  try { json = JSON.parse(text); } catch { /* Reject incomplete responses below. */ }
  const parsed = starResponse.safeParse(json);
  const byId = new Map(parsed.success ? parsed.data.suggestions.map(row => [row.id, row]) : []);
  if (!parsed.success || parsed.data.suggestions.length !== bullets.length ||
      byId.size !== bullets.length || !bullets.every(b => byId.has(b.id))) {
    throw new HttpError(502, 'AI_INVALID_OUTPUT', 'AI trả về các dòng không khớp với kinh nghiệm đã chọn. Hãy thử lại.');
  }
  const rows = bullets.map(({ id, text: source }) => {
    const row = byId.get(id);
    const blocked = risks(source, row);
    if (blocked) return { id, blocked };
    // Accept sentence capitalization, but show only the user's original characters.
    const evidence = {};
    for (const key of Object.keys(prompts)) {
      const part = row[key];
      const start = part ? source.toLowerCase().indexOf(part.toLowerCase()) : -1;
      const excerpt = start < 0 ? '' : source.slice(start, start + part.length);
      if (excerpt && excerpt.toLowerCase() === part.toLowerCase()) evidence[key] = excerpt;
    }
    if (row.result && !evidence.result) return { id, blocked: 'Kết quả mới chưa có căn cứ trong bản gốc.' };
    if (!Object.keys(evidence).length) return { id, blocked: 'Không tìm thấy căn cứ trong dòng gốc.' };
    if (!evidence.result) {
      const outcome = measuredOutcome(source, evidence.action);
      if (outcome && row.suggestion.toLowerCase().includes(outcome.toLowerCase())) evidence.result = outcome;
    }
    const missing = Object.keys(prompts).filter(key => !evidence[key]);
    return { id, suggestion: row.suggestion, evidence, missing, question: prompts[missing[0]] || '' };
  });
  if (rows.every(row => row.blocked)) {
    throw new HttpError(502, 'AI_UNSAFE_EXPERIENCE', rows[0].blocked + ' Đề xuất đã bị loại. Hãy thử lại.');
  }
  return rows;
}
