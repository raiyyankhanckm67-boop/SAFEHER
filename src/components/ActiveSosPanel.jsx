import { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FastForward,
  MapPin,
  MessageCircle,
  MessageSquare,
  Share2,
  Shield,
  UserCheck,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { buildAlertMessage, formatDuration } from '../services/alertService';
import { formatCoords, getOsmUrl } from '../services/locationService';

function formatCountdown(secs) {
  const s = Math.max(0, secs || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function channelIcon(channel) {
  if (channel === 'push') return <Bell size={12} />;
  if (channel === 'whatsapp') return <MessageCircle size={12} />;
  if (channel === 'sms') return <MessageSquare size={12} />;
  if (channel === 'admin') return <Shield size={12} />;
  return <CheckCircle2 size={12} />;
}

export default function ActiveSosPanel({
  activeEvent,
  liveLocation,
  escalationSecondsLeft,
  onEscalateDemo,
  onOpenAck,
  onOpenEvidence,
  onMarkSafe,
  onOpenMap,
}) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [showMsgPreview, setShowMsgPreview] = useState(false);

  const location = liveLocation || activeEvent?.lastLocation || activeEvent?.initialLocation;
  const trailCount = Array.isArray(activeEvent?.locationTrail) ? activeEvent.locationTrail.length : 1;
  const updatedTime = location?.timestamp
    ? new Date(location.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  const coordsText = formatCoords(location);
  const osmUrl = getOsmUrl(location);
  const contacts = Array.isArray(activeEvent?.contactsSnapshot) ? activeEvent.contactsSnapshot : [];
  const alertLog = Array.isArray(activeEvent?.alertLog) ? activeEvent.alertLog : [];
  const activeStep = activeEvent?.escalationStep || 1;
  const currentContact = contacts[Math.max(0, activeStep - 1)] || contacts[0];
  const hasMoreContacts = activeStep < contacts.length;

  const previewText = currentContact
    ? buildAlertMessage({ event: { ...activeEvent, lastLocation: location }, contact: currentContact })
    : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${coordsText} (${osmUrl})`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShare = async () => {
    const shareText = `SafeHer SOS live location: ${coordsText} — ${osmUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'SafeHer SOS Live Location', text: shareText, url: osmUrl });
      } catch {
        // Cancelled
      }
    } else {
      handleCopy();
    }
  };

  return (
    <section className="card card--sos" aria-live="polite">
      <div className="row row--between">
        <span className="status-chip status-chip--sos">
          <span className="live-dot" />
          {t('home.activeTitle')}
        </span>
        <span className="tag tag--demo">{t('alerts.simBadge')}</span>
      </div>

      {/* Live Acknowledgement Status */}
      {activeEvent?.acknowledged ? (
        <div className="alert-item alert-item--ack">
          <div className="row row--between">
            <div className="row" style={{ gap: 8 }}>
              <UserCheck size={20} color="var(--safe-strong)" />
              <div>
                <div style={{ fontWeight: 800, color: 'var(--safe-strong)' }}>
                  {t('alerts.ackReceived')}
                </div>
                <div className="micro">
                  {activeEvent.acknowledgedBy?.name} (#{activeEvent.acknowledgedBy?.priority || 1}) ·{' '}
                  {t('history.responseTime')}: {formatDuration(activeEvent.responseTimeSeconds)}
                </div>
              </div>
            </div>
            <span className="tag tag--safe">{t('alerts.escalationStopped')}</span>
          </div>
        </div>
      ) : (
        /* 2-Minute Escalation Countdown */
        <div className="timer-box">
          <div className="row" style={{ gap: 8 }}>
            <Clock size={18} />
            <div>
              <div style={{ fontSize: '0.82rem' }}>
                {escalationSecondsLeft !== null
                  ? t('alerts.nextEscalationIn')
                  : activeEvent?.adminNotified
                    ? t('alerts.allEscalated')
                    : t('alerts.waitingAck')}
              </div>
              <div style={{ fontSize: '0.7rem', opacity: 0.85 }}>
                {t('alerts.step')} {activeStep}/{Math.max(1, contacts.length)}
                {activeEvent?.adminNotified ? ` · ${t('alerts.adminNotified')}` : ''}
              </div>
            </div>
          </div>
          {escalationSecondsLeft !== null && (
            <span className="timer-digits">{formatCountdown(escalationSecondsLeft)}</span>
          )}
        </div>
      )}

      {/* Honest simulation notice */}
      <div className="banner banner--amber" style={{ padding: '10px 12px' }}>
        <AlertTriangle size={16} />
        <span style={{ fontSize: '0.8rem' }}>{t('alerts.simulationHonesty')}</span>
      </div>

      {/* Live Coordinates */}
      <div>
        <div className="row row--between" style={{ marginBottom: 6 }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 750 }}>
            {t('home.locationLabel')}
          </span>
          <span className={location?.isDemoFallback ? 'tag tag--demo' : 'tag tag--safe'}>
            {location?.isDemoFallback ? t('home.demoGpsBadge') : t('home.realGpsBadge')}
          </span>
        </div>
        <div className="coords-box">{coordsText}</div>
        <div className="row row--wrap" style={{ marginTop: 7, gap: '6px 14px', fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
          <span>{t('home.accuracyLabel')}: ±{location?.accuracy ?? '—'} m</span>
          <span>{t('home.updatedLabel')}: {updatedTime}</span>
          <span>{t('home.trailPointsLabel')}: {trailCount}</span>
        </div>
      </div>

      {/* Alert Channels Status & Escalation Log */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="row row--between">
          <h3>{t('alerts.dispatchTitle')}</h3>
          {!activeEvent?.acknowledged && (hasMoreContacts || !activeEvent?.adminNotified) && (
            <button
              id="fast-forward-escalation-btn"
              type="button"
              className="btn btn--secondary"
              style={{ minHeight: 34, padding: '0 10px', fontSize: '0.76rem' }}
              onClick={onEscalateDemo}
            >
              <FastForward size={13} />
              {t('alerts.fastForwardBtn')}
            </button>
          )}
        </div>

        {contacts.length === 0 ? (
          <p className="micro">{t('alerts.noContactsWarn')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {contacts.map((c, idx) => {
              const stepNum = idx + 1;
              const logsForContact = alertLog.filter(
                (l) => l.step === stepNum && l.channel !== 'admin'
              );
              const alerted = logsForContact.length > 0;
              const isAckedByThis =
                activeEvent?.acknowledged &&
                String(activeEvent?.acknowledgedBy?.contactId) === String(c.id);

              return (
                <div
                  key={c.id || stepNum}
                  className={`alert-item ${isAckedByThis ? 'alert-item--ack' : ''}`}
                >
                  <div className="row row--between" style={{ gap: 8 }}>
                    <div className="row" style={{ gap: 8, minWidth: 0, flex: 1 }}>
                      <span className={`priority-badge priority-badge--${Math.min(stepNum, 3)}`} style={{ width: 32, height: 32, fontSize: '0.75rem' }}>
                        #{stepNum}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="contact-name" style={{ fontSize: '0.88rem' }}>{c.name}</div>
                        <div className="micro" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.phone}</div>
                      </div>
                    </div>

                    {isAckedByThis ? (
                      <span className="tag tag--safe">{t('admin.acknowledged')}</span>
                    ) : !alerted ? (
                      <span className="tag">{t('alerts.queued')}</span>
                    ) : null}
                  </div>

                  {alerted && (
                    <div className="alert-channel-row">
                      {logsForContact.map((entry, i) => (
                        <span
                          key={`${entry.channel}-${i}`}
                          className={`channel-pill ${entry.simulated ? 'channel-pill--sim' : 'channel-pill--sent'}`}
                        >
                          {channelIcon(entry.channel)}
                          {entry.channel.toUpperCase()} · {entry.simulated ? 'SIM' : entry.status.toUpperCase()}
                        </span>
                      ))}
                    </div>
                  )}

                  {alerted && !isAckedByThis && (
                    <button
                      id={`open-ack-contact-${stepNum}`}
                      type="button"
                      className="btn btn--primary btn--full"
                      style={{ minHeight: 38, padding: '0 12px', fontSize: '0.8rem' }}
                      onClick={() => onOpenAck(activeEvent, c)}
                    >
                      <ExternalLink size={13} />
                      {t('alerts.simulateAckBtn')}
                    </button>
                  )}
                </div>
              );
            })}

            {activeEvent?.adminNotified && (
              <div className="alert-item" style={{ borderColor: 'var(--plum-200)' }}>
                <div className="row row--between">
                  <div className="row" style={{ gap: 8 }}>
                    <Shield size={17} color="var(--plum-700)" />
                    <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{t('alerts.adminNotified')}</span>
                  </div>
                  <span className="channel-pill channel-pill--admin">
                    {activeEvent.mode === 'firebase' ? 'ADMIN FEED' : 'DEMO ADMIN'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Message preview toggle */}
      {previewText && (
        <div>
          <button
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 36, padding: '0 8px', fontSize: '0.8rem' }}
            onClick={() => setShowMsgPreview((v) => !v)}
          >
            {showMsgPreview ? t('alerts.hideMessage') : t('alerts.previewMessage')}
          </button>
          {showMsgPreview && <div className="ack-preview-box">{previewText}</div>}
        </div>
      )}

      <div className="form-grid form-grid--2">
        <button type="button" className="btn btn--secondary" onClick={onOpenMap}>
          <MapPin size={16} />
          {t('home.openMap')}
        </button>
        <button type="button" className="btn btn--secondary" onClick={handleShare}>
          <Share2 size={16} />
          {t('home.shareCoords')}
        </button>
      </div>

      {onOpenEvidence && (
        <button
          id="active-sos-evidence-btn"
          type="button"
          className="btn btn--primary btn--full"
          onClick={onOpenEvidence}
        >
          {t('evidence.sosQuickBtn')}
        </button>
      )}

      <button type="button" className="btn btn--ghost" onClick={handleCopy} style={{ minHeight: 38 }}>
        <Copy size={15} />
        {copied ? t('home.copied') : t('home.copyCoords')}
      </button>

      <button
        id="mark-safe-btn"
        type="button"
        className="btn btn--safe btn--lg btn--full"
        onClick={onMarkSafe}
      >
        <CheckCircle2 size={20} />
        {t('home.iAmSafe')}
      </button>
    </section>
  );
}
