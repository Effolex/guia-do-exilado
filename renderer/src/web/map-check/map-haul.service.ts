import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { parseItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import type { MapHaulView } from '../background/models';
import { DataService } from '../background/data.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { exchangeItem } from '../price-check/filters/create-exchange-plan';
import { PriceDataService } from '../price-check/trade/price-data.service';
import { PriceService } from '../price-check/trade/price.service';
import { isRunning } from './map-clock';
import { MapClockService } from './map-clock.service';
import { type HaulStack, type MapHaul, addStack, haulFor, haulTotal, readHaul, sameMap, undoStack } from './map-haul';
import { MapTrackerService } from './map-tracker.service';

const KEY = 'gde.maphaul.v1';

// Currency the player counts for the current map (or the one just left). Prices come from poe.ninja: the trade site's search limit is not spent.
@Injectable({ providedIn: 'root' })
export class MapHaulService {
  private clock = inject(MapClockService);
  private maps = inject(MapTrackerService);
  private data = inject(DataService);
  private i18n = inject(I18n);
  private itemLang = inject(ItemLangService);
  private priceData = inject(PriceDataService);
  private prices = inject(PriceService);

  private readonly on = signal(false);
  private readonly haul = signal<MapHaul | null>(readHaul(localStorage.getItem(KEY)));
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
    const amounts = this.prices.amounts(div);
    const total = div > 0 && amounts.length ? amounts : [{ n: this.prices.num(div), short: div > 0 ? ('div' as const) : ('ex' as const) }];
    const notes = [this.note() || (on && !h?.stacks.length ? this.i18n.t(h ? 'haul.hint' : 'haul.noMap') : ''), unpriced ? this.i18n.t('haul.unpriced', { n: unpriced }) : ''];
    const c = this.clock.clock();
    // App reopened in town: the clock starts empty, but the map history has the time.
    const time = h && c && sameMap(h, c) ? { secs: c.secs, since: c.since } : { secs: (h && this.maps.runOf(h.areaId, h.seed)?.secs) ?? 0, since: null };
    return { on, div, ...time, map: h ? this.mapName(h.areaId) : '', total: total.map((a) => ({ n: a.n, unit: a.short })), note: notes.filter(Boolean).join(' · '), canUndo: !!h?.stacks.length };
  });

  constructor() {
    effect(() => {
      this.clock.clock();
      untracked(() => this.followMap());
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
      if (h?.stacks.length && this.maps.runOf(h.areaId, h.seed)?.div === undefined) this.haul.set({ ...h, stacks: [] });
    });
    // Stacks from before the app restarted: the rates to show them are not in memory.
    effect(() => {
      if (this.view()?.canUndo) untracked(() => this.warm());
    });
    bridge.currency.onMode((on) => {
      this.on.set(on);
      this.note.set('');
    });
    bridge.currency.onItem((text) => {
      this.followMap();
      const map = this.haul();
      this.queue = this.queue.then(() => this.count(text, map)).catch(() => this.note.set(this.i18n.t('price.unexpected')));
    });
    bridge.currency.ready();
  }

  // A map counted from inside is worth 0 until the first stack; in town, only what was really counted is written.
  private record(h: MapHaul | null, counting: boolean): void {
    if (!h) return;
    const run = this.maps.runOf(h.areaId, h.seed);
    if (!run || (!counting && !h.stacks.length && run.div === undefined)) return;
    this.maps.setDiv(run, Number(haulTotal(h).div.toFixed(6)));
  }

  undo(): void {
    const last = this.haul()?.stacks.at(-1);
    if (!last) return;
    this.haul.update((h) => h && undoStack(h));
    this.note.set(this.line('−', last));
  }

  start(): void {
    bridge.currency.start();
  }

  stop(): void {
    bridge.currency.stop();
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
    const next = haulFor(this.haul(), c);
    if (next === this.haul()) return;
    this.haul.set(next);
    this.note.set('');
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
    this.haul.update((h) => (h && sameMap(h, map) ? addStack(h, stack) : h));
    this.note.set(this.line('+', stack));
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
