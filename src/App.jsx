import { useCallback, useEffect, useState } from 'react';
import { LogOut, Moon, Shield, Sun } from 'lucide-react';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useLiveShare } from './hooks/useLiveShare';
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
import NearbyHelpPage from './pages/NearbyHelpPage';
import SafeRoutePage from './pages/SafeRoutePage';
import EvidenceVaultPage from './pages/EvidenceVaultPage';
import ReportPage from './pages/ReportPage';
import ContactsPage from './pages/ContactsPage';
import HistoryPage from './pages/HistoryPage';
import AdminPage from './pages/AdminPage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';
import AcknowledgePage from './pages/AcknowledgePage';
import LiveShareViewerPage from './pages/LiveShareViewerPage';

const USER_TABS = [
  'home',
  'map',
  'nearby',
  'route',
  'evidence',
  'report',
  'contacts',
  'history',
  'profile',
  'settings',
];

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

function readShareParamFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const share = params.get('share');
  return share ? share.trim() : null;
}

function AdminWorkspace({ onOpenAck, onSignOut }) {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useSettings();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <span
            className="brand-mark"
            style={{
              background: 'var(--grad-coral)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Shield size={19} color="#fff" />
          </span>
          <div>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-subtitle">{t('admin.title')}</div>
          </div>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="header-icon-btn"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            id="admin-signout-btn"
            type="button"
            className="header-icon-btn"
            aria-label={t('auth.signOut')}
            onClick={onSignOut}
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>
      <main className="app-main" style={{ paddingBottom: 28 }}>
        <AdminPage onOpenAck={onOpenAck} />
      </main>
    </div>
  );
}

function SafeHerWorkspace() {
  const { t } = useLanguage();
  const { authUser, profile, isAdmin, loading, saveProfile, signOut } = useAuth();
  const { language, voiceSettings, shareMedicalInSos, updateVoiceSettings } = useSettings();
  const install = useInstallPrompt();

  const [ackView, setAckView] = useState(readAckParamsFromUrl);
  const [shareViewId, setShareViewId] = useState(readShareParamFromUrl);

  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    return USER_TABS.includes(tab) ? tab : 'home';
  });

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [contacts, setContacts] = useState([]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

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
    if (!authUser?.uid || isAdmin) {
      setContacts([]);
      return;
    }
    const items = await listContacts(authUser.uid);
    setContacts(items);
  }, [authUser?.uid, isAdmin]);

  useEffect(() => {
    refreshContacts();
  }, [refreshContacts]);

  const sos = useSOS({
    uid: !isAdmin ? authUser?.uid : null,
    profile,
    contacts,
    language,
    voiceSettings,
    shareMedicalInSos,
  });

  const liveShare = useLiveShare({
    uid: !isAdmin ? authUser?.uid : null,
    userName: profile?.displayName || authUser?.displayName || 'SafeHer User',
  });

  const voice = useVoiceSOS({
    enabled: Boolean(authUser?.uid && !isAdmin && voiceSettings.voiceSosEnabled && sos.phase === 'idle' && !ackView && !shareViewId),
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

  const handleCloseShare = () => {
    setShareViewId(null);
    if (window.location.search.includes('share=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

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

  // Contacts opening a ?share= link see the live map immediately after signing in
  if (shareViewId) {
    return <LiveShareViewerPage shareId={shareViewId} onBack={handleCloseShare} />;
  }

  // Dedicated Admin-only experience — normal users never see admin screens
  if (isAdmin) {
    return <AdminWorkspace onOpenAck={handleOpenAck} onSignOut={signOut} />;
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
            liveShare={liveShare}
            voice={voice}
            voiceSettings={voiceSettings}
            onNavigate={setActiveTab}
            onOpenAck={handleOpenAck}
            onOpenShareViewer={(id) => setShareViewId(id)}
            onToggleVoiceListening={() =>
              updateVoiceSettings({ voiceSosEnabled: !voiceSettings.voiceSosEnabled })
            }
          />
        )}

        {activeTab === 'map' && (
          <MapPage
            activeLocation={sos.liveLocation || liveShare.liveLocation}
            onOpenNearby={() => setActiveTab('nearby')}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'nearby' && (
          <NearbyHelpPage activeLocation={sos.liveLocation || liveShare.liveLocation} />
        )}

        {activeTab === 'route' && <SafeRoutePage activeLocation={sos.liveLocation} />}

        {activeTab === 'evidence' && (
          <EvidenceVaultPage uid={authUser.uid} activeEvent={sos.activeEvent} />
        )}

        {activeTab === 'report' && (
          <ReportPage
            uid={authUser.uid}
            activeLocation={sos.liveLocation}
            onDone={() => setActiveTab('home')}
          />
        )}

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
