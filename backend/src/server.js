import { loadEnvFile } from 'node:process';
import { createApp } from './app.js';
import { readConfig } from './config/env.js';
import { envFile } from './config/paths.js';
import { createDatabasePool } from './db/pool.js';

try {
  loadEnvFile(envFile);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const config = readConfig();
const pool = config.databaseUrl && config.sessionSecret ? createDatabasePool(config.databaseUrl) : undefined;
const app = createApp({ config, pool });
const server = app.listen(config.port, config.host);
server.on('listening', () => {
  console.log(`CV Master: http://${config.host}:${config.port}/`);
  console.log('Health API: /api/v1/health — database chưa được kiểm tra.');
  console.log(pool ? 'Tài khoản đã được bật.' : 'Điền DATABASE_URL và SESSION_SECRET để bật tài khoản.');
  console.log('Dừng bằng Ctrl+C. Sửa frontend rồi tải lại trình duyệt.');
});

async function closeResources() {
  await app.locals.closeAuthStore();
  await pool?.end();
}

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Cổng ${config.port} đang được sử dụng. Dừng server cũ (có thể là run.py) rồi chạy lại.`);
  } else {
    console.error('Không khởi động được server.', { code: error.code });
  }
  process.exitCode = 1;
  void closeResources().catch(() => console.error('Không đóng được kết nối PostgreSQL.'));
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    try {
      await closeResources();
    } catch {
      process.exitCode = 1;
    }
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
