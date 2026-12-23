import { pickLanguage } from './language';

describe('language', () => {
  it('keeps a choice made in the app', () => {
    expect(pickLanguage('en', ['de-AT'])).toBe('en');
    expect(pickLanguage('de', ['en-US'])).toBe('de');
  });

  it('otherwise takes the first browser language it has, else English', () => {
    expect(pickLanguage(null, ['fr-FR', 'de-CH', 'en'])).toBe('de');
    expect(pickLanguage(null, ['EN-gb'])).toBe('en');
    expect(pickLanguage('xx', ['it', 'es'])).toBe('en');
    expect(pickLanguage(null, [])).toBe('en');
  });
});
