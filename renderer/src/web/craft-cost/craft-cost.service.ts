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
import { type Craft, type CraftStack, type SavedCraft, addStack, clean, costOf, editRow, hadOf, isActive, isComplete, itemHead, newCraft, payWith, pendingRows, readCraft, readHistory, removeRow, sameItem, saveCraft, settle, spentOf, toggleEmpty } from './craft-cost';

const KEY = 'gde.craftcost.v1';
const HISTORY_KEY = 'gde.craftcost.history.v1';
const MINI_KEY = 'gde.craftcost.mini';
const NO_STASH_KEY = 'gde.craftcost.nostash';
const MAX_UNDO = 30;

const IDLE: CraftCostView = { phase: 'idle', before: null, after: null, rows: [], pending: 0, total: [], note: '', canUndo: false, buying: false, paying: [], finishing: false, mini: false, noStash: false, other: '' };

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
  // After a purchase: which stack paid for it. `bought` cannot be the answer.
  private readonly paying = signal<{ bought: string } | null>(null);
  // Finish was clicked before the finished item was copied.
  private readonly finishing = signal(false);
  private readonly mini = signal(localStorage.getItem(MINI_KEY) === 'true');
  private readonly noStash = signal(localStorage.getItem(NO_STASH_KEY) === 'true');
  // Text of an item that does not look like the one being crafted.
  private readonly other = signal('');
  // One stack at a time: the first Portuguese item waits for the lists.
  private queue: Promise<void> = Promise.resolve();

  readonly view = computed<CraftCostView>(() => {
    const c = this.craft();
    if (!c) return { ...IDLE, mini: this.mini(), noStash: this.noStash(), note: this.note(), canUndo: this.past().length > 0 };
    const head = (text: string) => {
      const h = itemHead(text);
      return { name: h.name, rarity: h.rarity };
    };
    const rows = c.rows.map((r) => ({ id: r.id, key: iconKey(r.text), name: this.data.gameName(r.text), image: r.image, had: r.start + r.bought, paid: r.paid, now: r.now, spent: spentOf(r), wait: c.after !== null && (r.now === null || r.early), one: r.one }));
    const { div, unpriced } = costOf(rows.map((r) => ({ n: r.spent ?? 0, one: r.one })));
    return {
      phase: c.done ? 'done' : c.after === null ? 'open' : 'end',
      before: head(c.before),
      after: c.after === null ? null : head(c.after),
      rows: rows.map(({ one: _one, ...r }) => r),
      finishing: this.finishing(),
      mini: this.mini() && !this.other() && !this.paying(),
      noStash: this.noStash(),
      pending: pendingRows(c),
      total: this.prices.totalIn(div),
      note: [this.note(), unpriced ? this.i18n.t('haul.unpriced', { n: unpriced }) : ''].filter(Boolean).join(' · '),
      canUndo: this.past().length > 0,
      buying: this.buying(),
      paying: this.paying() ? this.payers(c, this.paying()!.bought) : [],
      other: this.other() && itemHead(this.other()).name,
    };
  });

  constructor() {
    this.keep(KEY, () => this.craft());
    this.keep(HISTORY_KEY, () => this.history());
    this.keep(MINI_KEY, () => this.mini());
    this.keep(NO_STASH_KEY, () => this.noStash());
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

  private readonly payers = (c: Craft, bought: string): string[] => c.rows.filter((r) => r.id !== bought && hadOf(r) > 0).map((r) => r.id);

  private begin(text: string): void {
    this.buying.set(false);
    this.paying.set(null);
    this.finishing.set(false);
    this.change(newCraft(text, Date.now()), '');
    // The lists load while the player goes for the first stack.
    this.warm();
  }

  private finish(text: string): void {
    const c = this.craft();
    if (!isActive(c)) return;
    const ended = { ...c, after: clean(text) };
    if (this.finishing() && c.rows.length) return this.change(settle(ended), '');
    this.change(ended, c.rows.length ? '' : this.i18n.t('craftcost.noStacks'));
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
    if (buy && this.payers(craft, stack.id).length) this.paying.set({ bought: stack.id });
    if (craft === c) this.note.set(said);
    else this.change(craft, said);
  }

  // Every step goes through here: it can be undone, and the craft ends by itself when nothing is left to copy or to answer.
  private change(next: Craft | null, note: string): void {
    this.past.update((p) => [...p, this.craft()].slice(-MAX_UNDO));
    this.note.set(note);
    const asked = this.paying();
    // The stack in question was left out: nothing to ask any more.
    if (asked && !(next && this.payers(next, asked.bought).length)) this.paying.set(null);
    if (!next || (!next.done && (this.paying() || !isComplete(next)))) return this.craft.set(next);
    const done = { ...next, done: true };
    this.finishing.set(false);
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
    // A correction made after the craft was saved.
    if (now?.done && back?.done && now.id === back.id) this.history.update((h) => saveCraft(h, back));
    this.past.set(past.slice(0, -1));
    this.craft.set(back);
    this.finishing.set(false);
    this.paying.set(null);
    this.other.set('');
    this.note.set(this.i18n.t('craftcost.undone'));
  }

  private pay(id: string, n: number): void {
    const c = this.craft();
    const row = isActive(c) && this.view().paying.includes(id) ? c.rows.find((r) => r.id === id) : undefined;
    if (!isActive(c) || !row || !Number.isInteger(n) || n <= 0 || n > hadOf(row)) return;
    this.paying.set(null);
    this.change(payWith(c, id, n), this.i18n.t('craftcost.did.paid', { n, item: this.data.gameName(row.text) }));
  }

  private edit(id: string, had: number, now: number | null): void {
    const c = this.craft();
    const next = c && editRow(c, id, had, now);
    if (!next || next === c) return;
    this.change(next, this.i18n.t('craftcost.did.edited', { item: this.data.gameName(next.rows.find((r) => r.id === id)!.text) }));
  }

  run(cmd: CraftCostCommand): void {
    // Only the look changes: a purchase being copied goes on.
    if (cmd.type === 'mini') return this.mini.update((v) => !v);
    if (cmd.type === 'stash') return this.noStash.update((v) => !v);
    const c = this.craft();
    const other = untracked(() => this.other());
    if (cmd.type !== 'buy') this.buying.set(false);
    switch (cmd.type) {
      case 'undo':
        return this.undo();
      case 'buy':
        return this.buying.update((v) => !v && isActive(c));
      case 'pay-only':
        return isActive(c) && this.payers(c, '').length ? this.paying.set({ bought: '' }) : undefined;
      case 'pay':
        return this.pay(cmd.id, cmd.n);
      case 'finish':
        if (!isActive(c) || !c.rows.length) return;
        // The history shows the finished item: asks for it once, a second click saves without it.
        if (c.after === null && !this.finishing()) return this.finishing.set(true);
        this.other.set('');
        return this.change(settle(c), '');
      case 'edit':
        return this.edit(cmd.id, cmd.had, cmd.now);
      case 'pay-skip':
        this.paying.set(null);
        // The last stack may have been copied while the question was open.
        return isActive(c) && isComplete(c) ? this.change(c, '') : undefined;
      case 'same':
        this.other.set('');
        return other ? this.finish(other) : undefined;
      case 'new':
        this.other.set('');
        return other ? this.begin(other) : undefined;
      case 'discard':
        this.other.set('');
        this.finishing.set(false);
        this.paying.set(null);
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
