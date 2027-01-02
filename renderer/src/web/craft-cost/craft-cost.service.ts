import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { parseItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { CraftCostCommand, CraftCostView, CurrencyScan } from '../background/models';
import { iconKey } from '../background/icons.service';
import { DataService } from '../background/data.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { exchangeItem } from '../price-check/filters/create-exchange-plan';
import { PriceDataService } from '../price-check/trade/price-data.service';
import { PriceService } from '../price-check/trade/price.service';
import { type Craft, type CraftStack, type SavedCraft, addReading, addStack, clean, costOf, editRow, hadOf, hasRecord, isActive, isComplete, itemHead, newCraft, payWith, payersOf, pendingRows, readCraft, readHistory, isSpread, markRead, rebuy, removeRow, sameItem, saveCraft, settle, tabsLeft, type TabReading, spentOf, toggleEmpty, withRow } from './craft-cost';

const KEY = 'gde.craftcost.v1';
const HISTORY_KEY = 'gde.craftcost.history.v1';
const MINI_KEY = 'gde.craftcost.mini';
const NO_STASH_KEY = 'gde.craftcost.nostash';
const MAX_UNDO = 30;

const IDLE: CraftCostView = { phase: 'idle', before: null, after: null, rows: [], pending: 0, total: [], note: '', undo: '', buying: false, paying: [], purchase: null, finishing: false, mini: false, noStash: false, other: '', readKey: '', read: false, shelf: [], tabs: 0, tabsLeft: 0 };

// The main window keeps the craft; the F7 overlay only draws it. Prices come from poe.ninja: the trade site's search limit is not spent.
@Injectable({ providedIn: 'root' })
export class CraftCostService {
  private cfg = inject(ConfigService);
  private data = inject(DataService);
  private i18n = inject(I18n);
  private itemLang = inject(ItemLangService);
  private priceData = inject(PriceDataService);
  private prices = inject(PriceService);

  private readonly craft = signal<Craft | null>(readCraft(localStorage.getItem(KEY)));
  readonly history = signal<SavedCraft[]>(readHistory(localStorage.getItem(HISTORY_KEY)));
  // Each step in words, with the craft as it was before it.
  private readonly past = signal<{ craft: Craft | null; step: string }[]>([]);
  private readonly lastStep = computed(() => this.past().at(-1)?.step ?? '');
  private readonly note = signal('');
  private readonly buying = signal(false);
  // After a purchase of `n`: which stack paid for it. `bought` cannot be the answer.
  private readonly paying = signal<{ bought: string; n: number } | null>(null);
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
    if (!c) return { ...IDLE, mini: this.mini(), noStash: this.noStash(), note: this.note(), undo: this.lastStep() };
    const head = (text: string) => {
      const h = itemHead(text);
      return { name: h.name, rarity: h.rarity };
    };
    const rows = c.rows.map((r) => ({ id: r.id, key: iconKey(r.text), name: this.data.gameName(r.text), image: r.image, had: r.start + r.bought, bought: r.bought, paid: r.paid, now: r.now, spent: spentOf(r), wait: c.after !== null && (r.now === null || r.early), one: r.one }));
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
      undo: this.lastStep(),
      buying: this.buying(),
      paying: this.paying() ? this.payers(c, this.paying()!.bought) : [],
      purchase: this.purchase(c),
      other: this.other() && itemHead(this.other()).name,
      readKey: this.cfg.config().hotkeys?.readCurrency ?? '',
      read: !!c.shelf,
      shelf: this.shelfOf(c),
      tabs: c.tabs?.length ?? 0,
      tabsLeft: tabsLeft(c),
    };
  });

  // The names come from the lists, which load after the app starts.
  private shelfOf(c: Craft): CraftCostView['shelf'] {
    if (!this.priceData.loaded()) return [];
    return Object.entries(c.shelf ?? {}).flatMap(([id, n]) => {
      const item = this.priceData.currency(id);
      return item ? [{ id, key: iconKey(item.text), name: this.data.gameName(item.text), image: item.image, n }] : [];
    });
  }

  constructor() {
    this.keep(KEY, () => this.craft());
    this.keep(HISTORY_KEY, () => this.history());
    this.keep(MINI_KEY, () => this.mini());
    this.keep(NO_STASH_KEY, () => this.noStash());
    effect(() => bridge.craft.sendState(this.view()));
    bridge.craft.onItem((copy) => (copy.stack ? this.onStack(copy.text) : this.onItem(copy.text)));
    bridge.craft.onScan((scan) => this.onScan(scan));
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

  private readonly payers = payersOf;

  // A currency only the reading has becomes a row when the player says something about it.
  private withRow(c: Craft, id: string): Craft {
    const item = this.priceData.currency(id);
    return item ? withRow(c, { id, group: item.group, text: item.text, image: item.image, one: null }) : c;
  }

  private begin(text: string): void {
    this.buying.set(false);
    this.paying.set(null);
    this.finishing.set(false);
    this.change(newCraft(text, Date.now()), '', this.i18n.t('craftcost.step.begin', { item: itemHead(text).name }));
    // The lists load while the player goes for the first stack.
    this.warm();
  }

  private finish(text: string): void {
    const c = this.craft();
    if (!isActive(c)) return;
    const ended = { ...c, after: clean(text) };
    const step = this.i18n.t('craftcost.step.after', { item: itemHead(text).name });
    if (this.finishing() && hasRecord(c)) return this.change(settle(ended), '', step);
    this.change(ended, hasRecord(c) ? '' : this.i18n.t('craftcost.noStacks'), step);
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
    if (!buy && isSpread(c, stack.id)) return this.note.set(this.i18n.t('craftcost.did.spread', { item: this.data.gameName(stack.text), key: this.cfg.config().hotkeys?.readCurrency ?? '' }));
    const { craft: added, result } = addStack(c, stack, buy);
    const craft = added === c || buy ? added : markRead(added, stack.id);
    const said = this.i18n.t('craftcost.did.' + result, { n: stack.n, item: this.data.gameName(stack.text) });
    if (buy && this.payers(craft, stack.id).length) this.paying.set({ bought: stack.id, n: stack.n });
    if (craft === c) this.note.set(said);
    // 'more' is a warning, too long for the name of a step.
    else this.change(craft, said, result === 'more' ? this.i18n.t('craftcost.did.read', { n: stack.n, item: this.data.gameName(stack.text) }) : said);
  }

  private onScan(scan: CurrencyScan): void {
    const id = this.craft()?.id;
    this.queue = this.queue.then(() => this.scan(scan, id)).catch(() => this.note.set(this.i18n.t('price.unexpected')));
  }

  private async scan(scan: CurrencyScan, id: string | undefined): Promise<void> {
    if (!scan.ok) return this.note.set(this.i18n.t((scan.error === 'closed' || scan.error === 'quad' ? 'craftcost.read.' : 'haul.read.') + scan.error));
    const err = await this.prepare();
    if (err) return this.note.set(err);
    const reading = this.readingOf(scan);
    const asked = this.craft();
    if (!isActive(asked) || asked.id !== id) return;
    const known = new Set(asked.rows.map((r) => r.id));
    const { craft: dry, result, more } = addReading(asked, reading);
    const rows = await Promise.all(dry.rows.map(async (r) => (known.has(r.id) ? r : this.priced(r))));
    // Discarded, finished or changed while the prices were loading.
    if (this.craft() !== asked) return this.note.set(this.i18n.t('craftcost.read.again'));
    const craft = dry === asked ? asked : { ...dry, rows };
    const names = (list: string[]) => [...new Set(list.map((n) => (n ? this.data.gameName(this.priceData.currency(n)?.text ?? n) : this.i18n.t('haul.read.unknown'))))].join(', ');
    const missed = scan.doubts.length ? this.i18n.t('craftcost.read.missed', { names: names(scan.doubts.map((d) => d.name)) }) : '';
    const said = this.i18n.t('craftcost.read.' + result, { n: reading.stacks.length });
    const note = [said, missed, more.length ? this.i18n.t('craftcost.read.more', { names: names(more) }) : ''].filter(Boolean).join(' ');
    if (craft === asked) return this.note.set(note);
    this.buying.set(false);
    this.change(craft, note, this.i18n.t('craftcost.step.' + (result === 'first' ? 'first' : 'read')));
  }

  // Stacks of the same currency in one tab are one quantity.
  private readingOf(scan: CurrencyScan & { ok: true }): TabReading {
    const unsure = scan.doubts.flatMap((d) => (d.name && this.priceData.currency(d.name)?.id) || []);
    const stacks = new Map<string, CraftStack>();
    const many = new Set<string>();
    for (const s of scan.items) {
      const item = this.priceData.currency(s.name);
      if (!item || unsure.includes(item.id)) continue;
      const old = stacks.get(item.id);
      if (old) many.add(item.id);
      stacks.set(item.id, { id: item.id, group: item.group, text: item.text, image: item.image, n: (old?.n ?? 0) + s.n, one: null });
    }
    const blind = scan.hidden + scan.doubts.filter((d) => !d.name).length;
    return { key: scan.special ?? '', strip: scan.tab, layout: scan.layout, stacks: [...stacks.values()], many: [...many], unsure, blind };
  }

  // A stack used up is not on the screen any more: the lists say what it was.
  private async priced(r: Craft['rows'][number]): Promise<Craft['rows'][number]> {
    const item = this.priceData.currency(r.id);
    const row = item ? { ...r, group: item.group, text: item.text, image: item.image } : r;
    return { ...row, one: await this.prices.unitPrice(row) };
  }

  // Every step goes through here: it can be undone, and the craft ends by itself when nothing is left to copy or to answer.
  private change(next: Craft | null, note: string, step = note): void {
    this.past.update((p) => [...p, { craft: this.craft(), step }].slice(-MAX_UNDO));
    this.note.set(note);
    const asked = this.paying();
    // The stack in question was left out: nothing to ask any more.
    if (asked && !(next && this.payers(next, asked.bought).length)) this.paying.set(null);
    if (!next || (!next.done && (this.paying() || !isComplete(next)))) {
      this.craft.set(next);
      return void (next && this.reprice(next));
    }
    const done = { ...next, done: true };
    this.finishing.set(false);
    this.craft.set(done);
    this.history.update((h) => saveCraft(h, done));
    void this.reprice(done);
  }

  // A price that was missing when the stack was copied, or of a row the player opened by hand.
  private async reprice(c: Craft): Promise<void> {
    if (c.rows.every((r) => r.one !== null)) return;
    const rows = await Promise.all(c.rows.map(async (r) => (r.one === null ? { ...r, one: await this.prices.unitPrice(r) } : r)));
    if (this.craft() !== c || rows.every((r, i) => r.one === c.rows[i].one)) return;
    const priced = { ...c, rows };
    this.craft.set(priced);
    if (priced.done) this.history.update((h) => saveCraft(h, priced));
  }

  private undo(): void {
    const past = this.past();
    if (!past.length) return;
    const now = this.craft();
    const { craft: back, step } = past[past.length - 1];
    // Going back into the craft takes it out of the history until it ends again.
    if (now?.done && !back?.done) this.remove(now.id);
    // A correction made after the craft was saved.
    if (now?.done && back?.done && now.id === back.id) this.history.update((h) => saveCraft(h, back));
    this.past.set(past.slice(0, -1));
    this.craft.set(back);
    this.finishing.set(false);
    this.paying.set(null);
    this.other.set('');
    this.note.set(this.i18n.t('craftcost.undone', { step }));
  }

  private purchase(c: Craft): { id: string; n: number } | null {
    const p = this.paying();
    return p && c.rows.some((r) => r.id === p.bought) ? { id: p.bought, n: p.n } : null;
  }

  // The craft with the purchase corrected; null = that amount is not possible.
  private corrected(c: Craft, bought?: number): Craft | null {
    const p = this.purchase(c);
    return p && bought !== undefined ? rebuy(c, p.id, p.n, bought) : c;
  }

  private readonly nameOf = (c: Craft | null, id: string): string => this.data.gameName(c?.rows.find((r) => r.id === id)?.text ?? '');

  private skip(bought?: number): void {
    const c = this.craft();
    const asked = this.paying()?.bought ?? '';
    const next = isActive(c) ? this.corrected(c, bought) : c;
    if (c && !next) return;
    this.paying.set(null);
    // The last stack may have been copied while the question was open.
    if (isActive(next) && next !== c) this.change(next, this.i18n.t('craftcost.did.bought', { n: bought!, item: this.nameOf(next, asked) }));
    else if (isActive(next) && isComplete(next)) this.change(next, '', this.i18n.t('craftcost.step.finish'));
  }

  private pay(id: string, n: number, bought?: number): void {
    const c = this.craft();
    if (!isActive(c) || !this.view().paying.includes(id)) return;
    const opened = this.withRow(c, id);
    const row = opened.rows.find((r) => r.id === id);
    if (!row || !Number.isInteger(n) || n <= 0 || n > hadOf(row)) return;
    const next = this.corrected(opened, bought);
    if (!next) return;
    this.paying.set(null);
    this.change(payWith(next, id, n), this.i18n.t('craftcost.did.paid', { n, item: this.data.gameName(row.text) }));
  }

  private edit(id: string, start: number, bought: number, now: number | null): void {
    const c = this.craft();
    const opened = c && !c.done ? this.withRow(c, id) : c;
    const edited = opened && editRow(opened, id, start, bought, now);
    if (!edited || edited === opened) return;
    const next = now === null ? edited : markRead(edited, id);
    this.change(next, this.i18n.t('craftcost.did.edited', { item: this.nameOf(next, id), n: start + (bought ? ' + ' + bought : '') + (now === null ? '' : ' → ' + now) }));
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
        return isActive(c) && this.payers(c, '').length ? this.paying.set({ bought: '', n: 0 }) : undefined;
      case 'pay':
        return this.pay(cmd.id, cmd.n, cmd.bought);
      case 'finish':
        if (!isActive(c) || !hasRecord(c)) return;
        // The history shows the finished item: asks for it once, a second click saves without it.
        if (c.after === null && !this.finishing()) return this.finishing.set(true);
        this.other.set('');
        return this.change(settle(c), '', this.i18n.t('craftcost.step.finish'));
      case 'edit':
        return this.edit(cmd.id, cmd.start, cmd.bought, cmd.now);
      case 'pay-skip':
        return this.skip(cmd.bought);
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
        return isActive(c) ? this.change(null, '', this.i18n.t('craftcost.step.discard')) : undefined;
      case 'close':
        this.past.set([]);
        this.note.set('');
        return c?.done ? this.craft.set(null) : undefined;
      case 'empty': {
        if (!isActive(c)) return;
        const opened = this.withRow(c, cmd.id);
        return this.change(markRead(toggleEmpty(opened, cmd.id), cmd.id), '', this.i18n.t('craftcost.step.empty', { item: this.nameOf(opened, cmd.id) }));
      }
      case 'remove':
        return isActive(c) ? this.change(removeRow(c, cmd.id), '', this.i18n.t('craftcost.step.remove', { item: this.nameOf(this.withRow(c, cmd.id), cmd.id) })) : undefined;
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
