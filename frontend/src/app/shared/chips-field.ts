import { Component, input, model } from '@angular/core';
import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';

/** Editable list of strings (artists, genres, tags…) as chips, with suggestions. */
@Component({
  selector: 'app-chips-field',
  imports: [MatChipsModule, MatFormFieldModule, MatIconModule, MatAutocompleteModule],
  template: `
    <mat-form-field appearance="outline" class="full">
      <mat-label>{{ label() }}</mat-label>
      <mat-chip-grid #grid [attr.aria-label]="label()">
        @for (v of values(); track v) {
          <mat-chip-row (removed)="remove(v)">
            {{ v }}
            <button matChipRemove [attr.aria-label]="removeLabel(v)"
><mat-icon>cancel</mat-icon></button>
          </mat-chip-row>
        }
      </mat-chip-grid>
      <!-- outside the grid: a grid may only contain rows (axe aria-required-children) -->
      <input #inp class="chip-input"
        [matChipInputFor]="grid"
        [matChipInputSeparatorKeyCodes]="separators"
        [matAutocomplete]="auto"
        (matChipInputTokenEnd)="add($event)" />
      <mat-autocomplete #auto (optionSelected)="selected($event); inp.value = ''">
        @for (s of filtered(inp.value); track s) {
          <mat-option [value]="s">{{ s }}</mat-option>
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: `.full { width: 100%; }`,
})
export class ChipsField {
  readonly removeLabel = (value: string) => $localize`${value}:value: entfernen`;
  readonly label = input.required<string>();
  readonly suggestions = input<string[]>([]);
  readonly values = model<string[]>([]);
  readonly separators = [ENTER, COMMA];

  filtered(text: string): string[] {
    const t = (text ?? '').toLowerCase();
    return this.suggestions()
      .filter((s) => !this.values().some((v) => v.toLowerCase() === s.toLowerCase()))
      .filter((s) => s.toLowerCase().includes(t))
      .slice(0, 8);
  }

  add(event: MatChipInputEvent): void {
    this.push(event.value);
    event.chipInput.clear();
  }

  selected(event: MatAutocompleteSelectedEvent): void {
    this.push(event.option.value);
  }

  remove(v: string): void {
    this.values.update((vs) => vs.filter((x) => x !== v));
  }

  private push(raw: string): void {
    const v = (raw ?? '').trim();
    if (v && !this.values().some((x) => x.toLowerCase() === v.toLowerCase())) {
      this.values.update((vs) => [...vs, v]);
    }
  }
}
