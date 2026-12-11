import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { createApp } from '../../src/app.js';
const app = createApp();
const send = (name, buffer) =>
  request(app).post('/api/v1/imports').query({ name }).type('application/octet-stream').send(buffer);
const fixture = (file) => readFile(new URL('../fixtures/imports/' + file, import.meta.url));

for (const ext of ['txt', 'md', 'json', 'pdf', 'doc', 'docx']) {
  test('reads Vietnamese ' + ext, async () => {
    const buffer = ['pdf', 'doc', 'docx'].includes(ext)
      ? await fixture('sample.' + ext)
      : Buffer.from(
          ext === 'json'
            ? JSON.stringify({ cvData: { name: 'Nguyễn An', skills: ['SQL'] } })
            : 'Nguyễn An\nSQL',
        );
    const { body } = await send('cv.' + ext, buffer).expect(200);
    assert.match(body.text, /Nguyễn An/);
    assert.match(body.text, /SQL/);
  });
}
test('reports image-only PDF, invalid files, encoding and size', async () => {
  const scan = await send('scan.pdf', await fixture('image-only.pdf')).expect(422);
  assert.equal(scan.body.error.code, 'PDF_NEEDS_OCR');
  for (const ext of ['json', 'pdf', 'doc', 'docx'])
    await send('bad.' + ext, Buffer.from('broken')).expect(422);
  await send('bad.txt', Buffer.from([255, 254, 255])).expect(422);
  await send('a.exe', Buffer.from('a')).expect(415);
  await send('large.txt', Buffer.alloc(5 * 1024 * 1024 + 1)).expect(413);
});
