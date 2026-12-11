import { z } from 'zod';
import { HttpError } from '../../middleware/error-handler.js';

const maxAvatarBytes = 512 * 1024;
const maxBase64Length = Math.ceil(maxAvatarBytes / 3) * 4;
const maxDocumentBytes = 200 * 1024;
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const jpegSignature = Buffer.from('ffd8ff', 'hex');

const cvText = max => z.string().max(max).refine(value => value.isWellFormed() && !value.includes('\0'));
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const label = z.string().trim().min(1).max(100)
  .refine(value => value.isWellFormed() && !/[\u0000-\u001f\u007f]/u.test(value));
const version = z.number().int().min(1).max(2147483647);

const resumeDocument = z.strictObject({
  version: z.literal(1),
  cvData: z.strictObject({
    name: cvText(256),
    title: cvText(256),
    email: cvText(254),
    phone: cvText(100),
    location: cvText(512),
    website: cvText(1024),
    summary: cvText(8000),
    skills: z.array(cvText(160)).max(100),
    education: z.strictObject({
      school: cvText(512),
      degree: cvText(512),
      period: cvText(256),
      gpa: cvText(256),
    }),
    certs: cvText(4000),
    additionalInfo: cvText(2000).optional(),
    experiences: z.array(z.strictObject({
      company: cvText(512),
      role: cvText(512),
      period: cvText(256),
      bullets: z.array(cvText(2000)).max(50),
    })).max(50),
  }),
  activeStyle: z.strictObject({
    templateId: z.number().int().min(0).max(50),
    templateName: cvText(120),
    layout: z.enum(['ats-classic', 'sidebar-left', 'sidebar-right', 'executive-split', 'modern-timeline', 'creative-banner']),
    color,
    accent: color,
    fontClass: z.enum(['font-sans', 'font-display', 'font-serif', 'font-mono']),
  }),
  currentLang: z.enum(['vi', 'en']),
  customAvatarUrl: z.string(),
});

export const cvDataSchema = resumeDocument.shape.cvData;
export const createResumeInput = z.strictObject({ label, document: resumeDocument });
export const updateResumeInput = createResumeInput.extend({ version });
export const deleteResumeInput = z.strictObject({ version });

export function parseResumeId(value) {
  const result = z.uuid().safeParse(value);
  if (!result.success) throw resumeNotFound();
  return result.data;
}

export function resumeNotFound() {
  return new HttpError(404, 'RESUME_NOT_FOUND', 'Không tìm thấy CV.');
}

export function parseResumeInput(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw invalidResume();
  return result.data;
}

export function prepareResumeDocument({ customAvatarUrl, ...document }) {
  if (Buffer.byteLength(JSON.stringify(document)) > maxDocumentBytes) throw invalidResume();
  const { bytes: avatarBytes, mediaType: avatarMediaType } = parseAvatar(customAvatarUrl);
  return { document, avatarBytes, avatarMediaType };
}

function invalidResume() {
  return new HttpError(400, 'INVALID_RESUME', 'Dữ liệu CV chưa hợp lệ hoặc vượt quá giới hạn.');
}

function invalidAvatar() {
  return new HttpError(400, 'INVALID_AVATAR', 'Ảnh CV phải là PNG, JPEG, WebP, GIF hoặc AVIF hợp lệ và không quá 512 KB.');
}

function parseAvatar(value) {
  if (value === '') return { bytes: null, mediaType: null };

  const match = /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,/.exec(value);
  if (!match || value.length - match[0].length > maxBase64Length) throw invalidAvatar();
  const encoded = value.slice(match[0].length);
  const mediaType = match[1];
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > maxAvatarBytes || bytes.toString('base64') !== encoded || !matchesImageSignature(bytes, mediaType)) {
    throw invalidAvatar();
  }
  return { bytes, mediaType };
}

function matchesImageSignature(bytes, mediaType) {
  switch (mediaType) {
    case 'image/png':
      return bytes.subarray(0, 8).equals(pngSignature);
    case 'image/jpeg':
      return bytes.subarray(0, 3).equals(jpegSignature);
    case 'image/webp':
      return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
    case 'image/gif':
      return ['GIF87a', 'GIF89a'].includes(bytes.toString('latin1', 0, 6));
    case 'image/avif':
      return hasAvifBrand(bytes);
    default:
      return false;
  }
}

function hasAvifBrand(bytes) {
  if (bytes.length < 16 || bytes.toString('latin1', 4, 8) !== 'ftyp') return false;
  const boxSize = bytes.readUInt32BE(0);
  if (boxSize < 16 || boxSize > bytes.length || boxSize % 4 !== 0) return false;
  const avifBrands = ['avif', 'avis'];
  if (avifBrands.includes(bytes.toString('latin1', 8, 12))) return true;
  for (let offset = 16; offset < boxSize; offset += 4) {
    if (avifBrands.includes(bytes.toString('latin1', offset, offset + 4))) return true;
  }
  return false;
}
