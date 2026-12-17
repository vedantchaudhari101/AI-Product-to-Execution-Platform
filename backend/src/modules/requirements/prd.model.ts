import { Schema, model, Types } from 'mongoose';

export const GENERATION_STATUSES = ['not_started', 'generating', 'completed', 'failed'] as const;
export const APPROVAL_STATUSES = ['draft', 'approved'] as const;
export const ASSUMPTION_STATUSES = ['pending', 'confirmed', 'rejected'] as const;
export const ANSWER_STATUSES = ['answered', 'incorporated'] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];
/** preparing: inputs packaged; drafting: waiting on the AI; validating: checking its output; saving: writing the version. */
export const GENERATION_STAGES = ['preparing', 'drafting', 'validating', 'saving'] as const;
export type GenerationStage = (typeof GENERATION_STAGES)[number];
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];
export type AssumptionStatus = (typeof ASSUMPTION_STATUSES)[number];

/** Documents a PRD version was generated from. Kept even if the document is later deleted. */
const sourceRefSchema = new Schema(
  {
    documentId: { type: Types.ObjectId, ref: 'ProjectDocument', required: true },
    name: { type: String, required: true },
    format: { type: String, required: true },
    charsUsed: { type: Number, default: 0 },
    truncated: { type: Boolean, default: false },
  },
  { _id: false },
);

/**
 * The user's decision on an AI assumption, keyed by assumption id. Stored outside `content` so it
 * survives new PRD versions. `statement` snapshots the wording the user reviewed.
 */
const assumptionReviewSchema = new Schema(
  {
    assumptionId: { type: String, required: true },
    statement: { type: String, required: true },
    status: { type: String, enum: ASSUMPTION_STATUSES, required: true },
    note: { type: String, default: '', maxlength: 2000 },
    updatedBy: { type: Types.ObjectId, ref: 'User', required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false },
);

/** The user's answer to a clarification question, keyed by question id. */
const questionAnswerSchema = new Schema(
  {
    questionId: { type: String, required: true },
    question: { type: String, required: true },
    answer: { type: String, default: '', maxlength: 5000 },
    selectedOptions: { type: [String], default: [] },
    status: { type: String, enum: ANSWER_STATUSES, default: 'answered' },
    incorporatedInVersion: { type: Number, default: null },
    updatedBy: { type: Types.ObjectId, ref: 'User', required: true },
    updatedAt: { type: Date, required: true },
  },
  { _id: false },
);

/**
 * Current PRD for a project. `content` is validated by PrdContentSchema (Zod) before every write,
 * so it is stored as Mixed rather than duplicating the schema in Mongoose. Older documents may
 * hold v1 content; it is upgraded when read (see ai/prd.legacy.ts).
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
    /** Real checkpoint of a running generation (see GENERATION_STAGES); null when idle. */
    generationStage: { type: String, enum: [...GENERATION_STAGES, null], default: null },
    lastGeneratedAt: { type: Date, default: null },
    approvalStatus: { type: String, enum: APPROVAL_STATUSES, default: 'draft' },
    approvedBy: { type: Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    approvedVersion: { type: Number, default: null },
    aiProvider: { type: String, default: null },
    aiModel: { type: String, default: null },
    sources: { type: [sourceRefSchema], default: [] },
    assumptionReviews: { type: [assumptionReviewSchema], default: [] },
    questionAnswers: { type: [questionAnswerSchema], default: [] },
    /** IDs in the current content, so project lists can show review progress without loading content. */
    contentIndex: {
      type: new Schema(
        {
          assumptionIds: { type: [String], default: [] },
          questionIds: { type: [String], default: [] },
          requiredQuestionIds: { type: [String], default: [] },
          functionalRequirements: { type: Number, default: 0 },
          userStories: { type: Number, default: 0 },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, minimize: false },
);
prdSchema.index({ organization: 1, generationStatus: 1, approvalStatus: 1 });

export const PrdModel = model('PRD', prdSchema);

export const VERSION_SOURCES = ['generated', 'edited', 'refined', 'restored'] as const;
export type VersionSource = (typeof VERSION_SOURCES)[number];

/** Immutable snapshot of every accepted PRD state: generations, AI refinements, restores and manual edits. */
const prdVersionSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true },
    prd: { type: Types.ObjectId, ref: 'PRD', required: true },
    version: { type: Number, required: true },
    source: { type: String, enum: VERSION_SOURCES, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    changeSummary: { type: String, default: '' },
    /** The refinement request (prompt + AI explanation) this version came from, if any. */
    refinement: { type: Types.ObjectId, ref: 'PRDRefinement', default: null },
    restoredFrom: { type: Number, default: null },
    changedSections: { type: [String], default: [] },
    sources: { type: [sourceRefSchema], default: [] },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    aiProvider: { type: String, default: null },
    aiModel: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);
prdVersionSchema.index({ prd: 1, version: -1 }, { unique: true });
prdVersionSchema.index({ organization: 1, project: 1 });

export const PrdVersionModel = model('PRDVersion', prdVersionSchema);

export const REFINEMENT_KINDS = ['prompt', 'clarifications'] as const;
export const REFINEMENT_STATUSES = ['generating', 'ready', 'failed', 'accepted', 'rejected', 'superseded'] as const;
export type RefinementStatus = (typeof REFINEMENT_STATUSES)[number];

/**
 * One AI refinement request and its proposed PRD. A proposal never changes the PRD by itself:
 * accepting it creates a new PrdVersion; rejecting it leaves the PRD as it was. Together these
 * documents are the refinement history.
 */
const prdRefinementSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true },
    prd: { type: Types.ObjectId, ref: 'PRD', required: true },
    kind: { type: String, enum: REFINEMENT_KINDS, required: true },
    prompt: { type: String, required: true, maxlength: 4000 },
    baseVersion: { type: Number, required: true },
    status: { type: String, enum: REFINEMENT_STATUSES, default: 'generating' },
    startedAt: { type: Date, required: true },
    proposedContent: { type: Schema.Types.Mixed, default: null },
    summary: { type: String, default: '' },
    changes: { type: [{ section: String, description: String, _id: false }], default: [] },
    changedSections: { type: [String], default: [] },
    warnings: { type: [String], default: [] },
    error: { type: String, default: null },
    resultVersion: { type: Number, default: null },
    rejectionReason: { type: String, default: '' },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    decidedBy: { type: Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    aiProvider: { type: String, default: null },
    aiModel: { type: String, default: null },
  },
  { timestamps: true, minimize: false },
);
prdRefinementSchema.index({ prd: 1, createdAt: -1 });
prdRefinementSchema.index({ organization: 1, project: 1, status: 1 });

export const PrdRefinementModel = model('PRDRefinement', prdRefinementSchema);
