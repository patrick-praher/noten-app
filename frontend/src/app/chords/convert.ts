/**
 * Converts "chords over lyrics" text – the format of most tab sites – to ChordPro:
 * chord lines are merged into the lyric line below, [Verse]/[Chorus] headers become sections,
 * tablature becomes tab blocks and header lines (Capo, Key, Tuning…) become directives.
 */
import { isChord } from './chord';
import { parseStrum } from './strum';

/** Tokens that may stand in a chord line besides chords */
const CHORD_LINE_EXTRA = /^(N\.?C\.?|\(?[x×]\d+\)?|\d+[x×]|\|+|:?\|\|?:?|-+|\.+|\/+|%|\*|\(|\)|→|>)$/i;
const SECTION_HEADER = /^\s*[[(]?\s*((?:pre[- ]?)?chorus|refrain|verse|strophe|bridge|intro|outro|pre[- ]?refrain|interlude|instrumental|solo|riff|hook|coda|ending|tag|break|zwischenspiel|vorspiel|nachspiel)(\s*\d+)?\s*(\(?[x×]\s*\d+\)?)?\s*[\])]?\s*:?\s*$/i;
const BRACKET_HEADER = /^\s*\[([^\]]{1,40})\]\s*$/;
const TAB_LINE = /^\s*[A-Ga-g][#b]?\s*[|:]\s*[-0-9a-z|/\\~().*<>^=\s]*[-|]\s*$/;
const HEADER_LINE = /^\s*(capo|key|tonart|tuning|stimmung|tempo|bpm|time|takt|strumming(?: pattern)?|strum(?: pattern)?|schlagmuster|rhythmus)\s*[:=-]?\s*(.+?)\s*$/i;

export interface Conversion {
  chordPro: string;
  /** true if the input already was ChordPro and was taken over unchanged */
  wasChordPro: boolean;
  /** values found in header lines and ChordPro directives (title, artist, key, capo, …) */
  meta: Record<string, string>;
}

export function looksLikeChordPro(text: string): boolean {
  if (/^\s*\{\s*[a-z_]+\s*(:[^}]*)?\}\s*$/im.test(text)) return true;
  // [C] inline in lyrics, not a [Verse] header on its own line
  return text.split('\n').some((l) => /\[[A-G][^\]\s]{0,10}\]\S/.test(l) && !BRACKET_HEADER.test(l));
}

/** Whitespace-separated tokens with their start column */
function tokens(line: string): { text: string; col: number }[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({ text: m[0], col: m.index! }));
}

export function isChordLine(line: string): boolean {
  const t = tokens(line);
  if (!t.length) return false;
  const chords = t.filter((x) => isChord(x.text) || isChord(x.text.replace(/^\(|\)$/g, '')));
  const others = t.filter((x) => !chords.includes(x));
  const noChord = t.some((x) => /^N\.?C\.?$/i.test(x.text));
  return (chords.length > 0 || noChord) && others.every((x) => CHORD_LINE_EXTRA.test(x.text));
}

function isTabLine(line: string): boolean {
  return TAB_LINE.test(line) && (line.match(/-/g)?.length ?? 0) >= 4;
}

/** Places the chords of a chord line at their columns in the lyric line. */
export function mergeChords(chordLine: string, lyric: string): string {
  let result = lyric;
  for (const t of tokens(chordLine).reverse()) {
    if (result.length < t.col) result = result.padEnd(t.col, ' ');
    result = result.slice(0, t.col) + `[${t.text}]` + result.slice(t.col);
  }
  return result.replace(/\s+$/, '');
}

/** A chord line without lyrics: chords with their spacing kept, e.g. "[G]    [D]". */
function chordsOnly(chordLine: string): string {
  return mergeChords(chordLine, '');
}

function sectionFor(name: string, label: string): { start: string; end: string } | { comment: string } {
  const n = name.toLowerCase().replace(/\s+/g, '');
  if (/^(chorus|refrain)$/.test(n)) return { start: `{start_of_chorus: ${label}}`, end: '{end_of_chorus}' };
  if (/^(verse|strophe)$/.test(n)) return { start: `{start_of_verse: ${label}}`, end: '{end_of_verse}' };
  if (n === 'bridge') return { start: `{start_of_bridge: ${label}}`, end: '{end_of_bridge}' };
  return { comment: `{comment: ${label}}` };
}

export function convertToChordPro(input: string): Conversion {
  const text = input.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u00a0/g, ' ');
  if (looksLikeChordPro(text)) {
    return { chordPro: text.trim() + '\n', wasChordPro: true, meta: directives(text) };
  }

  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const out: string[] = [];
  const meta: Record<string, string> = {};
  let openEnd: string | null = null;
  let inTab = false;
  let seenContent = false;

  const closeSection = () => {
    if (inTab) { out.push('{end_of_tab}'); inTab = false; }
    if (openEnd) {
      while (out.length && out[out.length - 1].trim() === '') out.pop();
      out.push(openEnd);
      openEnd = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (isTabLine(line)) {
      if (!inTab) { out.push('{start_of_tab}'); inTab = true; }
      out.push(line.trim());
      seenContent = true;
      continue;
    }
    if (inTab) { out.push('{end_of_tab}'); inTab = false; }

    const header = !seenContent ? HEADER_LINE.exec(line) : null;
    if (header) {
      const name = header[1].toLowerCase();
      const value = header[2];
      if (name === 'capo') {
        const fret = /(\d+)/.exec(value);
        if (fret) { meta['capo'] = fret[1]; out.push(`{capo: ${fret[1]}}`); }
        else if (!/no\s*capo|kein/i.test(value)) out.push(`{comment: Capo ${value}}`);
      } else if (name === 'key' || name === 'tonart') {
        meta['key'] = value; out.push(`{key: ${value}}`);
      } else if (name === 'tempo' || name === 'bpm') {
        const bpm = /(\d+)/.exec(value);
        if (bpm) { meta['tempo'] = bpm[1]; out.push(`{tempo: ${bpm[1]}}`); }
      } else if (/^(strum|schlag|rhythmus)/.test(name)) {
        if (parseStrum(value)) { meta['strum'] = value; out.push(`{x_strum: ${value}}`); }
        else out.push(`{comment: Schlagmuster: ${value}}`);
      } else if (name === 'time' || name === 'takt') {
        meta['time'] = value; out.push(`{time: ${value}}`);
      } else {
        out.push(`{comment: Stimmung: ${value}}`);
      }
      continue;
    }

    const bracket = BRACKET_HEADER.exec(line);
    const section = SECTION_HEADER.exec(line);
    if ((bracket && !isChord(bracket[1].trim())) || section) {
      const label = (bracket ? bracket[1] : line.replace(/[:[\]()]/g, '')).trim();
      const name = section ? section[1] : label.split(/\s+/)[0];
      closeSection();
      const s = sectionFor(name, label);
      if ('comment' in s) out.push(s.comment);
      else { out.push(s.start); openEnd = s.end; }
      seenContent = true;
      continue;
    }

    if (isChordLine(line)) {
      const next = lines[i + 1];
      const hasLyric = next !== undefined && next.trim() !== '' && !isChordLine(next) && !isTabLine(next)
        && !BRACKET_HEADER.test(next) && !SECTION_HEADER.test(next);
      out.push(hasLyric ? mergeChords(line, next) : chordsOnly(line));
      if (hasLyric) i++;
      seenContent = true;
      continue;
    }

    if (line.trim()) seenContent = true;
    out.push(line);
  }
  closeSection();

  // no more than one empty line in a row, none at the start or end
  const chordPro = out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return { chordPro, wasChordPro: false, meta };
}

function directives(text: string): Record<string, string> {
  const meta: Record<string, string> = {};
  for (const m of text.matchAll(/^\s*\{\s*(title|t|artist|key|capo|tempo|time|year|subtitle|st|composer)\s*:\s*([^}]*?)\s*\}\s*$/gim)) {
    const name = { t: 'title', st: 'subtitle' }[m[1].toLowerCase()] ?? m[1].toLowerCase();
    meta[name] = m[2];
  }
  return meta;
}
