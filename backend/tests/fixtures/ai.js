import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createApp } from '../../src/app.js';
import { migrate } from '../../src/db/migrate.js';

export async function aiFixture(t, geminiFetch, options = {}) {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const schema = 'ai_test_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Pool({ connectionString: url.href });
  url.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: url.href });
  const config = {
    nodeEnv: 'test', databaseUrl: url.href, sessionSecret: randomUUID(),
    ai: { apiKey: 'fixture-only', ...options },
  };
  const app = createApp({ pool, config, geminiFetch });
  t.after(async () => {
    await app.locals.closeAuthStore();
    await pool.end();
    try { await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); }
    finally { await admin.end(); }
  });
  await admin.query('CREATE SCHEMA "' + schema + '"');
  if ((await pool.query('SELECT current_schema()')).rows[0].current_schema !== schema) throw new Error('Unsafe test schema');
  await migrate(pool);
  return { app, pool };
}

export function geminiResponse(suggestion) {
  return geminiJson({ suggestion });
}

export function geminiJson(output) {
  return Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(output) }] } }],
    usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 50 },
  });
}
