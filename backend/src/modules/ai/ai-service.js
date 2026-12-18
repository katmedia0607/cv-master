import { HttpError } from '../../middleware/error-handler.js';
import { finishRewrite, readUsage, reserveRewrite } from './ai-repository.js';
import { parseRewrite, validateSuggestion, validateExperience } from './ai-validation.js';
import { generateRewrite } from './gemini-client.js';

export async function rewrite({ pool, ai, request }, userId, body, signal) {
  const input = parseRewrite(body);
  if (!ai.apiKey) throw new HttpError(503, 'AI_NOT_CONFIGURED', 'Tính năng AI chưa được cấu hình. Bạn vẫn có thể tự chỉnh sửa CV.');
  const experience = input.target === 'experience';
  const id = await reserveRewrite(pool, userId, ai, experience ? 'rewrite_experience' : 'rewrite_summary');
  const deadline = AbortSignal.timeout(ai.timeoutMs);
  const stop = AbortSignal.any([signal, deadline]);
  let output, tokens;
  try {
    stop.throwIfAborted();
    const result = await generateRewrite(ai, input, stop, request);
    stop.throwIfAborted();
    tokens = result.tokens;
    output = experience
      ? { targetId: input.targetId, suggestions: validateExperience(result.text, input.bullets) }
      : { suggestion: validateSuggestion(result.text, input.content) };
  } catch (error) {
    await finishRewrite(pool, id, signal.aborted ? 'cancelled' : 'failed', tokens);
    if (signal.aborted) return null;
    if (deadline.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'AI phản hồi quá chậm. Hãy thử lại.');
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, 'AI_UNAVAILABLE', 'Không kết nối được dịch vụ AI. Hãy thử lại sau.');
  }
  await finishRewrite(pool, id, 'success', tokens);
  const usage = await readUsage(pool, userId, ai.dailyLimit);
  return {
    target: input.target, baseRevision: input.baseRevision, ...output,
    remainingUsage: usage.remaining, limit: usage.limit, resetAt: usage.resetAt,
  };
}
