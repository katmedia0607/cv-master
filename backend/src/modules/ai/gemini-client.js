import { HttpError } from '../../middleware/error-handler.js';
import { summaryInstructions, experienceInstructions, skillsInstructions, translationInstructions } from './prompts.js';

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

function collection(key, props) {
  return {
    type: 'object', required: [key], properties: {
      [key]: { type: 'array', items: { type: 'object', properties: props, required: Object.keys(props) } },
    },
  };
}

function taskConfig(input) {
  switch (input.target) {
    case 'skills':
      return [skillsInstructions, { jobTitle: input.jobTitle, experience: input.experience, skills: input.skills },
        collection('suggestions', { skill: string, reason: string }), 3072];
    case 'translation':
      return [translationInstructions, { sourceLang: input.sourceLang, targetLang: input.targetLang, fields: input.fields },
        collection('fields', { id: string, text: string }), 12288];
    case 'experience':
      return [experienceInstructions, { role: input.role, bullets: input.bullets }, experienceSchema, 6144];
    default:
      return [summaryInstructions, { content: input.content, jobTitle: input.jobTitle }, summarySchema, 2048];
  }
}

export async function generateContent({ apiKey, model }, input, signal, request = fetch) {
  const [instructions, dataToSend, schema, maxOutputTokens] = taskConfig(input);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    redirect: 'error',
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(dataToSend) }] }],
      generationConfig: {
        maxOutputTokens,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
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
