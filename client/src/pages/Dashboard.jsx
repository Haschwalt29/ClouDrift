import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api, { apiErrorMessage, clearCredentials, getStoredEmail } from '../api.js';
import EmptyState from '../components/EmptyState.jsx';
import Section from '../components/Section.jsx';
import StatCard from '../components/StatCard.jsx';

const money = (value) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(Number(value) || 0);

const percent = (value) => `${(Number(value) || 0).toFixed(1)}%`;

function severityClass(severity) {
  if (severity === 'high') return 'severity-high';
  if (severity === 'medium') return 'severity-medium';
  return 'severity-low';
}

export default function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [summary, setSummary] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [waste, setWaste] = useState({ findings: [], totalUntaggedSpend: 0, totalZeroUsageSpend: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [uploadState, setUploadState] = useState({ status: 'idle', result: null, error: '' });

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    let nextError = '';

    const [summaryRes, anomaliesRes, wasteRes] = await Promise.allSettled([
      api.get('/api/analytics/summary'),
      api.get('/api/analytics/anomalies'),
      api.get('/api/analytics/waste'),
    ]);

    if (summaryRes.status === 'fulfilled') {
      setSummary(summaryRes.value.data);
    } else {
      setSummary(null);
      nextError = apiErrorMessage(summaryRes.reason, 'Failed to load analytics.');
    }

    if (anomaliesRes.status === 'fulfilled') {
      setAnomalies(anomaliesRes.value.data.anomalies || []);
    }

    if (wasteRes.status === 'fulfilled') {
      setWaste({
        findings: wasteRes.value.data.findings || [],
        totalUntaggedSpend: wasteRes.value.data.totalUntaggedSpend || 0,
        totalZeroUsageSpend: wasteRes.value.data.totalZeroUsageSpend || 0,
      });
    } else if (!nextError) {
      nextError = apiErrorMessage(wasteRes.reason, 'Failed to load waste findings.');
    }

    if (nextError) setLoadError(nextError);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleFileChange(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    setUploadState({ status: 'uploading', result: null, error: '' });

    try {
      const { data } = await api.post('/api/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setUploadState({ status: 'success', result: data, error: '' });
      await loadAnalytics();
    } catch (err) {
      const rowErrors =
        err.response && err.response.data && err.response.data.error
          ? err.response.data.error.details
          : null;
      setUploadState({
        status: 'error',
        result: null,
        error: apiErrorMessage(err, 'Upload failed.'),
        rowErrors: Array.isArray(rowErrors) ? rowErrors : [],
      });
    }
  }

  function handleLogout() {
    clearCredentials();
    navigate('/login', { replace: true });
  }

  const byDay = useMemo(
    () =>
      (summary && summary.byDay ? summary.byDay : []).map((point) => ({
        date: point.date,
        cost: Number(point.cost) || 0,
      })),
    [summary],
  );

  const hasData = Boolean(summary && summary.recordCount > 0);

  return (
    <div className="dashboard">
      <header className="topbar">
        <div>
          <p className="brand">ClouDrift</p>
          <h1>Analytics dashboard</h1>
        </div>
        <div className="topbar-actions">
          {getStoredEmail() ? <span className="topbar-email">{getStoredEmail()}</span> : null}
          <button type="button" className="button secondary" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="panel upload-panel" aria-label="Upload billing CSV">
          <div className="upload-copy">
            <h2>Upload billing CSV</h2>
            <p>
              Import a CSV with <code>date, service, cost</code> columns (up to 5 MB).
              Valid rows are saved; rejected rows are listed below.
            </p>
          </div>

          <div className="upload-controls">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="file-input"
              onChange={handleFileChange}
              disabled={uploadState.status === 'uploading'}
              aria-label="Choose a CSV file to upload"
            />
            <button
              type="button"
              className="button primary"
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
              disabled={uploadState.status === 'uploading'}
            >
              {uploadState.status === 'uploading' ? 'Uploading…' : 'Upload CSV'}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={loadAnalytics}
              disabled={loading}
            >
              Refresh
            </button>
          </div>

          {uploadState.status === 'success' && uploadState.result ? (
            <div className="alert alert-success" role="status">
              <p>
                Uploaded <strong>{uploadState.result.filename}</strong>: {uploadState.result.rowCount}{' '}
                rows imported, {uploadState.result.rejectedCount} rejected.
              </p>
              {uploadState.result.rowErrors && uploadState.result.rowErrors.length > 0 ? (
                <ul className="error-details">
                  {uploadState.result.rowErrors.map((rowError, index) => (
                    <li key={`${rowError.line || 'line'}-${index}`}>
                      Line {rowError.line}
                      {rowError.field ? ` · ${rowError.field}` : ''}: {rowError.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {uploadState.status === 'error' ? (
            <div className="alert alert-error" role="alert">
              <p>{uploadState.error}</p>
              {uploadState.rowErrors && uploadState.rowErrors.length > 0 ? (
                <ul className="error-details">
                  {uploadState.rowErrors.map((rowError, index) => (
                    <li key={`${rowError.line || 'line'}-${index}`}>
                      Line {rowError.line}
                      {rowError.field ? ` · ${rowError.field}` : ''}: {rowError.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        {loading ? (
          <Section title="Analytics">
            <p className="muted">Loading analytics…</p>
          </Section>
        ) : loadError ? (
          <Section title="Analytics">
            <div className="alert alert-error" role="alert">
              <p>{loadError}</p>
            </div>
            <button type="button" className="button secondary" onClick={loadAnalytics}>
              Retry
            </button>
          </Section>
        ) : !hasData ? (
          <Section title="Analytics">
            <EmptyState
              title="No billing data yet"
              message="Upload a billing CSV to see summaries, anomalies, and waste findings."
            />
          </Section>
        ) : (
          <>
            <div className="stats-grid">
              <StatCard label="Total cost" value={money(summary.totalCost)} />
              <StatCard label="Records" value={summary.recordCount} />
              <StatCard
                label="Untagged spend"
                value={money(waste.totalUntaggedSpend)}
                hint={
                  summary.totalCost > 0
                    ? `${percent((waste.totalUntaggedSpend / summary.totalCost) * 100)} of total`
                    : undefined
                }
              />
              <StatCard label="Zero-usage spend" value={money(waste.totalZeroUsageSpend)} />
            </div>

            <Section title="Daily spend">
              {byDay.length ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={byDay} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} tickFormatter={(value) => `$${value}`} />
                      <Tooltip formatter={(value) => [money(value), 'Cost']} />
                      <Legend />
                      <Line type="monotone" dataKey="cost" name="Cost" stroke="#2563eb" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState title="No daily data" message="Daily totals will appear after you upload records." />
              )}
            </Section>

            <div className="two-col">
              <Section title="Spend by service">
                {summary.byService && summary.byService.length ? (
                  <>
                    <div className="chart-box chart-box-sm">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.byService} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="service" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} tickFormatter={(value) => `$${value}`} />
                          <Tooltip formatter={(value) => [money(value), 'Cost']} />
                          <Bar dataKey="totalCost" name="Cost" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Service</th>
                            <th className="num">Cost</th>
                            <th className="num">Records</th>
                          </tr>
                        </thead>
                        <tbody>
                          {summary.byService.map((row) => (
                            <tr key={row.service || row._id}>
                              <td>{row.service}</td>
                              <td className="num">{money(row.totalCost)}</td>
                              <td className="num">{row.recordCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <EmptyState title="No services yet" message="Service breakdown will appear once records exist." />
                )}
              </Section>

              <Section title="Spend by team">
                {summary.byTeam && summary.byTeam.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Team</th>
                          <th className="num">Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.byTeam.map((row) => (
                          <tr key={row.team || row._id}>
                            <td>{row.team}</td>
                            <td className="num">{money(row.cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState title="No team data" message="Team totals will appear once records exist." />
                )}
              </Section>
            </div>

            <div className="two-col">
              <Section title="Cost anomalies">
                {anomalies.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Service</th>
                          <th className="num">Cost</th>
                          <th className="num">Expected</th>
                          <th className="num">z-score</th>
                          <th>Severity</th>
                        </tr>
                      </thead>
                      <tbody>
                        {anomalies.map((anomaly, index) => (
                          <tr key={`${anomaly.date}-${anomaly.service}-${index}`}>
                            <td>{anomaly.date}</td>
                            <td>{anomaly.service}</td>
                            <td className="num">{money(anomaly.cost)}</td>
                            <td className="num">{money(anomaly.expected)}</td>
                            <td className="num">{anomaly.zScore}</td>
                            <td>
                              <span className={`badge ${severityClass(anomaly.severity)}`}>
                                {anomaly.severity || 'anomaly'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState title="No anomalies detected" message="No cost spikes were found in the current range." />
                )}
              </Section>

              <Section title="Waste findings">
                {waste.findings.length ? (
                  <ul className="findings-list">
                    {waste.findings.map((finding, index) => (
                      <li key={`${finding.rule || finding.type}-${finding.service || 'all'}-${index}`} className="finding">
                        <div className="finding-head">
                          <span className={`badge ${severityClass(finding.severity)}`}>
                            {finding.severity || finding.rule || finding.type}
                          </span>
                          <strong className="finding-amount">{money(finding.amount)}</strong>
                        </div>
                        <p>{finding.message}</p>
                        {finding.service ? <p className="muted">Service: {finding.service}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No waste findings" message="No untagged or zero-usage waste was detected." />
                )}
              </Section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
