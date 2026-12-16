import fs from 'node:fs';
import path from 'node:path';
import { env } from '../src/config/env';
import { drainJobs } from '../src/utils/jobs';
import { setLLMProviderOverride } from '../src/modules/ai/providerFactory';
import { extractText } from '../src/modules/documents/textExtraction';
import { sanitizeFileName, sniffFormat, validateDocument } from '../src/modules/documents/fileType';
import { ProjectDocumentModel } from '../src/modules/documents/document.model';
import { PrdModel } from '../src/modules/requirements/prd.model';
import { addMember, as, createOrg, registerUser, resetDb, setupDb, teardownDb } from './helpers';
import { ScriptedProvider, validPrd } from './fixtures';

const file = (name: string) => fs.readFileSync(path.join(__dirname, 'files', name));
const PDF = file('requirements.pdf');
const DOCX = file('requirements.docx');
const DOC = file('requirements.doc');

beforeAll(async () => {
  env.UPLOAD_DIR = fs.mkdtempSync('/tmp/uploads-test-');
  await setupDb();
});
afterEach(async () => {
  setLLMProviderOverride(null);
  await resetDb();
});
afterAll(async () => {
  await teardownDb();
  fs.rmSync(env.UPLOAD_DIR, { recursive: true, force: true });
});

async function setupProject() {
  const pm = await registerUser('PM');
  const org = await createOrg(pm.token);
  const client = as(pm.token, org.id);
  const p = await client.post('/api/projects').send({ name: 'FreshCart' });
  return { pm, org, client, projectId: p.body.data.id as string };
}

describe('text extraction', () => {
  it('extracts text from a PDF', async () => {
    const r = await extractText(PDF, 'pdf');
    expect(r.status).toBe('ready');
    expect(r.pageCount).toBe(1);
    expect(r.text).toContain('FreshCart is a grocery delivery service');
    expect(r.text).toContain('UPI and cards');
  });

  it('extracts text from a DOCX', async () => {
    const r = await extractText(DOCX, 'docx');
    expect(r.status).toBe('ready');
    expect(r.text).toContain('two-hour delivery slot');
  });

  it('extracts text from a legacy DOC', async () => {
    const r = await extractText(DOC, 'doc');
    expect(r.status).toBe('ready');
    expect(r.text).toContain('Store managers update stock levels');
  });

  it('reports empty documents and scanned PDFs instead of returning empty text as usable', async () => {
    expect((await extractText(file('empty.docx'), 'docx')).status).toBe('empty');
    const scan = await extractText(file('scanned.pdf'), 'pdf');
    expect(scan.status).toBe('needs_ocr');
    expect(scan.message).toMatch(/scanned/);
  });

  it('returns a clear failure for corrupt files', async () => {
    const corrupt = Buffer.concat([DOC.subarray(0, 8), Buffer.alloc(600, 7)]);
    const r = await extractText(corrupt, 'doc');
    expect(r.status).toBe('failed');
    expect(r.message).toMatch(/save it as \.docx/);
  });
});

describe('file validation', () => {
  const asUpload = (originalname: string, buffer: Buffer, mimetype = '') => ({ originalname, buffer, mimetype, size: buffer.length });

  it('detects formats from content', () => {
    expect(sniffFormat(PDF)).toBe('pdf');
    expect(sniffFormat(DOCX)).toBe('docx');
    expect(sniffFormat(DOC)).toBe('doc');
    expect(sniffFormat(Buffer.from('MZ\x90\x00 executable'))).toBeNull();
  });

  it('rejects unsupported extensions, mismatched content and mismatched MIME types', () => {
    expect(() => validateDocument(asUpload('notes.txt', Buffer.from('hello')))).toThrow(/Unsupported file type/);
    expect(() => validateDocument(asUpload('malware.pdf', Buffer.from('MZ\x90\x00 this is an exe')))).toThrow(/not a valid PDF/);
    expect(() => validateDocument(asUpload('spec.docx', PDF))).toThrow(/contents are a PDF/);
    expect(() => validateDocument(asUpload('spec.pdf', PDF, 'image/png'))).toThrow(/does not match/);
    expect(validateDocument(asUpload('Spec.PDF', PDF, 'application/pdf'))).toBe('pdf');
    expect(validateDocument(asUpload('spec.docx', DOCX, 'application/octet-stream'))).toBe('docx');
  });

  it('strips directories and unsafe characters from file names', () => {
    expect(sanitizeFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(sanitizeFileName('C:\\Users\\me\\spec<1>.docx')).toBe('spec1.docx');
    expect(sanitizeFileName('...')).toBe('document');
  });
});

describe('document upload API', () => {
  it('uploads PDF, DOCX and DOC files, stores them privately and lists them', async () => {
    const { client, projectId, org } = await setupProject();
    for (const [name, buf] of [['spec.pdf', PDF], ['spec.docx', DOCX], ['legacy.doc', DOC]] as const) {
      const res = await client.post(`/api/projects/${projectId}/documents`).attach('file', buf, name);
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ name, extractionStatus: 'ready', usableForGeneration: true, size: buf.length });
      expect(res.body.data.storageKey).toBeUndefined();
    }
    const list = await client.get(`/api/projects/${projectId}/documents`);
    expect(list.body.data.map((d: { format: string }) => d.format)).toEqual(['pdf', 'docx', 'doc']);
    expect(JSON.stringify(list.body.data)).not.toContain('extractedText');

    const stored = await ProjectDocumentModel.find({ project: projectId }).lean();
    for (const d of stored) {
      expect(d.storageKey).toMatch(new RegExp(`^${org.id}/[a-f0-9]{32}$`));
      const full = path.join(env.UPLOAD_DIR, d.storageKey);
      expect(fs.statSync(full).mode & 0o777).toBe(0o600);
    }
    const detail = await client.get(`/api/projects/${projectId}/documents/${stored[0]._id}`);
    expect(detail.body.data.excerpt).toContain('FreshCart');
  });

  it('rejects unsupported, disguised, duplicate and oversized files without storing them', async () => {
    const { client, projectId } = await setupProject();
    const txt = await client.post(`/api/projects/${projectId}/documents`).attach('file', Buffer.from('plain text requirements'), 'notes.txt');
    expect(txt.status).toBe(415);
    expect(txt.body.error.code).toBe('UNSUPPORTED_FILE');
    const fake = await client.post(`/api/projects/${projectId}/documents`).attach('file', Buffer.from('MZ\x90\x00 not a pdf'), 'spec.pdf');
    expect(fake.status).toBe(415);

    expect((await client.post(`/api/projects/${projectId}/documents`).attach('file', PDF, 'spec.pdf')).status).toBe(201);
    const dupe = await client.post(`/api/projects/${projectId}/documents`).attach('file', PDF, 'copy.pdf');
    expect(dupe.status).toBe(409);

    const prev = env.MAX_UPLOAD_MB;
    // multer reads the limit at startup, so exercise it through the configured 10 MB default.
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(prev * 1024 * 1024 + 10)]);
    const tooBig = await client.post(`/api/projects/${projectId}/documents`).attach('file', big, 'big.pdf');
    expect(tooBig.status).toBe(413);
    expect(await ProjectDocumentModel.countDocuments({ project: projectId })).toBe(1);
  });

  it('keeps empty and scanned documents with an explanation and rejects unreadable ones', async () => {
    const { client, projectId } = await setupProject();
    const scan = await client.post(`/api/projects/${projectId}/documents`).attach('file', file('scanned.pdf'), 'scan.pdf');
    expect(scan.status).toBe(201);
    expect(scan.body.data).toMatchObject({ extractionStatus: 'needs_ocr', usableForGeneration: false });
    expect(scan.body.data.extractionMessage).toMatch(/OCR/);
    const empty = await client.post(`/api/projects/${projectId}/documents`).attach('file', file('empty.docx'), 'empty.docx');
    expect(empty.body.data.extractionStatus).toBe('empty');
    const corrupt = await client.post(`/api/projects/${projectId}/documents`).attach('file', Buffer.concat([DOC.subarray(0, 8), Buffer.alloc(600, 7)]), 'broken.doc');
    expect(corrupt.status).toBe(422);
    expect(corrupt.body.error.code).toBe('UNREADABLE_DOCUMENT');
  });

  it('deletes a document and its stored file', async () => {
    const { client, projectId } = await setupProject();
    const up = await client.post(`/api/projects/${projectId}/documents`).attach('file', DOCX, 'spec.docx');
    const doc = await ProjectDocumentModel.findById(up.body.data.id).lean();
    const full = path.join(env.UPLOAD_DIR, doc!.storageKey);
    expect(fs.existsSync(full)).toBe(true);
    expect((await client.delete(`/api/projects/${projectId}/documents/${up.body.data.id}`)).status).toBe(200);
    expect(fs.existsSync(full)).toBe(false);
    expect((await client.get(`/api/projects/${projectId}/documents`)).body.data).toHaveLength(0);
  });

  it('enforces organization-level access control and role permissions', async () => {
    const { client, projectId, pm, org } = await setupProject();
    const up = await client.post(`/api/projects/${projectId}/documents`).attach('file', PDF, 'spec.pdf');
    const docId = up.body.data.id;

    // A user from another organization cannot see, upload to or delete the document,
    // even when sending their own valid organization header.
    const outsider = await registerUser('Outsider');
    const otherOrg = await createOrg(outsider.token, 'Other Co');
    const o = as(outsider.token, otherOrg.id);
    expect((await o.get(`/api/projects/${projectId}/documents`)).status).toBe(404);
    expect((await o.get(`/api/projects/${projectId}/documents/${docId}`)).status).toBe(404);
    expect((await o.delete(`/api/projects/${projectId}/documents/${docId}`)).status).toBe(404);
    expect((await o.post(`/api/projects/${projectId}/documents`).attach('file', DOCX, 'x.docx')).status).toBe(404);
    // ...or by spoofing the victim's organization header.
    expect((await as(outsider.token, org.id).get(`/api/projects/${projectId}/documents`)).status).toBe(404);

    // A document id from another project in the same org is not reachable through this project.
    const p2 = await client.post('/api/projects').send({ name: 'Other project' });
    expect((await client.get(`/api/projects/${p2.body.data.id}/documents/${docId}`)).status).toBe(404);

    // Developers can read the list but not upload or delete.
    const dev = await registerUser('Dev');
    await addMember(pm.token, org.id, dev.email, 'developer');
    const d = as(dev.token, org.id);
    expect((await d.get(`/api/projects/${projectId}/documents`)).status).toBe(200);
    expect((await d.post(`/api/projects/${projectId}/documents`).attach('file', DOCX, 'x.docx')).status).toBe(403);
    expect((await d.delete(`/api/projects/${projectId}/documents/${docId}`)).status).toBe(403);
    expect(await ProjectDocumentModel.countDocuments({})).toBe(1);
  });

  it('removes documents and files when the project is deleted', async () => {
    const { client, projectId } = await setupProject();
    const up = await client.post(`/api/projects/${projectId}/documents`).attach('file', PDF, 'spec.pdf');
    const doc = await ProjectDocumentModel.findById(up.body.data.id).lean();
    expect((await client.delete(`/api/projects/${projectId}`)).status).toBe(200);
    expect(await ProjectDocumentModel.countDocuments({})).toBe(0);
    expect(fs.existsSync(path.join(env.UPLOAD_DIR, doc!.storageKey))).toBe(false);
  });
});

describe('generation from documents', () => {
  it('generates a PRD from an uploaded document plus the brief, and records the sources', async () => {
    const provider = new ScriptedProvider(() => structuredClone(validPrd));
    setLLMProviderOverride(provider);
    const { client, projectId } = await setupProject();
    await client.post(`/api/projects/${projectId}/documents`).attach('file', DOCX, 'freshcart.docx');
    await client.post(`/api/projects/${projectId}/documents`).attach('file', file('scanned.pdf'), 'scan.pdf');
    await client.put(`/api/projects/${projectId}/brief`).send({ productDescription: 'Focus on Pune' });

    const submit = await client.post(`/api/projects/${projectId}/brief/submit`);
    expect(submit.status).toBe(202);
    await drainJobs();

    const prompt = provider.calls[0].prompt;
    expect(prompt).toContain('<document name="freshcart.docx">');
    expect(prompt).toContain('two-hour delivery slot');
    expect(prompt).toContain('Focus on Pune');
    expect(prompt).not.toContain('scan.pdf');

    const prd = await client.get(`/api/projects/${projectId}/prd`);
    expect(prd.body.data.generationStatus).toBe('completed');
    expect(prd.body.data.sources).toEqual([expect.objectContaining({ name: 'freshcart.docx', format: 'docx', truncated: false })]);
    const versions = await client.get(`/api/projects/${projectId}/prd/versions`);
    expect(versions.body.data[0].sources).toEqual([{ name: 'freshcart.docx', format: 'docx' }]);
    // Sources survive deletion of the document.
    const docs = await client.get(`/api/projects/${projectId}/documents`);
    await client.delete(`/api/projects/${projectId}/documents/${docs.body.data[0].id}`);
    expect((await PrdModel.findOne({ project: projectId }).lean())!.sources[0].name).toBe('freshcart.docx');
  });

  it('refuses to generate when only unusable documents exist and there is no brief', async () => {
    setLLMProviderOverride(new ScriptedProvider(() => structuredClone(validPrd)));
    const { client, projectId } = await setupProject();
    await client.post(`/api/projects/${projectId}/documents`).attach('file', file('scanned.pdf'), 'scan.pdf');
    const submit = await client.post(`/api/projects/${projectId}/brief/submit`);
    expect(submit.status).toBe(400);
    expect(submit.body.error.message).toMatch(/upload a readable requirements document/);
    expect((await client.post(`/api/projects/${projectId}/generate-prd`)).status).toBe(400);
  });
});
