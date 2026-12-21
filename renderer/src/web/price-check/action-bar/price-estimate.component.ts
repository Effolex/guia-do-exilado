import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TPipe } from '../../i18n/i18n';
import { suggestPrice } from '../filters/auto-price';
import { PriceCheckState } from '../price-check.state';
import { PriceService } from '../trade/price.service';

@Component({
  selector: 'app-price-estimate',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './price-estimate.component.html',
  styleUrl: './price-estimate.component.scss',
})
export class PriceEstimateComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);

  // Computed only from listings the site already returned; no item data goes to third parties.
  private readonly shown = computed(() => {
    const p = this.state.plan();
    return !!p && p.mode === 'search' && (p.rarity === 'Rare' || p.rarity === 'Magic') && !p.unique;
  });
  // The box shows "loading" while the modifiers are picked and the first search runs, so the window does not grow when the price arrives.
  protected readonly loading = computed(() => this.shown() && (this.state.autoBusy() || (this.svc.busy() && !this.svc.listings().length)));

  protected readonly estimate = computed(() => {
    if (!this.shown() || this.state.autoBusy()) return null;
    const s = suggestPrice(this.svc.listings());
    if (!s) return null;
    const total = this.svc.total();
    return { ...s, level: total >= 20 && s.n >= 8 ? 'high' : total >= 5 && s.n >= 3 ? 'mid' : 'low' };
  });
}
