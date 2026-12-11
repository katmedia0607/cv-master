import express from 'express';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { HttpError } from '../../middleware/error-handler.js';

const messages = {
  DOCUMENT_LIMIT: 'Tài liệu quá lớn hoặc vượt 60 trang PDF.',
  TEXT_LIMIT: 'Văn bản vượt quá 100.000 ký tự.',
  EMPTY_FILE: 'Tệp không chứa văn bản CV.',
  PDF_NEEDS_OCR: 'PDF không có lớp văn bản. Hãy dùng OCR hoặc gửi bản PDF có thể chọn chữ.',
  LOCKED_PDF: 'PDF được bảo vệ. Hãy mở khóa rồi nhập lại.',
  INVALID_FILE: 'Không đọc được tệp. Hãy kiểm tra nội dung, định dạng và mã hóa UTF-8 cho tệp văn bản.',
};
let active = 0;
function parseFile(bytes, ext) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parser-worker.js', import.meta.url), {
      workerData: { bytes, ext },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
      execArgv: [],
    });
    const timer = setTimeout(() => {
      reject(new HttpError(422, 'PARSE_TIMEOUT', 'Tệp mất quá lâu để đọc.'));
      void worker.terminate();
    }, 12000);
    worker.on('message', (result) => {
      // Node's watch mode also sends module-load notifications through this port.
      if (result?.type !== 'extracted') return;
      if (!result.error && typeof result.text === 'string') return resolve(result.text);
      const code = Object.hasOwn(messages, result.error) ? result.error : 'INVALID_FILE';
      reject(new HttpError(422, code, messages[code]));
    });
    worker.once('error', () => reject(new HttpError(422, 'INVALID_FILE', messages.INVALID_FILE)));
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new HttpError(422, 'INVALID_FILE', messages.INVALID_FILE));
    });
    timer.unref();
  });
}

export const importRouter = express.Router();
importRouter.post('/', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.get('Content-Type')?.split(';')[0].toLowerCase() !== 'application/octet-stream')
    throw new HttpError(415, 'FILE_TYPE', 'Cần gửi dữ liệu tệp.');
  const ext = path
    .extname(String(req.query.name ?? ''))
    .slice(1)
    .toLowerCase();
  if (!['txt', 'md', 'json', 'pdf', 'doc', 'docx'].includes(ext))
    throw new HttpError(415, 'FILE_TYPE', 'Định dạng tệp chưa được hỗ trợ.');
  if (active >= 4) throw new HttpError(429, 'IMPORT_BUSY', 'Đang xử lý nhiều tệp. Vui lòng thử lại.');
  // Count both incoming uploads and running workers.
  active++;
  let done = false;
  const release = () => {
    if (!done) {
      done = true;
      active--;
    }
  };
  req.once('aborted', release);
  express.raw({ type: 'application/octet-stream', limit: '5mb', inflate: false })(req, res, async (error) => {
    try {
      if (error) throw error;
      if (!req.body?.length) throw new HttpError(422, 'EMPTY_FILE', messages.EMPTY_FILE);
      const text = await parseFile(req.body, ext);
      res.json({ text });
    } catch (err) {
      next(err);
    } finally {
      release();
    }
  });
});
