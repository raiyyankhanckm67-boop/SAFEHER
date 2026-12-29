/**
 * Voice Synthesis & Voice SOS Trigger Service
 *
 * Strictly listens ONLY in the user's selected voice language (default: English en-IN).
 * Selects voices accurately by language and gender using word-boundary name matching,
 * prefers high-quality/natural voices, waits for `voiceschanged`, and NEVER silently
 * plays a male voice when female is requested (returns honest fallback metadata).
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

const FEMALE_NAME_HINTS = [
  'female', 'woman', 'girl',
  // Global / English
  'aria', 'ava', 'allison', 'amanda', 'amy', 'anna', 'catherine', 'clara',
  'cora', 'elena', 'emma', 'evelyn', 'fiona', 'grace', 'hazel', 'isabella',
  'jenny', 'joanna', 'julia', 'karen', 'kate', 'kendra', 'kimberly', 'libby',
  'linda', 'maya', 'melissa', 'michelle', 'moira', 'monica', 'nancy', 'natasha',
  'nicole', 'nicky', 'nora', 'olivia', 'rachel', 'rebecca', 'salli', 'samantha',
  'sara', 'sarah', 'serena', 'sonia', 'susan', 'tessa', 'vicki', 'victoria',
  'zira', 'zoe',
  // Indian (en-IN / hi-IN / kn-IN)
  'aditi', 'ananya', 'anjali', 'aarohi', 'bharti', 'divya', 'gauri', 'geeta',
  'heera', 'indu', 'isha', 'jaya', 'kajal', 'kalpana', 'kaveri', 'kavya',
  'lakshmi', 'lekha', 'meera', 'meenakshi', 'nandini', 'neerja', 'neha',
  'nirmala', 'padma', 'pallavi', 'pooja', 'priya', 'radha', 'rani', 'rekha',
  'rishika', 'sangeeta', 'sapna', 'shruti', 'sita', 'soumya', 'suhani',
  'swara', 'tanya', 'tara', 'uma', 'vani', 'veena', 'vidya',
];

const MALE_NAME_HINTS = [
  'male', 'man', 'boy',
  // Global / English
  'aaron', 'adam', 'alex', 'andrew', 'arthur', 'benjamin', 'brian',
  'christopher', 'daniel', 'david', 'edward', 'eric', 'fred', 'george',
  'gordon', 'guy', 'henry', 'james', 'john', 'jonathan', 'joseph', 'joshua',
  'justin', 'kevin', 'liam', 'lucas', 'mark', 'matthew', 'michael', 'nathan',
  'oliver', 'paul', 'peter', 'richard', 'robert', 'ryan', 'sam', 'samuel',
  'sean', 'stephen', 'thomas', 'timothy', 'william',
  // Indian (en-IN / hi-IN / kn-IN)
  'amit', 'anil', 'arjun', 'ashok', 'deepak', 'gagan', 'harish', 'hemant',
  'keshav', 'kumar', 'madhur', 'manoj', 'mohit', 'nitin', 'prabhat', 'raj',
  'rajesh', 'ravi', 'rishi', 'rohan', 'sanjay', 'suresh', 'surya', 'vikram',
  'vivek', 'yash',
];

const FEMALE_REGEX = new RegExp(`\\b(${FEMALE_NAME_HINTS.join('|')})\\b`, 'i');
const MALE_REGEX = new RegExp(`\\b(${MALE_NAME_HINTS.join('|')})\\b`, 'i');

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

/**
 * Subscribes safely to `voiceschanged` without clobbering other listeners.
 * Also runs a brief fallback check for browsers where `voiceschanged` is flaky.
 */
export function subscribeVoicesChanged(onVoices) {
  if (!isSpeechSynthesisSupported()) return () => {};

  const emit = () => {
    onVoices(getAvailableVoices());
  };

  emit();
  window.speechSynthesis.addEventListener?.('voiceschanged', emit);

  let checks = 0;
  const timer = setInterval(() => {
    checks += 1;
    const list = getAvailableVoices();
    if (list.length > 0 || checks >= 8) {
      emit();
      clearInterval(timer);
    }
  }, 250);

  return () => {
    window.speechSynthesis.removeEventListener?.('voiceschanged', emit);
    clearInterval(timer);
  };
}

/**
 * Waits briefly for browser voices to finish loading before speaking or listing.
 */
export function waitForVoices(timeoutMs = 1500) {
  if (!isSpeechSynthesisSupported()) return Promise.resolve([]);
  const existing = getAvailableVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', handleChange);
      clearTimeout(timer);
      resolve(getAvailableVoices());
    };
    const handleChange = () => {
      if (getAvailableVoices().length > 0) finish();
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', handleChange);
    const timer = setTimeout(finish, timeoutMs);
  });
}

/**
 * Classifies a voice's likely gender using word boundaries so "Samantha" never
 * matches "man" and "Female" never matches "male".
 */
export function detectVoiceGender(voiceOrName) {
  const name = typeof voiceOrName === 'string' ? voiceOrName : voiceOrName?.name || '';
  const lower = name.toLowerCase();

  // Explicit platform labels take highest priority
  if (/\bfemale\b|\bwoman\b/i.test(lower)) return 'female';
  if (/\bmale\b|\bman\b/i.test(lower)) return 'male';

  // Known Chrome/Android built-in voices whose names don't include gender words
  if (lower === 'google us english' || lower.startsWith('google us english ')) return 'female';
  if (lower.includes('google हिन्दी') || lower.includes('google हिंदी')) return 'female';
  if (lower.includes('google uk english female')) return 'female';
  if (lower.includes('google uk english male')) return 'male';

  if (FEMALE_REGEX.test(lower)) return 'female';
  if (MALE_REGEX.test(lower)) return 'male';

  return 'unknown';
}

export function getVoiceQualityScore(voice) {
  const lower = String(voice?.name || '').toLowerCase();
  let score = 0;
  if (lower.includes('natural') || lower.includes('neural')) score += 6;
  if (lower.includes('online') || lower.includes('wavenet') || lower.includes('studio')) score += 4;
  if (lower.includes('enhanced') || lower.includes('premium') || lower.includes('siri')) score += 3;
  if (lower.includes('google')) score += 2;
  if (voice && voice.localService === false) score += 1;
  if (lower.includes('compact') || lower.includes('espeak') || lower.includes('festival') || lower.includes('flite')) {
    score -= 3;
  }
  return score;
}

export function isNaturalVoice(voice) {
  const lower = String(voice?.name || '').toLowerCase();
  return (
    lower.includes('natural') ||
    lower.includes('neural') ||
    lower.includes('enhanced') ||
    lower.includes('premium')
  );
}

/**
 * Resolves the best voice for the requested language and gender.
 * Never silently hides a gender fallback — returns explicit `fallbackUsed` and `reason`.
 */
export function resolveVoiceSelection(
  voiceLanguage = 'en-IN',
  voiceGender = 'female',
  voicesInput = null,
  preferredVoiceURI = ''
) {
  const voices = Array.isArray(voicesInput) ? voicesInput : getAvailableVoices();
  if (!voices.length) {
    return {
      voice: null,
      matchedGender: 'none',
      exactGenderMatch: false,
      fallbackUsed: false,
      reason: 'no_voices',
      langVoices: [],
    };
  }

  const targetLang = String(voiceLanguage || 'en-IN').toLowerCase();
  const baseLang = targetLang.split('-')[0];

  const exactLangVoices = voices.filter(
    (v) => String(v.lang || '').toLowerCase().replace('_', '-') === targetLang
  );
  const baseLangVoices = voices.filter((v) =>
    String(v.lang || '').toLowerCase().replace('_', '-').startsWith(`${baseLang}-`) ||
    String(v.lang || '').toLowerCase() === baseLang
  );

  const pool = baseLangVoices.length ? baseLangVoices : exactLangVoices;
  if (!pool.length) {
    return {
      voice: null,
      matchedGender: 'none',
      exactGenderMatch: false,
      fallbackUsed: true,
      reason: 'no_lang_voice',
      langVoices: [],
    };
  }

  const annotate = (v) => ({
    voice: v,
    gender: detectVoiceGender(v),
    exactLocale: String(v.lang || '').toLowerCase().replace('_', '-') === targetLang,
    quality: getVoiceQualityScore(v),
  });

  const annotated = pool.map(annotate);
  const sortBest = (a, b) => {
    if (a.exactLocale !== b.exactLocale) return a.exactLocale ? -1 : 1;
    if (a.quality !== b.quality) return b.quality - a.quality;
    return String(a.voice.name || '').localeCompare(String(b.voice.name || ''));
  };

  // Manual override if user picked a specific voice from the dropdown for this language
  if (preferredVoiceURI) {
    const manual = annotated.find((item) => item.voice.voiceURI === preferredVoiceURI);
    if (manual) {
      const genderOk = voiceGender === 'any' || manual.gender === voiceGender;
      return {
        voice: manual.voice,
        matchedGender: manual.gender,
        exactGenderMatch: genderOk,
        fallbackUsed: !genderOk,
        reason: genderOk ? 'ok' : 'gender_unavailable',
        langVoices: [...annotated].sort(sortBest).map((i) => i.voice),
      };
    }
  }

  if (voiceGender === 'any') {
    const sorted = [...annotated].sort(sortBest);
    const chosen = sorted[0];
    return {
      voice: chosen.voice,
      matchedGender: chosen.gender,
      exactGenderMatch: true,
      fallbackUsed: false,
      reason: 'ok',
      langVoices: sorted.map((i) => i.voice),
    };
  }

  // Strictly prioritize voices matching the requested gender (even across en-IN / en-GB / en-US)
  // so we never pick a male en-IN voice when a real female English voice is available.
  const exactGenderMatches = annotated.filter((i) => i.gender === voiceGender).sort(sortBest);
  if (exactGenderMatches.length > 0) {
    const chosen = exactGenderMatches[0];
    const sortedList = [
      ...exactGenderMatches,
      ...annotated.filter((i) => i.gender !== voiceGender).sort(sortBest),
    ];
    return {
      voice: chosen.voice,
      matchedGender: chosen.gender,
      exactGenderMatch: true,
      fallbackUsed: false,
      reason: 'ok',
      langVoices: sortedList.map((i) => i.voice),
    };
  }

  // Requested gender is NOT available on this device for this language.
  // Prefer neutral/unknown over opposite gender, and ALWAYS report `fallbackUsed: true`.
  const neutralVoices = annotated.filter((i) => i.gender === 'unknown').sort(sortBest);
  const oppositeVoices = annotated.filter((i) => i.gender !== 'unknown').sort(sortBest);
  const fallbackPool = neutralVoices.length ? [...neutralVoices, ...oppositeVoices] : oppositeVoices;
  const chosen = fallbackPool[0];

  return {
    voice: chosen.voice,
    matchedGender: chosen.gender,
    exactGenderMatch: false,
    fallbackUsed: true,
    reason: 'gender_unavailable',
    langVoices: fallbackPool.map((i) => i.voice),
  };
}

const VOICE_OVERRIDE_PREFIX = 'safeher_voice_override_';

export function getSavedVoiceOverride(voiceLanguage = 'en-IN', voiceGender = 'female') {
  try {
    return localStorage.getItem(`${VOICE_OVERRIDE_PREFIX}${voiceLanguage}_${voiceGender}`) || '';
  } catch {
    return '';
  }
}

export function setSavedVoiceOverride(voiceLanguage = 'en-IN', voiceGender = 'female', voiceURI = '') {
  try {
    const key = `${VOICE_OVERRIDE_PREFIX}${voiceLanguage}_${voiceGender}`;
    if (!voiceURI) localStorage.removeItem(key);
    else localStorage.setItem(key, voiceURI);
  } catch {
    // Ignore storage issues
  }
}

export function pickVoice(voiceLanguage = 'en-IN', voiceGender = 'female', preferredVoiceURI = '') {
  const override = preferredVoiceURI || getSavedVoiceOverride(voiceLanguage, voiceGender);
  return resolveVoiceSelection(voiceLanguage, voiceGender, null, override).voice;
}

export async function speakText(
  text,
  { voiceLanguage = 'en-IN', voiceGender = 'female', rate = 1, preferredVoiceURI = '' } = {}
) {
  if (!isSpeechSynthesisSupported() || !text) {
    return { spoken: false, voice: null, matchedGender: 'none', fallbackUsed: false, reason: 'unsupported' };
  }

  const voices = await waitForVoices(1500);
  const override = preferredVoiceURI || getSavedVoiceOverride(voiceLanguage, voiceGender);
  const selection = resolveVoiceSelection(voiceLanguage, voiceGender, voices, override);

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    // Use chosen voice's own locale so the browser doesn't override our voice back to a male default
    utterance.lang = selection.voice?.lang || voiceLanguage;
    utterance.rate = rate;
    if (selection.voice) {
      utterance.voice = selection.voice;
    }
    window.speechSynthesis.speak(utterance);
    return {
      spoken: true,
      ...selection,
    };
  } catch {
    return {
      spoken: false,
      ...selection,
      reason: 'error',
    };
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
