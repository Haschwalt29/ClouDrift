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
      <aside className="auth-marketing" aria-label="ClouDrift overview">
        <div className="auth-marketing-brand">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span>ClouDrift</span>
        </div>

        <div className="auth-marketing-middle">
          <div className="auth-marketing-copy">
            <h1>Catch the spike before the invoice does.</h1>
            <p>
              Upload a cloud billing CSV and ClouDrift flags unusual cost spikes and untagged or unused spend, per service and per team.
            </p>
          </div>

          <div className="auth-chart" aria-hidden="true">
            <svg viewBox="0 0 440 180" role="presentation">
              <line x1="0" y1="36" x2="440" y2="36" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
              <line x1="0" y1="78" x2="440" y2="78" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
              <line x1="0" y1="120" x2="440" y2="120" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
              <line x1="0" y1="162" x2="440" y2="162" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
              <path
                d="M0,139 C28,138 48,140 72,138 C98,136 118,140 146,137 C174,135 196,138 220,136 C248,134 264,137 288,135 C312,133 326,137 344,132 C358,128 366,125 376,119 C386,112 392,48 402,36 C412,48 418,112 428,126 C432,131 436,134 440,135"
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <circle cx="402" cy="36" r="4" fill="#e0765f" />
            </svg>
            <span className="auth-chart-chip">EC2 · 3.8x expected</span>
          </div>
        </div>

        <p className="auth-marketing-footer">Built for small teams without a FinOps person.</p>
      </aside>

      <section className="auth-form-column" aria-label="Authentication">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-heading">
            <h2 id="auth-title" className="auth-brand">ClouDrift</h2>
            <p>Upload your cloud bill. See where it drifts.</p>
          </div>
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

          <button type="button" className="demo-link" onClick={fillDemo} disabled={submitting}>
            Use demo account
          </button>
        </section>
      </section>
    </main>
  );
}
