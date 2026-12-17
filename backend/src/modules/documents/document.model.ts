import { Schema, model, Types } from 'mongoose';
import { DOCUMENT_FORMATS } from './fileType';

export const EXTRACTION_STATUSES = ['ready', 'empty', 'needs_ocr', 'failed'] as const;

/**
 * An uploaded requirements document. The file itself lives in private storage under `storageKey`
 * (a random name, never derived from user input); the extracted text is stored here for generation.
 */
const projectDocumentSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true },
    uploadedBy: { type: Types.ObjectId, ref: 'User', required: true },
    originalName: { type: String, required: true, maxlength: 200 },
    format: { type: String, enum: DOCUMENT_FORMATS, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    storageKey: { type: String, required: true },
    extractionStatus: { type: String, enum: EXTRACTION_STATUSES, required: true },
    extractionMessage: { type: String, default: null },
    extractedText: { type: String, default: '', select: false },
    textLength: { type: Number, default: 0 },
    pageCount: { type: Number, default: null },
  },
  { timestamps: true },
);
projectDocumentSchema.index({ organization: 1, project: 1, createdAt: 1 });

export const ProjectDocumentModel = model('ProjectDocument', projectDocumentSchema);
