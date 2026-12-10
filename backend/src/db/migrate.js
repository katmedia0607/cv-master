import { readFile, readdir } from 'node:fs/promises';

const migrationsDirectory = new URL('../../migrations/', import.meta.url);

export async function migrate(pool) {
  const filenames = (await readdir(migrationsDirectory))
    .filter(filename => /^\d+_.+\.sql$/.test(filename)).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(170022, 1)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map(row => row.filename));
    const migrated = [];
    for (const filename of filenames) {
      if (applied.has(filename)) continue;
      await client.query(await readFile(new URL(filename, migrationsDirectory), 'utf8'));
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      migrated.push(filename);
    }
    await client.query('COMMIT');
    return migrated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
