import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import type {
  AIStatus, Brief, DashboardStats, Member, Organization, Paginated, Prd, PrdContent, PrdVersionSummary, Project, Role, User,
} from './types';

/* ---------- auth & session ---------- */

type Session = { user: User; accessToken: string };
type Me = { user: User; organizations: Organization[] };

export async function loadMe() {
  const me = await api<Me>('/auth/me', { org: false });
  useAuthStore.getState().completeSession(me.user, me.organizations);
  return me;
}

function useSessionMutation<V>(path: string) {
  return useMutation({
    mutationFn: async (vars: V) => {
      const session = await api<Session>(path, { method: 'POST', body: vars, org: false });
      useAuthStore.getState().setSession(session);
      await loadMe();
      return session;
    },
  });
}
export const useLogin = () => useSessionMutation<{ email: string; password: string }>('/auth/login');
export const useRegister = () => useSessionMutation<{ name: string; email: string; password: string }>('/auth/register');
export const useGoogleLogin = () => useSessionMutation<{ credential: string }>('/auth/google');

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST', org: false }),
    onSettled: () => {
      useAuthStore.getState().clear();
      qc.clear();
    },
  });
}

export const useAuthConfig = () =>
  useQuery({ queryKey: ['auth-config'], queryFn: () => api<{ googleClientId: string | null }>('/auth/config', { org: false }), staleTime: Infinity });

export function useUpdateProfile() {
  return useMutation({
    mutationFn: (body: { name?: string; avatarUrl?: string | null }) => api<User>('/users/me', { method: 'PATCH', body, org: false }),
    onSuccess: (u) => useAuthStore.getState().setUser(u),
  });
}
export const useChangePassword = () =>
  useMutation({ mutationFn: (body: { currentPassword?: string; newPassword: string }) => api('/users/me/password', { method: 'POST', body, org: false }) });

/* ---------- organizations ---------- */

export function useCreateOrg() {
  return useMutation({
    mutationFn: (body: { name: string; description?: string }) => api<Organization>('/organizations', { method: 'POST', body, org: false }),
    onSuccess: async (org) => {
      await loadMe();
      useAuthStore.getState().setActiveOrg(org.id);
    },
  });
}
export function useJoinOrg() {
  return useMutation({
    mutationFn: (code: string) => api<Organization>('/organizations/join', { method: 'POST', body: { code }, org: false }),
    onSuccess: async (org) => {
      await loadMe();
      useAuthStore.getState().setActiveOrg(org.id);
    },
  });
}
export const useOrgDetails = (orgId: string | null) =>
  useQuery({ queryKey: ['org', orgId], queryFn: () => api<Organization>(`/organizations/${orgId}`, { org: false }), enabled: !!orgId });
export const useMembers = (orgId: string | null) =>
  useQuery({ queryKey: ['members', orgId], queryFn: () => api<Member[]>(`/organizations/${orgId}/members`, { org: false }), enabled: !!orgId });

export function useOrgMutations(orgId: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['members', orgId] });
    void qc.invalidateQueries({ queryKey: ['org', orgId] });
  };
  return {
    addMember: useMutation({
      mutationFn: (body: { email: string; role: Role }) => api<Member>(`/organizations/${orgId}/members`, { method: 'POST', body, org: false }),
      onSuccess: invalidate,
    }),
    updateRole: useMutation({
      mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
        api(`/organizations/${orgId}/members/${userId}`, { method: 'PATCH', body: { role }, org: false }),
      onSuccess: invalidate,
    }),
    removeMember: useMutation({
      mutationFn: (userId: string) => api(`/organizations/${orgId}/members/${userId}`, { method: 'DELETE', org: false }),
      onSuccess: invalidate,
    }),
    rotateCode: useMutation({
      mutationFn: () => api<{ joinCode: string }>(`/organizations/${orgId}/join-code`, { method: 'POST', org: false }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: (body: { name?: string; description?: string }) => api<Organization>(`/organizations/${orgId}`, { method: 'PATCH', body, org: false }),
      onSuccess: async () => {
        invalidate();
        await loadMe();
      },
    }),
  };
}

/* ---------- projects ---------- */

export type ProjectFilters = { search?: string; status?: string; prdStatus?: string; page?: number; limit?: number; sort?: string };

export function useProjects(filters: ProjectFilters) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({
    queryKey: ['projects', orgId, filters],
    queryFn: () => api<Paginated<Project>>('/projects', { query: filters }),
    enabled: !!orgId,
    placeholderData: keepPreviousData,
  });
}
export function useDashboardStats() {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({ queryKey: ['stats', orgId], queryFn: () => api<DashboardStats>('/projects/stats'), enabled: !!orgId });
}
export function useProject(id: string | undefined) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({ queryKey: ['project', orgId, id], queryFn: () => api<Project>(`/projects/${id}`), enabled: !!orgId && !!id });
}

type ProjectInput = { name?: string; description?: string; targetDeadline?: string | null; teamSize?: number | null; status?: string };

function useInvalidateProjects() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['projects'] });
    void qc.invalidateQueries({ queryKey: ['stats'] });
    void qc.invalidateQueries({ queryKey: ['project'] });
  };
}
export function useCreateProject() {
  const invalidate = useInvalidateProjects();
  return useMutation({ mutationFn: (body: ProjectInput) => api<Project>('/projects', { method: 'POST', body }), onSuccess: invalidate });
}
export function useUpdateProject(id: string) {
  const invalidate = useInvalidateProjects();
  return useMutation({ mutationFn: (body: ProjectInput) => api<Project>(`/projects/${id}`, { method: 'PATCH', body }), onSuccess: invalidate });
}
export function useDeleteProject() {
  const invalidate = useInvalidateProjects();
  return useMutation({ mutationFn: (id: string) => api(`/projects/${id}`, { method: 'DELETE' }), onSuccess: invalidate });
}

/* ---------- brief & PRD ---------- */

export function useBrief(projectId: string | undefined) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({ queryKey: ['brief', orgId, projectId], queryFn: () => api<Brief>(`/projects/${projectId}/brief`), enabled: !!orgId && !!projectId });
}

export type BriefInput = Partial<Omit<Brief, 'status' | 'submittedAt' | 'updatedAt' | 'projectDescription'>>;

export function useSaveBrief(projectId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (body: BriefInput) => api<Brief>(`/projects/${projectId}/brief`, { method: 'PUT', body }),
    onSuccess: (brief) => {
      qc.setQueryData(['brief', useAuthStore.getState().activeOrgId, projectId], brief);
      invalidate();
    },
  });
}

export function useSubmitBrief(projectId: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: () => api<{ brief: Brief; prd: Prd }>(`/projects/${projectId}/brief/submit`, { method: 'POST' }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['brief'] });
      void qc.invalidateQueries({ queryKey: ['prd'] });
      invalidate();
    },
  });
}

export function usePrd(projectId: string | undefined) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['prd', orgId, projectId],
    queryFn: async () => {
      const prd = await api<Prd>(`/projects/${projectId}/prd`);
      const prev = qc.getQueryData<Prd>(['prd', orgId, projectId]);
      // When a generation finishes, refresh lists and history that depend on it.
      if (prev?.generationStatus === 'generating' && prd.generationStatus !== 'generating') {
        void qc.invalidateQueries({ queryKey: ['projects'] });
        void qc.invalidateQueries({ queryKey: ['stats'] });
        void qc.invalidateQueries({ queryKey: ['project'] });
        void qc.invalidateQueries({ queryKey: ['prd-versions'] });
      }
      return prd;
    },
    enabled: !!orgId && !!projectId,
    // Poll while the LLM is working in the background.
    refetchInterval: (q) => (q.state.data?.generationStatus === 'generating' ? 2500 : false),
  });
}

function usePrdMutation<V>(projectId: string, fn: (v: V) => Promise<Prd>) {
  const qc = useQueryClient();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: fn,
    onSuccess: (prd) => {
      qc.setQueryData(['prd', useAuthStore.getState().activeOrgId, projectId], prd);
      void qc.invalidateQueries({ queryKey: ['prd-versions'] });
      invalidate();
    },
  });
}
export const useGeneratePrd = (projectId: string) =>
  usePrdMutation<void>(projectId, () => api<Prd>(`/projects/${projectId}/generate-prd`, { method: 'POST' }));
export const useUpdatePrd = (projectId: string) =>
  usePrdMutation<{ content: PrdContent; baseVersion: number; changeSummary?: string }>(projectId, (body) =>
    api<Prd>(`/projects/${projectId}/prd`, { method: 'PATCH', body }),
  );
export const useApprovePrd = (projectId: string) =>
  usePrdMutation<void>(projectId, () => api<Prd>(`/projects/${projectId}/prd/approve`, { method: 'POST' }));
export const useReopenPrd = (projectId: string) =>
  usePrdMutation<void>(projectId, () => api<Prd>(`/projects/${projectId}/prd/reopen`, { method: 'POST' }));

export function usePrdVersions(projectId: string | undefined) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({
    queryKey: ['prd-versions', orgId, projectId],
    queryFn: () => api<PrdVersionSummary[]>(`/projects/${projectId}/prd/versions`),
    enabled: !!orgId && !!projectId,
  });
}
export function usePrdVersion(projectId: string, version: number | null) {
  const orgId = useAuthStore((s) => s.activeOrgId);
  return useQuery({
    queryKey: ['prd-version', orgId, projectId, version],
    queryFn: () => api<PrdVersionSummary & { content: PrdContent }>(`/projects/${projectId}/prd/versions/${version}`),
    enabled: !!orgId && version !== null,
    staleTime: Infinity,
  });
}

export const useAIStatus = () => useQuery({ queryKey: ['ai-status'], queryFn: () => api<AIStatus>('/ai/status', { org: false }), staleTime: 60_000 });

export function useCan() {
  const org = useAuthStore((s) => s.organizations.find((o) => o.id === s.activeOrgId));
  return (p: Organization['permissions'][number]) => !!org?.permissions.includes(p);
}
