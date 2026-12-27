import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './en.json';
import hi from './hi.json';
import kn from './kn.json';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English', defaultVoiceLang: 'en-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', defaultVoiceLang: 'hi-IN' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', defaultVoiceLang: 'kn-IN' },
];

const TRANSLATIONS = { en, hi, kn };
const STORAGE_KEY = 'safeher_app_language';

const LanguageContext = createContext(null);

function resolveKey(dict, keyPath) {
  return keyPath.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && TRANSLATIONS[saved]) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'en'; // Default is ALWAYS English; never force Hindi or another language
  });

  const setLanguage = useCallback((code) => {
    const next = TRANSLATIONS[code] ? code : 'en';
    setLanguageState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = useCallback(
    (keyPath, fallback) => {
      const value = resolveKey(TRANSLATIONS[language], keyPath);
      if (value !== undefined) return value;
      const enFallback = resolveKey(TRANSLATIONS.en, keyPath);
      return enFallback !== undefined ? enFallback : fallback || keyPath;
    },
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, t, languages: SUPPORTED_LANGUAGES }),
    [language, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
