import pg from 'pg';

// Chỉ gọi một lần khi triển khai nghiệp vụ database, rồi truyền pool cho repository.
// Việc import file này không mở kết nối PostgreSQL.
export function createDatabasePool(databaseUrl) {
  if (!databaseUrl) {
    throw new Error('Cần cấu hình DATABASE_URL trước khi sử dụng PostgreSQL.');
  }

  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });

  pool.on('error', () => {
    console.error('Kết nối PostgreSQL đang chờ gặp lỗi; kiểm tra database.');
  });

  return pool;
}
