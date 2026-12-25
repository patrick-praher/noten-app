/** UI languages. German is the source language of all texts; English is loaded at start. */
export type Language = 'de' | 'en';

export const LANGUAGES: readonly { code: Language; name: string }[] = [
  { code: 'de', name: 'Deutsch' },
  { code: 'en', name: 'English' },
];

const KEY = 'notenbank.lang';
let current: Language = 'de';

/** The chosen language, else the first browser language we have, else English. */
export function pickLanguage(stored: string | null, browser: readonly string[]): Language {
  if (stored === 'de' || stored === 'en') return stored;
  for (const tag of browser) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'de' || base === 'en') return base;
  }
  return 'en';
}

/** Decides the language once, before the app starts. */
export function initLanguage(): Language {
  let stored: string | null = null;
  try { stored = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  current = pickLanguage(stored, navigator.languages ?? [navigator.language]);
  document.documentElement.lang = current;
  return current;
}

export function currentLanguage(): Language {
  return current;
}

/** Locale for dates and numbers. */
export function currentLocale(): string {
  return current === 'de' ? 'de-AT' : 'en-GB';
}

/** Texts are translated when the app starts, so a switch reloads it. */
export function switchLanguage(lang: Language): void {
  if (lang === current) return;
  localStorage.setItem(KEY, lang);
  document.location.reload();
}
