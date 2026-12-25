/**
 * Strumming patterns: one character per slot, e.g. "D-DU-UDU" for the classic pop pattern in
 * 4/4 (eighths). D/U down and up, d/u soft, x muted (chuck), - or . a slot without a stroke.
 * In ChordPro: {x_strum: D-DU-UDU} (aliases strum, strumming), in a section only for it.
 */

export type Stroke = 'D' | 'U' | 'd' | 'u' | 'x' | '-';

export interface StrumPattern {
  strokes: Stroke[];
  /** counting under each slot ("1", "&", "2" …), empty when slots don't fit the meter */
  counts: string[];
  /** slots per beat, or 0 when the pattern does not divide into beats */
  perBeat: number;
}

const MAP: Record<string, Stroke> = {
  D: 'D', U: 'U', d: 'd', u: 'u', X: 'x', x: 'x', '-': '-', '.': '-', _: '-', '↓': 'D', '↑': 'U',
};

/** Beats per bar from a time signature like "3/4" or "6/8"; 4 when unknown. */
export function beatsOf(timeSignature: string | null | undefined): number {
  const n = Number(/^\s*(\d+)\s*\/\s*\d+/.exec(timeSignature ?? '')?.[1]);
  return n >= 1 && n <= 16 ? n : 4;
}

export function parseStrum(text: string, beats = 4): StrumPattern | null {
  const strokes: Stroke[] = [];
  for (const c of text.replace(/[\s|]/g, '')) {
    const s = MAP[c];
    if (!s) return null;
    strokes.push(s);
  }
  if (!strokes.length || strokes.length > 64) return null;
  const perBeat = strokes.length % beats === 0 ? strokes.length / beats : 0;
  const sub = perBeat === 1 ? [''] : perBeat === 2 ? ['', '&'] : perBeat === 4 ? ['', 'e', '&', 'a'] : null;
  const counts = sub ? strokes.map((_, i) => sub[i % perBeat] || String(Math.floor(i / perBeat) + 1)) : [];
  return { strokes, counts, perBeat };
}

export interface StrumPreset {
  pattern: string;
  label: string;
}

const PRESETS: Record<number, StrumPreset[]> = {
  2: [
    { pattern: 'D-DU', label: 'Polka' },
    { pattern: 'DUDU', label: $localize`Achtel` },
  ],
  3: [
    { pattern: 'D-D-D-', label: $localize`Walzer` },
    { pattern: 'D-DUDU', label: $localize`Walzer mit Achteln` },
    { pattern: 'D--UDU', label: $localize`Ballade` },
  ],
  4: [
    { pattern: 'D-D-D-D-', label: $localize`Viertel` },
    { pattern: 'DUDUDUDU', label: $localize`Achtel` },
    { pattern: 'D-DU-UDU', label: 'Pop' },
    { pattern: 'D---D-DU', label: $localize`Ballade` },
    { pattern: 'D-xUD-xU', label: $localize`Mit Dämpfer` },
  ],
  6: [
    { pattern: 'D--D--', label: $localize`Zwei Schläge` },
    { pattern: 'D-UD-U', label: 'Folk' },
    { pattern: 'DduDdu', label: $localize`Fließend` },
  ],
};

/** Common patterns for the meter (4/4 ones when there are none for it). */
export function strumPresets(beats: number): StrumPreset[] {
  return PRESETS[beats] ?? PRESETS[4];
}
