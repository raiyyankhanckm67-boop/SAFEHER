import { CheckCircle2, Mic, MicOff, PhoneCall, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { normalizeTimestampMs } from '../services/db';
import { VOICE_LANGUAGES } from '../services/voiceService';
import ActiveSosPanel from '../components/ActiveSosPanel';
import EmergencyHelplines from '../components/EmergencyHelplines';

export default function HomePage({
  profile,
  contacts,
  sos,
  voice,
  voiceSettings,
  onNavigate,
  onToggleVoiceListening,
}) {
  const { t } = useLanguage();
  const topContacts = contacts.slice(0, 3);
  const voiceLangObj = VOICE_LANGUAGES.find((l) => l.code === voiceSettings.voiceLanguage);
  const firstName = (profile?.displayName || '').trim().split(' ')[0];

  return (
    <div className="page-section">
      {/* Greeting & ready indicator */}
      <div className="row row--between">
        <div>
          <h1>{firstName ? `${t('home.greeting')}, ${firstName}` : t('home.readyStatus')}</h1>
          <p className="muted" style={{ marginTop: 2 }}>{t('home.readyDesc')}</p>
        </div>
      </div>

      {sos.safeBanner && (
        <div className="banner banner--safe" role="status">
          <CheckCircle2 size={18} />
          <span>{t('home.safeConfirmed')}</span>
        </div>
      )}

      {sos.phase === 'active' ? (
        <ActiveSosPanel
          activeEvent={sos.activeEvent}
          liveLocation={sos.liveLocation}
          onMarkSafe={sos.markSafe}
          onOpenMap={() => onNavigate('map')}
        />
      ) : (
        <section className="card" style={{ alignItems: 'center', padding: '22px 16px' }}>
          <div className="row" style={{ gap: 6, color: 'var(--safe)', fontWeight: 650, fontSize: '0.88rem' }}>
            <ShieldCheck size={17} />
            <span>{t('home.readyStatus')}</span>
          </div>

          <div className="sos-stage">
            <div className="sos-ring">
              <button
                id="sos-main-btn"
                type="button"
                className="sos-btn"
                onClick={() => sos.startCountdown('button')}
                aria-label="Start 5-second SOS countdown"
              >
                <span className="sos-btn__label">{t('home.sosLabel')}</span>
                <span className="sos-btn__sub">{t('home.sosSub')}</span>
              </button>
            </div>
            <p className="sos-hint">{t('home.sosHint')}</p>
          </div>

          {/* Voice SOS status strip */}
          <div
            className="card card--subtle"
            style={{ width: '100%', padding: '12px 14px', borderRadius: 14, gap: 8 }}
          >
            <div className="row row--between">
              <div className="row" style={{ gap: 8, minWidth: 0 }}>
                {voice.listening ? (
                  <Mic size={18} color="#0f766e" />
                ) : (
                  <MicOff size={18} color="#78716c" />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.85rem', fontWeight: 650 }}>
                    {voice.listening
                      ? `${t('home.voiceListening')} ${voiceLangObj?.label || voiceSettings.voiceLanguage}`
                      : t('home.voiceOff')}
                  </div>
                  {voice.lastHeard && (
                    <div className="micro" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      “{voice.lastHeard}”
                    </div>
                  )}
                </div>
              </div>

              {voice.supported && (
                <button
                  id="voice-sos-quick-toggle"
                  type="button"
                  className={`btn ${voice.listening ? 'btn--danger-outline' : 'btn--secondary'}`}
                  style={{ minHeight: 38, padding: '0 12px', fontSize: '0.82rem', flexShrink: 0 }}
                  onClick={onToggleVoiceListening}
                >
                  {voice.listening ? t('home.voiceStop') : t('home.voiceStart')}
                </button>
              )}
            </div>

            {!voice.supported && (
              <p className="micro">{t('home.voiceUnsupported')}</p>
            )}
            {voice.error && voice.error !== 'unsupported' && (
              <p className="micro" style={{ color: 'var(--sos-strong)' }}>{voice.error}</p>
            )}
          </div>
        </section>
      )}

      <EmergencyHelplines />

      {/* Top 3 Priority Contacts for instant calling */}
      <section className="page-section" style={{ gap: 10 }}>
        <div className="section-header">
          <h2>{t('home.priorityContacts')}</h2>
          <button
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 36, padding: '0 10px', fontSize: '0.85rem' }}
            onClick={() => onNavigate('contacts')}
          >
            {t('home.manageContacts')}
          </button>
        </div>

        {topContacts.length === 0 ? (
          <div className="card card--subtle" style={{ alignItems: 'center', textAlign: 'center' }}>
            <p className="muted">{t('home.noContacts')}</p>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => onNavigate('contacts')}
            >
              {t('home.addContactCta')}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {topContacts.map((contact, idx) => (
              <div key={contact.id} className="contact-item">
                <span className={`priority-badge priority-badge--${idx + 1}`}>
                  #{idx + 1}
                </span>
                <div className="contact-meta">
                  <div className="contact-name">{contact.name}</div>
                  <div className="contact-sub">
                    {contact.relationship ? `${contact.relationship} · ` : ''}{contact.phone}
                  </div>
                </div>
                <a
                  href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                  className="btn btn--secondary"
                  style={{ minHeight: 42, padding: '0 12px', fontSize: '0.85rem' }}
                >
                  <PhoneCall size={15} />
                  {t('contacts.call')}
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent SOS Events Log */}
      {sos.recentEvents.length > 0 && (
        <section className="page-section" style={{ gap: 10 }}>
          <h2>{t('home.recentEvents')}</h2>
          <div className="card" style={{ gap: 0, padding: '8px 14px' }}>
            {sos.recentEvents.slice(0, 4).map((ev) => {
              const dt = new Date(normalizeTimestampMs(ev.startedAt));
              const statusLabel =
                ev.status === 'active'
                  ? t('home.statusActive')
                  : ev.status === 'cancelled'
                    ? t('home.statusCancelled')
                    : t('home.statusResolved');
              return (
                <div key={ev.id} className="kv-row" style={{ padding: '10px 0', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 650, fontSize: '0.88rem' }}>
                      {dt.toLocaleDateString()} · {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="micro">
                      {ev.triggerSource === 'voice' ? t('home.sourceVoice') : t('home.sourceButton')} ·{' '}
                      {ev.alertsSent ? 'Alerts sent' : 'No alerts sent (Phase 1)'}
                    </div>
                  </div>
                  <span className={`risk-pill risk-pill--${ev.status === 'active' ? 'high' : 'low'}`}>
                    {statusLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
