import { z } from 'zod';
import { HttpError } from '../../middleware/error-handler.js';

const plain = z.string().trim().refine(value => value.isWellFormed() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value));
const input = z.strictObject({
  target: z.literal('summary'),
  content: plain.min(20).max(2000),
  jobTitle: plain.max(256).default(''),
  baseRevision: z.number().int().nonnegative(),
});
const output = z.strictObject({ suggestion: plain.min(10).max(2000).regex(/\p{L}/u) });

export function parseRewrite(body) {
  const result = input.safeParse(body);
  if (!result.success) throw new HttpError(400, 'AI_INVALID_INPUT',
    'Hãy kiểm tra vị trí ứng tuyển và nhập phần giới thiệu từ 20 đến 2.000 ký tự.');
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
