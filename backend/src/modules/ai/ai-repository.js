import { HttpError } from '../../middleware/error-handler.js';

// Count by the day the request started in Vietnam, regardless of server time zone.
export async function readUsage(db, userId, limit) {
  const { rows: [row] } = await db.query(`
    WITH day AS (
      SELECT date_trunc('day', statement_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh') AS start
    )
    SELECT count(l.id)::int AS used,
           (day.start + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh' AS reset_at
    FROM day LEFT JOIN ai_usage_logs l
      ON l.user_id = $1 AND l.status = 'success'
      AND l.created_at >= day.start AT TIME ZONE 'Asia/Ho_Chi_Minh'
    GROUP BY day.start`, [userId]);
  return { limit, used: row.used, remaining: Math.max(0, limit - row.used), resetAt: row.reset_at };
}

export async function reserveRewrite(pool, userId, { dailyLimit, minuteLimit, model }, feature) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Serialize only admission. Never keep a transaction or connection open during inference.
    await db.query('SELECT pg_advisory_xact_lock(170024, hashtext($1))', [userId]);
    // A crashed worker cannot keep a slot forever. The provider deadline is 20 seconds.
    await db.query(`UPDATE ai_usage_logs SET status = 'failed'
      WHERE user_id = $1 AND status = 'pending' AND created_at <= statement_timestamp() - interval '1 minute'`, [userId]);
    const { rows: [recent] } = await db.query(`
      SELECT count(*) FILTER (WHERE created_at > statement_timestamp() - interval '1 minute')::int AS attempts,
             bool_or(status = 'pending') AS busy
      FROM ai_usage_logs WHERE user_id = $1 AND (status = 'pending' OR created_at > statement_timestamp() - interval '1 minute')`, [userId]);
    if (recent.busy) throw new HttpError(409, 'AI_BUSY', 'Bạn đang có một yêu cầu AI. Hãy chờ yêu cầu đó hoàn tất.');
    const usage = await readUsage(db, userId, dailyLimit);
    if (!usage.remaining) throw new HttpError(429, 'AI_DAILY_LIMIT', 'Bạn đã hết lượt AI hôm nay. Lượt mới sẽ được cấp lúc 0 giờ Việt Nam.');
    if (recent.attempts >= minuteLimit) throw new HttpError(429, 'AI_RATE_LIMIT', 'Bạn đã gửi nhiều yêu cầu. Hãy thử lại sau một phút.');
    const { rows: [entry] } = await db.query(`
      INSERT INTO ai_usage_logs(user_id, feature, provider, model, status)
      VALUES ($1, $3, 'gemini', $2, 'pending') RETURNING id`, [userId, model, feature]);
    await db.query('COMMIT');
    return entry.id;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

export async function finishRewrite(pool, id, status, tokens = {}) {
  const result = await pool.query(`UPDATE ai_usage_logs
    SET status = $2, input_tokens = $3, output_tokens = $4,
        duration_ms = greatest(0, floor(extract(epoch FROM clock_timestamp() - created_at) * 1000))::int
    WHERE id = $1 AND status = 'pending'`, [id, status, tokens.input, tokens.output]);
  if (!result.rowCount) throw new HttpError(409, 'AI_EXPIRED', 'Yêu cầu đã hết hạn. Hãy thử lại.');
}
