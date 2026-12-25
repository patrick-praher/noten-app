/** Parses ChordPro into a small model the renderer and the transposer work on. */

export interface Segment {
  chord?: string;
  text: string;
}

export type Line =
  | { kind: 'lyrics'; segments: Segment[] }
  | { kind: 'comment'; text: string }
  | { kind: 'tab'; text: string }
  | { kind: 'empty' };

export interface Section {
  /** verse, chorus, bridge, tab, … – empty for lines outside a section */
  type: string;
  label?: string;
  /** strumming pattern of this section ({x_strum} inside it) */
  strum?: string;
  lines: Line[];
}

export interface Song {
  /** Directives like title, artist, key, capo, tempo (lower-case names, aliases resolved) */
  meta: Record<string, string>;
  sections: Section[];
}

const ALIASES: Record<string, string> = {
  t: 'title', st: 'subtitle', c: 'comment', ci: 'comment', cb: 'comment', comment_italic: 'comment',
  comment_box: 'comment', highlight: 'comment', soc: 'start_of_chorus', eoc: 'end_of_chorus',
  sov: 'start_of_verse', eov: 'end_of_verse', sob: 'start_of_bridge', eob: 'end_of_bridge',
  sot: 'start_of_tab', eot: 'end_of_tab', sog: 'start_of_grid', eog: 'end_of_grid',
  composer: 'composer', lyricist: 'lyricist', time: 'time', tempo: 'tempo',
  x_strum: 'strum', strumming: 'strum', x_strumming: 'strum',
};

const DIRECTIVE = /^\s*\{\s*([A-Za-z_]+)\s*(?:[:\s]\s*(.*?))?\s*\}\s*$/;
const CHORD = /\[([^\]]*)\]/g;

/** shown when a section has no label of its own */
const LABELS: Record<string, string> = { chorus: $localize`Refrain`, verse: $localize`Strophe`, bridge: $localize`Bridge`, tab: $localize`Tab` };


export function parseChordPro(source: string): Song {
  const meta: Record<string, string> = {};
  const sections: Section[] = [];
  let current: Section = { type: '', lines: [] };
  const start = (type: string, label?: string) => {
    if (current.lines.length || current.type) sections.push(current);
    current = { type, label: label || LABELS[type], lines: [] };
  };
  const end = () => start('');

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const d = DIRECTIVE.exec(line);
    if (d) {
      const name = ALIASES[d[1].toLowerCase()] ?? d[1].toLowerCase();
      const value = (d[2] ?? '').trim();
      const block = /^(start|end)_of_(\w+)$/.exec(name);
      if (block) {
        if (block[1] === 'start') start(block[2], value.replace(/^label=["']?|["']$/g, '') || undefined);
        else end();
      } else if (name === 'strum' && current.type && value) {
        current.strum = value;
      } else if (name === 'comment') {
        current.lines.push({ kind: 'comment', text: value });
      } else if (value) {
        meta[name] = value;
      }
      continue;
    }
    if (current.type === 'tab') {
      current.lines.push({ kind: 'tab', text: line });
    } else if (line.startsWith('#')) {
      continue; // ChordPro comment for editors, not shown
    } else if (!line.trim()) {
      current.lines.push({ kind: 'empty' });
    } else {
      current.lines.push({ kind: 'lyrics', segments: segments(line) });
    }
  }
  if (current.lines.length || current.type) sections.push(current);
  return { meta, sections: sections.map(trimEmpty).filter((s) => s.lines.length || s.label) };
}

function segments(line: string): Segment[] {
  const result: Segment[] = [];
  let last = 0;
  let chord: string | undefined;
  for (const m of line.matchAll(CHORD)) {
    const text = line.slice(last, m.index);
    if (text || chord !== undefined) result.push({ chord, text });
    chord = m[1].trim();
    last = m.index! + m[0].length;
  }
  const rest = line.slice(last);
  if (rest || chord !== undefined) result.push({ chord, text: rest });
  return result;
}

function trimEmpty(s: Section): Section {
  const lines = [...s.lines];
  while (lines.length && lines[0].kind === 'empty') lines.shift();
  while (lines.length && lines[lines.length - 1].kind === 'empty') lines.pop();
  return { ...s, lines };
}

/** All chords of a song in order of appearance (for capo suggestions and chord diagrams). */
export function chordsOf(song: Song): string[] {
  return song.sections.flatMap((s) => s.lines)
    .flatMap((l) => (l.kind === 'lyrics' ? l.segments.map((seg) => seg.chord ?? '') : []))
    .filter((c) => c !== '');
}

/** The song with every chord replaced by {@code map(chord)}. */
export function mapChords(song: Song, map: (chord: string) => string): Song {
  return {
    meta: song.meta,
    sections: song.sections.map((s) => ({
      ...s,
      lines: s.lines.map((l) => (l.kind === 'lyrics'
        ? { kind: 'lyrics', segments: l.segments.map((seg) => (seg.chord ? { ...seg, chord: map(seg.chord) } : seg)) }
        : l)),
    })),
  };
}
