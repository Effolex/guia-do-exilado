import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { IconsService } from '../background/icons.service';
import { I18n, TPipe } from '../i18n/i18n';
import { PriceService } from '../price-check/trade/price.service';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { IconComponent } from '../ui/icon.component';
import { tierTone } from '../ui/mod-row';
import { type SavedCraft, costOf, itemBlocks, itemHead } from './craft-cost';
import { CraftCostService } from './craft-cost.service';

const REMOVE_CONFIRM_MS = 4000;

@Component({
  selector: 'app-craft-cost-history',
  imports: [NgTemplateOutlet, TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './craft-cost-history.component.html',
  styleUrls: ['../tools/tool-panels.scss', './craft-cost-history.component.scss'],
})
export class CraftCostHistoryComponent {
  private service = inject(CraftCostService);
  private prices = inject(PriceService);
  private data = inject(DataService);
  private icons = inject(IconsService);
  private i18n = inject(I18n);
  private cfg = inject(ConfigService);

  protected readonly unitIcon = UNIT_ICON;
  protected readonly tierTone = tierTone;
  protected readonly key = computed(() => this.cfg.config().hotkeys.stashPrices || '—');
  private readonly picked = signal('');
  protected readonly sureId = signal('');
  private sureTimer = 0;

  protected readonly list = computed(() =>
    this.service.history().map((c) => {
      const { div, unpriced } = costOf(c.rows);
      return { c, div, unpriced, head: itemHead(c.after || c.before), when: new Date(c.at).toLocaleString(this.i18n.locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) };
    }),
  );
  protected readonly open = computed(() => this.list().find((x) => x.c.id === this.picked()) ?? this.list()[0] ?? null);

  protected readonly rows = computed(() =>
    (this.open()?.c.rows ?? []).map((r) => ({ name: this.data.gameName(r.text), icon: this.icons.get(r.text) || r.image, n: r.n, div: r.one === null ? null : r.one * r.n })).sort((a, b) => (b.div ?? 0) - (a.div ?? 0)),
  );

  protected readonly items = computed(() => {
    const c = this.open()?.c;
    if (!c) return [];
    return [
      { label: 'craftcost.before', head: itemHead(c.before), blocks: itemBlocks(c.before, c.after || c.before), side: 'old' },
      // Not there when the craft was finished without copying the item again.
      ...(c.after ? [{ label: 'craftcost.after', head: itemHead(c.after), blocks: itemBlocks(c.after, c.before), side: 'new' }] : []),
    ];
  });

  constructor() {
    void this.icons.load();
    this.service.warm();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.sureTimer));
  }

  protected total(div: number): { n: string; unit: 'div' | 'ex' | 'c' }[] {
    return this.prices.totalIn(div);
  }

  protected abs(n: number): number {
    return Math.abs(n);
  }

  protected pick(id: string): void {
    this.picked.set(id);
  }

  protected setPrice(c: SavedCraft, field: 'base' | 'sold', el: HTMLInputElement): void {
    const n = Number(el.value.trim().replace(',', '.'));
    const value = Number.isFinite(n) && n > 0 ? n : null;
    this.service.patch(c.id, { [field]: value });
    el.value = value === null ? '' : String(value);
  }

  // The first click asks; a second one within a few seconds deletes.
  protected remove(id: string): void {
    clearTimeout(this.sureTimer);
    if (this.sureId() === id) {
      this.sureId.set('');
      return this.service.remove(id);
    }
    this.sureId.set(id);
    this.sureTimer = window.setTimeout(() => this.sureId.set(''), REMOVE_CONFIRM_MS);
  }
}
