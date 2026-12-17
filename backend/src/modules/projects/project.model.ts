import { Schema, model, Types } from 'mongoose';

export const PROJECT_STATUSES = ['draft', 'planning', 'active', 'completed', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

const projectSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    owner: { type: Types.ObjectId, ref: 'User', required: true },
    targetDeadline: { type: Date, default: null },
    teamSize: { type: Number, min: 1, max: 1000, default: null },
    status: { type: String, enum: PROJECT_STATUSES, default: 'draft' },
  },
  { timestamps: true },
);
// Every project query is tenant-scoped, so organization leads each index.
projectSchema.index({ organization: 1, updatedAt: -1 });
projectSchema.index({ organization: 1, status: 1 });
projectSchema.index({ organization: 1, name: 'text', description: 'text' });

export const ProjectModel = model('Project', projectSchema);
