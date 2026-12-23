import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

export interface NewSetlist {
  name: string;
  date?: string;
}

/** Name and optional date of a new setlist. Closes with {@link NewSetlist} or nothing. */
@Component({
  selector: 'app-new-setlist-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButton, MatFormField, MatLabel, MatInput],
  template: `
    <h2 mat-dialog-title i18n>Neue Setlist</h2>
    <form mat-dialog-content id="new-setlist" (ngSubmit)="valid() && ref.close(result())">
      <mat-form-field appearance="outline">
        <mat-label i18n>Name</mat-label>
        <input matInput name="name" required maxlength="200" cdkFocusInitial [ngModel]="name()" (ngModelChange)="name.set($event)"
               i18n-placeholder placeholder="z. B. Hochzeit Huber, Probe Mittwoch" />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label i18n>Datum (optional)</mat-label>
        <input matInput name="date" type="date" [ngModel]="date()" (ngModelChange)="date.set($event)" />
      </mat-form-field>
    </form>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close i18n>Abbrechen</button>
      <button mat-flat-button type="submit" form="new-setlist" [disabled]="!valid()" i18n>Anlegen</button>

    </div>
  `,
  styles: `form { display: flex; flex-direction: column; min-width: min(360px, 80vw); padding-top: 8px; }`,
})
export class NewSetlistDialog {
  readonly name = signal('');
  readonly date = signal('');
  readonly ref = inject(MatDialogRef<NewSetlistDialog, NewSetlist>);

  valid(): boolean {
    return this.name().trim().length > 0;
  }

  result(): NewSetlist {
    return { name: this.name().trim(), date: this.date() || undefined };
  }
}
