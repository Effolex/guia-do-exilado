import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import type { CraftCostCommand, CraftCostView } from '../background/models';
import { TPipe } from '../i18n/i18n';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { IconComponent } from '../ui/icon.component';

// The craft being recorded, beside the stash prices (F7).
@Component({
  selector: 'app-craft-panel',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './craft-panel.component.html',
  styleUrl: './craft-panel.component.scss',
})
export class CraftPanelComponent {
  readonly view = input.required<CraftCostView>();
  // Local picture of a currency, by its English name.
  readonly icon = input.required<(key: string) => string>();
  readonly command = output<CraftCostCommand>();

  protected readonly unitIcon = UNIT_ICON;
  // Discarding asks once more.
  protected readonly sure = signal(false);

  // The overlay never takes the keyboard from the game: the amount is typed on these keys.
  protected readonly KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  protected readonly typed = signal('');
  protected readonly payer = signal('');
  private readonly asked = computed(() => this.view().paying.join());
  protected readonly payers = computed(() => this.view().rows.filter((r) => this.view().paying.includes(r.id)));
  protected readonly left = computed(() => {
    const r = this.payers().find((p) => p.id === this.payer());
    return r ? r.had - r.paid : null;
  });
  protected readonly tooMuch = computed(() => this.left() !== null && Number(this.typed()) > this.left()!);
  protected readonly canPay = computed(() => this.left() !== null && Number(this.typed()) > 0 && !this.tooMuch());

  constructor() {
    effect(() => {
      this.asked();
      this.typed.set('');
      this.payer.set('');
    });
    effect(() => {
      this.view();
      this.sure.set(false);
    });
  }

  protected press(key: string): void {
    this.typed.update((v) => (v + key).replace(/^0+/, '').slice(0, 6));
  }

  protected cmd(c: CraftCostCommand): void {
    this.command.emit(c);
  }
}
