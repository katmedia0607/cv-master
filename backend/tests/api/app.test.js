import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { frontendRoot } from '../../src/config/paths.js';

const app = createApp();

test('health kiểm tra HTTP, không tuyên bố database đã sẵn sàng', async () => {
  const response = await request(app).get('/api/v1/health').expect(200);
  assert.deepEqual(response.body, {
    status: 'ok', service: 'cv-master', scope: 'http-server', database: 'not-checked',
  });
  assert.ok(response.headers['x-request-id']);
  assert.equal(response.headers['x-powered-by'], undefined);
});

test('trả nguyên HTML và toàn bộ CSS/JS địa phương mà HTML đang nạp', async () => {
  const html = await readFile(path.join(frontendRoot, 'index.html'), 'utf8');
  const page = await request(app).get('/').expect(200).expect('Content-Type', /html/);
  assert.equal(page.text, html);
  const assets = [...html.matchAll(/(?:src|href)="(?:\.\/)?((?:css|js)\/[^"?#]+)"/g)].map((match) => match[1]);
  assert.ok(assets.length > 0);
  for (const asset of assets) {
    const response = await request(app).get(`/${asset}`).expect(200);
    assert.equal(response.text, await readFile(path.join(frontendRoot, asset), 'utf8'), asset);
  }
});

test('API không tồn tại trả JSON 404', async () => {
  const response = await request(app).get('/api/v1/unknown').expect(404).expect('Content-Type', /json/);
  assert.equal(response.body.error.code, 'NOT_FOUND');
  assert.equal(response.body.error.requestId, response.headers['x-request-id']);
});

test('chỉ phục vụ file trong thư mục frontend', async () => {
  for (const url of [
    '/backend/src/server.js', '/src/server.js', '/.env', '/backend/.env.example',
    '/package.json', '/README.md', '/backend/migrations/001_auth.sql',
  ]) {
    await request(app).get(url).expect(404);
  }
});

test('JSON lỗi không lộ nội dung người dùng hoặc stack', async () => {
  const response = await request(app).post('/api/v1/unknown')
    .set('Content-Type', 'application/json').send('{"private":"SENSITIVE_FIXTURE"')
    .expect(400);
  assert.equal(response.body.error.code, 'INVALID_JSON');
  assert.ok(!response.text.includes('SENSITIVE_FIXTURE'));
  assert.equal(response.body.error.stack, undefined);
});

test('từ chối request JSON vượt giới hạn', async () => {
  const response = await request(app).post('/api/v1/unknown')
    .send({ text: 'x'.repeat(1024 * 1024) }).expect(413);
  assert.equal(response.body.error.code, 'PAYLOAD_TOO_LARGE');
});
