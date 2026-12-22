import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./library/library').then((m) => m.Library), title: 'Noten' },
  { path: 'pieces/:id/play', loadComponent: () => import('./viewer/sheet-viewer').then((m) => m.SheetViewer), title: 'Noten – Spielen' },
  { path: 'pieces/:id', loadComponent: () => import('./piece/piece-edit').then((m) => m.PieceEdit), title: 'Noten – Stück' },
  { path: '**', redirectTo: '' },
];
