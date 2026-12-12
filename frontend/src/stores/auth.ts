import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Organization, User } from '@/api/types';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: Status;
  /** Access token lives in memory only; the refresh token is an HTTP-only cookie. */
  accessToken: string | null;
  user: User | null;
  organizations: Organization[];
  activeOrgId: string | null;
  /** Stores tokens; status stays unchanged until the user's organizations are loaded. */
  setSession: (s: { accessToken: string; user: User }) => void;
  /** Called once user + organizations are known, so route guards never see a half-loaded session. */
  completeSession: (user: User, orgs: Organization[]) => void;
  setAccessToken: (t: string) => void;
  setUser: (u: User) => void;
  setOrganizations: (orgs: Organization[]) => void;
  setActiveOrg: (id: string) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      status: 'loading',
      accessToken: null,
      user: null,
      organizations: [],
      activeOrgId: null,
      setSession: ({ accessToken, user }) => set({ accessToken, user }),
      completeSession: (user, organizations) => {
        get().setOrganizations(organizations);
        set({ user, status: 'authenticated' });
      },
      setAccessToken: (accessToken) => set({ accessToken }),
      setUser: (user) => set({ user }),
      setOrganizations: (organizations) => {
        const current = get().activeOrgId;
        const activeOrgId = organizations.some((o) => o.id === current) ? current : (organizations[0]?.id ?? null);
        set({ organizations, activeOrgId });
      },
      setActiveOrg: (activeOrgId) => set({ activeOrgId }),
      clear: () => set({ status: 'anonymous', accessToken: null, user: null, organizations: [] }),
    }),
    // Only the selected organization is persisted; it is re-validated against /auth/me on load.
    { name: 'blueprint-auth', partialize: (s) => ({ activeOrgId: s.activeOrgId }) },
  ),
);

export function useActiveOrg(): Organization | null {
  return useAuthStore((s) => s.organizations.find((o) => o.id === s.activeOrgId) ?? null);
}
