import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Piece, Setlist } from '../api';
import { OfflineStore } from './offline';

/** "Offline verfügbar" for a piece or a setlist (#28), with download progress. */
@Component({
  selector: 'app-offline-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatSlideToggleModule],
  template: `
    @if (store.available()) {
      <mat-slide-toggle [checked]="on()" (change)="toggle($event.checked)" [disabled]="busy() || !store.online()"
                        [attr.title]="title()">
        @if (busy() && store.progress(); as p) {
          <ng-container i18n>Lädt … {{ p.done }}/{{ p.total }}</ng-container>
        } @else {
          <ng-container i18n>Offline verfügbar</ng-container>
        }
      </mat-slide-toggle>
    }
  `,
  styles: `:host { display: inline-flex; align-items: center; min-height: 48px; }`,
})
export class OfflineToggle {
  readonly store = inject(OfflineStore);
  private readonly snack = inject(MatSnackBar);

  readonly piece = input<Piece>();
  readonly setlist = input<Setlist>();
  readonly busy = signal(false);

  readonly on = computed(() => {
    this.store.registry();
    const p = this.piece();
    const s = this.setlist();
    return p ? this.store.isPieceDirect(p.id) : s ? this.store.isSetlistPinned(s.id) : false;
  });
  /** a piece kept because a setlist is */
  readonly viaSetlist = computed(() => {
    const p = this.piece();
    return !!p && !this.on() && this.store.isPiecePinned(p.id);
  });
  readonly title = computed(() => this.viaSetlist()
    ? $localize`Schon offline verfügbar als Teil einer Setlist`
    : $localize`Noten und Einstellungen auf diesem Gerät speichern, damit sie ohne Internet gehen`);

  async toggle(on: boolean): Promise<void> {
    const p = this.piece();
    const s = this.setlist();
    this.busy.set(true);
    try {
      if (p) await (on ? this.store.pinPiece(p) : this.store.unpinPiece(p.id));
      if (s) await (on ? this.store.pinSetlist(s) : this.store.unpinSetlist(s.id));
      if (on) this.snack.open($localize`Offline verfügbar – geht jetzt auch ohne Internet`, undefined, { duration: 3000 });
    } catch (e) {
      console.error(e);
      this.snack.open($localize`Konnte nicht offline gespeichert werden`, 'OK', { duration: 6000 });
      if (p && on) await this.store.unpinPiece(p.id).catch(() => undefined);
    } finally {
      this.busy.set(false);
    }
  }
}
