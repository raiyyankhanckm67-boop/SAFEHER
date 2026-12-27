import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendSosLocation,
  createSosEvent,
  escalateSosEvent,
  getActiveSosEvent,
  listSosEvents,
  normalizeTimestampMs,
  resolveSosEvent,
  subscribeSosEvent,
} from '../services/db';
import {
  enqueueOfflineSos,
  listQueuedOfflineSos,
  removeQueuedOfflineSos,
} from '../services/offlineQueueService';
import { distanceMeters, getCurrentLocation, watchLocation } from '../services/locationService';
import { getActiveCue, getCountdownCue, speakText } from '../services/voiceService';

const COUNTDOWN_SECONDS = 5;
const MIN_UPDATE_INTERVAL_MS = 5000;
const MIN_MOVE_METERS = 10;

export function useSOS({ uid, profile, contacts, language, voiceSettings, shareMedicalInSos }) {
  const [phase, setPhase] = useState('idle'); // 'idle' | 'countdown' | 'active'
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [triggerSource, setTriggerSource] = useState('button');
  const [activeEvent, setActiveEvent] = useState(null);
  const [liveLocation, setLiveLocation] = useState(null);
  const [recentEvents, setRecentEvents] = useState([]);
  const [safeBanner, setSafeBanner] = useState(false);
  const [escalationSecondsLeft, setEscalationSecondsLeft] = useState(null);
  const [offlineQueue, setOfflineQueue] = useState([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState('');

  const countdownTimerRef = useRef(null);
  const stopWatchRef = useRef(null);
  const lastWriteAtRef = useRef(0);
  const lastLoggedLocRef = useRef(null);
  const activeEventRef = useRef(null);
  const escalatingRef = useRef(false);

  useEffect(() => {
    activeEventRef.current = activeEvent;
  }, [activeEvent]);

  const refreshEvents = useCallback(async () => {
    if (!uid) return;
    const list = await listSosEvents(uid, 30);
    setRecentEvents(list);
  }, [uid]);

  const refreshQueue = useCallback(async () => {
    const items = await listQueuedOfflineSos();
    setOfflineQueue(items);
    return items;
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;
    const queued = await listQueuedOfflineSos();
    if (!queued.length) return 0;

    setSyncingQueue(true);
    let syncedCount = 0;
    try {
      for (const item of queued) {
        try {
          const created = await createSosEvent(item.payload);
          await removeQueuedOfflineSos(item.localId);
          syncedCount += 1;
          setActiveEvent(created);
          setPhase('active');
        } catch {
          // Keep in IndexedDB until network recovers
        }
      }
      await refreshQueue();
      await refreshEvents();
      if (syncedCount > 0) {
        setQueuedNotice(`Synced ${syncedCount} queued offline SOS event${syncedCount > 1 ? 's' : ''}.`);
        setTimeout(() => setQueuedNotice(''), 6000);
      }
    } finally {
      setSyncingQueue(false);
    }
    return syncedCount;
  }, [uid, refreshQueue, refreshEvents]);

  // Restore active SOS event, history & offline queue on sign-in
  useEffect(() => {
    let mounted = true;
    if (!uid) {
      setActiveEvent(null);
      setPhase('idle');
      setRecentEvents([]);
      return undefined;
    }

    (async () => {
      await refreshQueue();
      const existing = await getActiveSosEvent(uid);
      if (!mounted) return;
      if (existing) {
        setActiveEvent(existing);
        setLiveLocation(existing.lastLocation || existing.initialLocation);
        setPhase('active');
      }
      await refreshEvents();
    })();

    return () => {
      mounted = false;
    };
  }, [uid, refreshEvents, refreshQueue]);

  // Auto-replay IndexedDB offline SOS queue when internet returns
  useEffect(() => {
    const handleOnline = () => {
      syncOfflineQueue();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncOfflineQueue]);

  // Real-time subscription to active SOS event
  useEffect(() => {
    if (!activeEvent?.id || phase !== 'active') return undefined;
    return subscribeSosEvent(activeEvent.id, (updated) => {
      if (!updated) return;
      setActiveEvent(updated);
      if (updated.status !== 'active') {
        setPhase('idle');
        refreshEvents();
      }
    });
  }, [activeEvent?.id, phase, refreshEvents]);

  // 2-minute live escalation timer
  useEffect(() => {
    if (phase !== 'active' || !activeEvent || activeEvent.acknowledged || !activeEvent.nextEscalationAt) {
      setEscalationSecondsLeft(null);
      return undefined;
    }

    const tick = async () => {
      const targetMs = normalizeTimestampMs(activeEvent.nextEscalationAt);
      const remaining = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setEscalationSecondsLeft(remaining);

      if (remaining === 0 && !escalatingRef.current) {
        escalatingRef.current = true;
        try {
          const escalated = await escalateSosEvent(activeEventRef.current);
          if (escalated) setActiveEvent(escalated);
          await refreshEvents();
        } catch (err) {
          console.error('Escalation failed:', err);
        } finally {
          escalatingRef.current = false;
        }
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase, activeEvent?.id, activeEvent?.acknowledged, activeEvent?.nextEscalationAt, refreshEvents]);

  const stopTracking = useCallback(() => {
    if (stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (phase !== 'active' || !activeEvent?.id) {
      stopTracking();
      return undefined;
    }

    stopWatchRef.current = watchLocation(async (loc) => {
      setLiveLocation(loc);
      const now = Date.now();
      const elapsed = now - lastWriteAtRef.current;
      const moved = distanceMeters(lastLoggedLocRef.current, loc);

      if (elapsed >= MIN_UPDATE_INTERVAL_MS || moved >= MIN_MOVE_METERS) {
        lastWriteAtRef.current = now;
        lastLoggedLocRef.current = loc;
        try {
          const updated = await appendSosLocation(
            activeEventRef.current.id,
            activeEventRef.current,
            loc
          );
          if (updated) setActiveEvent(updated);
        } catch (err) {
          console.error('Failed to update SOS location:', err);
        }
      }
    });

    return stopTracking;
  }, [phase, activeEvent?.id, stopTracking]);

  const activateSos = useCallback(
    async (source = 'button', { forceOfflineQueue = false } = {}) => {
      if (!uid) return;
      const quickLoc = liveLocation || (await getCurrentLocation(1800));
      setLiveLocation(quickLoc);
      lastWriteAtRef.current = Date.now();
      lastLoggedLocRef.current = quickLoc;

      const sosPayload = {
        uid,
        userName: profile?.displayName || profile?.email || profile?.phoneNumber || 'SafeHer User',
        location: quickLoc,
        contacts,
        triggerSource: source,
        language,
        shareMedicalInSos,
        medicalInfo: profile?.medicalInfo || null,
      };

      const isOffline = forceOfflineQueue || (typeof navigator !== 'undefined' && !navigator.onLine);

      if (isOffline) {
        await enqueueOfflineSos(sosPayload);
        await refreshQueue();
        setPhase('idle');
        setQueuedNotice('No internet — SOS saved to IndexedDB Offline Queue. Will auto-send when back online.');
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        return;
      }

      try {
        const created = await createSosEvent(sosPayload);
        setActiveEvent(created);
        setPhase('active');
        if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
        speakText(getActiveCue(voiceSettings?.voiceLanguage || 'en-IN'), voiceSettings);
        await refreshEvents();
      } catch {
        // Network write failure -> durably queue offline in IndexedDB
        await enqueueOfflineSos(sosPayload);
        await refreshQueue();
        setPhase('idle');
        setQueuedNotice('Network error — SOS safely queued in IndexedDB and will auto-send when reconnected.');
      }
    },
    [uid, profile, liveLocation, contacts, language, shareMedicalInSos, voiceSettings, refreshEvents, refreshQueue]
  );

  const startCountdown = useCallback(
    (source = 'button') => {
      if (phase !== 'idle') return;
      setSafeBanner(false);
      setQueuedNotice('');
      setTriggerSource(source);
      setSecondsLeft(COUNTDOWN_SECONDS);
      setPhase('countdown');

      if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
      speakText(
        getCountdownCue(COUNTDOWN_SECONDS, voiceSettings?.voiceLanguage || 'en-IN'),
        voiceSettings
      );

      let remaining = COUNTDOWN_SECONDS;
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
          activateSos(source);
        } else {
          setSecondsLeft(remaining);
          if (navigator.vibrate) navigator.vibrate(80);
        }
      }, 1000);
    },
    [phase, voiceSettings, activateSos]
  );

  const cancelCountdown = useCallback(() => {
    clearInterval(countdownTimerRef.current);
    countdownTimerRef.current = null;
    setPhase('idle');
    setSecondsLeft(COUNTDOWN_SECONDS);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }, []);

  const triggerManualEscalationDemo = useCallback(async () => {
    if (!activeEventRef.current || escalatingRef.current) return;
    escalatingRef.current = true;
    try {
      const escalated = await escalateSosEvent(activeEventRef.current);
      if (escalated) setActiveEvent(escalated);
      await refreshEvents();
    } finally {
      escalatingRef.current = false;
    }
  }, [refreshEvents]);

  const markSafe = useCallback(async () => {
    stopTracking();
    clearInterval(countdownTimerRef.current);
    if (activeEvent?.id) {
      await resolveSosEvent(activeEvent.id, 'resolved');
    }
    setActiveEvent(null);
    setPhase('idle');
    setEscalationSecondsLeft(null);
    setSafeBanner(true);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    await refreshEvents();
    setTimeout(() => setSafeBanner(false), 6000);
  }, [activeEvent?.id, stopTracking, refreshEvents]);

  const queueOfflineDemoSos = useCallback(async () => {
    await activateSos('button', { forceOfflineQueue: true });
  }, [activateSos]);

  const removeQueuedItem = useCallback(
    async (localId) => {
      await removeQueuedOfflineSos(localId);
      await refreshQueue();
    },
    [refreshQueue]
  );

  useEffect(
    () => () => {
      clearInterval(countdownTimerRef.current);
      stopTracking();
    },
    [stopTracking]
  );

  return {
    phase,
    secondsLeft,
    triggerSource,
    activeEvent,
    liveLocation,
    recentEvents,
    safeBanner,
    escalationSecondsLeft,
    offlineQueue,
    syncingQueue,
    queuedNotice,
    startCountdown,
    cancelCountdown,
    triggerManualEscalationDemo,
    markSafe,
    refreshEvents,
    syncOfflineQueue,
    queueOfflineDemoSos,
    removeQueuedItem,
  };
}
