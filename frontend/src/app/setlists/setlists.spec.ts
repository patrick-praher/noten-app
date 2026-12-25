import { describe, expect, it } from 'vitest';
import { PieceType } from '../api/model/pieceType';
import { Setlist } from '../api/model/setlist';
import { formatDay, today } from './dates';
import { toInput } from './setlist-edit';
import { playParams, playRoute } from './setlist-play';

const setlist: Setlist = {
  id: 's1', name: 'Probe', version: 3, updatedAt: '2027-01-01T00:00:00Z', date: '2027-05-08',
  entries: [
    { id: 'e1', piece: { id: 'p1', title: 'A', type: PieceType.SHEET, favourite: false }, notes: 'nur 2 Strophen' },
    { id: 'e2', piece: { id: 'p2', title: 'B', type: PieceType.CHORD_SHEET, favourite: false }, notes: '' },
  ],
};

describe('setlists', () => {
  it('opens chord sheets in the chord viewer and the rest in the sheet viewer', () => {
    expect(playRoute(setlist.entries[0].piece)).toEqual(['/pieces', 'p1', 'play']);
    expect(playRoute(setlist.entries[1].piece)).toEqual(['/pieces', 'p2', 'chords']);
  });

  it('keeps the position in the query', () => {
    expect(playParams('s1', 2)).toEqual({ setlist: 's1', entry: '2' });
    expect(playParams('s1', 1, true)).toEqual({ setlist: 's1', entry: '1', at: 'end' });
  });

  it('saves entries by id with their notes', () => {
    expect(toInput(setlist)).toEqual({
      name: 'Probe', date: '2027-05-08',
      entries: [{ id: 'e1', pieceId: 'p1', notes: 'nur 2 Strophen' }, { id: 'e2', pieceId: 'p2', notes: undefined }],
    });
    expect(toInput({ ...setlist, date: '' }).date).toBeUndefined();
  });

  it('formats calendar days without time zone shifts', () => {
    expect(formatDay('2027-05-08')).toContain('8. Mai 2027');
    expect(formatDay(undefined)).toBe('');
    expect(today(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
  });
});
