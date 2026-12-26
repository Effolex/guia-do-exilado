import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import type { WidgetKind } from '../background/models';
import { IconComponent } from '../ui/icon.component';
import { WidgetBase } from '../tools/widget-base';
import { clock } from '../tools/tools.service';

const TICK_MS = 250;

@Component({
  selector: 'app-widget-map-timer',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (run(); as r) {
      <div class="cap" (mouseenter)="enter('map', $event)" (mouseleave)="leave()">
        <span class="ring" [title]="'widget.drag' | t"><app-icon name="compass" [size]="19" [stroke]="1.9" /></span>
        <span class="info">
          <strong class="time">{{ time() }}</strong>
          <span class="sub">{{ r.name }}</span>
        </span>
        @if (openId()) {
          <span class="acts">
            <button class="x" (click)="cmd({ type: 'map-timer-close' })" [title]="'widget.hideMapTimer' | t" [attr.aria-label]="'widget.hideMapTimer' | t">×</button>
          </span>
        }
      </div>
    }
  `,
  styleUrl: '../tools/capsule.scss',
})
export class WidgetMapTimerComponent extends WidgetBase {
  protected readonly kind: WidgetKind = 'maptimer';

  private readonly now = signal(Date.now());
  private readonly timer = setInterval(() => this.now.set(Date.now()), TICK_MS);

  protected readonly run = computed(() => this.snap()?.mapTimer?.run ?? null);
  // Counted here: the main window only sends something when the map changes.
  protected readonly time = computed(() => {
    const r = this.run();
    return r ? clock(r.secs * 1000 + Math.max(0, this.now() - r.since), true) : '';
  });

  override ngOnDestroy(): void {
    clearInterval(this.timer);
    super.ngOnDestroy();
  }
}
