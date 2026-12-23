import { Component, input } from '@angular/core';
import { Line, Song } from './chordpro';
import { StrumView } from './strum-view';

/** Renders a parsed song: chords above the lyrics, sections, comments and tab blocks. */
@Component({
  selector: 'app-song-view',
  imports: [StrumView],
  template: `
    @for (section of song().sections; track $index) {
      <section class="section" [class]="'section ' + (section.type ? 'type-' + section.type : '')">
        @if (section.label || section.strum) {
          <h3 class="label">
            {{ section.label }}
            @if (section.strum) { <app-strum-view class="strum" [text]="section.strum" [beats]="beats()" [compact]="true" /> }
          </h3>
        }
        @for (line of section.lines; track $index) {
          @switch (line.kind) {
            @case ('lyrics') {
              <div class="line" [class.no-chords]="!hasChords(line)">
                @for (seg of segmentsOf(line); track $index) {
                  <span class="seg"><span class="chord">{{ seg.chord }}</span><span class="text">{{ seg.text }}</span></span>
                }
              </div>
            }
            @case ('comment') { <p class="comment">{{ textOf(line) }}</p> }
            @case ('tab') { <pre class="tab">{{ textOf(line) }}</pre> }
            @default { <div class="empty"></div> }
          }
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; line-height: 1.25; }
    .section { break-inside: auto; margin: 0 0 0.8em; }
    .label { margin: 0 0 0.2em; font-size: 0.8em; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
             color: var(--mat-sys-on-surface-variant); break-after: avoid; }
    .strum { margin-left: 0.6em; text-transform: none; letter-spacing: 0; font-weight: 400; vertical-align: middle; }
    .type-chorus { border-left: 3px solid var(--mat-sys-primary); padding-left: 0.6em; }
    .type-bridge { border-left: 3px dashed var(--mat-sys-outline); padding-left: 0.6em; }
    .line { break-inside: avoid; margin-bottom: 0.15em; }
    .seg { display: inline-flex; flex-direction: column; vertical-align: bottom; }
    .chord { font-weight: 700; color: var(--mat-sys-primary); min-height: 1.25em; padding-right: 0.35em; white-space: pre; }
    .no-chords .chord { display: none; }
    .text { white-space: pre-wrap; }
    .comment { margin: 0.2em 0; font-style: italic; color: var(--mat-sys-on-surface-variant); }
    .tab { margin: 0; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.85em; line-height: 1.15; break-inside: avoid; }
    .empty { height: 0.8em; }
  `,
})
export class SongView {
  readonly song = input.required<Song>();
  /** beats per bar, for section strumming patterns */
  readonly beats = input(4);

  hasChords(line: Line): boolean {
    return line.kind === 'lyrics' && line.segments.some((s) => s.chord);
  }

  segmentsOf(line: Line) {
    return line.kind === 'lyrics' ? line.segments : [];
  }

  textOf(line: Line): string {
    return line.kind === 'comment' || line.kind === 'tab' ? line.text : '';
  }
}
