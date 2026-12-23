import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { IconsService } from '../background/icons.service';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { keyLabel } from '../ui/key-label';
import { EMOTION_GROUPS, EMOTION_ITEMS, clampCount, normalizeStock, shortEmotion, stockTotal } from './anoint-logic';

const RESET_CONFIRM_MS = 3000;

// The thirteen emotions with their counts, and the reforge switch.
@Component({
  selector: 'app-anoint-stock',
  imports: [FormsModule, TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './anoint-stock.component.html',
  styleUrl: './anoint-stock.component.scss',
})
export class AnointStockComponent {
  private cfg = inject(ConfigService);
  private data = inject(DataService);
  private icons = inject(IconsService);

  private readonly stock = computed(() => normalizeStock(this.cfg.config().anoints?.stock));
  protected readonly total = computed(() => stockTotal(this.stock()));
  protected readonly reforge = computed(() => this.cfg.config().anoints?.reforge === true);
  protected readonly omnikey = computed(() => keyLabel(this.cfg.config().hotkeys?.omnikey || 'Capslock'));
  protected readonly confirmReset = signal(false);
  private resetTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly groups = computed(() =>
    EMOTION_GROUPS.map((g) => ({
      id: g.id,
      title: this.data.term('emotion.' + g.id),
      emotions: g.emotions.map((id) => {
        const name = this.data.gameName(EMOTION_ITEMS[id], 'items');
        return { id, name, short: shortEmotion(name), icon: this.icons.get(EMOTION_ITEMS[id]), count: this.stock()[id] };
      }),
    })),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.resetTimer) clearTimeout(this.resetTimer);
    });
  }

  protected setCount(e: string, value: unknown): void {
    this.cfg.patch('anoints', { stock: { ...this.stock(), [e]: clampCount(value) } });
  }

  // A clamped value equal to the saved one leaves the typed text (-3) in the field; show the real count on leave.
  protected showCount(field: HTMLInputElement, e: string): void {
    field.value = String(this.stock()[e]);
  }

  protected step(e: string, by: number): void {
    this.setCount(e, this.stock()[e] + by);
  }

  // Only in the field being edited: elsewhere the wheel scrolls the panel.
  protected wheel(ev: WheelEvent, e: string): void {
    if (!ev.deltaY || document.activeElement !== ev.currentTarget) return;
    ev.preventDefault();
    this.step(e, ev.deltaY < 0 ? 1 : -1);
  }

  protected reset(): void {
    if (this.resetTimer) clearTimeout(this.resetTimer);
    if (!this.confirmReset()) {
      this.confirmReset.set(true);
      this.resetTimer = setTimeout(() => this.confirmReset.set(false), RESET_CONFIRM_MS);
      return;
    }
    this.confirmReset.set(false);
    this.cfg.patch('anoints', { stock: normalizeStock({}) });
  }

  protected setReforge(on: boolean): void {
    this.cfg.patch('anoints', { reforge: on });
  }
}
