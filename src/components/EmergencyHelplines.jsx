import { PhoneCall } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function EmergencyHelplines() {
  const { t } = useLanguage();

  return (
    <section className="page-section" style={{ gap: 10 }}>
      <h2>{t('home.quickHelplines')}</h2>
      <div className="helpline-grid">
        <a href="tel:112" className="helpline-card" id="helpline-112">
          <PhoneCall size={20} color="#b91c1c" />
          <div>
            <div className="helpline-num">112</div>
            <div className="helpline-label">{t('home.helpline112')}</div>
          </div>
        </a>
        <a href="tel:1091" className="helpline-card" id="helpline-1091">
          <PhoneCall size={20} color="#b91c1c" />
          <div>
            <div className="helpline-num">1091</div>
            <div className="helpline-label">{t('home.helpline1091')}</div>
          </div>
        </a>
      </div>
    </section>
  );
}
