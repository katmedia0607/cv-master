import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { migrate } from '../../src/db/migrate.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const AUTH = '/api/v1/auth';
const password = 'A long test-only passphrase';

async function csrf(client) {
  const response = await client.get(`${AUTH}/csrf`).expect(200);
  assert.equal(typeof response.body.csrfToken, 'string');
  assert.ok(response.body.csrfToken.length > 0);
  return response.body.csrfToken;
}

function sessionCookie(response) {
  const [cookie] = response.headers['set-cookie'] ?? [];
  assert.ok(cookie, 'The server should issue a session cookie');
  assert.match(cookie, /; HttpOnly(?:;|$)/i);
  assert.match(cookie, /; SameSite=Lax(?:;|$)/i);
  return cookie.split(';', 1)[0];
}

function registerAccount(client, csrfToken, fields) {
  return client.post(`${AUTH}/register`).set('X-CSRF-Token', csrfToken).send(fields);
}

test('auth reports when account services are unconfigured', async () => {
  const app = createApp();
  const config = await request(app).get(`${AUTH}/config`).expect(200);
  assert.deepEqual(config.body, { enabled: false });
  await request(app).post(`${AUTH}/register`)
    .send({ name: 'Test', email: 'account@example.test', password })
    .expect(503);
});

test('auth with PostgreSQL', {
  skip: testDatabaseUrl ? false : 'Set TEST_DATABASE_URL to run against PostgreSQL',
  timeout: 30_000,
}, async t => {
  const schema = 'auth_test_' + randomUUID().replaceAll('-', '');
  const database = new pg.Pool({ connectionString: testDatabaseUrl });
  const scopedUrl = new URL(testDatabaseUrl);
  scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: scopedUrl.href });
  let schemaCreated = false;
  t.after(async () => {
    try {
      await pool.end();
      if (schemaCreated) await database.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await database.end();
    }
  });
  await database.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  const searchPath = await pool.query('SELECT current_schema() AS schema');
  assert.equal(searchPath.rows[0].schema, schema);
  await migrate(pool);
  assert.deepEqual(await migrate(pool), []);

  const config = {
    nodeEnv: 'test',
    databaseUrl: scopedUrl.href,
    sessionSecret: 'test-only-session-secret-with-adequate-length',
  };
  const makeApp = () => createApp({ config, pool });
  const registerFixture = async (client, email) => {
    const response = await registerAccount(client, await csrf(client), {
      name: 'Test Fixture', email, password,
    }).expect(201);
    return response.body.user;
  };

  await t.test('registers a regular user, stores a hash, rotates and persists the session', async () => {
    const app = makeApp();
    const client = request.agent(app);
    const anonymousSession = await client.get(`${AUTH}/csrf`).expect(200);
    const anonymousCookie = sessionCookie(anonymousSession);
    const response = await registerAccount(client, anonymousSession.body.csrfToken, {
      name: 'Minh Test',
      email: 'MINH@example.test',
      password,
    }).expect(201);
    const { user } = response.body;
    assert.equal(user.name, 'Minh Test');
    assert.equal(user.email, 'minh@example.test');
    assert.equal(user.role, 'user');
    assert.equal(user.passwordHash, undefined);
    assert.equal(user.password_hash, undefined);
    const authenticatedCookie = sessionCookie(response);
    assert.notEqual(authenticatedCookie, anonymousCookie);
    const { rows: [stored] } = await pool.query(
      'SELECT password_hash FROM users WHERE id = $1', [user.id],
    );
    assert.match(stored.password_hash, /^\$argon2id\$/);
    await request(app).get(`${AUTH}/me`).set('Cookie', anonymousCookie).expect(401);
    const persisted = await request(makeApp()).get(`${AUTH}/me`)
      .set('Cookie', authenticatedCookie).expect(200);
    assert.deepEqual(persisted.body.user, user);

    const token = await csrf(client);
    await client.post(`${AUTH}/logout`).set('X-CSRF-Token', token).expect(204);
    await request(makeApp()).get(`${AUTH}/me`).set('Cookie', authenticatedCookie).expect(401);
  });

  await t.test('rejects missing CSRF, duplicate email, and client-supplied privileges', async () => {
    await registerFixture(request.agent(makeApp()), 'duplicate@example.test');
    const client = request.agent(makeApp());
    const fields = { name: 'Test', email: 'other@example.test', password };
    await client.post(`${AUTH}/register`).send(fields).expect(403);
    const token = await csrf(client);
    await registerAccount(client, token, { ...fields, email: 'DUPLICATE@EXAMPLE.TEST' }).expect(409);
    await registerAccount(client, token, { ...fields, role: 'admin', status: 'active' }).expect(400);
    const { rowCount } = await pool.query('SELECT id FROM users WHERE email_normalized = $1', [fields.email]);
    assert.equal(rowCount, 0);
  });

  await t.test('validates credentials and invalidates sessions when the account changes', async () => {
    await registerFixture(request.agent(makeApp()), 'local@example.test');
    const app = makeApp();
    const client = request.agent(app);
    const token = await csrf(client);
    const login = (email, value) => client.post(`${AUTH}/login`)
      .set('X-CSRF-Token', token).send({ email, password: value });
    const mismatch = await login('LOCAL@example.test', 'Wrong password').expect(401);
    const unknown = await login('unknown@example.test', 'Wrong password').expect(401);
    assert.equal(mismatch.body.error.code, unknown.body.error.code);
    assert.equal(mismatch.body.error.message, unknown.body.error.message);
    const loginResponse = await login('LOCAL@example.test', password).expect(200);
    const { user } = loginResponse.body;
    const loginCookie = sessionCookie(loginResponse);
    assert.equal(user.email, 'local@example.test');
    await client.get(`${AUTH}/me`).expect(200);
    await pool.query('UPDATE users SET auth_version = auth_version + 1 WHERE id = $1', [user.id]);
    await request(app).get(`${AUTH}/me`).set('Cookie', loginCookie).expect(401);

    const nextClient = request.agent(makeApp());
    const nextToken = await csrf(nextClient);
    const nextLogin = () => nextClient.post(`${AUTH}/login`)
      .set('X-CSRF-Token', nextToken).send({ email: user.email, password });
    const nextResponse = await nextLogin().expect(200);
    const nextCookie = sessionCookie(nextResponse);
    await pool.query("UPDATE users SET status = 'blocked' WHERE id = $1", [user.id]);
    await request(app).get(`${AUTH}/me`).set('Cookie', nextCookie).expect(401);
    const blockedClient = request.agent(makeApp());
    const blockedToken = await csrf(blockedClient);
    await blockedClient.post(`${AUTH}/login`)
      .set('X-CSRF-Token', blockedToken)
      .send({ email: user.email, password }).expect(401);
  });
});
