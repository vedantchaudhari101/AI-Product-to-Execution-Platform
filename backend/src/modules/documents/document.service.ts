import { createHash } from 'node:crypto';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import { assertProjectInOrg } from '../projects/project.service';
import { FileValidationError, FORMAT_INFO, sanitizeFileName, validateDocument } from './fileType';
import { ProjectDocumentModel } from './document.model';
import { deleteFile, saveFile } from './storage';
import { extractText } from './textExtraction';

type DocLike = InstanceType<typeof ProjectDocumentModel>;

export function toDocumentDto(d: DocLike) {
  return {
    id: String(d._id),
    projectId: String(d.project),
    name: d.originalName,
    format: d.format,
    formatLabel: FORMAT_INFO[d.format as keyof typeof FORMAT_INFO].label,
    size: d.size,
    extractionStatus: d.extractionStatus,
    extractionMessage: d.extractionMessage,
    textLength: d.textLength,
    pageCount: d.pageCount,
    usableForGeneration: d.extractionStatus === 'ready',
    uploadedBy: String(d.uploadedBy),
    createdAt: d.createdAt,
  };
}
export type DocumentDto = ReturnType<typeof toDocumentDto>;

export async function listDocuments(orgId: Types.ObjectId, projectId: string) {
  await assertProjectInOrg(orgId, projectId);
  const docs = await ProjectDocumentModel.find({ project: projectId, organization: orgId }).sort({ createdAt: 1 });
  return docs.map(toDocumentDto);
}

/** Returns a short excerpt so users can check what was extracted. Never returns the original file. */
export async function getDocument(orgId: Types.ObjectId, projectId: string, documentId: string) {
  await assertProjectInOrg(orgId, projectId);
  const doc = await ProjectDocumentModel.findOne({ _id: documentId, project: projectId, organization: orgId }).select('+extractedText');
  if (!doc) throw AppError.notFound('Document');
  return { ...toDocumentDto(doc), excerpt: doc.extractedText.slice(0, 3000) };
}

/**
 * Validates, extracts and stores an uploaded document in one request. Rejected or unreadable files
 * are never stored.
 */
export async function uploadDocument(
  orgId: Types.ObjectId,
  projectId: string,
  userId: string,
  file: { originalname: string; mimetype: string; buffer: Buffer; size: number } | undefined,
) {
  const project = await assertProjectInOrg(orgId, projectId);
  if (!file) throw AppError.badRequest('Attach a file in the "file" field');

  const count = await ProjectDocumentModel.countDocuments({ project: project._id, organization: orgId });
  if (count >= env.MAX_DOCUMENTS_PER_PROJECT) {
    throw AppError.badRequest(`A project can have up to ${env.MAX_DOCUMENTS_PER_PROJECT} documents. Remove one before uploading another.`);
  }

  let format;
  try {
    format = validateDocument(file);
  } catch (err) {
    if (err instanceof FileValidationError) throw new AppError(415, 'UNSUPPORTED_FILE', err.message);
    throw err;
  }

  const sha256 = createHash('sha256').update(file.buffer).digest('hex');
  const duplicate = await ProjectDocumentModel.findOne({ project: project._id, organization: orgId, sha256 }).lean();
  if (duplicate) throw AppError.conflict(`This file was already uploaded as "${duplicate.originalName}".`);

  const extraction = await extractText(file.buffer, format);
  // Unparseable files are not kept. Empty and scanned documents are kept with a clear status so
  // the user sees why they will not be used, but they are never sent to the AI.
  if (extraction.status === 'failed') throw new AppError(422, 'UNREADABLE_DOCUMENT', extraction.message ?? 'This document could not be read.');
  const storageKey = await saveFile(String(orgId), file.buffer);
  try {
    const doc = await ProjectDocumentModel.create({
      organization: orgId,
      project: project._id,
      uploadedBy: userId,
      originalName: sanitizeFileName(file.originalname),
      format,
      mimeType: FORMAT_INFO[format].mime,
      size: file.size,
      sha256,
      storageKey,
      extractionStatus: extraction.status,
      extractionMessage: extraction.message,
      extractedText: extraction.text,
      textLength: extraction.text.length,
      pageCount: extraction.pageCount,
    });
    logger.info({ documentId: String(doc._id), format, status: extraction.status }, 'Document uploaded');
    return toDocumentDto(doc);
  } catch (err) {
    await deleteFile(storageKey).catch(() => undefined);
    throw err;
  }
}

export async function deleteDocument(orgId: Types.ObjectId, projectId: string, documentId: string) {
  await assertProjectInOrg(orgId, projectId);
  const doc = await ProjectDocumentModel.findOneAndDelete({ _id: documentId, project: projectId, organization: orgId });
  if (!doc) throw AppError.notFound('Document');
  await deleteFile(doc.storageKey).catch((err) => logger.warn({ err, documentId }, 'Could not delete stored file'));
}

export async function deleteProjectDocuments(orgId: Types.ObjectId, projectId: Types.ObjectId) {
  const docs = await ProjectDocumentModel.find({ project: projectId, organization: orgId }).select('storageKey').lean();
  await ProjectDocumentModel.deleteMany({ project: projectId, organization: orgId });
  await Promise.all(docs.map((d) => deleteFile(d.storageKey).catch(() => undefined)));
}

/** Text of every usable document, oldest first, for PRD generation. */
export async function loadDocumentsForGeneration(orgId: Types.ObjectId, projectId: Types.ObjectId | string) {
  const docs = await ProjectDocumentModel.find({ project: projectId, organization: orgId, extractionStatus: 'ready' })
    .select('+extractedText')
    .sort({ createdAt: 1 });
  return docs.map((d) => ({ id: String(d._id), name: d.originalName, format: d.format, text: d.extractedText }));
}

export async function countUsableDocuments(orgId: Types.ObjectId, projectId: Types.ObjectId | string) {
  return ProjectDocumentModel.countDocuments({ project: projectId, organization: orgId, extractionStatus: 'ready' });
}
