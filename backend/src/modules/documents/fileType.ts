import path from 'node:path';

/**
 * Requirement document formats we accept, identified by their actual bytes. The extension and
 * the browser-reported MIME type must agree with the content; neither is trusted on its own.
 */
export const DOCUMENT_FORMATS = ['pdf', 'docx', 'doc'] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

export const FORMAT_INFO: Record<DocumentFormat, { label: string; mime: string; extensions: string[] }> = {
  pdf: { label: 'PDF', mime: 'application/pdf', extensions: ['.pdf'] },
  docx: { label: 'Word (DOCX)', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extensions: ['.docx'] },
  doc: { label: 'Word 97-2003 (DOC)', mime: 'application/msword', extensions: ['.doc'] },
};

/** Browsers and OSes sometimes send these for Office files; they are acceptable if the bytes match. */
const GENERIC_MIMES = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/x-download']);
const EXTRA_MIMES: Record<DocumentFormat, string[]> = {
  pdf: ['application/x-pdf', 'application/acrobat'],
  docx: ['application/zip', 'application/x-zip-compressed'],
  doc: ['application/vnd.ms-word', 'application/x-msword'],
};

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** Detects the format from content. DOCX is a ZIP that contains word/document.xml. */
export function sniffFormat(buf: Buffer): DocumentFormat | null {
  // PDF headers may be preceded by a little junk; the spec allows the header within the first 1 KB.
  if (buf.subarray(0, 1024).includes(PDF_MAGIC)) return 'pdf';
  if (buf.subarray(0, 4).equals(ZIP_MAGIC)) return buf.includes('word/document.xml') ? 'docx' : null;
  if (buf.subarray(0, 8).equals(OLE_MAGIC)) return 'doc';
  return null;
}

/** Keeps only a display-safe base name: no directories, control characters or reserved characters. */
export function sanitizeFileName(name: string): string {
  const base = path.basename(String(name).replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '').replace(/^\.+/, '').trim();
  return (cleaned || 'document').slice(0, 200);
}

export class FileValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileValidationError';
  }
}

/** Validates extension, MIME type and content together. Returns the detected format. */
export function validateDocument(file: { originalname: string; mimetype: string; buffer: Buffer; size: number }): DocumentFormat {
  if (!file.size || !file.buffer.length) throw new FileValidationError('The file is empty.');
  const ext = path.extname(sanitizeFileName(file.originalname)).toLowerCase();
  const byExt = DOCUMENT_FORMATS.find((f) => FORMAT_INFO[f].extensions.includes(ext));
  if (!byExt) throw new FileValidationError(`Unsupported file type "${ext || 'none'}". Upload a PDF, DOCX or DOC file.`);

  const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();
  const mimeOk = GENERIC_MIMES.has(mime) || mime === FORMAT_INFO[byExt].mime || EXTRA_MIMES[byExt].includes(mime);
  if (!mimeOk) throw new FileValidationError(`The file type reported by your browser (${mime}) does not match a ${FORMAT_INFO[byExt].label} file.`);

  const sniffed = sniffFormat(file.buffer);
  if (!sniffed) throw new FileValidationError(`This file is not a valid ${FORMAT_INFO[byExt].label} document. Its contents do not match the extension.`);
  if (sniffed !== byExt) {
    throw new FileValidationError(`The file is named ${ext} but its contents are a ${FORMAT_INFO[sniffed].label} file. Rename it with the correct extension and try again.`);
  }
  return sniffed;
}
