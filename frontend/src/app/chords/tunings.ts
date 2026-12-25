/**
 * Tunings and instruments for chord diagrams (#27). Standard guitar and ukulele come from
 * chords-db; half step down shows standard shapes a half step higher (they sound as written);
 * open and drop tunings get shapes worked out for their strings.
 */
import { Tuning } from '../api';
import { parseChord, semitone } from './chord';
import { chordTones } from './chord-notes';
import { GuitarVoicing } from './guitar-shapes';

export interface TuningInfo {
  id: Tuning;
  label: string;
  /** open strings, lowest (left in the diagram) first, as pitch classes */
  strings: number[];
  /** the same as MIDI note numbers (for the tuner) */
  midi: number[];
  /** short form under the diagrams, e.g. "D A D G A D" */
  notes: string;
  source: 'guitar' | 'ukulele' | 'generated';
  /** semitones the chord is moved before looking up its shape */
  shift: number;
}

/** MIDI numbers of note names with octave, e.g. "E2 A2 D3" */
const midi = (notes: string) => notes.split(' ').map((n) => {
  const m = /^([A-G][b#]?)(-?\d)$/.exec(n);
  return m ? semitone(m[1]) + 12 * (Number(m[2]) + 1) : NaN;
});

function tuning(id: Tuning, label: string, notes: string, source: TuningInfo['source'], shift = 0): TuningInfo {
  const strings = midi(notes);
  return { id, label, notes: notes.replace(/-?\d/g, ''), midi: strings, strings: strings.map((m) => m % 12), source, shift };
}

export const TUNINGS: TuningInfo[] = [
  tuning(Tuning.STANDARD, $localize`Gitarre (Standard)`, 'E2 A2 D3 G3 B3 E4', 'guitar'),
  tuning(Tuning.DROP_D, 'Drop D', 'D2 A2 D3 G3 B3 E4', 'generated'),
  tuning(Tuning.DADGAD, 'DADGAD', 'D2 A2 D3 G3 A3 D4', 'generated'),
  tuning(Tuning.OPEN_G, 'Open G', 'D2 G2 D3 G3 B3 D4', 'generated'),
  tuning(Tuning.HALF_STEP_DOWN, $localize`Halbton tiefer gestimmt`, 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4', 'guitar', 1),
  tuning(Tuning.UKULELE, 'Ukulele', 'G4 C4 E4 A4', 'ukulele'),
];

export function tuningInfo(id: Tuning | null | undefined): TuningInfo {
  return TUNINGS.find((t) => t.id === id) ?? TUNINGS[0];
}

/** Mirrored for left-handed players: the highest string on the left. */
export function mirror(v: GuitarVoicing): GuitarVoicing {
  return { ...v, frets: [...v.frets].reverse(), fingers: [...v.fingers].reverse() };
}

const MAX_SPAN = 3; // four frets under the hand
const MAX_FRET = 12;

interface Candidate {
  frets: number[]; // absolute, -1 muted
  score: number;
}

/**
 * Playable shapes of a chord on the given open strings: every chord tone (the fifth may be left
 * out of bigger chords), the bass (or the root) lowest, no muted string between sounding ones,
 * at most four fingers (a barre counts as one), within four frets. Best first.
 */
export function generateVoicings(strings: number[], name: string, max = 4): GuitarVoicing[] {
  const chord = parseChord(name);
  const tones = chord ? chordTones(chord.quality) : null;
  if (!chord || !tones) return [];
  const root = semitone(chord.root);
  if (root < 0) return [];
  const bass = chord.bass ? semitone(chord.bass) : root;
  const chordPcs = new Set(tones.map((t) => (root + t.semitones) % 12));
  chordPcs.add(bass);
  const fifth = (root + 7) % 12;
  const required = new Set([...chordPcs].filter((pc) => !(pc === fifth && chordPcs.size >= 4)));
  const minSounding = Math.min(strings.length, Math.max(3, strings.length - 2));

  const found = new Map<string, Candidate>();
  for (let base = 1; base <= MAX_FRET; base++) {
    const options = strings.map((open) => {
      const o = [-1];
      if (chordPcs.has(open % 12)) o.push(0);
      for (let f = base; f <= base + MAX_SPAN; f++) if (chordPcs.has((open + f) % 12)) o.push(f);
      return o;
    });
    const frets = new Array<number>(strings.length).fill(-1);
    const walk = (i: number) => {
      if (i === strings.length) {
        const c = judge(frets, strings, required, bass, root, minSounding);
        if (c) {
          const key = c.frets.join();
          if (!found.has(key) || found.get(key)!.score < c.score) found.set(key, c);
        }
        return;
      }
      for (const f of options[i]) {
        frets[i] = f;
        walk(i + 1);
      }
    };
    walk(0);
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, max).map((c) => toVoicing(c.frets));
}

function judge(frets: number[], strings: number[], required: Set<number>, bass: number, root: number, minSounding: number): Candidate | null {
  const sounding = frets.map((f, i) => (f < 0 ? -1 : i)).filter((i) => i >= 0);
  if (sounding.length < minSounding) return null;
  const first = sounding[0];
  const last = sounding[sounding.length - 1];
  if (last - first + 1 !== sounding.length) return null; // a muted string in between
  const pcOf = (i: number) => (strings[i] + frets[i]) % 12;
  const lowest = pcOf(first);
  // the fifth may ring below the root (all six strings of G in Open G), unless a bass is written
  const fifthBass = lowest !== bass && bass === root && lowest === (root + 7) % 12;
  if (lowest !== bass && !fifthBass) return null;
  const covered = new Set(sounding.map(pcOf));
  for (const pc of required) if (!covered.has(pc)) return null;
  const fretted = sounding.filter((i) => frets[i] > 0);
  if (fretted.length) {
    const lo = Math.min(...fretted.map((i) => frets[i]));
    const hi = Math.max(...fretted.map((i) => frets[i]));
    if (hi - lo > MAX_SPAN) return null;
    if (fingersNeeded(frets) > 4) return null;
  }
  const open = sounding.filter((i) => frets[i] === 0).length;
  const position = fretted.length ? Math.min(...fretted.map((i) => frets[i])) : 0;
  const score = sounding.length * 3 + open * 2 - position * 1.5 - fingersNeeded(frets) + (covered.has((root + 7) % 12) ? 1 : 0)
    - (fifthBass ? 4.5 : 0);
  return { frets: [...frets], score };
}

/** Fingers for a shape; the lowest fret may be one barre when no open string lies under it. */
function fingersNeeded(frets: number[]): number {
  const fretted = frets.map((f, i) => ({ f, i })).filter((x) => x.f > 0);
  if (fretted.length <= 4) return fretted.length;
  return barre(frets) ? 1 + fretted.filter((x) => x.f !== Math.min(...fretted.map((y) => y.f))).length : fretted.length;
}

/** The fret a barre lies on, or 0: the lowest fret used on 2+ strings, with no open string from there up. */
function barre(frets: number[]): number {
  const fretted = frets.filter((f) => f > 0);
  if (!fretted.length) return 0;
  const lo = Math.min(...fretted);
  const on = frets.map((f, i) => (f === lo ? i : -1)).filter((i) => i >= 0);
  if (on.length < 2) return 0;
  const last = on[on.length - 1];
  for (let i = on[0]; i < frets.length; i++) {
    if (frets[i] === 0 || (frets[i] === -1 && i < last)) return 0; // under the barre a string sounds at its fret
  }
  return lo;
}

function toVoicing(abs: number[]): GuitarVoicing {
  const fretted = abs.filter((f) => f > 0);
  const hi = fretted.length ? Math.max(...fretted) : 0;
  const lo = fretted.length ? Math.min(...fretted) : 0;
  const baseFret = hi <= 4 ? 1 : lo;
  const rel = abs.map((f) => (f <= 0 ? f : f - baseFret + 1));
  const barreFret = abs.filter((f) => f > 0).length > 4 ? barre(abs) : 0;
  const fingers = new Array<number>(abs.length).fill(0);
  let finger = barreFret ? 2 : 1;
  const order = abs.map((f, i) => ({ f, i })).filter((x) => x.f > 0 && x.f !== barreFret)
    .sort((a, b) => a.f - b.f || a.i - b.i);
  abs.forEach((f, i) => {
    if (barreFret && f === barreFret) fingers[i] = 1;
  });
  for (const x of order) fingers[x.i] = Math.min(4, finger++);
  return { frets: rel, fingers, barres: barreFret ? [barreFret - baseFret + 1] : [], baseFret };
}
