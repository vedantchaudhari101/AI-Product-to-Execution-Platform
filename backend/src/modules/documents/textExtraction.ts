import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import WordExtractor from 'word-extractor';
import type { DocumentFormat } from './fileType';

export type ExtractionStatus = 'ready' | 'empty' | 'needs_ocr' | 'failed';

export interface ExtractionResult {
  status: ExtractionStatus;
  text: string;
  pageCount: number | null;
  /** Shown to the user when the status is not "ready". */
  message: string | null;
}

/** Stored text is capped so one huge document cannot blow up the database or the prompt. */
export const MAX_STORED_CHARS = 300_000;
/** Fewer meaningful characters than this per page means the PDF is almost certainly a scan. */
const MIN_CHARS_PER_PAGE = 25;
const MIN_DOCUMENT_CHARS = 40;

/** Collapses whitespace runs and strips PDF page markers so the AI receives clean text. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\n-- \d+ of \d+ --\n/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const meaningful = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').length;

async function extractPdf(buf: Buffer): Promise<ExtractionResult> {
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  try {
    const result = await parser.getText();
    const text = cleanText(result.text);
    const pages = result.total || result.pages.length || 1;
    if (meaningful(text) < Math.max(MIN_DOCUMENT_CHARS, MIN_CHARS_PER_PAGE * pages * 0.5)) {
      return {
        status: 'needs_ocr',
        text,
        pageCount: pages,
        message:
          'This PDF has little or no selectable text. It looks like a scanned document or an image. Upload a text-based PDF or a Word file, or paste the content into the brief. (OCR is not supported yet.)',
      };
    }
    return { status: 'ready', text, pageCount: pages, message: null };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

async function extractDocx(buf: Buffer): Promise<ExtractionResult> {
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return finish(cleanText(value));
}

async function extractDoc(buf: Buffer): Promise<ExtractionResult> {
  const doc = await new WordExtractor().extract(buf);
  const parts = [doc.getBody(), doc.getFootnotes(), doc.getEndnotes(), doc.getTextboxes({ includeHeadersAndFooters: false, includeBody: true })];
  return finish(cleanText(parts.filter(Boolean).join('\n\n')));
}

function finish(text: string): ExtractionResult {
  if (meaningful(text) < MIN_DOCUMENT_CHARS) {
    return { status: 'empty', text, pageCount: null, message: 'No readable text was found in this document. Check that it is not empty and try again.' };
  }
  return { status: 'ready', text, pageCount: null, message: null };
}

const FAILURE_MESSAGES: Record<DocumentFormat, string> = {
  pdf: 'This PDF could not be read. It may be damaged or password-protected. Remove the password or export it again, then retry.',
  docx: 'This Word document could not be read. It may be damaged or password-protected. Open it in Word, save it again as .docx and retry.',
  doc: 'This legacy Word (.doc) file could not be read. Open it in Word or LibreOffice, save it as .docx and upload that instead.',
};

/** Extracts plain text. Never executes or renders the file; parsing failures become a "failed" result. */
export async function extractText(buf: Buffer, format: DocumentFormat): Promise<ExtractionResult> {
  try {
    const result = format === 'pdf' ? await extractPdf(buf) : format === 'docx' ? await extractDocx(buf) : await extractDoc(buf);
    return { ...result, text: result.text.slice(0, MAX_STORED_CHARS) };
  } catch (err) {
    const name = (err as { name?: string })?.name ?? '';
    const message = name === 'PasswordException' ? 'This PDF is password-protected. Remove the password and upload it again.' : FAILURE_MESSAGES[format];
    return { status: 'failed', text: '', pageCount: null, message };
  }
}
