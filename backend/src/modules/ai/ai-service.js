import { HttpError } from '../../middleware/error-handler.js';
import { finishUsage, readUsage, reserveUsage } from './ai-repository.js';
import { parseRewrite, validateSuggestion, validateExperience } from './ai-validation.js';
import { generateContent } from './gemini-client.js';
import { parseTask, validateTask } from './ai-tasks.js';

export async function runAi(task, { pool, ai, request }, userId, body, signal) {
  const input = task === 'rewrite' ? parseRewrite(body) : parseTask(task, body);
  if (!ai.apiKey) throw new HttpError(503, 'AI_NOT_CONFIGURED', 'Tính năng AI chưa được cấu hình. Bạn vẫn có thể tự chỉnh sửa CV.');
  const experience = input.target === 'experience';
  const feature = task === 'rewrite' ? (experience ? 'rewrite_experience' : 'rewrite_summary')
    : task === 'skills' ? 'suggest_skills' : 'translate_cv';
  const id = await reserveUsage(pool, userId, ai, feature);
  const deadline = AbortSignal.timeout(ai.timeoutMs);
  const stop = AbortSignal.any([signal, deadline]);
  let output, tokens;
  try {
    stop.throwIfAborted();
    const result = await generateContent(ai, input, stop, request);
    stop.throwIfAborted();
    tokens = result.tokens;
    output = task !== 'rewrite' ? validateTask(input, result.text) : experience
      ? { targetId: input.targetId, suggestions: validateExperience(result.text, input.bullets) }
      : { suggestion: validateSuggestion(result.text, input.content) };
  } catch (error) {
    await finishUsage(pool, id, signal.aborted ? 'cancelled' : 'failed', tokens);
    if (signal.aborted) return null;
    if (deadline.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'AI phản hồi quá chậm. Hãy thử lại.');
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, 'AI_UNAVAILABLE', 'Không kết nối được dịch vụ AI. Hãy thử lại sau.');
  }
  // A batch with no usable translation still lets the user correct the source manually.
  const noTranslation = task === 'translate' && output.fields.every(field => field.warning);
  await finishUsage(pool, id, noTranslation ? 'failed' : 'success', tokens);
  const usage = await readUsage(pool, userId, ai.dailyLimit);
  return {
    target: input.target, baseRevision: input.baseRevision, ...output,
    remainingUsage: usage.remaining, limit: usage.limit, resetAt: usage.resetAt,
  };
}
