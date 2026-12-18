import { HttpError } from '../../middleware/error-handler.js';
import { summaryInstructions, experienceInstructions } from './prompts.js';

const tokenCount = value => Number.isSafeInteger(value) && value >= 0 && value < 2 ** 31 ? value : null;

const string = { type: 'string' };
const summarySchema = { type: 'object', properties: { suggestion: string }, required: ['suggestion'] };
const fields = { id: string, suggestion: string, situation: string, task: string, action: string, result: string };
const experienceSchema = {
  type: 'object', required: ['suggestions'],
  properties: { suggestions: {
    type: 'array', items: { type: 'object', properties: fields, required: Object.keys(fields) },
  } },
};

export async function generateRewrite({ apiKey, model }, input, signal, request = fetch) {
  const experience = input.target === 'experience';
  const dataToSend = experience
    ? { role: input.role, bullets: input.bullets }
    : { content: input.content, jobTitle: input.jobTitle };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    redirect: 'error',
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: experience ? experienceInstructions : summaryInstructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(dataToSend) }] }],
      generationConfig: {
        maxOutputTokens: experience ? 6144 : 2048,
        responseMimeType: 'application/json',
        responseJsonSchema: experience ? experienceSchema : summarySchema,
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
