import { AlertTriangle, Moon, Sun, User, WifiOff } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { isFirebaseConfigured } from '../services/firebase';
import BottomNav from './BottomNav';
import InstallPrompt from './InstallPrompt';

export default function AppShell({ activeTab, onChangeTab, isOnline, sosActive, install, children }) {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useSettings();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <img src="/icons/icon-192.png" alt="SafeHer" className="brand-mark" />
          <div style={{ minWidth: 0 }}>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-subtitle">{t('app.phase')}</div>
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
              <WifiOff size={12} />
              {t('app.offlineMode')}
            </span>
          ) : isFirebaseConfigured ? (
            <span className="status-chip status-chip--live">{t('app.firebaseMode')}</span>
          ) : (
            <span className="status-chip status-chip--demo">{t('app.demoMode')}</span>
          )}

          <button
            id="theme-toggle-header-btn"
            type="button"
            className="header-icon-btn"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            id="nav-profile"
            type="button"
            className="header-icon-btn"
            aria-label={t('nav.profile')}
            style={activeTab === 'profile' ? { background: 'var(--grad-coral)', borderColor: 'transparent' } : undefined}
            onClick={() => onChangeTab('profile')}
          >
            <User size={17} />
          </button>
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
