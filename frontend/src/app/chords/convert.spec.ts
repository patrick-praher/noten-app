import { describe, expect, it } from 'vitest';
import { convertToChordPro, isChordLine, looksLikeChordPro, mergeChords } from './convert';
import { chordsOf, parseChordPro } from './chordpro';

/** Sample songs in the "chords over lyrics" format. Lyrics are invented or traditional. */
const SAMPLES: { name: string; input: string; expected: string }[] = [
  {
    name: '1 – simple verse',
    input: `
G            D
Morning light on the river
Em           C
Boats are leaving the shore`,
    expected: `[G]Morning light[D] on the river
[Em]Boats are lea[C]ving the shore`,
  },
  {
    name: '2 – sections in brackets',
    input: `[Verse 1]
C        Am
Walking home
[Chorus]
F     G      C
Sing along now`,
    expected: `{start_of_verse: Verse 1}
[C]Walking h[Am]ome
{end_of_verse}
{start_of_chorus: Chorus}
[F]Sing a[G]long no[C]w
{end_of_chorus}`,
  },
  {
    name: '3 – complex chords and slash chords',
    input: `Cmaj7      F#m7b5   B7
Under the starlit sky
D/F#  G7(b9)  E7#9
Every road leads home`,
    expected: `[Cmaj7]Under the s[F#m7b5]tarlit sk[B7]y
[D/F#]Every [G7(b9)]road lea[E7#9]ds home`,
  },
  {
    name: '4 – chord line longer than the lyric',
    input: `A         E        F#m    D
Hey there`,
    expected: `[A]Hey there [E]         [F#m]       [D]`,
  },
  {
    name: '5 – chord-only lines (intro) with N.C. and repeats',
    input: `[Intro]
G   D   Em   C   x2

N.C.
Silence falls`,
    expected: `{comment: Intro}
[G]    [D]    [Em]     [C]    [x2]

[N.C.]Silence falls`,
  },
  {
    name: '6 – header lines become directives',
    input: `Capo: 3rd fret
Key: G
Tuning: E A D G B E

G       C
Old friends`,
    expected: `{capo: 3}
{key: G}
{comment: Stimmung: E A D G B E}

[G]Old frie[C]nds`,
  },
  {
    name: '7 – tablature stays a block',
    input: `[Riff]
e|-----------------|
B|-----------------|
G|-----------------|
D|-----2---4---5---|
A|-3---------------|
E|-----------------|

C          G
Then the song goes on`,
    expected: `{comment: Riff}
{start_of_tab}
e|-----------------|
B|-----------------|
G|-----------------|
D|-----2---4---5---|
A|-3---------------|
E|-----------------|
{end_of_tab}

[C]Then the so[G]ng goes on`,
  },
  {
    name: '8 – plain section headers with colon',
    input: `Verse 1:
D            A
Rolling hills of green
Chorus:
G        D
And we sing`,
    expected: `{start_of_verse: Verse 1}
[D]Rolling hills[A] of green
{end_of_verse}
{start_of_chorus: Chorus}
[G]And we si[D]ng
{end_of_chorus}`,
  },
  {
    name: '9 – lyric lines that look a bit like chords stay lyrics',
    input: `Am            E
A man walked in
Em
Am I alone`,
    expected: `[Am]A man walked i[E]n
[Em]Am I alone`,
  },
  {
    name: '10 – traditional (Amazing Grace, public domain)',
    input: `[Verse 1]
       G                 G7        C        G
Amazing grace, how sweet the sound
                         Em        D
That saved a wretch like me`,
    expected: `{start_of_verse: Verse 1}
Amazing[G] grace, how sweet [G7]the sound [C]         [G]
That saved a wretch like [Em]me        [D]
{end_of_verse}`,
  },
  {
    name: '11 – flats, German "Refrain" and tabs as indentation',
    input: "[Refrain]\nBb\tEb\nOh la la\n",
    expected: `{start_of_chorus: Refrain}
[Bb]Oh la [Eb]la
{end_of_chorus}`,
  },
  {
    name: '12 – bar lines and parenthesised chords',
    input: `| G  | C  | (D) |
Walking slow`,
    // bar lines stay in the chord row
    expected: `[|]Wa[G]lki[|]ng[C] sl[|]ow[(D)]    [|]`,
  },
];

describe('convertToChordPro', () => {
  it.each(SAMPLES)('$name', ({ input, expected }) => {
    const result = convertToChordPro(input);
    expect(result.wasChordPro).toBe(false);
    expect(result.chordPro).toBe(expected + '\n');
    // the result is valid input for the renderer
    expect(() => parseChordPro(result.chordPro)).not.toThrow();
  });

  it('reports values from header lines', () => {
    expect(convertToChordPro(SAMPLES[5].input).meta).toEqual({ capo: '3', key: 'G' });
  });

  it('takes ChordPro over unchanged and reads its directives', () => {
    const source = '{title: Lied}\n{artist: Jemand}\n{key: D}\n[D]Text [A]hier\n';
    const result = convertToChordPro(source);
    expect(result.wasChordPro).toBe(true);
    expect(result.chordPro).toBe(source);
    expect(result.meta).toEqual({ title: 'Lied', artist: 'Jemand', key: 'D' });
  });

  it('turns a strumming line into a directive', () => {
    expect(convertToChordPro('Strumming pattern: D DU UDU\n\nG\nla').chordPro).toBe('{x_strum: D DU UDU}\n\n[G]la\n');
    expect(convertToChordPro('Schlagmuster: ab ab auf\n\nG\nla').chordPro).toBe('{comment: Schlagmuster: ab ab auf}\n\n[G]la\n');
  });

  it('reads strumming patterns of the song and of sections', () => {
    const song = parseChordPro('{x_strum: D-DU-UDU}\n{start_of_chorus}\n{strum: D-D-D-D-}\n[G]la\n{end_of_chorus}\n[C]lu');
    expect(song.meta['strum']).toBe('D-DU-UDU');
    expect(song.sections[0].strum).toBe('D-D-D-D-');
    expect(song.sections[1].strum).toBeUndefined();
  });

  it('only ignores "no capo"', () => {
    expect(convertToChordPro('Capo: none\n\nG\nla').chordPro).toBe('{comment: Capo none}\n\n[G]la\n');
    expect(convertToChordPro('Capo: no capo\n\nG\nla').chordPro).toBe('[G]la\n');
  });
});

describe('helpers', () => {
  it.each([
    ['G   D   Em   C', true],
    ['Cmaj7  F#m7b5  D/F#  N.C.  x2', true],
    ['| G | C |', true],
    ['A man walked in', false],
    ['Am I alone', false],
    ['', false],
    ['Hello world', false],
  ])('isChordLine(%s) = %s', (line, expected) => expect(isChordLine(line)).toBe(expected));

  it('detects ChordPro', () => {
    expect(looksLikeChordPro('{title: X}\nla')).toBe(true);
    expect(looksLikeChordPro('[G]Text')).toBe(true);
    expect(looksLikeChordPro('[Verse 1]\nG\nText')).toBe(false);
    expect(looksLikeChordPro('G\nText')).toBe(false);
  });

  it('merges chords at their columns', () => {
    expect(mergeChords('C   G', 'Hello world')).toBe('[C]Hell[G]o world');
    expect(mergeChords('      D', 'Hi')).toBe('Hi    [D]');
  });
});

describe('parseChordPro', () => {
  const song = parseChordPro(`{title: Lied}
{t: Ignored alias wins last}
{key: G}
# not shown
[G]Erste [D/F#]Zeile

{start_of_chorus}
[C]Refrain
{end_of_chorus}
{c: Gesprochen}
{sot}
e|--0--|
{eot}`);

  it('reads directives with aliases', () => {
    expect(song.meta).toEqual({ title: 'Ignored alias wins last', key: 'G' });
  });

  it('splits lines into chord segments and sections', () => {
    expect(song.sections.map((s) => [s.type, s.label])).toEqual([['', undefined], ['chorus', 'Refrain'], ['', undefined], ['tab', 'Tab']]);
    expect(song.sections[0].lines[0]).toEqual({
      kind: 'lyrics',
      segments: [{ chord: 'G', text: 'Erste ' }, { chord: 'D/F#', text: 'Zeile' }],
    });
    expect(song.sections[2].lines).toEqual([{ kind: 'comment', text: 'Gesprochen' }]);
    expect(song.sections[3].lines).toEqual([{ kind: 'tab', text: 'e|--0--|' }]);
  });

  it('keeps text before the first chord and chords without text', () => {
    const s = parseChordPro('Oh [Am]yes [G]');
    expect(s.sections[0].lines[0]).toEqual({
      kind: 'lyrics', segments: [{ chord: undefined, text: 'Oh ' }, { chord: 'Am', text: 'yes ' }, { chord: 'G', text: '' }],
    });
    expect(chordsOf(s)).toEqual(['Am', 'G']);
  });
});
