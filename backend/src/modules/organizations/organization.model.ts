import { Schema, model, Types } from 'mongoose';
import { ROLES } from '../../config/roles';

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    // Code that lets a registered user join as a Developer. Admins can rotate it.
    joinCode: { type: String, required: true, unique: true, select: false },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const OrganizationModel = model('Organization', organizationSchema);

const memberSchema = new Schema(
  {
    organization: { type: Types.ObjectId, ref: 'Organization', required: true },
    user: { type: Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true },
    invitedBy: { type: Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
memberSchema.index({ organization: 1, user: 1 }, { unique: true });
memberSchema.index({ user: 1 });

export const OrganizationMemberModel = model('OrganizationMember', memberSchema);
