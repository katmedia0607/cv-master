import { checkWorkspaceAccount } from '../auth/auth-session.js';
import { Router } from 'express';
import { HttpError } from '../../middleware/error-handler.js';
import { handleAuthError, handleCsrfError } from '../auth/auth-errors.js';
import { createResume, deleteResume, getResume, listResumes, updateResume } from './resume-repository.js';
import {
  createResumeInput,
  deleteResumeInput,
  parseResumeId,
  parseResumeInput,
  prepareResumeDocument,
  resumeNotFound,
  updateResumeInput,
} from './resume-validation.js';

function resumesUnavailable() {
  return new HttpError(503, 'RESUMES_UNAVAILABLE', 'Dịch vụ lưu CV đang gián đoạn. Vui lòng thử lại sau.');
}

function versionConflict() {
  return new HttpError(409, 'RESUME_VERSION_CONFLICT', 'CV đã được cập nhật. Hãy mở lại bản mới nhất trước khi tiếp tục.');
}

function handleResumeDatabaseError(error, request, response, next) {
  if (['42P01', '3D000', '28P01', 'ECONNREFUSED', 'ETIMEDOUT', '57P01'].includes(error.code)) {
    return next(resumesUnavailable());
  }
  next(error);
}

export function createResumeRouter(pool, { sessionMiddleware, csrfProtection, requireSignedIn }) {
  const router = Router();
  if (!sessionMiddleware) {
    router.use(() => { throw resumesUnavailable(); });
    return router;
  }

  router.use(sessionMiddleware, requireSignedIn, checkWorkspaceAccount, csrfProtection);
  router.get('/', async (request, response) => {
    const resumes = await listResumes(pool, request.account.id);
    response.json({ resumes });
  });
  router.post('/', async (request, response) => {
    const { label, document } = parseResumeInput(createResumeInput, request.body);
    const copyId = request.get('X-Resume-Copy-Id');
    if (copyId !== undefined && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(copyId))
      throw new HttpError(400, 'INVALID_COPY_ID', 'Mã bản sao không hợp lệ.');
    const resume = await createResume(pool, request.account.id, label, prepareResumeDocument(document), copyId);
    if (!resume) throw new HttpError(409, 'COPY_CONFLICT', 'Hãy kiểm tra lại danh sách CV đã lưu trước khi tạo bản sao khác.');
    response.status(201).json({ resume });
  });
  router.get('/:id', async (request, response) => {
    const id = parseResumeId(request.params.id);
    const resume = await getResume(pool, request.account.id, id);
    if (!resume) throw resumeNotFound();
    response.json({ resume });
  });
  router.put('/:id', async (request, response) => {
    const id = parseResumeId(request.params.id);
    const { label, document, version } = parseResumeInput(updateResumeInput, request.body);
    const result = await updateResume(pool, request.account.id, id, version, label, prepareResumeDocument(document));
    if (!result.owned) throw resumeNotFound();
    if (!result.resume) throw versionConflict();
    response.json({ resume: result.resume });
  });
  router.delete('/:id', async (request, response) => {
    const id = parseResumeId(request.params.id);
    const { version } = parseResumeInput(deleteResumeInput, request.body);
    const result = await deleteResume(pool, request.account.id, id, version);
    if (!result.owned) throw resumeNotFound();
    if (!result.deleted) throw versionConflict();
    response.status(204).end();
  });
  router.use(handleCsrfError, handleAuthError, handleResumeDatabaseError);
  return router;
}
