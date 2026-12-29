import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  formatRemainingTime,
  isShareExpired,
  subscribeLocationShare,
  toTimestampMs,
} from '../services/liveShareService';
import { formatCoords, getOsmUrl } from '../services/locationService';

export default function LiveShareViewerPage({ shareId, onBack }) {
  const { t } = useLanguage();
  const [share, setShare] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    setError('');
    const unsub = subscribeLocationShare(
      shareId,
      (data) => {
        setShare(data);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setShare(null);
        setError(
          err?.code === 'permission-denied'
            ? t('share.expiredOrDenied')
            : err?.message || t('share.notFound')
        );
      }
    );
    return unsub;
  }, [shareId, t]);

  useEffect(() => {
    if (!share || share.status !== 'active') {
      setSecondsLeft(0);
      return undefined;
    }
    const expiresMs = toTimestampMs(share.expiresAt, 0);
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [share?.id, share?.status, share?.expiresAt]);

  const expired = share ? isShareExpired(share) : false;
  const isLive = Boolean(share && share.status === 'active' && !expired);
  const loc = share?.lastLocation || null;

  useEffect(() => {
    if (!loc || !containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: [loc.lat, loc.lng],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, [Boolean(loc)]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer || !loc) return;

    layer.clearLayers();

    const trail = Array.isArray(share?.locationTrail)
      ? share.locationTrail
          .filter((p) => typeof p?.lat === 'number' && typeof p?.lng === 'number')
          .map((p) => [p.lat, p.lng])
      : [];

    if (trail.length > 1) {
      L.polyline(trail, {
        color: '#e11d48',
        weight: 4,
        opacity: 0.75,
        dashArray: isLive ? null : '6 6',
      }).addTo(layer);
    }

    L.circle([loc.lat, loc.lng], {
      radius: Math.min(Math.max(loc.accuracy || 50, 35), 350),
      color: isLive ? '#ff4d6d' : '#64748b',
      fillColor: isLive ? '#ff4d6d' : '#94a3b8',
      fillOpacity: 0.16,
      weight: 1.5,
    }).addTo(layer);

    const safeName = String(share?.userName || 'SafeHer User')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    L.circleMarker([loc.lat, loc.lng], {
      radius: 10,
      color: '#ffffff',
      weight: 3,
      fillColor: isLive ? '#e11d48' : '#64748b',
      fillOpacity: 1,
    })
      .bindPopup(
        `<strong>${safeName}</strong><br/>` +
          `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`
      )
      .addTo(layer);

    map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), 15), { animate: true });
  }, [loc?.lat, loc?.lng, loc?.accuracy, share?.locationTrail, share?.userName, isLive]);

  const updatedMs = share ? toTimestampMs(share.updatedAt, 0) : 0;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <button
            id="share-viewer-back"
            type="button"
            className="header-icon-btn"
            aria-label={t('share.backBtn')}
            onClick={onBack}
          >
            <ArrowLeft size={17} />
          </button>
          <div>
            <div className="brand-name">{t('share.viewerTitle')}</div>
            <div className="brand-subtitle">{t('app.name')}</div>
          </div>
        </div>
        {isLive ? (
          <span className="status-chip status-chip--sos">
            <span className="live-dot" />
            {t('share.liveBadge')}
          </span>
        ) : share ? (
          <span className="status-chip status-chip--demo">
            {expired ? t('share.expiredBadge') : t('share.stoppedBadge')}
          </span>
        ) : null}
      </header>

      <main className="app-main" style={{ paddingBottom: 28 }}>
        {loading ? (
          <div className="card empty-state">
            <div className="spinner" />
            <p className="muted">{t('app.loading')}</p>
          </div>
        ) : error || !share ? (
          <div className="card empty-state">
            <div className="empty-illustration">
              <ShieldOff size={28} color="var(--coral-600)" />
            </div>
            <h2>{t('share.unavailableTitle')}</h2>
            <p className="muted" style={{ maxWidth: 300 }}>
              {error || t('share.expiredOrDenied')}
            </p>
            <button type="button" className="btn btn--primary" onClick={onBack}>
              <ArrowLeft size={16} />
              {t('share.backBtn')}
            </button>
          </div>
        ) : (
          <div className="page-section">
            <section className="card card--plum-soft" style={{ gap: 8 }}>
              <div className="row row--between">
                <div className="row" style={{ gap: 8 }}>
                  {isLive ? (
                    <Navigation size={20} color="var(--coral-600)" />
                  ) : (
                    <ShieldCheck size={20} color="var(--ink-muted)" />
                  )}
                  <div>
                    <h2 style={{ fontSize: '1.02rem' }}>
                      {share.userName} {isLive ? t('share.isSharing') : t('share.stoppedSharing')}
                    </h2>
                    <div className="micro">
                      {updatedMs
                        ? `${t('share.lastUpdated')}: ${new Date(updatedMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}`
                        : ''}
                    </div>
                  </div>
                </div>
              </div>

              {isLive && (
                <div className="row" style={{ gap: 6, color: 'var(--plum-800)', fontWeight: 700, fontSize: '0.88rem' }}>
                  <Clock size={15} />
                  <span>
                    {formatRemainingTime(secondsLeft)} {t('share.remaining')}
                  </span>
                </div>
              )}

              {loc?.isDemoFallback && (
                <div className="banner banner--amber" role="note" style={{ padding: '8px 10px', fontSize: '0.8rem' }}>
                  <MapPin size={15} />
                  <span>{t('share.demoLocationNote')}</span>
                </div>
              )}
            </section>

            <div className="map-wrapper" style={{ height: 340 }} aria-label="Shared live location map">
              <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
            </div>

            {loc && (
              <div className="card" style={{ gap: 10 }}>
                <div className="coords-box">
                  <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {formatCoords(loc)}
                </div>
                <div className="form-grid form-grid--2">
                  <a
                    href={getOsmUrl(loc)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--primary"
                    style={{ minHeight: 46, fontSize: '0.86rem' }}
                  >
                    <ExternalLink size={16} />
                    {t('share.openInMaps')}
                  </a>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    style={{ minHeight: 46, fontSize: '0.86rem' }}
                    onClick={onBack}
                  >
                    <ArrowLeft size={16} />
                    {t('share.backBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
