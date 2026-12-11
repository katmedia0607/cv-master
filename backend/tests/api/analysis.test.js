import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';

const app = createApp();
const preview = (path, source, extra = {}) =>
  request(app)
    .post('/api/v1/' + path + '/preview')
    .send({ source, ...extra });
test('ATS scores actual evidence and identifies an exact replacement within the input', async () => {
  const text =
    'Kinh nghiệm\n- Xây dựng API giúp giảm 25% thời gian.\nKỹ năng: Javascript  , SQL\nHọc vấn\nan@example.test\n0900000000';
  const {
    body: { result, digest },
  } = await preview('audits', { type: 'text', text }).expect(200);
  assert.equal(result.components.impact, 100);
  assert.equal(result.components.structure, 100);
  assert.equal(result.issues.length, 1);
  const [issue] = result.issues;
  assert.equal(text.slice(issue.offset, issue.offset + issue.before.length), issue.before);
  assert.equal(issue.after, 'Kỹ năng: JavaScript, SQL');
  assert.match(result.evidence[1].examples[0], /25%/);
  const poor = await preview('audits', { type: 'text', text: 'Sinh viên' }).expect(200);
  assert.ok(result.score > poor.body.result.score);
  assert.notEqual(poor.body.digest, digest);
});
test('JD distinguishes unknown vocabulary, zero matches, aliases and complete tokens', async () => {
  const source = { type: 'text', text: 'Làm việc với ReactJS và NoSQL.' };
  const {
    body: { result },
  } = await preview('jd-matches', source, { jd: 'React và SQL' }).expect(200);
  assert.equal(result.score, 50);
  assert.equal(result.matched[0].name, 'React.js');
  assert.match(result.matched[0].cv, /ReactJS/);
  assert.equal(result.missing[0].name, 'SQL');
  for (const [jd, score] of [
    ['C++', 0],
    ['Công việc thu ngân', null],
  ]) {
    const response = await preview('jd-matches', source, { jd }).expect(200);
    assert.equal(response.body.result.score, score);
  }
  await preview('jd-matches', source, { jd: ' ' }).expect(400);
  await preview('audits', { type: 'text', text: ' ' }).expect(400);
});
