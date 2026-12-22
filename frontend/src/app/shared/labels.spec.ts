import { Instrument, PieceSort, PieceType } from '../api';
import { INSTRUMENT_LABELS, SORT_LABELS, TYPE_LABELS } from './labels';

describe('labels', () => {
  it('has a label for every enum value of the API', () => {
    Object.values(PieceType).forEach((v) => expect(TYPE_LABELS[v]).toBeTruthy());
    Object.values(Instrument).forEach((v) => expect(INSTRUMENT_LABELS[v]).toBeTruthy());
    Object.values(PieceSort).forEach((v) => expect(SORT_LABELS[v]).toBeTruthy());
  });
});
