import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Flag,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
  PhoneCall,
  RefreshCw,
  Route,
  Share2,
  Shield,
  ShieldCheck,
  Square,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { formatRemainingTime } from '../services/liveShareService';
import { buildSmsFallbackHref } from '../services/offlineQueueService';
import { VOICE_LANGUAGES } from '../services/voiceService';
import ActiveSosPanel from '../components/ActiveSosPanel';
import EmergencyHelplines from '../components/EmergencyHelplines';
import MiniMapPreview from '../components/MiniMapPreview';

export default function HomePage({
  profile,
  contacts,
  sos,
  liveShare,
  voice,
  voiceSettings,
  onNavigate,
  onOpenAck,
  onOpenShareViewer,
  onToggleVoiceListening,
}) {
  const { t } = useLanguage();
  const [linkCopied, setLinkCopied] = useState(false);
  const topContacts = contacts.slice(0, 3);
  const firstContact = contacts[0] || null;
  const voiceLangObj = VOICE_LANGUAGES.find((l) => l.code === voiceSettings.voiceLanguage);
  const firstName = (profile?.displayName || '').trim().split(' ')[0];

  const handleCopyShareLink = async () => {
    if (!liveShare?.shareUrl) return;
    try {
      await navigator.clipboard.writeText(liveShare.shareUrl);
    } catch {
      // Fallback ignored on restricted browsers
    }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2200);
  };

  const handleSendShareLink = async () => {
    if (!liveShare?.shareUrl) return;
    const text = `${t('share.shareMessage')} ${liveShare.shareUrl}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'SafeHer Live Location', text, url: liveShare.shareUrl });
        return;
      } catch {
        // User cancelled or share unavailable — fall through to WhatsApp link
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="page-section">
      {/* Rich Plum Greeting Hero */}
      <section className="card card--hero" style={{ gap: 8, padding: '18px 18px' }}>
        <div className="row row--between">
          <div>
            <div style={{ fontSize: '0.76rem', opacity: 0.85, fontWeight: 600 }}>
              {t('app.name')} · {t('app.tagline')}
            </div>
            <h1 style={{ color: '#fff', marginTop: 2 }}>
              {firstName ? `${t('home.greeting')}, ${firstName}` : t('home.readyStatus')}
            </h1>
          </div>
          <span
            className="status-chip"
            style={{ background: 'rgba(45, 212, 191, 0.22)', color: '#99f6e4', borderColor: 'rgba(45, 212, 191, 0.42)' }}
          >
            <ShieldCheck size={14} />
            {contacts.length > 0 ? `${contacts.length} ${t('nav.contacts')}` : t('home.readyStatus')}
          </span>
        </div>
        <p className="muted" style={{ fontSize: '0.84rem' }}>{t('home.readyDesc')}</p>
      </section>

      {sos.safeBanner && (
        <div className="banner banner--safe" role="status">
          <CheckCircle2 size={18} />
          <span>{t('home.safeConfirmed')}</span>
        </div>
      )}

      {sos.queuedNotice && (
        <div className="banner banner--amber" role="status">
          <WifiOff size={18} />
          <span>{sos.queuedNotice}</span>
        </div>
      )}

      {/* Offline SOS Queue Card (IndexedDB) + SMS fallback */}
      {sos.offlineQueue.length > 0 && (
        <section className="card card--sos" aria-live="polite">
          <div className="row row--between">
            <div className="row" style={{ gap: 8 }}>
              <WifiOff size={18} color="var(--coral-600)" />
              <h3>{t('offline.queueTitle')} ({sos.offlineQueue.length})</h3>
            </div>
            <button
              id="sync-offline-queue-btn"
              type="button"
              className="btn btn--primary"
              style={{ minHeight: 36, padding: '0 10px', fontSize: '0.78rem' }}
              disabled={sos.syncingQueue}
              onClick={sos.syncOfflineQueue}
            >
              <RefreshCw size={13} />
              {sos.syncingQueue ? '…' : t('offline.syncNow')}
            </button>
          </div>
          <p className="micro">{t('offline.queueDesc')}</p>

          {sos.offlineQueue.map((item) => {
            const loc = item.payload?.location;
            const smsHref = buildSmsFallbackHref({
              phone: firstContact?.phone || '112',
              userName: item.payload?.userName,
              location: loc,
            });
            return (
              <div key={item.localId} className="alert-item">
                <div className="row row--between">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                      {t('offline.queuedItem')} · {new Date(item.queuedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
                      {loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    style={{ width: 34, height: 34 }}
                    aria-label="Remove queued SOS"
                    onClick={() => sos.removeQueuedItem(item.localId)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <a href={smsHref} className="btn btn--secondary btn--full" style={{ minHeight: 38, fontSize: '0.8rem' }}>
                  <MessageSquare size={14} />
                  {t('offline.smsFallbackBtn')}
                </a>
              </div>
            );
          })}
        </section>
      )}

      {sos.phase === 'active' ? (
        <ActiveSosPanel
          activeEvent={sos.activeEvent}
          liveLocation={sos.liveLocation}
          escalationSecondsLeft={sos.escalationSecondsLeft}
          onEscalateDemo={sos.triggerManualEscalationDemo}
          onOpenAck={onOpenAck}
          onOpenEvidence={() => onNavigate('evidence')}
          onMarkSafe={sos.markSafe}
          onOpenMap={() => onNavigate('map')}
        />
      ) : (
        <section className="card card--plum-soft" style={{ alignItems: 'center', padding: '18px 14px 16px' }}>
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
            className="card"
            style={{ width: '100%', padding: '11px 13px', borderRadius: 14, gap: 6 }}
          >
            <div className="row row--between">
              <div className="row" style={{ gap: 8, minWidth: 0 }}>
                {voice.listening ? (
                  <Mic size={18} color="var(--safe-strong)" />
                ) : (
                  <MicOff size={18} color="var(--ink-muted)" />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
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
                  style={{ minHeight: 36, padding: '0 11px', fontSize: '0.78rem', flexShrink: 0 }}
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

          <button
            id="test-offline-queue-btn"
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 36, fontSize: '0.78rem' }}
            onClick={sos.queueOfflineDemoSos}
          >
            <WifiOff size={14} />
            {t('offline.testQueueBtn')}
          </button>
        </section>
      )}

      {/* Live Location Share Card (30-minute expiring share link) */}
      {liveShare && (
        <section
          className={`card live-share-card ${liveShare.activeShare ? 'live-share-card--active' : ''}`}
          aria-live="polite"
        >
          {liveShare.activeShare ? (
            <>
              <div className="row row--between">
                <div className="row" style={{ gap: 8 }}>
                  <span className="status-chip status-chip--sos">
                    <span className="live-dot" />
                    {t('share.liveBadge')}
                  </span>
                  <h3>{t('share.activeTitle')}</h3>
                </div>
                <span className="live-share-timer">
                  <Clock size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {formatRemainingTime(liveShare.secondsLeft)}
                </span>
              </div>

              <p className="micro">
                {formatRemainingTime(liveShare.secondsLeft)} {t('share.remaining')} ·{' '}
                {liveShare.gpsStatus === 'gps' ? t('share.gpsLive') : t('share.gpsDemo')}
              </p>

              <div className="form-grid form-grid--2">
                <button
                  id="share-copy-link-btn"
                  type="button"
                  className="btn btn--secondary"
                  style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  onClick={handleCopyShareLink}
                >
                  {linkCopied ? <Check size={15} /> : <Copy size={15} />}
                  {linkCopied ? t('share.copied') : t('share.copyLink')}
                </button>
                <button
                  id="share-send-link-btn"
                  type="button"
                  className="btn btn--primary"
                  style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  onClick={handleSendShareLink}
                >
                  <Share2 size={15} />
                  {t('share.shareLink')}
                </button>
              </div>

              <div className="form-grid form-grid--2">
                <button
                  id="share-view-map-btn"
                  type="button"
                  className="btn btn--secondary"
                  style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  onClick={() => onOpenShareViewer?.(liveShare.activeShare.id)}
                >
                  <Navigation size={15} />
                  {t('share.viewMap')}
                </button>
                <button
                  id="stop-live-share-btn"
                  type="button"
                  className="btn btn--danger-outline"
                  style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  disabled={liveShare.busy}
                  onClick={liveShare.stopShare}
                >
                  <Square size={13} />
                  {t('share.stopBtn')}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="row" style={{ gap: 10 }}>
                <span className="quick-tile__icon quick-tile__icon--coral" style={{ width: 42, height: 42 }}>
                  <Navigation size={20} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3>{t('share.idleTitle')}</h3>
                  <p className="micro">{t('share.idleDesc')}</p>
                </div>
              </div>
              {liveShare.error && (
                <div className="error-inline" role="alert">{liveShare.error}</div>
              )}
              <button
                id="share-live-location-btn"
                type="button"
                className="btn btn--primary btn--full"
                style={{ minHeight: 48 }}
                disabled={liveShare.busy}
                onClick={liveShare.startShare}
              >
                <Navigation size={17} />
                {liveShare.busy ? '…' : t('share.buttonLabel')}
              </button>
            </>
          )}
        </section>
      )}

      {/* Quick Action Cards */}
      <section className="page-section" style={{ gap: 10 }}>
        <h2>{t('home.quickActions')}</h2>
        <div className="quick-grid quick-grid--five">
          <button
            type="button"
            className="quick-tile"
            id="quick-nearby-help"
            onClick={() => onNavigate('nearby')}
          >
            <span className="quick-tile__icon quick-tile__icon--plum">
              <Shield size={20} />
            </span>
            <div>
              <div className="quick-tile__title">{t('nearby.title')}</div>
              <div className="quick-tile__sub">{t('nearby.tileSub')}</div>
            </div>
          </button>

          <button
            type="button"
            className="quick-tile"
            id="quick-safe-route"
            onClick={() => onNavigate('route')}
          >
            <span className="quick-tile__icon quick-tile__icon--teal">
              <Route size={20} />
            </span>
            <div>
              <div className="quick-tile__title">{t('home.actionSafeRoute')}</div>
              <div className="quick-tile__sub">{t('route.tileSub')}</div>
            </div>
          </button>

          <button
            type="button"
            className="quick-tile"
            id="quick-evidence"
            onClick={() => onNavigate('evidence')}
          >
            <span className="quick-tile__icon quick-tile__icon--coral">
              <Lock size={20} />
            </span>
            <div>
              <div className="quick-tile__title">{t('evidence.tileTitle')}</div>
              <div className="quick-tile__sub">{t('evidence.tileSub')}</div>
            </div>
          </button>

          <button
            type="button"
            className="quick-tile"
            id="quick-report"
            onClick={() => onNavigate('report')}
          >
            <span className="quick-tile__icon quick-tile__icon--amber">
              <Flag size={20} />
            </span>
            <div>
              <div className="quick-tile__title">{t('home.actionReport')}</div>
              <div className="quick-tile__sub">{t('report.tileSub')}</div>
            </div>
          </button>

          <button
            type="button"
            className="quick-tile"
            id="quick-contacts"
            onClick={() => onNavigate('contacts')}
          >
            <span className="quick-tile__icon quick-tile__icon--plum">
              <Users size={20} />
            </span>
            <div>
              <div className="quick-tile__title">{t('nav.contacts')}</div>
              <div className="quick-tile__sub">{contacts.length} {t('home.savedCount')}</div>
            </div>
          </button>
        </div>
      </section>

      {/* Mini Map Preview */}
      <section className="card" style={{ gap: 10 }}>
        <div className="section-header">
          <h2>{t('home.miniMapTitle')}</h2>
          <button
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 34, padding: '0 8px', fontSize: '0.8rem' }}
            onClick={() => onNavigate('map')}
          >
            {t('home.viewFullMap')}
            <ChevronRight size={15} />
          </button>
        </div>
        <MiniMapPreview location={sos.liveLocation} onOpenFullMap={() => onNavigate('map')} />
        <div className="row row--between">
          <span className="micro">{t('home.miniMapNote')}</span>
          <span className="tag tag--demo">{t('app.demoBadge')}</span>
        </div>
      </section>

      <EmergencyHelplines />

      {/* Priority Contacts for instant calling */}
      <section className="page-section" style={{ gap: 10 }}>
        <div className="section-header">
          <h2>{t('home.priorityContacts')}</h2>
          <button
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 36, padding: '0 10px', fontSize: '0.84rem' }}
            onClick={() => onNavigate('contacts')}
          >
            {t('home.manageContacts')}
          </button>
        </div>

        {topContacts.length === 0 ? (
          <div className="card empty-state" style={{ padding: '20px 16px' }}>
            <div className="empty-illustration" style={{ width: 52, height: 52 }}>
              <Users size={24} />
            </div>
            <p className="muted" style={{ maxWidth: 280 }}>{t('home.noContacts')}</p>
            <button
              type="button"
              className="btn btn--primary"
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
                  style={{ minHeight: 40, padding: '0 12px', fontSize: '0.82rem' }}
                >
                  <PhoneCall size={14} />
                  {t('contacts.call')}
                </a>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
