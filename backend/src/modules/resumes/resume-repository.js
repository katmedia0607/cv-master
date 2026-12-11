const metadataColumns = 'id, label, version, updated_at, created_at';
const documentColumns = metadataColumns + ', document, avatar_bytes, avatar_media_type';

function toMetadata(row) {
  return {
    id: row.id,
    label: row.label,
    version: row.version,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

function toResume(row) {
  const customAvatarUrl = row.avatar_bytes
    ? `data:${row.avatar_media_type};base64,${row.avatar_bytes.toString('base64')}`
    : '';
  return { ...toMetadata(row), document: { ...row.document, customAvatarUrl } };
}

export async function listResumes(pool, ownerId) {
  const { rows } = await pool.query(
    `SELECT ${metadataColumns} FROM resumes WHERE owner_id = $1 ORDER BY updated_at DESC, id`,
    [ownerId],
  );
  return rows.map(toMetadata);
}

export async function getResume(pool, ownerId, resumeId) {
  const { rows: [row] } = await pool.query(
    `SELECT ${documentColumns} FROM resumes WHERE owner_id = $1 AND id = $2`,
    [ownerId, resumeId],
  );
  return row ? toResume(row) : null;
}

export async function createResume(pool, ownerId, label, { document, avatarBytes, avatarMediaType }) {
  const { rows: [row] } = await pool.query(
    `INSERT INTO resumes (owner_id, label, document, avatar_bytes, avatar_media_type)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${documentColumns}`,
    [ownerId, label, document, avatarBytes, avatarMediaType],
  );
  return toResume(row);
}

// Lock the owner's row before classifying a failed version check.
const ownedResume = `SELECT id FROM resumes WHERE owner_id = $1 AND id = $2 FOR UPDATE`;

export async function updateResume(pool, ownerId, resumeId, version, label, { document, avatarBytes, avatarMediaType }) {
  const { rows: [row] } = await pool.query(
    `WITH owned AS MATERIALIZED (${ownedResume}),
     updated AS (
       UPDATE resumes AS r
       SET label = $4, document = $5, avatar_bytes = $6, avatar_media_type = $7,
           version = r.version + 1, updated_at = clock_timestamp()
       FROM owned
       WHERE r.owner_id = $1 AND r.id = owned.id AND r.version = $3
       RETURNING r.*
     )
     SELECT updated.*, EXISTS (SELECT 1 FROM owned) AS owned
     FROM (VALUES (1)) AS result(dummy)
     LEFT JOIN updated ON true`,
    [ownerId, resumeId, version, label, document, avatarBytes, avatarMediaType],
  );
  return { owned: row.owned, resume: row.id ? toResume(row) : null };
}

export async function deleteResume(pool, ownerId, resumeId, version) {
  const { rows: [row] } = await pool.query(
    `WITH owned AS MATERIALIZED (${ownedResume}),
     deleted AS (
       DELETE FROM resumes AS r USING owned
       WHERE r.owner_id = $1 AND r.id = owned.id AND r.version = $3
       RETURNING 1
     )
     SELECT EXISTS (SELECT 1 FROM owned) AS owned, EXISTS (SELECT 1 FROM deleted) AS deleted`,
    [ownerId, resumeId, version],
  );
  return row;
}
