import { HttpError } from '../../middleware/error-handler.js';
import { summaryInstructions } from './prompts.js';

const tokenCount = value => Number.isSafeInteger(value) && value >= 0 && value < 2 ** 31 ? value : null;

export async function generateSummary({ apiKey, model }, { content, jobTitle }, signal, request = fetch) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    redirect: 'error',
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: summaryInstructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify({ content, jobTitle }) }] }],
      generationConfig: {
        maxOutputTokens: 2048,
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object', properties: { suggestion: { type: 'string' } }, required: ['suggestion'],
        },
      },
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) throw new HttpError(503, 'AI_PROVIDER_LIMIT', 'Dịch vụ AI đang quá tải. Hãy thử lại sau.');
    throw new HttpError(503, 'AI_PROVIDER_ERROR', 'Dịch vụ AI chưa sẵn sàng. Hãy thử lại sau.');
  }
  const data = await response.json().catch(() => null);
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (candidate?.finishReason !== 'STOP' || !Array.isArray(parts)) {
    throw new HttpError(502, 'AI_INVALID_OUTPUT', 'AI chưa tạo được đề xuất hoàn chỉnh. Hãy thử lại.');
  }
  return {
    text: parts.filter(part => !part?.thought && typeof part?.text === 'string').map(part => part.text).join(''),
    tokens: {
      input: tokenCount(data.usageMetadata?.promptTokenCount),
      output: tokenCount(data.usageMetadata?.candidatesTokenCount),
    },
  };
}
