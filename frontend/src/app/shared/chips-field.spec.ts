import { TestBed } from '@angular/core/testing';
import { ChipsField } from './chips-field';

describe('ChipsField', () => {
  function create(values: string[], suggestions: string[] = []) {
    const fixture = TestBed.createComponent(ChipsField);
    fixture.componentRef.setInput('label', 'Genres');
    fixture.componentRef.setInput('values', values);
    fixture.componentRef.setInput('suggestions', suggestions);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('adds trimmed values and ignores case-insensitive duplicates', () => {
    const c = create(['Rock']);
    c.selected({ option: { value: '  Pop ' } } as never);
    c.selected({ option: { value: 'rock' } } as never);
    c.selected({ option: { value: '   ' } } as never);
    expect(c.values()).toEqual(['Rock', 'Pop']);
  });

  it('removes values', () => {
    const c = create(['Rock', 'Pop']);
    c.remove('Rock');
    expect(c.values()).toEqual(['Pop']);
  });

  it('suggests matching values that are not selected yet', () => {
    const c = create(['Rock'], ['Rock', 'Pop', 'Britpop', 'Klassik']);
    expect(c.filtered('pop')).toEqual(['Pop', 'Britpop']);
  });
});
