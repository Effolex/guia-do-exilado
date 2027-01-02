import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { Purchase } from '../../../../ipc/models';
import { DataService } from '../background/data.service';
import { IconsService } from '../background/icons.service';
import { itemHead } from '../craft-cost/craft-cost';
import { ItemSheetComponent } from '../craft-cost/item-sheet.component';
import { I18n, TPipe } from '../i18n/i18n';
import { PriceService } from '../price-check/trade/price.service';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { IconComponent } from '../ui/icon.component';
import { payPicture, totalSpent, withoutNote } from './purchase';
import { PurchasesService } from './purchases.service';

const REMOVE_CONFIRM_MS = 4000;

@Component({
  selector: 'app-purchases',
  imports: [NgTemplateOutlet, TPipe, IconComponent, ItemSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './purchases.component.html',
  styleUrls: ['../tools/tool-panels.scss', './purchases.component.scss'],
})
export class PurchasesComponent {
  private service = inject(PurchasesService);
  private prices = inject(PriceService);
  private data = inject(DataService);
  private icons = inject(IconsService);
  private i18n = inject(I18n);

  protected readonly unitIcon = UNIT_ICON;
  private readonly picked = signal('');
  protected readonly sureId = signal('');
  private sureTimer = 0;

  protected readonly list = computed(() =>
    this.service.list().map((p) => {
      const { icon, name } = payPicture(p.currency, (n) => this.icons.get(n));
      return {
        p,
        head: itemHead(p.text),
        n: p.amount.toLocaleString(this.i18n.locale()),
        icon,
        currency: this.data.gameName(name),
        when: new Date(p.at).toLocaleString(this.i18n.locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      };
    }),
  );
  protected readonly open = computed(() => this.list().find((x) => x.p.id === this.picked()) ?? this.list()[0] ?? null);
  protected readonly text = computed(() => withoutNote(this.open()?.p.text ?? ''));
  protected readonly spent = computed(() => totalSpent(this.service.list()));

  constructor() {
    void this.icons.load();
    this.service.warm();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.sureTimer));
  }

  protected total(div: number): { n: string; unit: 'div' | 'ex' | 'c' }[] {
    return this.prices.totalIn(div);
  }

  protected pick(id: string): void {
    this.picked.set(id);
  }

  protected setAmount(p: Purchase, el: HTMLInputElement): void {
    const n = Number(el.value.trim().replace(',', '.'));
    if (Number.isFinite(n) && n > 0) this.service.setAmount(p.id, n);
    else el.value = String(p.amount);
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
