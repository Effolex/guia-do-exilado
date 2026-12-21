import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TPipe } from '../../i18n/i18n';
import { suggestPrice } from '../filters/auto-price';
import { PriceCheckState } from '../price-check.state';
import { PriceService } from '../trade/price.service';

@Component({
  selector: 'app-price-estimate',
  imports: [TPipe, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './price-estimate.component.html',
  styleUrl: './price-estimate.component.scss',
})
export class PriceEstimateComponent {
  protected state = inject(PriceCheckState);
  protected svc = inject(PriceService);

  // Computed only from listings the site already returned and poe.ninja; no item data goes to third parties.
  protected readonly shown = computed(() => {
    const p = this.state.plan();
    return !!p && (p.mode === 'search' || p.mode === 'bulk');
  });
  private readonly bulkMode = computed(() => this.state.plan()?.mode === 'bulk');
  // The box shows "loading" while the modifiers are picked and the first search runs, so the window does not grow when the price arrives.
  protected readonly loading = computed(() => this.shown() && (this.state.autoBusy() || (this.svc.busy() && !this.svc.listings().length && !this.svc.bulk().length)));
  // Exchange items (currency, runes, essences...): poe.ninja's price next to the offers.
  protected readonly ninjaRef = computed(() => (this.bulkMode() ? (this.svc.reference()?.div ?? null) : this.state.uniqueRef()));

  protected readonly estimate = computed(() => {
    if (!this.shown() || this.state.autoBusy()) return null;
    // The exchange has one price per unit and nothing to compare: the cheapest offer that is not bait.
    const s = this.bulkMode() ? suggestPrice(this.svc.bulk()) : suggestPrice(this.svc.listings(), this.state.compare(), { variant: this.state.variant() });
    if (!s) return null;
    const total = this.bulkMode() ? this.svc.bulk().length : this.svc.total();
    const close = s.basis === 'similar' ? s.similar : s.basis === 'price' ? s.n : 0;
    // poe.ninja is shown next to it but never changes the price or the confidence: its average of a unique is often far off.
    return { ...s, unique: !!this.state.plan()?.unique, level: total >= 20 && close >= 5 ? 'high' : total >= 5 && close >= 2 ? 'mid' : 'low' };
  });

  // The price in the main currencies: worth at least 1 divine = divine and chaos; at least 1 chaos = chaos and exalted; less = exalted.
  protected readonly amounts = computed(() => {
    const est = this.estimate();
    this.svc.divRates(); // the currency prices may arrive after the listings
    if (!est) return [];
    const chaos = this.svc.inCurrency(est.price, 'chaos');
    const ids = est.price >= 1 ? ['divine', 'chaos'] : chaos !== null && chaos >= 1 ? ['chaos', 'exalted'] : ['exalted'];
    const out = ids
      .map((id) => ({ id, v: this.svc.inCurrency(est.price, id) }))
      .filter((x): x is { id: string; v: number } => x.v !== null)
      .map((x) => ({ id: x.id, n: this.svc.num(x.v), short: x.id === 'divine' ? 'div' : x.id === 'exalted' ? 'ex' : 'c', text: this.svc.currencyText(x.id) }));
    return out;
  });

  // Unique without listings on the market: only the poe.ninja reference.
  protected readonly refOnly = computed(() => this.shown() && !this.state.autoBusy() && !this.svc.busy() && this.svc.searched() && !this.estimate() && this.ninjaRef() !== null);
  protected readonly canResearch = computed(() => this.shown() && this.state.compare().length > 0);
}
