import { useLanguage } from '../i18n/LanguageContext';

export default function DemoBadge({ label }) {
  const { t } = useLanguage();
  return <span className="tag tag--demo">{label || t('app.demoBadge')}</span>;
}
