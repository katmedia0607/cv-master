import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../middleware/error-handler.js';
import { handleAuthError, handleCsrfError } from '../auth/auth-errors.js';
import { cvDataSchema } from '../resumes/resume-validation.js';
import { sourceLines } from '../resumes/resume-text.js';
import { audit, matchJob } from './rules.js';

const string = (max) =>
  z
    .string()
    .max(max)
    .refine((s) => s.isWellFormed() && !s.includes('\0'));
const text = string(100_000).refine((s) => s.trim().length > 0);
const ref = z.strictObject({ id: z.uuid(), version: z.number().int().positive() });
const sourceSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('saved'), base: ref }),
  z.strictObject({
    type: z.literal('draft'),
    cvData: cvDataSchema,
    base: ref.optional(),
  }),
  z.strictObject({ type: z.enum(['text', 'import']), text, name: string(255).optional() }),
]);
const auditSchema = z.strictObject({ source: sourceSchema });
const jdSchema = auditSchema.extend({ jd: string(30_000).refine((s) => s.trim().length > 0) });
const fields = 'id, kind, source_label AS label, resume_version AS version, created_at AS "createdAt"';

async function analyze(req, res, kind, pool) {
  const check = (kind === 'ats' ? auditSchema : jdSchema).safeParse(req.body);
  if (!check.success)
    throw new HttpError(
      400,
      'INVALID_ANALYSIS',
      'Kiểm tra nội dung CV (tối đa 100.000 ký tự) và JD (tối đa 30.000 ký tự).',
    );
  let { source, jd } = check.data;
  const owner = req.account?.id;
  let label = source.name || (source.type === 'draft' ? 'CV đang soạn' : 'Văn bản CV');
  if (source.base) {
    if (!owner) throw new HttpError(401, 'AUTH_REQUIRED', 'Đăng nhập để dùng bản CV đã lưu.');
    const {
      rows: [row],
    } = await pool.query('SELECT label, version, document FROM resumes WHERE id=$1 AND owner_id=$2', [
      source.base.id,
      owner,
    ]);
    if (!row) throw new HttpError(404, 'RESUME_NOT_FOUND', 'Không tìm thấy CV.');
    if (row.version !== source.base.version)
      throw new HttpError(
        409,
        'RESUME_VERSION_CONFLICT',
        'Phiên bản CV đã thay đổi. Hãy mở lại CV hoặc lưu một bản mới.',
      );
    label = row.label + (source.type === 'draft' ? ' (nháp)' : '');
    if (source.type === 'saved') source = { ...source, cvData: row.document.cvData };
  }
  const lines = sourceLines(source);
  if (lines.length > 5000)
    throw new HttpError(400, 'ANALYSIS_LIMIT', 'Mỗi lần phân tích hỗ trợ tối đa 5.000 dòng.');
  const content = lines.map((line) => line.text).join('\n');
  if (!content.trim() || content.length > 100000)
    throw new HttpError(400, 'INVALID_ANALYSIS', 'CV cần có văn bản và tối đa 100.000 ký tự.');
  const result = kind === 'ats' ? audit(source) : matchJob(source, jd);
  const digest = createHash('sha256')
    .update(JSON.stringify([source.cvData ?? source.text, jd ?? null]))
    .digest('hex');
  if (!owner) return res.json({ result, digest });
  const {
    rows: [run],
  } = await pool.query(
    `INSERT INTO analysis_runs
    (owner_id,resume_id,resume_version,kind,source_label,input,result) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${fields}`,
    [
      owner,
      source.base?.id ?? null,
      source.base?.version ?? null,
      kind,
      label,
      { source, jd, digest },
      result,
    ],
  );
  res.status(201).json({ result, digest, run });
}

export function createAnalysisRouter(auth, pool) {
  const router = Router();
  const secure = auth.sessionMiddleware
    ? [
        auth.sessionMiddleware,
        auth.requireSignedIn,
        (req, res, next) => {
          const expected = req.get('X-Workspace-Account');
          if (expected && expected !== req.account.id)
            throw new HttpError(409, 'ACCOUNT_CHANGED', 'Tài khoản đã thay đổi. Hãy tải lại trang.');
          next();
        },
        auth.csrfProtection,
      ]
    : [
        () => {
          throw new HttpError(503, 'ANALYSIS_UNAVAILABLE', 'Cần cấu hình tài khoản để lưu lịch sử.');
        },
      ];
  for (const [path, kind] of [
    ['/audits', 'ats'],
    ['/jd-matches', 'jd'],
  ]) {
    router.post(path + '/preview', (req, res) => analyze(req, res, kind, pool));
    router.post(path, ...secure, (req, res) => analyze(req, res, kind, pool));
  }
  router.get('/analysis-runs', ...secure, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${fields}, result->'score' AS score FROM analysis_runs
      WHERE owner_id=$1 ORDER BY created_at DESC, id LIMIT 30`,
      [req.account.id],
    );
    res.json({ runs: rows });
  });
  router.get('/analysis-runs/:id', ...secure, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    const { rows } = id.success
      ? await pool.query(`SELECT ${fields}, input, result FROM analysis_runs WHERE owner_id=$1 AND id=$2`, [
          req.account.id,
          id.data,
        ])
      : { rows: [] };
    if (!rows.length) throw new HttpError(404, 'RUN_NOT_FOUND', 'Không tìm thấy lần phân tích.');
    res.json({ run: rows[0] });
  });
  router.use(handleCsrfError, handleAuthError);
  return router;
}
