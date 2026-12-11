import { cvDataSchema } from '../resumes/resume-validation.js';
import { sourceLines } from '../resumes/resume-text.js';
import { SaxesParser } from 'saxes';
import yauzl from 'yauzl';
import WordExtractor from 'word-extractor';

export const maxText = 100_000;
function fail(code) {
  throw new Error(code);
}

function checked(text) {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (clean.length > maxText) fail('TEXT_LIMIT');
  if (/[\u0000-\u0008\u000b\u000e-\u001f]/u.test(clean) || !clean.isWellFormed()) fail('INVALID_FILE');
  if (!clean) fail('EMPTY_FILE');
  return clean;
}

function jsonText(value) {
  const root = value?.document?.cvData ?? value?.cvData ?? value;
  const cv = cvDataSchema.safeParse(root);
  if (cv.success)
    return sourceLines({ cvData: cv.data })
      .map((line) => line.text)
      .join('\n');
  const pieces = [];
  function visit(item, depth) {
    if (depth > 32) fail('INVALID_FILE');
    if (typeof item === 'string' || typeof item === 'number') pieces.push(String(item));
    else if (item && typeof item === 'object') {
      for (const [key, child] of Object.entries(item)) {
        if (!['customAvatarUrl', 'activeStyle'].includes(key)) visit(child, depth + 1);
      }
    }
  }
  visit(root, 0);
  return pieces.join('\n');
}

async function docxText(buffer) {
  const zip = await yauzl.fromBufferPromise(buffer);
  try {
    if (zip.entryCount > 2048) fail('DOCUMENT_LIMIT');
    let result;
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName !== 'word/document.xml') continue;
      if (result !== undefined || entry.isEncrypted()) fail('INVALID_FILE');
      if (entry.uncompressedSize > 4 * 1024 * 1024) fail('DOCUMENT_LIMIT');
      const xml = new SaxesParser({ xmlns: true });
      const isWord = (tag) =>
        [
          'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
          'http://purl.oclc.org/ooxml/wordprocessingml/main',
        ].includes(tag.uri);
      const pieces = [];
      let inText = false;
      xml.on('doctype', () => fail('INVALID_FILE'));
      xml.on('opentag', (tag) => {
        if (!isWord(tag)) return;
        if (tag.local === 't') inText = true;
        if (tag.local === 'tab') pieces.push('\t');
        if (tag.local === 'br') pieces.push('\n');
      });
      xml.on('text', (text) => {
        if (inText) pieces.push(text);
      });
      xml.on('closetag', (tag) => {
        if (!isWord(tag)) return;
        if (tag.local === 't') inText = false;
        if (tag.local === 'p') pieces.push('\n');
      });
      const stream = await zip.openReadStreamPromise(entry);
      const chunks = [];
      let length = 0;
      for await (const chunk of stream) {
        length += chunk.length;
        if (length > 4 * 1024 * 1024) fail('DOCUMENT_LIMIT');
        chunks.push(chunk);
      }
      xml.write(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))).close();
      result = pieces.join('');
    }
    if (result === undefined) fail('INVALID_FILE');
    return result;
  } finally {
    zip.close();
  }
}

async function pdfText(buffer) {
  if (buffer.toString('ascii', 0, 5) !== '%PDF-') fail('INVALID_FILE');
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: Uint8Array.from(buffer),
    useSystemFonts: false,
    useWasm: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    verbosity: 0,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 60) fail('DOCUMENT_LIMIT');
    const pages = [];
    let length = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      const text = items
        .filter((item) => typeof item.str === 'string')
        .map((item) => item.str + (item.hasEOL ? '\n' : ' '))
        .join('');
      length += text.length;
      if (length > maxText) fail('TEXT_LIMIT');
      pages.push(text);
      page.cleanup();
    }
    if (!pages.join('').trim()) fail('PDF_NEEDS_OCR');
    return pages.join('\n');
  } catch (error) {
    if (error.name === 'PasswordException') fail('LOCKED_PDF');
    throw error;
  } finally {
    await task.destroy();
  }
}

export async function extractText(buffer, ext) {
  if (ext === 'pdf') return checked(await pdfText(buffer));
  if (ext === 'docx') return checked(await docxText(buffer));
  if (ext === 'doc') {
    if (buffer.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1') fail('INVALID_FILE');
    const doc = await new WordExtractor().extract(buffer);
    return checked(doc.getBody().replace(/[\x07\x0b\x0c]/g, '\n'));
  }
  if (!['json', 'txt', 'md'].includes(ext)) fail('INVALID_FILE');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  return checked(ext === 'json' ? jsonText(JSON.parse(text)) : text);
}
