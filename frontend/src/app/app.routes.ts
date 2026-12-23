import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./library/library').then((m) => m.Library), title: 'Notenbank' },
  { path: 'pieces/:id/play', loadComponent: () => import('./viewer/sheet-viewer').then((m) => m.SheetViewer), title: 'Notenbank – Spielen' },
  { path: 'chords/new', loadComponent: () => import('./chords/chord-editor').then((m) => m.ChordEditor), title: 'Notenbank – Akkorde einfügen' },
  { path: 'pieces/:id/chords/edit', loadComponent: () => import('./chords/chord-editor').then((m) => m.ChordEditor), title: 'Notenbank – Text bearbeiten' },
  { path: 'pieces/:id/chords', loadComponent: () => import('./chords/chord-viewer').then((m) => m.ChordViewer), title: 'Notenbank – Akkorde' },
  { path: 'pieces/:id/split/:fileId', loadComponent: () => import('./split/split-file').then((m) => m.SplitFile), title: 'Notenbank – Aufteilen' },
  { path: 'pieces/:id', loadComponent: () => import('./piece/piece-edit').then((m) => m.PieceEdit), title: 'Notenbank – Stück' },
  { path: 'setlists', loadComponent: () => import('./setlists/setlist-list').then((m) => m.SetlistList), title: 'Notenbank – Setlists' },
  { path: 'setlists/:id', loadComponent: () => import('./setlists/setlist-edit').then((m) => m.SetlistEdit), title: 'Notenbank – Setlist' },
  { path: 'logged-out', loadComponent: () => import('./auth/logged-out').then((m) => m.LoggedOut), title: 'Notenbank – Abgemeldet' },
  { path: '**', redirectTo: '' },
];
