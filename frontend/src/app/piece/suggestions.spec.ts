import { describe, expect, it } from 'vitest';
import { MetadataField, MetadataSuggestion, MetadataSuggestionStatusEnum as Status, PieceInput, SuggestionSource } from '../api';
import { applyToDraft, autoAppliedSummary, isInDraft, markAccepted, openSuggestions, percent } from './suggestions';

const s = (field: keyof typeof MetadataField, value: string, confidence = 0.5, extra: Partial<MetadataSuggestion> = {}): MetadataSuggestion => ({
  id: field + value, field: MetadataField[field], value, confidence, source: SuggestionSource.FILENAME,
  status: Status.PENDING, autoApplied: false, ...extra,
});

describe('metadata suggestions', () => {
  const draft: PieceInput = { title: 'Fur Elise', composers: ['Ludwig van Beethoven'], year: 1810 };

  it('hides values the form already has', () => {
    expect(isInDraft(draft, s('COMPOSER', 'ludwig van beethoven'))).toBe(true);
    expect(isInDraft(draft, s('YEAR', '1810'))).toBe(true);
    expect(isInDraft(draft, s('TITLE', 'Für Elise'))).toBe(false);
    const open = openSuggestions([
      s('COMPOSER', 'Ludwig van Beethoven'), s('TITLE', 'Für Elise', 0.7), s('TAG', 'Klavier'),
      s('TITLE', 'Bagatelle', 0.4), s('YEAR', '1867', 0.5, { status: Status.REJECTED }),
    ], draft);
    expect(open.map((o) => o.value)).toEqual(['Für Elise', 'Bagatelle', 'Klavier']);
  });

  it('applies like the server', () => {
    expect(applyToDraft(draft, s('TITLE', 'Für Elise')).title).toBe('Für Elise');
    expect(applyToDraft(draft, s('YEAR', '1867')).year).toBe(1867);
    expect(applyToDraft(draft, s('COMPOSER', 'Anna Bauer')).composers).toEqual(['Ludwig van Beethoven', 'Anna Bauer']);
    expect(applyToDraft(draft, s('COMPOSER', 'LUDWIG VAN BEETHOVEN'))).toBe(draft);
    expect(applyToDraft({ title: 'x' }, s('TAG', 'Advent')).tags).toEqual(['Advent']);
  });

  it('rejects competing single values on accept', () => {
    const list = [s('TITLE', 'A'), s('TITLE', 'B'), s('TAG', 'X'), s('TAG', 'Y')];
    const titles = markAccepted(list, list[0]);
    expect(titles.map((x) => x.status)).toEqual(['ACCEPTED', 'REJECTED', 'PENDING', 'PENDING']);
    const tags = markAccepted(list, list[2]);
    expect(tags.map((x) => x.status)).toEqual(['PENDING', 'PENDING', 'ACCEPTED', 'PENDING']);
  });

  it('summarises automatic values', () => {
    expect(autoAppliedSummary([s('TITLE', 'Für Elise', 0.9, { autoApplied: true, status: Status.ACCEPTED }), s('TAG', 'x')]))
      .toBe('Titel „Für Elise“');
    expect(percent(0.775)).toBe('78 %');
  });
});
