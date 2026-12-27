import { useEffect, useState } from 'react';
import { CheckCircle2, Flag, MapPin, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { createAnonymousReport } from '../services/db';
import { getCurrentLocation } from '../services/locationService';

const CATEGORIES = [
  'Poor Street Lighting',
  'Harassment / Catcalling',
  'Isolated Stretch',
  'Stalking / Suspicious Activity',
  'Unsafe Transit Stop',
  'Other',
];

export default function ReportPage({ uid, activeLocation, onDone }) {
  const { t } = useLanguage();
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [severity, setSeverity] = useState(0.7);
  const [incidentTime, setIncidentTime] = useState(() => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState(activeLocation || null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!location) {
      getCurrentLocation().then(setLocation);
    }
  }, [location]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!uid || !location) return;
    setSubmitting(true);
    try {
      await createAnonymousReport({
        uid,
        lat: location.lat,
        lng: location.lng,
        category,
        severity,
        description,
        incidentTime,
      });
      setSubmitted(true);
      setDescription('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge" style={{ background: 'linear-gradient(135deg, #b45309, #f59e0b)' }}>
            <Flag size={20} />
          </span>
          <div>
            <h1>{t('report.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('report.subtitle')}</p>
          </div>
        </div>
        <span className="tag tag--safe">
          <ShieldCheck size={12} /> {t('report.anonBadge')}
        </span>
      </div>

      <div className="banner banner--info" role="note">
        <ShieldCheck size={17} />
        <span>{t('report.privacyNotice')}</span>
      </div>

      {submitted && (
        <div className="card" style={{ borderColor: 'var(--safe-border)', background: 'var(--safe-soft)' }}>
          <div className="row" style={{ gap: 8, color: 'var(--safe-strong)' }}>
            <CheckCircle2 size={20} />
            <strong>{t('report.submittedTitle')}</strong>
          </div>
          <p className="micro">{t('report.submittedDesc')}</p>
          {onDone && (
            <button type="button" className="btn btn--secondary" onClick={onDone}>
              {t('ack.backHome')}
            </button>
          )}
        </div>
      )}

      <form className="card" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="report-category">{t('report.categoryLabel')}</label>
          <select
            id="report-category"
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="report-time">{t('report.timeLabel')}</label>
          <input
            id="report-time"
            className="input"
            type="datetime-local"
            value={incidentTime}
            onChange={(e) => setIncidentTime(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="report-severity">
            {t('report.severityLabel')}: {Math.round(severity * 100)}/100
          </label>
          <input
            id="report-severity"
            type="range"
            min="0.2"
            max="1"
            step="0.1"
            value={severity}
            onChange={(e) => setSeverity(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--coral-500)' }}
          />
        </div>

        <div className="field">
          <label htmlFor="report-desc">{t('report.descLabel')}</label>
          <textarea
            id="report-desc"
            className="textarea"
            placeholder={t('report.descPlaceholder')}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>

        <div className="card card--subtle" style={{ padding: '10px 12px', gap: 4 }}>
          <div className="row" style={{ gap: 6, fontSize: '0.82rem', fontWeight: 700 }}>
            <MapPin size={14} color="var(--coral-600)" />
            {location ? `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}` : 'Finding your location…'}
          </div>
          <div className="micro">{t('report.locationHint')}</div>
        </div>

        <button
          id="submit-anon-report-btn"
          type="submit"
          className="btn btn--primary btn--lg btn--full"
          disabled={submitting || !location}
        >
          <Flag size={18} />
          {submitting ? '…' : t('report.submitBtn')}
        </button>
      </form>
    </div>
  );
}
