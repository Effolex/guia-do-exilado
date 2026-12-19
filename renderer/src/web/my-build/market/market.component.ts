import { ChangeDetectionStrategy, Component, ElementRef, OnInit, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
import type { FollowItem } from '../../../../../ipc/models';
import { bridge } from '../../background/bridge';
import { tradeSiteUrl, travelSpent } from '../../background/trade-site';
import { DataService } from '../../background/data.service';
import { FollowDollComponent } from '../../builds/follow/follow-doll.component';
import { FollowItemTips } from '../../builds/follow/follow-item-tip.service';
import { FollowService } from '../../builds/follow/follow.service';
import { I18n, TPipe } from '../../i18n/i18n';
import { CLASS_TO_CATEGORY } from '../../price-check/filters/item-classes';
import { ItemBoxComponent } from '../../price-check/trade/item-box.component';
import { PriceDataService } from '../../price-check/trade/price-data.service';
import type { TipItem } from '../../price-check/trade/price-tip';
import { timeAgo } from '../../price-check/trade/listing-rows';
import { IconComponent } from '../../ui/icon.component';
import { SelectComponent, type SelectOption } from '../../ui/select.component';
import { MARKET_CURRENCIES, MARKET_LISTINGS, type MarketCurrency, type MarketListing, canExact, customStat, hasEleRes, shortLine, statPriority, RES_KEYS, RES_RUNES, balanceRunes, otherSourcesOf, ownLines, runeFill, type Combo, type ResSet } from './market-query';
import { CLASS_TO_CATEGORY as CLASSES, baseRuneSockets } from '../../price-check/filters/item-classes';
import { type MarketResult, type MarketRow, MarketStore } from './market.store';

// One trade category per option (Shields, Tower Shields... are the same category).
const CATEGORY_OPTIONS: { value: string; cls: string }[] = Object.entries(CLASS_TO_CATEGORY)
  .filter(([, c]) => /^(armour|accessory|weapon|flask)\./.test(c))
  .filter(([, c], i, all) => all.findIndex(([, x]) => x === c) === i)
  .map(([cls, value]) => ({ value, cls }));

@Component({
  selector: 'app-market',
  imports: [TPipe, IconComponent, SelectComponent, ItemBoxComponent, FollowDollComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './market.component.html',
  styleUrl: './market.component.scss',
})
export class MarketComponent implements OnInit {
  protected readonly store = inject(MarketStore);
  private readonly follow = inject(FollowService);
  private readonly data = inject(DataService);
  private readonly priceData = inject(PriceDataService);
  private readonly tips = inject(FollowItemTips);
  private readonly i18n = inject(I18n);

  protected readonly currencies = MARKET_CURRENCIES;
  protected readonly resKeys = RES_KEYS;
  protected readonly resAskClosed = signal(false);
  // Combos shown with their item boxes (by position; all open when the list comes).
  // Closed combos by key (a re-sort keeps each one as it was); all open by default.
  protected readonly comboClosed = signal<ReadonlySet<string>>(new Set());
  // The combined slots as they are now: other sources + all the gear (= the typed total when the character is read).
  // "Now" is the sheet itself (runes and every source included), when the character is read.
  protected readonly currentRes = computed(() => (this.store.otherRes() ? this.prefs().myRes : null));
  protected readonly loading = signal(true);
  // Listings opened with a click stay open until clicked again.
  protected readonly open = signal<ReadonlySet<string>>(new Set());
  protected readonly authBusy = signal(false);
  protected readonly travelMsg = signal<{ id: string; text: string } | null>(null);
  protected readonly spent = signal<Set<string>>(new Set());
  protected readonly charLink = signal('');
  protected readonly showItems = signal<'build' | 'mine' | ''>('');
  // Adding to (or changing a stat of) the priority list: the typed text and, when changing, the stat being changed.
  protected readonly query = signal('');
  protected readonly replacing = signal('');
  protected readonly suggestions = computed(() => {
    const r = this.row();
    const q = this.query().trim();
    if (!r || q.length < 2) return [];
    const rangeOf = this.store.rangeOf(r);
    return this.priceData.searchStats(q, 12).map((e) => {
      const rg = rangeOf(customStat(e, r.key));
      return { ...e, range: rg ? `${this.num(rg.min)}–${this.num(rg.max)}` : '' };
    });
  });
  // The item box next to the name under the mouse, like the gear grid.
  private readonly hoverEl = viewChild<ElementRef<HTMLElement>>('hoverEl');
  protected readonly hover = signal<{ tip: TipItem; left: number; top: number; slot?: string; foot?: string[] | null } | null>(null);

  protected readonly prefs = this.store.prefs;
  protected readonly row = this.store.current;
  protected readonly stage = this.store.stage;
  protected readonly marked = computed(() => this.store.rows().filter((r) => r.results.length).map((r) => r.key));

  protected readonly stageOptions = computed<SelectOption[]>(() =>
    (this.follow.build()?.stages ?? [])
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.items.length)
      .map(({ s, i }) => ({ value: i, label: s.title.trim() || this.i18n.t('follow.stage.n', { n: i + 1 }) })),
  );
  protected readonly stageValue = computed(() => Math.max(0, this.follow.viewed()));
  protected readonly stageTitle = computed(() => this.stageOptions().find((o) => o.value === this.stageValue())?.label ?? '');

  protected readonly leagueOptions = computed<SelectOption[]>(() => {
    const cur = this.store.league();
    const opts = this.store.trade.leagues().map((l) => ({ value: l.id, label: l.text }));
    return opts.some((o) => o.value === cur) ? opts : [{ value: cur, label: cur }, ...opts];
  });

  protected readonly listings = MARKET_LISTINGS;

  protected readonly pageOptions: SelectOption[] = [1, 2, 3].map((n) => ({ value: n, label: String(n * 10) }));

  protected readonly categoryOptions = computed<SelectOption[]>(() => [
    { value: '', label: this.i18n.t('market.cat.pick') },
    ...CATEGORY_OPTIONS.map((c) => ({ value: c.value, label: this.data.gameName(c.cls, 'classes') })),
  ]);

  protected readonly rateNote = computed(() => {
    const r = this.store.rates();
    const ex = r?.['exalted'];
    if (!ex) return this.i18n.t('market.price.noRates');
    const ch = r?.['chaos'];
    return this.i18n.t('market.price.rates', { ex: Math.round(ex), ch: ch ? Math.round(ch) : '—' });
  });

  // The picked slot: build item, equipped item, their values and the floors.
  protected readonly mine = computed(() => {
    const r = this.row();
    return r ? this.store.equippedItem(r.key) : null;
  });
  protected readonly mineValues = computed(() => {
    const r = this.row();
    return r ? this.store.equippedValues(r) : null;
  });
  protected readonly minePct = computed(() => {
    const r = this.row();
    return r ? this.store.equippedPct(r) : null;
  });
  protected readonly buildPct = computed(() => {
    const r = this.row();
    return r ? this.store.buildPct(r) : 100;
  });
  protected readonly rangeFn = computed(() => {
    const r = this.row();
    return r ? this.store.rangeOf(r) : () => null;
  });
  protected readonly mins = computed(() => {
    const r = this.row();
    return r ? this.store.mins(r) : new Map<string, number | null>();
  });
  protected readonly showMins = computed(() => {
    const r = this.row();
    return !!r;
  });
  protected readonly eleRes = computed(() => {
    const r = this.row();
    return !!r && hasEleRes(r.item);
  });

  constructor() {
    // A tall box moves up (or to the top) so it is not cut at the bottom of the window.
    afterRenderEffect(() => {
      const h = this.hover();
      const el = this.hoverEl()?.nativeElement;
      if (!h || !el) return;
      const height = el.getBoundingClientRect().height;
      const top = Math.max(8, Math.min(h.top, window.innerHeight - height - 8));
      if (Math.abs(top - h.top) > 1) this.hover.set({ ...h, top });
    });
    // The "items changed" window shows again the next time the gear changes.
    effect(() => {
      if (!this.store.resStale()) this.resAskClosed.set(false);
    });
    // The roll ranges of the picked slot's item class (read once per class).
    effect(() => {
      const r = this.row();
      if (r) void this.store.loadRanges(this.store.categoryOf(r));
    });
  }

  protected rangeText(s: MarketRow['stats'][number]): string {
    const rg = this.rangeFn()(s);
    return rg ? `${this.num(rg.min)}–${this.num(rg.max)}` : '—';
  }

  async ngOnInit(): Promise<void> {
    this.charLink.set(this.store.equipped()?.url ?? '');
    try {
      await this.store.load();
    } finally {
      this.loading.set(false);
    }
  }

  protected icon(c: MarketCurrency): string {
    return this.priceData.currency(c)?.image ?? '';
  }

  protected currencyName(c: string): string {
    return this.i18n.t('market.cur.' + c);
  }

  protected pickStage(v: string | number): void {
    this.follow.viewed.set(Number(v));
  }

  protected pickSlot(slot: string): void {
    this.store.selected.set(slot);
    this.cancelAdd();
    this.showItems.set('');
  }

  protected setMax(v: string): void {
    const n = Number(String(v).replace(',', '.'));
    if (Number.isFinite(n) && n > 0) this.store.setPrefs({ maxPrice: Math.round(n * 100) / 100 });
  }

  protected slotName(slot: string): string {
    const base = slot.replace(/\d+$/, '');
    const n = /\d+$/.exec(slot)?.[0];
    const label = this.i18n.t('follow.slot.' + base);
    return n ? `${label} ${n}` : label;
  }

  protected itemName(it: FollowItem): string {
    return this.tips.name(it);
  }

  protected itemTip(it: FollowItem) {
    return this.tips.tip(it);
  }

  // My equipped item's value of each line of a listing (same line once numbers are taken out), for the item box.
  protected sideOf(slot: string, tip: TipItem | null | undefined): Record<string, { text: string; cls: string }> | null {
    const it = this.store.equippedItem(slot);
    if (!it || !tip) return null;
    // Without the rune lines poe.ninja mixes in (they would show as lost or add to a line).
    const mine = { ...it, mods: ownLines(it) };
    const keyOf = (t: string) => t.replace(/[+-]?\d+(?:\.\d+)?/g, '#').trim().toLowerCase();
    const valOf = (t: string) => {
      const n = [...t.matchAll(/[+-]?\d+(?:\.\d+)?/g)].map((m) => parseFloat(m[0]));
      return n.length ? n.reduce((a, b) => a + b, 0) / n.length : null;
    };
    const my = new Map<string, number>();
    for (const l of mine.mods) {
      const v = valOf(l);
      if (v != null) my.set(keyOf(l), (my.get(keyOf(l)) ?? 0) + v);
    }
    const out: Record<string, { text: string; cls: string }> = {};
    const kinds = ['implicit', 'explicit', 'fractured', 'crafted', 'desecrated', 'rune', 'enchant'];
    const lines = tip.sections.flat().filter((l) => kinds.includes(l.kind));
    const theirs = new Set(lines.map((l) => keyOf(l.text)));
    // My lines the listing does not have: shown on its lines that have no match of mine (what I would lose).
    const lost = mine.mods.filter((l) => !theirs.has(keyOf(l)));
    const free: string[] = [];
    for (const l of lines) {
      const v = valOf(l.text);
      const m = my.get(keyOf(l.text));
      if (m != null && v != null) out[l.text] = { text: this.i18n.t('market.side.mine', { v: this.num(m) }), cls: v > m ? 'up' : v < m ? 'down' : '' };
      else free.push(l.text);
    }
    void free;
    return out;
  }

  // Under a listing's box: exactly the pseudo lines the trade site returns for it ("Sum: …", totals).
  protected footerOf(_slot: string, res: MarketResult): string[] | null {
    return res.pseudo?.length ? res.pseudo : null;
  }

  // My item's lines the listing does not have (what a swap loses), abbreviated, for the box's own block.
  protected lostOf(slot: string, tip: TipItem | null | undefined): string[] | null {
    const it = this.store.equippedItem(slot);
    if (!it || !tip) return null;
    const keyOf = (t: string) => t.replace(/[+-]?\d+(?:\.\d+)?/g, '#').trim().toLowerCase();
    const theirs = new Set(tip.sections.flat().map((l) => keyOf(l.text)));
    const lost = ownLines(it).filter((l) => !/^Bonded:/i.test(l) && !theirs.has(keyOf(l)));
    return lost.length ? lost.map(shortLine) : null;
  }

  protected adjText(adj: number | undefined): string {
    const a = Math.round(adj ?? 0);
    return a > 0 ? `+${a}` : a < 0 ? `${a}` : '±0';
  }

  // Rune sockets of the mix: the listing's own, or what its kind of item usually has when it has none.
  protected socketsOf(c: Combo<MarketResult>): number {
    return c.picks.reduce((a, p) => {
      if (p.item.sockets) return a + p.item.sockets;
      // A corrupted item with no socket cannot get one.
      if (p.item.row.corrupted) return a;
      const cat = this.store.rows().find((x) => x.key === p.slot)?.category ?? '';
      const cls = Object.entries(CLASSES).find(([, v]) => v === cat)?.[0] ?? '';
      return a + baseRuneSockets(cls);
    }, 0);
  }

  protected runeText(c: Combo<MarketResult>): { text: string; ok: boolean } | null {
    const sockets = this.socketsOf(c);
    const fill = runeFill(c.total, sockets, c.cap);
    if (!fill.need.length) return null;
    const parts = fill.need.map((n) => `${n.runes}× ${RES_RUNES[n.el].name} (+${RES_RUNES[n.el].value}%)`).join(' + ');
    return { text: this.i18n.t(fill.fits ? 'market.rune.fits' : 'market.rune.short', { runes: parts, used: fill.used, sockets }), ok: fill.fits };
  }

  // "With runes": the player's sockets for resistance (up to what the mix has) placed where they lift the most.
  protected balanced(c: Combo<MarketResult>) {
    const want = this.prefs().runeBalance;
    if (!want) return null;
    const b = balanceRunes(c.total, Math.min(want, this.socketsOf(c)), c.cap);
    const where = (['fire', 'cold', 'lightning'] as const).filter((k) => b.add[k]).map((k) => `${b.add[k]}× ${RES_RUNES[k].name}`).join(' + ');
    return { ...b, where };
  }

  protected setRuneBalance(v: string): void {
    const n = this.numIn(v);
    this.store.setPrefs({ runeBalance: n != null && n > 0 ? Math.min(12, Math.round(n)) : 0 });
  }

  protected isOpen(c: Combo<MarketResult>): boolean {
    return !this.comboClosed().has(this.comboKey(c));
  }

  protected openAll(): void {
    this.comboClosed.set(new Set());
  }

  protected closeAll(list: Combo<MarketResult>[]): void {
    this.comboClosed.set(new Set(list.map((c) => this.comboKey(c))));
  }

  protected toggleCombo(c: Combo<MarketResult>): void {
    const k = this.comboKey(c);
    this.comboClosed.update((s) => {
      const n = new Set(s);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  }

  protected setMyRes(k: (typeof RES_KEYS)[number], v: string): void {
    const n = this.numIn(v);
    const cur = this.prefs().myRes ?? { fire: 0, cold: 0, lightning: 0, chaos: 0 };
    this.store.setMyRes({ ...cur, [k]: n ?? 0 });
  }

  // Other sources well below zero: the typed values were probably the capped ones, not the ones in parentheses.
  protected readonly otherOdd = computed(() => {
    const mine = this.prefs().myRes;
    const eq = this.store.equipped();
    // Values that came from poe.ninja with the character are the sheet's: a negative rest is real (penalty, tree).
    if (!mine || !eq || (eq.res && RES_KEYS.every((k) => eq.res![k] === mine[k]))) return false;
    return otherSourcesOf(mine, this.store.gearRes(undefined, true)).odd;
  });

  protected resText(r: ResSet): string {
    return RES_KEYS.map((k) => `${this.i18n.t('market.res.' + k + '.s')} ${this.num(r[k])}`).join(' · ');
  }

  protected resultsOf(slot: string) {
    return (this.store.rows().find((x) => x.key === slot)?.results ?? []).slice(0, 8);
  }

  protected comboKey(c: Combo<unknown>): string {
    return c.picks.map((p) => p.slot + ':' + (p.item as { row: { id: string } }).row.id).join('|');
  }

  protected numIn(v: string): number | null {
    const t = String(v).trim().replace(',', '.');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  protected minText(id: string): string {
    if (!this.mins().has(id)) return '—';
    const m = this.mins().get(id);
    return m == null ? this.i18n.t('market.min.has') : '≥ ' + this.num(m);
  }

  protected exactOk(r: MarketRow): boolean {
    return canExact(r.item);
  }

  protected weight(r: MarketRow, id: string): string {
    const w = this.store.weights(r).get(id);
    return w === undefined ? '—' : String(Math.round(w * 100) / 100);
  }

  protected priority(r: MarketRow, id: string): number {
    return [...statPriority(r.stats).keys()].indexOf(id) + 1;
  }

  protected statText(s: MarketRow['stats'][number]): string {
    if (s.pseudo && !s.lines.length) return this.i18n.t('market.pseudo.' + s.pseudo);
    // Not on the build item: the line came from another item, its number means nothing here.
    return s.absent ? s.lines.map((l) => l.replace(/[+-]?\d+(?:\.\d+)?/g, '#')).join(' + ') : s.lines.join(' + ');
  }

  protected num(n: number | null | undefined): string {
    if (n == null) return '—';
    const r = Math.abs(n) >= 100 ? Math.round(n) : Math.abs(n) >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
    return r.toLocaleString(this.i18n.locale());
  }

  protected searchedAgo(at: number): string {
    return timeAgo(new Date(at).toISOString(), this.i18n.lang());
  }

  protected stale(r: MarketRow): boolean {
    return r.state === 'done' && r.searchedWith !== this.store.signature(r);
  }

  protected hoverTip(tip: TipItem | null | undefined, ev: MouseEvent, slot?: string, res?: MarketResult): void {
    if (!tip) return;
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const width = slot ? 560 : 400;
    const roomRight = window.innerWidth - rect.right - 12;
    const left = roomRight >= width ? rect.right + 10 : Math.max(8, rect.left - width - 10);
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - 420));
    this.hover.set({ tip, left, top, slot, foot: slot && res ? this.footerOf(slot, res) : null });
  }

  protected hideTip(): void {
    this.hover.set(null);
  }

  protected startReplace(id: string): void {
    this.replacing.update((x) => (x === id ? '' : id));
    this.query.set('');
  }

  protected cancelAdd(): void {
    this.replacing.set('');
    this.query.set('');
  }

  protected pickStat(r: MarketRow, o: { id: string; text: string; local?: string }): void {
    const old = this.replacing();
    if (old) this.store.replaceStat(r.key, old, o);
    else this.store.addStat(r.key, o);
    this.cancelAdd();
  }

  protected pickFirst(r: MarketRow): void {
    const o = this.suggestions()[0];
    if (o) this.pickStat(r, o);
  }

  protected toggleOpen(id: string): void {
    this.open.update((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected toggleItems(which: 'build' | 'mine'): void {
    this.showItems.update((x) => (x === which ? '' : which));
  }

  protected openSite(r: MarketRow): void {
    if (r.siteUrl) void bridge.files.openExternal(tradeSiteUrl(r.siteUrl, this.data.namesMode()));
  }

  // Typed in the game chat when the game is open, and always copied: Ctrl+V in the chat works when typing fails.
  // Whisper and hideout travel ask to sign in first (the trade site only gives them to a signed-in player).
  protected readonly loginAsk = signal(false);
  // Paste an item copied in game as the slot's reference.
  protected readonly pasteOpen = signal(false);
  protected readonly pasteText = signal('');
  protected readonly pasteError = signal(false);

  protected applyPaste(slot: string): void {
    const ok = this.store.setOverride(slot, this.pasteText());
    this.pasteError.set(!ok);
    if (ok) {
      this.pasteOpen.set(false);
      this.pasteText.set('');
    }
  }

  private signedIn(): boolean {
    if (this.store.auth().loggedIn) return true;
    this.loginAsk.set(true);
    return false;
  }

  protected async loginFromAsk(): Promise<void> {
    await this.login();
    if (this.store.auth().loggedIn) this.loginAsk.set(false);
  }

  protected async whisper(res: MarketResult): Promise<void> {
    const text = res.row.whisper;
    if (!text || !this.signedIn()) return;
    bridge.price.whisper(text);
    const copied = await bridge.clipboard.write(text).catch(() => false);
    this.travelMsg.set({ id: res.row.id, text: this.i18n.t(copied ? 'market.whisper.copied' : 'market.whisper.sent', { ign: res.row.ign || res.row.account }) });
  }

  protected async travel(res: MarketResult): Promise<void> {
    if (!this.signedIn()) return;
    const r = await bridge.price.travel(res.row.hideoutToken);
    if (travelSpent(r)) this.spent.update((s) => new Set(s).add(res.row.id));
    this.travelMsg.set({ id: res.row.id, text: r.ok ? this.i18n.t('market.travel.ok') : r.error });
  }

  protected async login(): Promise<void> {
    this.authBusy.set(true);
    try {
      const r = await bridge.price.login();
      if (r.ok) this.store.auth.set(r.data);
    } finally {
      this.authBusy.set(false);
    }
  }

  protected importChar(): void {
    const url = this.charLink().trim();
    if (url) void this.store.importEquipped(url);
  }

  protected charDate(at: number): string {
    return new Date(at).toLocaleString(this.i18n.locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  protected setListing(v: MarketListing): void {
    this.store.setPrefs({ listing: v });
  }

  // Δ of a listing to the equipped item, in points of % of the build item.
  protected delta(res: MarketResult): number | null {
    const m = this.minePct();
    return m == null ? null : res.pct - m;
  }
}
