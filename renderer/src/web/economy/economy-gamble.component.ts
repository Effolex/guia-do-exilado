import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import { DataService } from '../background/data.service';
import { tradeSiteUrl } from '../background/trade-site';
import { I18n, TPipe } from '../i18n/i18n';
import { EconomyState, KINDS } from './economy.state';
import { GambleRow, ListingPrice, baseSearch, currencyPicture, firstPricedListing, gambleRows, searchUrl } from './economy-trade';

const UNIQUE_KINDS = KINDS.filter((k) => k.section === 'eco.uniques').map((k) => k.id);
const TOP = 60;
const FETCH_LISTINGS = 10;

interface BaseCost {
  busy: boolean;
  price?: ListingPrice;
  error?: string;
}

// "Gamble": white bases worth an Orb of Chance, by the price of the unique they can turn into.
@Component({
  selector: 'app-economy-gamble',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './economy-gamble.component.html',
  styleUrl: './eco2.scss',
})
export class EconomyGambleComponent implements OnInit {
  protected readonly eco = inject(EconomyState);
  private game = inject(DataService);
  private i18n = inject(I18n);

  private readonly catalog = signal<{ name: string; base: string }[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly costs = signal<Record<string, BaseCost>>({});
  protected readonly text = signal('');

  protected readonly rows = computed<GambleRow[]>(() => {
    const data = this.eco.data();
    const byName = new Map<string, { div: number; icon: string; base: string }[]>();
    for (const k of UNIQUE_KINDS) for (const r of data[k] ?? []) byName.set(r.name, [...(byName.get(r.name) ?? []), { div: r.div, icon: r.icon, base: r.base ?? '' }]);
    const price = (name: string, base: string) => {
      const list = byName.get(name) ?? [];
      return list.find((x) => x.base === base) ?? list[0] ?? null;
    };
    const q = this.text().trim().toLowerCase();
    const all = gambleRows(this.catalog(), price);
    return (q ? all.filter((r) => r.base.toLowerCase().includes(q) || r.uniques.some((u) => u.name.toLowerCase().includes(q) || this.game.gameName(u.name).toLowerCase().includes(q))) : all).slice(0, TOP);
  });

  protected readonly divIcon = computed(() => currencyPicture('divine', (n) => this.eco.orbIcon(n)).icon);

  async ngOnInit(): Promise<void> {
    try {
      const r = await fetch('data/item-catalog.json');
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { uniques?: Record<string, { name: string; base: string }> };
      this.catalog.set(Object.values(j.uniques ?? {}));
      await Promise.all(UNIQUE_KINDS.filter((k) => !this.eco.data()[k]).map((k) => this.eco.loadKind(k).catch(() => undefined)));
      if (!UNIQUE_KINDS.some((k) => this.eco.data()[k]?.length)) this.failed.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected openBase(base: string): void {
    void bridge.files.openExternal(tradeSiteUrl(searchUrl(this.eco.league(), baseSearch(base)), this.game.namesMode()));
  }

  // One search per click, like the price check.
  protected async cost(base: string): Promise<void> {
    if (this.costs()[base]?.busy) return;
    this.setCost(base, { busy: true });
    try {
      const s = await bridge.price.search(this.eco.league(), baseSearch(base));
      if (!s.ok) throw new Error(s.error);
      const ids = s.data.result.slice(0, FETCH_LISTINGS);
      if (!ids.length) return this.setCost(base, { busy: false, error: this.i18n.t('eco2.gamble.noListing') });
      const f = await bridge.price.fetch(ids, s.data.id);
      if (!f.ok) throw new Error(f.error);
      const price = firstPricedListing(f.data);
      this.setCost(base, price ? { busy: false, price } : { busy: false, error: this.i18n.t('eco2.gamble.noListing') });
    } catch (e) {
      this.setCost(base, { busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  protected curIcon(id: string): string {
    return currencyPicture(id, (n) => this.eco.orbIcon(n)).icon || (this.eco.currencyRows().find((r) => r.id === id)?.icon ?? '');
  }

  protected curName(id: string): string {
    const name = currencyPicture(id, () => '').name || this.eco.currencyRows().find((r) => r.id === id)?.name;
    return name ? this.game.gameName(name) : id;
  }

  protected baseName(base: string): string {
    return this.game.gameName(base);
  }

  private setCost(base: string, c: BaseCost): void {
    this.costs.update((m) => ({ ...m, [base]: c }));
  }
}
