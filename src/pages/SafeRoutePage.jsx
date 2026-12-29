import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  Footprints,
  Moon,
  Navigation,
  Route,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { listDangerZones, subscribeDangerZones } from '../services/db';
import { DEMO_MAP_CENTER, getRiskLevel, getZoneRiskValue } from '../services/dangerZonesData';
import { isNightHourIst } from '../services/riskEngine';
import {
  fetchNearbyBusStops,
  findSafeAndShortestRoutes,
  formatDistance,
  formatMinutes,
  PRESET_DESTINATIONS,
  searchPlaceNominatim,
} from '../services/routingService';

const MODE_OPTIONS = [
  { id: 'walking', labelKey: 'route.modeWalking', etaKey: 'route.etaWalking', Icon: Footprints },
  { id: 'bicycle', labelKey: 'route.modeBicycle', etaKey: 'route.etaBicycle', Icon: Bike },
  { id: 'car', labelKey: 'route.modeCar', etaKey: 'route.etaCar', Icon: Car },
  { id: 'bus', labelKey: 'route.modeBus', etaKey: 'route.etaBus', Icon: Bus },
];

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createBusStopIcon(isSelected) {
  const bg = isSelected ? '#e11d48' : '#4c1d95';
  return L.divIcon({
    className: 'nearby-marker-wrap',
    html: `<div style="width:26px;height:26px;border-radius:999px;background:${bg};color:#fff;border:2.5px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;">B</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
  });
}

export default function SafeRoutePage({ activeLocation }) {
  const { t } = useLanguage();
  const [zones, setZones] = useState([]);
  const [timeMode, setTimeMode] = useState(() => (isNightHourIst() ? 'night' : 'day'));
  const [travelMode, setTravelMode] = useState('walking'); // 'walking' | 'bicycle' | 'car' | 'bus'
  const [queryText, setQueryText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [destination, setDestination] = useState(PRESET_DESTINATIONS[0]);
  const [busStops, setBusStops] = useState([]);
  const [busStopsLoading, setBusStopsLoading] = useState(false);
  const [busSampleFallback, setBusSampleFallback] = useState(false);
  const [selectedStop, setSelectedStop] = useState(null);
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

  // Load nearest bus stops when Bus / Transit mode is selected
  useEffect(() => {
    if (travelMode !== 'bus') return undefined;
    let mounted = true;
    setBusStopsLoading(true);
    fetchNearbyBusStops(start, 1800)
      .then((res) => {
        if (!mounted) return;
        setBusStops(res.stops);
        setBusSampleFallback(res.isSampleFallback);
        setSelectedStop((prev) => {
          if (prev && res.stops.some((s) => s.id === prev.id)) return prev;
          return res.stops[0] || null;
        });
      })
      .finally(() => {
        if (mounted) setBusStopsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [travelMode, start.lat, start.lng]);

  const computeRoutes = useCallback(
    async (dest, modeTime, modeTravel) => {
      if (!dest) return;
      setLoadingRoute(true);
      try {
        const res = await findSafeAndShortestRoutes({
          start,
          end: dest,
          zones,
          timeMode: modeTime,
          travelMode: modeTravel,
        });
        setRouteResult(res);
      } finally {
        setLoadingRoute(false);
      }
    },
    [start, zones]
  );

  // Re-score/update only if user changes day/night AFTER a route has already been calculated
  useEffect(() => {
    if (!routeResult) return;
    const activeTarget = routeResult.travelMode === 'bus' ? selectedStop : destination;
    if (activeTarget) {
      computeRoutes(activeTarget, timeMode, routeResult.travelMode);
    }
  }, [timeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectMode = (nextMode) => {
    setTravelMode(nextMode);
    // Clear previous mode's route so user clearly confirms the mode & taps Find Route
    setRouteResult(null);
  };

  const handleFindRoute = () => {
    const target = travelMode === 'bus' ? selectedStop : destination;
    if (!target) return;
    computeRoutes(target, timeMode, travelMode);
  };

  const handleSelectBusStop = (stop) => {
    setSelectedStop(stop);
    computeRoutes(stop, timeMode, 'bus');
  };

  // Draw danger zones, bus stops, shortest route, and safest route on map
  const activeTarget = travelMode === 'bus' ? selectedStop : destination;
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

    if (travelMode === 'bus' && busStops.length > 0) {
      busStops.forEach((stop) => {
        const isSel = selectedStop?.id === stop.id;
        boundsPts.push([stop.lat, stop.lng]);
        L.marker([stop.lat, stop.lng], { icon: createBusStopIcon(isSel) })
          .bindPopup(
            `<strong>${escapeHtml(stop.label)}</strong><br/>${formatDistance(stop.distanceMeters)}`
          )
          .addTo(group);
      });
    } else if (activeTarget) {
      boundsPts.push([activeTarget.lat, activeTarget.lng]);
    }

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
        .bindPopup('Safest Route')
        .addTo(group);
    }

    L.circleMarker([start.lat, start.lng], {
      radius: 8,
      color: '#fff',
      weight: 3,
      fillColor: '#6d28d9',
      fillOpacity: 1,
    })
      .bindPopup('Your Location')
      .addTo(group);

    if (activeTarget && travelMode !== 'bus') {
      L.circleMarker([activeTarget.lat, activeTarget.lng], {
        radius: 9,
        color: '#fff',
        weight: 3,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindPopup(`Destination: ${escapeHtml(activeTarget.label)}`)
        .addTo(group);
    }

    if (boundsPts.length >= 2) {
      map.fitBounds(boundsPts, { padding: [28, 28], maxZoom: 15 });
    }
  }, [zones, routeResult, timeMode, start.lat, start.lng, activeTarget, travelMode, busStops, selectedStop]);

  const handleSearch = async (e) => {
    e.preventDefault();
    const res = await searchPlaceNominatim(queryText);
    setSearchResults(res);
  };

  const activeModeObj = MODE_OPTIONS.find((m) => m.id === (routeResult?.travelMode || travelMode)) || MODE_OPTIONS[0];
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

      {/* Step 1: Travel Mode Selector + Destination / Bus Stops */}
      <div className="card" style={{ gap: 12 }}>
        <div style={{ fontWeight: 750, fontSize: '0.92rem' }}>{t('route.selectModeLabel')}</div>
        <div className="mode-grid" role="radiogroup" aria-label={t('route.selectModeLabel')}>
          {MODE_OPTIONS.map(({ id, labelKey, Icon }) => {
            const active = travelMode === id;
            return (
              <button
                key={id}
                id={`route-mode-${id}`}
                type="button"
                role="radio"
                aria-checked={active}
                className={`mode-btn ${active ? 'mode-btn--active' : ''}`}
                onClick={() => handleSelectMode(id)}
              >
                <Icon size={20} />
                <span>{t(labelKey)}</span>
              </button>
            );
          })}
        </div>

        {travelMode === 'bus' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="row row--between">
              <strong style={{ fontSize: '0.88rem' }}>{t('route.nearestBusStops')}</strong>
              {busSampleFallback && <span className="tag tag--demo">{t('app.demoBadge')}</span>}
            </div>
            {busSampleFallback && (
              <div className="banner banner--amber" role="note" style={{ padding: '8px 10px', fontSize: '0.8rem' }}>
                <AlertTriangle size={15} />
                <span>{t('route.busSampleNotice')}</span>
              </div>
            )}
            {busStopsLoading ? (
              <div className="row" style={{ gap: 8, padding: '8px 2px' }}>
                <div className="spinner" style={{ width: 18, height: 18 }} />
                <span className="micro">{t('route.busStopsLoading')}</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {busStops.slice(0, 5).map((stop) => {
                  const isSel = selectedStop?.id === stop.id;
                  return (
                    <button
                      key={stop.id}
                      id={`bus-stop-${stop.id}`}
                      type="button"
                      className={`bus-stop-btn ${isSel ? 'bus-stop-btn--active' : ''}`}
                      onClick={() => handleSelectBusStop(stop)}
                    >
                      <div className="row" style={{ gap: 8, minWidth: 0, flex: 1 }}>
                        <Bus size={16} color={isSel ? 'var(--coral-600)' : 'var(--plum-700)'} style={{ flexShrink: 0 }} />
                        <span style={{ fontWeight: 650, fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {stop.label}
                        </span>
                      </div>
                      <span className="tag" style={{ flexShrink: 0 }}>
                        {formatDistance(stop.distanceMeters)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="micro">{t('route.busRouteHint')}</p>
          </div>
        ) : (
          <>
            <form onSubmit={handleSearch} className="row" style={{ gap: 8 }}>
              <input
                id="route-search-input"
                className="input"
                type="text"
                placeholder={t('route.searchPlaceholder')}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
              <button type="submit" className="btn btn--secondary" style={{ minHeight: 48, padding: '0 14px' }}>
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
          </>
        )}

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

        <button
          id="route-find-btn"
          type="button"
          className="btn btn--sos btn--full"
          style={{ minHeight: 50 }}
          disabled={loadingRoute || (travelMode === 'bus' && !selectedStop)}
          onClick={handleFindRoute}
        >
          <Route size={17} />
          {loadingRoute
            ? t('route.calculating')
            : travelMode === 'bus'
              ? t('route.findBusRouteBtn')
              : `${t('route.findRouteBtn')} (${t(MODE_OPTIONS.find((m) => m.id === travelMode)?.labelKey || 'route.modeWalking')})`}
        </button>
      </div>

      {routeResult?.allSimulated && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={17} />
          <span>{t('route.simulatedNotice')}</span>
        </div>
      )}

      {/* Route Comparison Map */}
      <div className="map-wrapper" style={{ height: 310 }}>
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
        {travelMode === 'bus' && (
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#4c1d95' }} />
            {t('route.busLegend')}
          </span>
        )}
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
        <>
          <div className="row row--between" style={{ padding: '0 2px' }}>
            <span className="channel-pill channel-pill--admin">
              <activeModeObj.Icon size={13} />
              {t(activeModeObj.labelKey)}
            </span>
            {activeTarget && (
              <span className="micro" style={{ fontWeight: 600 }}>
                {activeTarget.label}
              </span>
            )}
          </div>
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
                <span className="kv-key">{t(activeModeObj.etaKey)}</span>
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
                <span className="kv-key">{t(activeModeObj.etaKey)}</span>
                <span className="kv-val">{formatMinutes(routeResult.shortest.durationSeconds)}</span>
              </div>
              <span className="tag tag--demo">
                {routeResult.shortest.highRiskHits} {t('route.zonesNear')}
              </span>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
