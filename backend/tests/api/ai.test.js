import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { aiFixture, geminiResponse } from '../fixtures/ai.js';
import { readConfig } from '../../src/config/env.js';
import { validateSuggestion } from '../../src/modules/ai/ai-validation.js';

const auth = '/api/v1/auth';
const path = '/api/v1/ai/rewrite';
const usage = '/api/v1/ai/usage';
const payload = {
  target: 'summary', content: 'Em là sinh viên đã làm 2 dự án về lập trình web.',
  jobTitle: 'Thực tập sinh', baseRevision: 9,
};
const result = 'Sinh viên có kinh nghiệm thực hiện 2 dự án lập trình web.';
const integration = { skip: !process.env.TEST_DATABASE_URL, timeout: 15000 };

async function user(app, name = 'Alice') {
  const client = request.agent(app);
  const csrf = async () => (await client.get(auth + '/csrf').expect(200)).body.csrfToken;
  const registerToken = await csrf();
  const registered = await client.post(auth + '/register').set('X-CSRF-Token', registerToken)
    .send({ name, email: name + '@example.test', password: 'Demo login password 2026' }).expect(201);
  const id = registered.body.user.id;
  const token = await csrf();
  return {
    client, id, token,
    post: (body = payload) => client.post(path).set('X-CSRF-Token', token).set('X-Workspace-Account', id).send(body),
  };
}

test('AI configuration defaults and numeric safeguards', () => {
  const { ai } = readConfig({});
  assert.equal(ai.dailyLimit, 10);
  assert.equal(ai.minuteLimit, 3);
  assert.equal(ai.apiKey, undefined);
  assert.throws(() => readConfig({ GEMINI_MODEL: '../endpoint' }));
  assert.throws(() => readConfig({ AI_DAILY_LIMIT: '-1' }));
  for (const suggestion of ['Tăng 42% hiệu quả', 'Tăng 2% năng suất', 'Có 2 dự án và 2 chứng chỉ', 'Không còn số liệu', '<script>2</script>']) {
    assert.throws(() => validateSuggestion(JSON.stringify({ suggestion }), payload.content));
  }
  assert.equal(validateSuggestion(JSON.stringify({ suggestion: 'Tăng trưởng 12,5%.' }), 'Mức tăng 12,5 %.'), 'Tăng trưởng 12,5%.');
});

test('authenticated summary only, CSRF, owner guard, output and minimal usage metadata', integration, async t => {
  const calls = [];
  const { app, pool } = await aiFixture(t, async (url, options) => {
    calls.push({ url, options });
    return geminiResponse(result);
  });
  await request(app).post(path).send(payload).expect(401);
  await request(app).get(usage).expect(401);
  const { client, post, token } = await user(app);
  await client.post(path).send(payload).expect(403);
  await client.post(path).set('X-CSRF-Token', token).set('X-Workspace-Account', 'other').send(payload).expect(409);
  for (const changes of [{ content: ' ' }, { content: 'a'.repeat(2001) }, { target: 'skills' }, { userId: 'other' }, { baseRevision: -2 }]) {
    await post({ ...payload, ...changes }).expect(400);
  }
  assert.equal(calls.length, 0);
  const response = await post().expect(200).expect('Cache-Control', 'no-store');
  assert.equal(response.body.suggestion, result);
  assert.equal(response.body.baseRevision, 9);
  assert.equal(response.body.remainingUsage, 9);
  assert.equal(response.body.limit, 10);
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.ok(!url.includes('fixture-only'));
  assert.equal(options.headers['x-goog-api-key'], 'fixture-only');
  assert.deepEqual(JSON.parse(JSON.parse(options.body).contents[0].parts[0].text),
    { content: payload.content, jobTitle: payload.jobTitle });
  const { rows: [entry] } = await pool.query('SELECT * FROM ai_usage_logs');
  assert.equal(entry.status, 'success');
  assert.equal(entry.input_tokens, 90);
  assert.equal(entry.output_tokens, 50);
  for (const value of [payload.content, result, 'fixture-only', 'Alice']) assert.ok(!JSON.stringify(entry).includes(value));
  const current = (await client.get(usage).expect(200)).body;
  assert.equal(current.used, 1);
  assert.equal(current.remaining, 9);
  assert.match(current.resetAt, /T17:00:00.000Z$/);
  const bob = await user(app, 'Bob');
  assert.equal((await bob.client.get(usage)).body.used, 0);
});

test('fails safely without API key', integration, async t => {
  const { app, pool } = await aiFixture(t, () => assert.fail(), { apiKey: undefined });
  const { post, client } = await user(app);
  assert.equal((await client.get(usage)).body.enabled, false);
  assert.equal((await post().expect(503)).body.error.code, 'AI_NOT_CONFIGURED');
  assert.equal((await pool.query('SELECT id FROM ai_usage_logs')).rowCount, 0);
});

test('invalid responses, changed KPI, errors and timeouts do not consume daily allowance', integration, async t => {
  const errors = [
    () => geminiResponse('Tăng hiệu quả 38%'),
    () => new Response('bad-json'),
    () => new Response('fixture-only', { status: 429 }),
    () => { throw new Error('fixture-only'); },
    (_, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  ];
  const { app, pool } = await aiFixture(t, (...args) => errors.shift()(...args), { minuteLimit: 10, timeoutMs: 80 });
  const { post, client } = await user(app);
  for (const code of [502, 502, 503, 503, 504]) {
    const res = await post().expect(code);
    assert.ok(!res.text.includes('fixture-only'));
  }
  assert.equal((await client.get(usage)).body.remaining, 10);
  assert.equal((await pool.query("SELECT id FROM ai_usage_logs WHERE status = 'failed'")).rowCount, 5);
});

test('concurrent requests, last daily slot, midnight in Vietnam and abandoned slot recovery', integration, async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { app, pool } = await aiFixture(t, async () => {
    entered.resolve();
    await release.promise;
    return geminiResponse(result);
  }, { dailyLimit: 1 });
  const { post, id, client } = await user(app);
  const first = post().expect(200).then(res => res.body);
  try {
    await entered.promise;
    assert.equal((await post().expect(409)).body.error.code, 'AI_BUSY');
  } finally { release.resolve(); }
  assert.equal((await first).remainingUsage, 0);
  assert.equal((await post().expect(429)).body.error.code, 'AI_DAILY_LIMIT');
  await pool.query("UPDATE ai_usage_logs SET created_at = now() - interval '1 day'");
  assert.equal((await client.get(usage)).body.remaining, 1);
  await pool.query(`INSERT INTO ai_usage_logs(user_id,feature,provider,model,status,created_at)
    VALUES ($1,'rewrite_summary','gemini','test','pending',now() - interval '2 minutes')`, [id]);
  await post().expect(200);
  assert.equal((await pool.query("SELECT id FROM ai_usage_logs WHERE status='failed'")).rowCount, 1);
});

test('three requests per minute are independent of the daily quota', integration, async t => {
  const { app } = await aiFixture(t, async () => geminiResponse(result));
  const { post } = await user(app);
  for (let n = 0; n < 3; n++) await post().expect(200);
  assert.equal((await post().expect(429)).body.error.code, 'AI_RATE_LIMIT');
});
