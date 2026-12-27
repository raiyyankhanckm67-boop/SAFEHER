import { useState } from 'react';
import { AlertTriangle, Globe, Mail, Phone } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { isFirebaseConfigured } from '../services/firebase';
import { registerWithEmail, sendPhoneOtp, signInWithEmail } from '../services/authService';

export default function AuthPage() {
  const { t, language, setLanguage, languages } = useLanguage();
  const [authMode, setAuthMode] = useState('email'); // 'email' | 'phone'
  const [isRegister, setIsRegister] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [phone, setPhone] = useState('+91 ');
  const [otp, setOtp] = useState('');
  const [otpConfirmation, setOtpConfirmation] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (isRegister) {
        await registerWithEmail({ email, password, displayName });
      } else {
        await signInWithEmail({ email, password });
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const confirmation = await sendPhoneOtp(phone, 'recaptcha-container');
      setOtpConfirmation(confirmation);
    } catch (err) {
      setError(err?.message || 'Failed to send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!otpConfirmation) return;
    setError('');
    setSubmitting(true);
    try {
      await otpConfirmation.confirm(otp);
    } catch (err) {
      setError(err?.message || 'Invalid verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-screen">
      {/* Subtle language switcher — defaults to English, never forces Hindi */}
      <div className="row row--between">
        <span className={isFirebaseConfigured ? 'tag tag--safe' : 'tag tag--demo'}>
          {isFirebaseConfigured ? t('app.firebaseMode') : t('app.demoMode')}
        </span>
        <div className="row" style={{ gap: 6 }}>
          <Globe size={16} color="#57534e" />
          <select
            id="auth-language-select"
            aria-label={t('auth.languageLabel')}
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="select"
            style={{ minHeight: 38, padding: '4px 10px', width: 'auto', fontSize: '0.85rem' }}
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeLabel}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="auth-hero">
        <img src="/icons/icon-192.png" alt="SafeHer logo" />
        <h1>{t('app.name')}</h1>
        <p className="muted" style={{ maxWidth: 340 }}>
          {t('auth.subtitle')}
        </p>
      </div>

      {!isFirebaseConfigured && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={18} />
          <span>{t('app.demoBanner')}</span>
        </div>
      )}

      <div className="card">
        <div className="segmented" role="tablist" aria-label="Sign-in method">
          <button
            id="auth-tab-email"
            type="button"
            role="tab"
            aria-selected={authMode === 'email'}
            className={`segmented__btn ${authMode === 'email' ? 'segmented__btn--active' : ''}`}
            onClick={() => {
              setAuthMode('email');
              setError('');
            }}
          >
            <Mail size={16} />
            {t('auth.modeEmail')}
          </button>
          <button
            id="auth-tab-phone"
            type="button"
            role="tab"
            aria-selected={authMode === 'phone'}
            className={`segmented__btn ${authMode === 'phone' ? 'segmented__btn--active' : ''}`}
            onClick={() => {
              setAuthMode('phone');
              setError('');
            }}
          >
            <Phone size={16} />
            {t('auth.modePhone')}
          </button>
        </div>

        {error && <div className="error-inline" role="alert">{error}</div>}

        {authMode === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="page-section" style={{ gap: 12 }}>
            {isRegister && (
              <div className="field">
                <label htmlFor="auth-name">{t('auth.nameLabel')}</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  autoComplete="name"
                  placeholder={t('auth.namePlaceholder')}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">{t('auth.emailLabel')}</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                autoComplete="email"
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">{t('auth.passwordLabel')}</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={6}
                placeholder={t('auth.passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {!isFirebaseConfigured && (
              <p className="micro">{t('auth.demoEmailNote')}</p>
            )}

            <button
              id="auth-email-submit"
              type="submit"
              className="btn btn--sos btn--lg btn--full"
              disabled={submitting}
            >
              {submitting ? '…' : isRegister ? t('auth.register') : t('auth.signIn')}
            </button>

            <button
              id="auth-toggle-mode"
              type="button"
              className="btn btn--ghost btn--full"
              onClick={() => {
                setIsRegister((v) => !v);
                setError('');
              }}
            >
              {isRegister ? t('auth.switchToSignIn') : t('auth.switchToRegister')}
            </button>
          </form>
        ) : (
          <div className="page-section" style={{ gap: 12 }}>
            {!otpConfirmation ? (
              <form onSubmit={handleSendOtp} className="page-section" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="auth-phone">{t('auth.phoneLabel')}</label>
                  <input
                    id="auth-phone"
                    className="input"
                    type="tel"
                    autoComplete="tel"
                    placeholder={t('auth.phonePlaceholder')}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
                {!isFirebaseConfigured && (
                  <p className="micro">{t('auth.demoPhoneNote')}</p>
                )}
                <button
                  id="auth-send-otp-btn"
                  type="submit"
                  className="btn btn--sos btn--lg btn--full"
                  disabled={submitting}
                >
                  {submitting ? '…' : t('auth.sendOtp')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="page-section" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="auth-otp">{t('auth.otpLabel')}</label>
                  <input
                    id="auth-otp"
                    className="input"
                    type="text"
                    inputMode="numeric"
                    placeholder={t('auth.otpPlaceholder')}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    required
                  />
                </div>
                {!isFirebaseConfigured && (
                  <p className="micro">{t('auth.demoPhoneNote')}</p>
                )}
                <button
                  id="auth-verify-otp-btn"
                  type="submit"
                  className="btn btn--sos btn--lg btn--full"
                  disabled={submitting}
                >
                  {submitting ? '…' : t('auth.verifyOtp')}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--full"
                  onClick={() => {
                    setOtpConfirmation(null);
                    setOtp('');
                  }}
                >
                  {t('contacts.cancel')}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Required container for Firebase invisible reCAPTCHA */}
        <div id="recaptcha-container" />
      </div>

      <p className="micro" style={{ textAlign: 'center' }}>
        Emergency in India? Dial <a href="tel:112" style={{ fontWeight: 700, color: '#b91c1c' }}>112</a> or{' '}
        <a href="tel:1091" style={{ fontWeight: 700, color: '#b91c1c' }}>1091</a> directly.
      </p>
    </div>
  );
}
