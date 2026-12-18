import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { chromium } from 'playwright';
import { aiFixture, geminiJson, geminiResponse } from '../../backend/tests/fixtures/ai.js';

const original = 'Em đã viết tài liệu.\n\nNội dung riêng giữ tại máy.\nEm sửa 3 lỗi.';
const edited = 'Viết tài liệu.\n\nNội dung riêng giữ tại máy.\nSửa 3 lỗi.';
const responses = [
  { id: 'b2', situation: '', task: '', action: 'sửa 3 lỗi', result: '', suggestion: 'Sửa 3 lỗi.' },
  { id: 'b0', situation: '', task: '', action: 'viết tài liệu', result: '', suggestion: 'Viết tài liệu.' },
];
const success = () => geminiJson({ suggestions: responses });

test('shared review, STAR and undo in Chrome', { timeout: 80000 }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  let answer = success;
  const { app, pool } = await aiFixture(t, (_, options) => answer(options), { dailyLimit: 40, minuteLimit: 50 });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  const errors = [];
  try {
    const context = await browser.newContext({ colorScheme: 'light' });
    context.setDefaultTimeout(5500);
    context.on('weberror', event => errors.push(event.error().message));
    await context.route('https://**/*', route => route.abort());
    await context.addInitScript(() => { window.tailwind = {}; });
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    const $ = selector => page.locator(selector);
    const button = $('[data-star="0"]');
    const input = $('#experience-editor-list textarea').first();
    const status = $('.star-status').first();
    const pick = $('#star-picker');
    const modal = $('#ai-rewrite-dialog');
    const send = $('#star-send');
    const checks = $('.ai-row-label input');
    const action = $('#ai-apply');
    const undo = $('#ai-undo');
    const count = async () => (await pool.query('SELECT id FROM ai_usage_logs')).rowCount;
    const saved = async () => (await pool.query('SELECT document FROM resumes')).rows[0].document.cvData.experiences[0].bullets;
    const put = () => page.waitForResponse(res => res.request().method() === 'PUT' && res.url().includes('/resumes/'));
    async function choose() {
      await button.click();
      await pick.waitFor();
      await $('#star-lines input').nth(1).uncheck();
    }
    async function review() {
      await choose();
      await send.click();
      await modal.waitFor();
    }
    async function applyBoth() {
      await checks.first().check();
      await checks.last().check();
      await action.click();
      await modal.waitFor({ state: 'hidden' });
      await undo.waitFor();
    }
    await page.goto(origin);
    await $('#tab-builder').click();

    await t.test('guest login keeps the CV and does not call AI', async () => {
      await input.fill(original);
      await button.click();
      await $('#account-page-description.login-notice').filter({ hasText: 'sử dụng tính năng AI' }).waitFor();
      assert.equal(new URL(page.url()).hash, '#login');
      await $('#account-back').click();
      assert.equal(await input.inputValue(), original);
      await $('#tab-home').click();
      await $('#view-home [data-account-open="register"]').click();
      await $('#account-full-name').fill('STAR Test');
      await $('#account-email').fill('star-test@example.test');
      await $('#account-password').fill('Demo password for testing');
      await $('#account-confirm').fill('Demo password for testing');
      await $('#account-submit').click();
      await $('#account-form').waitFor({ state: 'hidden' });
      await $('#tab-builder').click();
      assert.equal(await count(), 0);
    });

    await t.test('check limits and select only the intended source lines', async () => {
      await input.fill('');
      await button.click();
      await status.filter({ hasText: 'ít nhất một' }).waitFor();
      await input.fill(Array(6).fill('Viết báo cáo.').join('\n'));
      await button.click();
      assert.equal(await $('#star-lines input:checked').count(), 5);
      await $('#star-lines input').last().check();
      assert.ok(await send.isDisabled());
      await page.keyboard.press('Escape');
      await input.fill(['x'.repeat(2001), 'a'.repeat(2000), 'b'.repeat(2000), 'c'].join('\n'));
      await button.click();
      assert.ok(await $('#star-lines input').first().isDisabled());
      await $('#star-lines input').last().check();
      assert.ok(await send.isDisabled());
      await $('#star-close').click();
      await input.fill(original);
      await button.click();
      await pick.waitFor();
      await $('#star-cancel').click();
      assert.equal(await input.inputValue(), original);
      assert.equal(await count(), 0);
    });

    await t.test('review in source order, safe text, no writes on ESC or retry and no private fields', async () => {
      const before = await $('#a4-cv-sheet').textContent();
      const sent = page.waitForRequest('**/api/v1/ai/rewrite');
      await review();
      const body = (await sent).postDataJSON();
      assert.deepEqual(Object.keys(body).sort(), ['baseRevision','bullets','role','target','targetId']);
      assert.deepEqual(body.bullets, [{ id: 'b0', text: 'Em đã viết tài liệu.' }, { id: 'b2', text: 'Em sửa 3 lỗi.' }]);
      assert.equal(await $('#ai-original').innerText(), body.bullets[0].text);
      assert.equal(await $('#ai-suggestion').innerText(), responses[1].suggestion);
      assert.equal(await $('.ai-after strong').innerText(), '3');
      assert.match(await $('.ai-reason').first().innerText(), /chưa nhận diện được.*kết quả/);
      assert.match(await $('.ai-question').first().innerText(), /thay đổi/);
      assert.ok(await action.isDisabled());
      await checks.first().check();
      assert.equal(await action.innerText(), 'Áp dụng 1 mục');
      assert.equal(await input.inputValue(), original);
      assert.equal(await $('#a4-cv-sheet').textContent(), before);
      await $('#ai-regenerate').click();
      await $('#ai-remaining').filter({ hasText: '38/40' }).waitFor();
      assert.equal(await $('.ai-row-label input:checked').count(), 0);
      await page.keyboard.press('Escape');
      assert.equal(await input.inputValue(), original);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.star), '0');
    });

    await t.test('mobile dark mode, locked unsafe row, partial apply and one undo cost no extra request', async () => {
      answer = () => geminiJson({ suggestions: [{ ...responses[0], suggestion: 'Sửa 30 lỗi.' }, responses[1]] });
      await $('#theme-toggle').click();
      await page.setViewportSize({ width: 360, height: 560 });
      await choose();
      assert.ok(await pick.evaluate(el => el.scrollWidth <= el.clientWidth));
      await send.click();
      await modal.waitFor();
      assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.ok(await checks.last().isDisabled());
      assert.ok(!(await modal.textContent()).includes('30 lỗi'));
      assert.ok(await action.isDisabled());
      await checks.first().check();
      const calls = await count();
      await action.click();
      await undo.waitFor();
      assert.equal(await input.inputValue(), original.replace('Em đã viết', 'Viết'));
      assert.ok((await $('#a4-cv-sheet').textContent()).includes('Viết tài liệu.'));
      await undo.click();
      await undo.waitFor({ state: 'detached' });
      assert.equal(await input.inputValue(), original);
      assert.equal(await count(), calls);
      answer = success;
      await page.setViewportSize({ width: 1300, height: 880 });
    });

    await t.test('follow-up closes without applying and moves the caret to the chosen source line', async () => {
      await review();
      await checks.first().check();
      await $('.ai-edit-source').last().click();
      assert.equal(await input.inputValue(), original);
      assert.ok(await input.evaluate(el => document.activeElement === el && el.selectionStart === el.value.length));
      assert.equal(await modal.isVisible(), false);
      assert.equal(await undo.count(), 0);
    });

    await t.test('network failure, malformed response and forged target do not change the source', async () => {
      await page.route('**/api/v1/ai/rewrite', route => route.abort(), { times: 1 });
      await choose();
      await send.click();
      await status.filter({ hasText: 'kiểm tra mạng' }).waitFor();
      answer = () => geminiJson({ suggestions: responses.slice(1) });
      await choose();
      await send.click();
      await status.filter({ hasText: 'không khớp' }).waitFor();
      await page.route('**/api/v1/ai/rewrite', route => route.fulfill({
        json: { ...route.request().postDataJSON(), targetId: 'wrong', suggestions: responses },
      }), { times: 1 });
      await choose();
      await send.click();
      await status.filter({ hasText: 'Gợi ý không khớp' }).waitFor();
      assert.equal(await input.inputValue(), original);
      assert.equal(await modal.isVisible(), false);
      answer = success;
    });

    await t.test('cancel, reorder and remove while pending release the request and never target another job', async () => {
      for (const mode of ['cancel', 'reorder', 'remove']) {
        const begun = Promise.withResolvers();
        answer = ({ signal }) => new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          begun.resolve();
        });
        if (mode !== 'cancel') {
          await page.evaluate(() => addExperienceItem());
          await input.fill(original);
        }
        await choose();
        await send.click();
        await begun.promise;
        if (mode === 'cancel') await $('.star-stop').first().click();
        if (mode === 'reorder') await page.evaluate(() => {
          cvData.experiences.reverse();
          renderExperienceEditors();
          renderA4CV();
        });
        if (mode === 'remove') await page.evaluate(() => removeExperienceItem(0));
        for (let i=0; i<60; i++) {
          if (!(await pool.query("SELECT id FROM ai_usage_logs WHERE status='pending'")).rowCount) break;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.equal((await pool.query("SELECT id FROM ai_usage_logs WHERE status='pending'")).rowCount, 0);
        assert.equal(await modal.isVisible(), false);
        assert.equal(await undo.count(), 0);
      }
      assert.equal((await pool.query("SELECT id FROM ai_usage_logs WHERE status='cancelled'")).rowCount, 3);
      answer = success;
      await input.fill(original);
    });

    await t.test('a change in another field invalidates a review, even when the change is reverted', async () => {
      await review();
      await checks.first().check();
      await page.evaluate(() => {
        const name = cvData.name;
        updatePersonal('name', 'Tạm thay đổi');
        updatePersonal('name', name);
      });
      await modal.waitFor({ state: 'hidden' });
      assert.equal(await input.inputValue(), original);
      assert.equal(await undo.count(), 0);
    });

    await t.test('double submit and double apply cannot start two requests or commit twice', async () => {
      const before = await count();
      await choose();
      await send.evaluate(button => { button.click(); button.click(); });
      await modal.waitFor();
      assert.equal(await count(), before + 1);
      await checks.first().check();
      const delayed = Promise.withResolvers();
      const arrived = Promise.withResolvers();
      let checksMade = 0;
      const intercept = async route => {
        checksMade++;
        arrived.resolve();
        await delayed.promise;
        await route.continue();
      };
      await page.route('**/api/v1/ai/usage', intercept);
      try {
        await action.evaluate(button => { button.click(); button.click(); });
        await arrived.promise;
        assert.ok(await action.isDisabled());
        assert.equal(await input.inputValue(), original);
      } finally { delayed.resolve(); }
      await undo.waitFor();
      assert.equal(checksMade, 1);
      await page.unroute('**/api/v1/ai/usage', intercept);
      await undo.click();
      await undo.waitFor({ state: 'detached' });
      assert.equal(await input.inputValue(), original);
    });

    await t.test('atomic apply, autosave, undo, later edit invalidates undo', async () => {
      await $('#open-saved-resumes').click();
      await $('#saved-resume-label').fill('CV thử STAR');
      await page.getByRole('button', { name: 'Lưu bản mới' }).click();
      await $('#saved-resume-current').filter({ hasText: 'CV thử STAR' }).waitFor();
      await $('#resume-autosave').check();
      await page.getByRole('button', { name: 'Đóng CV đã lưu' }).click();
      await review();
      assert.match(await $('#ai-review-context').innerText(), /CV thử STAR/);
      const savedOriginal = await saved();
      const update = put();
      await applyBoth();
      assert.equal(await input.inputValue(), edited);
      assert.equal((await update).status(), 200);
      assert.deepEqual(await saved(), edited.split('\n').filter(Boolean));
      const revert = put();
      await undo.click();
      assert.equal((await revert).status(), 200);
      assert.deepEqual(await saved(), savedOriginal);
      assert.equal(await input.inputValue(), original);
      await review();
      await applyBoth();
      await input.fill('Người dùng tự sửa sau khi áp dụng.');
      assert.equal(await undo.count(), 0);
      await input.fill(original);
    });

    await t.test('cross-tab version conflicts block both undo and apply', async () => {
      await review();
      const savedAfter = put();
      await applyBoth();
      assert.equal((await savedAfter).status(), 200);
      await pool.query('UPDATE resumes SET version = version + 1');
      await undo.click();
      await $('.ai-undo span').filter({ hasText: 'Phiên bản CV đã thay đổi' }).waitFor();
      assert.equal(await input.inputValue(), edited);
      await review();
      await checks.first().check();
      await action.click();
      await $('#ai-rewrite-message').filter({ hasText: 'Phiên bản CV đã thay đổi' }).waitFor();
      assert.equal(await input.inputValue(), edited);
      await $('#ai-dismiss').click();
    });

    await t.test('logout in another tab clears STAR text, controls and undo', async () => {
      await review();
      const other = await context.newPage();
      await other.goto(origin);
      await other.locator('#sidebar-user-name').filter({ hasText: 'STAR Test' }).waitFor();
      await other.locator('#header-account').click();
      await other.locator('#account-logout').click();
      await modal.waitFor({ state: 'hidden' });
      assert.equal(await $('#ai-review-context').textContent(), '');
      assert.equal(await $('#ai-original').textContent(), '');
      assert.equal(await $('#star-lines').textContent(), '');
      assert.equal(await undo.count(), 0);
      await other.close();
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
