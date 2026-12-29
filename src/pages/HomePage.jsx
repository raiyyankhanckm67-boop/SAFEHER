import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Navigation,
  RefreshCw,
  Share2,
  Shield,
  ShieldCheck,
  Square,
  Sun,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { listDangerZones, subscribeDangerZones } from '../services/db';
import {
  DEMO_MAP_CENTER,
  getRiskLevel,
  getZoneRiskValue,
} from '../services/dangerZonesData';
import { formatRemainingTime } from '../services/liveShareService';
import {
  distanceMeters,
  formatCoords,
  getCurrentLocation,
} from '../services/locationService';
import { formatDistanceLabel } from '../services/nearbyHelpService';
import { buildSmsFallbackHref } from '../services/offlineQueueService';
import { isNightHourIst } from '../services/riskEngine';
import { VOICE_LANGUAGES } from '../services/voiceService';
import ActiveSosPanel from '../components/ActiveSosPanel';

function findNearestZone(location, zones, timeMode) {
  if (!location || !Array.isArray(zones) || zones.length === 0) return null;
  let best = null;
  let bestDist = Infinity;
  for (const zone of zones) {
    const d = distanceMeters(location, zone);
    if (d < bestDist) {
      bestDist = d;
      best = {
        ...zone,
        distanceMeters: d,
        riskScore: getZoneRiskValue(zone, timeMode),
      };
    }
  }
  return best;
}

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
  const [statusLocation, setStatusLocation] = useState(
    sos.liveLocation || liveShare?.liveLocation || DEMO_MAP_CENTER
  );
  const [zones, setZones] = useState([]);
  const [isNight, setIsNight] = useState(() => isNightHourIst());

  const firstContact = contacts[0] || null;
  const voiceLangObj = VOICE_LANGUAGES.find((l) => l.code === voiceSettings.voiceLanguage);
  const firstName = (profile?.displayName || '').trim().split(' ')[0];

  // Keep current location status fresh
  useEffect(() => {
    const activeLoc = sos.liveLocation || liveShare?.liveLocation;
    if (activeLoc) {
      setStatusLocation(activeLoc);
      return undefined;
    }
    let mounted = true;
    getCurrentLocation(3000).then((loc) => {
      if (mounted && loc) setStatusLocation(loc);
    });
    return () => {
      mounted = false;
    };
  }, [sos.liveLocation, liveShare?.liveLocation]);

  // Keep nearby risk score in sync with Day/Night risk engine & Heatmap updates
  useEffect(() => {
    let active = true;
    const load = () => {
      const nightNow = isNightHourIst();
      setIsNight(nightNow);
      listDangerZones({ forceTimeMode: nightNow ? 'night' : 'day' })
        .then((data) => {
          if (active) setZones(Array.isArray(data) ? data : []);
        })
        .catch(() => {});
    };
    load();
    const unsub = subscribeDangerZones(load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const timeMode = isNight ? 'night' : 'day';
  const nearestZone = findNearestZone(statusLocation, zones, timeMode);
  const riskScore = nearestZone ? nearestZone.riskScore : null;
  const riskLevel = riskScore !== null ? getRiskLevel(riskScore) : 'low';
  const riskLabel =
    riskLevel === 'high'
      ? t('map.riskHigh')
      : riskLevel === 'medium'
        ? t('map.riskMedium')
        : t('map.riskLow');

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
      {/* Compact Plum Greeting Hero */}
      <section className="card card--hero" style={{ gap: 6, padding: '16px 18px' }}>
        <div className="row row--between">
          <div>
            <div style={{ fontSize: '0.75rem', opacity: 0.85, fontWeight: 600 }}>
              {t('app.name')} · {t('app.tagline')}
            </div>
            <h1 style={{ color: '#fff', marginTop: 2 }}>
              {firstName ? `${t('home.greeting')}, ${firstName}` : t('home.readyStatus')}
            </h1>
          </div>
          <span
            className="status-chip"
            style={{
              background: 'rgba(45, 212, 191, 0.22)',
              color: '#99f6e4',
              borderColor: 'rgba(45, 212, 191, 0.42)',
            }}
          >
            <ShieldCheck size={14} />
            {contacts.length > 0 ? `${contacts.length} ${t('nav.contacts')}` : t('home.readyStatus')}
          </span>
        </div>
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

      {/* Offline saved SOS alerts — shown ONLY when there are pending alerts */}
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
                      {t('offline.queuedItem')} ·{' '}
                      {new Date(item.queuedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                    <div className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
                      {loc ? `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}` : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    style={{ width: 34, height: 34 }}
                    aria-label="Remove saved alert"
                    onClick={() => sos.removeQueuedItem(item.localId)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <a
                  href={smsHref}
                  className="btn btn--secondary btn--full"
                  style={{ minHeight: 38, fontSize: '0.8rem' }}
                >
                  <MessageSquare size={14} />
                  {t('offline.smsFallbackBtn')}
                </a>
              </div>
            );
          })}
        </section>
      )}

      {/* 1. BIG SOS BUTTON (or Active SOS controls) */}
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
        <section className="card card--plum-soft" style={{ alignItems: 'center', padding: '20px 14px 16px' }}>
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
            style={{ width: '100%', padding: '10px 12px', borderRadius: 14, gap: 6 }}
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
                    <div
                      className="micro"
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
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
        </section>
      )}

      {/* 2. CURRENT LOCATION & RISK STATUS */}
      <button
        id="home-location-risk-card"
        type="button"
        className="card"
        style={{
          width: '100%',
          textAlign: 'left',
          gap: 8,
          padding: '14px 16px',
          cursor: 'pointer',
        }}
        onClick={() => onNavigate('map')}
      >
        <div className="row row--between" style={{ width: '100%' }}>
          <div className="row" style={{ gap: 8 }}>
            <MapPin size={18} color="var(--plum-700)" />
            <h3 style={{ fontSize: '0.96rem' }}>{t('home.locationRiskTitle')}</h3>
          </div>
          {riskScore !== null && (
            <span className={`risk-pill risk-pill--${riskLevel}`}>
              {isNight ? (
                <Moon size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              ) : (
                <Sun size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
              )}
              {riskLabel} · {Math.round(riskScore * 100)}
            </span>
          )}
        </div>

        <div className="row row--between" style={{ width: '100%', alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="micro" style={{ fontFamily: 'ui-monospace, monospace' }}>
              {formatCoords(statusLocation)} ·{' '}
              {statusLocation?.isDemoFallback ? t('share.gpsDemo') : t('share.gpsLive')}
            </div>
            {nearestZone && (
              <div className="micro" style={{ marginTop: 2 }}>
                {t('home.nearestZone')}: <strong>{nearestZone.name}</strong> (
                {formatDistanceLabel(nearestZone.distanceMeters)}) ·{' '}
                {isNight ? t('map.nightMode') : t('map.dayMode')}
              </div>
            )}
          </div>
          <ChevronRight size={18} color="var(--ink-muted)" style={{ flexShrink: 0 }} />
        </div>
      </button>

      {/* 3. LIVE LOCATION SHARE BUTTON (30-minute expiring share link) */}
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
              {liveShare.error && (
                <div className="error-inline" role="alert">{liveShare.error}</div>
              )}
              <button
                id="share-live-location-btn"
                type="button"
                className="btn btn--primary btn--full"
                style={{ minHeight: 54, fontSize: '0.98rem' }}
                disabled={liveShare.busy}
                onClick={liveShare.startShare}
              >
                <Navigation size={18} />
                {liveShare.busy ? '…' : t('share.buttonLabel')}
              </button>
              <p className="micro" style={{ textAlign: 'center' }}>{t('share.idleDesc')}</p>
            </>
          )}
        </section>
      )}

      {/* 4. NEARBY HELP BUTTON (Police Stations & Hospitals) */}
      <button
        id="home-nearby-help-btn"
        type="button"
        className="card"
        style={{
          width: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '15px 16px',
          background: 'var(--grad-plum-soft)',
          borderColor: 'var(--border-strong)',
        }}
        onClick={() => onNavigate('nearby')}
      >
        <div className="row" style={{ gap: 12, minWidth: 0 }}>
          <span
            className="quick-tile__icon quick-tile__icon--coral"
            style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0 }}
          >
            <Shield size={21} />
          </span>
          <div style={{ textAlign: 'left', minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--ink)' }}>
              {t('nearby.title')}
            </div>
            <div className="micro">{t('nearby.subtitle')}</div>
          </div>
        </div>
        <ChevronRight size={20} color="var(--plum-700)" style={{ flexShrink: 0 }} />
      </button>
    </div>
  );
}
