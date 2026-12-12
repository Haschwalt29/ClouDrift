import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api, { apiErrorDetails, apiErrorMessage, setCredentials } from '../api.js';

const DEMO = { email: 'demo@cloudrift.dev', password: 'demo12345' };

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState(location.pathname === '/register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [details, setDetails] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setDetails([]);
    setSubmitting(true);

    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';

    try {
      const { data } = await api.post(endpoint, { email, password });
      setCredentials(data);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
      setDetails(apiErrorDetails(err));
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo() {
    setMode('login');
    setEmail(DEMO.email);
    setPassword(DEMO.password);
    setError('');
    setDetails([]);
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="auth-brand">ClouDrift</h1>
        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
              setDetails([]);
            }}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
              setDetails([]);
            }}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          {error ? (
            <div className="alert alert-error" role="alert">
              <p>{error}</p>
              {details.length > 0 ? (
                <ul className="error-details">
                  {details.map((detail, index) => (
                    <li key={`${detail.field || 'field'}-${index}`}>
                      {detail.field ? `${detail.field}: ` : ''}
                      {detail.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <button type="submit" className="button primary full" disabled={submitting}>
            {submitting ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <button type="button" className="button ghost full" onClick={fillDemo} disabled={submitting}>
          Use demo account
        </button>
        <p className="auth-hint">
          Demo credentials fill the form — submit to log in with the seeded demo user.
        </p>
      </section>
    </main>
  );
}
