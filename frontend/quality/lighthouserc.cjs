// Lighthouse CI: accessibility and best practices of every screen, on the production build with
// the recorded API answers (see serve.mjs). Lighthouse 12+ has no PWA category any more:
// installability is checked by the e2e tests (pwa.spec.ts) instead.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = 'http://localhost:4300';

module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node quality/serve.mjs --fixtures quality/fixtures/api.json',
      startServerReadyPattern: 'serving',
      url: [
        `${base}/`,
        `${base}/setlists`,
        `${base}/setlists/${id(10)}`,
        `${base}/pieces/${id(1)}`,
        `${base}/pieces/${id(1)}/play`,
        `${base}/pieces/${id(2)}/chords`,
        `${base}/chords/new`,
        `${base}/pieces/${id(1)}/extract/${id(20)}`,
      ],
      numberOfRuns: 1,
      settings: {
        onlyCategories: ['accessibility', 'best-practices'],
        // a 10" tablet in landscape
        formFactor: 'mobile',
        screenEmulation: { mobile: true, width: 1280, height: 800, deviceScaleFactor: 2, disabled: false },
        locale: 'de',
        chromeFlags: '--no-sandbox --headless=new',
      },
    },
    assert: {
      assertions: {
        'categories:accessibility': ['error', { minScore: 1 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
      },
    },
    // reports stay on the machine (CI keeps them as an artifact), nothing is uploaded
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};
