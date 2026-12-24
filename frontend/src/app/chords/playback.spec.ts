import { describe, expect, it } from 'vitest';
import { parseChordPro } from './chordpro';
import { playback } from './playback';

const chordsOfResult = (p: ReturnType<typeof playback>) =>
  p.song.sections.flatMap((s) => s.lines).flatMap((l) => (l.kind === 'lyrics' ? l.segments.map((x) => x.chord) : []));

describe('playback', () => {
  const song = parseChordPro('[G]One [D/F#]two [Em]three [C]four');

  it('shows the chords as written by default', () => {
    const p = playback(song, undefined, 0, null, 'auto');
    expect(chordsOfResult(p)).toEqual(['G', 'D/F#', 'Em', 'C']);
    expect([p.writtenKey, p.soundingKey, p.shapeKey, p.capo]).toEqual(['G', 'G', 'G', 0]);
  });

  it('transposes with the spelling of the new key', () => {
    const p = playback(song, undefined, 3, null, 'auto');
    expect(chordsOfResult(p)).toEqual(['Bb', 'F/A', 'Gm', 'Eb']);
    expect(p.soundingKey).toBe('Bb');
  });

  it('simplifies after transposing (#26)', () => {
    const jazzy = parseChordPro('[Cmaj9]One [Am7/G]two [D7sus4]three');
    const p = playback(jazzy, undefined, 2, null, 'auto', true);
    expect(chordsOfResult(p)).toEqual(['D', 'Bm', 'E']);
    expect(p.guitarChords).toEqual(['D', 'Bm', 'E']);
    expect(p.pianoChords).toEqual(['D', 'Bm', 'E']);
  });

  it('shows shapes for the player\'s capo', () => {
    const p = playback(song, undefined, 3, 3, 'auto');
    expect(chordsOfResult(p)).toEqual(['G', 'D/F#', 'Em', 'C']);
    expect([p.soundingKey, p.shapeKey]).toEqual(['Bb', 'G']);
  });

  it('treats chords of a song with capo as shapes', () => {
    const capoSong = parseChordPro('{capo: 2}\n[G]One [C]two');
    const asWritten = playback(capoSong, undefined, 0, null, 'auto');
    expect(chordsOfResult(asWritten)).toEqual(['G', 'C']);
    expect([asWritten.soundingKey, asWritten.capo]).toEqual(['A', 2]);
    expect(asWritten.soundingChords).toEqual(['A', 'D']);

    // without capo the same song is played in A
    const noCapo = playback(capoSong, undefined, 0, 0, 'auto');
    expect(chordsOfResult(noCapo)).toEqual(['A', 'D']);
  });

  it('prefers the piece key over the directive and the first chord', () => {
    expect(playback(parseChordPro('{key: D}\n[G]x'), 'Em', 0, null, 'auto').writtenKey).toBe('Em');
    expect(playback(parseChordPro('{key: D}\n[G]x'), undefined, 0, null, 'auto').writtenKey).toBe('D');
    expect(playback(parseChordPro('no chords'), undefined, 2, null, 'auto').soundingKey).toBeNull();
  });

  it('can force sharps', () => {
    expect(chordsOfResult(playback(song, undefined, 3, null, 'sharp'))).toEqual(['A#', 'F/A', 'Gm', 'D#']);
  });

  it('lists each chord once: shapes for the guitar, sounding chords for the piano', () => {
    const repeated = parseChordPro('{capo: 2}\n[G]One [D]two [G]three [N.C.]four [Em]five');
    const p = playback(repeated, undefined, 0, null, 'auto');
    expect(p.guitarChords).toEqual(['G', 'D', 'Em']);
    expect(p.pianoChords).toEqual(['A', 'E', 'F#m']);
  });
});
