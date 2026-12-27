import { useCallback, useEffect, useState } from 'react';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useSOS } from './hooks/useSOS';
import { useVoiceSOS } from './hooks/useVoiceSOS';
import {
  addContact,
  deleteContact,
  listContacts,
  reorderContacts,
  updateContact,
} from './services/db';

import AppShell from './components/AppShell';
import SosCountdownOverlay from './components/SosCountdownOverlay';
import AuthPage from './pages/AuthPage';
import HomePage from './pages/HomePage';
import MapPage from './pages/MapPage';
import ContactsPage from './pages/ContactsPage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';

function SafeHerWorkspace() {
  const { t } = useLanguage();
  const { authUser, profile, loading, saveProfile, signOut } = useAuth();
  const { language, voiceSettings, updateVoiceSettings } = useSettings();
  const install = useInstallPrompt();

  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    return ['home', 'map', 'contacts', 'profile', 'settings'].includes(tab) ? tab : 'home';
  });

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [contacts, setContacts] = useState([]);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const refreshContacts = useCallback(async () => {
    if (!authUser?.uid) {
      setContacts([]);
      return;
    }
    const items = await listContacts(authUser.uid);
    setContacts(items);
  }, [authUser?.uid]);

  useEffect(() => {
    refreshContacts();
  }, [refreshContacts]);

  const sos = useSOS({
    uid: authUser?.uid,
    contacts,
    language,
    voiceSettings,
  });

  const voice = useVoiceSOS({
    enabled: Boolean(authUser?.uid && voiceSettings.voiceSosEnabled && sos.phase === 'idle'),
    voiceLanguage: voiceSettings.voiceLanguage,
    keywords: voiceSettings.voiceKeywords,
    onTrigger: () => {
      sos.startCountdown('voice');
    },
  });

  const handleToggleVoiceListening = () => {
    updateVoiceSettings({ voiceSosEnabled: !voiceSettings.voiceSosEnabled });
  };

  const handleAddContact = async (form) => {
    await addContact(authUser.uid, form);
    await refreshContacts();
  };

  const handleUpdateContact = async (existing, form) => {
    await updateContact(existing.id, existing, form);
    await refreshContacts();
  };

  const handleDeleteContact = async (contactId) => {
    await deleteContact(contactId, authUser.uid);
    await refreshContacts();
  };

  const handleReorderContacts = async (ordered) => {
    const next = await reorderContacts(ordered);
    setContacts(next);
  };

  if (loading) {
    return (
      <div className="loader-center">
        <div className="spinner" />
        <p className="muted">{t('app.loading')}</p>
      </div>
    );
  }

  if (!authUser) {
    return <AuthPage />;
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        isOnline={isOnline}
        sosActive={sos.phase === 'active'}
        install={install}
      >
        {activeTab === 'home' && (
          <HomePage
            profile={profile}
            contacts={contacts}
            sos={sos}
            voice={voice}
            voiceSettings={voiceSettings}
            onNavigate={setActiveTab}
            onToggleVoiceListening={handleToggleVoiceListening}
          />
        )}

        {activeTab === 'map' && <MapPage activeLocation={sos.liveLocation} />}

        {activeTab === 'contacts' && (
          <ContactsPage
            contacts={contacts}
            onAdd={handleAddContact}
            onUpdate={handleUpdateContact}
            onDelete={handleDeleteContact}
            onReorder={handleReorderContacts}
          />
        )}

        {activeTab === 'profile' && (
          <ProfilePage profile={profile} onSave={saveProfile} />
        )}

        {activeTab === 'settings' && (
          <SettingsPage install={install} onSignOut={signOut} />
        )}
      </AppShell>

      {sos.phase === 'countdown' && (
        <SosCountdownOverlay
          secondsLeft={sos.secondsLeft}
          triggerSource={sos.triggerSource}
          onCancel={sos.cancelCountdown}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <SettingsProvider>
          <SafeHerWorkspace />
        </SettingsProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
