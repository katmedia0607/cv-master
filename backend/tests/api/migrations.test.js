import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { migrate } from '../../src/db/migrate.js';
import { findAccount } from '../../src/modules/auth/auth-repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const identityMigration = '005_auth_identities.sql';

test('upgrade from the email release preserves data and accepts existing identity tables', {
  skip: databaseUrl ? false : 'Set TEST_DATABASE_URL to run against PostgreSQL',
}, async t => {
  const schema = 'upgrade_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Pool({ connectionString: databaseUrl });
  const scoped = new URL(databaseUrl);
  scoped.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: scoped.href });
  t.after(async () => {
    await pool.end();
    try { await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE'); }
    finally { await admin.end(); }
  });
  await admin.query('CREATE SCHEMA "' + schema + '"');
  assert.equal((await pool.query('SELECT current_schema()')).rows[0].current_schema, schema);

  // Reproduce a release database whose migration ledger already includes 001–004.
  await pool.query('CREATE TABLE schema_migrations (filename text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  for (const filename of ['001_auth.sql', '002_resumes.sql', '003_analysis_runs.sql', '004_template_favorites.sql']) {
    const file = new URL('../../migrations/' + filename, import.meta.url);
    await pool.query(await readFile(file, 'utf8'));
    await pool.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [filename]);
  }
  const owner = randomUUID();
  await pool.query(`INSERT INTO users (id, display_name, email_normalized, password_hash)
    VALUES ($1, 'Existing user', 'existing@example.test', 'existing-hash')`, [owner]);
  await pool.query("INSERT INTO resumes (owner_id, label, document) VALUES ($1, 'CV A', '{}')", [owner]);
  await pool.query('INSERT INTO template_favorites VALUES ($1, 11)', [owner]);
  assert.equal((await pool.query("SELECT to_regclass('auth_identities') AS id")).rows[0].id, null);
  assert.ok((await migrate(pool)).includes(identityMigration));
  assert.equal((await findAccount(pool, 'id', owner)).password_hash, 'existing-hash');
  assert.equal((await pool.query('SELECT label FROM resumes WHERE owner_id = $1', [owner])).rows[0].label, 'CV A');
  assert.equal((await pool.query('SELECT template_id FROM template_favorites WHERE user_id = $1', [owner])).rows[0].template_id, 11);

  // Legacy development databases have both tables before 005 is recorded.
  const account = randomUUID();
  await pool.query("INSERT INTO users (id, display_name, email_normalized) VALUES ($1, 'QA', 'qa@example.test')", [account]);
  await pool.query("INSERT INTO auth_identities (user_id, provider, provider_subject) VALUES ($1, 'google', 'qa')", [account]);
  await pool.query("INSERT INTO user_sessions VALUES ('test-session', '{}', now() + interval '1 hour')");
  await pool.query("INSERT INTO google_auth_challenges VALUES ('test-session', 'login', 'test-nonce', now() + interval '5 minutes')");
  await pool.query('DELETE FROM schema_migrations WHERE filename = $1', [identityMigration]);
  assert.deepEqual(await migrate(pool), [identityMigration]);
  assert.deepEqual(await migrate(pool), []);
  assert.equal((await pool.query('SELECT user_id FROM auth_identities')).rows[0].user_id, account);
  assert.equal((await pool.query('SELECT nonce FROM google_auth_challenges')).rows[0].nonce, 'test-nonce');
});
