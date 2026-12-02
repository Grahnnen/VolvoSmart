import { apiRequest } from './request';

export interface Session {
  username: string;
  vehicleId: string;
  /** Which vehicle link the server uses, e.g. "VolvoSmart server · simulated vehicle". */
  service: string;
}

export class AuthApi {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  /** The current session, or null when not signed in. */
  async me(): Promise<Session | null> {
    try {
      return await apiRequest<Session>(this.baseUrl, '/api/auth/me');
    } catch (e) {
      if (e instanceof Error && 'status' in e && e.status === 401) return null;
      throw e;
    }
  }

  login(username: string, password: string) {
    return apiRequest<void>(this.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  }

  logout() {
    return apiRequest<void>(this.baseUrl, '/api/auth/logout', { method: 'POST' });
  }
}
