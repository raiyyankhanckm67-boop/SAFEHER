import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, MapPin, Share2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { formatCoords, getOsmUrl } from '../services/locationService';

export default function ActiveSosPanel({ activeEvent, liveLocation, onMarkSafe, onOpenMap }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  const location = liveLocation || activeEvent?.lastLocation || activeEvent?.initialLocation;
  const trailCount = Array.isArray(activeEvent?.locationTrail) ? activeEvent.locationTrail.length : 1;
  const updatedTime = location?.timestamp
    ? new Date(location.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  const coordsText = formatCoords(location);
  const osmUrl = getOsmUrl(location);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${coordsText} (${osmUrl})`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleShare = async () => {
    const shareText = `SafeHer SOS live location: ${coordsText} — ${osmUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'SafeHer SOS Live Location',
          text: shareText,
          url: osmUrl,
        });
      } catch {
        // User cancelled share dialog
      }
    } else {
      handleCopy();
    }
  };

  return (
    <section className="card card--sos" aria-live="polite">
      <div className="row row--between">
        <div className="row" style={{ gap: 8 }}>
          <span className="status-chip status-chip--sos">
            <span className="live-dot" />
            {t('home.activeTitle')}
          </span>
        </div>
        <span className="tag">
          {activeEvent?.triggerSource === 'voice' ? t('home.sourceVoice') : t('home.sourceButton')}
        </span>
      </div>

      <p className="muted" style={{ color: '#7f1d1d' }}>
        {t('home.activeSubtitle')}
      </p>

      <div className="banner banner--amber" style={{ padding: '10px 12px' }}>
        <AlertTriangle size={16} />
        <span style={{ fontSize: '0.8rem' }}>{t('home.phase1Honesty')}</span>
      </div>

      <div>
        <div className="row row--between" style={{ marginBottom: 6 }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#7f1d1d' }}>
            {t('home.locationLabel')}
          </span>
          <span className={location?.isDemoFallback ? 'tag tag--demo' : 'tag'}>
            {location?.isDemoFallback ? t('home.demoGpsBadge') : t('home.realGpsBadge')}
          </span>
        </div>
        <div className="coords-box">{coordsText}</div>
        <div className="row row--wrap" style={{ marginTop: 8, gap: '6px 14px', fontSize: '0.78rem', color: '#7f1d1d' }}>
          <span>{t('home.accuracyLabel')}: ±{location?.accuracy ?? '—'} m</span>
          <span>{t('home.updatedLabel')}: {updatedTime}</span>
          <span>{t('home.trailPointsLabel')}: {trailCount}</span>
        </div>
      </div>

      <div className="form-grid form-grid--2">
        <button type="button" className="btn btn--secondary" onClick={onOpenMap}>
          <MapPin size={17} />
          {t('home.openMap')}
        </button>
        <button type="button" className="btn btn--secondary" onClick={handleShare}>
          <Share2 size={17} />
          {t('home.shareCoords')}
        </button>
      </div>

      <button type="button" className="btn btn--ghost" onClick={handleCopy} style={{ minHeight: 40 }}>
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
