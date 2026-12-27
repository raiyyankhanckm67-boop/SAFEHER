import { AlertTriangle, WifiOff } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { isFirebaseConfigured } from '../services/firebase';
import BottomNav from './BottomNav';
import InstallPrompt from './InstallPrompt';

export default function AppShell({ activeTab, onChangeTab, isOnline, sosActive, install, children }) {
  const { t } = useLanguage();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <img src="/icons/icon-192.png" alt="SafeHer" className="brand-mark" />
          <div>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-subtitle">{t('app.phase')} · {t('app.tagline')}</div>
          </div>
        </div>

        <div className="header-actions">
          {sosActive ? (
            <span className="status-chip status-chip--sos">
              <span className="live-dot" />
              {t('app.sosActiveChip')}
            </span>
          ) : !isOnline ? (
            <span className="status-chip status-chip--offline">
              <WifiOff size={13} />
              {t('app.offlineMode')}
            </span>
          ) : isFirebaseConfigured ? (
            <span className="status-chip status-chip--live">{t('app.firebaseMode')}</span>
          ) : (
            <span className="status-chip status-chip--demo">{t('app.demoMode')}</span>
          )}
        </div>
      </header>

      <main className="app-main">
        {!isOnline && (
          <div className="banner banner--sos" role="alert">
            <WifiOff size={18} />
            <span>{t('app.offlineBanner')}</span>
          </div>
        )}

        {!isFirebaseConfigured && (
          <div className="banner banner--amber" role="note">
            <AlertTriangle size={18} />
            <span>{t('app.demoBanner')}</span>
          </div>
        )}

        <InstallPrompt install={install} />

        {children}
      </main>

      <BottomNav activeTab={activeTab} onChangeTab={onChangeTab} />
    </div>
  );
}
