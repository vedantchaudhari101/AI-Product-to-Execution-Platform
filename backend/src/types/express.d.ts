import type { Types } from 'mongoose';
import type { Role } from '../config/roles';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. */
      user?: { id: string; _id: Types.ObjectId };
      /** Set by requireOrgMembership: membership verified against the database, never trusted from the client. */
      membership?: { organizationId: Types.ObjectId; role: Role };
    }
  }
}

export {};
