import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { TipItem, TipLine } from './price-tip';

const SMALL = new Set(['prop', 'req', 'socket', 'state']);

// Game-like item box: the price check eye, the Minha build tab and the Alt+B card draw items with it.
@Component({
  selector: 'app-item-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'r-' + tip().rarity + (side() ? ' with-side' : '')" },
  template: `
    <div class="head">
      @for (line of tip().title; track $index) {
        <div>{{ line }}</div>
      }
    </div>
    <div class="main">
      @if (tip().icon) {
        <img class="icon" [src]="tip().icon" alt="" />
      }
      <div class="body">
        @for (part of shown(); track $index; let last = $last) {
          @let sec = part.lines;
          @if (compact() && isSmall(sec)) {
            <div class="sec small">
              <div class="ln">
                @for (l of sec; track $index; let lastL = $last) {
                  <span class="lb">{{ l.label }}</span><span [class]="l.tone ? 'tone-' + l.tone : ''">{{ l.text }}</span>
                  @if (!lastL) {
                    <span class="dot">·</span>
                  }
                }
              </div>
            </div>
          } @else {
          <div class="sec">
            @for (l of sec; track $index) {
              <div class="ln" [class]="'k-' + l.kind">
                @if (side(); as sd) {
                  <span class="side" [class]="'side ' + (sd[l.text]?.cls ?? '')" [title]="sd[l.text]?.text ?? ''">{{ sd[l.text]?.text ?? '' }}</span>
                }
                <span class="txt">
                  @if (l.label) {
                    <span class="lb">{{ l.label }}</span>
                  }
                  <span [class]="l.tone ? 'tone-' + l.tone : ''">{{ l.text }}</span>
                  @if (l.tier) {
                    <span class="tier" [class.s]="l.tier.startsWith('S')">{{ l.tier }}</span>
                  }
                </span>
              </div>
            }
            @if (part.bonded) {
              <button type="button" class="more" (click)="bonded.set(true)">+ {{ part.bonded }} Bonded</button>
            }
          </div>
          }
          @if (!last) {
            <hr />
          }
        }
      @if (lost()?.length) {
          <hr />
          <div class="sec lost">
            <div class="ln k-lost-h">{{ lostTitle() }}</div>
            <div class="ln k-lost">{{ lost()!.join(' · ') }}</div>
          </div>
        }
      @if (footer()?.length) {
          <hr />
          <div class="sec foot">
            @for (f of footer(); track $index) {
              <div class="ln k-foot">{{ f }}</div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      background: #000;
      border: 1px solid #5c4a35;
      border-radius: 6px;
      color: #d6cdbf;
      font-family: var(--font-body);
      font-size: var(--fs-sm);
      overflow: hidden;
    }
    .small .ln,
    :host(.with-side) .small .ln {
      display: block;
      text-align: center;
    }
    .small .dot {
      margin: 0 6px;
      color: #5c4a35;
    }
    .more {
      display: block;
      margin: 2px auto 0;
      padding: 0 6px;
      border: 0;
      background: transparent;
      color: #8a8174;
      font: inherit;
      font-size: 0.85em;
      cursor: pointer;
      &:hover {
        color: #d6cdbf;
      }
    }
    .lost .ln,
    :host(.with-side) .lost .ln {
      display: block;
      text-align: center;
      color: #b0886a;
      font-style: italic;
      font-size: 0.9em;
    }
    .lost .k-lost-h {
      font-style: normal;
      color: #8a8174;
    }
    .foot .ln,
    :host(.with-side) .foot .ln {
      display: block;
      color: #9d9384;
      text-align: center;
    }
    .foot .ln:first-child {
      color: #d6cdbf;
    }
    // With the player's own values: a left column beside every line (the icon makes room).
    :host(.with-side) .icon {
      display: none;
    }
    // Only the mod lines get the left column; properties, requirements and the like stay centred across the box.
    :host(.with-side) .ln {
      display: grid;
      grid-template-columns: minmax(0, 42%) minmax(0, 1fr);
      gap: 10px;
      align-items: baseline;
    }
    :host(.with-side) .ln.k-prop,
    :host(.with-side) .ln.k-req,
    :host(.with-side) .ln.k-socket,
    :host(.with-side) .ln.k-desc,
    :host(.with-side) .ln.k-flavour,
    :host(.with-side) .ln.k-state {
      display: block;
    }
    :host(.with-side) .ln.k-prop .side,
    :host(.with-side) .ln.k-req .side,
    :host(.with-side) .ln.k-socket .side,
    :host(.with-side) .ln.k-desc .side,
    :host(.with-side) .ln.k-flavour .side,
    :host(.with-side) .ln.k-state .side {
      display: none;
    }
    :host(.with-side) .txt {
      text-align: left;
    }
    // One line per row: long text is cut with "…" and shown whole on hover.
    .side {
      text-align: right;
      font-size: 0.85em;
      color: #8a8174;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .side.up {
      color: #7fd18b;
    }
    .side.down {
      color: #ec6a5a;
    }
    .side.lost {
      color: #b0886a;
      font-style: italic;
    }
    .head {
      padding: 6px 10px;
      text-align: center;
      font-family: var(--font-title);
      font-size: var(--fs-sm);
      letter-spacing: 0.04em;
      background: linear-gradient(180deg, #2a2118, #120e0a);
      border-bottom: 1px solid #3a2f23;
    }
    :host(.r-normal) .head {
      color: #e8e2d6;
    }
    :host(.r-magic) .head {
      color: #8888ff;
    }
    :host(.r-rare) .head {
      color: #ffff77;
    }
    :host(.r-unique) .head {
      color: #ff8a32;
    }
    :host(.r-gem) .head {
      color: #1ba29b;
    }
    :host(.r-currency) .head {
      color: #aa9e82;
    }
    .main {
      display: flex;
      align-items: flex-start;
    }
    .icon {
      flex: none;
      max-width: 96px;
      max-height: 190px;
      margin: 8px 0 8px 8px;
      object-fit: contain;
    }
    .body {
      flex: 1;
      min-width: 0;
      padding: 6px 8px;
      text-align: center;
    }
    .ln {
      line-height: 1.35;
    }
    .lb {
      color: #8a8275;
    }
    .k-implicit,
    .k-enchant,
    .k-rune {
      color: #8f8fff;
    }
    .k-enchant {
      color: #b8b8ff;
    }
    .k-rune {
      color: #d6cdbf;
    }
    .k-explicit,
    .k-crafted {
      color: #8f8fff;
    }
    .k-fractured {
      color: #b59a58;
    }
    .k-desecrated {
      color: #9fd3c2;
    }
    .k-desc,
    .k-flavour {
      color: #af6025;
      font-style: italic;
    }
    .k-req {
      color: #8a8275;
    }
    .k-state {
      color: #d20000;
    }
    .tone-1 {
      color: #8888ff;
    }
    .tone-4 {
      color: #e0643c;
    }
    .tone-5 {
      color: #6a9ee0;
    }
    .tone-6 {
      color: #f0d050;
    }
    .tone-7 {
      color: #d02090;
    }
    .tone-9 {
      color: #d20000;
    }
    .tier {
      margin-left: 6px;
      font-size: var(--fs-xs);
      color: #ff9a9a;
      &.s {
        color: #8fc4ff;
      }
    }
    hr {
      border: 0;
      height: 2px;
      margin: 5px 0;
      background: linear-gradient(90deg, transparent, #6b5d4a, transparent);
    }
  `,
})
export class ItemBoxComponent {
  readonly tip = input.required<TipItem>();
  // Minha build › Mercado: per line text, the player's own item value shown on the left of that line.
  readonly side = input<Record<string, { text: string; cls: string }> | null>(null);
  // Totals under the lines (Minha build › Mercado), like the trade site's "Sum:" and pseudo lines.
  readonly footer = input<string[] | null>(null);
  // Compact box: small sections (item level, sockets, requirements) on one line, Bonded lines folded.
  readonly compact = input(false);
  // My item's lines the listing does not have (shown as one block).
  readonly lost = input<string[] | null>(null);
  readonly lostTitle = input('');
  protected readonly bonded = signal(false);

  // Sections to draw; in a compact box the Bonded lines fold into a "+ n Bonded" button.
  protected readonly shown = computed(() => {
    const hide = this.compact() && !this.bonded();
    const parts = this.tip()
      .sections.map((sec) => {
        const lines = hide ? sec.filter((l) => !/^Bonded:/i.test(l.text)) : sec;
        return { lines, bonded: sec.length - lines.length };
      })
      .filter((p) => p.lines.length || p.bonded);
    if (!this.compact()) return parts;
    // Requirements, item level and sockets share one line (the properties keep theirs).
    const out: typeof parts = [];
    parts.forEach((p, i) => {
      const prev = out[out.length - 1];
      if (i > 1 && prev && this.isSmall(prev.lines) && this.isSmall(p.lines) && !p.bonded) prev.lines = [...prev.lines, ...p.lines];
      else out.push({ ...p });
    });
    return out;
  });

  protected isSmall(sec: TipLine[]): boolean {
    return sec.length > 0 && sec.every((l) => SMALL.has(l.kind));
  }
}
