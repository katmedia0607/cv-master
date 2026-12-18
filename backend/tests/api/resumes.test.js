import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { migrate } from '../../src/db/migrate.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const resumesPath = '/api/v1/resumes';
const authPath = '/api/v1/auth';
const pngData = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAX+XDSwAAAABJRU5ErkJggg==';
const avatar = `data:image/png;base64,${pngData}`;

function draft() {
  return {
    label: 'CV ứng tuyển kỹ sư phần mềm',
    document: {
      version: 1,
      cvData: {
        name: 'Nguyễn Minh',
        title: 'Software Engineer',
        email: 'minh@example.test',
        phone: '0900000000',
        location: 'Hà Nội',
        website: 'example.test',
        summary: 'Kỹ sư phần mềm',
        skills: ['JavaScript', 'SQL'],
        education: { school: 'Đại học', degree: 'Cử nhân', period: '2022–2026', gpa: '' },
        certs: '',
        experiences: [{ company: 'Example', role: 'Thực tập sinh', period: '2025', bullets: ['Phát triển API'] }],
      },
      activeStyle: {
        templateId: 1,
        templateName: 'Tech ATS Pro',
        layout: 'ats-classic',
        color: '#0f172a',
        accent: '#4f46e5',
        fontClass: 'font-sans',
      },
      currentLang: 'vi',
      customAvatarUrl: avatar,
    },
  };
}

async function csrf(client) {
  const { body } = await client.get(`${authPath}/csrf`).expect(200);
  return body.csrfToken;
}

async function registerAccount(app, email) {
  const client = request.agent(app);
  const registrationToken = await csrf(client);
  const registration = await client.post(`${authPath}/register`)
    .set('X-CSRF-Token', registrationToken)
    .send({ name: 'CV Test', email, password: 'A long test-only passphrase' })
    .expect(201);
  const [setCookie] = registration.headers['set-cookie'];
  return { client, user: registration.body.user, cookie: setCookie.split(';', 1)[0], token: await csrf(client) };
}

test('resume storage reports unavailable when no database is configured', async () => {
  const response = await request(createApp()).get(resumesPath).expect(503);
  assert.equal(response.body.error.code, 'RESUMES_UNAVAILABLE');
});

test('resumes with PostgreSQL', {
  skip: testDatabaseUrl ? false : 'Set TEST_DATABASE_URL to run against PostgreSQL',
  timeout: 30_000,
}, async t => {
  const schema = 'resume_test_' + randomUUID().replaceAll('-', '');
  const database = new pg.Pool({ connectionString: testDatabaseUrl });
  const scopedUrl = new URL(testDatabaseUrl);
  scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: scopedUrl.href });
  const apps = [];
  let schemaCreated = false;
  t.after(async () => {
    try {
      await Promise.all(apps.map(app => app.locals.closeAuthStore()));
      await pool.end();
      if (schemaCreated) await database.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await database.end();
    }
  });
  await database.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  const { rows: [searchPath] } = await pool.query('SELECT current_schema() AS schema');
  assert.equal(searchPath.schema, schema);
  await migrate(pool);

  const makeApp = () => {
    const app = createApp({ pool, config: {
      nodeEnv: 'test', databaseUrl: scopedUrl.href, sessionSecret: 'test-only-session-secret-with-adequate-length',
    } });
    apps.push(app);
    return app;
  };
  const app = makeApp();
  const owner = await registerAccount(app, 'owner@example.test');
  const other = await registerAccount(app, 'other@example.test');
  const create = (account, data) => account.client.post(resumesPath).set('X-CSRF-Token', account.token).send(data);

  await t.test('requires an active account and requires CSRF on every resume write', async () => {
    const guest = request.agent(app);
    const guestToken = await csrf(guest);
    const path = `${resumesPath}/${randomUUID()}`;
    const data = draft();
    await guest.get(resumesPath).expect(401);
    await guest.get(path).expect(401);
    await guest.post(resumesPath).set('X-CSRF-Token', guestToken).send(data).expect(401);
    await owner.client.post(resumesPath).send(data).expect(403);
    await owner.client.put(path).send({ ...data, version: 1 }).expect(403);
    await owner.client.delete(path).send({ version: 1 }).expect(403);
    const switched = await owner.client.post(resumesPath)
      .set('X-CSRF-Token', owner.token).set('X-Workspace-Account', other.user.id).send(data).expect(409);
    assert.equal(switched.body.error.code, 'ACCOUNT_CHANGED');
  });

  await t.test('template favorites require an owner and CSRF and are idempotent per account', async () => {
    const url = '/api/v1/template-favorites';
    await request(app).get(url).expect(401);
    await owner.client.put(url + '/1').expect(403);
    const save = id => owner.client.put(url + '/' + id).set('X-CSRF-Token', owner.token);
    await save(0).expect(400);
    await save(51).expect(400);
    await save(1).set('X-Workspace-Account', other.user.id).expect(409);
    await save(1).expect(204);
    await save(1).expect(204);
    await other.client.delete(url + '/1').set('X-CSRF-Token', other.token).expect(204);
    assert.deepEqual((await owner.client.get(url).expect(200)).body.templateIds, [1]);
    assert.deepEqual((await other.client.get(url).expect(200)).body.templateIds, []);
    await owner.client.delete(url + '/1').set('X-CSRF-Token', owner.token).expect(204);
    assert.deepEqual((await owner.client.get(url).expect(200)).body.templateIds, []);
  });

  await t.test('persists only the owner’s CV and returns metadata without including its contents', async () => {
    const data = draft();
    const { body: { resume } } = await create(owner, data).expect(201);
    const { id, label, version, createdAt, updatedAt } = resume;
    assert.equal(label, data.label);
    assert.equal(version, 1);
    assert.ok(Number.isFinite(Date.parse(createdAt)));
    assert.ok(Number.isFinite(Date.parse(updatedAt)));
    assert.deepEqual(resume.document, data.document);
    const path = `${resumesPath}/${id}`;

    const restarted = request(makeApp());
    const stored = await restarted.get(path).set('Cookie', owner.cookie)
      .expect(200).expect('Cache-Control', /no-store/);
    assert.deepEqual(stored.body, { resume });
    const list = await restarted.get(resumesPath).set('Cookie', owner.cookie).expect(200);
    assert.deepEqual(list.body, { resumes: [{ id, label, version, createdAt, updatedAt }] });

    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [other.user.id]);
    const otherList = await other.client.get(resumesPath).expect(200);
    assert.deepEqual(otherList.body, { resumes: [] });
    const foreign = await other.client.get(path).expect(404);
    const unknown = await other.client.get(`${resumesPath}/${randomUUID()}`).expect(404);
    assert.equal(foreign.body.error.code, 'RESUME_NOT_FOUND');
    assert.equal(foreign.body.error.message, unknown.body.error.message);
    await other.client.put(path).set('X-CSRF-Token', other.token).send({ ...data, version }).expect(404);
    await other.client.delete(path).set('X-CSRF-Token', other.token).send({ version }).expect(404);
    await owner.client.get(path).expect(200);
  });

  await t.test('accepts one of two concurrent updates and refuses stale deletion', async () => {
    const data = draft();
    const { body: { resume } } = await create(owner, data).expect(201);
    const path = `${resumesPath}/${resume.id}`;
    const document = {
      ...data.document,
      cvData: { ...data.document.cvData, summary: 'Kỹ sư phần mềm có kinh nghiệm xây dựng API' },
      customAvatarUrl: '',
    };
    const update = label => request(app).put(path).set('Cookie', owner.cookie)
      .set('X-CSRF-Token', owner.token).send({ label, document, version: resume.version });
    const responses = await Promise.all([update('Bản A'), update('Bản B')]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
    const successful = responses.find(response => response.status === 200).body.resume;
    const conflict = responses.find(response => response.status === 409).body.error;
    assert.equal(conflict.code, 'RESUME_VERSION_CONFLICT');
    assert.equal(successful.version, resume.version + 1);
    assert.ok(['Bản A', 'Bản B'].includes(successful.label));
    assert.deepEqual(successful.document, document);
    const remove = version => owner.client.delete(path).set('X-CSRF-Token', owner.token).send({ version });
    await remove(resume.version).expect(409);
    const stored = await owner.client.get(path).expect(200);
    assert.deepEqual(stored.body.resume, successful);
    await remove(successful.version).expect(204);
    await owner.client.get(path).expect(404);
  });

  await t.test('rejects invalid workspace documents, avatar data and client-specified ownership', async () => {
    const { label, document } = draft();
    const largeImage = Buffer.concat([Buffer.from(pngData, 'base64'), Buffer.alloc(512 * 1024)]).toString('base64');
    for (const data of [
      { label, document, ownerId: other.user.id },
      { label, document: { ...document, version: 2 } },
      { label, document: { ...document, cvData: { ...document.cvData, skills: [1] } } },
    ]) {
      const invalid = await create(owner, data).expect(400);
      assert.equal(invalid.body.error.code, 'INVALID_RESUME');
    }
    for (const customAvatarUrl of [
      `data:image/svg+xml;base64,${pngData}`,
      `data:image/jpeg;base64,${pngData}`,
      `data:image/png;base64,${largeImage}`,
    ]) {
      const invalid = await create(owner, { label, document: { ...document, customAvatarUrl } }).expect(400);
      assert.equal(invalid.body.error.code, 'INVALID_AVATAR');
    }
  });

  await t.test('a copy ID only recovers the same owner and exact document after a lost response', async () => {
    const source = draft();
    const copyId = randomUUID();
    const attempt = (account, data) => create(account, data).set('X-Resume-Copy-Id', copyId);
    await create(owner, source).set('X-Resume-Copy-Id', 'invalid').expect(400);
    const [first, second] = await Promise.all([attempt(owner, source).expect(201), attempt(owner, source).expect(201)]);
    assert.deepEqual(first.body, second.body);
    assert.equal(first.body.resume.version, 1);
    await attempt(other, source).expect(409);
    await attempt(owner, { ...source, label: 'Khác' }).expect(409);
    const modified = structuredClone(source);
    modified.document.cvData.title = 'Another role';
    await attempt(owner, modified).expect(409);
    const { rows } = await pool.query('SELECT * FROM resumes WHERE id = $1', [copyId]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].owner_id, owner.user.id);
    assert.equal(rows[0].document.cvData.title, source.document.cvData.title);
  });

  await t.test('analysis history belongs to the account and pins the saved CV version and JD', async () => {
    const {body:{resume}} = await create(owner,draft()).expect(201);
    const source = {type:'saved', base:{id:resume.id, version:resume.version}};
    const path = '/api/v1/jd-matches';
    const payload = {source, jd:'SQL và Docker'};
    await owner.client.post(path).send(payload).expect(403);
    await other.client.post(path).set('X-CSRF-Token',other.token).send(payload).expect(404);
    await owner.client.post(path).set('X-CSRF-Token',owner.token).set('X-Workspace-Account',other.user.id).send(payload).expect(409);
    const {body:{run,result}} = await owner.client.post(path).set('X-CSRF-Token',owner.token).send(payload).expect(201);
    assert.equal(result.score,50);
    const url = '/api/v1/analysis-runs';
    await request(app).get(url).expect(401);
    await other.client.get(url+'/'+run.id).expect(404);
    assert.deepEqual((await other.client.get(url).expect(200)).body.runs,[]);
    const history = await request(makeApp()).get(url+'/'+run.id).set('Cookie',owner.cookie).expect(200);
    assert.equal(history.body.run.input.jd, payload.jd);
    assert.equal(history.body.run.version, resume.version);
    assert.deepEqual(history.body.run.input.source.cvData, resume.document.cvData);
    await owner.client.post(path).set('X-CSRF-Token',owner.token)
      .send({...payload,source:{...source,base:{...source.base,version:2}}}).expect(409);
    assert.equal((await owner.client.get(url).expect(200)).body.runs.length,1);
  });
});
