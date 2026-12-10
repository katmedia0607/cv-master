import { loadEnvFile } from 'node:process';
import { readConfig } from '../src/config/env.js';
import { envFile } from '../src/config/paths.js';
import { migrate } from '../src/db/migrate.js';
import { createDatabasePool } from '../src/db/pool.js';

try {
  loadEnvFile(envFile);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const { databaseUrl } = readConfig();
const pool = createDatabasePool(databaseUrl);
try {
  const migrated = await migrate(pool);
  if (migrated.length) console.log('Đã áp dụng migration', migrated.join(', '));
  else console.log('Database đã được cập nhật.');
} catch (error) {
  console.error('Không áp dụng được migration.', { code: error.code });
  process.exitCode = 1;
} finally {
  await pool.end();
}
