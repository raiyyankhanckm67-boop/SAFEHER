import { Download, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function InstallPrompt({ install }) {
  const { t } = useLanguage();
  if (!install || install.isInstalled || install.dismissed) return null;
  if (!install.canPrompt && !install.isIos) return null;

  return (
    <div className="banner banner--info" role="region" aria-label="Install app">
      <Download size={18} />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t('install.title')}</div>
        <div style={{ fontSize: '0.8rem', marginTop: 2 }}>
          {install.canPrompt ? t('install.subtitle') : t('install.iosHint')}
        </div>
        {install.canPrompt && (
          <div className="row" style={{ marginTop: 8 }}>
            <button
              id="install-pwa-banner-btn"
              type="button"
              className="btn btn--primary"
              style={{ minHeight: 38, padding: '0 14px', fontSize: '0.85rem' }}
              onClick={install.promptInstall}
            >
              {t('install.cta')}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              style={{ minHeight: 38, padding: '0 10px', fontSize: '0.85rem' }}
              onClick={install.dismiss}
            >
              {t('install.dismiss')}
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss install banner"
        onClick={install.dismiss}
        style={{ padding: 4, color: 'inherit' }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
