/**
 * Role-based access control.
 *
 * Roles are scoped to an organization (a user can be Admin in one org and Viewer in another).
 * Routes check *permissions*, never role names, so Phase 2/3 modules only need to add new
 * permissions here (e.g. 'task:assign', 'integration:manage') without touching middleware.
 */
export const ROLES = ['admin', 'project_manager', 'developer', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'org:read',
  'org:update',
  'member:read',
  'member:manage',
  'project:read',
  'project:create',
  'project:update',
  'project:delete',
  'brief:write',
  'prd:read',
  'prd:generate',
  'prd:edit',
  'prd:approve',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const READ: Permission[] = ['org:read', 'member:read', 'project:read', 'prd:read'];
const MANAGE_PROJECTS: Permission[] = ['project:create', 'project:update', 'brief:write', 'prd:generate', 'prd:edit', 'prd:approve'];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  admin: new Set<Permission>([...READ, ...MANAGE_PROJECTS, 'org:update', 'member:manage', 'project:delete']),
  project_manager: new Set<Permission>([...READ, ...MANAGE_PROJECTS]),
  developer: new Set<Permission>([...READ]),
  viewer: new Set<Permission>([...READ]),
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function permissionsFor(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}
