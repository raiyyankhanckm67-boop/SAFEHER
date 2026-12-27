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

  // Restore active SOS event & load history on sign-in
  useEffect(() => {
    let mounted = true;
    if (!uid) {
      setActiveEvent(null);
      setPhase('idle');
      setRecentEvents([]);
      return undefined;
    }

    (async () => {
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
  }, [uid, refreshEvents]);

  // Real-time subscription to the active SOS event (live acknowledgement & escalation updates)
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

  // 2-minute live escalation timer (runs until acknowledged or user marks "I am safe")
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

  // Keep continuous GPS tracking running while SOS is active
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
    async (source = 'button') => {
      if (!uid) return;
      const quickLoc = liveLocation || (await getCurrentLocation(1800));
      setLiveLocation(quickLoc);
      lastWriteAtRef.current = Date.now();
      lastLoggedLocRef.current = quickLoc;

      const created = await createSosEvent({
        uid,
        userName: profile?.displayName || profile?.email || profile?.phoneNumber || 'SafeHer User',
        location: quickLoc,
        contacts,
        triggerSource: source,
        language,
        shareMedicalInSos,
        medicalInfo: profile?.medicalInfo || null,
      });

      setActiveEvent(created);
      setPhase('active');
      if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
      speakText(getActiveCue(voiceSettings?.voiceLanguage || 'en-IN'), voiceSettings);
      await refreshEvents();
    },
    [uid, profile, liveLocation, contacts, language, shareMedicalInSos, voiceSettings, refreshEvents]
  );

  const startCountdown = useCallback(
    (source = 'button') => {
      if (phase !== 'idle') return;
      setSafeBanner(false);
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
    startCountdown,
    cancelCountdown,
    triggerManualEscalationDemo,
    markSafe,
    refreshEvents,
  };
}
