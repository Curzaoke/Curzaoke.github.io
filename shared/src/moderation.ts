export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Normalizes text aggressively to catch leetspeak, dot/dash spacing, and
 * repeated characters (e.g. "n.1.g.g.3.r" -> "niger", "f u c k" -> "fuck").
 */
function normalizeForModeration(input: string): { spaced: string; squashed: string } {
  const deAccented = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Map common leetspeak digits/symbols to letters
  const leetMap: Record<string, string> = {
    '0': 'o',
    '1': 'i',
    '!': 'i',
    '3': 'e',
    '4': 'a',
    '@': 'a',
    '5': 's',
    '$': 's',
    '7': 't',
    '8': 'b',
    '9': 'g',
  };

  let mapped = '';
  for (let i = 0; i < deAccented.length; i++) {
    const ch = deAccented[i];
    mapped += leetMap[ch] ?? ch;
  }

  const spaced = mapped.replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  // Collapse repeated letters (>2) and remove spaces for obfuscation checks
  const squashed = spaced.replace(/\s+/g, '').replace(/(.)\1{2,}/g, '$1$1');
  return { spaced, squashed };
}

/**
 * Severe slurs and hate terms blocked everywhere (singer names, notes, custom songs).
 * Stored as root patterns matched against normalized/de-obfuscated text.
 */
const SEVERE_SLUR_PATTERNS: RegExp[] = [
  /n+i+g+e*r+/,
  /n+i+g+a+/,
  /n+i+g+l+e+t/,
  /n+i+c+k+g+u+r/,
  /n+i+k+g+u+r/,
  /n+a+t+e+h+i+g+g+e+r/,
  /k+n+e+e+g+r+o+w/,
  /f+a+g+o+t/,
  /f+a+g+g+o+t/,
  /\bfag\b/,
  /\bpaki\b/,
  /\bchink\b/,
  /\bspic\b/,
  /\bkike\b/,
  /\bcoon\b/,
  /\bwetback\b/,
  /\btranny\b/,
  /\bretard(ed)?\b/,
  /\bnonce\b/,
  /\bpedo(phile)?\b/,
  /\bpaedo(phile)?\b/,
  /\bheilhitler\b/,
  /\bhitler\b/,
  /\bnazi\b/,
  /\bkkk\b/,
];

/**
 * Explicit profanity & classic karaoke prank/troll names blocked in Singer Name & DJ Notes.
 */
const SINGER_PROFANITY_AND_TROLL_PATTERNS: RegExp[] = [
  /\bfuck/,
  /\bcunt/,
  /\bshit/,
  /\bbitch/,
  /\bdick(head)?\b/,
  /\bcock(sucker)?\b/,
  /\bpussy\b/,
  /\bwanker\b/,
  /\btwat\b/,
  /\bbellend\b/,
  /\bbastard\b/,
  /\bslut\b/,
  /\bwhore\b/,
  /\bjizz\b/,
  /\bcum(shot)?\b/,
  /\bporn\b/,
  /\banal\b/,
  /\brape\b/,
  /\bmikeoxlong\b/,
  /\bmikehawk\b/,
  /\bmikehunt\b/,
  /\bbendover\b/,
  /\bhughjass\b/,
  /\bhughjanus\b/,
  /\bdixienormous\b/,
  /\bicewallowcome\b/,
  /\bicewallow\b/,
  /\bgabeitch\b/,
  /\bjennatolls\b/,
  /\bjackmehoff\b/,
  /\bphilmc(c)?rackin\b/,
  /\bseymourbutts\b/,
  /\bheydwoodjablowme\b/,
  /\bbarrymccockiner\b/,
  /\bwayneker\b/,
  /\bmoe?lester\b/,
  /\bditzy\b.*\b(cock|dick)\b/,
  /\bpenis\b/,
  /\bvagina\b/,
  /\bboobs\b/,
];

function containsPattern(text: string, patterns: RegExp[]): boolean {
  if (!text.trim()) return false;
  const { spaced, squashed } = normalizeForModeration(text);
  for (const rx of patterns) {
    if (rx.test(spaced) || rx.test(squashed)) {
      return true;
    }
  }
  return false;
}

export function moderateGuestSubmission(input: {
  singerName: string;
  songTitle: string;
  artist: string;
  notes: string;
  inLibrary: boolean;
}): ModerationResult {
  const { singerName, songTitle, artist, notes, inLibrary } = input;

  // 1. Always block severe slurs in every user-supplied field
  if (containsPattern(singerName, SEVERE_SLUR_PATTERNS)) {
    return {
      allowed: false,
      reason: 'Please enter a clean, respectful singer name.',
    };
  }
  if (containsPattern(notes, SEVERE_SLUR_PATTERNS)) {
    return {
      allowed: false,
      reason: 'Please keep notes to the DJ clean and respectful.',
    };
  }

  // Only inspect songTitle/artist for custom (non-library) requests so genuine catalog tracks pass cleanly
  if (!inLibrary) {
    if (
      containsPattern(songTitle, SEVERE_SLUR_PATTERNS) ||
      containsPattern(artist, SEVERE_SLUR_PATTERNS)
    ) {
      return {
        allowed: false,
        reason: 'This request contains blocked language and cannot be submitted.',
      };
    }
  }

  // 2. Block profanity & classic prank/troll names in Singer Name and Notes
  if (containsPattern(singerName, SINGER_PROFANITY_AND_TROLL_PATTERNS)) {
    return {
      allowed: false,
      reason: 'Please use your real first name or group name (no profanity or prank names).',
    };
  }
  if (containsPattern(notes, SINGER_PROFANITY_AND_TROLL_PATTERNS)) {
    return {
      allowed: false,
      reason: 'Please keep notes to the DJ clean and family-friendly.',
    };
  }

  // 3. Reject obvious keyboard-smash spam in singer name (e.g. "aaaaaaaaaaaa")
  if (/(.)\1{6,}/i.test(singerName)) {
    return {
      allowed: false,
      reason: 'Please enter a valid singer name.',
    };
  }

  return { allowed: true };
}

export function moderateSearchQuery(query: string): ModerationResult {
  if (containsPattern(query, SEVERE_SLUR_PATTERNS)) {
    return {
      allowed: false,
      reason: 'Search contains blocked language.',
    };
  }
  return { allowed: true };
}
