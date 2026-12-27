import { AlertTriangle, Mic, ShieldAlert } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function SosCountdownOverlay({ secondsLeft, triggerSource, onCancel }) {
  const { t } = useLanguage();

  return (
    <div
      className="overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="sos-countdown-title"
    >
      <div style={{ maxWidth: 340 }}>
        <span className="status-chip" style={{ background: 'rgba(255,255,255,0.18)', color: '#fff', marginBottom: 14 }}>
          {triggerSource === 'voice' ? <Mic size={14} /> : <ShieldAlert size={14} />}
          {triggerSource === 'voice' ? t('home.sourceVoice') : t('home.sourceButton')} · SOS
        </span>
        <h1 id="sos-countdown-title" style={{ color: '#fff', fontSize: '1.6rem' }}>
          {t('home.countdownTitle')}
        </h1>
        <p style={{ color: 'rgba(255,255,255,0.9)', marginTop: 8, fontSize: '0.95rem' }}>
          {t('home.countdownSubtitle')}
        </p>
      </div>

      <div className="countdown-circle" aria-live="assertive">
        {secondsLeft}
      </div>

      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.82rem',
            color: 'rgba(255,255,255,0.9)',
            maxWidth: 340,
          }}
        >
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>{t('home.countdownDemoWarning')}</span>
        </div>

        <button
          id="cancel-sos-countdown-btn"
          type="button"
          className="btn btn--cancel-sos"
          onClick={onCancel}
        >
          {t('home.cancelSos')}
        </button>
      </div>
    </div>
  );
}
