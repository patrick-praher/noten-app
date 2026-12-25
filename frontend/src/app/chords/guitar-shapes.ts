/**
 * Guitar voicings for chord names, looked up in chords-db (MIT, © 2016 David Rubert,
 * https://github.com/tombatossals/chords-db). The data is loaded lazily: it is 240 kB.
 */
import { parseChord, semitone } from './chord';

export interface GuitarVoicing {
  /** low E to high E; -1 muted, 0 open, n = n-th fret counted from baseFret */
  frets: number[];
  fingers: number[];
  /** frets (relative, like frets) played with a barre */
  barres: number[];
  baseFret: number;
}

export interface GuitarDb {
  chords: Record<string, { key: string; suffix: string; positions: GuitarVoicing[] }[]>;
}

export interface GuitarLookup {
  voicings: GuitarVoicing[];
  /** for a slash chord without its own shape: the bass to add, shapes are of the chord above */
  bassOnly?: string;
}

/** chords-db key names: the guitar file uses Csharp/Fsharp, the ukulele file Db/Gb */
const DB_KEYS = [['C'], ['Csharp', 'Db'], ['D'], ['Eb'], ['E'], ['F'], ['Fsharp', 'Gb'], ['G'], ['Ab'], ['A'], ['Bb'], ['B']];
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

let loading: Promise<GuitarDb> | undefined;
let loadingUkulele: Promise<GuitarDb> | undefined;

export function loadGuitarDb(): Promise<GuitarDb> {
  loading ??= import('@tombatossals/chords-db/lib/guitar.json').then((m) => (m.default ?? m) as unknown as GuitarDb);
  return loading;
}

/** Ukulele shapes (G C E A), same format (#27). */
export function loadUkuleleDb(): Promise<GuitarDb> {
  loadingUkulele ??= import('@tombatossals/chords-db/lib/ukulele.json').then((m) => (m.default ?? m) as unknown as GuitarDb);
  return loadingUkulele;
}

/** chords-db suffix for a chord quality ("" → major, "m7b5", "maj7" …) */
export function dbSuffix(quality: string): string {
  const q = quality.replace(/[()\s,]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b')
    .replace(/^Δ$/, 'maj7').replace(/Δ/, 'maj')
    .replace(/^ø7?$/, 'm7b5')
    .replace(/^[°o]/, 'dim')
    .replace(/^(min|mi|-)/, 'm')
    .replace(/^m(M|maj|\/maj)/, 'mmaj')
    .replace(/^M/, 'maj')
    .replace(/^\+$/, 'aug')
    .replace(/6\/9|6add9/, '69');
  const aliases: Record<string, string> = {
    '': 'major', maj: 'major', m: 'minor', sus: 'sus4', '2': 'sus2', '4': 'sus4', add2: 'add9', madd2: 'madd9',
    '+7': 'aug7', '7+': 'aug7', '7#5': 'aug7', '7+5': 'aug7', '7sus': '7sus4', 'm7-5': 'm7b5', '7-5': '7b5',
    '7-9': '7b9', '7+9': '7#9', 'add9': 'add9', 'majadd9': 'add9',
  };
  return aliases[q] ?? q;
}

function variants(note: string): string[] {
  const pc = semitone(note);
  return [...new Set([note, SHARP[pc], FLAT[pc]])];
}

/** Shapes for a chord name, or null when chords-db has none (the name alone is shown then). */
export function guitarVoicings(db: GuitarDb, name: string): GuitarLookup | null {
  const chord = parseChord(name);
  if (!chord) return null;
  const pc = semitone(chord.root);
  if (pc < 0) return null;
  const entries = DB_KEYS[pc].map((k) => db.chords[k]).find(Boolean) ?? [];
  const suffix = dbSuffix(chord.quality);
  const find = (s: string) => entries.find((e) => e.suffix === s)?.positions;

  if (chord.bass) {
    const prefix = suffix === 'major' ? '' : suffix === 'minor' ? 'm' : suffix;
    for (const bass of variants(chord.bass)) {
      const shapes = find(`${prefix}/${bass}`);
      if (shapes?.length) return { voicings: shapes };
    }
  }
  const shapes = find(suffix) ?? (suffix === '5' ? powerChords(pc) : undefined);
  if (!shapes?.length) return null;
  return chord.bass ? { voicings: shapes, bassOnly: chord.bass } : { voicings: shapes };
}

/** chords-db has no power chords: root on the low E and on the A string. */
function powerChords(pc: number): GuitarVoicing[] {
  const shape = (string: 0 | 1): GuitarVoicing => {
    const fret = (pc - (string === 0 ? 4 : 9) + 12) % 12;
    const abs = [fret, fret + 2, fret + 2];
    const frets = [-1, -1, -1, -1, -1, -1];
    const fingers = [0, 0, 0, 0, 0, 0];
    const base = fret <= 2 ? 1 : fret;
    abs.forEach((f, i) => {
      frets[string + i] = base === 1 ? f : f - base + 1;
      fingers[string + i] = f === 0 ? 0 : [1, 3, 4][i];
    });
    return { frets, fingers, barres: [], baseFret: base };
  };
  return [shape(0), shape(1)];
}
