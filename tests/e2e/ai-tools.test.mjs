import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { chromium } from 'playwright';
import { aiFixture, geminiJson } from '../../backend/tests/fixtures/ai.js';

const skills = [
  { skill: 'NODE JS', reason: 'Đã có' },
  { skill: 'Kiểm thử', reason: 'Phù hợp với kiểm tra phần mềm.' },
  { skill: 'SQL', reason: 'Hỗ trợ truy vấn dữ liệu.' },
  { skill: 'sql', reason: 'Trùng' },
];
const fakeTranslate = data => geminiJson({ fields: data.fields.map(({ id,text }) => ({
  id, text: (data.targetLang === 'en' ? 'English ' : 'Việt ') + text,
})).reverse() });

test('skills and translation with isolated PostgreSQL', { timeout: 90000 }, async t => {
  const calls = [];
  let answer = data => data.fields ? fakeTranslate(data) : geminiJson({ suggestions: skills });
  const { app,pool } = await aiFixture(t, async (_, opts) => {
    const data = JSON.parse(JSON.parse(opts.body).contents[0].parts[0].text);
    calls.push(data);
    return answer(data, opts.signal);
  }, { minuteLimit: 60, dailyLimit: 60 });
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    const context = await browser.newContext({ colorScheme:'light' });
    context.setDefaultTimeout(5000);
    const errors = [];
    context.on('weberror',event=>errors.push(event.error().message));
    await context.route('https://**/*',r=>r.abort());
    await context.addInitScript(()=>{ window.tailwind={}; });
    const page = await context.newPage();
    page.on('dialog', dialog=>dialog.accept());
    const $ = sel => page.locator(sel);
    const skill = $('#ai-skills-button'), translate = $('#translate-cv');
    const modal = $('#ai-rewrite-dialog'), apply = $('#ai-apply');
    const rows = $('.ai-row-label input');
    const picker = $('#translation-picker'), send = $('#translation-send');
    const preview = $('#translation-preview'), save = $('#translation-save');
    const paper = $('#a4-cv-sheet'), original = $('#translation-original'), result = $('#translation-result');
    const doc = () => page.evaluate(()=>JSON.parse(JSON.stringify(workspaceSnapshot())));
    const stored = async name => (await pool.query('SELECT document FROM resumes WHERE label=$1',[name])).rows;
    const hidden = el => el.waitFor({ state: 'hidden' });
    await page.goto(origin);
    await $('#tab-builder').click();
    await t.test('guest cannot trigger either AI tool', async () => {
      for (const el of [skill,translate]) {
        await el.click();
        await $('#account-page-description.login-notice').waitFor();
        assert.equal(new URL(page.url()).hash,'#login');
        await $('#account-back').click();
        await hidden($('#account-page'));
      }
      assert.equal(calls.length,0);
      await $('#tab-home').click();
      await $('#view-home [data-account-open="register"]').click();
      await $('#account-full-name').fill('Tools QA');
      await $('#account-email').fill('tools-qa@example.test');
      await $('#account-password').fill('Demo password for tests');
      await $('#account-confirm').fill('Demo password for tests');
      await $('#account-submit').click();
      await hidden($('#account-form'));
      await $('#tab-builder').click();
    });

    await page.evaluate(()=>{
      cvData={
        title:'Kỹ sư phần mềm',name:'Hồ Gia An',email:'private@example.test',phone:'0912345678',location:'Hà Nội',
        website:'https://resume.example.test',summary:'Hồ Gia An viết 2 ứng dụng cho Công ty Sao. Liên hệ private@example.test.',
        skills:['Node.js','Làm việc nhóm'],certs:'IELTS 7.5',additionalInfo:'Hỗ trợ dự án Mặt Trăng từ 2025.',
        experiences:[{company:'Công ty Sao',period:'2021–2026',role:'Thành viên',
          bullets:['Viết kiểm thử và cải thiện 25% tốc độ.', 'Kiểm tra truy vấn SQL.']}],
        education:{degree:'Cử nhân',school:'Đại học ABC',period:'2022–2026',gpa:'3.6/4'},
      };
      syncFormInputsFromData();
    });
    const source = await doc();

    await t.test('editable skills context, deduplication, opt-in, undo, and rejection of empty context', async () => {
      await skill.click();
      await $('#skills-role').fill('');
      await $('#skills-experience').fill('');
      await $('#skills-send').click();
      await $('#skills-error').waitFor();
      assert.equal(calls.length,0);
      await $('#skills-experience').fill('Kiểm thử');
      await $('#skills-send').click();
      await modal.waitFor();
      assert.deepEqual(calls.at(-1), { jobTitle:'',experience:'Kiểm thử',skills:source.cvData.skills });
      assert.equal(await rows.count(),2);
      assert.ok(await apply.isDisabled());
      await rows.last().check();
      assert.deepEqual(await doc(),source);
      await apply.click();
      await $('#ai-undo').waitFor();
      assert.deepEqual((await doc()).cvData.skills,[...source.cvData.skills,'SQL']);
      assert.ok((await $('#a4-cv-sheet').textContent()).includes('SQL'));
      await $('#ai-undo').click();
      await hidden($('#ai-undo'));
      assert.deepEqual(await doc(),source);
      await skill.click();
      await $('#skills-send').click();
      await modal.waitFor();
      await $('#ai-dismiss').click();
      assert.deepEqual(await doc(),source);
    });

    await t.test('save original CV with autosave before translating', async () => {
      await $('#open-saved-resumes').click();
      await $('#saved-resume-label').fill('Original');
      await page.getByRole('button',{name:'Lưu bản mới'}).click();
      await $('#saved-resume-current').filter({hasText:'Original'}).waitFor();
      await $('#resume-autosave').check();
      await page.getByRole('button',{name:'Đóng CV đã lưu'}).click();
    });
    await t.test('translation immediately updates the builder and changes to the selection stay out of the original', async () => {
      const snapshot=await doc();
      const markup=await paper.innerHTML();
      const start=calls.length;
      await translate.click();
      await send.click();
      await modal.waitFor();
      assert.ok(await preview.isHidden());
      assert.ok(await $('#left-editor-pane').isHidden());
      assert.ok(await paper.isVisible());
      assert.ok(await modal.evaluate(el=>!el.matches(':modal') && el.closest('#view-builder')!==null));
      assert.ok((await paper.textContent()).includes('English '+snapshot.cvData.title));
      assert.equal(await result.getAttribute('aria-pressed'),'true');
      await original.click();
      assert.equal(await paper.innerHTML(),markup);
      await result.click();
      assert.ok((await paper.textContent()).includes('English '+snapshot.cvData.title));
      const title=$('.translation-edit').first();
      await title.fill('Software Engineer');
      assert.ok((await paper.textContent()).includes('Software Engineer'));
      await rows.first().uncheck();
      assert.ok((await paper.textContent()).includes(snapshot.cvData.title));
      assert.ok((await paper.textContent()).includes('English '+snapshot.cvData.summary));
      await rows.first().check();
      await $('#preview-zoom-select').selectOption('75');
      await title.fill('Software Developer');
      assert.ok((await paper.textContent()).includes('Software Developer'));
      assert.equal(await $('#preview-zoom-select').inputValue(),'75');
      await $('#preview-zoom-select').selectOption('fit');
      await page.emulateMedia({media:'print'});
      assert.ok(await paper.isVisible());
      assert.ok(await modal.isHidden());
      assert.ok((await paper.textContent()).includes('Software Developer'));
      await page.emulateMedia({media:'screen'});
      assert.deepEqual(await doc(),snapshot);
      assert.equal(calls.length,start+1);
      await page.keyboard.press('Escape');
      await hidden(modal);
      assert.ok(await $('#left-editor-pane').isVisible());
      assert.ok(await $('#translation-switch').isHidden());
      assert.equal(await paper.innerHTML(),markup);
      assert.deepEqual(await doc(),snapshot);
      assert.deepEqual((await stored('Original'))[0].document.cvData,snapshot.cvData);
    });
    await t.test('leaving the builder clears the translation and restores modal review for other AI tools', async () => {
      const markup=await paper.innerHTML();
      await translate.click();
      await send.click();
      await modal.waitFor();
      await $('#tab-home').click();
      await hidden(modal);
      await $('#tab-builder').click();
      assert.equal(await paper.innerHTML(),markup);
      assert.ok(await $('#translation-switch').isHidden());
      await skill.click();
      await $('#skills-send').click();
      await modal.waitFor();
      assert.ok(await modal.evaluate(el=>el.matches(':modal')));
      await $('#ai-dismiss').click();
    });
    await t.test('six CV layouts in both directions preserve names, dates, style, credentials and source', async () => {
      for (const [index,layout] of ['ats-classic','sidebar-left','sidebar-right','executive-split','modern-timeline','creative-banner'].entries()) {
        await page.evaluate(layout=>changeLayoutStructure(layout), layout);
        const snapshot=await doc();
        await translate.click();
        await $('#translation-locks').fill('Mặt Trăng');
        const lang = index%2 ? 'en' : 'vi';
        await $('#translation-direction').selectOption(lang);
        await send.click();
        await modal.waitFor();
        const request=JSON.stringify(calls.at(-1));
        for (const str of ['Hồ Gia An','private@','0912345678','resume.example','Mặt Trăng','Công ty Sao','Đại học ABC','IELTS','25%','2021–2026','2025.'])
          assert.ok(!request.includes(str),str);
        assert.ok(await $('#ai-regenerate').isHidden());
        const live=await paper.innerHTML();
        assert.ok(live.includes((lang==='vi'?'English ':'Việt ')+snapshot.cvData.title));
        await apply.click();
        await preview.waitFor();
        assert.equal(await $('#translation-sheet > div').count(),1);
        assert.equal(await $('#translation-sheet').innerHTML(),live);
        assert.deepEqual(await doc(),snapshot);
        await $('#translation-back').click();
        await hidden(preview);
        await apply.click();
        await preview.waitFor();
        await $('#translation-name').fill(layout);
        await save.click();
        await hidden(preview);
        const [{document:copy}] = await stored(layout);
        assert.equal(await paper.innerHTML(),live);
        await original.click();
        assert.ok(!(await paper.textContent()).includes(copy.cvData.title));
        await result.click();
        assert.equal(await paper.innerHTML(),live);
        assert.equal(copy.currentLang,lang==='vi'?'en':'vi');
        assert.deepEqual(copy.activeStyle,snapshot.activeStyle);
        for(const key of ['phone','name','location','email','website','certs']) assert.equal(copy.cvData[key],source.cvData[key]);
        assert.equal(copy.cvData.education.gpa,'3.6/4');
        assert.ok(copy.cvData.additionalInfo.includes('Mặt Trăng'));
        assert.ok(copy.cvData.experiences[0].bullets[0].includes('25%'));
        assert.equal(copy.cvData.experiences[0].period,'2021–2026');
        assert.equal(copy.cvData.experiences[0].company,'Công ty Sao');
        assert.equal(copy.cvData.experiences[0].bullets.length,2);
        assert.deepEqual(await doc(),snapshot);
      }
      await $('#resume-sync-status').filter({hasText:'Đã lưu vào tài khoản'}).waitFor();
      assert.deepEqual((await stored('Original'))[0].document.cvData,source.cvData);
    });

    await t.test('partial selection, mobile dark mode, lost POST response and retry create exactly one copy', async () => {
      await $('#theme-toggle').click();
      await page.setViewportSize({width:375,height:720});
      const snapshot = await doc();
      await translate.click();
      await $('#translation-all').uncheck();
      assert.ok(await send.isDisabled());
      await $('#translation-lines input').nth(0).check();
      await $('#translation-lines input').nth(1).check();
      assert.ok(await picker.evaluate(el=>el.scrollWidth <= el.clientWidth));
      await send.click();
      await modal.waitFor();
      assert.ok(await paper.isVisible());
      assert.ok(await $('#translation-switch').isVisible());
      assert.ok(await $('#view-builder').evaluate(el=>el.scrollWidth<=el.clientWidth));
      assert.ok(await apply.evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x+width/2,y+height/2));
      }), 'Save action must be visible above mobile navigation');
      await rows.last().uncheck();
      assert.ok((await paper.textContent()).includes('English '+snapshot.cvData.title));
      assert.ok(!(await paper.textContent()).includes('English '+snapshot.cvData.summary));
      await apply.click();
      await preview.waitFor();
      assert.match(await $('#translation-note').innerText(),/một phần/);
      assert.ok(await preview.evaluate(el=>el.scrollWidth <= el.clientWidth));
      await $('#translation-name').fill('Partial');
      await page.route('**/api/v1/resumes', async route => {
        await route.fetch();
        await route.abort();
      },{times:1});
      await save.click();
      await $('#translation-save-error').waitFor();
      assert.equal((await stored('Partial')).length,1);
      await save.click();
      await hidden(preview);
      const records=await stored('Partial');
      assert.equal(records.length,1);
      assert.equal(records[0].document.currentLang,snapshot.currentLang);
      assert.equal(records[0].document.cvData.title,'English '+source.cvData.title);
      assert.equal(records[0].document.cvData.summary,source.cvData.summary);
      assert.ok(await paper.isVisible());
      assert.ok((await paper.textContent()).includes(records[0].document.cvData.title));
      assert.deepEqual(await doc(),snapshot);
      await page.setViewportSize({width:1280,height:850});
    });

    await t.test('editing after saving a translation restores the normal live preview', async () => {
      const snapshot=await doc();
      await page.evaluate(()=>updatePersonal('title','Vị trí mới'));
      assert.ok(await $('#translation-switch').isHidden());
      assert.ok((await paper.textContent()).includes('Vị trí mới'));
      await page.evaluate(title=>updatePersonal('title',title),snapshot.cvData.title);
      assert.deepEqual(await doc(),snapshot);
    });

    await t.test('a bad response or cancellation never replaces an edited original', async () => {
      const snapshot=await doc();
      answer = () => geminiJson({ fields:[] });
      await translate.click();
      await send.click();
      await $('#translation-status.ai-error').waitFor();
      await $('#translation-cancel').click();
      assert.deepEqual(await doc(),snapshot);
      const waiting = Promise.withResolvers();
      const stopped = Promise.withResolvers();
      answer = (_,signal) => new Promise((resolve,reject) => {
        signal.addEventListener('abort',()=>{stopped.resolve();reject(signal.reason);});
        waiting.resolve();
      });
      await translate.click();
      await send.click();
      await waiting.promise;
      await $('#translation-cancel').click();
      await stopped.promise;
      await hidden(picker);
      assert.deepEqual(await doc(),snapshot);
      answer=fakeTranslate;
      await $('#open-saved-resumes').click();
      await $('#resume-autosave').uncheck();
      await page.getByRole('button',{name:'Đóng CV đã lưu'}).click();
    });

    await t.test('a reordered translation survives a bad neighbor and only validated edits reach the copy', async () => {
      const first = 'Sử dụng Python để xử lý 500 hồ sơ.';
      const second = 'Hỗ trợ Công ty Sao tăng hiệu suất 25%.';
      await page.evaluate(summary=>{
        cvData.summary=summary;
        syncFormInputsFromData();
      }, first+'\n\n'+second);
      const snapshot=await doc();
      const start=calls.length;
      answer = data => {
        const [tech, number] = data.fields[0].text.match(/\[\[K[a-f0-9]+\]\]/g);
        return geminiJson({fields:[
          {id:'f2',text:'Invented 90%'},
          {id:'f1',text:`Processed ${number} applications using ${tech}.`},
        ]});
      };
      await page.setViewportSize({width:375,height:720});
      await translate.click();
      await $('#translation-all').uncheck();
      const choices = $('#translation-lines input');
      await choices.nth(1).check();
      await choices.nth(2).check();
      await send.click();
      await modal.waitFor();
      assert.doesNotMatch(JSON.stringify(calls.at(-1)),/Python|500|Công ty Sao|25%/);
      assert.equal(await rows.count(),2);
      assert.ok(await rows.first().isChecked());
      assert.ok(await rows.last().isDisabled());
      assert.ok(!await rows.last().isChecked());
      const editors = $('.translation-edit');
      const warning = $('.ai-reason.ai-error:visible');
      assert.equal(await editors.first().inputValue(),'Processed 500 applications using Python.');
      assert.equal(await editors.last().inputValue(),second);
      assert.equal(await warning.count(),1);
      assert.match(await warning.innerText(),/giữ bản gốc/);
      assert.equal(await warning.evaluate(el=>getComputedStyle(el).color),'rgb(255, 144, 144)');
      assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth));
      assert.match(await $('#ai-review-context').innerText(),/1 dòng cần kiểm tra/);
      assert.ok((await paper.textContent()).includes(second));
      assert.doesNotMatch(await paper.textContent(),/Invented|\[\[K/);
      await apply.click();
      await preview.waitFor();
      const partial=await $('#translation-sheet').textContent();
      assert.ok(partial.includes('Processed 500 applications using Python.'));
      assert.ok(partial.includes(second));
      assert.doesNotMatch(partial,/Invented|\[\[K/);
      await $('#translation-back').click();
      await hidden(preview);

      for (const wrong of ['Processed 600 using Python.', 'Processed 500.', 'Processed 500 using Python and Python.',
        'Processed 500% using Python.', '<b>Python</b> 500', 'Python\n500', '']) {
        await editors.first().fill(wrong);
        assert.ok(await rows.first().isDisabled());
        assert.ok(await apply.isDisabled());
        assert.ok((await paper.textContent()).includes(first));
        assert.ok(await result.isDisabled());
      }
      const corrected='Used Python to process 500 applications.';
      await editors.first().fill(corrected);
      assert.ok(await rows.first().isChecked());
      await editors.last().fill('Helped Sao improve efficiency by 25%.');
      assert.ok(await rows.last().isDisabled());
      const fixed='Helped Công ty Sao improve efficiency by 25%.';
      await editors.last().fill(fixed);
      assert.ok(await rows.last().isChecked());
      assert.equal(await warning.count(),0);
      assert.ok((await paper.textContent()).includes(corrected));
      assert.ok((await paper.textContent()).includes(fixed));
      assert.doesNotMatch(await $('#ai-review-context').innerText(),/cần kiểm tra/);
      await apply.click();
      await preview.waitFor();
      await $('#translation-back').click();
      await hidden(preview);
      assert.equal(await editors.first().inputValue(),corrected);
      assert.equal(await editors.last().inputValue(),fixed);
      await apply.click();
      await preview.waitFor();
      await $('#translation-name').fill('Repaired');
      await save.click();
      await hidden(preview);
      const [{document:copy}] = await stored('Repaired');
      assert.equal(copy.cvData.summary,corrected+'\n\n'+fixed);
      assert.equal(copy.currentLang,snapshot.currentLang);
      assert.equal(calls.length,start+1);
      assert.deepEqual(await doc(),snapshot);
      assert.deepEqual((await stored('Original'))[0].document.cvData,source.cvData);
      await page.setViewportSize({width:1280,height:850});
      await $('#theme-toggle').click();
    });

    await t.test('browser independently rejects corrupted markers and still saves other lines', async () => {
      const snapshot=await doc();
      answer=fakeTranslate;
      await page.route('**/api/v1/ai/translate', async route=>{
        const response=await route.fetch();
        const data=await response.json();
        const [first, second]=data.fields;
        first.text=first.text.replace(/\[\[K[a-f0-9]+\]\]/,'');
        second.text='Injected 77% '+second.text;
        await route.fulfill({response,json:data});
      },{times:1});
      await translate.click();
      await $('#translation-all').uncheck();
      for (const i of [1,2,3]) await $('#translation-lines input').nth(i).check();
      await send.click();
      await modal.waitFor();
      assert.equal(await $('.ai-reason:visible').count(),2);
      assert.ok(await rows.nth(0).isDisabled());
      assert.ok(await rows.nth(1).isDisabled());
      assert.ok(await rows.nth(2).isChecked());
      await apply.click();
      await preview.waitFor();
      await $('#translation-name').fill('Safe lines only');
      await save.click();
      await hidden(preview);
      const [{document:copy}]=await stored('Safe lines only');
      assert.equal(copy.cvData.summary,snapshot.cvData.summary);
      assert.equal(copy.cvData.experiences[0].role,'English '+snapshot.cvData.experiences[0].role);
      assert.deepEqual(await doc(),snapshot);
    });

    await t.test('if every line is rejected, allow manual recovery and check total section length', async () => {
      answer = data => geminiJson({fields:data.fields.map(({id})=>({id,text:'Invented 90%'}))});
      await translate.click();
      await $('#translation-all').uncheck();
      await $('#translation-lines input').nth(1).check();
      await send.click();
      await modal.waitFor();
      assert.ok(await apply.isDisabled());
      assert.equal(await $('.ai-reason:visible').evaluate(el=>getComputedStyle(el).color),'rgb(185, 28, 28)');
      const editor = $('.translation-edit');
      await editor.fill('x'.repeat(7985)+' Python 500');
      await apply.click();
      await $('#ai-rewrite-message').filter({hasText:'8000'}).waitFor();
      assert.ok(await preview.isHidden());
      assert.ok(await editor.isEditable());
      await editor.fill('Processed 500 applications with Python.');
      await apply.click();
      await preview.waitFor();
      await $('#translation-back').click();
      await $('#ai-dismiss').click();
      answer=fakeTranslate;
    });

    await t.test('explicit split into batches preserves successful translations when the next batch fails', async () => {
      await page.evaluate(()=>{
        cvData.summary='a'.repeat(7600);
        cvData.experiences[0].bullets=['b'.repeat(1500),'c'.repeat(1500)];
        syncFormInputsFromData();
      });
      const snapshot=await doc();
      const start=calls.length;
      answer = data=>calls.length===start+2?geminiJson({ fields:[] }):fakeTranslate(data);
      await translate.click();
      assert.equal(await send.innerText(),'Dịch 2 đợt');
      await send.click();
      await $('#translation-status').filter({hasText:'Đã giữ 1 đợt'}).waitFor();
      await send.click();
      await modal.waitFor();
      assert.equal(calls.length,start+3);
      assert.deepEqual(calls[start+1],calls[start+2]);
      await $('#ai-dismiss').click();
      assert.deepEqual(await doc(),snapshot);

      answer=fakeTranslate;
      let batch = 0;
      await page.route('**/api/v1/ai/translate', route => ++batch === 2 ? route.abort() : route.continue(), {times:2});
      await translate.click();
      await send.click();
      await $('#translation-status.ai-error').filter({hasText:'Đã giữ 1 đợt'}).waitFor();
      await $('#translation-review-ready').click();
      await modal.waitFor();
      assert.match(await $('#ai-review-context').innerText(),/1\/2 đợt/);
      await apply.click();
      await preview.waitFor();
      assert.match(await $('#translation-note').innerText(),/một phần/);
      assert.equal(calls.length,start+4);
      await $('#translation-back').click();
      await $('#ai-dismiss').click();
      assert.deepEqual(await doc(),snapshot);
    });

    await t.test('a stale source and logout invalidate the copy preview', async () => {
      answer=fakeTranslate;
      await translate.click();
      await send.click();
      await modal.waitFor();
      await apply.click();
      await preview.waitFor();
      await pool.query("UPDATE resumes SET version=version+1 WHERE label='Original'");
      await save.click();
      await $('#translation-save-error').filter({hasText:'Phiên bản CV đã thay đổi'}).waitFor();
      const other = await context.newPage();
      await other.goto(origin);
      await other.locator('#sidebar-user-name').filter({hasText:'Tools QA'}).waitFor();
      await other.locator('#header-account').click();
      await other.locator('#account-logout').click();
      await hidden(preview);
      await hidden(modal);
      assert.ok(await $('#translation-switch').isHidden());
      assert.ok(!(await paper.textContent()).includes('English '+source.cvData.title));
      assert.equal(await $('#translation-sheet').textContent(),'');
      assert.equal(await $('#translation-lines').textContent(),'');
      await other.close();
    });
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
