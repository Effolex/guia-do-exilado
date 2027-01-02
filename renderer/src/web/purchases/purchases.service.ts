import { Injectable, inject, signal } from '@angular/core';
import type { Purchase } from '../../../../ipc/models';
import { bridge } from '../background/bridge';
import { PriceDataService } from '../price-check/trade/price-data.service';
import { PriceService } from '../price-check/trade/price.service';

// Lives in the main window: writes down what each currency was worth when the item was bought (poe.ninja, not the trade site).
@Injectable({ providedIn: 'root' })
export class PurchasesService {
  private data = inject(PriceDataService);
  private prices = inject(PriceService);

  readonly list = signal<Purchase[]>([]);
  // Once per run for each purchase: a currency without a price must not be asked for again and again.
  private readonly asked = new Set<string>();
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    bridge.purchases.onChanged((list) => this.show(list));
    void bridge.purchases.list().then((list) => this.show(list));
  }

  // The rates that turn divine into chaos and exalted.
  warm(): void {
    void this.prepare().catch(() => undefined);
  }

  setAmount(id: string, amount: number): void {
    void bridge.purchases.patch(id, { amount });
  }

  remove(id: string): void {
    void bridge.purchases.remove(id);
  }

  private show(list: Purchase[]): void {
    this.list.set(list);
    for (const p of list) {
      if (p.one !== null || this.asked.has(p.id)) continue;
      this.asked.add(p.id);
      this.queue = this.queue.then(() => this.price(p)).catch(() => undefined);
    }
  }

  private prepare(): Promise<string | null> {
    this.prices.syncLeague();
    return this.prices.prepare();
  }

  private async price(p: Purchase): Promise<void> {
    const one = p.currency === 'divine' ? 1 : await this.unit(p.currency);
    if (one) await bridge.purchases.patch(p.id, { one });
  }

  private async unit(id: string): Promise<number | null> {
    if (await this.prepare()) return null;
    const item = this.data.currency(id);
    return item ? this.prices.unitPrice(item) : null;
  }
}
