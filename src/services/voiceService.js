/**
 * Voice Synthesis & Voice SOS Trigger Configuration (Phase 1)
 *
 * Strictly listens ONLY in the user's selected voice language (default: English en-IN).
 * Uses Web Speech API (SpeechSynthesis + SpeechRecognition) with honest capability
 * checks and gender-hint matching across available device voices.
 */

export const VOICE_LANGUAGES = [
  { code: 'en-IN', label: 'English (India)', short: 'English' },
  { code: 'en-US', label: 'English (US)', short: 'English (US)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)', short: 'हिन्दी' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)', short: 'ಕನ್ನಡ' },
];

export const DEFAULT_VOICE_KEYWORDS = {
  'en-IN': ['help', 'sos', 'emergency', 'save me'],
  'en-US': ['help', 'sos', 'emergency', 'save me'],
  'hi-IN': ['मदद', 'बचाओ', 'आपातकाल', 'एसओएस'],
  'kn-IN': ['ಸಹಾಯ', 'ಕಾಪಾಡಿ', 'ತುರ್ತು', 'ಎಸ್ಒಎಸ್'],
};

const FEMALE_HINTS = [
  'female', 'woman', 'veena', 'lekha', 'heera', 'kalpana', 'aditi', 'priya',
  'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'zira', 'aria',
  'jenny', 'sonia', 'neerja', 'kavya', 'swara', 'sapna',
];

const MALE_HINTS = [
  'male', 'man', 'rishi', 'ravi', 'hemant', 'prabhat', 'madhur', 'gagan',
  'daniel', 'alex', 'fred', 'george', 'david', 'mark', 'guy', 'ryan', 'arjun',
];

export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function getAvailableVoices() {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices() || [];
}

function scoreVoiceGender(voiceName, targetGender) {
  const lower = (voiceName || '').toLowerCase();
  if (targetGender === 'any') return 1;
  const hints = targetGender === 'female' ? FEMALE_HINTS : MALE_HINTS;
  const opposite = targetGender === 'female' ? MALE_HINTS : FEMALE_HINTS;
  if (hints.some((h) => lower.includes(h))) return 3;
  if (opposite.some((h) => lower.includes(h))) return -1;
  return 0;
}

export function pickVoice(voiceLanguage = 'en-IN', voiceGender = 'female') {
  const voices = getAvailableVoices();
  if (!voices.length) return null;

  const langPrefix = voiceLanguage.split('-')[0].toLowerCase();
  const exact = voices.filter((v) => v.lang.toLowerCase() === voiceLanguage.toLowerCase());
  const sameBase = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const candidates = exact.length ? exact : sameBase;

  if (!candidates.length) return null;

  return [...candidates].sort(
    (a, b) => scoreVoiceGender(b.name, voiceGender) - scoreVoiceGender(a.name, voiceGender)
  )[0];
}

export function speakText(text, { voiceLanguage = 'en-IN', voiceGender = 'female', rate = 1 } = {}) {
  if (!isSpeechSynthesisSupported() || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voiceLanguage;
    utterance.rate = rate;
    const chosen = pickVoice(voiceLanguage, voiceGender);
    if (chosen) utterance.voice = chosen;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function getSampleTextForVoiceLang(voiceLanguage) {
  if (voiceLanguage === 'hi-IN') {
    return 'SafeHer वॉइस असिस्टेंट तैयार है। आपातकाल में SOS दबाएं या अपना ट्रिगर शब्द बोलें।';
  }
  if (voiceLanguage === 'kn-IN') {
    return 'SafeHer ಧ್ವನಿ ಸಹಾಯಕ ಸಿದ್ಧವಾಗಿದೆ. ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ SOS ಒತ್ತಿ ಅಥವಾ ಟ್ರಿಗರ್ ಪದ ಹೇಳಿ.';
  }
  return 'SafeHer voice assistant is ready. Tap SOS or speak your trigger phrase in an emergency.';
}

export function getCountdownCue(secondsLeft, voiceLanguage) {
  if (voiceLanguage === 'hi-IN') {
    return `${secondsLeft} सेकंड में SOS शुरू होगा। रद्द करने के लिए कैंसल दबाएं।`;
  }
  if (voiceLanguage === 'kn-IN') {
    return `${secondsLeft} ಸೆಕೆಂಡಿನಲ್ಲಿ SOS ಆರಂಭವಾಗುತ್ತದೆ. ರದ್ದುಮಾಡಲು ಕ್ಯಾನ್ಸಲ್ ಒತ್ತಿ.`;
  }
  return `Starting SOS in ${secondsLeft} seconds. Tap cancel if this is a false alarm.`;
}

export function getActiveCue(voiceLanguage) {
  if (voiceLanguage === 'hi-IN') {
    return 'SOS सक्रिय है। लाइव लोकेशन रिकॉर्ड हो रही है।';
  }
  if (voiceLanguage === 'kn-IN') {
    return 'SOS ಸಕ್ರಿಯವಾಗಿದೆ. ಲೈವ್ ಸ್ಥಳ ದಾಖಲಾಗುತ್ತಿದೆ.';
  }
  return 'SOS is active. Live GPS location is being recorded.';
}
