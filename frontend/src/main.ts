import { loadTranslations } from '@angular/localize';
import { initLanguage } from './app/shared/language';

// Translations must be loaded before any module with $localize texts runs, so the app itself is
// imported only afterwards. German needs nothing: it is the language of the source.
if (initLanguage() === 'en') {
  const { translations } = await import('./locale/messages.en.json');
  loadTranslations(translations);
}
await import('./bootstrap');
