import { Schema, model, Types } from 'mongoose';

/** The user's own input. Kept separate from the PRD so AI output never overwrites what the user wrote. */
const productBriefSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    project: { type: Types.ObjectId, ref: 'Project', required: true, unique: true },
    productDescription: { type: String, default: '', maxlength: 20000 },
    problemStatement: { type: String, default: '', maxlength: 5000 },
    targetAudience: { type: String, default: '', maxlength: 3000 },
    objectives: { type: [String], default: [] },
    expectedFeatures: { type: [String], default: [] },
    constraints: { type: String, default: '', maxlength: 5000 },
    status: { type: String, enum: ['draft', 'submitted'], default: 'draft' },
    submittedAt: { type: Date, default: null },
    updatedBy: { type: Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
productBriefSchema.index({ organization: 1, project: 1 });

export const ProductBriefModel = model('ProductBrief', productBriefSchema);
