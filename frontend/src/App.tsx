import { useEffect } from 'react';
import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { refreshSession } from '@/lib/api';
import { loadMe } from '@/api/hooks';
import { useAuthStore } from '@/stores/auth';
import { AppShell } from '@/components/AppShell';
import { GuestOnly, RequireAuth, RequireOrg } from '@/components/Guards';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { CreateProjectPage } from '@/pages/CreateProjectPage';
import { ProjectOverviewPage } from '@/pages/ProjectOverviewPage';
import { BriefEditorPage } from '@/pages/BriefEditorPage';
import { PrdPage } from '@/pages/PrdPage';
import { SettingsPage } from '@/pages/SettingsPage';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="text-5xl font-semibold text-muted-foreground/40">404</div>
      <p className="mt-2 text-muted-foreground">This page does not exist.</p>
      <Button asChild variant="outline" className="mt-6"><Link to="/">Go to dashboard</Link></Button>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        element: <RequireOrg />,
        children: [
          {
            element: <AppShell />,
            children: [
              { path: '/', element: <DashboardPage /> },
              { path: '/projects', element: <ProjectsPage /> },
              { path: '/projects/new', element: <CreateProjectPage /> },
              { path: '/projects/:id', element: <ProjectOverviewPage /> },
              { path: '/projects/:id/brief', element: <BriefEditorPage /> },
              { path: '/projects/:id/prd', element: <PrdPage /> },
              { path: '/settings', element: <SettingsPage /> },
              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
    ],
  },
]);

/** Restores the session from the HTTP-only refresh cookie on first load. */
function useBootstrapSession() {
  useEffect(() => {
    (async () => {
      const ok = await refreshSession();
      if (!ok) return useAuthStore.getState().clear();
      try {
        await loadMe();
      } catch {
        useAuthStore.getState().clear();
      }
    })();
  }, []);
}

export default function App() {
  useBootstrapSession();
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <RouterProvider router={router} />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
