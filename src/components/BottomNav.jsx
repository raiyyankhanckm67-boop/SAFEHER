import { History, MapPin, Settings, Shield, ShieldAlert, Users } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

const TABS = [
  { id: 'home', icon: ShieldAlert, labelKey: 'nav.home', isSos: true },
  { id: 'map', icon: MapPin, labelKey: 'nav.map' },
  { id: 'contacts', icon: Users, labelKey: 'nav.contacts' },
  { id: 'history', icon: History, labelKey: 'nav.history' },
  { id: 'admin', icon: Shield, labelKey: 'nav.admin' },
  { id: 'settings', icon: Settings, labelKey: 'nav.settings' },
];

export default function BottomNav({ activeTab, onChangeTab }) {
  const { t } = useLanguage();

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {TABS.map(({ id, icon: Icon, labelKey, isSos }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            id={`nav-${id}`}
            type="button"
            className={`nav-item ${isActive ? 'nav-item--active' : ''} ${isSos ? 'nav-item--sos' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChangeTab(id)}
          >
            <Icon size={19} strokeWidth={isActive ? 2.4 : 2} />
            <span>{t(labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
