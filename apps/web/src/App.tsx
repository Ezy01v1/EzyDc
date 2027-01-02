import type { UserSelf } from '@ezydc/shared';
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useMatches } from 'react-router';
import type { AppPage } from './features/app/AppLayout';
import { Connecting } from './components/Connecting';
import { RouteError } from './components/ErrorBoundary';
import { Splash } from './components/Splash';
import { type BootPhase, bootSession } from './lib/boot';
import { lastUser, rememberUser, startOfflineCache } from './lib/offline';
import { registerServiceWorker, syncPush } from './lib/push';
import { queryClient } from './lib/queryClient';
import { useAuth } from './stores/auth';
import './stores/appearance';

// Code splitting por ruta: el login no descarga la app y viceversa.
const LoginPage = lazy(() => import('./features/auth/LoginPage'));
const RegisterPage = lazy(() => import('./features/auth/RegisterPage'));
const ResetPage = lazy(() => import('./features/auth/ResetPage'));
const AppLayout = lazy(() => import('./features/app/AppLayout'));
const InvitePage = lazy(() => import('./features/invite/InvitePage'));

function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  const loc = useLocation();
  if (status === 'anon') return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  if (status === 'authed') return <Navigate to="/channels/@me" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const page = (useMatches().at(-1)?.handle as AppPage | undefined) ?? 'channels';
  return <><Outlet /><AppLayout page={page} /></>;
}

const withSuspense = (node: ReactNode) => <Suspense fallback={<Splash />}>{node}</Suspense>;

const router = createBrowserRouter([
  { path: '/login', element: withSuspense(<GuestOnly><LoginPage /></GuestOnly>) },
  { path: '/register', element: withSuspense(<GuestOnly><RegisterPage /></GuestOnly>) },
  { path: '/recuperar', element: withSuspense(<ResetPage />) },
  { path: '/invite/:code', element: withSuspense(<RequireAuth><InvitePage /></RequireAuth>) },
  {
    // Un solo diseño para toda la app: así la llamada sigue viva al cambiar de sección.
    element: withSuspense(<RequireAuth><AppRoutes /></RequireAuth>),
    children: [
      { path: '/channels', element: <Navigate to="/channels/@me" replace /> },
      { path: '/channels/:serverId/:channelId?', element: null, handle: 'channels' satisfies AppPage },
      { path: '/comunidades', element: null, handle: 'communities' satisfies AppPage },
      { path: '/salas', element: null, handle: 'rooms' satisfies AppPage },
      { path: '/buscar', element: null, handle: 'search' satisfies AppPage },
      { path: '/amigos', element: null, handle: 'friends' satisfies AppPage },
    ],
  },
  { path: '*', element: <Navigate to="/channels" replace /> },
].map((route) => ({ ...route, errorElement: <RouteError /> })));

registerServiceWorker((url) => void router.navigate(url));

// Al iniciar sesión (o arrancar con sesión): caché local de esta cuenta + reenganche de push.
// (Desde el login la caché arranca aquí; al abrir la app con sesión ya viene arrancada: es idempotente.)
let sessionFor: string | null = null;
useAuth.subscribe((s) => {
  rememberUser(s.user);
  if (s.user && s.user.id !== sessionFor) {
    sessionFor = s.user.id;
    void startOfflineCache(queryClient, s.user.id);
    void syncPush();
  }
  if (!s.user) sessionFor = null;
});

export function App() {
  const status = useAuth((s) => s.status);
  const setUser = useAuth((s) => s.setUser);

  const [phase, setPhase] = useState<BootPhase>('loading');
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);

  useEffect(() => {
    const abort = new AbortController();
    // Con un tope de 1 s la caché local nunca retrasa el arranque de forma apreciable.
    const withCache = (u: UserSelf) =>
      Promise.race([startOfflineCache(queryClient, u.id), new Promise((r) => setTimeout(r, 1000))]).then(() => setUser(u));
    void bootSession({ cached: lastUser(), onPhase: setPhase, signal: abort.signal }).then((result) => {
      if (abort.signal.aborted) return;
      if (result === 'offline') setPhase('offline');
      else if (result) void withCache(result);
      else setUser(null);
    });
    return () => abort.abort();
  }, [setUser, attempt]);

  // Al volver la conexión se reintenta sin tener que pulsar nada.
  useEffect(() => {
    if (phase !== 'offline') return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [phase]);

  if (status === 'loading') return phase === 'loading' ? <Splash /> : <Connecting offline={phase === 'offline'} onRetry={retry} />;
  return <RouterProvider router={router} />;
}
