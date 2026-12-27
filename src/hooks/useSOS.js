import { useCallback, useEffect, useRef, useState } from 'react';
import {
  appendSosLocation,
  createSosEvent,
  getActiveSosEvent,
  listSosEvents,
  resolveSosEvent,
} from '../services/db';
import { distanceMeters, getCurrentLocation, watchLocation } from '../services/locationService';
import { getActiveCue, getCountdownCue, speakText } from '../services/voiceService';

const COUNTDOWN_SECONDS = 5;
const MIN_UPDATE_INTERVAL_MS = 5000;
const MIN_MOVE_METERS = 10;

export function useSOS({ uid, contacts, language, voiceSettings }) {
  const [phase, setPhase] = useState('idle'); // 'idle' | 'countdown' | 'active'
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [triggerSource, setTriggerSource] = useState('button');
  const [activeEvent, setActiveEvent] = useState(null);
  const [liveLocation, setLiveLocation] = useState(null);
  const [recentEvents, setRecentEvents] = useState([]);
  const [safeBanner, setSafeBanner] = useState(false);

  const countdownTimerRef = useRef(null);
  const stopWatchRef = useRef(null);
  const lastWriteAtRef = useRef(0);
  const lastLoggedLocRef = useRef(null);
  const activeEventRef = useRef(null);

  useEffect(() => {
    activeEventRef.current = activeEvent;
  }, [activeEvent]);

  const refreshEvents = useCallback(async () => {
    if (!uid) return;
    const list = await listSosEvents(uid, 6);
    setRecentEvents(list);
  }, [uid]);

  // Restore any active SOS event on mount / sign-in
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

  const stopTracking = useCallback(() => {
    if (stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
    }
  }, []);

  // Keep GPS watch running while SOS is active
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
      // Show active SOS immediately without stalling on an 8-second GPS lock.
      // Continuous watchLocation() refines the real coordinates as soon as GPS responds.
      const quickLoc = liveLocation || (await getCurrentLocation(1800));
      setLiveLocation(quickLoc);
      lastWriteAtRef.current = Date.now();
      lastLoggedLocRef.current = quickLoc;

      const created = await createSosEvent({
        uid,
        location: quickLoc,
        contacts,
        triggerSource: source,
        language,
      });

      setActiveEvent(created);
      setPhase('active');
      if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
      speakText(getActiveCue(voiceSettings?.voiceLanguage || 'en-IN'), voiceSettings);
      await refreshEvents();
    },
    [uid, liveLocation, contacts, language, voiceSettings, refreshEvents]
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

  const markSafe = useCallback(async () => {
    stopTracking();
    clearInterval(countdownTimerRef.current);
    if (activeEvent?.id) {
      await resolveSosEvent(activeEvent.id, 'resolved');
    }
    setActiveEvent(null);
    setPhase('idle');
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
    startCountdown,
    cancelCountdown,
    markSafe,
  };
}
