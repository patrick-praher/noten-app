/**
 * How a chord sheet is shown: from the chords as written to what the guitarist plays.
 *
 * Chords in the source are written for the song's own capo ({capo} directive, e.g. "Capo 3"
 * on tab sites): they are shapes. The sounding key is written + song capo + transpose; with the
 * player's capo the displayed shapes are sounding − capo.
 */
import { Accidentals, keyOf, transposeChord, transposeKey } from './chord';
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
}

export function playback(source: Song, pieceKey: string | undefined, transpose: number,
                         capo: number | null, accidentals: Accidentals): Playback {
  const songCapo = Math.max(0, Math.min(11, Number(source.meta['capo']) || 0));
  const usedCapo = capo ?? songCapo;
  const written = chordsOf(source);
  const writtenKey = keyOf(pieceKey ?? '') ?? keyOf(source.meta['key'] ?? '') ?? (written.length ? keyOf(written[0]) : null);
  const soundingSteps = songCapo + transpose;
  const soundingKey = writtenKey ? transposeKey(writtenKey, soundingSteps) : null;
  const shapeKey = soundingKey ? transposeKey(soundingKey, -usedCapo) : null;
  const shapeSteps = soundingSteps - usedCapo;
  return {
    song: mapChords(source, (c) => transposeChord(c, shapeSteps, shapeKey, accidentals)),
    writtenKey,
    soundingKey,
    shapeKey,
    songCapo,
    capo: usedCapo,
    soundingChords: written.map((c) => transposeChord(c, soundingSteps, soundingKey, 'sharp')),
  };
}
