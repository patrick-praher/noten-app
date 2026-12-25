import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';

export interface NameDialogData {
  title: string;
  action: string;
  name?: string;
  placeholder?: string;
}

/** Asks for a name. Closes with the trimmed name or nothing. */
@Component({
  selector: 'app-name-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatDialogModule, MatButton, MatFormField, MatLabel, MatInput],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <form mat-dialog-content id="name-dialog" (ngSubmit)="valid() && ref.close(name().trim())">
      <mat-form-field appearance="outline">
        <mat-label i18n>Name</mat-label>
        <input matInput name="name" required maxlength="100" cdkFocusInitial [ngModel]="name()" (ngModelChange)="name.set($event)"
               [placeholder]="data.placeholder ?? ''" />
      </mat-form-field>
    </form>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close i18n>Abbrechen</button>
      <button mat-flat-button type="submit" form="name-dialog" [disabled]="!valid()">{{ data.action }}</button>
    </div>
  `,
  styles: `form { display: flex; flex-direction: column; min-width: min(360px, 80vw); padding-top: 8px; }`,
})
export class NameDialog {
  readonly data = inject<NameDialogData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<NameDialog, string>);
  readonly name = signal(this.data.name ?? '');

  valid(): boolean {
    return this.name().trim().length > 0;
  }
}
