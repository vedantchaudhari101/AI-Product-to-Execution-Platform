import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { permissionsFor, type Role } from '../../config/roles';
import { UserModel } from '../users/user.model';
import { OrganizationMemberModel, OrganizationModel } from './organization.model';

const newJoinCode = () => crypto.randomBytes(9).toString('base64url');

function slugify(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

function toOrgDto(org: { _id: unknown; name: string; slug: string; description?: string | null; createdAt?: Date }, role: Role) {
  return {
    id: String(org._id),
    name: org.name,
    slug: org.slug,
    description: org.description ?? '',
    role,
    permissions: permissionsFor(role),
    createdAt: org.createdAt,
  };
}

export async function createOrganization(userId: string, input: { name: string; description?: string }) {
  const org = await OrganizationModel.create({
    name: input.name,
    description: input.description ?? '',
    slug: slugify(input.name),
    joinCode: newJoinCode(),
    createdBy: userId,
  });
  try {
    await OrganizationMemberModel.create({ organization: org._id, user: userId, role: 'admin' });
  } catch (err) {
    await OrganizationModel.deleteOne({ _id: org._id });
    throw err;
  }
  return toOrgDto(org, 'admin');
}

export async function listMembershipsForUser(userId: string) {
  const memberships = await OrganizationMemberModel.find({ user: userId }).populate('organization').lean();
  return memberships
    .filter((m) => m.organization)
    .map((m) => toOrgDto(m.organization as unknown as Parameters<typeof toOrgDto>[0], m.role as Role));
}

export async function getOrganization(orgId: Types.ObjectId, role: Role) {
  const org = await OrganizationModel.findById(orgId).select(role === 'admin' ? '+joinCode' : '');
  if (!org) throw AppError.notFound('Organization');
  const [memberCount, projectCount] = await Promise.all([
    OrganizationMemberModel.countDocuments({ organization: orgId }),
    mongoose.model('Project').countDocuments({ organization: orgId }),
  ]);
  return {
    ...toOrgDto(org, role),
    memberCount,
    projectCount,
    ...(role === 'admin' ? { joinCode: org.joinCode } : {}),
  };
}

export async function updateOrganization(orgId: Types.ObjectId, role: Role, input: { name?: string; description?: string }) {
  await OrganizationModel.updateOne({ _id: orgId }, { $set: input }, { runValidators: true });
  return getOrganization(orgId, role);
}

export async function rotateJoinCode(orgId: Types.ObjectId) {
  const joinCode = newJoinCode();
  await OrganizationModel.updateOne({ _id: orgId }, { $set: { joinCode } });
  return { joinCode };
}

export async function listMembers(orgId: Types.ObjectId) {
  const members = await OrganizationMemberModel.find({ organization: orgId }).populate('user', 'name email avatarUrl').sort({ createdAt: 1 }).lean();
  return members
    .filter((m) => m.user)
    .map((m) => {
      const u = m.user as unknown as { _id: unknown; name: string; email: string; avatarUrl?: string };
      return { userId: String(u._id), name: u.name, email: u.email, avatarUrl: u.avatarUrl ?? null, role: m.role, joinedAt: m.createdAt };
    });
}

/** Admins add existing registered users by email. (Email invitations for unregistered users are a later phase.) */
export async function addMember(orgId: Types.ObjectId, invitedBy: string, input: { email: string; role: Role }) {
  const user = await UserModel.findOne({ email: input.email });
  if (!user) throw AppError.notFound('No registered user with that email. Ask them to sign up first, or share the join code.');
  const exists = await OrganizationMemberModel.exists({ organization: orgId, user: user._id });
  if (exists) throw AppError.conflict('User is already a member of this organization');
  await OrganizationMemberModel.create({ organization: orgId, user: user._id, role: input.role, invitedBy });
  return { userId: String(user._id), name: user.name, email: user.email, avatarUrl: user.avatarUrl ?? null, role: input.role };
}

async function assertNotLastAdmin(orgId: Types.ObjectId, userId: string) {
  const target = await OrganizationMemberModel.findOne({ organization: orgId, user: userId });
  if (!target) throw AppError.notFound('Member');
  if (target.role === 'admin') {
    const admins = await OrganizationMemberModel.countDocuments({ organization: orgId, role: 'admin' });
    if (admins <= 1) throw AppError.badRequest('An organization must keep at least one admin');
  }
  return target;
}

export async function updateMemberRole(orgId: Types.ObjectId, userId: string, role: Role) {
  const target = await OrganizationMemberModel.findOne({ organization: orgId, user: userId });
  if (!target) throw AppError.notFound('Member');
  if (target.role === 'admin' && role !== 'admin') await assertNotLastAdmin(orgId, userId);
  target.role = role;
  await target.save();
  return { userId, role };
}

export async function removeMember(orgId: Types.ObjectId, userId: string) {
  await assertNotLastAdmin(orgId, userId);
  await OrganizationMemberModel.deleteOne({ organization: orgId, user: userId });
}

export async function joinWithCode(userId: string, code: string) {
  const org = await OrganizationModel.findOne({ joinCode: code });
  if (!org) throw AppError.notFound('Organization for this join code');
  const exists = await OrganizationMemberModel.exists({ organization: org._id, user: userId });
  if (exists) throw AppError.conflict('You are already a member of this organization');
  await OrganizationMemberModel.create({ organization: org._id, user: userId, role: 'developer' });
  return toOrgDto(org, 'developer');
}
