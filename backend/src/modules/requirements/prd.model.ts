import { Schema, model, Types } from 'mongoose';

export const GENERATION_STATUSES = ['not_started', 'generating', 'completed', 'failed'] as const;
export const APPROVAL_STATUSES = ['draft', 'approved'] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/**
 * Current PRD for a project. `content` is validated by PrdContentSchema (Zod) before every write,
 * so it is stored as Mixed rather than duplicating the schema in Mongoose.
 */
const prdSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true, unique: true },
    content: { type: Schema.Types.Mixed, default: null },
    currentVersion: { type: Number, default: 0 },
    generationStatus: { type: String, enum: GENERATION_STATUSES, default: 'not_started' },
    generationError: { type: String, default: null },
    generationStartedAt: { type: Date, default: null },
    lastGeneratedAt: { type: Date, default: null },
    approvalStatus: { type: String, enum: APPROVAL_STATUSES, default: 'draft' },
    approvedBy: { type: Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    approvedVersion: { type: Number, default: null },
    aiProvider: { type: String, default: null },
    aiModel: { type: String, default: null },
  },
  { timestamps: true, minimize: false },
);
prdSchema.index({ organization: 1, generationStatus: 1, approvalStatus: 1 });

export const PrdModel = model('PRD', prdSchema);

export const VERSION_SOURCES = ['generated', 'edited'] as const;

/** Immutable snapshot of every PRD state: each generation and each saved edit. */
const prdVersionSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true },
    prd: { type: Types.ObjectId, ref: 'PRD', required: true },
    version: { type: Number, required: true },
    source: { type: String, enum: VERSION_SOURCES, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    changeSummary: { type: String, default: '' },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    aiProvider: { type: String, default: null },
    aiModel: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
prdVersionSchema.index({ prd: 1, version: -1 }, { unique: true });
prdVersionSchema.index({ organization: 1, project: 1 });

export const PrdVersionModel = model('PRDVersion', prdVersionSchema);
