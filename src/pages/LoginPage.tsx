import { useState, type FormEvent } from 'react';
import { authApi } from '../services';

/** Sign-in screen. Accounts are created on the server only ("user add NAME"), so there is no sign-up. */
export function LoginPage({ onSignedIn }: { onSignedIn(): void }) {
  const bench = import.meta.env.VITE_WIFI_BENCH === '1';
  const [username, setUsername] = useState(bench ? 'bench' : '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await authApi.login(username.trim(), password);
      setPassword('');
      onSignedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <form className="login__form" onSubmit={submit}>
        <p className="wordmark">VolvoSmart</p>
        <h1 className="page-title">{bench ? 'Wi-Fi bench' : 'Sign in'}</h1>
        {bench && <p className="muted">Use the separate app password you chose when pairing the LilyGO.</p>}

        <label className="field">
          <span className="field__label">Username</span>
          <input
            className="field__input"
            name="username"
            readOnly={bench}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={64}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field__label">Password</span>
          <input
            className="field__input"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && (
          <p className="login__error" role="alert">
            {error}
          </p>
        )}

        <button className="btn btn--primary btn--block" type="submit" disabled={busy || !username || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
