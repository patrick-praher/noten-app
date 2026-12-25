import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./library/library').then((m) => m.Library), title: 'Notenbank' },
  { path: 'pieces/:id/play', loadComponent: () => import('./viewer/sheet-viewer').then((m) => m.SheetViewer), title: $localize`Notenbank – Spielen` },
  { path: 'chords/new', loadComponent: () => import('./chords/chord-editor').then((m) => m.ChordEditor), title: $localize`Notenbank – Akkorde einfügen` },
  { path: 'pieces/:id/chords/edit', loadComponent: () => import('./chords/chord-editor').then((m) => m.ChordEditor), title: $localize`Notenbank – Text bearbeiten` },
  { path: 'pieces/:id/score', loadComponent: () => import('./score/score-viewer').then((m) => m.ScoreViewer), title: $localize`Notenbank – Partitur` },
  { path: 'pieces/:id/chords', loadComponent: () => import('./chords/chord-viewer').then((m) => m.ChordViewer), title: $localize`Notenbank – Akkorde` },
  { path: 'pieces/:id/extract/:fileId', loadComponent: () => import('./extract/extract-pages').then((m) => m.ExtractPages), title: $localize`Notenbank – Seiten übernehmen` },
  { path: 'pieces/:id', loadComponent: () => import('./piece/piece-edit').then((m) => m.PieceEdit), title: $localize`Notenbank – Stück` },
  { path: 'setlists', loadComponent: () => import('./setlists/setlist-list').then((m) => m.SetlistList), title: $localize`Notenbank – Setlists` },
  { path: 'setlists/:id', loadComponent: () => import('./setlists/setlist-edit').then((m) => m.SetlistEdit), title: $localize`Notenbank – Setlist` },
  { path: 'band/remote', loadComponent: () => import('./band/band-remote').then((m) => m.BandRemote), title: $localize`Notenbank – Fernbedienung` },
  { path: 'band/:code', loadComponent: () => import('./band/band-join').then((m) => m.BandJoin), title: $localize`Notenbank – Band` },
  { path: 'logged-out', loadComponent: () => import('./auth/logged-out').then((m) => m.LoggedOut), title: $localize`Notenbank – Abgemeldet` },
  { path: '**', redirectTo: '' },
];
