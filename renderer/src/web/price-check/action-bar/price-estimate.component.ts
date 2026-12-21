import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TPipe } from '../../i18n/i18n';
import { suggestPrice } from '../filters/auto-price';
import { PriceCheckState } from '../price-check.state';
import { PriceService } from '../trade/price.service';

const FAR_ABOVE_REF = 5;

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
    // Far above poe.ninja's price for the unique: worth a look at the listings before trusting it.
    const ref = this.ninjaRef();
    const farAbove = ref !== null && s.price > ref * FAR_ABOVE_REF;
    return { ...s, farAbove, unique: !!this.state.plan()?.unique, level: farAbove ? 'low' : total >= 20 && close >= 5 ? 'high' : total >= 5 && close >= 2 ? 'mid' : 'low' };
  });

  // Unique without listings on the market: only the poe.ninja reference.
  protected readonly refOnly = computed(() => this.shown() && !this.state.autoBusy() && !this.svc.busy() && this.svc.searched() && !this.estimate() && this.ninjaRef() !== null);
  protected readonly canResearch = computed(() => this.shown() && this.state.compare().length > 0);
}
