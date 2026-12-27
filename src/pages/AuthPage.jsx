import { useState } from 'react';
import { AlertTriangle, ArrowLeft, Globe, Mail, Phone, Shield } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { isFirebaseConfigured } from '../services/firebase';
import {
  registerWithEmail,
  sendPhoneOtp,
  signInAsAdmin,
  signInWithEmail,
} from '../services/authService';

export default function AuthPage() {
  const { t, language, setLanguage, languages } = useLanguage();
  const [adminLoginMode, setAdminLoginMode] = useState(false);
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
      if (adminLoginMode) {
        await signInAsAdmin({ email, password });
      } else if (isRegister) {
        await registerWithEmail({ email, password, displayName });
      } else {
        await signInWithEmail({ email, password });
      }
    } catch (err) {
      setError(err?.message || 'Sign in failed. Please check your details and try again.');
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
      setError(err?.message || 'Could not send verification code. Please try again.');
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

  const enterAdminMode = () => {
    setAdminLoginMode(true);
    setAuthMode('email');
    setIsRegister(false);
    setError('');
    setPassword('');
  };

  const exitAdminMode = () => {
    setAdminLoginMode(false);
    setError('');
    setPassword('');
  };

  return (
    <div className="auth-screen">
      {/* Clean top bar — language switcher defaults to English, never forces Hindi */}
      <div className="row row--between">
        <div>
          {!isFirebaseConfigured && (
            <span className="tag tag--demo">{t('app.demoMode')}</span>
          )}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Globe size={16} color="var(--ink-secondary)" />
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
        {adminLoginMode ? (
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              background: 'rgba(255,255,255,0.18)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Shield size={34} color="#fff" />
          </div>
        ) : (
          <img src="/icons/icon-192.png" alt="SafeHer logo" />
        )}
        <h1>{adminLoginMode ? t('auth.adminLoginTitle') : t('app.name')}</h1>
        <p className="muted" style={{ maxWidth: 340 }}>
          {adminLoginMode ? t('auth.adminLoginDesc') : t('auth.subtitle')}
        </p>
      </div>

      {!isFirebaseConfigured && (
        <div className="banner banner--amber" role="note">
          <AlertTriangle size={18} />
          <span>{t('app.demoBanner')}</span>
        </div>
      )}

      <div className="card">
        {!adminLoginMode && (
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
        )}

        {error && <div className="error-inline" role="alert">{error}</div>}

        {adminLoginMode || authMode === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="page-section" style={{ gap: 12 }}>
            {!adminLoginMode && isRegister && (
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
                placeholder={adminLoginMode ? 'admin@safeher.org' : t('auth.emailPlaceholder')}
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
                autoComplete={isRegister && !adminLoginMode ? 'new-password' : 'current-password'}
                minLength={6}
                placeholder={t('auth.passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {adminLoginMode ? (
              <p className="micro">
                {isFirebaseConfigured ? t('auth.adminOnlyNote') : t('auth.demoAdminNote')}
              </p>
            ) : !isFirebaseConfigured ? (
              <p className="micro">{t('auth.demoEmailNote')}</p>
            ) : null}

            <button
              id="auth-email-submit"
              type="submit"
              className="btn btn--sos btn--lg btn--full"
              disabled={submitting}
            >
              {submitting ? '…' : adminLoginMode ? t('auth.adminSignInBtn') : isRegister ? t('auth.register') : t('auth.signIn')}
            </button>

            {adminLoginMode ? (
              <button
                id="auth-back-user-login"
                type="button"
                className="btn btn--ghost btn--full"
                onClick={exitAdminMode}
              >
                <ArrowLeft size={16} />
                {t('auth.backToUserLogin')}
              </button>
            ) : (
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
            )}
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

        {/* Required container for invisible phone verification */}
        <div id="recaptcha-container" />
      </div>

      <p className="micro" style={{ textAlign: 'center' }}>
        Emergency in India? Dial <a href="tel:112" style={{ fontWeight: 700, color: 'var(--sos-strong)' }}>112</a> or{' '}
        <a href="tel:1091" style={{ fontWeight: 700, color: 'var(--sos-strong)' }}>1091</a> directly.
      </p>

      {!adminLoginMode && (
        <div style={{ textAlign: 'center', marginTop: 'auto', paddingTop: 4 }}>
          <button
            id="auth-admin-login-link"
            type="button"
            className="btn btn--ghost"
            style={{ minHeight: 36, fontSize: '0.78rem', color: 'var(--ink-muted)' }}
            onClick={enterAdminMode}
          >
            <Shield size={13} />
            {t('auth.adminLoginLink')}
          </button>
        </div>
      )}
    </div>
  );
}
