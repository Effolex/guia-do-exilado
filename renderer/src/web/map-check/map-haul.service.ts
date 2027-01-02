import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { parseItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { CurrencyScan, HaulSplit, MapHaulView, ScannedStack } from '../background/models';
import { DataService } from '../background/data.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { exchangeItem } from '../price-check/filters/create-exchange-plan';
import { PriceDataService } from '../price-check/trade/price-data.service';
import { PriceService } from '../price-check/trade/price.service';
import { isRunning } from './map-clock';
import { MapClockService } from './map-clock.service';
import { type Bag, type Bags, type HaulStack, type MapHaul, type WaitingMap, addStack, bagWith, haulFor, haulMaps, haulTotal, notOwn, readBag, readBags, readHaul, sameMap, takeOut, undoStack } from './map-haul';
import { MapTrackerService } from './map-tracker.service';
import { mapKey } from './session-core';
import { SessionTrackerService } from './session-tracker.service';

const KEY = 'gde.maphaul.v1';
const BAGS_KEY = 'gde.maphaul.bags.v1';

// What the player can take out of the last reading with the x over each item. read null = it was saved as their own.
interface Removable {
  scan: number;
  read: number | null;
  // By position in the reading; null = taken out, or not known.
  items: ({ id: string; n: number } | null)[];
  // What is left of each item, by id: several stacks may share it, and part may be the player's own.
  left: Bag;
}

// Currency the player counts for the current map (or the one just left). Prices come from poe.ninja: the trade site's search limit is not spent.
@Injectable({ providedIn: 'root' })
export class MapHaulService {
  private cfg = inject(ConfigService);
  private clock = inject(MapClockService);
  private maps = inject(MapTrackerService);
  private sessions = inject(SessionTrackerService);
  private data = inject(DataService);
  private i18n = inject(I18n);
  private itemLang = inject(ItemLangService);
  private priceData = inject(PriceDataService);
  private prices = inject(PriceService);

  private readonly on = signal(false);
  private readonly haul = signal<MapHaul | null>(readHaul(localStorage.getItem(KEY)));
  private readonly bags = signal<Bags>(readBags(localStorage.getItem(BAGS_KEY)));
  // What the last reading added: under the capsule until the player's next action in the count, or another map.
  private readonly got = signal<ScannedStack[]>([]);
  // As it was before the last reading that added something.
  private before: { read: number; bags: Bags } | null = null;
  private removable: Removable | null = null;
  // Taken out with the x and still in the bag the next reading compares with.
  private out: Bag = {};
  // How much of the last stack copied by hand was already in that bag.
  private again = 0;
  private wasInside: boolean | null = null;
  // The currency rates of the saved stacks were asked for.
  private warmed = false;
  private readonly note = signal('');
  // One copy at a time: the first Portuguese item waits for the lists.
  private queue: Promise<void> = Promise.resolve();

  // In the map the total stays after the counting is turned off; in town it only shows while counting.
  readonly view = computed<MapHaulView | null>(() => {
    const h = this.haul();
    const on = this.on();
    if (!on && !(h?.stacks.length && isRunning(this.clock.clock()))) return null;
    const { div, unpriced } = h ? haulTotal(h) : { div: 0, unpriced: 0 };
    const notes = [this.note() || (on && !h?.stacks.length ? h ? this.hint() : this.i18n.t('haul.noMap') : ''), unpriced ? this.i18n.t('haul.unpriced', { n: unpriced }) : ''];
    const c = this.clock.clock();
    // App reopened in town: the clock starts empty, but the map history has the time.
    const time = h && c && sameMap(h, c) ? { secs: c.secs, since: c.since } : { secs: (h && this.maps.runOf(h.areaId, h.seed)?.secs) ?? 0, since: null };
    const n = h ? haulMaps(h) : 1;
    if (h && n > 1) for (const w of h.waiting) time.secs += this.maps.runOf(w.areaId, w.seed)?.secs ?? 0;
    return { on, div, ...time, maps: n, map: h ? this.mapName(h.areaId) : '', total: this.prices.totalIn(div), note: notes.filter(Boolean).join(' · '), canUndo: !!h?.stacks.length, got: this.got() };
  });

  // Maps finished without counting: null when there is none to split with.
  readonly split = computed<HaulSplit | null>(() => {
    const h = this.haul();
    if (!h?.waiting.length) return null;
    return { on: !h.alone, maps: h.waiting.length + 1, names: h.waiting.map((w) => this.mapName(w.areaId)).join(', ') };
  });

  constructor() {
    effect(() => {
      this.clock.clock();
      untracked(() => this.followMap());
    });
    effect(() => {
      const bags = this.bags();
      try {
        localStorage.setItem(BAGS_KEY, JSON.stringify(bags));
      } catch {
        /* no space left: carries on without saving */
      }
    });
    effect(() => {
      const h = this.haul();
      try {
        if (h) localStorage.setItem(KEY, JSON.stringify(h));
      } catch {
        /* no space left: carries on without saving */
      }
    });
    // The total stays with the time of the map, in the Map history.
    effect(() => {
      const h = this.haul();
      const on = this.on();
      const inside = !!this.clock.clock()?.inside;
      // A run may be created after the first stack (app opened in the middle of the map).
      this.maps.runs();
      untracked(() => this.record(h, on && inside));
    });
    // The map in progress starts again from zero together with its time.
    this.maps.cleared$.subscribe(() => {
      const h = this.haul();
      if (!h) return;
      if (!h.stacks.length || this.maps.runOf(h.areaId, h.seed)?.div === undefined) this.haul.set({ ...h, stacks: [], waiting: [] });
    });
    // Stacks from before the app restarted: the rates to show them are not in memory.
    effect(() => {
      if (this.view()?.canUndo) untracked(() => this.warm());
    });
    bridge.currency.onMode((on) => {
      this.on.set(on);
      this.note.set('');
      if (!on) {
        this.got.set([]);
        this.offer(null);
      }
    });
    bridge.currency.onItem((text) => {
      this.followMap();
      this.got.set([]);
      const map = this.haul();
      this.queue = this.queue.then(() => this.count(text, map)).catch(() => this.note.set(this.i18n.t('price.unexpected')));
    });
    bridge.currency.onScan((scan) => {
      this.followMap();
      const map = this.haul();
      this.queue = this.queue.then(() => this.scan(scan, map)).catch(() => this.note.set(this.i18n.t('price.unexpected')));
    });
    bridge.currency.onRemove((what) => {
      this.queue = this.queue.then(() => this.remove(what.scan, what.item));
    });
    bridge.currency.ready();
  }

  // A map counted from inside is worth 0 until the first stack; in town, only what was really counted is written.
  private record(h: MapHaul | null, counting: boolean): void {
    if (!h) return;
    const part = Number((haulTotal(h).div / haulMaps(h)).toFixed(6));
    const shared = !h.alone && h.stacks.length > 0;
    for (const w of h.waiting) {
      const run = this.maps.runOf(w.areaId, w.seed);
      if (run) this.maps.setDiv(run, shared ? part : w.div);
    }
    const run = this.maps.runOf(h.areaId, h.seed);
    if (!run || (!counting && !h.stacks.length && run.div === undefined)) return;
    this.maps.setDiv(run, part);
  }

  // Also after counting: the parts are worked out again.
  toggleSplit(): void {
    this.haul.update((h) => h && { ...h, alone: !h.alone });
  }

  // Only maps of this session, still in the history and in the session's list.
  private stillWaiting(w: WaitingMap): WaitingMap | null {
    const run = this.maps.runOf(w.areaId, w.seed);
    if (!run || !this.sessions.currentMaps().some((m) => mapKey(m) === mapKey(run))) return null;
    return 'div' in w || run.div === undefined ? w : { ...w, div: run.div };
  }

  undo(): void {
    const last = this.haul()?.stacks.at(-1);
    if (!last) return;
    this.haul.update((h) => h && undoStack(h));
    this.got.set([]);
    this.offer(null);
    if (!last.read) {
      this.bags.update((b) => bagWith(b, last.id, this.again - last.n));
      this.out[last.id] = (this.out[last.id] ?? 0) + this.again;
      this.again = 0;
      return this.note.set(this.line('−', last));
    }
    // Without the state before it (app restarted), the next reading counts from the player's own again.
    const back = this.before?.read === last.read ? this.before.bags : { ...this.bags(), last: null };
    this.before = null;
    this.out = {};
    this.bags.set(back);
    this.note.set(this.i18n.t('haul.read.undone'));
  }

  start(): void {
    bridge.currency.start();
  }

  stop(): void {
    bridge.currency.stop();
  }

  // The result comes back in onScan.
  read(own: boolean): void {
    bridge.currency.read(own);
  }

  private mapName(areaId: string): string {
    const map = this.maps.mapOf(areaId);
    return map ? this.data.gameName(map.name, 'areas') : this.i18n.t('widget.currentMap');
  }

  private line(sign: string, s: HaulStack): string {
    return `${sign}${s.n} ${this.data.gameName(s.text)}`;
  }

  private followMap(): void {
    const c = this.clock.clock();
    // An area read from an old log line says nothing until the game is seen.
    if (!c?.seen) return;
    // Back in a map: what the last reading saw is in the stash by now.
    if (c.inside && this.wasInside === false) {
      this.bags.update((b) => (b.last ? { ...b, last: null } : b));
      this.out = {};
    }
    this.wasInside = c.inside;
    const next = haulFor(this.haul(), c, (w) => this.stillWaiting(w));
    if (next === this.haul()) return;
    this.haul.set(next);
    this.note.set('');
    this.got.set([]);
    this.offer(null);
  }

  private async count(text: string, map: MapHaul | null): Promise<void> {
    if (!map) return this.note.set(this.i18n.t('haul.noMap'));
    const err = (this.itemLang.isPt(text) && (await this.itemLang.load())) || (await this.prepare());
    if (err) return this.note.set(err);
    const parsed = parseItem(this.itemLang.translate(text));
    // Reliquary Keys come as Normal and with no stack size; the main process already chose what can be counted.
    const item = parsed && exchangeItem({ ...parsed, rarity: 'Currency' }, this.priceData);
    if (!item) return this.note.set(this.i18n.t('haul.unknown'));
    const now = this.haul();
    // The player entered another map while the lists were loading.
    if (!now || !sameMap(now, map)) return;
    const stack: HaulStack = { id: item.id, group: item.group, text: item.text, n: item.stack, one: await this.prices.unitPrice(item) };
    if (!this.haul() || !sameMap(this.haul()!, map)) return;
    this.haul.update((h) => h && addStack(h, stack));
    // Taken out with the x and added back by hand: the last reading already saw it.
    const back = Math.min(stack.n, this.out[stack.id] ?? 0);
    this.out[stack.id] = (this.out[stack.id] ?? 0) - back;
    this.again = back;
    this.bags.update((b) => bagWith(b, stack.id, stack.n - back));
    this.note.set(this.line('+', stack));
  }

  private hint(): string {
    const key = this.cfg.config().hotkeys?.readCurrency;
    return key ? this.i18n.t('haul.hint.read', { key }) : this.i18n.t('haul.hint');
  }

  private offer(r: Removable | null): void {
    const was = this.removable;
    this.removable = r;
    const now = r ?? was;
    if (now) bridge.currency.removable(now.scan, r ? r.items.flatMap((s, i) => (s && (r.left[s.id] ?? 0) > 0 ? [i] : [])) : []);
  }

  // The x over an item: out of the map's total, or out of the player's own when that is what the reading saved.
  private remove(scan: number, at: number): void {
    const r = this.removable;
    const item = r?.scan === scan ? r.items[at] : null;
    const n = item ? Math.min(item.n, r!.left[item.id] ?? 0) : 0;
    if (!r || !item || !n) return;
    const text = this.priceData.currency(item.id)!.text;
    if (r.read === null) {
      this.bags.update((b) => notOwn(b, item.id, n));
      this.note.set(this.i18n.t('haul.read.notOwn', { n, name: this.data.gameName(text) }));
    } else {
      this.haul.update((h) => h && takeOut(h, r.read!, item.id, n));
      this.out[item.id] = (this.out[item.id] ?? 0) + n;
      const name = this.data.gameName(text);
      this.got.update((list) => list.flatMap((g) => (g.name !== name ? [g] : g.n > n ? [{ ...g, n: g.n - n }] : [])));
      this.note.set(`−${n} ${name}`);
    }
    this.offer({ ...r, items: r.items.map((s, i) => (i === at ? null : s)), left: { ...r.left, [item.id]: r.left[item.id] - n } });
  }

  private async scan(scan: CurrencyScan, map: MapHaul | null): Promise<void> {
    this.got.set([]);
    this.removable = null;
    if (!scan.ok) return this.note.set(this.i18n.t('haul.read.' + scan.error));
    const err = await this.prepare();
    if (err) return this.note.set(err);
    const known = scan.items.map((s) => ({ ...s, item: this.priceData.currency(s.name) }));
    const items = known.map((k) => (k.item ? { id: k.item.id, n: k.n } : null));
    const now: Bag = {};
    for (const k of known) if (k.item) now[k.item.id] = (now[k.item.id] ?? 0) + k.n;
    const missed = [...scan.doubts.map((d) => d.name), ...known.filter((k) => !k.item).map((k) => k.name), ...Array<string>(scan.hidden).fill('')];
    const missing = missed.length ? this.i18n.t('haul.read.missed', { n: missed.length, names: [...new Set(missed.map((n) => this.nameOf(n)))].join(', ') }) : '';
    const { bags, gain, result } = readBag(scan.own ? { own: null, last: null } : this.bags(), now, !!this.clock.clock()?.inside, missed.length > 0);
    if (result === 'own') {
      // A stack left out now would count as loot later.
      if (missed.length) return this.note.set(this.i18n.t('haul.read.again', { names: missing }));
      this.bags.set(bags);
      // Undoing an older reading must not bring the old stock back.
      this.before = null;
      this.out = {};
      this.offer({ scan: scan.id, read: null, items, left: now });
      return this.note.set(this.i18n.t('haul.read.own', { n: Object.keys(now).length }));
    }
    if (result === 'same') {
      this.bags.set(bags);
      return this.note.set(missing || this.i18n.t('haul.read.same'));
    }
    if (!map) return this.note.set(this.i18n.t('haul.noMap'));
    const read = Math.max(Date.now(), (map.stacks.at(-1)?.read ?? 0) + 1);
    const stacks = await Promise.all(
      Object.entries(gain).map(async ([id, n]): Promise<HaulStack> => {
        const { group, text } = this.priceData.currency(id)!;
        return { id, group, text, n, read, one: await this.prices.unitPrice({ id, group, text }) };
      }),
    );
    const h = this.haul();
    // The player entered another map while the prices were loading.
    if (!h || !sameMap(h, map)) return;
    this.before = { read, bags: this.bags() };
    this.out = {};
    this.bags.set(bags);
    this.haul.set(stacks.reduce(addStack, h));
    this.got.set(stacks.map((s) => ({ name: this.data.gameName(s.text), icon: known.find((k) => k.item?.id === s.id)?.icon ?? '', n: s.n })));
    this.offer({ scan: scan.id, read, items, left: gain });
    this.note.set(missing || this.i18n.t('haul.read.gain', { n: stacks.length }));
  }

  private nameOf(english: string): string {
    const item = english && this.priceData.currency(english);
    return item ? this.data.gameName(item.text) : this.i18n.t('haul.read.unknown');
  }

  private prepare(): Promise<string | null> {
    this.warmed = true;
    this.prices.syncLeague();
    return this.prices.prepare();
  }

  private warm(): void {
    if (this.warmed) return;
    this.queue = this.queue
      .then(async () => {
        if (await this.prepare()) return;
        const stacks = this.haul()?.stacks.filter((s) => s.one === null) ?? [];
        const found = new Map(await Promise.all(stacks.map(async (s) => [s, await this.prices.unitPrice(s)] as const)));
        if (found.size) this.haul.update((h) => h && { ...h, stacks: h.stacks.map((s) => ({ ...s, one: s.one ?? found.get(s) ?? null })) });
      })
      .catch(() => undefined);
  }
}
