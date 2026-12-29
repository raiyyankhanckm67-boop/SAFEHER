import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Download,
  Flag,
  Globe,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  Mic,
  Moon,
  Route,
  Settings,
  Smartphone,
  Sun,
  User,
  Volume2,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { getAlertChannelStatus, requestFcmToken } from '../services/alertService';
import {
  DEFAULT_VOICE_KEYWORDS,
  detectVoiceGender,
  getSampleTextForVoiceLang,
  getSavedVoiceOverride,
  isNaturalVoice,
  isSpeechSynthesisSupported,
  resolveVoiceSelection,
  setSavedVoiceOverride,
  speakText,
  subscribeVoicesChanged,
  VOICE_LANGUAGES,
} from '../services/voiceService';

export default function SettingsPage({ install, onNavigate, onSignOut }) {
  const { t, languages } = useLanguage();
  const { saveProfile } = useAuth();
  const {
    language,
    theme,
    shareMedicalInSos,
    voiceSettings,
    changeAppLanguage,
    setTheme,
    setShareMedicalInSos,
    updateVoiceSettings,
  } = useSettings();
  const [availableVoices, setAvailableVoices] = useState([]);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [overrideUri, setOverrideUri] = useState(() =>
    getSavedVoiceOverride(voiceSettings.voiceLanguage, voiceSettings.voiceGender)
  );
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceTestNotice, setVoiceTestNotice] = useState('');
  const [showSaved, setShowSaved] = useState(false);
  const [fcmMessage, setFcmMessage] = useState('');
  const [fcmBusy, setFcmBusy] = useState(false);

  const channels = getAlertChannelStatus();

  useEffect(() => {
    if (!isSpeechSynthesisSupported()) {
      setVoicesLoaded(true);
      return undefined;
    }
    const unsub = subscribeVoicesChanged((voices) => {
      setAvailableVoices(voices);
      setVoicesLoaded(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    setOverrideUri(getSavedVoiceOverride(voiceSettings.voiceLanguage, voiceSettings.voiceGender));
    setVoiceTestNotice('');
  }, [voiceSettings.voiceLanguage, voiceSettings.voiceGender]);

  const voiceSelection = resolveVoiceSelection(
    voiceSettings.voiceLanguage,
    voiceSettings.voiceGender,
    availableVoices,
    overrideUri
  );
  const matchedVoice = voiceSelection.voice;
  const matchedVoiceName = matchedVoice
    ? `${matchedVoice.name} (${matchedVoice.lang})`
    : '';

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

  const handleEnablePush = async () => {
    setFcmBusy(true);
    setFcmMessage('');
    try {
      const res = await requestFcmToken();
      setFcmMessage(
        res.status === 'granted'
          ? t('settings.pushEnabled')
          : res.status === 'denied'
            ? t('settings.pushDenied')
            : t('settings.pushUnavailable')
      );
      if (res.token) {
        await saveProfile({ fcmToken: res.token });
      }
    } finally {
      setFcmBusy(false);
    }
  };

  const activeKeywords =
    DEFAULT_VOICE_KEYWORDS[voiceSettings.voiceLanguage] || DEFAULT_VOICE_KEYWORDS['en-IN'];

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge">
            <Settings size={20} />
          </span>
          <div>
            <h1>{t('settings.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('settings.subtitle')}</p>
          </div>
        </div>
      </div>

      {showSaved && <div className="toast-inline" role="status">{t('settings.saved')}</div>}

      {/* Quick shortcut to Profile & Medical */}
      <button
        type="button"
        className="card card--plum-soft"
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}
        onClick={() => onNavigate('profile')}
      >
        <div className="row" style={{ gap: 10 }}>
          <User size={20} color="var(--plum-600)" />
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 750 }}>{t('profile.title')}</div>
            <div className="micro">{t('settings.openProfileSub')}</div>
          </div>
        </div>
        <span className="tag">{t('nav.profile')}</span>
      </button>

      {/* Safety Tools — keeps Safe Route, Evidence Vault & Report accessible without crowding SOS page */}
      <section className="card" style={{ gap: 10 }}>
        <h2>{t('home.toolsHeading')}</h2>
        <p className="micro">{t('home.toolsDesc')}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            id="settings-open-route-btn"
            type="button"
            className="btn btn--secondary btn--full"
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => onNavigate('route')}
          >
            <Route size={17} />
            <span>{t('home.actionSafeRoute')}</span>
          </button>
          <button
            id="settings-open-evidence-btn"
            type="button"
            className="btn btn--secondary btn--full"
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => onNavigate('evidence')}
          >
            <Lock size={17} />
            <span>{t('evidence.tileTitle')}</span>
          </button>
          <button
            id="settings-open-report-btn"
            type="button"
            className="btn btn--secondary btn--full"
            style={{ justifyContent: 'flex-start', minHeight: 46 }}
            onClick={() => onNavigate('report')}
          >
            <Flag size={17} />
            <span>{t('home.actionReport')}</span>
          </button>
        </div>
      </section>

      {/* Appearance: Light / Dark Mode */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          {theme === 'dark' ? <Moon size={19} color="var(--plum-500)" /> : <Sun size={19} color="var(--amber)" />}
          <h2>{t('settings.appearanceHeading')}</h2>
        </div>
        <div className="segmented" role="group" aria-label={t('settings.appearanceHeading')}>
          <button
            id="theme-btn-light"
            type="button"
            className={`segmented__btn ${theme === 'light' ? 'segmented__btn--active' : ''}`}
            onClick={() => { setTheme('light'); flashSaved(); }}
          >
            <Sun size={15} />
            {t('settings.lightMode')}
          </button>
          <button
            id="theme-btn-dark"
            type="button"
            className={`segmented__btn segmented__btn--night ${theme === 'dark' ? 'segmented__btn--active' : ''}`}
            onClick={() => { setTheme('dark'); flashSaved(); }}
          >
            <Moon size={15} />
            {t('settings.darkMode')}
          </button>
        </div>
      </section>

      {/* Alert Notifications & Privacy */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Bell size={19} color="var(--coral-600)" />
          <h2>{t('settings.alertsHeading')}</h2>
        </div>
        <p className="muted">{t('settings.alertsDesc')}</p>

        <div className="alert-channel-row">
          <span className={`channel-pill ${channels.push.configured ? 'channel-pill--sent' : 'channel-pill--sim'}`}>
            <Bell size={12} /> {t('settings.channelPush')}: {channels.push.configured ? t('settings.ready') : t('alerts.simBadge')}
          </span>
          <span className={`channel-pill ${channels.whatsapp.configured ? 'channel-pill--sent' : 'channel-pill--sim'}`}>
            <MessageCircle size={12} /> WhatsApp: {channels.whatsapp.configured ? t('settings.ready') : t('alerts.simBadge')}
          </span>
          <span className={`channel-pill ${channels.sms.configured ? 'channel-pill--sent' : 'channel-pill--sim'}`}>
            <MessageSquare size={12} /> SMS: {channels.sms.configured ? t('settings.ready') : t('alerts.simBadge')}
          </span>
        </div>

        <button
          id="enable-fcm-btn"
          type="button"
          className="btn btn--secondary btn--full"
          disabled={fcmBusy}
          onClick={handleEnablePush}
        >
          <Bell size={16} />
          {fcmBusy ? '…' : t('settings.enablePushBtn')}
        </button>
        {fcmMessage && <div className="micro">{fcmMessage}</div>}

        <div className="divider" />

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{t('profile.shareMedToggle')}</div>
            <div className="micro">{t('profile.shareMedDesc')}</div>
          </div>
          <label className="switch" aria-label={t('profile.shareMedToggle')}>
            <input
              type="checkbox"
              checked={shareMedicalInSos}
              onChange={(e) => { setShareMedicalInSos(e.target.checked); flashSaved(); }}
            />
            <span className="switch-track" />
          </label>
        </div>
      </section>

      {/* App Language */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Globe size={19} />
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
          <Mic size={19} color="var(--coral-600)" />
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

        {voicesLoaded && voiceSelection.langVoices.length > 0 && (
          <div className="field">
            <label htmlFor="voice-device-select">{t('settings.voiceListLabel')}</label>
            <select
              id="voice-device-select"
              className="select"
              value={matchedVoice?.voiceURI || ''}
              onChange={(e) => {
                const uri = e.target.value;
                setOverrideUri(uri);
                setSavedVoiceOverride(voiceSettings.voiceLanguage, voiceSettings.voiceGender, uri);
                setVoiceTestNotice('');
                flashSaved();
              }}
            >
              {voiceSelection.langVoices.map((v) => {
                const g = detectVoiceGender(v);
                const gTag =
                  g === 'female'
                    ? ` · ${t('settings.genderFemale')}`
                    : g === 'male'
                      ? ` · ${t('settings.genderMale')}`
                      : '';
                const qTag = isNaturalVoice(v) ? ` · ${t('settings.voiceNaturalTag')}` : '';
                return (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang}){gTag}{qTag}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {voicesLoaded &&
          voiceSelection.reason === 'gender_unavailable' &&
          (voiceSettings.voiceGender === 'female' || voiceSettings.voiceGender === 'male') && (
            <div id="voice-gender-warning" className="banner banner--amber" role="note">
              <AlertTriangle size={17} />
              <span>
                {voiceSettings.voiceGender === 'female'
                  ? t('settings.voiceGenderUnavailableFemale')
                  : t('settings.voiceGenderUnavailableMale')}
              </span>
            </div>
          )}

        <div className="card card--subtle" style={{ padding: '10px 12px', gap: 4 }}>
          <div className="micro">
            <strong>{t('settings.voiceMatchedLabel')}:</strong>{' '}
            {!voicesLoaded
              ? t('settings.voiceLoading')
              : !isSpeechSynthesisSupported()
                ? t('settings.voiceUnsupported')
                : matchedVoiceName || t('settings.voiceNoneFound')}
            {matchedVoice && isNaturalVoice(matchedVoice) && (
              <span className="tag tag--safe" style={{ marginLeft: 6, fontSize: '0.68rem', padding: '1px 6px' }}>
                {t('settings.voiceNaturalTag')}
              </span>
            )}
          </div>
          <div className="micro">{t('settings.voiceFallbackNote')}</div>
        </div>

        {voiceTestNotice && (
          <div className="toast-inline" role="status">{voiceTestNotice}</div>
        )}

        <button
          id="test-voice-btn"
          type="button"
          className="btn btn--primary btn--full"
          disabled={voicePlaying || !isSpeechSynthesisSupported()}
          onClick={async () => {
            setVoicePlaying(true);
            setVoiceTestNotice('');
            const res = await speakText(getSampleTextForVoiceLang(voiceSettings.voiceLanguage), {
              ...voiceSettings,
              preferredVoiceURI: overrideUri,
            });
            setAvailableVoices((prev) => (prev.length ? prev : res.langVoices || prev));
            setVoicesLoaded(true);
            if (!res.spoken) {
              setVoiceTestNotice(
                !isSpeechSynthesisSupported()
                  ? t('settings.voiceUnsupported')
                  : t('settings.voiceNoneFound')
              );
            } else if (res.fallbackUsed && voiceSettings.voiceGender === 'female') {
              setVoiceTestNotice(t('settings.voiceGenderUnavailableFemale'));
            } else if (res.fallbackUsed && voiceSettings.voiceGender === 'male') {
              setVoiceTestNotice(t('settings.voiceGenderUnavailableMale'));
            } else if (res.voice) {
              setVoiceTestNotice(`${t('settings.voicePlaying')} ${res.voice.name}`);
            }
            setTimeout(() => setVoicePlaying(false), 1200);
          }}
        >
          <Volume2 size={17} />
          {voicePlaying ? t('settings.voicePlaying') : t('settings.testVoice')}
        </button>

        <div className="divider" />

        <div className="toggle-row">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{t('settings.voiceSosToggle')}</div>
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
          <div className="micro" style={{ fontWeight: 700, marginBottom: 6 }}>
            {t('settings.keywordsLabel')}
          </div>
          <div className="row row--wrap" style={{ gap: 6 }}>
            {activeKeywords.map((kw) => (
              <span key={kw} className="tag">“{kw}”</span>
            ))}
          </div>
        </div>
      </section>

      {/* Install App */}
      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <Smartphone size={19} color="var(--safe-strong)" />
          <h2>{t('settings.pwaHeading')}</h2>
        </div>
        <p className="muted">
          {install.isInstalled
            ? t('settings.pwaInstalled')
            : install.isIos
              ? t('install.iosHint')
              : t('settings.pwaReady')}
        </p>
        {install.canPrompt && (
          <button type="button" className="btn btn--primary btn--full" onClick={install.promptInstall}>
            <Download size={17} />
            {t('settings.pwaInstallBtn')}
          </button>
        )}
      </section>

      {/* Account */}
      <section className="card">
        <h2>{t('settings.accountHeading')}</h2>
        <button id="sign-out-btn" type="button" className="btn btn--danger-outline btn--full" onClick={onSignOut}>
          <LogOut size={17} />
          {t('auth.signOut')}
        </button>
      </section>
    </div>
  );
}
