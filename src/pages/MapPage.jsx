import { useEffect, useState } from 'react';
import { AlertTriangle, Crosshair, Flag, MapPin, Moon, Route, Shield, Sun } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { listDangerZones, subscribeDangerZones } from '../services/db';
import { getRiskLevel, getZoneRiskValue, DEMO_MAP_CENTER } from '../services/dangerZonesData';
import { getCurrentLocation } from '../services/locationService';
import { isNightHourIst } from '../services/riskEngine';
import DangerMap from '../components/DangerMap';
import DemoBadge from '../components/DemoBadge';

export default function MapPage({ activeLocation, onOpenNearby, onNavigate }) {
  const { t } = useLanguage();
  const [zones, setZones] = useState([]);
  const [timeMode, setTimeMode] = useState(() => (isNightHourIst() ? 'night' : 'day'));
  const [mapLocation, setMapLocation] = useState(activeLocation || DEMO_MAP_CENTER);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    let active = true;
    const reload = () => {
      listDangerZones({ forceTimeMode: timeMode }).then((data) => {
        if (active) setZones(data);
      });
    };
    reload();
    const unsub = subscribeDangerZones(reload);
    return () => {
      active = false;
      unsub();
    };
  }, [timeMode]);

  useEffect(() => {
    if (activeLocation) {
      setMapLocation(activeLocation);
    } else {
      getCurrentLocation().then((loc) => setMapLocation(loc));
    }
  }, [activeLocation]);

  const handleLocateMe = async () => {
    setLocating(true);
    const loc = await getCurrentLocation();
    setMapLocation(loc);
    setLocating(false);
  };

  const sortedZones = [...zones].sort(
    (a, b) => getZoneRiskValue(b, timeMode) - getZoneRiskValue(a, timeMode)
  );

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge">
            <MapPin size={20} />
          </span>
          <div>
            <h1>{t('map.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('map.subtitle')}</p>
          </div>
        </div>
        <DemoBadge />
      </div>

      <div className="banner banner--amber" role="note">
        <AlertTriangle size={18} />
        <span>{t('map.demoNotice')}</span>
      </div>

      {/* Day / Night Risk Toggle */}
      <div className="row row--wrap" style={{ gap: 8 }}>
        <div className="segmented" style={{ flex: '1 1 200px' }} role="group" aria-label="Time risk mode">
          <button
            id="map-day-toggle"
            type="button"
            className={`segmented__btn ${timeMode === 'day' ? 'segmented__btn--active' : ''}`}
            onClick={() => setTimeMode('day')}
          >
            <Sun size={15} />
            {t('map.dayMode')}
          </button>
          <button
            id="map-night-toggle"
            type="button"
            className={`segmented__btn segmented__btn--night ${timeMode === 'night' ? 'segmented__btn--active' : ''}`}
            onClick={() => setTimeMode('night')}
          >
            <Moon size={15} />
            {t('map.nightMode')}
          </button>
        </div>

        <button
          id="map-locate-btn"
          type="button"
          className="btn btn--secondary"
          style={{ minHeight: 50, padding: '0 14px', whiteSpace: 'nowrap', flexShrink: 0 }}
          onClick={handleLocateMe}
          disabled={locating}
          aria-label={t('map.locateMe')}
        >
          <Crosshair size={17} />
          <span>{locating ? t('map.locating') : t('map.locateMe')}</span>
        </button>
      </div>

      {onOpenNearby && (
        <button
          id="map-nearby-help-btn"
          type="button"
          className="btn btn--primary btn--full"
          style={{ minHeight: 46 }}
          onClick={onOpenNearby}
        >
          <Shield size={17} />
          <span>{t('nearby.title')} — {t('nearby.tileSub')}</span>
        </button>
      )}

      {onNavigate && (
        <div className="form-grid form-grid--2">
          <button
            id="map-safe-route-btn"
            type="button"
            className="btn btn--secondary"
            style={{ minHeight: 42, fontSize: '0.84rem', padding: '0 10px', minWidth: 0 }}
            onClick={() => onNavigate('route')}
          >
            <Route size={15} />
            {t('home.actionSafeRoute')}
          </button>
          <button
            id="map-report-btn"
            type="button"
            className="btn btn--secondary"
            style={{ minHeight: 42, fontSize: '0.84rem', padding: '0 10px', minWidth: 0 }}
            onClick={() => onNavigate('report')}
          >
            <Flag size={15} />
            {t('home.actionReport')}
          </button>
        </div>
      )}

      <DangerMap userLocation={mapLocation} zones={zones} timeMode={timeMode} />

      <div className="card card--subtle" style={{ gap: 8, padding: '12px 14px' }}>
        <div className="map-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#dc2626' }} />
            {t('map.legendHigh')}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#f59e0b' }} />
            {t('map.legendMedium')}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#22c55e' }} />
            {t('map.legendLow')}
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#1d4ed8' }} />
            {t('map.legendYou')}
          </span>
        </div>
        <p className="micro">
          {mapLocation?.isDemoFallback ? t('map.usingDemoLocation') : t('map.usingRealLocation')}
        </p>
      </div>

      {/* Zone risk breakdown */}
      <section className="card" style={{ gap: 6 }}>
        <div className="row row--between">
          <h2>{t('map.zoneListTitle')}</h2>
          <DemoBadge />
        </div>
        <div>
          {sortedZones.map((zone) => {
            const score = getZoneRiskValue(zone, timeMode);
            const level = getRiskLevel(score);
            const label =
              level === 'high'
                ? t('map.riskHigh')
                : level === 'medium'
                  ? t('map.riskMedium')
                  : t('map.riskLow');

            return (
              <div key={zone.id} className="zone-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650, fontSize: '0.92rem' }}>{zone.name}</div>
                  <div className="micro">{zone.area}</div>
                  {Array.isArray(zone.factors) && zone.factors.length > 0 && (
                    <div className="micro" style={{ marginTop: 2 }}>
                      {zone.factors.join(' · ')}
                    </div>
                  )}
                </div>
                <span className={`risk-pill risk-pill--${level}`}>
                  {label} · {Math.round(score * 100)}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
