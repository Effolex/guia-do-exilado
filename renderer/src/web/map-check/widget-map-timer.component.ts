import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n, TPipe } from '../i18n/i18n';
import type { WidgetKind } from '../background/models';
import { IconComponent } from '../ui/icon.component';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { WidgetBase } from '../tools/widget-base';
import { clock } from '../tools/tools.service';
import { divText } from './history-view';
import { haulPerHour } from './map-haul';

const TICK_MS = 250;

@Component({
  selector: 'app-widget-map-timer',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (run() || haul()) {
      <div class="cap" [class.counting]="haul()?.on" (mouseenter)="enter('map', $event)" (mouseleave)="leave()">
        <span class="ring" [title]="'widget.drag' | t"><app-icon [name]="haul()?.on ? 'coins' : 'compass'" [size]="19" [stroke]="1.9" /></span>
        @if (run(); as r) {
          <span class="info">
            <strong class="time">{{ time() }}</strong>
            <span class="sub">{{ r.name }}</span>
          </span>
        } @else if (haul()?.map) {
          <span class="info">
            <strong class="name">{{ haul()?.map }}</strong>
            <span class="sub">{{ 'haul.lastMap' | t }}</span>
          </span>
        }
        @if (haul(); as h) {
          <span class="info haul" [class.split]="run() || h.map">
            <strong class="total">
              @for (a of h.total; track a.unit; let first = $first) {
                @if (!first) {
                  <span class="eq">=</span>
                }
                <span>{{ a.n }}</span>
                <img [src]="unitIcon[a.unit]" [alt]="a.unit" />
              }
            </strong>
            <span class="sub">{{ h.note || (h.maps > 1 ? ('haul.totalN' | t: { n: h.maps }) : ('haul.total' | t)) }}</span>
          </span>
          @if (perHour(); as rate) {
            <span class="info haul split rate">
              <strong class="total">{{ rate }}</strong>
              <span class="sub">{{ 'haul.perHour' | t }}</span>
            </span>
          }
        }
        @if (split(); as s) {
          <button class="split-by" [class.on]="s.on" (click)="cmd({ type: 'haul-split' })" role="checkbox" [attr.aria-checked]="s.on" [title]="'haul.split.d' | t: { maps: s.names }">
            <span class="box">{{ s.on ? '✓' : '' }}</span>{{ 'haul.split' | t: { n: s.maps } }}
          </button>
        }
        @if (openId()) {
          <span class="acts">
            <button (click)="cmd({ type: 'haul-read' })" [title]="'haul.read' | t" [attr.aria-label]="'haul.read' | t"><app-icon name="bag" [size]="16" /></button>
            <button (click)="cmd({ type: 'haul-own' })" [title]="'haul.own' | t" [attr.aria-label]="'haul.own' | t"><app-icon name="scale" [size]="16" /></button>
            @if (haul()?.canUndo) {
              <button (click)="cmd({ type: 'haul-undo' })" [title]="'haul.undo' | t" [attr.aria-label]="'haul.undo' | t"><app-icon name="undo" [size]="16" /></button>
            }
            @if (haul()?.on) {
              <button class="x" (click)="cmd({ type: 'haul-stop' })" [title]="'haul.stop' | t" [attr.aria-label]="'haul.stop' | t">×</button>
            } @else {
              <button (click)="cmd({ type: 'haul-start' })" [title]="'haul.start' | t" [attr.aria-label]="'haul.start' | t"><app-icon name="coins" [size]="16" /></button>
              <button class="x" (click)="cmd({ type: 'map-timer-close' })" [title]="'widget.hideMapTimer' | t" [attr.aria-label]="'widget.hideMapTimer' | t">×</button>
            }
          </span>
        }
      </div>
      @if (haul()?.got?.length) {
        <div class="got">
          @for (g of haul()!.got; track g.name) {
            <span [title]="g.name">
              +{{ g.n }}
              @if (g.icon) {
                <img [src]="g.icon" [alt]="g.name" />
              } @else {
                {{ g.name }}
              }
            </span>
          }
        </div>
      }
    }
  `,
  styleUrls: ['../tools/capsule.scss', './widget-map-timer.component.scss'],
})
export class WidgetMapTimerComponent extends WidgetBase {
  protected readonly kind: WidgetKind = 'maptimer';

  private i18n = inject(I18n);
  private readonly now = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), TICK_MS);

  protected readonly unitIcon = UNIT_ICON;
  protected readonly run = computed(() => this.snap()?.mapTimer?.run ?? null);
  protected readonly haul = computed(() => this.snap()?.mapTimer?.haul ?? null);
  protected readonly split = computed(() => this.snap()?.mapTimer?.split ?? null);
  // Counted here: the main window only sends something when the map changes.
  protected readonly time = computed(() => {
    const r = this.run();
    return r ? clock(r.secs * 1000 + Math.max(0, this.now() - r.since), true) : '';
  });

  protected readonly perHour = computed(() => {
    const h = this.haul();
    const rate = h && haulPerHour(h, this.now());
    return rate ? divText(rate, this.i18n.locale()) : '';
  });

  override ngOnDestroy(): void {
    clearInterval(this.timer);
    super.ngOnDestroy();
  }
}
