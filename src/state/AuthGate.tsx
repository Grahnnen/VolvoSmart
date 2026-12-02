import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorView, LoadingView } from '../components/StateViews';
import { LoginPage } from '../pages/LoginPage';
import { apiMode, authApi, createHttpVehicleApi, createMockVehicleApi, type Session } from '../services';
import { onUnauthorized } from '../services/http/request';
import { VehicleProvider } from './VehicleProvider';

interface AuthContextValue {
  /** Null in mock mode, where there is no server and no sign-in. */
  session: Session | null;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({ session: null, logout: async () => {} });

export const useAuth = () => useContext(AuthContext);

type State = { kind: 'checking' } | { kind: 'signed-out' } | { kind: 'error'; message: string } | { kind: 'signed-in'; session: Session };

/**
 * Decides what the app talks to. In http mode nothing but the sign-in screen is
 * shown until the server confirms a session; vehicle data is never requested before that.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  if (apiMode === 'mock') return <MockMode>{children}</MockMode>;
  return <ServerMode>{children}</ServerMode>;
}

function MockMode({ children }: { children: ReactNode }) {
  const api = useMemo(createMockVehicleApi, []);
  return <VehicleProvider api={api}>{children}</VehicleProvider>;
}

function ServerMode({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'checking' });

  const check = useCallback(async () => {
    setState({ kind: 'checking' });
    try {
      const session = await authApi.me();
      setState(session ? { kind: 'signed-in', session } : { kind: 'signed-out' });
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'Unknown error' });
    }
  }, []);

  useEffect(() => {
    void check();
    return onUnauthorized(() => setState({ kind: 'signed-out' }));
  }, [check]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setState({ kind: 'signed-out' });
    }
  }, []);

  const session = state.kind === 'signed-in' ? state.session : null;
  const api = useMemo(() => (session ? createHttpVehicleApi(session.vehicleId, session.service) : null), [session]);
  const value = useMemo(() => ({ session, logout }), [session, logout]);

  switch (state.kind) {
    case 'checking':
      return <LoadingView label="Connecting to VolvoSmart…" />;
    case 'error':
      return <ErrorView message={state.message} onRetry={() => void check()} />;
    case 'signed-out':
      return <LoginPage onSignedIn={() => void check()} />;
    case 'signed-in':
      return (
        <AuthContext.Provider value={value}>
          <VehicleProvider key={state.session.username} api={api!}>
            {children}
          </VehicleProvider>
        </AuthContext.Provider>
      );
  }
}
