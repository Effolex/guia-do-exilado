import { Injectable, computed, inject, signal } from '@angular/core';
import type { FollowItem, FollowStage } from '../../../../../ipc/models';
import { bridge, type FollowCharacter, type TradeAuthState } from '../../background/bridge';
import { ConfigService } from '../../background/config.service';
import { FollowService } from '../../builds/follow/follow.service';
import { I18n } from '../../i18n/i18n';
import { WaystoneTradeService } from '../../map-check/waystone-trade.service';
import { PriceDataService } from '../../price-check/trade/price-data.service';
import { cleanMarkup, type TradeItem } from '../../price-check/trade/price-tip';
import type { FetchedItem, ListingRow } from '../../price-check/trade/price.models';
import { toListingRows } from '../../price-check/trade/listing-rows';
import { searchSiteUrl } from '../../price-check/trade/pathofexile-trade';
import {
  MARKET_CURRENCIES,
  MARKET_LISTINGS,
  type MarketCurrency,
  type MarketListing,
  type MarketMode,
  type MarketStat,
  type ResMode,
  type StatRange,
  type WeightMode,
  CRAFT_PREFIX,
  PSEUDO_PARTS,
  RES_KEYS,
  type Combo,
  type ComboPick,
  type ResSet,
  ZERO_RES,
  addRes,
  bestResCombos,
  sortCombos,
  priceAdjuster,
  itemRes,
  maxResOf,
  ownLines,
  ownParts,
  capOf,
  gearResOf,
  otherSourcesOf,
  type PartsOf,
  craftRanges,
  listingValues,
  statRange,
  uniqueRange,
  buildScore,
  canExact,
  customStat,
  itemStats,
  parsePastedItem,
  itemSig,
  itemValues,
  marketBodies,
  scoreValues,
  siteSum,
  slotCategory,
  activeSet,
  isSwapSlot,
  statWeights,
  toExaltedMax,
} from './market-query';

export interface MarketResult {
  row: ListingRow;
  // Weighted sum of the listing (the site's when it sent one) and the same as % of the build item.
  score: number;
  pct: number;
  fromSite: boolean;
  // Resistances the listing gives without its runes (runes are swapped freely; see the rune hint of the BIS).
  res?: ResSet;
  // Rune sockets of the listing.
  sockets?: number;
  // Maximum resistance the listing changes (counts in the cap of a BIS mix).
  maxRes?: ResSet;
  // Value of each stat of the slot's list on this listing, the site's weighted "Sum:" and the lines the totals read.
  vals?: Record<string, number>;
  // The site's own pseudo lines of the listing ("Sum: 1871", "+36% total Resistance"), as the trade shows them.
  pseudo?: string[];
  sum?: number | null;
  lines?: string[];
  // Cost-benefit adjustment in points (priceAdjuster): shown as "90+7%".
  adj?: number;
}

export interface MarketRow {
  key: string;
  item: FollowItem;
  mode: MarketMode;
  category: string;
  stats: MarketStat[];
  unmatched: string[];
  // Listings must not lose to the equipped item on the stats marked as floor.
  compare: boolean;
  // The player's own list was made on another version of this build item (the author changed it).
  buildChanged?: boolean;
  resMode: ResMode;
  state: 'idle' | 'busy' | 'done' | 'error';
  error: string;
  retry: number;
  results: MarketResult[];
  total: number;
  authenticated: boolean;
  siteUrl: string;
  // What the results came from (to tell when they are stale).
  searchedWith: string;
  // Signed in but the site took only the simple search (login expired or refused): shown as a warning.
  fallback?: boolean;
  fallbackReason?: string;
  searchedAt: number;
}

// The last search of each slot (per build and variant), kept between openings of the app.
interface SavedSearch {
  results: MarketResult[];
  total: number;
  authenticated: boolean;
  siteUrl: string;
  searchedWith: string;
  searchedAt: number;
}
const LAST_KEY = 'gde.market.last.v1';
// Items the player pasted (copied in game) as a slot's reference, per build, variant and slot.
const OVERRIDE_KEY = 'gde.market.override.v1';
function loadOverrides(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || 'null') as Record<string, string> | null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
// The player's own priority list of a slot (added, removed, moved, ticked), per build, variant and slot.
const PLAN_KEY = 'gde.market.plan.v1';
interface SavedPlan {
  stats: MarketStat[];
  resMode: ResMode;
  // itemSig of the build item the plan was made on (missing in plans saved before it existed).
  sig?: string;
}
function loadPlans(): Record<string, SavedPlan> {
  try {
    const v = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null') as Record<string, SavedPlan> | null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
const LAST_MAX = 40;

function loadLast(): Record<string, SavedSearch> {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) || 'null') as Record<string, SavedSearch> | null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

interface MarketPrefs {
  // Rune sockets the player wants to use for resistance in the BIS (0 = no rune balancing).
  runeBalance: number;
  // 'value': ranked by score + cost-benefit adjustment.
  sort: 'score' | 'value';
  // Resistances the character has now (character sheet), for the combined search; null = not typed.
  myRes: ResSet | null;
  // Resistances of the gear when myRes was typed: other gear later means myRes is old.
  myResGear: ResSet | null;
  // Slots in the combined search.
  combined: string[];
  // Weapon set searched and compared: the first one or the second (swap) one.
  weaponSet: 'primary' | 'swap';
  // Runes on a listing do not count in its score (they are swapped freely); the listing still comes.
  ignoreRunes: boolean;
  weightMode: WeightMode;
  maxPrice: number;
  currency: MarketCurrency;
  listing: MarketListing;
  pages: number;
}

const PREFS_KEY = 'gde.market.v1';
const EQUIPPED_KEY = 'gde.market.equipped.v1';
const DEFAULT_PREFS: MarketPrefs = { runeBalance: 0, sort: 'score', myRes: null, myResGear: null, combined: [], weaponSet: 'primary', ignoreRunes: true, weightMode: 'range', maxPrice: 1, currency: 'divine', listing: 'securable', pages: 2 };

function loadPrefs(): MarketPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') as Partial<MarketPrefs> | null;
    if (!p) return DEFAULT_PREFS;
    return {
      myRes: p.myRes && RES_KEYS.every((k) => typeof p.myRes?.[k] === 'number') ? p.myRes : null,
      myResGear: p.myResGear && RES_KEYS.every((k) => typeof p.myResGear?.[k] === 'number') ? p.myResGear : null,
      combined: Array.isArray(p.combined) ? p.combined.filter((x) => typeof x === 'string') : [],
      weaponSet: p.weaponSet === 'swap' ? 'swap' : 'primary',
      runeBalance: typeof p.runeBalance === 'number' && p.runeBalance >= 0 ? Math.min(12, Math.round(p.runeBalance)) : 0,
      sort: p.sort === 'value' ? 'value' : 'score',
      ignoreRunes: p.ignoreRunes !== false,
      weightMode: p.weightMode === 'build' ? 'build' : 'range',
      maxPrice: typeof p.maxPrice === 'number' && p.maxPrice > 0 ? p.maxPrice : DEFAULT_PREFS.maxPrice,
      currency: MARKET_CURRENCIES.includes(p.currency as MarketCurrency) ? (p.currency as MarketCurrency) : DEFAULT_PREFS.currency,
      listing: MARKET_LISTINGS.includes(p.listing as MarketListing) ? (p.listing as MarketListing) : DEFAULT_PREFS.listing,
      pages: p.pages === 1 || p.pages === 2 || p.pages === 3 ? p.pages : DEFAULT_PREFS.pages,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadEquipped(): FollowCharacter | null {
  try {
    const c = JSON.parse(localStorage.getItem(EQUIPPED_KEY) || 'null') as FollowCharacter | null;
    return c && Array.isArray(c.items) && typeof c.url === 'string' ? c : null;
  } catch {
    return null;
  }
}

// Lives in a service: the plan and the results stay when the sub-tab or the tab changes.
@Injectable({ providedIn: 'root' })
export class MarketStore {
  private readonly follow = inject(FollowService);
  private readonly priceData = inject(PriceDataService);
  private readonly cfg = inject(ConfigService);
  private readonly i18n = inject(I18n);
  readonly trade = inject(WaystoneTradeService);

  readonly prefs = signal<MarketPrefs>(loadPrefs());
  readonly auth = signal<TradeAuthState>({ loggedIn: false, account: '' });
  readonly dataError = signal('');
  readonly rates = signal<Record<string, number> | null>(null);
  private values = new Map<string, number>();
  private ratesLeague = '';
  // Per build + variant, so going back to a variant keeps its plan and results.
  private readonly plans = signal<Map<string, MarketRow[]>>(new Map());
  readonly selected = signal('');
  // Roll ranges per trade category (poe2db tiers); a category is read once.
  private readonly ranges = signal<Map<string, Map<string, StatRange>>>(new Map());
  private readonly rangesLoading = new Map<string, Promise<void>>();

  // The player's own character (poe.ninja), saved apart from the followed build.
  readonly equipped = signal<FollowCharacter | null>(loadEquipped());
  readonly equippedBusy = signal(false);
  readonly equippedError = signal('');

  readonly league = computed(() => this.trade.league());
  readonly stage = computed<FollowStage | null>(() => this.follow.build()?.stages[Math.max(0, this.follow.viewed())] ?? null);
  private readonly planKey = computed(() => `${this.follow.build()?.id ?? ''}|${this.stage()?.id ?? ''}`);

  // Every slot of the variant, both weapon sets.
  private readonly allRows = computed<MarketRow[]>(() => {
    if (!this.priceData.loaded()) return [];
    return this.plans().get(this.planKey()) ?? this.newPlan(this.stage());
  });
  // The slots shown: the weapon set picked replaces the other one.
  readonly rows = computed<MarketRow[]>(() => activeSet(this.allRows().map((r) => ({ slot: r.key, r })), this.swapSet()).map((x) => x.r));
  readonly swapSet = computed(() => this.prefs().weaponSet === 'swap');
  // The variant has a second weapon set (Maxroll "Weapon 2" / PoB "Weapon 1 Swap").
  readonly hasSwap = computed(() => this.allRows().some((r) => isSwapSlot(r.key)));

  // The slot picked on the gear grid (the first gear slot until the player picks one).
  readonly current = computed<MarketRow | null>(() => {
    const rows = this.rows();
    return rows.find((r) => r.key === this.selected()) ?? rows.find((r) => /^(helmet|body|gloves|boots)$/.test(r.key)) ?? rows[0] ?? null;
  });

  async load(): Promise<void> {
    const [err] = await Promise.all([this.priceData.load(), this.trade.load().catch(() => null), this.refreshAuth()]);
    this.dataError.set(err ?? '');
    await this.loadRates();
  }

  async refreshAuth(force = false): Promise<void> {
    const r = await bridge.price.authStatus(force);
    if (r.ok) this.auth.set(r.data);
  }

  private async loadRates(): Promise<void> {
    const league = this.league();
    if (this.rates() && league === this.ratesLeague) return;
    const r = await bridge.price.ninja(league, 'Currency').catch(() => null);
    if (!r?.ok || !r.data) return;
    this.ratesLeague = league;
    this.values = new Map(Object.entries(r.data.lines).map(([id, l]) => [id, l.value]));
    this.values.set(r.data.primary || 'divine', 1);
    this.rates.set(r.data.rates);
  }

  // The picked slot follows to the same slot of the other set; the combined result was made with the old set.
  setWeaponSet(set: 'primary' | 'swap'): void {
    if (set === this.prefs().weaponSet) return;
    const sel = this.selected();
    if (/^(weapon|offhand)(Swap)?$/.test(sel)) this.selected.set(set === 'swap' ? sel.replace(/(Swap)?$/, 'Swap') : sel.replace(/Swap$/, ''));
    this.setPrefs({ weaponSet: set });
    this.bis.set(null);
  }

  setPrefs(p: Partial<MarketPrefs>): void {
    this.prefs.update((x) => ({ ...x, ...p }));
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs()));
    } catch {
      /* just not remembered */
    }
  }

  setLeague(id: string): void {
    this.trade.setLeague(id);
    void this.loadRates();
  }

  // Explicit trade ids of a pseudo total (see PSEUDO_PARTS).
  private readonly partsOf: PartsOf = (kind) =>
    PSEUDO_PARTS[kind].flatMap(([key, mult]) => {
      const hit = this.priceData.statId(key, ['explicit']);
      return hit ? [{ id: hit.id, mult }] : [];
    });

  // --- Combined search (resistances of several slots) ---

  readonly bis = signal<Combo<MarketResult>[] | null>(null);
  // The same combos in the chosen order (both values are kept; only the order and the display change).
  readonly bisSorted = computed(() => {
    const b = this.bis();
    return b ? sortCombos(b, this.prefs().sort === 'value').slice(0, 12) : null;
  });
  readonly combining = signal(false);

  toggleCombined(slot: string): void {
    const cur = this.prefs().combined;
    this.setPrefs({ combined: cur.includes(slot) ? cur.filter((x) => x !== slot) : [...cur, slot] });
    this.bis.set(null);
  }

  setMyRes(res: ResSet): void {
    this.setPrefs({ myRes: res, myResGear: this.gearRes(undefined, true) });
    this.bis.set(null);
  }

  // The gear read from poe.ninja changed since the resistances were typed: ask to type them again.
  readonly resStale = computed(() => {
    const p = this.prefs();
    if (!p.myRes || !p.myResGear || !this.equipped()) return false;
    const now = this.gearRes(undefined, true);
    return RES_KEYS.some((k) => Math.round(now[k]) !== Math.round(p.myResGear![k]));
  });

  // The typed resistances are still right (the change did not touch them).
  keepRes(): void {
    this.setPrefs({ myResGear: this.gearRes(undefined, true) });
    this.bis.set(null);
  }

  // Resistances of the equipped gear (poe.ninja character), all slots or only some; withRunes = what the sheet counts.
  // The sheet is read with the first weapon set in hand; picked = the weapon set picked in the market.
  gearRes(only?: (slot: string) => boolean, withRunes = false, picked = false): ResSet {
    return gearResOf(activeSet(this.equipped()?.items ?? [], picked && this.swapSet()).filter((it) => !only || only(it.slot)), withRunes);
  }

  // Slots of the combined search that have listings (they are swapped; the others keep the current item).
  private swapped(): string[] {
    return this.prefs().combined.filter((slot) => (this.rows().find((x) => x.key === slot)?.results.length ?? 0) > 0);
  }

  // Resistance cap per element: 75 plus the maximum resistance of the gear that stays (Brass Dome: -6%).
  capRes(): ResSet {
    const out = this.swapped();
    return capOf(activeSet(this.equipped()?.items ?? [], this.swapSet()).filter((it) => !out.includes(it.slot)));
  }

  // What the character has besides the gear (tree, campaign, charms...): the sheet (runes included) minus the gear with its runes.
  otherRes(): ResSet | null {
    const mine = this.prefs().myRes;
    return mine && this.equipped() ? otherSourcesOf(mine, this.gearRes(undefined, true)).other : null;
  }

  readonly bisError = signal('');

  async searchCombined(): Promise<void> {
    if (this.combining()) return;
    this.combining.set(true);
    try {
      for (const slot of this.prefs().combined) {
        const row = this.rows().find((x) => x.key === slot);
        // A slot already searched with the same settings is kept; changed settings search again.
        // Older than 5 min: hideout links have expired, so it searches again too.
        const fresh = row?.state === 'done' && row.searchedWith === this.signature(row) && Date.now() - row.searchedAt < 5 * 60_000;
        if (row && this.canSearch(row) && !fresh) await this.search(slot);
      }
    } finally {
      this.combining.set(false);
    }
  }

  // Best mix of one listing per combined slot for the resistances, over other sources + the gear that stays.
  findResBis(): void {
    // Without the character the sheet would count the items being replaced twice.
    if (!this.equipped() || !this.prefs().myRes) {
      this.bis.set(null);
      this.bisError.set(this.i18n.t(!this.equipped() ? 'market.combo.needChar' : 'market.combo.needRes'));
      return;
    }
    this.bisError.set('');
    const searched = this.swapped();
    const other = this.otherRes() ?? ZERO_RES;
    // The items that stay keep their runes; a combined slot with no listings keeps its current item.
    const base = addRes(other, this.gearRes((slot) => !searched.includes(slot), true, true));
    const slots = searched.map((slot) => ({
      slot,
      options: this.sorted(this.rows().find((x) => x.key === slot)?.results ?? []).map((r): ComboPick<MarketResult> => ({ slot, item: r, res: r.res ?? ZERO_RES, pct: r.pct, div: r.row.div, adj: r.adj, maxRes: r.maxRes })),
    }));
    this.bis.set(bestResCombos(base, slots, 10, 12, this.capRes()));
  }

  // --- Roll ranges ---

  loadRanges(category: string): Promise<void> {
    const prefix = CRAFT_PREFIX[category];
    if (!prefix || this.ranges().has(category)) return Promise.resolve();
    let p = this.rangesLoading.get(category);
    if (!p) {
      p = (async () => {
        try {
          const index = (await fetch('data/craft/index.json').then((x) => x.json())) as { classes: { slug: string }[] };
          const slugs = index.classes.map((c) => c.slug).filter((sl) => (prefix.endsWith('_') ? sl.startsWith(prefix) : sl === prefix));
          const files = await Promise.all(slugs.map((sl) => fetch(`data/craft/${sl}.json`).then((x) => (x.ok ? x.json() : { mods: [] }))));
          const map = craftRanges(files.flatMap((f: { mods?: { en?: string; gen?: number }[] }) => f.mods ?? []));
          this.ranges.update((m) => new Map(m).set(category, map));
        } catch {
          // Without the ranges the score falls back to the build item.
        } finally {
          this.rangesLoading.delete(category);
        }
      })();
      this.rangesLoading.set(category, p);
    }
    return p;
  }

  categoryOf(row: MarketRow): string {
    return row.category || slotCategory(row.key, row.item.base);
  }

  rangeOf(row: MarketRow): (s: MarketStat) => StatRange | null {
    const map = this.ranges().get(this.categoryOf(row));
    // A unique keeps its own ranges (the class ranges are for rares).
    return (s) => uniqueRange(row.item, s) ?? (map ? statRange(s, map) : null);
  }

  private mode(): WeightMode {
    return this.prefs().weightMode;
  }

  // Score of any item of the slot as % of the reference (build item or the game's top rolls).
  pctOf(row: MarketRow, values: Map<string, number>): number {
    const best = buildScore(row.stats, this.mode(), this.rangeOf(row));
    return best ? Math.round((scoreValues(values, row.stats, this.mode(), this.rangeOf(row)) / best) * 100) : 0;
  }

  buildPct(row: MarketRow): number {
    return this.pctOf(row, itemValues(row.item, row.stats, this.hashOfLine));
  }

  // --- Equipped character ---

  async importEquipped(url: string): Promise<void> {
    if (this.equippedBusy()) return;
    this.equippedBusy.set(true);
    this.equippedError.set('');
    try {
      const r = await bridge.follow.character(url.trim());
      if (!r.ok) {
        this.equippedError.set(this.i18n.t('follow.err.' + r.code));
        return;
      }
      this.equipped.set(r.data);
      // The sheet's resistances come with the character: "My resistances" follows them (still editable).
      if (r.data.res) this.setPrefs({ myRes: r.data.res, myResGear: gearResOf(r.data.items, true) });
      // Rows built with the old character (compare, category) are built again; saved plans and searches come back.
      this.plans.set(new Map());
      this.bis.set(null);
      // The log also shows party members leveling: the player's own character, read here, becomes the followed one
      // (only when none is set in Settings › Game).
      if (r.data.name && !this.cfg.config().log.character?.trim()) this.cfg.patch('log', { character: r.data.name });
      try {
        localStorage.setItem(EQUIPPED_KEY, JSON.stringify(r.data));
      } catch {
        /* kept for this session only */
      }
    } finally {
      this.equippedBusy.set(false);
    }
  }

  clearEquipped(): void {
    this.equipped.set(null);
    localStorage.removeItem(EQUIPPED_KEY);
  }

  equippedItem(slot: string): FollowItem | null {
    return this.equipped()?.items.find((i) => i.slot === slot) ?? null;
  }

  private readonly hashOfLine = (text: string) => {
    const m = this.priceData.matchStat(text, ['explicit']);
    return m ? { hash: m.hit.id.slice(m.hit.id.indexOf('.') + 1), values: m.values } : null;
  };

  // Value of each stat on the equipped item of this slot.
  // Value of each stat on the equipped item without its runes; forFloor with "Ignore runes": explicit lines only,
  // the same lines the search compares (pseudo totals split into explicit lines).
  equippedValues(row: MarketRow, forFloor = false): Map<string, number> | null {
    const it = this.equippedItem(row.key);
    if (!it) return null;
    const { implicit, explicit } = ownParts(it);
    const onlyExplicit = forFloor && this.prefs().ignoreRunes;
    return itemValues({ mods: onlyExplicit ? explicit : [...implicit, ...explicit], implicitCount: onlyExplicit ? 0 : implicit.length }, row.stats, this.hashOfLine);
  }

  // Equipped item as % of the build item, with the same weights.
  equippedPct(row: MarketRow): number | null {
    const v = this.equippedValues(row);
    return v ? this.pctOf(row, v) : null;
  }

  // Minimum per stat: the equipped value of each enabled stat marked as floor.
  floors(row: MarketRow): Map<string, number> {
    const out = new Map<string, number>();
    const v = row.compare ? this.equippedValues(row, true) : null;
    if (!v) return out;
    for (const s of row.stats) {
      const n = v.get(s.id) ?? 0;
      if (s.enabled && s.floor && n > 0 && s.target > 0) out.set(s.id, n);
    }
    return out;
  }

  // What the search demands: the required stats of the build (with its minimum) and the floors of my item.
  mins(row: MarketRow): Map<string, number | null> {
    const out = new Map<string, number | null>();
    const floors = this.floors(row);
    for (const s of row.stats) {
      if (!s.enabled) continue;
      if (s.userMin != null) {
        out.set(s.id, s.userMin);
        continue;
      }
      if (s.flag) {
        out.set(s.id, null);
        continue;
      }
      const f = floors.get(s.id);
      if (s.required) out.set(s.id, f != null && (s.min == null || f > s.min) ? f : s.min);
      else if (f != null) out.set(s.id, f);
    }
    return out;
  }

  // --- Plan of the variant ---

  private readonly matchLine = (text: string, implicit: boolean) => {
    const m = this.priceData.matchStat(text, implicit ? ['implicit', 'explicit'] : ['explicit']);
    return m ? { id: m.hit.id, text: m.hit.text, local: this.priceData.localOf(m.hit.id), values: m.values } : null;
  };

  private newPlan(stage: FollowStage | null): MarketRow[] {
    if (!stage) return [];
    const overrides = loadOverrides();
    return stage.items
      // A pasted item replaces the build's one in its slot.
      .map((it) => {
        const text = overrides[`${this.planKey()}|${it.slot}`];
        return (text && parsePastedItem(text, it.slot)) || it;
      })
      .filter((it) => it.mods.length || it.base || it.name)
      // A unique the source gives by name only: its base from the trade site's list (so "Exact item" works).
      .map((it) => (it.rarity === 'unique' && it.name && !it.base ? { ...it, base: this.priceData.uniqueBase(it.name) } : it))
      .map((item) => {
        // With the source's priority the build already says "total Resistance"; otherwise one stat per element.
        const own = loadPlans()[`${this.planKey()}|${item.slot}`];
        const buildChanged = !!own?.sig && own.sig !== itemSig(item);
        const resMode: ResMode = own?.resMode ?? (item.priority ? 'total' : 'each');
        const built = itemStats(item, this.matchLine, resMode);
        const stats = own && Array.isArray(own.stats) ? own.stats : built.stats;
        const unmatched = built.unmatched;
        return {
          key: item.slot,
          item,
          mode: item.rarity === 'unique' && canExact(item) ? 'exact' : 'attrs',
          category: item.category || slotCategory(item.slot, item.base) || slotCategory(item.slot, this.equippedItem(item.slot)?.base ?? ''),
          stats,
          unmatched,
          compare: !!this.equippedItem(item.slot),
          resMode,
          buildChanged,
          state: 'idle',
          error: '',
          retry: 0,
          results: [],
          total: 0,
          authenticated: false,
          siteUrl: '',
          searchedWith: '',
          searchedAt: 0,
          ...this.lastOf(item.slot),
        } satisfies MarketRow;
      });
  }

  private lastOf(slot: string): Partial<MarketRow> {
    const saved = loadLast()[`${this.planKey()}|${slot}`];
    if (!saved || !Array.isArray(saved.results)) return {};
    // A hideout token lives a few minutes: an old one is dropped (the whisper stays).
    const results = saved.results.map((x) => (Date.now() - saved.searchedAt > 5 * 60_000 ? { ...x, row: { ...x.row, hideoutToken: '' } } : x));
    return { ...saved, results, state: 'done' };
  }

  private saveLast(pk: string, slot: string, saved: SavedSearch): void {
    try {
      const all = loadLast();
      delete all[`${pk}|${slot}`];
      all[`${pk}|${slot}`] = saved;
      const keys = Object.keys(all);
      for (const k of keys.slice(0, Math.max(0, keys.length - LAST_MAX))) delete all[k];
      localStorage.setItem(LAST_KEY, JSON.stringify(all));
    } catch {
      /* kept for this session only */
    }
  }

  // `pk` keeps a search that ends after the player switched variant on its own variant.
  // Same as update(), and the slot's priority list is kept for the next time.
  private edit(key: string, fn: (r: MarketRow) => MarketRow): void {
    this.update(key, fn);
    const row = this.rows().find((x) => x.key === key);
    if (!row) return;
    try {
      const all = loadPlans();
      delete all[`${this.planKey()}|${key}`];
      all[`${this.planKey()}|${key}`] = { stats: row.stats, resMode: row.resMode, sig: row.buildChanged ? undefined : itemSig(row.item) };
      // Newest kept last; the oldest go past 80 slots.
      const keys = Object.keys(all);
      for (const k of keys.slice(0, Math.max(0, keys.length - 80))) delete all[k];
      localStorage.setItem(PLAN_KEY, JSON.stringify(all));
    } catch {
      /* kept for this session only */
    }
  }

  addStat(key: string, entry: { id: string; text: string; local?: string }): void {
    this.edit(key, (r) => {
      const st = customStat(entry, r.key);
      return r.stats.some((x) => x.id === st.id) ? r : { ...r, stats: [...r.stats, st] };
    });
  }

  // The value the build asks for ("Build" column): the reference of the weights in "Build item" mode.
  setTarget(key: string, id: string, value: number | null): void {
    this.edit(key, (r) => ({
      ...r,
      stats: r.stats.map((s) => {
        if (s.id !== id) return s;
        const orig = s.orig ?? s.target;
        const target = value ?? orig;
        return target === orig ? { ...s, target, orig: undefined } : { ...s, target, orig };
      }),
    }));
  }

  // Minimum typed by the player; null goes back to the automatic one.
  setMin(key: string, id: string, value: number | null): void {
    this.edit(key, (r) => ({ ...r, stats: r.stats.map((s) => (s.id === id ? { ...s, userMin: value ?? undefined } : s)) }));
  }

  removeStat(key: string, id: string): void {
    this.edit(key, (r) => ({ ...r, stats: r.stats.filter((s) => s.id !== id) }));
  }

  // Changes a stat for another one in the same place of the order.
  replaceStat(key: string, id: string, entry: { id: string; text: string; local?: string }): void {
    this.edit(key, (r) => {
      const st = customStat(entry, r.key);
      if (r.stats.some((x) => x.id === st.id && x.id !== id)) return r;
      return { ...r, stats: r.stats.map((s) => (s.id === id ? { ...st, required: s.required } : s)) };
    });
  }

  toggleRequired(key: string, id: string): void {
    this.edit(key, (r) => ({ ...r, stats: r.stats.map((s) => (s.id === id ? { ...s, required: !s.required } : s)) }));
  }

  update(key: string, fn: (r: MarketRow) => MarketRow, pk = this.planKey()): void {
    const base = this.plans().get(pk) ?? (pk === this.planKey() ? this.allRows() : null);
    if (!base) return;
    const rows = base.map((r) => (r.key === key ? fn(r) : r));
    this.plans.update((m) => new Map(m).set(pk, rows));
  }

  setMode(key: string, mode: MarketMode): void {
    this.update(key, (r) => ({ ...r, mode }));
  }

  setCategory(key: string, category: string): void {
    this.update(key, (r) => ({ ...r, category }));
  }

  setResMode(key: string, resMode: ResMode): void {
    this.edit(key, (r) => {
      const { stats, unmatched } = itemStats(r.item, this.matchLine, resMode);
      // Stats the player added stay (the build's own come back in the new mode).
      const added = r.stats.filter((x) => x.custom && !stats.some((y) => y.id === x.id));
      return { ...r, resMode, stats: [...stats, ...added], unmatched };
    });
  }

  setCompare(key: string, compare: boolean): void {
    this.update(key, (r) => ({ ...r, compare }));
  }

  toggleStat(key: string, id: string): void {
    this.edit(key, (r) => ({ ...r, stats: r.stats.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)) }));
  }

  toggleFloor(key: string, id: string): void {
    this.edit(key, (r) => ({ ...r, stats: r.stats.map((s) => (s.id === id ? { ...s, floor: !s.floor } : s)) }));
  }

  moveStat(key: string, id: string, dir: -1 | 1): void {
    this.edit(key, (r) => {
      const stats = [...r.stats];
      const i = stats.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= stats.length) return r;
      [stats[i], stats[j]] = [stats[j], stats[i]];
      return { ...r, stats };
    });
  }

  isOverridden(slot: string): boolean {
    return !!loadOverrides()[`${this.planKey()}|${slot}`];
  }

  // Use a pasted item as the slot's reference (false when the text is not an item); null goes back to the build's item.
  setOverride(slot: string, text: string | null): boolean {
    if (text != null && !parsePastedItem(text, slot)) return false;
    const key = `${this.planKey()}|${slot}`;
    try {
      const all = loadOverrides();
      if (text == null) delete all[key];
      else all[key] = text.slice(0, 8000);
      localStorage.setItem(OVERRIDE_KEY, JSON.stringify(all));
      // The slot's own list and last search were for the other item.
      const plans = loadPlans();
      delete plans[key];
      localStorage.setItem(PLAN_KEY, JSON.stringify(plans));
      const last = loadLast();
      delete last[key];
      localStorage.setItem(LAST_KEY, JSON.stringify(last));
    } catch {
      return false;
    }
    const pk = this.planKey();
    this.plans.update((m) => {
      const n = new Map(m);
      n.delete(pk);
      return n;
    });
    return true;
  }

  // The build changed: keep my list (it is now tied to the new version of the item).
  keepMyPlan(key: string): void {
    this.edit(key, (r) => ({ ...r, buildChanged: false }));
  }

  resetRow(key: string): void {
    try {
      const all = loadPlans();
      delete all[`${this.planKey()}|${key}`];
      localStorage.setItem(PLAN_KEY, JSON.stringify(all));
    } catch {
      /* nothing saved */
    }
    const fresh = this.newPlan(this.stage()).find((r) => r.key === key);
    if (fresh) this.update(key, () => fresh);
  }

  weights(row: MarketRow): Map<string, number> {
    return statWeights(row.stats, this.mode(), this.rangeOf(row));
  }

  // Signature of what a search depends on: results from another one show as outdated.
  signature(row: MarketRow): string {
    const p = this.prefs();
    return JSON.stringify([p.ignoreRunes, p.weightMode, p.pages, this.league(), p.maxPrice, p.currency, p.listing, row.mode, row.category, row.stats.filter((s) => s.enabled).map((s) => [s.id, s.target, !!s.required]), [...this.mins(row)]]);
  }

  canSearch(row: MarketRow): boolean {
    if (row.mode === 'exact' && canExact(row.item)) return true;
    return !!row.category && row.stats.some((s) => s.enabled);
  }

  // Slots with a search on its way (a double click or Search all plus a click send one search).
  private readonly inFlight = new Set<string>();

  async search(key: string): Promise<boolean> {
    const flightKey = `${this.planKey()}|${key}`;
    if (this.inFlight.has(flightKey)) return false;
    this.inFlight.add(flightKey);
    try {
      return await this.doSearch(key);
    } finally {
      this.inFlight.delete(flightKey);
    }
  }

  private async doSearch(key: string): Promise<boolean> {
    const row = this.rows().find((r) => r.key === key);
    if (!row || row.state === 'busy' || !this.canSearch(row)) return false;
    const p = this.prefs();
    if (!(p.maxPrice > 0)) return false;
    if (p.combined.includes(key)) this.bis.set(null);
    await Promise.all([this.loadRates(), this.loadRanges(this.categoryOf(row))]);
    const league = this.league();
    // The site's default "Exalted Orb Equivalent" also finds listings in other currencies; without rates, only listings in the chosen one.
    const exMax = toExaltedMax(p.maxPrice, p.currency, this.rates());
    const price = exMax != null ? { max: exMax, option: null } : { max: p.maxPrice, option: p.currency };
    const { postBody, anonymousPostBody } = marketBodies({ ...row, weights: this.weights(row), parts: p.ignoreRunes ? this.partsOf : undefined }, price, p.listing, this.mins(row));
    const sig = this.signature(row);
    const pk = this.planKey();
    this.update(key, (r) => ({ ...r, state: 'busy', error: '', retry: 0 }), pk);
    // Without runes the weights split into many explicit lines: if the site finds that too complex, the plain pseudo search (signed in) comes next.
    const simplePostBody = p.ignoreRunes ? marketBodies({ ...row, weights: this.weights(row) }, price, p.listing, this.mins(row)).postBody : undefined;
    const r = await bridge.price.market(league, { postBody, simplePostBody, anonymousPostBody, pages: p.pages });
    if (!r.ok) {
      if (r.code === 'login' || r.status === 401) void this.refreshAuth(true);
      this.update(key, (x) => ({ ...x, state: 'error', error: r.error, retry: r.retry ?? 0 }), pk);
      return false;
    }
    const d = r.data;
    const current = this.plans().get(pk)?.find((x) => x.key === key) ?? row;
    const results = this.rank(current, d.items as FetchedItem[], league);
    this.auth.update((a) => (d.authenticated ? { ...a, loggedIn: true } : a));
    const saved: SavedSearch = {
      results,
      total: d.total,
      authenticated: d.authenticated,
      siteUrl: searchSiteUrl(league, d.queryId, d.finalQuery),
      searchedWith: sig,
      searchedAt: Date.now(),
    };
    this.update(key, (x) => ({ ...x, state: 'done', ...saved, fallback: !d.authenticated, fallbackReason: d.fallbackReason ?? '' }), pk);
    if (d.sessionExpired || !d.authenticated) void this.refreshAuth(true);
    this.saveLast(pk, key, saved);
    return true;
  }

  private rank(row: MarketRow, items: FetchedItem[], league: string): MarketResult[] {
    const listing = toListingRows(items, {
      accountName: this.cfg.config().price.accountName,
      league,
      lang: this.i18n.lang(),
      currency: (id) => this.priceData.currency(id),
      toDiv: (id, amount) => {
        const v = this.values.get(id);
        return v === undefined ? null : v * amount;
      },
    });
    const out = items.map((it, i): MarketResult => {
      const ti = it.item as TradeItem & { pseudoMods?: unknown };
      const text = (list: unknown[] | undefined) => (list ?? []).map((m) => cleanMarkup(typeof m === 'string' ? m : String((m as { description?: string }).description ?? '')));
      const explicit = [...text(ti.explicitMods), ...text(ti.fracturedMods), ...text(ti.craftedMods), ...text(ti.desecratedMods)];
      const all = [...explicit, ...text(ti.implicitMods), ...(this.prefs().ignoreRunes ? [] : text(ti.runeMods)), ...text(ti.enchantMods)];
      // The site's sum picks and orders what comes; the app's score (curve near the top roll) ranks it.
      const values = listingValues({ all, explicit }, row.stats, this.hashOfLine);
      const pct = this.pctOf(row, values);
      return { row: listing[i], score: pct, pct, fromSite: siteSum(ti.pseudoMods) != null, vals: Object.fromEntries(values), sum: siteSum(ti.pseudoMods), pseudo: text((ti as { pseudoMods?: unknown[] }).pseudoMods), lines: [...explicit, ...text(ti.implicitMods), ...text(ti.runeMods)], res: itemRes([...explicit, ...text(ti.implicitMods)]), maxRes: maxResOf([...explicit, ...text(ti.implicitMods)]), sockets: Array.isArray(ti.sockets) ? ti.sockets.length : 0 };
    });
    const adj = priceAdjuster(out.map((x) => ({ score: x.pct, div: x.row.div })));
    for (const x of out) x.adj = adj(x.row.div);
    return this.sorted(out);
  }

  // The saved results in the order the player chose (score, or score + cost-benefit).
  sorted(list: MarketResult[]): MarketResult[] {
    const value = this.prefs().sort === 'value';
    const key = (x: MarketResult) => x.score + (value ? (x.adj ?? 0) : 0);
    return [...list].sort((a, b) => key(b) - key(a) || (a.row.div ?? Infinity) - (b.row.div ?? Infinity));
  }

  // Price in the chosen currency (from Divine), for the column next to the listing price.
  inChosen(div: number | null): number | null {
    if (div == null) return null;
    const cur = this.prefs().currency;
    if (cur === 'divine') return div;
    const per = this.rates()?.[cur];
    return per ? div * per : null;
  }
}
