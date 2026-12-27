import { useEffect, useRef, useState } from 'react';
import { Camera, Clock, Eye, Lock, Mic, ShieldAlert, Square, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  decryptEvidenceToUrl,
  deleteEvidenceItem,
  formatBytes,
  getDaysRemaining,
  listEvidenceForUser,
  saveEvidenceItem,
} from '../services/evidenceService';
import { isStorageEnabled } from '../services/firebase';

export default function EvidenceVaultPage({ uid, activeEvent }) {
  const { t } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Audio recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  // Decrypted preview modal state
  const [preview, setPreview] = useState(null); // { url, kind, name }

  const fileInputRef = useRef(null);

  const loadItems = async () => {
    setLoading(true);
    try {
      const list = await listEvidenceForUser(uid);
      setItems(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
    return () => {
      clearInterval(timerRef.current);
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await saveEvidenceItem({
        uid,
        eventId: activeEvent?.id || 'general',
        blob: file,
        kind: 'photo',
        mimeType: file.type || 'image/jpeg',
      });
      setNotice(t('evidence.savedEncrypted'));
      await loadItems();
    } catch (err) {
      setError(err?.message || 'Could not save photo securely.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleStartAudio = async () => {
    setError('');
    setNotice('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(t('evidence.audioUnsupported'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setBusy(true);
        try {
          await saveEvidenceItem({
            uid,
            eventId: activeEvent?.id || 'general',
            blob,
            kind: 'audio',
            mimeType: blob.type,
          });
          setNotice(t('evidence.savedEncrypted'));
          await loadItems();
        } catch (err) {
          setError(err?.message || 'Could not save audio securely.');
        } finally {
          setBusy(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      setError(t('evidence.micDenied'));
    }
  };

  const handleStopAudio = () => {
    clearInterval(timerRef.current);
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handlePreview = async (item) => {
    setError('');
    try {
      if (preview?.url) URL.revokeObjectURL(preview.url);
      const url = await decryptEvidenceToUrl(item);
      setPreview({ url, kind: item.kind, id: item.id });
    } catch (err) {
      setError(err?.message || 'Could not decrypt item.');
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(t('evidence.deleteConfirm'))) return;
    await deleteEvidenceItem(item);
    await loadItems();
  };

  return (
    <div className="page-section">
      <div className="screen-header">
        <div className="screen-title-group">
          <span className="screen-icon-badge screen-icon-badge--coral">
            <Lock size={20} />
          </span>
          <div>
            <h1>{t('evidence.title')}</h1>
            <p className="muted" style={{ marginTop: 2 }}>{t('evidence.subtitle')}</p>
          </div>
        </div>
        <span className="tag tag--safe">
          <Lock size={11} /> {t('evidence.encrypted')}
        </span>
      </div>

      {!isStorageEnabled && (
        <div className="banner banner--amber" role="note">
          <ShieldAlert size={17} />
          <span>{t('evidence.demoNotice')}</span>
        </div>
      )}

      {error && <div className="error-inline" role="alert">{error}</div>}
      {notice && <div className="toast-inline" role="status">{notice}</div>}

      {/* One-Tap Capture Controls */}
      <section className="card card--plum-soft">
        <div className="row row--between">
          <h3>{t('evidence.captureTitle')}</h3>
          <span className="tag">
            <Clock size={12} /> 7-day auto-delete
          </span>
        </div>
        <p className="micro">
          {activeEvent
            ? `${t('evidence.attachedToSos')}: ${activeEvent.id.slice(0, 12)}`
            : t('evidence.generalAttach')}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handlePhotoSelected}
        />

        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            id="evidence-capture-photo-btn"
            type="button"
            className="btn btn--primary"
            style={{ minHeight: 50, padding: '0 8px', fontSize: '0.84rem', minWidth: 0, whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.2 }}
            disabled={busy || recording}
            onClick={() => fileInputRef.current?.click()}
          >
            <Camera size={17} />
            {t('evidence.capturePhoto')}
          </button>

          {!recording ? (
            <button
              id="evidence-capture-audio-btn"
              type="button"
              className="btn btn--sos"
              style={{ minHeight: 50, padding: '0 8px', fontSize: '0.84rem', minWidth: 0, whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.2 }}
              disabled={busy}
              onClick={handleStartAudio}
            >
              <Mic size={17} />
              {t('evidence.recordAudio')}
            </button>
          ) : (
            <button
              id="evidence-stop-audio-btn"
              type="button"
              className="btn btn--safe"
              style={{ minHeight: 50, padding: '0 8px', fontSize: '0.84rem', minWidth: 0, whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.2 }}
              onClick={handleStopAudio}
            >
              <Square size={15} />
              {t('evidence.stopRec')} ({recSeconds}s)
            </button>
          )}
        </div>

        <p className="micro">
          <Upload size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {t('evidence.encryptedNote')}
        </p>
      </section>

      {/* Evidence List */}
      {loading ? (
        <div className="card empty-state">
          <div className="spinner" />
        </div>
      ) : items.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-illustration">
            <Lock size={28} />
          </div>
          <h3>{t('evidence.emptyTitle')}</h3>
          <p className="muted" style={{ maxWidth: 290 }}>{t('evidence.emptyDesc')}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map((item) => (
            <article key={item.id} className="card" style={{ gap: 8, padding: 14 }}>
              <div className="row row--between">
                <div className="row" style={{ gap: 9 }}>
                  <span className="screen-icon-badge" style={{ width: 38, height: 38 }}>
                    {item.kind === 'audio' ? <Mic size={17} /> : <Camera size={17} />}
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {item.kind === 'audio' ? t('evidence.audioItem') : t('evidence.photoItem')}
                    </div>
                    <div className="micro">
                      {new Date(item.createdAt).toLocaleString()} · {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                </div>
                <span className="tag tag--safe">
                  <Lock size={11} /> {t('evidence.encrypted')}
                </span>
              </div>

              <div className="row row--between" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <span className="micro">
                  {t('evidence.autoDeletesIn')} <strong>{getDaysRemaining(item.expiresAt)}d</strong>
                  {item.simulated ? ` · ${t('evidence.savedOnPhone')}` : ''}
                </span>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    style={{ minHeight: 36, padding: '0 10px', fontSize: '0.78rem' }}
                    onClick={() => handlePreview(item)}
                  >
                    <Eye size={14} /> {t('evidence.view')}
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    style={{ width: 36, height: 36 }}
                    aria-label="Delete evidence"
                    onClick={() => handleDelete(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Decrypted Preview Modal */}
      {preview && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            URL.revokeObjectURL(preview.url);
            setPreview(null);
          }}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{t('evidence.decryptedPreview')}</h3>
            {preview.kind === 'audio' ? (
              <audio src={preview.url} controls style={{ width: '100%' }} />
            ) : (
              <img
                src={preview.url}
                alt="Decrypted evidence"
                style={{ width: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 14 }}
              />
            )}
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={() => {
                URL.revokeObjectURL(preview.url);
                setPreview(null);
              }}
            >
              {t('contacts.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
