import { z } from 'zod';

const emptyToUndefined = value => typeof value === 'string' && !value.trim() ? undefined : value;
export const aiDefaults = Object.freeze({ model: 'gemini-3.5-flash-lite', dailyLimit: 10, minuteLimit: 3, timeoutMs: 20000 });

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5173),
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().refine((value) => /^postgres(ql)?:\/\//.test(value)).optional(),
  ),
  SESSION_SECRET: z.preprocess(emptyToUndefined, z.string().trim().min(32).optional()),
  GEMINI_API_KEY: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  GEMINI_MODEL: z.preprocess(emptyToUndefined, z.string().trim().regex(/^gemini-[a-z0-9.-]{1,80}$/).optional()),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(10000).optional(),
  AI_MINUTE_LIMIT: z.coerce.number().int().min(1).max(100).optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

export function readConfig(environment = process.env) {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    // Chỉ báo tên biến sai, không in URL có mật khẩu hoặc giá trị bí mật.
    throw new Error(`Cấu hình môi trường không hợp lệ: ${fields.join(', ')}`);
  }

  return Object.freeze({
    nodeEnv: result.data.NODE_ENV,
    host: result.data.HOST,
    port: result.data.PORT,
    databaseUrl: result.data.DATABASE_URL,
    sessionSecret: result.data.SESSION_SECRET,
    ai: Object.freeze({
      apiKey: result.data.GEMINI_API_KEY,
      model: result.data.GEMINI_MODEL ?? aiDefaults.model,
      dailyLimit: result.data.AI_DAILY_LIMIT ?? aiDefaults.dailyLimit,
      minuteLimit: result.data.AI_MINUTE_LIMIT ?? aiDefaults.minuteLimit,
    }),
    trustProxyHops: result.data.TRUST_PROXY_HOPS,
  });
}
