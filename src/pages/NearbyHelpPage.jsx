import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Hospital,
  MapPin,
  PhoneCall,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { DEMO_MAP_CENTER } from '../services/dangerZonesData';
import { getCurrentLocation, getOsmUrl } from '../services/locationService';
import { fetchNearbyHelp, formatDistanceLabel } from '../services/nearbyHelpService';

function createBadgeIcon(type) {
  const isPolice = type === 'police';
  const bg = isPolice ? '#4c1d95' : '#e11d48';
  const glyph = isPolice ? 'P' : '+';
  return L.divIcon({
    className: 'nearby-marker-wrap',
    html: `<div style="width:28px;height:28px;border-radius:999px;background:${bg};color:#fff;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isPolice ? '13px' : '17px'};line-height:1;">${glyph}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

export default function NearbyHelpPage({ activeLocation }) {
  const { t } = useLanguage();
  const [userLocation, setUserLocation] = useState(activeLocation || DEMO_MAP_CENTER);
  const [places, setPlaces] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'police' | 'hospital'
  const [loading, setLoading] = useState(true);
  const [isSampleFallback, setIsSampleFallback] = useState(false);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);

  const loadNearby = useCallback(async (overrideLoc = null) => {
    setLoading(true);
    const loc = overrideLoc || (await getCurrentLocation(6000));
    setUserLocation(loc);
    const res = await fetchNearbyHelp(loc, 5000);
    setPlaces(res.places);
    setIsSampleFallback(res.isSampleFallback);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadNearby(activeLocation || null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Init Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: [userLocation.lat, userLocation.lng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredPlaces = places.filter((p) => (filter === 'all' ? true : p.type === filter));
  const policeCount = places.filter((p) => p.type === 'police').length;
  const hospitalCount = places.filter((p) => p.type === 'hospital').length;

  // Render markers and fit bounds whenever location, results, or filter change
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer || !userLocation) return;

    layer.clearLayers();
    const bounds = [[userLocation.lat, userLocation.lng]];

    L.circleMarker([userLocation.lat, userLocation.lng], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#1d4ed8',
      fillOpacity: 1,
    })
      .bindPopup(
        `<strong>${userLocation.isDemoFallback ? t('nearby.demoCenter') : t('map.legendYou')}</strong>`
      )
      .addTo(layer);

    filteredPlaces.forEach((place) => {
      bounds.push([place.lat, place.lng]);
      const distText = formatDistanceLabel(place.distanceMeters);
      const telHref = `tel:${String(place.phone || '').replace(/[^\d+]/g, '')}`;
      const typeLabel = place.type === 'police' ? t('nearby.police') : t('nearby.hospital');

      const safeName = String(place.name || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const safePhone = String(place.phone || '').replace(/[^\d+\s-]/g, '');

      L.marker([place.lat, place.lng], { icon: createBadgeIcon(place.type) })
        .bindPopup(
          `<div style="min-width:175px;font-family:Inter,sans-serif;">` +
            `<div style="font-size:10px;font-weight:700;color:${place.type === 'police' ? '#4c1d95' : '#e11d48'};text-transform:uppercase;margin-bottom:2px;">${typeLabel} · ${distText}</div>` +
            `<div style="font-weight:700;margin-bottom:6px;">${safeName}</div>` +
            `<a href="${telHref}" style="display:inline-block;padding:5px 10px;border-radius:8px;background:#4c1d95;color:#fff;font-size:12px;font-weight:700;text-decoration:none;">Call ${safePhone}</a>` +
            `</div>`
        )
        .addTo(layer);
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    } else {
      map.setView([userLocation.lat, userLocation.lng], 13);
    }
  }, [userLocation, filteredPlaces, t]);

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge screen-icon-badge--coral">
            <Shield size={20} />
          </span>
          <div>
            <h1>{t('nearby.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('nearby.subtitle')}</p>
          </div>
        </div>
        <button
          id="nearby-refresh-btn"
          type="button"
          className="icon-btn"
          aria-label={t('nearby.refresh')}
          disabled={loading}
          onClick={() => loadNearby(null)}
        >
          <RefreshCw size={17} />
        </button>
      </div>

      {/* Quick emergency numbers bar */}
      <div className="nearby-helpline-strip">
        <a href="tel:112" className="btn btn--sos" style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 8px', minWidth: 0 }}>
          <PhoneCall size={14} /> 112
        </a>
        <a href="tel:100" className="btn btn--primary" style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 8px', minWidth: 0 }}>
          <Shield size={14} /> 100
        </a>
        <a href="tel:108" className="btn btn--secondary" style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 8px', minWidth: 0 }}>
          <Hospital size={14} /> 108
        </a>
      </div>

      {(isSampleFallback || userLocation?.isDemoFallback) && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={18} />
          <span>
            {isSampleFallback ? t('nearby.sampleFallbackNotice') : t('map.usingDemoLocation')}
          </span>
        </div>
      )}

      {/* Filter Segmented Control */}
      <div className="segmented" role="tablist" aria-label="Filter nearby places">
        <button
          id="nearby-filter-all"
          type="button"
          className={`segmented__btn ${filter === 'all' ? 'segmented__btn--active' : ''}`}
          onClick={() => setFilter('all')}
        >
          {t('nearby.filterAll')} ({places.length})
        </button>
        <button
          id="nearby-filter-police"
          type="button"
          className={`segmented__btn ${filter === 'police' ? 'segmented__btn--active' : ''}`}
          onClick={() => setFilter('police')}
        >
          <Shield size={14} /> {t('nearby.police')} ({policeCount})
        </button>
        <button
          id="nearby-filter-hospital"
          type="button"
          className={`segmented__btn ${filter === 'hospital' ? 'segmented__btn--active' : ''}`}
          onClick={() => setFilter('hospital')}
        >
          <Hospital size={14} /> {t('nearby.hospital')} ({hospitalCount})
        </button>
      </div>

      <div className="map-wrapper" style={{ height: 300 }} aria-label="Nearby police stations and hospitals map">
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      </div>

      <div className="row row--between" style={{ padding: '0 2px' }}>
        <div className="map-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#4c1d95' }} />
            {t('nearby.police')}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#e11d48' }} />
            {t('nearby.hospital')}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#1d4ed8' }} />
            {t('map.legendYou')}
          </span>
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          style={{ minHeight: 34, padding: '0 8px', fontSize: '0.78rem' }}
          disabled={loading}
          onClick={() => loadNearby(null)}
        >
          <Crosshair size={14} /> {t('map.locateMe')}
        </button>
      </div>

      {loading ? (
        <div className="card empty-state">
          <div className="spinner" />
          <p className="muted">{t('nearby.searching')}</p>
        </div>
      ) : filteredPlaces.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-illustration">
            <MapPin size={26} />
          </div>
          <h3>{t('nearby.emptyTitle')}</h3>
          <p className="muted" style={{ maxWidth: 280 }}>{t('nearby.emptyDesc')}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredPlaces.map((place) => {
            const isPolice = place.type === 'police';
            const telHref = `tel:${String(place.phone || '').replace(/[^\d+]/g, '')}`;
            return (
              <article key={place.id} className="card" style={{ gap: 10, padding: 14 }}>
                <div className="row row--between" style={{ alignItems: 'flex-start' }}>
                  <div className="row" style={{ gap: 10, alignItems: 'flex-start', minWidth: 0, flex: 1 }}>
                    <span
                      className={`quick-tile__icon ${isPolice ? 'quick-tile__icon--plum' : 'quick-tile__icon--coral'}`}
                      style={{ width: 38, height: 38, borderRadius: 12 }}
                    >
                      {isPolice ? <Shield size={18} /> : <Hospital size={18} />}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 750, fontSize: '0.94rem', lineHeight: 1.3 }}>
                        {place.name}
                      </div>
                      <div className="micro" style={{ marginTop: 2 }}>
                        {isPolice ? t('nearby.police') : t('nearby.hospital')}
                        {place.address ? ` · ${place.address}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="tag" style={{ flexShrink: 0 }}>
                    {formatDistanceLabel(place.distanceMeters)}
                  </span>
                </div>

                <div className="form-grid form-grid--2">
                  <a
                    href={telHref}
                    className={`btn ${isPolice ? 'btn--primary' : 'btn--sos'}`}
                    style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  >
                    <PhoneCall size={14} />
                    {place.isEmergencyFallbackPhone
                      ? `${t('nearby.callHelpline')} ${place.phone}`
                      : `${t('contacts.call')} ${place.phone}`}
                  </a>
                  <a
                    href={getOsmUrl(place)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--secondary"
                    style={{ minHeight: 42, fontSize: '0.82rem', padding: '0 10px', minWidth: 0 }}
                  >
                    <ExternalLink size={14} />
                    {t('nearby.directions')}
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
