import { z } from 'zod';
import { HttpError } from '../../middleware/error-handler.js';

const text = z.string().trim().refine(v => v.isWellFormed() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v));
const baseRevision = z.number().int().nonnegative();
const language = z.enum(['vi', 'en']);
const skillInput = z.strictObject({
  target: z.literal('skills'), baseRevision,
  jobTitle: text.max(256),
  experience: text.max(4000),
  skills: z.array(text.max(160)).max(99),
}).refine(v => /\p{L}/u.test(v.jobTitle + v.experience));
const skillOutput = z.strictObject({
  suggestions: z.array(z.strictObject({
    skill: text.min(1).max(80).regex(/\p{L}/u).regex(/^[^,;\r\n<>]+$/),
    reason: text.min(1).max(400).regex(/^[^<>\r\n]+$/),
  })).min(1).max(10),
});
const field = z.strictObject({ id: z.string().regex(/^[a-zA-Z][\w-]{0,39}$/), text: text.min(1).max(10000) });
const fields = z.array(field).min(1).max(80);
const translateInput = z.strictObject({
  target: z.literal('translation'), baseRevision, sourceLang: language, targetLang: language, fields,
}).refine(v => v.sourceLang !== v.targetLang && new Set(v.fields.map(f => f.id)).size === v.fields.length &&
  v.fields.reduce((sum, f) => sum + f.text.length, 0) <= 10000);
// Validate each returned field independently. Never take a CV path from the model.
const translateOutput = z.strictObject({ fields: z.array(z.unknown()).min(1).max(160) });

function invalid(message) {
  throw new HttpError(502, 'AI_INVALID_OUTPUT', message);
}

export function parseTask(task, body) {
  const skills = task === 'skills';
  const result = (skills ? skillInput : translateInput).safeParse(body);
  if (!result.success) throw new HttpError(400, 'AI_INVALID_INPUT', skills
    ? 'Kiểm tra vị trí, kinh nghiệm và danh sách kỹ năng. CV chỉ có thể lưu tối đa 100 kỹ năng.'
    : 'Chọn hai ngôn ngữ khác nhau, tối đa 80 mục và 10.000 ký tự mỗi đợt.');
  return result.data;
}

function suggest(input, json) {
  const data = skillOutput.safeParse(json);
  if (!data.success) invalid('Danh sách kỹ năng chưa hợp lệ. Hãy thử lại.');
  const key = s => s.normalize('NFKC').toLowerCase().replace(/[\s._-]+/g, '');
  const seen = new Set(input.skills.map(key));
  const suggestions = [];
  for (const item of data.data.suggestions) {
    const id = key(item.skill);
    if (seen.has(id) || /```|https?:\/\/|@/i.test(item.skill + item.reason)) continue;
    seen.add(id);
    suggestions.push(item);
    if (suggestions.length === 6) break;
  }
  if (!suggestions.length) invalid('Chưa tìm được kỹ năng mới. Hãy bổ sung ngữ cảnh về công việc.');
  return { suggestions };
}

function markers(value) {
  // Grammar may move a term past a number. Preserve the multiplicity of each
  // token within its own line, rather than comparing the order or using a Set.
  const tokens = value.match(/\[\[K[a-f0-9]+\]\]|[+-]?\p{Nd}+(?:[.,]\p{Nd}+)*(?:[ \t]*[%‰])?|[%‰]/gu) || [];
  return tokens.sort().join('|');
}

function checkTranslation(source, result) {
  const sourceLines = source.split(/\r\n|[\r\n\u2028\u2029]/);
  const lines = result.split(/\r\n|[\r\n\u2028\u2029]/);
  if (/<\/?[a-z][^>]*>|```/i.test(result) || lines.length !== sourceLines.length)
    return 'Nội dung trả về không đúng định dạng.';
  if (/\[\[K/i.test(result.replace(/\[\[K[a-f0-9]+\]\]/g, '')))
    return 'Không xác minh được dữ kiện trong bản dịch.';
  if (sourceLines.some((line, i) => markers(line) !== markers(lines[i])))
    return 'Số liệu hoặc cụm từ cần giữ không khớp với bản gốc.';
  if ([...result].some(c => /\p{L}/u.test(c) && !/\p{Script=Latin}/u.test(c) && !source.includes(c)))
    return 'Bản dịch có ký tự lạ so với bản gốc.';
  return '';
}

function translate(input, json) {
  const data = translateOutput.safeParse(json);
  if (!data.success) invalid('Không đọc được danh sách bản dịch. Hãy thử lại.');
  const expected = new Set(input.fields.map(f => f.id));
  const mapped = new Map();
  for (const candidate of data.data.fields) {
    const id = candidate?.id;
    if (!expected.has(id)) continue;
    if (mapped.has(id)) {
      mapped.set(id, { warning: 'AI trả về nhiều bản dịch cho cùng một mục.' });
      continue;
    }
    const row = field.safeParse(candidate);
    mapped.set(id, row.success ? row.data : { warning: 'Bản dịch trống hoặc sai định dạng.' });
  }
  if (!mapped.size) invalid('Không tìm thấy mục nào khớp với yêu cầu. Hãy thử lại.');
  const translated = input.fields.map(source => {
    const row = mapped.get(source.id);
    if (!row) return { id: source.id, warning: 'AI bỏ sót dòng này.' };
    const warning = row.warning || checkTranslation(source.text, row.text);
    // Never return the rejected text, even for display.
    return warning ? { id: source.id, warning } : { id: source.id, text: row.text };
  });
  return { fields: translated, sourceLang: input.sourceLang, targetLang: input.targetLang };
}

export function validateTask(input, value) {
  let json;
  try { json = JSON.parse(value); } catch { invalid('Phản hồi AI chưa hoàn chỉnh. Hãy thử lại.'); }
  return input.target === 'skills' ? suggest(input, json) : translate(input, json);
}
