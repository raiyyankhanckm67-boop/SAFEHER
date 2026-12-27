import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, PhoneCall, Plus, Trash2, Users } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

const EMPTY_FORM = {
  name: '',
  phone: '+91 ',
  relationship: '',
  note: '',
};

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export default function ContactsPage({ contacts, onAdd, onUpdate, onDelete, onReorder }) {
  const { t } = useLanguage();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (contact) => {
    setEditing(contact);
    setForm({
      name: contact.name || '',
      phone: contact.phone || '',
      relationship: contact.relationship || '',
      note: contact.note || '',
    });
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await onUpdate(editing, form);
      } else {
        await onAdd(form);
      }
      setFeedback(t('contacts.saved'));
      setTimeout(() => setFeedback(''), 2500);
      closeForm();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (contact) => {
    if (!window.confirm(t('contacts.deleteConfirm'))) return;
    await onDelete(contact.id);
  };

  const move = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= contacts.length) return;
    const copy = [...contacts];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await onReorder(copy);
  };

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge screen-icon-badge--coral">
            <Users size={20} />
          </span>
          <div>
            <h1>{t('contacts.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('contacts.subtitle')}</p>
          </div>
        </div>
        {!formOpen && (
          <button
            id="add-contact-btn"
            type="button"
            className="btn btn--sos"
            style={{ minHeight: 40, padding: '0 12px', fontSize: '0.82rem', whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={openAdd}
          >
            <Plus size={16} />
            {t('contacts.addBtn')}
          </button>
        )}
      </div>

      {feedback && <div className="toast-inline" role="status">{feedback}</div>}

      {formOpen && (
        <form className="card" onSubmit={handleSubmit}>
          <h2>{editing ? t('contacts.editTitle') : t('contacts.addTitle')}</h2>
          <div className="field">
            <label htmlFor="contact-name">{t('contacts.nameLabel')}</label>
            <input
              id="contact-name"
              className="input"
              type="text"
              placeholder={t('contacts.namePlaceholder')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </div>
          <div className="form-grid form-grid--2">
            <div className="field">
              <label htmlFor="contact-phone">{t('contacts.phoneLabel')}</label>
              <input
                id="contact-phone"
                className="input"
                type="tel"
                placeholder={t('contacts.phonePlaceholder')}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="contact-relation">{t('contacts.relationLabel')}</label>
              <input
                id="contact-relation"
                className="input"
                type="text"
                placeholder={t('contacts.relationPlaceholder')}
                value={form.relationship}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="contact-note">{t('contacts.noteLabel')}</label>
            <input
              id="contact-note"
              className="input"
              type="text"
              placeholder={t('contacts.notePlaceholder')}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>
          <div className="form-grid form-grid--2">
            <button type="button" className="btn btn--secondary" onClick={closeForm}>
              {t('contacts.cancel')}
            </button>
            <button
              id="save-contact-btn"
              type="submit"
              className="btn btn--primary"
              disabled={saving}
            >
              {saving ? '…' : t('contacts.save')}
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="card empty-state">
          <Users size={34} color="#78716c" />
          <h3>{t('contacts.emptyTitle')}</h3>
          <p className="muted" style={{ maxWidth: 280 }}>{t('contacts.emptyDesc')}</p>
          {!formOpen && (
            <button type="button" className="btn btn--sos" onClick={openAdd}>
              <Plus size={18} />
              {t('contacts.addBtn')}
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {contacts.map((contact, idx) => (
            <article key={contact.id} className="card" style={{ gap: 10, padding: 14 }}>
              <div className="row" style={{ alignItems: 'center' }}>
                <span className={`priority-badge priority-badge--${Math.min(idx + 1, 3)}`}>
                  {ordinal(idx + 1)}
                </span>
                <div className="contact-meta">
                  <div className="contact-name">{contact.name}</div>
                  <div className="contact-sub">
                    {contact.relationship ? `${contact.relationship} · ` : ''}{contact.phone}
                  </div>
                  {contact.note && <div className="micro">{contact.note}</div>}
                </div>
                <a
                  href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                  className="icon-btn"
                  aria-label={`Call ${contact.name}`}
                >
                  <PhoneCall size={17} color="#0f766e" />
                </a>
              </div>

              <div className="row row--between" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 38, height: 38 }}
                    disabled={idx === 0}
                    aria-label={t('contacts.moveUp')}
                    onClick={() => move(idx, -1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 38, height: 38 }}
                    disabled={idx === contacts.length - 1}
                    aria-label={t('contacts.moveDown')}
                    onClick={() => move(idx, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <span className="micro" style={{ marginLeft: 4 }}>
                    {t('contacts.priorityLabel')} {ordinal(idx + 1)}
                  </span>
                </div>

                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 38, height: 38 }}
                    aria-label={t('contacts.editTitle')}
                    onClick={() => openEdit(contact)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    style={{ width: 38, height: 38 }}
                    aria-label={t('contacts.delete')}
                    onClick={() => handleDelete(contact)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
