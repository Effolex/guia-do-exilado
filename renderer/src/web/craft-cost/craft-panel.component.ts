import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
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

  constructor() {
    effect(() => {
      this.view();
      this.sure.set(false);
    });
  }

  protected cmd(c: CraftCostCommand): void {
    this.command.emit(c);
  }
}
