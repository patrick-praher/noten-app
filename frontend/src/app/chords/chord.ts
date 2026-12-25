/**
 * Chord names: parsing, transposition with sensible enharmonic spelling, keys and capo.
 * Pure functions – shared by the converter, the renderer and (later) the chord diagrams.
 */

export type Accidentals = 'sharp' | 'flat' | 'auto';

export interface Chord {
  root: string;     // e.g. "F#"
  quality: string;  // everything between root and bass, e.g. "m7b5"
  bass?: string;    // slash chord bass, e.g. "F#" in "D/F#"
}

const NOTE = '([A-G])([#b♯♭]?)';
const QUALITY = '((?:maj|min|mi|m|M|dim|aug|sus|add|alt|no|omit|Δ|ø|°|o|\\+|-|[0-9]|[#b♯♭](?=[0-9])|\\(|\\)|,|\\/(?=[0-9]))*)';
const CHORD_RE = new RegExp(`^${NOTE}${QUALITY}(?:\\/${NOTE})?$`);

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** For C major / A minor and unknown keys: the spelling musicians usually write. */
const NEUTRAL_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Keys written with flats (major and relative minor). */
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm']);
const SHARP_KEYS = new Set(['G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m']);

function accidental(a: string): string {
  return a === '♯' ? '#' : a === '♭' ? 'b' : a;
}

export function parseChord(text: string): Chord | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  return {
    root: m[1] + accidental(m[2]),
    quality: m[3] ?? '',
    bass: m[4] ? m[4] + accidental(m[5] ?? '') : undefined,
  };
}

export function isChord(text: string): boolean {
  return parseChord(text) !== null;
}

/** Semitone of a note name (C = 0), or -1. */
export function semitone(note: string): number {
  const base = SEMITONE[note[0]];
  if (base === undefined) return -1;
  const acc = accidental(note.slice(1));
  return (base + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;
}

function isMinor(quality: string): boolean {
  return /^(m(?!aj)|min|mi(?!n)|-)/.test(quality);
}

/** Key name of a chord or key string ("Em7" → "Em", "Bb" → "Bb"). */
export function keyOf(chordOrKey: string): string | null {
  const c = parseChord(chordOrKey);
  return c ? c.root + (isMinor(c.quality) ? 'm' : '') : null;
}

/** Whether notes in this key are written with sharps or flats; null for C / Am. */
export function spellingOfKey(key: string | null | undefined): 'sharp' | 'flat' | null {
  if (!key) return null;
  const k = keyOf(key);
  if (!k) return null;
  if (FLAT_KEYS.has(k)) return 'flat';
  if (SHARP_KEYS.has(k)) return 'sharp';
  return null;
}

function noteName(index: number, spelling: 'sharp' | 'flat' | null): string {
  const names = spelling === 'sharp' ? SHARP_NAMES : spelling === 'flat' ? FLAT_NAMES : NEUTRAL_NAMES;
  return names[((index % 12) + 12) % 12];
}

/**
 * The key a song is in after transposing, spelled the usual way (Gb major is written F#,
 * A#m is written Bbm…).
 */
export function transposeKey(key: string, steps: number): string {
  const k = keyOf(key);
  if (!k) return key;
  const minor = k.endsWith('m');
  const index = semitone(k.replace(/m$/, '')) + steps;
  const majorNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const minorNames = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];
  return (minor ? minorNames : majorNames)[((index % 12) + 12) % 12];
}

/**
 * Transposes a chord by {@code steps} semitones. {@code key} is the key after transposing and
 * decides between sharps and flats unless {@code accidentals} forces one. Text that is not a
 * chord (N.C., x2, |) is returned unchanged.
 */
export function transposeChord(text: string, steps: number, key?: string | null, accidentals: Accidentals = 'auto'): string {
  const c = parseChord(text);
  if (!c) return text;
  if (steps % 12 === 0 && accidentals === 'auto') return text;
  const spelling = accidentals === 'auto' ? spellingOfKey(key) : accidentals;
  const root = noteName(semitone(c.root) + steps, spelling);
  const bass = c.bass ? '/' + noteName(semitone(c.bass) + steps, spelling) : '';
  return root + c.quality + bass;
}

/** Open-position chord shapes a beginner can play without a full barré. */
const OPEN_SHAPES = new Set([
  'C', 'A', 'G', 'E', 'D', 'Am', 'Em', 'Dm',
  'C7', 'A7', 'G7', 'E7', 'D7', 'B7', 'Am7', 'Em7', 'Dm7', 'Cmaj7', 'Amaj7', 'Dmaj7', 'Fmaj7', 'Gmaj7',
  'Asus2', 'Asus4', 'Dsus2', 'Dsus4', 'Esus4', 'Cadd9', 'Gsus4', 'A7sus4', 'E7sus4',
]);

function isOpenShape(chord: string, easyF: boolean): boolean {
  const c = parseChord(chord);
  if (!c) return true; // N.C. and friends don't need a shape
  const shape = c.root + c.quality;
  return OPEN_SHAPES.has(shape) || (easyF && shape === 'F');
}

/**
 * Share of chords that are open shapes when played with this capo (0–1). With easyF the F counts
 * as open (a per-user preference): many players use the small F (xx3211) instead of the barré.
 */
export function openShapeRatio(chords: string[], capo: number, easyF = true): number {
  const real = chords.filter(isChord);
  if (!real.length) return 1;
  // shapes are named with sharps, like the shape set (and every chord chart)
  const open = real.filter((c) => isOpenShape(transposeChord(c, -capo, null, 'sharp'), easyF)).length;
  return open / real.length;
}

/**
 * Capo position (1–7) that turns the most chords into open shapes, if it is clearly better
 * than playing without capo; otherwise null. Lower frets win ties.
 */
export function suggestCapo(chords: string[], easyF = true): number | null {
  const unique = [...new Set(chords)];
  const base = openShapeRatio(unique, 0, easyF);
  let best: number | null = null;
  let bestRatio = base;
  for (let capo = 1; capo <= 7; capo++) {
    const ratio = openShapeRatio(unique, capo, easyF);
    if (ratio > bestRatio + 0.0001) {
      best = capo;
      bestRatio = ratio;
    }
  }
  return best !== null && bestRatio >= 0.75 && bestRatio - base >= 0.2 ? best : null;
}

/**
 * A simple chord for beginners (#26): the triad of a chord, without extensions, suspensions and
 * bass note. Cmaj9 → C, Am7 → Am, D7sus4 → D, G/B → G, Bm7b5 → Bdim. Not a chord: unchanged.
 */
export function simplifyChord(text: string): string {
  const chord = parseChord(text);
  if (!chord) return text;
  const q = chord.quality.replace(/[()\s]/g, '');
  let triad = '';
  if (/^(dim|°|o(?![a-z])|ø|m7b5|m7-5|mi7b5|min7b5)/.test(q)) triad = 'dim';
  else if (/^(aug|\+(?!\d)|\+$)/.test(q)) triad = 'aug';
  else if (/^(m(?!aj)|min|mi(?!n)|-)/.test(q)) triad = 'm';
  return chord.root + triad;
}
