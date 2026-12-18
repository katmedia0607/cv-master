import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { aiFixture, geminiResponse, geminiJson } from '../fixtures/ai.js';
import { readConfig } from '../../src/config/env.js';
import { validateExperience, validateSuggestion } from '../../src/modules/ai/ai-validation.js';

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

const star = {
  target: 'experience', targetId: 'exp-01', role: 'Thực tập sinh', baseRevision: 5,
  bullets: [
    { id: 'b0', text: 'Em đã thêm kiểm tra email trùng, giảm thời gian từ 15 phút xuống 5 phút.' },
    { id: 'b3', text: 'Em tham gia viết tài liệu cài đặt.' },
  ],
};
const rewritten = [
  { id: 'b0', situation: '', task: '', action: 'thêm kiểm tra email trùng', result: 'giảm thời gian từ 15 phút xuống 5 phút',
    suggestion: 'Thêm kiểm tra email trùng, giảm thời gian từ 15 phút xuống 5 phút.' },
  { id: 'b3', situation: '', task: '', action: 'Tham gia viết tài liệu cài đặt', result: '',
    suggestion: 'Tham gia viết tài liệu cài đặt.' },
];
const assess = suggestions => validateExperience(JSON.stringify({ suggestions }), star.bullets);

test('STAR maps reordered responses by ID and quotes evidence from the original text', () => {
  const [one, two] = assess([...rewritten].reverse());
  assert.equal(one.id, 'b0');
  assert.equal(one.evidence.result, rewritten[0].result);
  assert.equal(two.evidence.action, 'tham gia viết tài liệu cài đặt');
  assert.ok(two.missing.includes('result'));
  assert.match(two.question, /ghi nhận/);
  assert.ok(!two.suggestion.includes(two.question));
});

test('STAR rejects missing, duplicate, foreign and malformed rows without exposing them', () => {
  for (const rows of [
    [rewritten[0]], [rewritten[0], rewritten[0]], [...rewritten, rewritten[1]],
    [rewritten[0], { ...rewritten[1], id: 'b2' }],
    ...[{ suggestion: '<b>HTML</b>' }, { suggestion: 'x'.repeat(2001) }, { suggestion: 'a\nb' },
      { path: 'name' }, { action: null }].map(overrides => [rewritten[0], { ...rewritten[1], ...overrides }]),
  ]) assert.throws(() => assess(rows), { code: 'AI_INVALID_OUTPUT' });
});

test('STAR isolates changed numbers, units, directions, authority and invented results per source line', () => {
  for (const suggestion of [
    'Giảm thời gian từ 5 phút xuống 15 phút.', 'Giảm thời gian từ 15 giờ xuống 5 giờ.',
    'Tăng thời gian từ 15 phút lên 5 phút.', 'Giảm thời gian từ 15 phút xuống 5 phút, giảm thêm 45%.',
    'Giảm thời gian từ 15 phút xuống 5%.', 'Giảm thời gian từ 15 phút xuống 5 phút?',
    'Giảm thời gian từ 15 phút xuống 5 phútคร',
  ]) {
    const [bad, good] = assess([{ ...rewritten[0], suggestion }, rewritten[1]]);
    assert.ok(bad.blocked);
    assert.equal(bad.suggestion, undefined);
    assert.equal(good.suggestion, rewritten[1].suggestion);
  }
  for (const overrides of [
    { suggestion: 'Chủ trì viết tài liệu cài đặt.' },
    { suggestion: 'Độc lập phụ trách việc viết tài liệu.' },
    { suggestion: 'Viết tài liệu giúp tiết kiệm công sức.' },
    { result: 'được cả nhóm khen thưởng' }, { action: 'không có bằng chứng' },
    { suggestion: 'Tham gia viết 15 tài liệu và 5 hướng dẫn.' },
  ]) assert.ok(assess([rewritten[0], { ...rewritten[1], ...overrides }])[1].blocked);
});

test('STAR separates measured outcomes from action quotes, never treats goals as results', () => {
  for (const [source, expected] of [
    ['Rà soát 20 trường hợp và phát hiện 3 lỗi trong quá trình kiểm thử.', 'phát hiện 3 lỗi'],
    ['Kiểm tra phản hồi, xử lý được 4 yêu cầu.', 'xử lý được 4 yêu cầu'],
    ['Dự kiến rà soát và phát hiện 3 lỗi.', undefined],
    ['Thêm tính năng để phân loại và xử lý 4 yêu cầu.', undefined],
    ['Đã viết kiểm thử để phát hiện 3 lỗi.', undefined],
  ]) {
    const input = [{ id: 'row', text: source }];
    const action = source.split('để ').at(-1);
    const suggestions = [{ id: 'row', suggestion: source, situation: '', task: '', action, result: '' }];
    const [item] = validateExperience(JSON.stringify({ suggestions }), input);
    assert.equal(item.evidence.result, expected);
    assert.equal(item.missing.includes('result'), !expected);
  }
});

test('STAR authenticated API sends only selected text and role, shares quota with summary', integration, async t => {
  const calls = [];
  const { app, pool } = await aiFixture(t, async (_, options) => {
    calls.push(JSON.parse(options.body));
    return geminiJson({ suggestions: rewritten });
  }, { dailyLimit: 1 });
  const { client, post, token } = await user(app);
  await request(app).post(path).send(star).expect(401);
  await client.post(path).send(star).expect(403);
  await client.post(path).set('X-CSRF-Token', token).set('X-Workspace-Account', 'other').send(star).expect(409);
  const bullets = (count, size) => Array.from({ length: count }, (_, n) => ({ id: 'b' + n, text: 'a'.repeat(size) }));
  for (const changes of [
    { role: 'z'.repeat(513) }, { company: 'Private' }, { period: '2026' }, { targetId: '' }, { baseRevision: -1 },
    { bullets: [] }, { bullets: bullets(6, 5) }, { bullets: bullets(1, 2001) }, { bullets: bullets(5, 801) },
    { bullets: [star.bullets[1], star.bullets[1]] }, { bullets: [{ id: 'b0', text: '  ' }] },
    { bullets: [{ id: 'b0', text: 'one\ntwo' }] }, { bullets: [{ id: 'b0', text: 'demo', email: 'private' }] },
  ]) await post({ ...star, ...changes }).expect(400);
  assert.equal(calls.length, 0);
  const { body } = await post(star).expect(200).expect('Cache-Control', 'no-store');
  assert.equal(body.targetId, star.targetId);
  assert.equal(body.baseRevision, star.baseRevision);
  assert.equal(body.suggestions[1].suggestion, rewritten[1].suggestion);
  assert.equal(body.remainingUsage, 0);
  assert.deepEqual(JSON.parse(calls[0].contents[0].parts[0].text), { role: star.role, bullets: star.bullets });
  assert.equal((await post().expect(429)).body.error.code, 'AI_DAILY_LIMIT');
  assert.equal((await client.get(usage)).body.used, 1);
  const { rows } = await pool.query('SELECT * FROM ai_usage_logs');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].feature, 'rewrite_experience');
  for (const value of [star.role, star.targetId, star.bullets[0].text, rewritten[0].suggestion, 'fixture-only'])
    assert.ok(!JSON.stringify(rows).includes(value));
});

test('STAR failed batches do not consume daily quota and a successful partial batch consumes one', integration, async t => {
  const bad = rewritten.map(row => ({ ...row, suggestion: 'Thêm 65% hiệu quả.' }));
  const answers = [[rewritten[0]], bad, [bad[0], rewritten[1]]];
  const { app, pool } = await aiFixture(t, async () => geminiJson({ suggestions: answers.shift() }));
  const { post, client } = await user(app);
  assert.equal((await post(star).expect(502)).body.error.code, 'AI_INVALID_OUTPUT');
  assert.equal((await post(star).expect(502)).body.error.code, 'AI_UNSAFE_EXPERIENCE');
  assert.equal((await client.get(usage)).body.remaining, 10);
  const { body } = await post(star).expect(200);
  assert.equal(body.remainingUsage, 9);
  assert.ok(body.suggestions[0].blocked);
  assert.equal(body.suggestions[0].suggestion, undefined);
  assert.equal(body.suggestions[1].suggestion, rewritten[1].suggestion);
  assert.equal((await post().expect(429)).body.error.code, 'AI_RATE_LIMIT');
  assert.equal((await pool.query("SELECT * FROM ai_usage_logs WHERE status='failed'")).rowCount, 2);
});

test('STAR accepts exactly 5 lines and 4,000 characters, blocks summary while busy and spends the last daily slot once', integration, async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const bullets = Array.from({ length: 5 }, (_, i) => ({ id: 'x' + i, text: 'a'.repeat(800) }));
  const ready = bullets.map(({ id }) => ({
    id, suggestion: 'a'.repeat(800), situation: '', task: '', action: 'aa', result: '',
  }));
  let calls = 0;
  const { app, pool } = await aiFixture(t, async () => {
    calls++;
    entered.resolve();
    await release.promise;
    return geminiJson({ suggestions: ready });
  }, { dailyLimit: 1 });
  const { post } = await user(app);
  await post({ ...star, bullets: [{ ...bullets[0], text: 'a'.repeat(801) }, ...bullets.slice(1)] }).expect(400);
  const first = post({ ...star, bullets }).expect(200).then(res => res.body);
  try {
    await entered.promise;
    assert.equal((await post().expect(409)).body.error.code, 'AI_BUSY');
  } finally { release.resolve(); }
  const output = await first;
  assert.equal(output.suggestions.length, 5);
  assert.equal(output.remainingUsage, 0);
  await post(star).expect(429);
  assert.equal(calls, 1);
  assert.equal((await pool.query("SELECT * FROM ai_usage_logs WHERE status='success'")).rowCount, 1);
});
