import { CheckCircle2, Clock, ExternalLink, History, ShieldAlert, UserCheck } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { normalizeTimestampMs } from '../services/db';
import { formatDuration } from '../services/alertService';
import { formatCoords, getOsmUrl } from '../services/locationService';

export default function HistoryPage({ events = [], onStartSos }) {
  const { t } = useLanguage();

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge">
            <History size={20} />
          </span>
          <div>
            <h1>{t('history.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('history.subtitle')}</p>
          </div>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-illustration">
            <History size={30} />
          </div>
          <h3>{t('history.emptyTitle')}</h3>
          <p className="muted" style={{ maxWidth: 290 }}>{t('history.emptyDesc')}</p>
          <button type="button" className="btn btn--secondary" onClick={onStartSos}>
            {t('history.backToSos')}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {events.map((ev) => {
            const startedMs = normalizeTimestampMs(ev.startedAt);
            const endedMs = ev.endedAt ? normalizeTimestampMs(ev.endedAt) : null;
            const durationSec = endedMs ? Math.round((endedMs - startedMs) / 1000) : null;
            const loc = ev.lastLocation || ev.initialLocation;
            const log = Array.isArray(ev.alertLog) ? ev.alertLog : [];
            const simCount = log.filter((l) => l.simulated).length;

            const statusLabel =
              ev.status === 'active'
                ? t('home.statusActive')
                : ev.status === 'cancelled'
                  ? t('home.statusCancelled')
                  : t('home.statusResolved');

            return (
              <article key={ev.id} className="card" style={{ gap: 10 }}>
                <div className="row row--between">
                  <div className="row" style={{ gap: 8 }}>
                    {ev.status === 'active' ? (
                      <ShieldAlert size={18} color="var(--coral-600)" />
                    ) : (
                      <CheckCircle2 size={18} color="var(--safe-strong)" />
                    )}
                    <div>
                      <div style={{ fontWeight: 750, fontSize: '0.94rem' }}>
                        {new Date(startedMs).toLocaleDateString()} ·{' '}
                        {new Date(startedMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <div className="micro">
                        {ev.triggerSource === 'voice' ? t('home.sourceVoice') : t('home.sourceButton')} ·{' '}
                        {ev.escalationStep ? `${t('alerts.step')} ${ev.escalationStep}` : t('alerts.noContactsStep')}
                      </div>
                    </div>
                  </div>
                  <span className={`risk-pill risk-pill--${ev.status === 'active' ? 'high' : 'low'}`}>
                    {statusLabel}
                  </span>
                </div>

                {/* Acknowledgement & Response Time summary */}
                <div className={`alert-item ${ev.acknowledged ? 'alert-item--ack' : ''}`} style={{ padding: '10px 12px' }}>
                  {ev.acknowledged ? (
                    <div className="row row--between">
                      <div className="row" style={{ gap: 7 }}>
                        <UserCheck size={16} color="var(--safe-strong)" />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                            {ev.acknowledgedBy?.name || 'Contact'} (#{ev.acknowledgedBy?.priority || 1})
                          </div>
                          <div className="micro">{t('history.acknowledgedVia')} {ev.acknowledgedBy?.channel || 'link'}</div>
                        </div>
                      </div>
                      <span className="tag tag--safe">
                        <Clock size={12} />
                        {formatDuration(ev.responseTimeSeconds)}
                      </span>
                    </div>
                  ) : (
                    <div className="row row--between">
                      <span className="micro">{t('history.notAcknowledged')}</span>
                      {ev.adminNotified && <span className="channel-pill channel-pill--admin">{t('alerts.adminNotified')}</span>}
                    </div>
                  )}
                </div>

                <div className="row row--between" style={{ fontSize: '0.8rem' }}>
                  <span className="muted">
                    {t('history.duration')}: <strong>{durationSec !== null ? formatDuration(durationSec) : t('home.statusActive')}</strong>
                  </span>
                  <span className="tag tag--demo">
                    {ev.alertsSent ? t('alerts.realSentBadge') : `${simCount} ${t('alerts.simBadge')}`}
                  </span>
                </div>

                <div className="row row--between" style={{ borderTop: '1px solid var(--border)', paddingTop: 9 }}>
                  <span className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
                    {formatCoords(loc)}
                  </span>
                  <a
                    href={getOsmUrl(loc)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--secondary"
                    style={{ minHeight: 36, padding: '0 10px', fontSize: '0.78rem' }}
                  >
                    <ExternalLink size={14} />
                    {t('nav.map')}
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
