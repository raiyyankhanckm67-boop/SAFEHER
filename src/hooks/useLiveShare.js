import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentLocation, watchLocation } from '../services/locationService';
import {
  buildShareUrl,
  createLocationShare,
  getActiveLocationShare,
  isShareExpired,
  stopLocationShare,
  toTimestampMs,
  updateLocationShare,
} from '../services/liveShareService';

export function useLiveShare({ uid, userName }) {
  const [activeShare, setActiveShare] = useState(null);
  const [liveLocation, setLiveLocation] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('idle'); // 'idle' | 'gps' | 'demo'
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const shareRef = useRef(null);
  const watchStopRef = useRef(null);
  const lastPushRef = useRef(0);

  useEffect(() => {
    shareRef.current = activeShare;
  }, [activeShare]);

  const stopWatcher = useCallback(() => {
    if (watchStopRef.current) {
      watchStopRef.current();
      watchStopRef.current = null;
    }
    setGpsStatus('idle');
  }, []);

  const stopShare = useCallback(async () => {
    const current = shareRef.current;
    stopWatcher();
    if (!current?.id) {
      setActiveShare(null);
      setSecondsLeft(0);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await stopLocationShare(current.id);
    } catch {
      // Clear local active state even if network dropped
    } finally {
      setActiveShare(null);
      setSecondsLeft(0);
      setBusy(false);
    }
  }, [stopWatcher]);

  const beginWatcher = useCallback(() => {
    stopWatcher();
    lastPushRef.current = Date.now();
    watchStopRef.current = watchLocation(
      async (loc) => {
        setLiveLocation(loc);
        const current = shareRef.current;
        if (!current || current.status !== 'active' || isShareExpired(current)) {
          return;
        }
        const now = Date.now();
        if (now - lastPushRef.current < 5000) return;
        lastPushRef.current = now;
        try {
          const updated = await updateLocationShare(current.id, current, loc);
          setActiveShare(updated);
        } catch {
          // Next GPS tick will retry automatically
        }
      },
      (status) => setGpsStatus(status)
    );
  }, [stopWatcher]);

  // Restore any unexpired share session for this user on login/reload
  useEffect(() => {
    let mounted = true;
    if (!uid) {
      stopWatcher();
      setActiveShare(null);
      setSecondsLeft(0);
      return undefined;
    }

    getActiveLocationShare(uid)
      .then((found) => {
        if (!mounted || !found) return;
        setActiveShare(found);
        setLiveLocation(found.lastLocation || null);
        beginWatcher();
      })
      .catch(() => {
        // Non-blocking restore failure
      });

    return () => {
      mounted = false;
      stopWatcher();
    };
  }, [uid, beginWatcher, stopWatcher]);

  // Live 30-minute countdown timer & automatic expiry stop
  useEffect(() => {
    if (!activeShare || activeShare.status !== 'active') {
      setSecondsLeft(0);
      return undefined;
    }

    const expiresMs = toTimestampMs(activeShare.expiresAt, 0);
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        stopShare();
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeShare?.id, activeShare?.status, activeShare?.expiresAt, stopShare]);

  const startShare = useCallback(async () => {
    if (!uid || busy) return null;
    setBusy(true);
    setError('');
    try {
      const loc = await getCurrentLocation(4000);
      setLiveLocation(loc);
      const created = await createLocationShare({
        uid,
        userName: userName || 'SafeHer User',
        location: loc,
      });
      setActiveShare(created);
      setSecondsLeft(
        Math.max(0, Math.ceil((toTimestampMs(created.expiresAt) - Date.now()) / 1000))
      );
      beginWatcher();
      return created;
    } catch (err) {
      setError(err?.message || 'Could not start live location sharing.');
      return null;
    } finally {
      setBusy(false);
    }
  }, [uid, userName, busy, beginWatcher]);

  const shareUrl = activeShare?.id ? buildShareUrl(activeShare.id) : '';

  return {
    activeShare,
    shareUrl,
    liveLocation,
    gpsStatus,
    secondsLeft,
    busy,
    error,
    startShare,
    stopShare,
  };
}
