import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_VOICE_KEYWORDS,
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
} from '../services/voiceService';

/**
 * Listens for SOS trigger phrases STRICTLY in the user's selected voiceLanguage.
 * Never switches languages automatically or forces Hindi.
 */
export function useVoiceSOS({ enabled, voiceLanguage = 'en-IN', keywords, onTrigger }) {
  const supported = isSpeechRecognitionSupported();
  const [listening, setListening] = useState(false);
  const [lastHeard, setLastHeard] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const activeWantedRef = useRef(false);
  const onTriggerRef = useRef(onTrigger);

  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  const stop = useCallback(() => {
    activeWantedRef.current = false;
    setListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    if (!supported) {
      setError('unsupported');
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    stop();
    setError('');
    activeWantedRef.current = true;

    const phrases = (
      Array.isArray(keywords) && keywords.length
        ? keywords
        : DEFAULT_VOICE_KEYWORDS[voiceLanguage] || DEFAULT_VOICE_KEYWORDS['en-IN']
    ).map((p) => p.toLowerCase().trim());

    const recognition = new Ctor();
    recognition.lang = voiceLanguage; // Strict single-language recognition
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setListening(true);
    };

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = (event.results[i][0]?.transcript || '').toLowerCase().trim();
        if (!transcript) continue;
        setLastHeard(transcript);
        const matched = phrases.find((phrase) => phrase && transcript.includes(phrase));
        if (matched) {
          stop();
          onTriggerRef.current?.(matched);
          return;
        }
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone permission denied.');
        stop();
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setError(`Voice listener error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      if (activeWantedRef.current) {
        // Gentle restart while user wants continuous listening
        setTimeout(() => {
          if (activeWantedRef.current && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              setListening(false);
            }
          }
        }, 450);
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      setError(err?.message || 'Unable to start voice listener.');
      setListening(false);
    }
  }, [supported, voiceLanguage, keywords, stop]);

  useEffect(() => {
    if (enabled && supported) {
      start();
    } else {
      stop();
    }
    return stop;
  }, [enabled, supported, voiceLanguage, start, stop]);

  return {
    supported,
    listening,
    lastHeard,
    error,
    start,
    stop,
  };
}
