import { MapPin, Settings, ShieldAlert, User, Users } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

const TABS = [
  { id: 'home', icon: ShieldAlert, labelKey: 'nav.home' },
  { id: 'map', icon: MapPin, labelKey: 'nav.map' },
  { id: 'contacts', icon: Users, labelKey: 'nav.contacts' },
  { id: 'profile', icon: User, labelKey: 'nav.profile' },
  { id: 'settings', icon: Settings, labelKey: 'nav.settings' },
];

export default function BottomNav({ activeTab, onChangeTab }) {
  const { t } = useLanguage();

  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      {TABS.map(({ id, icon: Icon, labelKey }) => {
        const isActive = activeTab === id;
        return (
          <button
            key={id}
            id={`nav-${id}`}
            type="button"
            className={`nav-item ${isActive ? 'nav-item--active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChangeTab(id)}
          >
            <Icon size={21} strokeWidth={isActive ? 2.4 : 2} />
            <span>{t(labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
