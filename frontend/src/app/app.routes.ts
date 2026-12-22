import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./library/library').then((m) => m.Library), title: 'Notenbank' },
  { path: 'pieces/:id/play', loadComponent: () => import('./viewer/sheet-viewer').then((m) => m.SheetViewer), title: 'Notenbank – Spielen' },
  { path: 'pieces/:id/split/:fileId', loadComponent: () => import('./split/split-file').then((m) => m.SplitFile), title: 'Notenbank – Aufteilen' },
  { path: 'pieces/:id', loadComponent: () => import('./piece/piece-edit').then((m) => m.PieceEdit), title: 'Notenbank – Stück' },
  { path: 'logged-out', loadComponent: () => import('./auth/logged-out').then((m) => m.LoggedOut), title: 'Notenbank – Abgemeldet' },
  { path: '**', redirectTo: '' },
];
