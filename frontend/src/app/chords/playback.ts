/**
 * How a chord sheet is shown: from the chords as written to what the guitarist plays.
 *
 * Chords in the source are written for the song's own capo ({capo} directive, e.g. "Capo 3"
 * on tab sites): they are shapes. The sounding key is written + song capo + transpose; with the
 * player's capo the displayed shapes are sounding − capo.
 */
import { Accidentals, isChord, keyOf, simplifyChord, transposeChord, transposeKey } from './chord';
import { chordsOf, mapChords, Song } from './chordpro';

export interface Playback {
  song: Song;
  /** key the chords are written in (piece key, {key} directive or first chord) */
  writtenKey: string | null;
  soundingKey: string | null;
  /** key of the shapes played with the capo (= soundingKey without capo) */
  shapeKey: string | null;
  songCapo: number;
  capo: number;
  /** all chords as they sound (for capo suggestions) */
  soundingChords: string[];
  /** each chord once, as played on the guitar (shapes with the capo) */
  guitarChords: string[];
  /** each chord once, as it sounds, in the chosen spelling (for the piano) */
  pianoChords: string[];
}

export function playback(source: Song, pieceKey: string | undefined, transpose: number,
                         capo: number | null, accidentals: Accidentals, simplify = false): Playback {
  const simple = (c: string) => (simplify ? simplifyChord(c) : c);
  const songCapo = Math.max(0, Math.min(11, Number(source.meta['capo']) || 0));
  const usedCapo = capo ?? songCapo;
  const written = chordsOf(source);
  const writtenKey = keyOf(pieceKey ?? '') ?? keyOf(source.meta['key'] ?? '') ?? (written.length ? keyOf(written[0]) : null);
  const soundingSteps = songCapo + transpose;
  const soundingKey = writtenKey ? transposeKey(writtenKey, soundingSteps) : null;
  const shapeKey = soundingKey ? transposeKey(soundingKey, -usedCapo) : null;
  const shapeSteps = soundingSteps - usedCapo;
  const song = mapChords(source, (c) => simple(transposeChord(c, shapeSteps, shapeKey, accidentals)));
  return {
    song,
    writtenKey,
    soundingKey,
    shapeKey,
    songCapo,
    capo: usedCapo,
    soundingChords: written.map((c) => simple(transposeChord(c, soundingSteps, soundingKey, 'sharp'))),
    guitarChords: unique(chordsOf(song).filter(isChord)),
    pianoChords: unique(written.filter(isChord).map((c) => simple(transposeChord(c, soundingSteps, soundingKey, accidentals)))),
  };
}

function unique(chords: string[]): string[] {
  return [...new Set(chords)];
}
