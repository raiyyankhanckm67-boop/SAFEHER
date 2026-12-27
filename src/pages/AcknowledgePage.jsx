import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  HeartPulse,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { acknowledgeSosEvent, getSosEventById, normalizeTimestampMs } from '../services/db';
import { formatDuration } from '../services/alertService';
import { formatCoords, getOsmUrl } from '../services/locationService';

/**
 * Contact Acknowledgement Page (`/?ack=<eventId>&contact=<contactId>&token=<token>`)
 * Allows an emergency contact to view live SOS info (name, map link, time, medical info if allowed)
 * and tap "I am responding" to stop escalation and notify the user immediately.
 */
export default function AcknowledgePage({ eventId, contactId, token, onBack }) {
  const { t } = useLanguage();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getSosEventById(eventId)
      .then((data) => {
        if (!active) return;
        setEvent(data);
        if (data?.acknowledged) setDone(true);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Could not load SOS alert.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  const matchedContact =
    event?.contactsSnapshot?.find((c) => String(c.id) === String(contactId) || String(c.priority) === String(contactId)) ||
    event?.contactsSnapshot?.[0] ||
    { id: contactId || '1', name: 'Emergency Contact', phone: '', priority: 1 };

  const handleRespond = async () => {
    if (!event) return;
    setSubmitting(true);
    setError('');
    try {
      const updated = await acknowledgeSosEvent({
        eventId: event.id,
        contact: matchedContact,
        channel: 'link',
        note: note.trim() || 'I am on my way and responding.',
        token,
      });
      if (updated && updated.id) {
        setEvent(updated);
      } else {
        setEvent({
          ...event,
          acknowledged: true,
          acknowledgedBy: { name: matchedContact.name, priority: matchedContact.priority },
          responseTimeSeconds: updated?.responseTimeSeconds ?? null,
        });
      }
      setDone(true);
    } catch (err) {
      setError(err?.message || 'Could not submit acknowledgement.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="loader-center">
        <div className="spinner" />
        <p className="muted">{t('ack.loading')}</p>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="auth-screen">
        <div className="card empty-state">
          <div className="empty-illustration">
            <AlertTriangle size={30} />
          </div>
          <h2>{t('ack.notFoundTitle')}</h2>
          <p className="muted">{t('ack.notFoundDesc')}</p>
          <button type="button" className="btn btn--primary" onClick={onBack}>
            <ArrowLeft size={16} />
            {t('ack.backHome')}
          </button>
        </div>
      </div>
    );
  }

  const location = event.lastLocation || event.initialLocation;
  const osmUrl = getOsmUrl(location);
  const startedMs = normalizeTimestampMs(event.startedAt);
  const med = event.shareMedicalInSos ? event.medicalSnapshot : null;

  return (
    <div className="auth-screen">
      <div className="row row--between">
        <button type="button" className="btn btn--secondary" style={{ minHeight: 40, padding: '0 12px' }} onClick={onBack}>
          <ArrowLeft size={16} />
          {t('ack.backHome')}
        </button>
        <span className="tag tag--demo">{t('alerts.simBadge')}</span>
      </div>

      <section className="auth-hero" style={{ background: done ? 'var(--grad-safe)' : 'var(--grad-coral)' }}>
        <div
          style={{
            width: 58,
            height: 58,
            borderRadius: 18,
            background: 'rgba(255,255,255,0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {done ? <CheckCircle2 size={32} color="#fff" /> : <ShieldAlert size={32} color="#fff" />}
        </div>
        <h1 style={{ color: '#fff' }}>
          {done ? t('ack.confirmedTitle') : t('ack.title')}
        </h1>
        <p className="muted" style={{ maxWidth: 320 }}>
          {done
            ? t('ack.confirmedDesc')
            : `${t('ack.subtitle')} ${event.userName || 'SafeHer User'}`}
        </p>
      </section>

      {error && <div className="error-inline" role="alert">{error}</div>}

      <section className="card">
        <div className="kv-row">
          <span className="kv-key">{t('ack.personLabel')}</span>
          <span className="kv-val">{event.userName || 'SafeHer User'}</span>
        </div>
        <div className="kv-row">
          <span className="kv-key">{t('ack.recipientLabel')}</span>
          <span className="kv-val">
            {matchedContact.name} (#{matchedContact.priority || 1})
          </span>
        </div>
        <div className="kv-row">
          <span className="kv-key">{t('ack.timeLabel')}</span>
          <span className="kv-val">
            {new Date(startedMs).toLocaleDateString()} ·{' '}
            {new Date(startedMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
        <div className="kv-row">
          <span className="kv-key">{t('ack.statusLabel')}</span>
          <span className="kv-val">{event.status === 'active' ? t('home.statusActive') : t('home.statusResolved')}</span>
        </div>
        {event.responseTimeSeconds !== null && event.responseTimeSeconds !== undefined && (
          <div className="kv-row">
            <span className="kv-key">{t('history.responseTime')}</span>
            <span className="kv-val" style={{ color: 'var(--safe-strong)' }}>
              {formatDuration(event.responseTimeSeconds)}
            </span>
          </div>
        )}
      </section>

      {/* Location card */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <MapPin size={18} color="var(--coral-600)" />
          <h2>{t('home.locationLabel')}</h2>
        </div>
        <div className="coords-box">{formatCoords(location)}</div>
        <a
          href={osmUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn--secondary btn--full"
        >
          <ExternalLink size={16} />
          {t('ack.openLiveMap')}
        </a>
      </section>

      {/* Medical info ONLY if user allowed sharing */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <HeartPulse size={18} color="var(--coral-600)" />
          <h2>{t('profile.medicalHeading')}</h2>
        </div>
        {med ? (
          <div>
            <div className="kv-row">
              <span className="kv-key">{t('profile.bloodGroup')}</span>
              <span className="kv-val">{med.bloodGroup || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t('profile.allergies')}</span>
              <span className="kv-val">{med.allergies || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t('profile.conditions')}</span>
              <span className="kv-val">{med.conditions || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t('profile.medications')}</span>
              <span className="kv-val">{med.medications || '—'}</span>
            </div>
            {med.emergencyNote && (
              <div className="kv-row">
                <span className="kv-key">{t('profile.emergencyNote')}</span>
                <span className="kv-val">{med.emergencyNote}</span>
              </div>
            )}
          </div>
        ) : (
          <p className="muted">{t('ack.medicalHidden')}</p>
        )}
      </section>

      {!done ? (
        <section className="card">
          <div className="field">
            <label htmlFor="ack-note-input">{t('ack.noteLabel')}</label>
            <input
              id="ack-note-input"
              className="input"
              type="text"
              placeholder={t('ack.notePlaceholder')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <button
            id="ack-responding-btn"
            type="button"
            className="btn btn--safe btn--lg btn--full"
            disabled={submitting}
            onClick={handleRespond}
          >
            <CheckCircle2 size={20} />
            {submitting ? '…' : t('ack.respondBtn')}
          </button>
          <p className="micro" style={{ textAlign: 'center' }}>
            <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            {t('ack.stopsEscalationHint')}
          </p>
        </section>
      ) : (
        <div className="banner banner--safe" role="status">
          <CheckCircle2 size={18} />
          <span>
            {t('ack.respondedBy')}:{' '}
            <strong>{event.acknowledgedBy?.name || matchedContact.name}</strong>
          </span>
        </div>
      )}
    </div>
  );
}
