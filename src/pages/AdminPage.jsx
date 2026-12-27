import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Flag,
  Flame,
  MapPin,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import {
  deleteManagedZone,
  listDangerZones,
  listReportsForAdmin,
  moderateReport,
  normalizeTimestampMs,
  resetManagedZones,
  saveManagedZone,
  subscribeAllSosEventsForAdmin,
  subscribeDangerZones,
} from '../services/db';
import { formatDuration } from '../services/alertService';
import { getRiskLevel } from '../services/dangerZonesData';
import { formatCoords, getOsmUrl } from '../services/locationService';
import { isNightHourIst } from '../services/riskEngine';

const EMPTY_ZONE_FORM = {
  id: null,
  name: '',
  area: '',
  lat: '12.9716',
  lng: '77.5946',
  radiusMeters: '380',
  baseDayRisk: '35',
  baseNightRisk: '72',
  factors: '',
};

export default function AdminPage({ onOpenAck }) {
  const { t } = useLanguage();
  const { authUser } = useAuth();
  const [subTab, setSubTab] = useState('sos'); // 'sos' | 'reports' | 'heatmap'

  const [state, setState] = useState({
    loading: true,
    events: [],
    isDemoPreview: true,
    error: '',
  });
  const [reports, setReports] = useState([]);
  const [reportsLoading, setReportsLoading] = useState(false);

  // Heatmap Manager state
  const [zones, setZones] = useState([]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zoneError, setZoneError] = useState('');
  const [zoneFormOpen, setZoneFormOpen] = useState(false);
  const [zoneForm, setZoneForm] = useState(EMPTY_ZONE_FORM);
  const [zoneNotice, setZoneNotice] = useState('');
  const [istNight, setIstNight] = useState(() => isNightHourIst());

  useEffect(() => {
    const unsub = subscribeAllSosEventsForAdmin(({ events, isDemoPreview, error }) => {
      setState({ loading: false, events, isDemoPreview, error });
    });
    return unsub;
  }, []);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    try {
      const list = await listReportsForAdmin();
      setReports(list);
    } catch {
      setReports([]);
    } finally {
      setReportsLoading(false);
    }
  }, []);

  const loadZones = useCallback(async () => {
    setZonesLoading(true);
    setZoneError('');
    try {
      const list = await listDangerZones();
      setZones(Array.isArray(list) ? list : []);
      setIstNight(isNightHourIst());
      return Array.isArray(list) ? list : [];
    } catch (err) {
      setZoneError(err?.message || 'Unable to load risk zones.');
      return [];
    } finally {
      setZonesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
    loadZones();
    return subscribeDangerZones(() => {
      loadZones();
    });
  }, [loadReports, loadZones]);

  const handleModerate = async (reportId, decision) => {
    await moderateReport({
      reportId,
      decision,
      adminUid: authUser?.uid || 'demo_admin',
    });
    await loadReports();
    await loadZones();
  };

  const openAddZone = () => {
    setZoneForm(EMPTY_ZONE_FORM);
    setZoneFormOpen(true);
  };

  const openEditZone = (z) => {
    setZoneForm({
      id: z.id,
      name: z.name || '',
      area: z.area || '',
      lat: String(z.lat ?? 12.9716),
      lng: String(z.lng ?? 77.5946),
      radiusMeters: String(z.radiusMeters ?? 380),
      baseDayRisk: String(Math.round((z.baseDayRisk ?? z.dayRisk ?? 0.35) * 100)),
      baseNightRisk: String(Math.round((z.baseNightRisk ?? z.nightRisk ?? 0.65) * 100)),
      factors: Array.isArray(z.factors) ? z.factors.join(', ') : '',
    });
    setZoneFormOpen(true);
  };

  const handleSaveZone = async (e) => {
    e.preventDefault();
    if (!zoneForm.name.trim()) return;
    try {
      await saveManagedZone({
        id: zoneForm.id,
        name: zoneForm.name,
        area: zoneForm.area,
        lat: Number(zoneForm.lat),
        lng: Number(zoneForm.lng),
        radiusMeters: Number(zoneForm.radiusMeters),
        baseDayRisk: Math.max(5, Math.min(95, Number(zoneForm.baseDayRisk))) / 100,
        baseNightRisk: Math.max(5, Math.min(99, Number(zoneForm.baseNightRisk))) / 100,
        factors: zoneForm.factors,
      });
      setZoneFormOpen(false);
      setZoneForm(EMPTY_ZONE_FORM);
      await loadZones();
      setZoneNotice(t('admin.zoneSaved'));
      setTimeout(() => setZoneNotice(''), 3000);
    } catch (err) {
      setZoneError(err?.message || 'Unable to save zone.');
    }
  };

  const handleDeleteZone = async (zoneId) => {
    if (!window.confirm(t('admin.deleteZoneConfirm'))) return;
    try {
      await deleteManagedZone(zoneId);
      await loadZones();
    } catch (err) {
      setZoneError(err?.message || 'Unable to delete zone.');
    }
  };

  const handleResetZones = async () => {
    if (!window.confirm(t('admin.resetZonesConfirm'))) return;
    try {
      await resetManagedZones();
      await loadZones();
      setZoneNotice(t('admin.zonesResetDone'));
      setTimeout(() => setZoneNotice(''), 3000);
    } catch (err) {
      setZoneError(err?.message || 'Unable to reset zones.');
    }
  };

  const handleRecompute = async () => {
    await loadZones();
    setZoneNotice(t('admin.riskRecomputed'));
    setTimeout(() => setZoneNotice(''), 3000);
  };

  const activeEvents = state.events.filter((e) => e.status === 'active');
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
        <div className="banner banner--info" role="note">
          <Shield size={18} />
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
          <div className="stat-num" style={{ color: 'var(--amber)' }}>{pendingReports.length}</div>
          <div className="stat-label">{t('admin.statPendingReports')}</div>
        </div>
        <div className="stat-card">
          <div className="stat-num" style={{ color: 'var(--plum-700)' }}>{zones.length}</div>
          <div className="stat-label">{t('admin.statZones')}</div>
        </div>
      </div>

      {/* 3 Sub-tabs: Live SOS | Reports | Heatmap Manager */}
      <div className="segmented" role="tablist">
        <button
          id="admin-tab-sos"
          type="button"
          className={`segmented__btn ${subTab === 'sos' ? 'segmented__btn--active' : ''}`}
          onClick={() => setSubTab('sos')}
        >
          <ShieldAlert size={13} /> SOS ({activeEvents.length})
        </button>
        <button
          id="admin-tab-reports"
          type="button"
          className={`segmented__btn ${subTab === 'reports' ? 'segmented__btn--active' : ''}`}
          onClick={() => { setSubTab('reports'); loadReports(); }}
        >
          <Flag size={13} /> {t('admin.reportsTab')} ({pendingReports.length})
        </button>
        <button
          id="admin-tab-heatmap"
          type="button"
          className={`segmented__btn ${subTab === 'heatmap' ? 'segmented__btn--active' : ''}`}
          onClick={() => { setSubTab('heatmap'); loadZones(); }}
        >
          <Flame size={13} /> {t('admin.heatmapTab')} ({zones.length})
        </button>
      </div>

      {/* TAB 1: LIVE SOS */}
      {subTab === 'sos' && (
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
      )}

      {/* TAB 2: ANONYMOUS REPORT MODERATION */}
      {subTab === 'reports' && (
        reportsLoading ? (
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
                  <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      id={`approve-report-${rep.id}`}
                      type="button"
                      className="btn btn--safe"
                      style={{ minHeight: 40, fontSize: '0.82rem', minWidth: 0 }}
                      onClick={() => handleModerate(rep.id, 'approved')}
                    >
                      <Check size={15} /> {t('admin.approveBtn')}
                    </button>
                    <button
                      type="button"
                      className="btn btn--danger-outline"
                      style={{ minHeight: 40, fontSize: '0.82rem', minWidth: 0 }}
                      onClick={() => handleModerate(rep.id, 'rejected')}
                    >
                      <X size={15} /> {t('admin.rejectBtn')}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      )}

      {/* TAB 3: HEATMAP MANAGER (Client-side riskScoreUpdater engine) */}
      {subTab === 'heatmap' && (
        <div className="page-section">
          <div className="card card--plum-soft" style={{ gap: 10 }}>
            <div className="row row--between">
              <div className="row" style={{ gap: 7 }}>
                {istNight ? <Moon size={18} color="var(--plum-700)" /> : <Sun size={18} color="var(--amber)" />}
                <h3>{t('admin.riskEngineTitle')}</h3>
              </div>
              <span className="tag tag--demo">
                {istNight ? 'NIGHT (IST)' : 'DAY (IST)'}
              </span>
            </div>
            <p className="micro">{t('admin.heatmapSparkNotice')}</p>

            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                id="admin-recompute-risk-btn"
                type="button"
                className="btn btn--primary"
                style={{ minHeight: 40, fontSize: '0.78rem', padding: '0 8px', minWidth: 0 }}
                onClick={handleRecompute}
              >
                <RefreshCw size={14} /> {t('admin.recomputeBtn')}
              </button>
              <button
                id="admin-add-zone-btn"
                type="button"
                className="btn btn--sos"
                style={{ minHeight: 40, fontSize: '0.78rem', padding: '0 8px', minWidth: 0 }}
                onClick={openAddZone}
              >
                <Plus size={15} /> {t('admin.addZoneBtn')}
              </button>
            </div>
          </div>

          {zoneError && <div className="error-inline" role="alert">{zoneError}</div>}
          {zoneNotice && <div className="toast-inline" role="status">{zoneNotice}</div>}

          {zoneFormOpen && (
            <form className="card" onSubmit={handleSaveZone}>
              <div className="row row--between">
                <h3>{zoneForm.id ? t('admin.editZoneTitle') : t('admin.addZoneTitle')}</h3>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  aria-label="Close"
                  onClick={() => setZoneFormOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="field">
                <label htmlFor="zone-name">{t('admin.zoneNameLabel')}</label>
                <input
                  id="zone-name"
                  className="input"
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  placeholder="e.g. BTM Layout Underpass"
                  required
                />
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field">
                  <label htmlFor="zone-area">{t('admin.zoneAreaLabel')}</label>
                  <input
                    id="zone-area"
                    className="input"
                    value={zoneForm.area}
                    onChange={(e) => setZoneForm({ ...zoneForm, area: e.target.value })}
                    placeholder="BTM Layout"
                  />
                </div>
                <div className="field">
                  <label htmlFor="zone-radius">Radius (m)</label>
                  <input
                    id="zone-radius"
                    className="input"
                    type="number"
                    min="100"
                    max="2000"
                    value={zoneForm.radiusMeters}
                    onChange={(e) => setZoneForm({ ...zoneForm, radiusMeters: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field">
                  <label htmlFor="zone-lat">Latitude</label>
                  <input
                    id="zone-lat"
                    className="input"
                    type="number"
                    step="0.0001"
                    value={zoneForm.lat}
                    onChange={(e) => setZoneForm({ ...zoneForm, lat: e.target.value })}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="zone-lng">Longitude</label>
                  <input
                    id="zone-lng"
                    className="input"
                    type="number"
                    step="0.0001"
                    value={zoneForm.lng}
                    onChange={(e) => setZoneForm({ ...zoneForm, lng: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field">
                  <label htmlFor="zone-day">Day Risk ({zoneForm.baseDayRisk}%)</label>
                  <input
                    id="zone-day"
                    type="range"
                    min="10"
                    max="95"
                    value={zoneForm.baseDayRisk}
                    onChange={(e) => setZoneForm({ ...zoneForm, baseDayRisk: e.target.value })}
                    style={{ width: '100%', accentColor: 'var(--amber)' }}
                  />
                </div>
                <div className="field">
                  <label htmlFor="zone-night">Night Risk ({zoneForm.baseNightRisk}%)</label>
                  <input
                    id="zone-night"
                    type="range"
                    min="10"
                    max="99"
                    value={zoneForm.baseNightRisk}
                    onChange={(e) => setZoneForm({ ...zoneForm, baseNightRisk: e.target.value })}
                    style={{ width: '100%', accentColor: 'var(--coral-500)' }}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="zone-factors">{t('admin.zoneFactorsLabel')}</label>
                <input
                  id="zone-factors"
                  className="input"
                  value={zoneForm.factors}
                  onChange={(e) => setZoneForm({ ...zoneForm, factors: e.target.value })}
                  placeholder="Dim lighting, low foot traffic"
                />
              </div>
              <button id="save-zone-btn" type="submit" className="btn btn--primary btn--full">
                {t('admin.saveZoneBtn')}
              </button>
            </form>
          )}

          {zonesLoading ? (
            <div className="card empty-state"><div className="spinner" /></div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {zones.map((z) => {
                const dayScore = Math.round((z.dayRisk ?? 0.3) * 100);
                const nightScore = Math.round((z.nightRisk ?? 0.6) * 100);
                const level = getRiskLevel(z.nightRisk ?? 0.6);
                const sigReports = z.signalCounts?.nearbyReports || 0;
                const sigSos = z.signalCounts?.nearbyIncidents || 0;

                return (
                  <article key={z.id} className="card" style={{ gap: 8, padding: 14 }}>
                    <div className="row row--between" style={{ alignItems: 'flex-start' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 750, fontSize: '0.92rem' }}>{z.name}</div>
                        <div className="micro">{z.area} · {z.radiusMeters || 350}m</div>
                      </div>
                      <span className={`risk-pill risk-pill--${level}`}>
                        <Moon size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        {nightScore}
                      </span>
                    </div>

                    <div className="alert-channel-row">
                      <span className="channel-pill">
                        <Sun size={11} /> Day {dayScore}
                      </span>
                      <span className="channel-pill channel-pill--admin">
                        <Moon size={11} /> Night {nightScore}
                      </span>
                      {(sigReports > 0 || sigSos > 0) && (
                        <span className="channel-pill channel-pill--sim">
                          +{sigReports} rep · +{sigSos} SOS
                        </span>
                      )}
                    </div>

                    {!z.isApprovedReport && (
                      <div className="row row--between" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                        <span className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
                          {Number(z.lat).toFixed(4)}, {Number(z.lng).toFixed(4)}
                        </span>
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 34, height: 34 }}
                            aria-label="Edit zone"
                            onClick={() => openEditZone(z)}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn--danger"
                            style={{ width: 34, height: 34 }}
                            aria-label="Delete zone"
                            onClick={() => handleDeleteZone(z.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              <button
                type="button"
                className="btn btn--ghost btn--full"
                onClick={handleResetZones}
              >
                <RotateCcw size={15} /> {t('admin.resetZonesBtn')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
