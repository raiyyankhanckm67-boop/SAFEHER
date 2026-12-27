import { useCallback, useEffect, useState } from 'react';
import { Flag, Route, X } from 'lucide-react';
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
import HistoryPage from './pages/HistoryPage';
import AdminPage from './pages/AdminPage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';
import AcknowledgePage from './pages/AcknowledgePage';

const VALID_TABS = ['home', 'map', 'contacts', 'history', 'admin', 'profile', 'settings'];

function readAckParamsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const ack = params.get('ack');
  if (!ack) return null;
  return {
    eventId: ack,
    contactId: params.get('contact') || '1',
    token: params.get('token') || '',
  };
}

function SafeHerWorkspace() {
  const { t } = useLanguage();
  const { authUser, profile, loading, saveProfile, signOut } = useAuth();
  const { language, voiceSettings, shareMedicalInSos, updateVoiceSettings } = useSettings();
  const install = useInstallPrompt();

  const [ackView, setAckView] = useState(readAckParamsFromUrl);
  const [soonModal, setSoonModal] = useState(null); // 'safeRoute' | 'reports' | null

  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    return VALID_TABS.includes(tab) ? tab : 'home';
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
    profile,
    contacts,
    language,
    voiceSettings,
    shareMedicalInSos,
  });

  const voice = useVoiceSOS({
    enabled: Boolean(authUser?.uid && voiceSettings.voiceSosEnabled && sos.phase === 'idle' && !ackView),
    voiceLanguage: voiceSettings.voiceLanguage,
    keywords: voiceSettings.voiceKeywords,
    onTrigger: () => {
      sos.startCountdown('voice');
    },
  });

  const handleOpenAck = (event, contact) => {
    setAckView({
      eventId: event.id,
      contactId: contact?.id || contact?.priority || '1',
      token: event.ackToken || '',
    });
  };

  const handleCloseAck = () => {
    setAckView(null);
    if (window.location.search.includes('ack=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    sos.refreshEvents();
  };

  // Dedicated Contact Acknowledgement page works straight from an alert link
  if (ackView) {
    return (
      <AcknowledgePage
        eventId={ackView.eventId}
        contactId={ackView.contactId}
        token={ackView.token}
        onBack={handleCloseAck}
      />
    );
  }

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
            onOpenAck={handleOpenAck}
            onOpenSoon={setSoonModal}
            onToggleVoiceListening={() =>
              updateVoiceSettings({ voiceSosEnabled: !voiceSettings.voiceSosEnabled })
            }
          />
        )}

        {activeTab === 'map' && <MapPage activeLocation={sos.liveLocation} />}

        {activeTab === 'contacts' && (
          <ContactsPage
            contacts={contacts}
            onAdd={async (form) => {
              await addContact(authUser.uid, form);
              await refreshContacts();
            }}
            onUpdate={async (existing, form) => {
              await updateContact(existing.id, existing, form);
              await refreshContacts();
            }}
            onDelete={async (contactId) => {
              await deleteContact(contactId, authUser.uid);
              await refreshContacts();
            }}
            onReorder={async (ordered) => {
              const next = await reorderContacts(ordered);
              setContacts(next);
            }}
          />
        )}

        {activeTab === 'history' && (
          <HistoryPage events={sos.recentEvents} onStartSos={() => setActiveTab('home')} />
        )}

        {activeTab === 'admin' && <AdminPage onOpenAck={handleOpenAck} />}

        {activeTab === 'profile' && (
          <ProfilePage profile={profile} onSave={saveProfile} />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            install={install}
            onNavigate={setActiveTab}
            onSignOut={signOut}
          />
        )}
      </AppShell>

      {sos.phase === 'countdown' && (
        <SosCountdownOverlay
          secondsLeft={sos.secondsLeft}
          triggerSource={sos.triggerSource}
          onCancel={sos.cancelCountdown}
        />
      )}

      {/* Honest placeholder modal for later-phase quick actions */}
      {soonModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSoonModal(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="row row--between">
              <div className="row" style={{ gap: 10 }}>
                <span className="screen-icon-badge">
                  {soonModal === 'safeRoute' ? <Route size={20} /> : <Flag size={20} />}
                </span>
                <div>
                  <h2>
                    {soonModal === 'safeRoute'
                      ? t('home.actionSafeRoute')
                      : t('home.actionReport')}
                  </h2>
                  <span className="tag tag--demo">{t('home.comingSoon')}</span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close"
                onClick={() => setSoonModal(null)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="muted">
              {soonModal === 'safeRoute'
                ? t('home.safeRouteSoonDesc')
                : t('home.reportSoonDesc')}
            </p>
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => {
                setSoonModal(null);
                setActiveTab('map');
              }}
            >
              {t('home.viewFullMap')}
            </button>
          </div>
        </div>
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
