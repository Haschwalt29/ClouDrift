import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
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

function formatAnomalyDate(value) {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
  }).format(date);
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
        <div className="topbar-inner">
          <div className="topbar-left">
            <p className="brand">
              <img src="/favicon.svg" alt="" width="24" height="24" />
              <span>ClouDrift</span>
            </p>
            <h1>Overview</h1>
          </div>
          <div className="topbar-actions">
            {getStoredEmail() ? <span className="topbar-email">{getStoredEmail()}</span> : null}
            <button type="button" className="text-button" onClick={handleLogout}>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="panel upload-panel" aria-label="Upload billing CSV">
          <div className="upload-copy">
            <h2>Upload billing CSV</h2>
            <p>
              Import a CSV with date, service, cost columns (up to 5 MB).
            </p>
            <a className="text-link" href="/sample.csv" download>Download sample CSV</a>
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
            <div
              className={uploadState.result.rejectedCount > 0 ? 'upload-confirmation rejected' : 'upload-confirmation'}
              role="status"
            >
              {uploadState.result.filename}: {uploadState.result.rowCount} rows imported
              {uploadState.result.rejectedCount > 0
                ? `, ${uploadState.result.rejectedCount} rejected`
                : ', 0 rejected'}
              {uploadState.result.rowErrors && uploadState.result.rowErrors.length > 0 ? (
                <ul className="error-details">
                  {uploadState.result.rowErrors.map((rowError, index) => (
                    <li key={`${rowError.line || 'line'}-${index}`}>
                      Line {rowError.line}{rowError.field ? ` · ${rowError.field}` : ''}: {rowError.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {uploadState.status === 'error' ? (
            <div className="upload-confirmation rejected" role="alert">
              {uploadState.error}
              {uploadState.rowErrors && uploadState.rowErrors.length > 0 ? (
                <ul className="error-details">
                  {uploadState.rowErrors.map((rowError, index) => (
                    <li key={`${rowError.line || 'line'}-${index}`}>
                      Line {rowError.line}{rowError.field ? ` · ${rowError.field}` : ''}: {rowError.message}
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
            <div className="error-line" role="alert">
              <span>{loadError}</span>
              <button type="button" className="text-button" onClick={loadAnalytics}>
                Retry
              </button>
            </div>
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
              <StatCard label="Total cost" value={money(summary.totalCost)} hint="100.0% of total" />
              <StatCard
                label="Records"
                value={summary.recordCount}
                hint={`${summary.recordCount ? '100.0' : '0.0'}% of total`}
              />
              <StatCard
                label="Untagged spend"
                value={money(waste.totalUntaggedSpend)}
                hint={
                  summary.totalCost > 0
                    ? `${percent((waste.totalUntaggedSpend / summary.totalCost) * 100)} of total`
                    : '0.0% of total'
                }
              />
              <StatCard
                label="Zero-usage spend"
                value={money(waste.totalZeroUsageSpend)}
                hint={
                  summary.totalCost > 0
                    ? `${percent((waste.totalZeroUsageSpend / summary.totalCost) * 100)} of total`
                    : '0.0% of total'
                }
              />
            </div>

            <Section title="Daily spend">
              {byDay.length ? (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={byDay} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                      <CartesianGrid stroke="#eceae4" strokeDasharray="none" vertical={false} />
                      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7078' }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7078' }} tickFormatter={(value) => `$${value}`} />
                      <Tooltip
                        formatter={(value) => [money(value), 'Cost']}
                        contentStyle={{
                          background: '#ffffff',
                          border: '1px solid #e4e2db',
                          borderRadius: 6,
                          fontSize: 12,
                        }}
                      />
                      <Line type="monotone" dataKey="cost" name="Cost" stroke="#1f5a66" strokeWidth={1.5} dot={false} activeDot={{ r: 3, fill: '#1f5a66', stroke: '#ffffff', strokeWidth: 1 }} />
                      {anomalies.map((anomaly, index) => (
                        <ReferenceDot
                          key={`${anomaly.date}-${index}`}
                          x={anomaly.date}
                          y={anomaly.cost}
                          r={3}
                          fill="#a8402b"
                          stroke="#ffffff"
                          strokeWidth={1}
                        />
                      ))}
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
                          <CartesianGrid stroke="#eceae4" strokeDasharray="none" vertical={false} />
                          <XAxis dataKey="service" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7078' }} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7078' }} tickFormatter={(value) => `$${value}`} />
                          <Tooltip
                            formatter={(value) => [money(value), 'Cost']}
                            contentStyle={{
                              background: '#ffffff',
                              border: '1px solid #e4e2db',
                              borderRadius: 6,
                              fontSize: 12,
                            }}
                          />
                          <Bar dataKey="totalCost" name="Cost" fill="#6f9298" radius={[3, 3, 0, 0]} barSize={12} />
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
                  <ul className="finding-list">
                    {anomalies.map((anomaly, index) => {
                      const multiple =
                        Number(anomaly.expected) > 0
                          ? `${(Number(anomaly.cost) / Number(anomaly.expected)).toFixed(1)}x`
                          : `${Number(anomaly.zScore).toFixed(1)}x`;
                      return (
                        <li key={`${anomaly.date}-${anomaly.service}-${index}`} className="finding-row">
                          <span className={`severity-dot ${severityClass(anomaly.severity)}`} aria-hidden="true" />
                          <span className="severity-name">{anomaly.severity ? `${anomaly.severity.charAt(0).toUpperCase()}${anomaly.severity.slice(1)}` : 'Anomaly'}</span>
                          <span className="finding-main">{anomaly.service} · {formatAnomalyDate(anomaly.date)}</span>
                          <span className="finding-detail">{money(anomaly.cost)} vs expected {money(anomaly.expected)}</span>
                          <strong className="finding-multiple">{multiple}</strong>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <EmptyState title="No anomalies detected" message="No cost spikes were found in the current range." />
                )}
              </Section>

              <Section title="Waste findings">
                {waste.findings.length ? (
                  <ul className="finding-list">
                    {waste.findings.map((finding, index) => (
                      <li key={`${finding.rule || finding.type}-${finding.service || 'all'}-${index}`} className="finding-row waste-row">
                        <span className={`severity-dot ${severityClass(finding.severity)}`} aria-hidden="true" />
                        <span className="severity-name">{finding.severity ? `${finding.severity.charAt(0).toUpperCase()}${finding.severity.slice(1)}` : 'Finding'}</span>
                        <span className="finding-main">{finding.service || 'Untagged spend'}</span>
                        <span className="finding-detail">{finding.message}</span>
                        <strong className="finding-multiple">{money(finding.amount)}</strong>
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
