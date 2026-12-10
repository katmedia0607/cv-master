import { AuthError } from './auth-errors.js';

export async function findAccount(database, key, value) {
  const column = key === 'id' ? 'u.id' : 'u.email_normalized';
  const { rows } = await database.query(`SELECT u.* FROM users u WHERE ${column} = $1`, [value]);
  return rows[0];
}

export async function createLocalAccount(database, { name, email, passwordHash }) {
  const { rows } = await database.query(`
    INSERT INTO users(display_name, email_normalized, password_hash)
    VALUES ($1, $2, $3)
    ON CONFLICT (email_normalized) DO NOTHING
    RETURNING *`, [name, email, passwordHash]);
  if (!rows[0]) throw new AuthError(409, 'EMAIL_IN_USE', 'Email này đã có tài khoản. Vui lòng đăng nhập.');
  return rows[0];
}

export function publicAccount(account) {
  return {
    id: account.id,
    name: account.display_name,
    email: account.email_normalized,
    role: account.role,
  };
}
