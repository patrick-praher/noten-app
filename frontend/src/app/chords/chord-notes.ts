/**
 * Which notes a chord name contains: intervals from the quality, spelled correctly from the
 * root (F#m7b5 → F# A C E, Cdim7 → C Eb Gb Bbb), and a keyboard voicing with inversions.
 */
import { parseChord, semitone } from './chord';

export interface Tone {
  /** semitones above the root (may exceed 12 for 9, 11, 13) */
  semitones: number;
  /** scale degree it is spelled as: 1, 3, 5, 7, 9 … (2/4 for sus, 6 for sixths) */
  degree: number;
}

const DEGREE_SEMITONES: Record<number, number> = { 2: 2, 4: 5, 6: 9, 9: 14, 11: 17, 13: 21 };

/** Tones of a chord quality (the part after the root), or null when it is not understood. */
export function chordTones(quality: string): Tone[] | null {
  let s = quality.replace(/[()\s,]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b')
    .replace(/^Δ$/, 'maj7').replace(/Δ/, 'maj')
    .replace(/^ø7?/, 'm7b5')
    .replace(/^[°o]/, 'dim')
    .replace(/^(min|mi|-)/, 'm')
    .replace(/^mM/, 'mmaj')
    .replace(/^M/, 'maj')
    .replace(/^\+/, 'aug')
    .replace(/6\/9/, '69');

  let third: Tone | null = { semitones: 4, degree: 3 };
  let fifth: Tone | null = { semitones: 7, degree: 5 };
  let seventh: number | null = null;
  const extra = new Map<number, number>(); // degree → semitones
  let dim = false;

  if (s.startsWith('mmaj')) { third = { semitones: 3, degree: 3 }; s = s.slice(1); }
  else if (/^m(?!aj)/.test(s)) { third = { semitones: 3, degree: 3 }; s = s.slice(1); }
  else if (s.startsWith('dim')) { third = { semitones: 3, degree: 3 }; fifth = { semitones: 6, degree: 5 }; dim = true; s = s.slice(3); }
  else if (s.startsWith('aug')) { fifth = { semitones: 8, degree: 5 }; s = s.slice(3); }

  let majorSeventh = false;
  if (s.startsWith('maj')) { majorSeventh = true; s = s.slice(3); }
  const seventhOf = () => (majorSeventh ? 11 : dim ? 9 : 10);

  const num = /^(69|13|11|9|7|6|5|4|2)/.exec(s);
  if (num) {
    s = s.slice(num[1].length);
    switch (num[1]) {
      case '5': third = null; break;
      case '6': extra.set(6, 9); break;
      case '69': extra.set(6, 9); extra.set(9, 14); break;
      case '7': seventh = seventhOf(); break;
      case '9': seventh = seventhOf(); extra.set(9, 14); break;
      case '11': seventh = seventhOf(); extra.set(9, 14); extra.set(11, 17); break;
      case '13': seventh = seventhOf(); extra.set(9, 14); extra.set(13, 21); break;
      case '2': third = { semitones: 2, degree: 2 }; break;
      case '4': third = { semitones: 5, degree: 4 }; break;
    }
  }

  while (s) {
    let m: RegExpExecArray | null;
    if ((m = /^sus([24])?/.exec(s))) {
      third = m[1] === '2' ? { semitones: 2, degree: 2 } : { semitones: 5, degree: 4 };
    } else if ((m = /^(?:add|\/)?([b#+-]?)(13|11|9|6|4|2)/.exec(s))) {
      const degree = Number(m[2]);
      extra.set(degree, DEGREE_SEMITONES[degree] + (m[1] === 'b' || m[1] === '-' ? -1 : m[1] ? 1 : 0));
    } else if ((m = /^([b#+-])5/.exec(s))) {
      fifth = { semitones: m[1] === 'b' || m[1] === '-' ? 6 : 8, degree: 5 };
    } else if ((m = /^\+/.exec(s))) {
      fifth = { semitones: 8, degree: 5 };
    } else if ((m = /^alt/.exec(s))) {
      seventh ??= 10;
      fifth = { semitones: 8, degree: 5 };
      extra.set(9, 13);
    } else if ((m = /^(?:no|omit)([35])/.exec(s))) {
      if (m[1] === '3') third = null; else fifth = null;
    } else if ((m = /^maj7/.exec(s))) {
      seventh = 11;
    } else {
      return null;
    }
    s = s.slice(m[0].length);
  }

  const tones: Tone[] = [{ semitones: 0, degree: 1 }];
  if (third) tones.push(third);
  if (fifth) tones.push(fifth);
  if (seventh !== null) tones.push({ semitones: seventh, degree: 7 });
  for (const [degree, semitones] of extra) tones.push({ semitones, degree });
  return tones.sort((a, b) => a.semitones - b.semitones);
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Note name of a tone above a root, spelled by its degree ("Eb" + minor third → "Gb"). */
export function spell(root: string, tone: Tone): string {
  const letter = LETTERS[(LETTERS.indexOf(root[0]) + tone.degree - 1) % 7];
  let diff = (((semitone(root) + tone.semitones - NATURAL[letter]) % 12) + 12) % 12;
  if (diff > 6) diff -= 12;
  return letter + (diff > 0 ? '#'.repeat(diff) : 'b'.repeat(-diff));
}

export interface PianoVoicing {
  /** keys pressed, as semitones above the C at the left edge of the keyboard */
  keys: number[];
  /** the slash chord's bass key, also in keys */
  bass?: number;
  /** note names, lowest first */
  names: string[];
  /** number of inversions this chord has (cycling wraps around) */
  inversions: number;
  /** white keys to draw from the left C: 14 (two octaves) or 21 */
  octaves: 2 | 3;
}

/**
 * A close voicing of the chord in root position or an inversion; a slash chord's bass sits in
 * the octave below. Extensions above two octaves fold down when that note is not there yet.
 */
export function pianoVoicing(name: string, inversion = 0): PianoVoicing | null {
  const chord = parseChord(name);
  const tones = chord && chordTones(chord.quality);
  if (!chord || !tones) return null;
  const rootPc = semitone(chord.root);
  const bassPc = chord.bass ? semitone(chord.bass) : -1;
  const offset = rootPc + (bassPc >= 0 ? 12 : 0);
  const limit = bassPc >= 0 ? 35 : 23;

  const notes = tones.map((t) => ({ key: offset + t.semitones, name: spell(chord.root, t) }));
  // a slash chord's bass already fixes the voicing
  const inversions = bassPc >= 0 ? 1 : Math.min(tones.length, 4);
  const shift = ((inversion % inversions) + inversions) % inversions;
  for (let i = 0; i < shift; i++) notes[i].key += 12;
  for (const n of notes) {
    while (n.key > limit && !notes.some((o) => o !== n && o.key === n.key - 12)) n.key -= 12;
  }
  if (bassPc >= 0) notes.push({ key: bassPc, name: chord.bass! });
  notes.sort((a, b) => a.key - b.key);

  const top = notes[notes.length - 1].key;
  return {
    keys: notes.map((n) => n.key),
    bass: bassPc >= 0 ? bassPc : undefined,
    names: notes.map((n) => n.name),
    inversions,
    octaves: top < 24 ? 2 : 3,
  };
}
