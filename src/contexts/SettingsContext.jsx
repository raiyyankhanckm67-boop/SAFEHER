import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { DEFAULT_VOICE_KEYWORDS } from '../services/voiceService';
import { useAuth } from './AuthContext';

const VOICE_STORAGE_KEY = 'safeher_voice_settings';
const THEME_STORAGE_KEY = 'safeher_theme';
const SHARE_MED_STORAGE_KEY = 'safeher_share_medical_sos';
const SettingsContext = createContext(null);

function loadLocalVoiceSettings() {
  try {
    const raw = localStorage.getItem(VOICE_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage errors
  }
  return {
    voiceLanguage: 'en-IN', // Default English
    voiceGender: 'female',
    voiceSosEnabled: false,
    voiceKeywords: DEFAULT_VOICE_KEYWORDS['en-IN'],
  };
}

function loadLocalTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

function loadLocalShareMedical() {
  try {
    const saved = localStorage.getItem(SHARE_MED_STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore
  }
  return true;
}

export function SettingsProvider({ children }) {
  const { language, setLanguage } = useLanguage();
  const { profile, saveProfile } = useAuth();

  const [voiceSettings, setVoiceSettings] = useState(loadLocalVoiceSettings);
  const [theme, setThemeState] = useState(loadLocalTheme);
  const [shareMedicalInSos, setShareMedicalState] = useState(loadLocalShareMedical);

  // Apply theme attribute to document root for instant dark/light switching
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#140924' : '#4c1d95');
  }, [theme]);

  // Hydrate saved user preferences once profile loads
  useEffect(() => {
    const prefs = profile?.preferences;
    if (!prefs) return;
    if (prefs.language && ['en', 'hi', 'kn'].includes(prefs.language)) {
      setLanguage(prefs.language);
    }
    if (prefs.theme === 'dark' || prefs.theme === 'light') {
      setThemeState(prefs.theme);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, prefs.theme);
      } catch {
        // Ignore
      }
    }
    if (typeof prefs.shareMedicalInSos === 'boolean') {
      setShareMedicalState(prefs.shareMedicalInSos);
      try {
        localStorage.setItem(SHARE_MED_STORAGE_KEY, String(prefs.shareMedicalInSos));
      } catch {
        // Ignore
      }
    }
    if (prefs.voiceLanguage) {
      const next = {
        voiceLanguage: prefs.voiceLanguage,
        voiceGender: prefs.voiceGender || 'female',
        voiceSosEnabled: Boolean(prefs.voiceSosEnabled),
        voiceKeywords:
          Array.isArray(prefs.voiceKeywords) && prefs.voiceKeywords.length
            ? prefs.voiceKeywords
            : DEFAULT_VOICE_KEYWORDS[prefs.voiceLanguage] || DEFAULT_VOICE_KEYWORDS['en-IN'],
      };
      setVoiceSettings(next);
      try {
        localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
  }, [profile?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const persistPreferences = useCallback(
    async (overrides = {}) => {
      if (!profile?.uid) return;
      const v = overrides.voiceSettings ?? voiceSettings;
      try {
        await saveProfile({
          preferences: {
            language: overrides.language ?? language,
            voiceLanguage: v.voiceLanguage,
            voiceGender: v.voiceGender,
            voiceSosEnabled: v.voiceSosEnabled,
            voiceKeywords: v.voiceKeywords,
            shareMedicalInSos: overrides.shareMedicalInSos ?? shareMedicalInSos,
            theme: overrides.theme ?? theme,
          },
        });
      } catch (err) {
        console.error('Could not sync preferences:', err);
      }
    },
    [profile?.uid, saveProfile, language, voiceSettings, shareMedicalInSos, theme]
  );

  const changeAppLanguage = useCallback(
    async (langCode) => {
      setLanguage(langCode);
      await persistPreferences({ language: langCode });
    },
    [setLanguage, persistPreferences]
  );

  const setTheme = useCallback(
    async (nextTheme) => {
      const valid = nextTheme === 'dark' ? 'dark' : 'light';
      setThemeState(valid);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, valid);
      } catch {
        // Ignore
      }
      await persistPreferences({ theme: valid });
    },
    [persistPreferences]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const setShareMedicalInSos = useCallback(
    async (allow) => {
      const next = Boolean(allow);
      setShareMedicalState(next);
      try {
        localStorage.setItem(SHARE_MED_STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      await persistPreferences({ shareMedicalInSos: next });
    },
    [persistPreferences]
  );

  const updateVoiceSettings = useCallback(
    async (partial) => {
      const nextLang = partial.voiceLanguage ?? voiceSettings.voiceLanguage;
      const langChanged = partial.voiceLanguage && partial.voiceLanguage !== voiceSettings.voiceLanguage;
      const next = {
        ...voiceSettings,
        ...partial,
        voiceLanguage: nextLang,
        voiceKeywords:
          partial.voiceKeywords ??
          (langChanged
            ? DEFAULT_VOICE_KEYWORDS[nextLang] || DEFAULT_VOICE_KEYWORDS['en-IN']
            : voiceSettings.voiceKeywords),
      };
      setVoiceSettings(next);
      try {
        localStorage.setItem(VOICE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      await persistPreferences({ voiceSettings: next });
    },
    [voiceSettings, persistPreferences]
  );

  const value = useMemo(
    () => ({
      language,
      theme,
      shareMedicalInSos,
      voiceSettings,
      changeAppLanguage,
      setTheme,
      toggleTheme,
      setShareMedicalInSos,
      updateVoiceSettings,
    }),
    [
      language,
      theme,
      shareMedicalInSos,
      voiceSettings,
      changeAppLanguage,
      setTheme,
      toggleTheme,
      setShareMedicalInSos,
      updateVoiceSettings,
    ]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
