import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  MapPin,
  Shield,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import {
  listReportsForAdmin,
  moderateReport,
  normalizeTimestampMs,
  subscribeAllSosEventsForAdmin,
} from '../services/db';
import { formatDuration } from '../services/alertService';
import { formatCoords, getOsmUrl } from '../services/locationService';

export default function AdminPage({ onOpenAck }) {
  const { t } = useLanguage();
  const { authUser } = useAuth();
  const [subTab, setSubTab] = useState('sos'); // 'sos' | 'reports'
  const [state, setState] = useState({
    loading: true,
    events: [],
    isDemoPreview: true,
    error: '',
  });
  const [reports, setReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  useEffect(() => {
    const unsub = subscribeAllSosEventsForAdmin(({ events, isDemoPreview, error }) => {
      setState({ loading: false, events, isDemoPreview, error });
    });
    return unsub;
  }, []);

  const loadReports = async () => {
    setReportsLoading(true);
    try {
      const list = await listReportsForAdmin();
      setReports(list);
    } catch {
      setReports([]);
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleModerate = async (reportId, decision) => {
    await moderateReport({
      reportId,
      decision,
      adminUid: authUser?.uid || 'demo_admin',
    });
    await loadReports();
  };

  const activeEvents = state.events.filter((e) => e.status === 'active');
  const escalatedCount = activeEvents.filter((e) => e.adminNotified || (e.escalationStep || 0) >= 2).length;
  const pendingReports = reports.filter((r) => r.status === 'pending');

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge screen-icon-badge--coral">
            <Shield size={20} />
          </span>
          <div>
            <h1>{t('admin.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('admin.subtitle')}</p>
          </div>
        </div>
        {state.isDemoPreview && <span className="tag tag--demo">{t('app.demoBadge')}</span>}
      </div>

      {state.isDemoPreview && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={18} />
          <span>{t('admin.demoNotice')}</span>
        </div>
      )}

      {state.error && (
        <div className="banner banner--sos" role="alert">
          <AlertTriangle size={18} />
          <span>{state.error}</span>
        </div>
      )}

      {/* Summary Metrics */}
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-num" style={{ color: 'var(--coral-600)' }}>{activeEvents.length}</div>
          <div className="stat-label">{t('admin.statActive')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-num" style={{ color: 'var(--plum-700)' }}>{escalatedCount}</div>
          <div className="stat-label">{t('admin.statEscalated')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-num" style={{ color: 'var(--amber)' }}>{pendingReports.length}</div>
          <div className="stat-label">{t('admin.statPendingReports')}</div>
        </div>
      </div>

      {/* Sub-tabs: Active SOS vs Anonymous Report Moderation */}
      <div className="segmented" role="tablist">
        <button
          id="admin-tab-sos"
          type="button"
          className={`segmented__btn ${subTab === 'sos' ? 'segmented__btn--active' : ''}`}
          onClick={() => setSubTab('sos')}
        >
          <ShieldAlert size={14} /> {t('admin.liveFeedTitle')} ({activeEvents.length})
        </button>
        <button
          id="admin-tab-reports"
          type="button"
          className={`segmented__btn ${subTab === 'reports' ? 'segmented__btn--active' : ''}`}
          onClick={() => { setSubTab('reports'); loadReports(); }}
        >
          <Flag size={14} /> {t('admin.reportsTab')} ({pendingReports.length})
        </button>
      </div>

      {subTab === 'sos' ? (
        state.loading ? (
          <div className="card empty-state"><div className="spinner" /></div>
        ) : activeEvents.length === 0 ? (
          <div className="card empty-state">
            <div className="empty-illustration">
              <CheckCircle2 size={30} color="var(--safe-strong)" />
            </div>
            <h3>{t('admin.emptyTitle')}</h3>
            <p className="muted" style={{ maxWidth: 290 }}>{t('admin.emptyDesc')}</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {activeEvents.map((ev) => {
              const loc = ev.lastLocation || ev.initialLocation;
              const startedMs = normalizeTimestampMs(ev.startedAt);
              const elapsedSec = Math.round((Date.now() - startedMs) / 1000);
              const contactTarget = ev.contactsSnapshot?.[Math.max(0, (ev.escalationStep || 1) - 1)];

              return (
                <article key={ev.id} className="card card--sos">
                  <div className="row row--between">
                    <div className="row" style={{ gap: 8 }}>
                      <ShieldAlert size={20} color="var(--coral-600)" />
                      <div>
                        <div style={{ fontWeight: 800 }}>{ev.userName || 'SafeHer User'}</div>
                        <div className="micro">
                          {new Date(startedMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ·{' '}
                          {formatDuration(elapsedSec)} ago
                        </div>
                      </div>
                    </div>
                    <span className={ev.acknowledged ? 'tag tag--safe' : ev.adminNotified ? 'tag tag--coral' : 'tag tag--demo'}>
                      {ev.acknowledged
                        ? t('admin.acknowledged')
                        : ev.adminNotified
                          ? t('alerts.escalated')
                          : t('home.statusActive')}
                    </span>
                  </div>

                  <div className="coords-box">
                    <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                    {formatCoords(loc)}
                  </div>

                  <div className="alert-channel-row">
                    <span className="channel-pill">{t('alerts.step')} {ev.escalationStep || 1}</span>
                    <span className="channel-pill channel-pill--sim">
                      {ev.alertsSent ? t('alerts.realSentBadge') : t('alerts.simBadge')}
                    </span>
                    {ev.acknowledged && (
                      <span className="channel-pill channel-pill--sent">
                        <UserCheck size={12} /> {ev.acknowledgedBy?.name}
                      </span>
                    )}
                  </div>

                  <div className="form-grid form-grid--2">
                    <a
                      href={getOsmUrl(loc)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--secondary"
                      style={{ minHeight: 42, fontSize: '0.8rem', padding: '0 10px', minWidth: 0 }}
                    >
                      <ExternalLink size={14} /> {t('ack.openLiveMap')}
                    </a>
                    {!ev.acknowledged && (
                      <button
                        type="button"
                        className="btn btn--primary"
                        style={{ minHeight: 42, fontSize: '0.8rem', padding: '0 10px', minWidth: 0 }}
                        onClick={() => onOpenAck(ev, contactTarget)}
                      >
                        {t('admin.openAckDemo')}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : reportsLoading ? (
        <div className="card empty-state"><div className="spinner" /></div>
      ) : reports.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-illustration"><Flag size={28} /></div>
          <h3>{t('admin.noReportsTitle')}</h3>
          <p className="muted" style={{ maxWidth: 290 }}>{t('admin.noReportsDesc')}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {reports.map((rep) => (
            <article key={rep.id} className="card" style={{ gap: 8 }}>
              <div className="row row--between">
                <div>
                  <div style={{ fontWeight: 750 }}>{rep.category}</div>
                  <div className="micro">
                    Anonymous · Severity {Math.round((rep.severity || 0.6) * 100)}/100
                  </div>
                </div>
                <span
                  className={
                    rep.status === 'approved'
                      ? 'tag tag--safe'
                      : rep.status === 'rejected'
                        ? 'tag tag--coral'
                        : 'tag tag--demo'
                  }
                >
                  {rep.status.toUpperCase()}
                </span>
              </div>
              <p className="muted" style={{ fontSize: '0.86rem' }}>{rep.description}</p>
              <div className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
                {Number(rep.lat).toFixed(5)}, {Number(rep.lng).toFixed(5)}
              </div>

              {rep.status === 'pending' && (
                <div className="form-grid form-grid--2">
                  <button
                    id={`approve-report-${rep.id}`}
                    type="button"
                    className="btn btn--safe"
                    style={{ minHeight: 40, fontSize: '0.82rem' }}
                    onClick={() => handleModerate(rep.id, 'approved')}
                  >
                    <Check size={15} /> {t('admin.approveBtn')}
                  </button>
                  <button
                    type="button"
                    className="btn btn--danger-outline"
                    style={{ minHeight: 40, fontSize: '0.82rem' }}
                    onClick={() => handleModerate(rep.id, 'rejected')}
                  >
                    <X size={15} /> {t('admin.rejectBtn')}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
