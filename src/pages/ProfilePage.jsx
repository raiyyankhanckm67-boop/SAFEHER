import { useEffect, useState } from 'react';
import { HeartPulse, Save } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function ProfilePage({ profile, onSave }) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    displayName: '',
    email: '',
    phoneNumber: '',
    bloodGroup: '',
    allergies: '',
    conditions: '',
    medications: '',
    emergencyNote: '',
    city: '',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!profile) return;
    setForm({
      displayName: profile.displayName || '',
      email: profile.email || '',
      phoneNumber: profile.phoneNumber || '',
      bloodGroup: profile.medicalInfo?.bloodGroup || '',
      allergies: profile.medicalInfo?.allergies || '',
      conditions: profile.medicalInfo?.conditions || '',
      medications: profile.medicalInfo?.medications || '',
      emergencyNote: profile.medicalInfo?.emergencyNote || '',
      city: profile.medicalInfo?.city || '',
    });
  }, [profile]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      await onSave({
        displayName: form.displayName,
        email: form.email,
        phoneNumber: form.phoneNumber,
        medicalInfo: {
          bloodGroup: form.bloodGroup,
          allergies: form.allergies,
          conditions: form.conditions,
          medications: form.medications,
          emergencyNote: form.emergencyNote,
          city: form.city,
        },
      });
      setSavedMsg(t('profile.saved'));
      setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="page-section" onSubmit={handleSubmit}>
      <div>
        <h1>{t('profile.title')}</h1>
        <p className="muted" style={{ marginTop: 2 }}>{t('profile.subtitle')}</p>
      </div>

      {savedMsg && <div className="toast-inline" role="status">{savedMsg}</div>}

      <section className="card">
        <div className="field">
          <label htmlFor="profile-name">{t('profile.displayName')}</label>
          <input
            id="profile-name"
            className="input"
            type="text"
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        </div>
        <div className="form-grid form-grid--2">
          <div className="field">
            <label htmlFor="profile-email">{t('profile.email')}</label>
            <input
              id="profile-email"
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="profile-phone">{t('profile.phone')}</label>
            <input
              id="profile-phone"
              className="input"
              type="tel"
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="profile-city">{t('profile.city')}</label>
          <input
            id="profile-city"
            className="input"
            type="text"
            placeholder={t('profile.cityPlaceholder')}
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
        </div>
      </section>

      <section className="card">
        <div className="row" style={{ gap: 8 }}>
          <HeartPulse size={19} color="#b91c1c" />
          <h2>{t('profile.medicalHeading')}</h2>
        </div>

        <div className="field">
          <label htmlFor="profile-blood">{t('profile.bloodGroup')}</label>
          <select
            id="profile-blood"
            className="select"
            value={form.bloodGroup}
            onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
          >
            {BLOOD_GROUPS.map((bg) => (
              <option key={bg || 'empty'} value={bg}>
                {bg || '—'}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="profile-allergies">{t('profile.allergies')}</label>
          <input
            id="profile-allergies"
            className="input"
            type="text"
            placeholder={t('profile.allergiesPlaceholder')}
            value={form.allergies}
            onChange={(e) => setForm({ ...form, allergies: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="profile-conditions">{t('profile.conditions')}</label>
          <input
            id="profile-conditions"
            className="input"
            type="text"
            placeholder={t('profile.conditionsPlaceholder')}
            value={form.conditions}
            onChange={(e) => setForm({ ...form, conditions: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="profile-medications">{t('profile.medications')}</label>
          <input
            id="profile-medications"
            className="input"
            type="text"
            placeholder={t('profile.medicationsPlaceholder')}
            value={form.medications}
            onChange={(e) => setForm({ ...form, medications: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="profile-note">{t('profile.emergencyNote')}</label>
          <textarea
            id="profile-note"
            className="textarea"
            placeholder={t('profile.emergencyNotePlaceholder')}
            value={form.emergencyNote}
            onChange={(e) => setForm({ ...form, emergencyNote: e.target.value })}
          />
        </div>
      </section>

      <button
        id="save-profile-btn"
        type="submit"
        className="btn btn--primary btn--lg btn--full"
        disabled={saving}
      >
        <Save size={18} />
        {saving ? '…' : t('profile.save')}
      </button>
    </form>
  );
}
