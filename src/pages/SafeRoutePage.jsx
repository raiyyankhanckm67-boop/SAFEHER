import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, Moon, Navigation, Route, Search, ShieldCheck, Sun } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { listDangerZones, subscribeDangerZones } from '../services/db';
import { DEMO_MAP_CENTER, getRiskLevel, getZoneRiskValue } from '../services/dangerZonesData';
import { isNightHourIst } from '../services/riskEngine';
import {
  findSafeAndShortestRoutes,
  formatDistance,
  formatMinutes,
  PRESET_DESTINATIONS,
  searchPlaceNominatim,
} from '../services/routingService';

export default function SafeRoutePage({ activeLocation }) {
  const { t } = useLanguage();
  const [zones, setZones] = useState([]);
  const [timeMode, setTimeMode] = useState(() => (isNightHourIst() ? 'night' : 'day'));
  const [queryText, setQueryText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [destination, setDestination] = useState(PRESET_DESTINATIONS[0]);
  const [routeResult, setRouteResult] = useState(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

  const start = activeLocation || DEMO_MAP_CENTER;
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    const reload = () => listDangerZones({ forceTimeMode: timeMode }).then(setZones);
    reload();
    return subscribeDangerZones(reload);
  }, [timeMode]);

  // Init Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;
    const map = L.map(mapContainerRef.current, {
      center: [start.lat, start.lng],
      zoom: 12,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute safest vs shortest route whenever destination, zones, or day/night changes
  const computeRoutes = async (dest = destination, mode = timeMode) => {
    if (!dest) return;
    setLoadingRoute(true);
    try {
      const res = await findSafeAndShortestRoutes({ start, end: dest, zones, timeMode: mode });
      setRouteResult(res);
    } finally {
      setLoadingRoute(false);
    }
  };

  useEffect(() => {
    if (destination) {
      computeRoutes(destination, timeMode);
    }
  }, [zones, destination?.lat, destination?.lng, timeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Draw danger zones, shortest route, and safest route on map
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();

    zones.forEach((z) => {
      const score = getZoneRiskValue(z, timeMode);
      const level = getRiskLevel(score);
      const color = level === 'high' ? '#e11d48' : level === 'medium' ? '#f59e0b' : '#14b8a6';
      L.circle([z.lat, z.lng], {
        radius: z.radiusMeters || 360,
        color,
        weight: 1,
        fillColor: color,
        fillOpacity: timeMode === 'night' ? 0.2 : 0.12,
      }).addTo(group);
    });

    const boundsPts = [[start.lat, start.lng]];
    if (destination) boundsPts.push([destination.lat, destination.lng]);

    if (routeResult?.shortest?.coords?.length) {
      L.polyline(routeResult.shortest.coords, {
        color: '#f59e0b',
        weight: 4,
        dashArray: '8 8',
        opacity: 0.9,
      })
        .bindPopup('Shortest Route')
        .addTo(group);
      boundsPts.push(...routeResult.shortest.coords.slice(0, 10));
    }

    if (routeResult?.safest?.coords?.length) {
      L.polyline(routeResult.safest.coords, {
        color: '#10b981',
        weight: 6,
        opacity: 0.95,
      })
        .bindPopup('Safest Route (recommended)')
        .addTo(group);
    }

    // Start & destination markers
    L.circleMarker([start.lat, start.lng], {
      radius: 8,
      color: '#fff',
      weight: 3,
      fillColor: '#6d28d9',
      fillOpacity: 1,
    })
      .bindPopup('Start (Your Location)')
      .addTo(group);

    if (destination) {
      L.circleMarker([destination.lat, destination.lng], {
        radius: 9,
        color: '#fff',
        weight: 3,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindPopup(`Destination: ${destination.label}`)
        .addTo(group);
    }

    if (boundsPts.length >= 2) {
      map.fitBounds(boundsPts, { padding: [28, 28], maxZoom: 14 });
    }
  }, [zones, routeResult, timeMode, start.lat, start.lng, destination]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const res = await searchPlaceNominatim(queryText);
    setSearchResults(res);
  };

  const riskDelta =
    routeResult?.shortest && routeResult?.safest
      ? Math.max(0, routeResult.shortest.riskScore - routeResult.safest.riskScore)
      : 0;

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge">
            <Route size={20} />
          </span>
          <div>
            <h1>{t('route.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('route.subtitle')}</p>
          </div>
        </div>
        {routeResult?.allSimulated && (
          <span className="tag tag--demo">{t('route.demoRouteBadge')}</span>
        )}
      </div>

      {/* Destination Search & Presets */}
      <div className="card" style={{ gap: 10 }}>
        <form onSubmit={handleSearch} className="row" style={{ gap: 8 }}>
          <input
            id="route-search-input"
            className="input"
            type="text"
            placeholder={t('route.searchPlaceholder')}
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
          />
          <button type="submit" className="btn btn--primary" style={{ minHeight: 48, padding: '0 14px' }}>
            <Search size={17} />
          </button>
        </form>

        {searchResults.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {searchResults.map((place) => (
              <button
                key={place.id}
                type="button"
                className="btn btn--secondary"
                style={{ justifyContent: 'flex-start', minHeight: 40, fontSize: '0.84rem' }}
                onClick={() => {
                  setDestination(place);
                  setSearchResults([]);
                  setQueryText(place.label);
                }}
              >
                <Navigation size={14} />
                {place.label}
              </button>
            ))}
          </div>
        )}

        <div className="row row--wrap" style={{ gap: 6 }}>
          {PRESET_DESTINATIONS.map((preset) => (
            <button
              key={preset.id}
              id={`route-preset-${preset.id}`}
              type="button"
              className={`channel-pill ${destination?.id === preset.id ? 'channel-pill--admin' : ''}`}
              style={{ cursor: 'pointer', minHeight: 32 }}
              onClick={() => setDestination(preset)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="segmented">
          <button
            type="button"
            className={`segmented__btn ${timeMode === 'day' ? 'segmented__btn--active' : ''}`}
            onClick={() => setTimeMode('day')}
          >
            <Sun size={15} /> {t('map.dayMode')}
          </button>
          <button
            type="button"
            className={`segmented__btn segmented__btn--night ${timeMode === 'night' ? 'segmented__btn--active' : ''}`}
            onClick={() => setTimeMode('night')}
          >
            <Moon size={15} /> {t('map.nightMode')}
          </button>
        </div>
      </div>

      {routeResult?.allSimulated && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={17} />
          <span>{t('route.simulatedNotice')}</span>
        </div>
      )}

      {/* Route Comparison Map */}
      <div className="map-wrapper" style={{ height: 320 }}>
        <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />
      </div>

      <div className="map-legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#10b981' }} />
          {t('route.safestLegend')}
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#f59e0b' }} />
          {t('route.shortestLegend')}
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#e11d48' }} />
          {t('map.legendHigh')}
        </span>
      </div>

      {/* Comparison Cards */}
      {loadingRoute ? (
        <div className="card empty-state" style={{ padding: 20 }}>
          <div className="spinner" />
          <p className="muted">{t('route.calculating')}</p>
        </div>
      ) : routeResult ? (
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <section className="card" style={{ borderColor: 'var(--safe-border)', background: 'var(--safe-soft)', padding: 13 }}>
            <div className="row" style={{ gap: 5, color: 'var(--safe-strong)', minHeight: 24 }}>
              <ShieldCheck size={16} style={{ flexShrink: 0 }} />
              <strong style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{t('route.safestLabel')}</strong>
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--safe-strong)' }}>
              {routeResult.safest.riskScore}/100
            </div>
            <div className="micro">{t('route.riskScore')}</div>
            <div className="kv-row" style={{ padding: '4px 0', fontSize: '0.8rem' }}>
              <span className="kv-key">{t('route.distance')}</span>
              <span className="kv-val">{formatDistance(routeResult.safest.distanceMeters)}</span>
            </div>
            <div className="kv-row" style={{ padding: '4px 0', fontSize: '0.8rem' }}>
              <span className="kv-key">{t('route.eta')}</span>
              <span className="kv-val">{formatMinutes(routeResult.safest.durationSeconds)}</span>
            </div>
            {riskDelta > 0 && (
              <span className="tag tag--safe">-{riskDelta} pts {t('route.safer')}</span>
            )}
          </section>

          <section className="card" style={{ padding: 13 }}>
            <div className="row" style={{ gap: 5, color: 'var(--amber)', minHeight: 24 }}>
              <Navigation size={15} style={{ flexShrink: 0 }} />
              <strong style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>{t('route.shortestLabel')}</strong>
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 800 }}>
              {routeResult.shortest.riskScore}/100
            </div>
            <div className="micro">{t('route.riskScore')}</div>
            <div className="kv-row" style={{ padding: '4px 0', fontSize: '0.8rem' }}>
              <span className="kv-key">{t('route.distance')}</span>
              <span className="kv-val">{formatDistance(routeResult.shortest.distanceMeters)}</span>
            </div>
            <div className="kv-row" style={{ padding: '4px 0', fontSize: '0.8rem' }}>
              <span className="kv-key">{t('route.eta')}</span>
              <span className="kv-val">{formatMinutes(routeResult.shortest.durationSeconds)}</span>
            </div>
            <span className="tag tag--demo">
              {routeResult.shortest.highRiskHits} {t('route.zonesNear')}
            </span>
          </section>
        </div>
      ) : null}
    </div>
  );
}
