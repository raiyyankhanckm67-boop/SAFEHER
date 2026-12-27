import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { DEFAULT_VOICE_KEYWORDS } from '../services/voiceService';
import { useAuth } from './AuthContext';

const VOICE_STORAGE_KEY = 'safeher_voice_settings';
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

export function SettingsProvider({ children }) {
  const { language, setLanguage } = useLanguage();
  const { profile, saveProfile } = useAuth();

  const [voiceSettings, setVoiceSettings] = useState(loadLocalVoiceSettings);

  // Hydrate saved user preferences once profile loads
  useEffect(() => {
    const prefs = profile?.preferences;
    if (!prefs) return;
    if (prefs.language && ['en', 'hi', 'kn'].includes(prefs.language)) {
      setLanguage(prefs.language);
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
    async (nextLang, nextVoice) => {
      if (!profile?.uid) return;
      try {
        await saveProfile({
          preferences: {
            language: nextLang,
            voiceLanguage: nextVoice.voiceLanguage,
            voiceGender: nextVoice.voiceGender,
            voiceSosEnabled: nextVoice.voiceSosEnabled,
            voiceKeywords: nextVoice.voiceKeywords,
          },
        });
      } catch (err) {
        console.error('Could not sync preferences:', err);
      }
    },
    [profile?.uid, saveProfile]
  );

  const changeAppLanguage = useCallback(
    async (langCode) => {
      setLanguage(langCode);
      await persistPreferences(langCode, voiceSettings);
    },
    [setLanguage, persistPreferences, voiceSettings]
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
      await persistPreferences(language, next);
    },
    [voiceSettings, language, persistPreferences]
  );

  const value = useMemo(
    () => ({
      language,
      voiceSettings,
      changeAppLanguage,
      updateVoiceSettings,
    }),
    [language, voiceSettings, changeAppLanguage, updateVoiceSettings]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
