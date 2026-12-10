import assert from 'node:assert/strict';
import test from 'node:test';
import { readConfig } from '../../src/config/env.js';

test('mặc định giữ origin cũ và không yêu cầu database', () => {
  const config = readConfig({});
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 5173);
  assert.equal(config.databaseUrl, undefined);
});

test('chặn cổng sai và URL database sai mà không tiết lộ giá trị', () => {
  for (const port of ['0', '65536', 'hello', '3.5', '']) {
    assert.throws(() => readConfig({ PORT: port }), /PORT/);
  }
  assert.throws(
    () => readConfig({ DATABASE_URL: 'https://user:SENSITIVE_PASSWORD@example.invalid' }),
    (error) => error.message.includes('DATABASE_URL') && !error.message.includes('SENSITIVE_PASSWORD'),
  );
});

test('đọc cấu hình PostgreSQL mà chưa mở kết nối', () => {
  const config = readConfig({ PORT: '5174', DATABASE_URL: 'postgresql://user:example@127.0.0.1:5432/cv_master' });
  assert.equal(config.port, 5174);
  assert.match(config.databaseUrl, /^postgresql:/);
  assert.equal(readConfig({ DATABASE_URL: '' }).databaseUrl, undefined);
});
