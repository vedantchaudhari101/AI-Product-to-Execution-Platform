import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router';
import { useAuthConfig, useGoogleLogin } from '@/api/hooks';
import { errorMessage } from '@/lib/api';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (r: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadGsi() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google Sign-In'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/**
 * Google Identity Services button. The ID token it returns is verified by the backend
 * (POST /api/auth/google); nothing is trusted client-side. Hidden when the server has no client ID.
 */
export function GoogleButton({ text = 'continue_with' }: { text?: 'signin_with' | 'signup_with' | 'continue_with' }) {
  const ref = useRef<HTMLDivElement>(null);
  const { data } = useAuthConfig();
  const google = useGoogleLogin();
  const navigate = useNavigate();
  const clientId = data?.googleClientId;

  useEffect(() => {
    if (!clientId || !ref.current) return;
    let cancelled = false;
    loadGsi()
      .then(() => {
        if (cancelled || !window.google || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) =>
            google.mutate(
              { credential },
              { onSuccess: () => navigate('/'), onError: (e) => toast.error(errorMessage(e)) },
            ),
        });
        window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 352, text, shape: 'rectangular' });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  if (!clientId) return null;
  return (
    <>
      <div className="flex justify-center" ref={ref} />
      <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" /> or with email <div className="h-px flex-1 bg-border" />
      </div>
    </>
  );
}
