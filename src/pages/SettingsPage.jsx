import { useEffect, useState } from 'react';
import { Download, Globe, LogOut, Mic, Smartphone, Volume2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { isFirebaseConfigured } from '../services/firebase';
import {
  DEFAULT_VOICE_KEYWORDS,
  getSampleTextForVoiceLang,
  pickVoice,
  speakText,
  VOICE_LANGUAGES,
} from '../services/voiceService';

export default function SettingsPage({ install, onSignOut }) {
  const { t, languages } = useLanguage();
  const { language, voiceSettings, changeAppLanguage, updateVoiceSettings } = useSettings();
  const [matchedVoiceName, setMatchedVoiceName] = useState('');
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    const updateMatch = () => {
      const picked = pickVoice(voiceSettings.voiceLanguage, voiceSettings.voiceGender);
      setMatchedVoiceName(picked ? `${picked.name} (${picked.lang})` : '');
    };
    updateMatch();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = updateMatch;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
      };
    }
    return undefined;
  }, [voiceSettings.voiceLanguage, voiceSettings.voiceGender]);

  const flashSaved = () => {
    setShowSaved(true);
    setTimeout(() => setShowSaved(false), 2000);
  };

  const handleAppLang = async (code) => {
    await changeAppLanguage(code);
    flashSaved();
  };

  const handleVoiceChange = async (partial) => {
    await updateVoiceSettings(partial);
    flashSaved();
  };

  const handleTestVoice = () => {
    speakText(getSampleTextForVoiceLang(voiceSettings.voiceLanguage), voiceSettings);
  };

  const activeKeywords =
    DEFAULT_VOICE_KEYWORDS[voiceSettings.voiceLanguage] || DEFAULT_VOICE_KEYWORDS['en-IN'];

  return (
    <div className="page-section">
      <div>
        <h1>{t('settings.title')}</h1>
        <p className="muted" style={{ marginTop: 2 }}>{t('settings.subtitle')}</p>
      </div>

      {showSaved && <div className="toast-inline" role="status">{t('settings.saved')}</div>}

      {/* App Language */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Globe size={19} color="#18181b" />
          <h2>{t('settings.languageHeading')}</h2>
        </div>
        <p className="muted">{t('settings.languageDesc')}</p>

        <div className="segmented" role="group" aria-label={t('settings.languageHeading')}>
          {languages.map((lang) => (
            <button
              key={lang.code}
              id={`lang-btn-${lang.code}`}
              type="button"
              className={`segmented__btn ${language === lang.code ? 'segmented__btn--active' : ''}`}
              onClick={() => handleAppLang(lang.code)}
            >
              {lang.nativeLabel}
            </button>
          ))}
        </div>
      </section>

      {/* Voice & Voice SOS Trigger */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Mic size={19} color="#b91c1c" />
          <h2>{t('settings.voiceHeading')}</h2>
        </div>
        <p className="muted">{t('settings.voiceDesc')}</p>

        <div className="field">
          <label htmlFor="voice-lang-select">{t('settings.voiceLangLabel')}</label>
          <select
            id="voice-lang-select"
            className="select"
            value={voiceSettings.voiceLanguage}
            onChange={(e) => handleVoiceChange({ voiceLanguage: e.target.value })}
          >
            {VOICE_LANGUAGES.map((vl) => (
              <option key={vl.code} value={vl.code}>
                {vl.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>{t('settings.voiceGenderLabel')}</label>
          <div className="segmented">
            {[
              { id: 'female', label: t('settings.genderFemale') },
              { id: 'male', label: t('settings.genderMale') },
              { id: 'any', label: t('settings.genderAny') },
            ].map((opt) => (
              <button
                key={opt.id}
                id={`voice-gender-${opt.id}`}
                type="button"
                className={`segmented__btn ${voiceSettings.voiceGender === opt.id ? 'segmented__btn--active' : ''}`}
                onClick={() => handleVoiceChange({ voiceGender: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="card card--subtle" style={{ padding: '10px 12px', gap: 4 }}>
          <div className="micro">
            <strong>{t('settings.voiceMatchedLabel')}:</strong>{' '}
            {matchedVoiceName || t('settings.voiceNoneFound')}
          </div>
          <div className="micro">{t('settings.voiceFallbackNote')}</div>
        </div>

        <button
          id="test-voice-btn"
          type="button"
          className="btn btn--secondary btn--full"
          onClick={handleTestVoice}
        >
          <Volume2 size={17} />
          {t('settings.testVoice')}
        </button>

        <div className="divider" />

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 650, fontSize: '0.95rem' }}>{t('settings.voiceSosToggle')}</div>
            <div className="micro">{t('settings.voiceSosDesc')}</div>
          </div>
          <label className="switch" aria-label={t('settings.voiceSosToggle')}>
            <input
              id="voice-sos-enabled-toggle"
              type="checkbox"
              checked={voiceSettings.voiceSosEnabled}
              onChange={(e) => handleVoiceChange({ voiceSosEnabled: e.target.checked })}
            />
            <span className="switch-track" />
          </label>
        </div>

        <div>
          <div className="micro" style={{ fontWeight: 650, marginBottom: 6 }}>
            {t('settings.keywordsLabel')}
          </div>
          <div className="row row--wrap" style={{ gap: 6 }}>
            {activeKeywords.map((kw) => (
              <span key={kw} className="tag">“{kw}”</span>
            ))}
          </div>
        </div>
      </section>

      {/* PWA Install */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Smartphone size={19} color="#0f766e" />
          <h2>{t('settings.pwaHeading')}</h2>
        </div>
        <p className="muted">
          {install.isInstalled
            ? t('settings.pwaInstalled')
            : install.canPrompt
              ? t('settings.pwaReady')
              : install.isIos
                ? t('install.iosHint')
                : t('settings.pwaReady')}
        </p>
        {install.canPrompt && (
          <button
            type="button"
            className="btn btn--primary btn--full"
            onClick={install.promptInstall}
          >
            <Download size={17} />
            {t('settings.pwaInstallBtn')}
          </button>
        )}
      </section>

      {/* Backend & Future Phases */}
      <section className="card">
        <h2>{t('settings.systemHeading')}</h2>
        <div className="kv-row">
          <span className="kv-key">{t('settings.backendMode')}</span>
          <span className="kv-val">
            {isFirebaseConfigured ? t('app.firebaseMode') : t('app.demoMode')}
          </span>
        </div>
        <div className="kv-row">
          <span className="kv-key">{t('settings.phaseScope')}</span>
          <span className="kv-val">{t('settings.phaseScopeValue')}</span>
        </div>
        <div className="card card--subtle" style={{ padding: 12, gap: 4 }}>
          <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{t('settings.futureTitle')}</div>
          <p className="micro">{t('settings.futureDesc')}</p>
        </div>
      </section>

      {/* Account */}
      <section className="card">
        <h2>{t('settings.accountHeading')}</h2>
        <button
          id="sign-out-btn"
          type="button"
          className="btn btn--danger-outline btn--full"
          onClick={onSignOut}
        >
          <LogOut size={17} />
          {t('auth.signOut')}
        </button>
      </section>
    </div>
  );
}
