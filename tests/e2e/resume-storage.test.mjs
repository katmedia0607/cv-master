import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import pg from 'pg';
import { createApp } from '../../backend/src/app.js';
import { migrate } from '../../backend/src/db/migrate.js';

const password = 'Temporary QA password 2026';
const email = 'resume-owner@example.test';

async function builder(page, origin) {
  await page.goto(origin);
  await page.locator('#tab-builder').click();
  await page.locator('#inp-name').waitFor();
}

async function accountForm(page, action, address, name) {
  await page.locator('#tab-home').click();
  await page.locator('#view-home [data-account-open="' + action + '"]').click();
  if (name) {
    await page.locator('#account-full-name').fill(name);
    await page.locator('#account-confirm').fill(password);
  }
  await page.locator('#account-email').fill(address);
  await page.locator('#account-password').fill(password);
  await page.locator('#account-submit').click();
  await page.locator('#account-form').waitFor({ state: 'hidden' });
  await page.locator('#tab-builder').click();
}

async function library(page) {
  await page.locator('#open-saved-resumes').click();
  await page.waitForSelector('#saved-resume-fields:enabled:visible');
}

const closeLibrary = page => page.getByRole('button', { name: 'Đóng CV đã lưu' }).click();
const responseFor = (page, method) => page.waitForResponse(response =>
  response.url().includes('/api/v1/resumes') && response.request().method() === method);

async function saveAs(page, label) {
  await page.locator('#saved-resume-label').fill(label);
  const response = responseFor(page, 'POST');
  await page.getByRole('button', { name: 'Lưu bản mới' }).click();
  const result = await response;
  assert.equal(result.status(), 201);
  await page.locator('#saved-resume-current').filter({ hasText: label }).waitFor();
  return (await result.json()).resume;
}

async function openSaved(page, label) {
  await library(page);
  await page.getByRole('button', { name: 'Mở CV ' + label, exact: true }).click();
  await page.locator('#saved-resumes-dialog').waitFor({ state: 'hidden' });
}

async function optIn(page) {
  await library(page);
  await page.locator('#resume-autosave').check();
  await closeLibrary(page);
}

async function synced(page) {
  await page.locator('#resume-sync-status').filter({ hasText: 'Đã lưu vào tài khoản' }).waitFor();
}

test('CV storage in Chromium with PostgreSQL', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to a test PostgreSQL database.');
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const schema = 'cv_browser_' + randomUUID().replaceAll('-', '');
  const scoped = new URL(process.env.TEST_DATABASE_URL);
  scoped.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: scoped.href });
  let server, app, browser;
  t.after(async () => {
    await browser?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await app?.locals.closeAuthStore();
    await pool.end();
    try { await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); }
    finally { await admin.end(); }
  });
  await admin.query('CREATE SCHEMA "' + schema + '"');
  await migrate(pool);
  app = createApp({ pool, config: { nodeEnv: 'test', databaseUrl: scoped.href, sessionSecret: randomUUID() } });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  const context = await browser.newContext();
  context.setDefaultTimeout(7000);
  await context.route('https://**/*', route => route.abort());
  context.on('dialog', dialog => dialog.accept());
  const page = await context.newPage();
  const tab = await context.newPage();
  const label = 'CV thực tập';
  let id;
  async function stored() {
    const { rows: [row] } = await pool.query('SELECT document, version FROM resumes WHERE id = $1', [id]);
    return row;
  }

  await t.test('manual create and update, sign in again and open', async () => {
    await builder(page, origin);
    await accountForm(page, 'register', email, 'CV Owner');
    await page.locator('#inp-name').fill('Bản thủ công');
    await library(page);
    assert.equal(await page.locator('#resume-autosave').isVisible(), false);
    id = (await saveAs(page, label)).id;
    assert.equal(await page.locator('#resume-autosave').isChecked(), false);
    await closeLibrary(page);
    await page.locator('#inp-name').fill('Nội dung đã cập nhật');
    await library(page);
    const response = responseFor(page, 'PUT');
    await page.locator('#saved-resume-update').click();
    assert.equal((await response).status(), 200);
    await closeLibrary(page);
    await page.locator('#header-account').click();
    await page.locator('#account-logout').click();
    await page.locator('#sidebar-account-label').filter({ hasText: 'Chưa đăng nhập' }).waitFor();
    await accountForm(page, 'login', email);
    await openSaved(page, label);
    assert.equal(await page.locator('#inp-name').inputValue(), 'Nội dung đã cập nhật');
    assert.equal((await stored()).version, 2);
  });

  await t.test('account menu opens personal shortcuts and keeps the mobile controls accessible', async () => {
    const menu = page.locator('#account-menu');
    const header = page.locator('#header-account');
    const sidebar = page.locator('#sidebar-account');
    const utilities = menu.getByText('Tiện ích', { exact: true });
    await page.locator('#tab-home').click();
    await sidebar.click();
    assert.equal(await menu.locator('#account-menu-email').innerText(), email);
    assert.equal(await menu.locator('#account-theme').isVisible(), false);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'account-resumes');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Mở CV ' + label, exact: true }).waitFor();
    assert.equal(await menu.isVisible(), false);
    assert.equal(await page.locator('body').getAttribute('data-view'), 'builder');
    await closeLibrary(page);
    await header.click();
    await menu.locator('#account-history').click();
    await page.locator('#analysis-history[open]').waitFor();
    assert.equal(await menu.isVisible(), false);
    await page.keyboard.press('Escape');
    await page.locator('#analysis-history').waitFor({ state: 'hidden' });
    await header.click();
    await menu.locator('#account-favorites').click();
    assert.equal(await page.locator('#favorites-filter').getAttribute('aria-pressed'), 'true');
    await page.locator('#templates-50-grid .favorite-empty').waitFor();
    await sidebar.click();
    await utilities.click();
    const theme = menu.locator('#account-theme');
    const initial = await theme.getAttribute('aria-checked');
    await theme.click();
    assert.notEqual(await theme.getAttribute('aria-checked'), initial);
    assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'), await theme.getAttribute('aria-checked'));
    await theme.click();
    await menu.locator('#account-help').click();
    await page.locator('#workspace-help[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#workspace-help').waitFor({ state: 'hidden' });
    await sidebar.click();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'sidebar-account');

    const viewport = page.viewportSize();
    try {
      await page.setViewportSize({ width: 360, height: 450 });
      await header.click();
      await utilities.click();
      await menu.locator('#account-logout').waitFor();
      assert.equal(await menu.evaluate(el => el.matches(':modal')), true);
      assert.equal(await menu.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await menu.locator('#account-menu-close').click();
      assert.equal(await page.evaluate(() => document.activeElement.id), 'header-account');
    } finally {
      await page.setViewportSize(viewport);
      await page.locator('#tab-builder').click();
    }
  });

  for (const transport of ['BroadcastChannel', 'storage']) {
    await t.test('favorites sync both ways across tabs via ' + transport, async () => {
      const home = await context.newPage();
      const gallery = await context.newPage();
      const homeHeart = '#home-featured-templates [data-favorite-id="1"]';
      const savedHeart = gallery.locator('#templates-50-grid [data-favorite-id="1"][aria-pressed="true"]:enabled');
      const empty = gallery.getByText('Bạn chưa lưu mẫu nào.', { exact: false });
      const release = Promise.withResolvers();
      try {
        if (transport === 'storage') {
          for (const view of [home, gallery]) {
            await view.addInitScript(() => { delete window.BroadcastChannel; });
          }
        }
        await home.goto(origin);
        await home.locator('#sidebar-user-name').filter({ hasText: 'CV Owner' }).waitFor();
        const unsaved = home.locator(homeHeart + '[aria-pressed="false"]:enabled');
        const saved = home.locator(homeHeart + '[aria-pressed="true"]:enabled');
        await unsaved.waitFor();

        // Return a stale, empty snapshot after the other tab has saved a template.
        const firstRead = gallery.waitForRequest('**/api/v1/template-favorites');
        await gallery.route('**/api/v1/template-favorites', async route => {
          await release.promise;
          await route.fulfill({ json: { templateIds: [] } });
        }, { times: 1 });
        await gallery.goto(origin);
        await firstRead;
        await gallery.locator('#tab-templates').click();
        await gallery.locator('#favorites-filter').click();
        await gallery.getByText('Đang tải mẫu yêu thích…').waitFor();
        await unsaved.click();
        await saved.waitFor();
        release.resolve();
        await savedHeart.waitFor();
        await savedHeart.click();
        await empty.waitFor();
        await unsaved.waitFor();
        await unsaved.click();
        await savedHeart.waitFor();
        await saved.click();
        await empty.waitFor();
        await unsaved.waitFor();
      } finally {
        release.resolve();
        await Promise.all([home.close(), gallery.close()]);
      }
    });
  }

  await t.test('coalesces edits and serializes a new edit during an outstanding write', async () => {
    await optIn(page);
    const versions = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/v1/resumes/*', async route => {
      if (route.request().method() === 'PUT') {
        versions.push(route.request().postDataJSON().version);
        if (versions.length === 1) await gate;
      }
      await route.continue();
    });
    const sent = page.waitForRequest(req => req.method() === 'PUT');
    try {
      await page.locator('#inp-name').pressSequentially(' ABC', { delay: 30 });
      await sent;
      await page.locator('#inp-name').fill('Sửa trong khi đang lưu');
    } finally { release(); }
    await page.waitForFunction(() => document.querySelector('#resume-sync-status').textContent === 'Đã lưu vào tài khoản');
    // Verify the final server document as well as the acknowledgement shown to the user.
    const row = await stored();
    assert.equal(row.document.cvData.name, 'Sửa trong khi đang lưu');
    assert.deepEqual(versions, [2, 3]);
    await page.unroute('**/api/v1/resumes/*');
    await page.reload();
    await page.locator('#tab-builder').click();
    await synced(page);
    await library(page);
    assert.equal(await page.locator('#resume-autosave').isChecked(), true);
    await closeLibrary(page);
  });

  await t.test('keeps an offline draft and syncs after reconnecting', async () => {
    await context.setOffline(true);
    await page.locator('#inp-name').fill('Viết khi mất mạng');
    await page.locator('#resume-sync-status').filter({ hasText: 'Mất kết nối' }).waitFor();
    assert.equal((await stored()).version, 4);
    await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) =>
      key.startsWith('cv-master-workspace-v1:account:') && JSON.parse(value).cvData.name === 'Viết khi mất mạng'));
    await context.setOffline(false);
    await synced(page);
    assert.equal((await stored()).document.cvData.name, 'Viết khi mất mạng');
    assert.equal((await stored()).version, 5);
  });

  await t.test('a conflicting tab keeps its own draft through reload and can save a copy', async () => {
    await builder(tab, origin);
    await openSaved(tab, label);
    await optIn(tab);
    await page.locator('#inp-name').fill('Phiên bản của tab A');
    await synced(page);
    await tab.locator('#inp-name').fill('Phần sửa của tab B');
    await tab.locator('#resume-sync-status').filter({ hasText: 'tab khác' }).waitFor();
    assert.equal((await stored()).document.cvData.name, 'Phiên bản của tab A');
    await tab.reload();
    await tab.locator('#tab-builder').click();
    await tab.locator('#resume-sync-status').filter({ hasText: 'tab khác' }).waitFor();
    assert.equal(await tab.locator('#inp-name').inputValue(), 'Phần sửa của tab B');
    await library(tab);
    const copy = await saveAs(tab, 'Bản riêng của B');
    assert.notEqual(copy.id, id);
    assert.equal(copy.document.cvData.name, 'Phần sửa của tab B');
    assert.equal(await tab.locator('#resume-autosave').isChecked(), false);
    await closeLibrary(tab);
  });

  await t.test('can load the latest server version and turn autosave off', async () => {
    await openSaved(tab, label);
    await optIn(tab);
    await page.locator('#inp-name').fill('Bản mới nhất');
    await synced(page);
    await tab.locator('#inp-name').fill('Nội dung xung đột');
    await tab.locator('#resume-sync-status').filter({ hasText: 'tab khác' }).waitFor();
    await library(tab);
    await tab.locator('#resume-sync-latest').click();
    await tab.locator('#saved-resumes-dialog').waitFor({ state: 'hidden' });
    assert.equal(await tab.locator('#inp-name').inputValue(), 'Bản mới nhất');
    await library(tab);
    await tab.locator('#resume-autosave').uncheck();
    await closeLibrary(tab);
    const before = await stored();
    await tab.locator('#inp-name').fill('Chỉ lưu trên máy');
    await tab.waitForTimeout(1500); // Beyond the debounce interval, no PUT should occur.
    assert.deepEqual(await stored(), before);
  });

  await t.test('an expired session retains the pending edit for the same user to retry', async () => {
    // End only the server session, just as when a still-open editor outlives its session.
    const csrf = await context.request.get(origin + '/api/v1/auth/csrf');
    const logout = await context.request.post(origin + '/api/v1/auth/logout', {
      headers: { 'X-CSRF-Token': (await csrf.json()).csrfToken },
    });
    assert.ok(logout.ok());
    const before = await stored();
    const response = responseFor(page, 'PUT');
    await page.locator('#inp-name').fill('Nháp khi phiên hết hạn');
    assert.equal((await response).status(), 401);
    await page.locator('#sidebar-account-label').filter({ hasText: 'Chưa đăng nhập' }).waitFor();
    assert.notEqual(await page.locator('#inp-name').inputValue(), 'Nháp khi phiên hết hạn');
    assert.deepEqual(await stored(), before);
    await accountForm(page, 'login', email);
    assert.equal(await page.locator('#inp-name').inputValue(), 'Nháp khi phiên hết hạn');
    await library(page);
    await page.locator('#resume-sync-retry').click();
    await synced(page);
    assert.equal((await stored()).document.cvData.name, 'Nháp khi phiên hết hạn');
    await closeLibrary(page);
  });

  await t.test('switching users isolates queued edits and the library; owner can delete manually', async () => {
    await page.locator('#inp-name').fill('Chỉnh sửa trước khi đăng xuất');
    await page.locator('#header-account').click();
    await page.locator('#account-logout').click();
    await page.locator('#sidebar-account-label').filter({ hasText: 'Chưa đăng nhập' }).waitFor();
    await accountForm(page, 'register', 'other@example.test', 'CV Other');
    await library(page);
    await page.locator('#saved-resumes-empty').waitFor();
    assert.equal(await page.locator('#resume-autosave').isVisible(), false);
    assert.notEqual(await page.locator('#inp-name').inputValue(), 'Chỉnh sửa trước khi đăng xuất');
    await closeLibrary(page);
    await page.locator('#header-account').click();
    await page.locator('#account-logout').click();
    await page.locator('#sidebar-account-label').filter({ hasText: 'Chưa đăng nhập' }).waitFor();
    await accountForm(page, 'login', email);
    await library(page);
    const response = responseFor(page, 'DELETE');
    await page.getByRole('button', { name: 'Xóa CV ' + label, exact: true }).click();
    assert.equal((await response).status(), 204);
    assert.equal(await stored(), undefined);
  });

  await t.test('imports a real Word CV, matches the extracted text and reopens its private history', async () => {
    await builder(page,origin);
    await page.locator('#tab-fixer').click();
    await page.locator('#cv-file-upload').setInputFiles(fileURLToPath(new URL('../../backend/tests/fixtures/imports/sample.docx',import.meta.url)));
    await page.locator('#upload-status-text').filter({hasText:'Đã đọc'}).waitFor();
    assert.match(await page.locator('#raw-cv-textarea').inputValue(),/Nguyễn An/);
    await page.locator('#btn-run-audit').click();
    await page.locator('#upload-status-text').filter({hasText:'Đã lưu kết quả'}).waitFor();
    await page.locator('#tab-jd').click();
    await page.locator('#jd-source').selectOption('text');
    await page.locator('#jd-input-text').fill('SQL và Docker');
    await page.getByRole('button',{name:'Phân tích độ phù hợp'}).click();
    await page.locator('#jd-match-percent').filter({hasText:'50%'}).waitFor();
    await page.locator('#view-jd').getByText('Lịch sử phân tích',{exact:true}).click();
    await page.locator('#analysis-history-list button').filter({hasText:'JD · sample.docx'}).click();
    await page.locator('#analysis-history-detail').filter({hasText:'SQL và Docker'}).waitFor();
    assert.match(await page.locator('#analysis-history-detail').innerText(),/Nguyễn An/);
    await page.locator('#analysis-history').getByRole('button',{name:'Đóng'}).click();
    await page.locator('#jd-add-all').click();
    await page.locator('#jd-match-percent').filter({hasText:'100%'}).waitFor();
    assert.match(await page.locator('#raw-cv-textarea').inputValue(),/Docker/);
  });

  await t.test('ATS applies edits to the analyzed source and rejects an outdated builder suggestion',async()=>{
    await page.locator('#tab-fixer').click();
    await page.locator('#raw-cv-textarea').fill('Dòng  Javascript.\nDòng  Javascript.');
    await page.locator('#btn-run-audit').click();
    await page.locator('#audit-issues-list button').first().click();
    await page.waitForFunction(()=>document.querySelector('#raw-cv-textarea').value==='Dòng JavaScript.\nDòng  Javascript.');
    await page.locator('#fix-all').click();
    await page.waitForFunction(()=>document.querySelector('#raw-cv-textarea').value==='Dòng JavaScript.\nDòng JavaScript.');
    await page.locator('#tab-builder').click();
    await page.locator('#inp-summary').fill('Javascript  và SQL');
    await page.locator('#tab-fixer').click();
    await page.getByRole('button',{name:'Quét CV đang soạn'}).click();
    await page.locator('#audit-issues-list button').first().waitFor();
    await page.locator('#tab-builder').click();
    await page.locator('#inp-summary').fill('Nội dung mới');
    await page.locator('#tab-fixer').click();
    await page.locator('#fix-all').click();
    await page.locator('#app-toast').filter({hasText:'Nguồn đã thay đổi'}).waitFor();
    assert.equal(await page.locator('#inp-summary').inputValue(),'Nội dung mới');
  });
  await t.test('favorites persist by account and additional information survives saving a CV', async () => {
    const fresh = await browser.newContext();
    await fresh.route('https://**/*', route => route.abort());
    const userPage = await fresh.newPage();
    userPage.setDefaultTimeout(7000);
    try {
      await userPage.goto(origin);
      const homeHeart = userPage.locator('#home-featured-templates [data-favorite-id="1"]');
      const notice = userPage.locator('#account-page-description');
      const loginPrompt = 'Vui lòng đăng nhập để lưu mẫu yêu thích.';
      const defaultDescription = 'Đăng nhập để tiếp tục với tài khoản CV Master.';
      async function checkDefaultLogin() {
        await userPage.getByText(defaultDescription, { exact: true }).waitFor();
        assert.equal(await notice.evaluate(el => el.classList.contains('login-notice')), false);
      }
      for (const [heart, theme, color] of [
        [homeHeart, 'light', 'rgb(185, 28, 28)'],
        [userPage.locator('#templates-50-grid .template-heart').first(), 'dark', 'rgb(255, 144, 144)'],
      ]) {
        if (theme === 'dark') await userPage.locator('#tab-templates').click();
        if (await userPage.locator('html').getAttribute('data-theme') !== theme)
          await userPage.locator('#theme-toggle').click();
        await heart.click();
        await userPage.locator('#account-form').waitFor();
        assert.equal(new URL(userPage.url()).hash, '#login');
        assert.equal(await notice.innerText(), loginPrompt);
        assert.equal(await notice.evaluate(el => getComputedStyle(el).color), color);
        const emailInput = userPage.locator('#account-email');
        await emailInput.fill('draft@example.test');
        await userPage.locator(theme === 'light' ? '#header-account' : '#sidebar-account').click();
        await userPage.locator('#account-menu [data-account-open="login"]').click();
        await checkDefaultLogin();
        assert.equal(await emailInput.inputValue(), 'draft@example.test');

        if (theme === 'dark') {
          // Seed a second entry with the same URL, then traverse both entries in Chrome.
          await userPage.evaluate(text => history.pushState({ ...history.state, loginNotice: text }, '', '#login'), loginPrompt);
          await userPage.goBack();
          await checkDefaultLogin();
          await userPage.goForward();
          await userPage.getByText(loginPrompt, { exact: true }).waitFor();
          assert.equal(await notice.evaluate(el => getComputedStyle(el).color), color);
          await userPage.goBack();
          await checkDefaultLogin();
        }
        await userPage.locator('#account-back').click();
        await userPage.locator('#account-page').waitFor({ state: 'hidden' });
      }
      await userPage.locator('#favorites-filter').click();
      await userPage.locator('#templates-50-grid').getByRole('button', { name: 'Đăng nhập' }).click();
      await checkDefaultLogin();
      await userPage.locator('#account-back').click();
      await userPage.locator('#account-page').waitFor({ state: 'hidden' });
      await userPage.locator('#tab-home').click();
      await userPage.locator('#view-home [data-account-open="login"]').first().click();
      await userPage.locator('#account-form').waitFor();
      await checkDefaultLogin();
      await userPage.locator('#account-back').click();
      await userPage.locator('#account-page').waitFor({ state: 'hidden' });
      await accountForm(userPage, 'register', 'favorites@example.test', 'Kiểm thử mẫu');
      const extra = 'Dự án cá nhân\nHoạt động cộng đồng';
      await userPage.locator('#additional-info-editor summary').click();
      await userPage.locator('#inp-additional-info').fill(extra);
      assert.equal(await userPage.locator('#a4-cv-sheet .cv-additional-info p').innerText(), extra);
      await library(userPage);
      const saved = await saveAs(userPage, 'CV có thông tin thêm');
      assert.equal(saved.document.cvData.additionalInfo, extra);
      await closeLibrary(userPage);
      await userPage.locator('#tab-home').click();
      await homeHeart.click();
      await userPage.locator('#home-featured-templates [data-favorite-id="1"][aria-pressed="true"]').waitFor();
      await userPage.reload();
      await userPage.locator('#tab-templates').click();
      await userPage.locator('#favorites-filter').click();
      const favorite = userPage.locator('#templates-50-grid [data-favorite-id="1"][aria-pressed="true"]');
      await favorite.waitFor();
      assert.equal(await userPage.locator('#templates-50-grid .template-card').count(), 1);
      await favorite.click();
      await userPage.getByText('Bạn chưa lưu mẫu nào.', {exact:false}).waitFor();
      await userPage.locator('#tab-builder').click();
      userPage.once('dialog', dialog => dialog.accept());
      await openSaved(userPage, 'CV có thông tin thêm');
      assert.equal(await userPage.locator('#inp-additional-info').inputValue(), extra);
      await userPage.locator('#inp-additional-info').fill('');
      assert.equal(await userPage.locator('#a4-cv-sheet .cv-additional-info').count(), 0);
    } finally {
      await fresh.close();
    }
  });

});
