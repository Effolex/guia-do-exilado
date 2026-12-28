import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { parseItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import type { CraftCostCommand, CraftCostView } from '../background/models';
import { iconKey } from '../background/icons.service';
import { DataService } from '../background/data.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { exchangeItem } from '../price-check/filters/create-exchange-plan';
import { PriceDataService } from '../price-check/trade/price-data.service';
import { PriceService } from '../price-check/trade/price.service';
import { type Craft, type CraftStack, type SavedCraft, addStack, clean, costOf, isActive, isComplete, itemHead, newCraft, pendingRows, readCraft, readHistory, removeRow, sameItem, saveCraft, spentOf, toggleEmpty } from './craft-cost';

const KEY = 'gde.craftcost.v1';
const HISTORY_KEY = 'gde.craftcost.history.v1';
const MAX_UNDO = 30;

const IDLE: CraftCostView = { phase: 'idle', before: null, after: null, rows: [], pending: 0, total: [], note: '', canUndo: false, buying: false, other: '' };

// The main window keeps the craft; the F7 overlay only draws it. Prices come from poe.ninja: the trade site's search limit is not spent.
@Injectable({ providedIn: 'root' })
export class CraftCostService {
  private data = inject(DataService);
  private i18n = inject(I18n);
  private itemLang = inject(ItemLangService);
  private priceData = inject(PriceDataService);
  private prices = inject(PriceService);

  private readonly craft = signal<Craft | null>(readCraft(localStorage.getItem(KEY)));
  readonly history = signal<SavedCraft[]>(readHistory(localStorage.getItem(HISTORY_KEY)));
  private readonly past = signal<(Craft | null)[]>([]);
  private readonly note = signal('');
  private readonly buying = signal(false);
  // Text of an item that does not look like the one being crafted.
  private readonly other = signal('');
  // One stack at a time: the first Portuguese item waits for the lists.
  private queue: Promise<void> = Promise.resolve();

  readonly view = computed<CraftCostView>(() => {
    const c = this.craft();
    if (!c) return { ...IDLE, note: this.note(), canUndo: this.past().length > 0 };
    const head = (text: string) => {
      const h = itemHead(text);
      return { name: h.name, rarity: h.rarity };
    };
    const rows = c.rows.map((r) => ({ id: r.id, key: iconKey(r.text), name: this.data.gameName(r.text), image: r.image, had: r.start + r.bought, now: r.now, spent: spentOf(r), one: r.one }));
    const { div, unpriced } = costOf(rows.map((r) => ({ n: r.spent ?? 0, one: r.one })));
    return {
      phase: c.done ? 'done' : c.after === null ? 'open' : 'end',
      before: head(c.before),
      after: c.after === null ? null : head(c.after),
      rows: rows.map(({ one: _one, ...r }) => r),
      pending: pendingRows(c),
      total: this.prices.totalIn(div),
      note: [this.note(), unpriced ? this.i18n.t('haul.unpriced', { n: unpriced }) : ''].filter(Boolean).join(' · '),
      canUndo: this.past().length > 0,
      buying: this.buying(),
      other: this.other() && itemHead(this.other()).name,
    };
  });

  constructor() {
    this.keep(KEY, () => this.craft());
    this.keep(HISTORY_KEY, () => this.history());
    effect(() => bridge.craft.sendState(this.view()));
    bridge.craft.onItem((copy) => (copy.stack ? this.onStack(copy.text) : this.onItem(copy.text)));
    bridge.craft.onCommand((cmd) => this.run(cmd));
    if (this.craft()) this.warm();
  }

  private keep(key: string, value: () => unknown): void {
    effect(() => {
      const v = value();
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {
        /* no space left: carries on without saving */
      }
    });
  }

  // The rates that turn divine into chaos and exalted.
  warm(): void {
    void this.prepare().catch(() => undefined);
  }

  private prepare(): Promise<string | null> {
    this.prices.syncLeague();
    return this.prices.prepare();
  }

  private onItem(text: string): void {
    const c = this.craft();
    this.other.set('');
    if (!isActive(c)) return this.begin(text);
    if (clean(text) === c.before) return this.note.set(this.i18n.t('craftcost.unchanged'));
    if (sameItem(c.before, text)) return this.finish(text);
    this.other.set(text);
    this.note.set('');
  }

  private begin(text: string): void {
    this.buying.set(false);
    this.change(newCraft(text, Date.now()), '');
    // The lists load while the player goes for the first stack.
    this.warm();
  }

  private finish(text: string): void {
    const c = this.craft();
    if (!isActive(c)) return;
    this.change({ ...c, after: clean(text) }, c.rows.length ? '' : this.i18n.t('craftcost.noStacks'));
  }

  private onStack(text: string): void {
    const id = this.craft()?.id;
    const buy = this.buying();
    this.buying.set(false);
    this.queue = this.queue.then(() => this.count(text, id, buy)).catch(() => this.note.set(this.i18n.t('price.unexpected')));
  }

  private async count(text: string, id: string | undefined, buy: boolean): Promise<void> {
    const err = (this.itemLang.isPt(text) && (await this.itemLang.load())) || (await this.prepare());
    if (err) return this.note.set(err);
    const parsed = parseItem(this.itemLang.translate(text));
    // Some keys come as Normal and with no stack size; the main process already chose what can be counted.
    const item = parsed && exchangeItem({ ...parsed, rarity: 'Currency' }, this.priceData);
    if (!item) return this.note.set(this.i18n.t('haul.unknown'));
    const stack: CraftStack = { id: item.id, group: item.group, text: item.text, image: item.image, n: item.stack, one: await this.prices.unitPrice(item) };
    const c = this.craft();
    // Discarded, finished or replaced while the lists were loading.
    if (!isActive(c) || c.id !== id) return;
    const { craft, result } = addStack(c, stack, buy);
    const said = this.i18n.t('craftcost.did.' + result, { n: stack.n, item: this.data.gameName(stack.text) });
    if (craft === c) this.note.set(said);
    else this.change(craft, said);
  }

  // Every step goes through here: it can be undone, and the craft ends by itself when nothing is left to copy.
  private change(next: Craft | null, note: string): void {
    this.past.update((p) => [...p, this.craft()].slice(-MAX_UNDO));
    this.note.set(note);
    if (!next || next.done || !isComplete(next)) return this.craft.set(next);
    const done = { ...next, done: true };
    this.craft.set(done);
    this.history.update((h) => saveCraft(h, done));
    void this.reprice(done);
  }

  // A price that was missing when the stack was copied.
  private async reprice(c: Craft): Promise<void> {
    if (c.rows.every((r) => r.one !== null)) return;
    const rows = await Promise.all(c.rows.map(async (r) => (r.one === null ? { ...r, one: await this.prices.unitPrice(r) } : r)));
    if (this.craft() !== c || rows.every((r, i) => r.one === c.rows[i].one)) return;
    const priced = { ...c, rows };
    this.craft.set(priced);
    this.history.update((h) => saveCraft(h, priced));
  }

  private undo(): void {
    const past = this.past();
    if (!past.length) return;
    const now = this.craft();
    const back = past[past.length - 1];
    // Going back into the craft takes it out of the history until it ends again.
    if (now?.done && !back?.done) this.remove(now.id);
    this.past.set(past.slice(0, -1));
    this.craft.set(back);
    this.other.set('');
    this.note.set(this.i18n.t('craftcost.undone'));
  }

  run(cmd: CraftCostCommand): void {
    const c = this.craft();
    const other = untracked(() => this.other());
    if (cmd.type !== 'buy') this.buying.set(false);
    switch (cmd.type) {
      case 'undo':
        return this.undo();
      case 'buy':
        return this.buying.update((v) => !v && isActive(c));
      case 'same':
        this.other.set('');
        return other ? this.finish(other) : undefined;
      case 'new':
        this.other.set('');
        return other ? this.begin(other) : undefined;
      case 'discard':
        this.other.set('');
        return isActive(c) ? this.change(null, '') : undefined;
      case 'close':
        this.past.set([]);
        this.note.set('');
        return c?.done ? this.craft.set(null) : undefined;
      case 'empty':
        return isActive(c) ? this.change(toggleEmpty(c, cmd.id), '') : undefined;
      case 'remove':
        return isActive(c) ? this.change(removeRow(c, cmd.id), '') : undefined;
    }
  }

  // ---------- History screen ----------

  patch(id: string, values: Partial<Pick<SavedCraft, 'base' | 'sold'>>): void {
    this.history.update((h) => h.map((c) => (c.id === id ? { ...c, ...values } : c)));
  }

  remove(id: string): void {
    this.history.update((h) => h.filter((c) => c.id !== id));
  }
}
