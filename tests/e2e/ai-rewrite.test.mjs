import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { chromium } from 'playwright';
import { aiFixture, geminiResponse } from '../../backend/tests/fixtures/ai.js';

const source = 'Em là sinh viên ngành Công nghệ thông tin muốn tìm chỗ thực tập lập trình web.';
const proposal = 'Sinh viên ngành Công nghệ thông tin đang tìm cơ hội thực tập lập trình web.';

test('summary rewrite in Chrome and PostgreSQL', { timeout: 65000 }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for E2E tests');
  let answer = () => geminiResponse(proposal);
  const { app, pool } = await aiFixture(t, async (_, options) => answer(options), { minuteLimit: 30 });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
    const context = await browser.newContext({ colorScheme: 'light' });
    context.setDefaultTimeout(6000);
    await context.route('https://**/*', route => route.abort());
    await context.addInitScript(() => { window.tailwind = {}; });
    const page = await context.newPage();
    const errors = [];
    context.on('weberror', event => errors.push(event.error().message));
    page.on('dialog', dialog => dialog.accept());
    const $ = css => page.locator(css);
    const trigger = $('#ai-summary-button');
    const input = $('#inp-summary');
    const modal = $('#ai-rewrite-dialog');
    const status = $('#ai-summary-status');
    const waitForNoPending = async () => {
      for (let n = 0; n < 60; n++) {
        if (!(await pool.query("SELECT id FROM ai_usage_logs WHERE status='pending'")).rowCount) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.fail('AI reservation not released');
    };
    await page.goto(origin);
    await $('#tab-builder').click();

    await t.test('guest is directed to login with the red notice and their draft survives', async () => {
      await input.fill(source);
      await trigger.click();
      const notice = $('#account-page-description.login-notice');
      assert.equal(await notice.innerText(), 'Vui lòng đăng nhập để sử dụng tính năng AI.');
      assert.equal(await notice.evaluate(el => getComputedStyle(el).color), 'rgb(185, 28, 28)');
      assert.equal(new URL(page.url()).hash, '#login');
      await $('#account-back').click();
      assert.equal(await input.inputValue(), source);
      await $('#tab-home').click();
      await $('#view-home [data-account-open="register"]').click();
      await $('#account-full-name').fill('QA Demo');
      await $('#account-email').fill('ai-demo@example.test');
      await $('#account-password').fill('Demo password for testing');
      await $('#account-confirm').fill('Demo password for testing');
      await $('#account-submit').click();
      await $('#account-form').waitFor({ state: 'hidden' });
      await $('#tab-builder').click();
    });

    await t.test('invalid text, cancel comparison, regenerate, keyboard, mobile and dark theme', async () => {
      await input.fill('');
      await trigger.click();
      await status.filter({ hasText: '20 đến 2.000' }).waitFor();
      assert.equal((await pool.query('SELECT id FROM ai_usage_logs')).rowCount, 0);
      await input.fill(source);
      const sent = page.waitForRequest('**/api/v1/ai/rewrite');
      await trigger.click();
      await modal.waitFor();
      assert.deepEqual(Object.keys((await sent).postDataJSON()).sort(), ['baseRevision', 'content', 'jobTitle', 'target']);
      assert.equal(await $('#ai-original').innerText(), source);
      assert.equal(await $('#ai-suggestion').innerText(), proposal);
      assert.match(await $('#ai-remaining').innerText(), /9\/10/);
      await $('#ai-dismiss').click();
      assert.equal(await input.inputValue(), source);
      await $('#theme-toggle').click();
      await trigger.click();
      await modal.waitFor();
      await page.setViewportSize({ width: 360, height: 550 });
      await $('#ai-regenerate').click();
      await $('#ai-remaining').filter({ hasText: '7/10' }).waitFor();
      assert.equal(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      assert.equal(await $('#ai-apply').isEnabled(), true);
      await page.keyboard.press('Escape');
      assert.equal(await input.inputValue(), source);
      await page.setViewportSize({ width: 1280, height: 820 });
    });

    await t.test('rejects invented numbers and retains the draft on network failure', async () => {
      answer = () => geminiResponse('Doanh số tăng 38%.');
      await trigger.click();
      await status.filter({ hasText: 'số liệu' }).waitFor();
      await page.route('**/api/v1/ai/rewrite', route => route.abort(), { times: 1 });
      await trigger.click();
      await status.filter({ hasText: 'kiểm tra mạng' }).waitFor();
      assert.equal(await input.inputValue(), source);
    });

    await t.test('cancellation and editing while waiting release the pending slot', async () => {
      for (const action of ['cancel', 'edit']) {
        const started = Promise.withResolvers();
        answer = ({ signal }) => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
          started.resolve();
        });
        await trigger.click();
        await started.promise;
        assert.equal(await trigger.isDisabled(), true);
        if (action === 'cancel') await $('#ai-summary-cancel').click();
        else await input.fill(source + ' Nội dung mới.');
        await waitForNoPending();
        assert.equal(await modal.isVisible(), false);
        assert.equal(await trigger.isEnabled(), true);
      }
      assert.match(await input.inputValue(), /Nội dung mới/);
      assert.equal((await pool.query("SELECT id FROM ai_usage_logs WHERE status='cancelled'")).rowCount, 2);
    });

    await t.test('shared review supports single-step undo for the summary without spending quota', async () => {
      answer = () => geminiResponse(proposal);
      await input.fill(source);
      await trigger.click();
      await modal.waitFor();
      const count = async () => (await pool.query('SELECT id FROM ai_usage_logs')).rowCount;
      const before = await count();
      assert.ok(await $('#ai-apply').isEnabled());
      await $('#ai-apply').click();
      await $('#ai-undo').waitFor();
      assert.equal(await input.inputValue(), proposal);
      await $('#ai-undo').click();
      await $('#ai-undo').waitFor({ state: 'detached' });
      assert.equal(await input.inputValue(), source);
      assert.ok((await $('#a4-cv-sheet').textContent()).includes(source));
      assert.equal(await count(), before);
    });

    await t.test('apply updates preview and the saved document only on acceptance', async () => {
      answer = () => geminiResponse(proposal);
      await input.fill(source);
      await trigger.click();
      await modal.waitFor();
      assert.equal(await input.inputValue(), source);
      await $('#ai-apply').click();
      await modal.waitFor({ state: 'hidden' });
      assert.equal(await input.inputValue(), proposal);
      assert.ok((await $('#a4-cv-sheet').textContent()).includes(proposal));
      await $('#open-saved-resumes').click();
      await $('#saved-resume-label').fill('Bản kiểm thử AI');
      await page.getByRole('button', { name: 'Lưu bản mới' }).click();
      await $('#saved-resume-current').filter({ hasText: 'Bản kiểm thử AI' }).waitFor();
      await page.getByRole('button', { name: 'Đóng CV đã lưu' }).click();
      await input.fill(source);
      await $('#open-saved-resumes').click();
      await page.getByRole('button', { name: 'Mở CV Bản kiểm thử AI', exact: true }).click();
      await $('#saved-resumes-dialog').waitFor({ state: 'hidden' });
      assert.equal(await input.inputValue(), proposal);
    });

    await t.test('autosaving the source while waiting does not invalidate the same content', async () => {
      await $('#open-saved-resumes').click();
      await $('#resume-autosave').check();
      await page.getByRole('button', { name: 'Đóng CV đã lưu' }).click();
      const release = Promise.withResolvers();
      answer = async () => { await release.promise; return geminiResponse(proposal); };
      const saved = page.waitForResponse(res => res.request().method() === 'PUT' && res.url().includes('/resumes/'));
      await input.fill(source);
      await trigger.click();
      try {
        assert.equal((await saved).status(), 200);
        await $('#resume-sync-status').filter({ hasText: 'Đã lưu vào tài khoản' }).waitFor();
      } finally { release.resolve(); }
      await modal.waitFor();
      const updated = page.waitForResponse(res => res.request().method() === 'PUT' && res.url().includes('/resumes/'));
      await $('#ai-apply').click();
      assert.equal((await updated).status(), 200);
      assert.equal((await pool.query('SELECT document FROM resumes')).rows[0].document.cvData.summary, proposal);
    });

    await t.test('a change saved by a different tab still prevents applying the old suggestion', async () => {
      answer = () => geminiResponse('Sinh viên tìm vị trí thực tập phát triển web.');
      await trigger.click();
      await modal.waitFor();
      await pool.query('UPDATE resumes SET version = version + 1');
      await $('#ai-apply').click();
      await $('#ai-rewrite-message').filter({ hasText: 'Phiên bản CV đã thay đổi' }).waitFor();
      assert.equal(await input.inputValue(), proposal);
      await $('#ai-dismiss').click();
    });

    await t.test('changing sessions clears an open suggestion and its original', async () => {
      await trigger.click();
      await modal.waitFor();
      const other = await context.newPage();
      await other.goto(origin);
      await other.locator('#sidebar-user-name').filter({ hasText: 'QA Demo' }).waitFor();
      await other.locator('#header-account').click();
      await other.locator('#account-logout').click();
      await modal.waitFor({ state: 'hidden' });
      assert.equal(await $('#ai-original').textContent(), '');
      assert.equal(await $('#ai-suggestion').textContent(), '');
      assert.equal(await input.inputValue(), source);
      await other.close();
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
