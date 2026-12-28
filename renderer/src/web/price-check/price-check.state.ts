import { Injectable, computed, inject, signal } from '@angular/core';
import { modifiersPage, parseItem, type ParsedItem } from '../../parser/item-parser';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { IconsService } from '../background/icons.service';
import { FollowGemData } from '../builds/follow/card/follow-gem-data';
import { FollowArtService } from '../builds/follow/follow-art.service';
import { I18n } from '../i18n/i18n';
import { ItemLangService } from '../item-check/item-lang.service';
import { tierCount } from '../item-check/mod-tiers';
import { classTiers, craftSlug } from '../item-check/mod-tiers-data';
import { applyRange } from './filters/adjust-filters';
import { buildPlan } from './filters/create-plan';
import { USELESS_WEIGHT, autoEligible, autoTune, compareKeys, filterKey, planWithTop, variantKeys, withTotals, rankCandidates, type AutoResult, type CompareKey } from './filters/auto-price';
import { loadWeights, planValues, relativeWeights, saveWeights, valueWeight, weightScope } from './filters/learned-weights';
import { CLASS_TO_CATEGORY, canonicalClass } from './filters/item-classes';
import { buildSearchQuery } from './trade/pathofexile-trade';
import { applyQuality } from './filters/pseudo/item-property';
import { LOOSE_DEFAULT, LOOSE_MAX } from './filters/util';
import type { TierCounter } from './filters/create-stat-filters';
import { GameTextService } from './game-text.service';
import type { ItemFilterState, ListedOption, Listing, PricePlan } from './filters/interfaces';
import { itemHead } from './header/item-head';
import { CATALYSTS, applyCatalyst, catalystAmounts, type CatalystType } from './item-editor/price-catalyst';
import { emptySockets } from './item-editor/empty-sockets';
import { socketedAugments } from './item-editor/price-extraction';
import { PriceDataService, type AnointData, type Augment } from './trade/price-data.service';
import { PriceService } from './trade/price.service';
import { PAGE_SIZE } from './trade/listing-rows';

// Automatic search: one wait for the limit at most; the weight research waits as long as the site asks.
const AUTO_WAIT_S = 11;
const COUNT_CAP = 10000;
const RESEARCH_WAIT_S = 60;
// The search runs this long after the last move of the slider, so adjusting it does not spend the site's limit.
const LOOSE_WAIT_MS = 800;

// Trade category → poe.ninja unique page.
function ninjaUniqueType(category: string): string {
  if (category.startsWith('weapon.')) return 'UniqueWeapons';
  if (category === 'flask.charm') return 'UniqueCharms';
  if (category.startsWith('flask.')) return 'UniqueFlasks';
  if (category.startsWith('armour.')) return 'UniqueArmours';
  if (category.startsWith('accessory.')) return 'UniqueAccessories';
  if (category === 'jewel') return 'UniqueJewels';
  if (category === 'sanctum.relic') return 'UniqueRelics';
  if (category === 'map.tablet') return 'UniqueTablets';
  return '';
}

// 100% takes the minimum of its defense and damage down to 0.
const NORMAL_ITEM_RANGE_PCT = 100;

@Injectable()
export class PriceCheckState {
  // Each unrecognised line is logged once per session, so re-checking an item does not flood debug.log.
  private readonly loggedUnmatched = new Set<string>();
  private cfg = inject(ConfigService);
  private i18n = inject(I18n);
  private data = inject(PriceDataService);
  private svc = inject(PriceService);
  private itemLang = inject(ItemLangService);
  private game = inject(GameTextService);
  private readonly iconsReady = inject(IconsService).load();

  constructor() {
    // Item pictures: loaded with the hidden window, so the first check already has them.
    inject(FollowArtService).load();
    inject(FollowGemData).load();
  }

  readonly item = signal<ParsedItem | null>(null);
  readonly plan = signal<PricePlan | null>(null);
  // The filters as the item set them, before the player changes a number.
  readonly startFilters = signal<ItemFilterState | null>(null);
  readonly head = computed(() => {
    const p = this.plan();
    return p ? itemHead(p, this.item()?.name || this.item()?.base || '') : null;
  });
  readonly listing = signal<Listing>('securable');
  readonly dirty = signal(false);
  readonly preparing = signal(false);
  readonly problem = signal<string | null>(null);
  // The problem came from loading the site data, so trying again may solve it.
  readonly canRetry = signal(false);
  readonly needsCheck = computed(() => this.data.blocked() || this.itemLang.blocked());
  readonly pinned = signal(false);
  readonly showHidden = signal(false);
  readonly collapsed = signal(false);
  readonly dd = signal<'' | 'listing' | 'listed' | 'currency'>('');
  readonly totalCount = computed(() => this.plan()?.stats.length ?? 0);
  readonly hiddenCount = computed(() => (this.plan()?.stats ?? []).filter((s) => s.hidden).length);
  readonly anoints = signal<AnointData | null>(null);
  // Automatic search: running while the site is asked which modifiers still bring comparable listings.
  readonly autoBusy = signal(false);
  // What the automatic search kept; cleared as soon as the player changes a filter.
  readonly auto = signal<Omit<AutoResult, 'plan' | 'compare'> | null>(null);
  // Seconds left waiting for the trade site's search limit (automatic search and weight research).
  readonly autoWait = signal(0);
  // What each listing is compared on (the item's ranked filters), kept while the item is on screen.
  readonly compare = signal<CompareKey[]>([]);
  // Unique: the keys of its own modifiers, to tell another variant apart.
  readonly variant = signal<string[] | undefined>(undefined);
  // The plan before the automatic search changed it: the weight research and a new tuning start from it.
  private autoBase: PricePlan | null = null;
  // Weight research progress; `learned` = weights in use for this item came from research.
  readonly research = signal<{ done: number; of: number } | null>(null);
  readonly researchMsg = signal<{ ok: boolean; text: string } | null>(null);
  readonly learned = signal(false);
  // poe.ninja price of the unique (divine): reference next to the market.
  readonly uniqueRef = signal<number | null>(null);

  readonly catOpen = signal(false);
  readonly catSel = signal<{ id: string; amount: number } | null>(null);
  readonly catPrices = signal<Map<string, number>>(new Map());
  readonly catAmounts = computed(() => catalystAmounts(this.item()?.itemClass ?? ''));

  async loadCatPrices(): Promise<void> {
    const league = this.svc.league();
    const prices = await this.svc.loadCatalystPrices();
    if (league === this.svc.league()) this.catPrices.set(prices);
  }

  private withCatalyst(it: ParsedItem): ParsedItem {
    const sel = this.catSel();
    const type: CatalystType | undefined = sel ? CATALYSTS.find((c) => c.id === sel.id) : undefined;
    return type && sel ? applyCatalyst(it, type, sel.amount) : it;
  }

  pickCatalyst(id: string | null, amount?: number): void {
    const cur = this.catSel();
    const amounts = this.catAmounts();
    let next: { id: string; amount: number } | null;
    if (id === null) next = cur && amount !== undefined ? { id: cur.id, amount } : cur;
    else if (cur?.id === id && amount === undefined) next = null;
    else next = { id, amount: amount ?? cur?.amount ?? amounts.find((a) => a > 0) ?? 20 };
    if (next && next.amount === 0) next = null;
    this.catSel.set(next);
    const p = this.plan();
    if (!this.item() || !p) return;
    this.rebuild(p.preset === 'base' ? 'base' : 'pseudo');
    this.dirty.set(true);
  }

  readonly augOpen = signal(false);
  readonly augAll = signal<Augment[]>([]);
  readonly augPicked = signal('');
  readonly augQuery = signal('');
  // Socketed runes can only be told apart with the list loaded.
  readonly emptySockets = computed(() => {
    const it = this.item();
    if (!it || (!this.augAll().length && it.mods.some((m) => m.kind === 'rune'))) return 0;
    return emptySockets(it, this.augAll());
  });

  private readonly augPrices = signal<Map<string, number>>(new Map());

  // Worth buying just for the runes? Socketed rune prices minus the Orb of Extraction vs the cheapest listing; only shown with profit.
  readonly extraction = computed(() => {
    const it = this.item();
    const first = this.svc.listings()[0]?.div;
    if (!it || first == null) return null;
    const runes = socketedAugments(it, this.augAll()).filter((r) => this.augPrices().has(r.name.toLowerCase()));
    if (!runes.length) return null;
    const total = runes.reduce((sum, r) => sum + r.count * (this.augPrices().get(r.name.toLowerCase()) ?? 0), 0);
    const orb = this.svc.toDiv('orb-of-extraction', 1);
    if (orb === null) return null;
    const profit = total - orb;
    if (profit <= 0 || first >= profit) return null;
    return { total, orb, profit, names: runes.map((r) => (r.count > 1 ? `${r.count}× ${this.game.name(r.name)}` : this.game.name(r.name))).join(', ') };
  });

  private async loadExtraction(it: ParsedItem): Promise<void> {
    if (!it.mods.some((m) => m.kind === 'rune')) return;
    try {
      if (!this.augAll().length) this.augAll.set(await this.data.augments());
      const league = this.svc.league();
      const prices = await this.svc.loadAugmentPrices();
      if (league === this.svc.league()) this.augPrices.set(prices);
    } catch {
      // Optional extra: the check works without the rune extraction hint.
    }
  }

  // How far below the item's values the search goes, in percent (0 = exact values), kept for the next items.
  readonly loosePct = computed(() => {
    const n = Number(this.cfg.config().price.loose ?? LOOSE_DEFAULT);
    return Number.isFinite(n) ? Math.min(LOOSE_MAX, Math.max(0, n)) : LOOSE_DEFAULT;
  });
  // Slider position while it is being dragged: only the number on screen follows it.
  readonly looseDrag = signal<number | null>(null);
  readonly looseThumb = computed(() => this.looseDrag() ?? this.loosePct());
  // Flasks and the base preset accept 2% at most: the number shown is the one the search uses.
  readonly looseShown = computed(() => Math.min(this.looseThumb(), this.plan()?.maxRange ?? LOOSE_MAX));
  // Tablets, relics and normal items have a margin of their own.
  readonly canLoose = computed(() => {
    const p = this.plan();
    return p?.mode === 'search' && !!p.stats.length && !p.fixedRange && p.maxRange !== 0 && this.item()?.rarity !== 'Normal';
  });
  // Automatic choice of modifiers: only for items it covers.
  readonly canAuto = signal(false);
  readonly isAuto = computed(() => this.canAuto() && this.cfg.config().price.auto !== false);

  // On: the modifiers are picked again from the item as it came. Off: the default filters come back.
  async setAuto(on: boolean): Promise<void> {
    const check = this.checkNo;
    this.dropLooseSearch();
    if (on) {
      const base = this.autoBase;
      const it = this.item();
      if (!base || !it || this.autoBusy() || this.research()) return;
      this.cfg.patch('price', { auto: true });
      const prev = this.plan()?.filters;
      await this.tuneAndSearch(prev ? { ...base, filters: { ...base.filters, currency: prev.currency, listed: prev.listed } } : base, it, check);
      return;
    }
    this.cfg.patch('price', { auto: false });
    const p = this.plan();
    if (!p) return;
    this.rebuild(p.preset === 'base' ? 'base' : 'pseudo');
    await this.search(true);
  }

  private async tuneAndSearch(base: PricePlan, it: ParsedItem, check: number): Promise<void> {
    const start = this.atMargin(base);
    this.plan.set(start);
    if (await this.autoSearch(start, check, loadWeights(weightScope(base, it.itemClass), planValues(base)))) await this.search(true);
  }

  // The plan with its minimums redone at the current margin; what is checked stays.
  private atMargin(p: PricePlan): PricePlan {
    const it = this.item();
    const next = applyRange(p, this.rangePct());
    return it && p.simQuality !== null ? applyQuality(next, it, p.simQuality, this.rangePct()) : next;
  }

  private looseTimer: ReturnType<typeof setTimeout> | undefined;

  private dropLooseSearch(): void {
    clearTimeout(this.looseTimer);
    this.looseDrag.set(null);
  }

  // Slider released: saved at once, searched only after it rests.
  setLoose(pct: number): void {
    this.looseDrag.set(null);
    if (pct === this.loosePct()) return;
    this.cfg.patch('price', { loose: pct });
    this.dirty.set(true);
    clearTimeout(this.looseTimer);
    const check = this.checkNo;
    this.looseTimer = setTimeout(() => {
      if (check === this.checkNo) void this.applyLoose(check);
    }, LOOSE_WAIT_MS);
  }

  private async applyLoose(check: number): Promise<void> {
    const p = this.plan();
    const it = this.item();
    // The weight research searches again by itself when it ends, already at the new margin.
    if (!p || !it || this.research()) return;
    const base = this.autoBase;
    // The automatic choice is still the one on screen: made again, since another margin brings other listings.
    if (this.isAuto() && base && (this.auto() || this.autoBusy()) && p.simQuality === base.simQuality) {
      await this.tuneAndSearch({ ...base, filters: p.filters }, it, check);
      return;
    }
    // Filters picked by hand stay as they are, only their minimums change.
    this.tuneNo++;
    this.autoBusy.set(false);
    this.plan.set(this.atMargin(p));
    await this.search(true);
  }

  rangePct(): number {
    // Normal item: the price is the base, so defense and damage start at 0 instead of narrowing the search.
    if (this.item()?.rarity === 'Normal') return NORMAL_ITEM_RANGE_PCT;
    return this.loosePct();
  }

  // When a newer check starts, older ones give up after each wait.
  private checkNo = 0;
  // Same for the automatic search: a new one (slider moved) replaces the one still running.
  private tuneNo = 0;

  private lastText = '';

  retry(): void {
    bridge.price.forgetFailures();
    const pinned = this.pinned();
    void this.start(this.lastText);
    // Same window as before: the main process still has it pinned.
    this.pinned.set(pinned);
  }

  async start(text: string): Promise<void> {
    const check = ++this.checkNo;
    this.lastText = text;
    try {
      await this.startCheck(text, check);
    } catch {
      // An unexpected error must not leave the window stuck on "preparing" with no message.
      if (check !== this.checkNo) return;
      this.preparing.set(false);
      this.loadFailed(this.i18n.t('price.unexpected'));
    }
  }

  private loadFailed(message: string): void {
    this.canRetry.set(true);
    this.problem.set(message);
  }

  private async startCheck(text: string, check: number): Promise<void> {
    this.dropLooseSearch();
    this.preparing.set(false);
    this.pinned.set(false);
    this.problem.set(null);
    this.canRetry.set(false);
    this.showHidden.set(false);
    this.collapsed.set(false);
    this.dirty.set(false);
    this.plan.set(null);
    this.augOpen.set(false);
    this.augPicked.set('');
    this.augQuery.set('');
    this.catOpen.set(false);
    this.catSel.set(null);
    this.auto.set(null);
    this.autoBusy.set(false);
    this.autoWait.set(0);
    this.compare.set([]);
    this.variant.set(undefined);
    this.autoBase = null;
    this.canAuto.set(false);
    this.research.set(null);
    this.researchMsg.set(null);
    this.learned.set(false);
    this.uniqueRef.set(null);
    bridge.price.tip(null, 0);
    this.svc.reset();
    this.game.prepare();
    // Portuguese client: translate the item text into the English format before reading.
    if (this.itemLang.isPt(text)) {
      this.preparing.set(true); // the first time downloads the Portuguese lists (a few seconds)
      const lerr = await this.itemLang.load();
      if (check !== this.checkNo) return;
      this.preparing.set(false);
      if (lerr) {
        this.loadFailed(lerr);
        return;
      }
    }
    const parsed = parseItem(this.itemLang.translate(text));
    this.item.set(parsed);
    this.rarityPicked.set(false);
    if (!parsed) {
      this.problem.set(this.i18n.t('price.notItem'));
      return;
    }
    this.listing.set(this.cfg.config().price.listing);
    this.svc.syncLeague();
    this.preparing.set(true);
    const [err, tiersOf] = await Promise.all([this.svc.prepare(), this.loadTiers(parsed)]);
    if (check !== this.checkNo) return;
    this.preparing.set(false);
    if (err) {
      this.loadFailed(err);
      return;
    }
    this.tiersOf = tiersOf;
    const plan = this.withDefaults(buildPlan(parsed, this.data, this.rangePct(), 'pseudo', tiersOf));
    this.startFilters.set(plan.filters);
    this.plan.set(plan);
    if (plan.listing && this.listing() === 'securable') this.listing.set(plan.listing);
    // Lines the site did not recognise go to debug.log, so a player's report shows which mod failed.
    const fresh = plan.unmatched.filter((text) => !this.loggedUnmatched.has(text));
    fresh.forEach((text) => this.loggedUnmatched.add(text));
    if (fresh.length) bridge.price.logUnmatched(fresh.map((text) => ({ id: parsed.itemClass, text })));
    void this.loadExtraction(parsed);
    if (plan.stats.some((s) => s.tag === 'enchant')) {
      this.data.anoints().then(
        (a) => this.anoints.set(a),
        () => undefined,
      );
      void this.svc.loadOils();
    }
    if (plan.mode === 'unsupported') {
      this.problem.set(plan.reason ? this.i18n.t(plan.reason, { cls: plan.reasonArg ?? '?' }) : this.i18n.t('price.unsupported'));
      return;
    }
    // Currency and the other exchange items: poe.ninja already shows the price, so the trade site is only asked
    // when the player presses Search (it stays highlighted).
    if (plan.mode === 'bulk') {
      this.svc.loadReference(plan);
      this.dirty.set(true);
      return;
    }
    if (autoEligible(plan)) {
      const base = withTotals(plan);
      this.autoBase = base;
      this.canAuto.set(true);
      const learned = loadWeights(weightScope(base, parsed.itemClass), planValues(base));
      this.learned.set(!!learned);
      this.compare.set(compareKeys(base, learned));
      this.variant.set(variantKeys(base));
      if (plan.unique) void this.loadUniqueRef(plan, parsed.itemClass, check);
      if (this.cfg.config().price.auto !== false) {
        if (!(await this.autoSearch(base, check, learned))) return;
      }
    }
    await this.search();
  }

  // One search, waiting for the site's limit when it asks for at most `maxWaitS` seconds.
  private async probeTotal(p: PricePlan, league: string, listing: Listing, alive: () => boolean, maxWaitS: number): Promise<number | null | 'refused'> {
    const r = await this.probeCount(p, league, listing, alive, maxWaitS);
    return r === 'refused' ? r : (r?.total ?? null);
  }

  // `capped`: the site stops counting at 10000, so the number is only "at least".
  private async probeCount(p: PricePlan, league: string, listing: Listing, alive: () => boolean, maxWaitS: number, currency?: string): Promise<{ total: number; capped: boolean } | null | 'refused'> {
    for (let attempt = 0; attempt < 3 && alive(); attempt++) {
      let s = await bridge.price.search(league, buildSearchQuery(p, listing, currency));
      // Same fallback as the normal search when the site finds the query too complex.
      const refused = () => !s.ok && /too complex/i.test(s.error);
      // A search that was already the simple one is not sent again: every request counts for the site's limit.
      if (refused() && !p.countGroup?.soft) s = await bridge.price.search(league, buildSearchQuery(p, listing, currency, true));
      if (refused()) return 'refused';
      if (s.ok) return { total: s.data.total, capped: s.data.inexact || s.data.total >= COUNT_CAP };
      const retry = s.retry ?? 0;
      if (!retry || retry > maxWaitS) return null;
      for (let left = retry; left > 0 && alive(); left--) {
        this.autoWait.set(left);
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (alive()) this.autoWait.set(0);
    }
    return null;
  }

  // Picks the modifiers by asking the site how many listings each set brings; the final search then comes from the cache.
  // False when a newer check or a newer automatic search took its place.
  private async autoSearch(plan: PricePlan, check: number, learned?: Record<string, number>): Promise<boolean> {
    const league = this.svc.league();
    const listing = this.listing();
    const tune = ++this.tuneNo;
    const alive = () => check === this.checkNo && tune === this.tuneNo;
    this.autoBusy.set(true);
    try {
      // One wait for the limit at most (a sixth search in 10 s), so the price does not take long.
      const r = await autoTune(plan, (p) => this.probeTotal(p, league, listing, alive, AUTO_WAIT_S), { learned, relaxPct: this.rangePct() });
      if (!alive() || !r) return alive();
      this.plan.set(r.plan);
      this.auto.set({ mode: r.mode, used: r.used, of: r.of, total: r.total, probes: r.probes, relaxed: r.relaxed, rest: r.rest });
    } catch {
      // Without the tuning the search runs with the default filters.
    } finally {
      if (alive()) {
        this.autoBusy.set(false);
        this.autoWait.set(0);
      }
    }
    return alive();
  }

  // "Research weights": for each modifier at the item's value, how many listings of this type have it and how many of
  // those are priced in divine, against the same two numbers for the type in general. A modifier whose listings are
  // priced in divine more often sets the price; one that makes no difference is useless. Two searches per modifier
  // (the site's limit is waited for); saved for this type and used in the next checks.
  async researchWeights(): Promise<void> {
    const base = this.autoBase;
    const it = this.item();
    if (!base || !it || this.research() || this.autoBusy()) return;
    const check = this.checkNo;
    const alive = () => check === this.checkNo;
    const league = this.svc.league();
    const listing = this.listing();
    // Properties (DPS, defences) are not researched: they always count.
    const order = rankCandidates(base).filter((i) => base.stats[i].kind === 'stat');
    if (!order.length) return;
    const steps = 2 * order.length + 2;
    let done = 0;
    const count = async (p: PricePlan, currency?: string) => {
      const r = await this.probeCount(p, league, listing, alive, RESEARCH_WAIT_S, currency);
      this.research.set({ done: Math.min(++done, steps), of: steps });
      return r === 'refused' ? null : r;
    };
    const all = rankCandidates(base);
    this.researchMsg.set(null);
    this.research.set({ done: 0, of: steps });
    try {
      // The type in general. A type with more listings than the site counts is narrowed to the ones listed in the
      // last day (every count then uses the same filter); still too many: the modifiers are compared among themselves.
      let listed: ListedOption = '';
      let total: { total: number; capped: boolean } | null = null;
      let totalDiv: { total: number; capped: boolean } | null = null;
      for (const l of ['', '1day'] as ListedOption[]) {
        listed = l;
        // No currency picked by the player may narrow the counts.
        const none = planWithTop({ ...base, filters: { ...base.filters, currency: '', listed: l }, countGroup: undefined }, all, 0);
        total = await count(none);
        totalDiv = total === null ? null : await count(none, 'divine');
        if (total === null || totalDiv === null) return this.researchFail(alive);
        if (!total.capped && !totalDiv.capped) break;
      }
      const relative = !!total?.capped || !!totalDiv?.capped;
      if (relative) listed = '';
      const clean = { ...base, filters: { ...base.filters, currency: '', listed }, countGroup: undefined };
      const shares: Record<string, { n: number; div: number }> = {};
      for (const i of order) {
        if (!alive()) return;
        const only = planWithTop(clean, [i, ...all.filter((x) => x !== i)], 1);
        const n = await count(only);
        const nDiv = n === null ? null : await count(only, 'divine');
        if (n === null || nDiv === null) return this.researchFail(alive);
        // A modifier on more listings than the site counts: its share cannot be told.
        if (!n.capped) shares[filterKey(base.stats[i])] = { n: n.total, div: nDiv.total };
      }
      const weights: Record<string, number> = {};
      if (relative) Object.assign(weights, relativeWeights(shares));
      else
        for (const [k, x] of Object.entries(shares)) {
          const w = valueWeight(total!.total, totalDiv!.total, x.n, x.div);
          if (w !== null) weights[k] = w;
        }
      if (!alive()) return;
      const scope = weightScope(base, it.itemClass);
      saveWeights(scope, weights, planValues(base));
      const learned = loadWeights(scope, planValues(base));
      this.learned.set(!!learned);
      this.compare.set(compareKeys(base, learned));
      const useless = Object.values(weights).filter((w) => w < USELESS_WEIGHT).length;
      this.researchMsg.set({ ok: true, text: this.i18n.t('price.researchDone', { n: Object.keys(weights).length, useless }) + (relative ? ' ' + this.i18n.t('price.researchRelative') : '') });
      this.research.set(null);
      // The search again with the new weights.
      await this.tuneAndSearch(base, it, check);
    } finally {
      if (alive()) this.research.set(null);
    }
  }

  private researchFail(alive: () => boolean): void {
    if (alive()) this.researchMsg.set({ ok: false, text: this.i18n.t('price.researchFail') });
  }

  // Unique: the poe.ninja price of the same name (and base, when the name has several).
  private async loadUniqueRef(plan: PricePlan, itemClass: string, check: number): Promise<void> {
    const type = ninjaUniqueType(CLASS_TO_CATEGORY[canonicalClass(itemClass)] ?? '');
    const u = plan.unique;
    if (!type || !u) return;
    try {
      const r = await bridge.price.ninja(this.svc.league(), type);
      if (check !== this.checkNo || !r.ok || !r.data) return;
      const lines = Object.values(r.data.lines) as { name: string; base?: string; value: number }[];
      const same = lines.filter((l) => l.name.toLowerCase() === u.name.toLowerCase());
      const hit = same.find((l) => !l.base || l.base.toLowerCase() === u.type.toLowerCase()) ?? same[0];
      if (hit && hit.value > 0) this.uniqueRef.set(hit.value);
    } catch {
      // The market price still shows without the reference.
    }
  }

  // Tier counts of the item's class, for choosing the mods that start checked; undefined = turned off.
  private tiersOf: TierCounter | undefined;

  private async loadTiers(item: ParsedItem): Promise<TierCounter | undefined> {
    if (this.cfg.config().price.bestMods === false || item.rarity !== 'Rare') return undefined;
    const index = await classTiers(craftSlug(modifiersPage(item)));
    return (text, tier) => (index ? tierCount(index, text, tier) : null);
  }

  private withDefaults(plan: PricePlan): PricePlan {
    if (!this.cfg.config().price.defaultAll || plan.mode !== 'search' || plan.statsIgnored) return plan;
    return { ...plan, stats: plan.stats.map((s) => (s.kind === 'stat' && !s.hidden && s.tradeId ? { ...s, enabled: true } : s)) };
  }

  // The chosen rune is dropped; the rarity, currency and date the player picked stay.
  rebuild(preset: 'pseudo' | 'base'): void {
    const it = this.item();
    if (!it) return;
    this.augPicked.set('');
    this.auto.set(null);
    const prev = this.plan()?.filters;
    const next = this.withDefaults(buildPlan(this.withCatalyst(it), this.data, this.rangePct(), preset, this.tiersOf));
    const picked = prev && this.rarityPicked() ? { rarity: prev.rarity } : {};
    this.startFilters.set(next.filters);
    this.plan.set(prev ? { ...next, filters: { ...next.filters, ...picked, currency: prev.currency, listed: prev.listed } } : next);
  }

  // Set by the rarity selector, cleared for each new item.
  readonly rarityPicked = signal(false);

  // `force`: a result option changed; it runs at once and the search still running is dropped.
  async search(force = false): Promise<void> {
    const plan = this.plan();
    if (!plan) return;
    // A search is still running: what changed now is not in it, so the "search again" state stays on.
    if (this.svc.busy() && !force) {
      this.dirty.set(true);
      return;
    }
    this.dirty.set(false);
    bridge.price.tip(null, 0);
    await this.svc.run(plan, this.listing(), this.item()?.itemClass ?? '');
  }

  touch(): void {
    this.auto.set(null);
    // A filter changed by hand: the automatic "at least N of the others" group no longer applies.
    this.plan.update((p) => (p ? { ...p, filters: { ...p.filters }, stats: [...p.stats], countGroup: undefined } : p));
    this.dirty.set(true);
  }

  setFilter<K extends keyof ItemFilterState>(key: K, patch: Partial<ItemFilterState[K]> | ItemFilterState[K]): void {
    this.plan.update((p) => {
      if (!p) return p;
      const cur = p.filters[key];
      const next = typeof patch === 'object' && patch !== null && typeof cur === 'object' ? { ...cur, ...patch } : patch;
      return { ...p, filters: { ...p.filters, [key]: next as ItemFilterState[K] } };
    });
    this.dirty.set(true);
  }

  setCurrency(v: string): void {
    this.setFilter('currency', v);
    this.dd.set('');
    void this.search(true);
  }

  setListed(v: ListedOption): void {
    this.setFilter('listed', v);
    this.dd.set('');
    void this.search(true);
  }

  setListing(l: Listing): void {
    this.listing.set(l);
    this.dd.set('');
    void this.search(true);
  }

  // The rows already on screen change at once. Hiding searches again only when it left the list short of rows.
  toggleHideMine(): void {
    const hide = !this.svc.hideMine();
    this.cfg.patch('price', { hideMine: hide });
    if (hide) void this.svc.loadAccount();
    const short = this.svc.hiddenMine() > 0 && this.svc.listings().length < PAGE_SIZE && this.svc.total() > PAGE_SIZE;
    if (hide && short && this.plan()?.mode === 'search' && !this.svc.busy() && !this.dirty()) void this.search(true);
  }

  toggleMinStock(): void {
    this.plan.update((p) => (p?.bulk ? { ...p, bulk: { ...p.bulk, minStock: !p.bulk.minStock } } : p));
    void this.search(true);
  }

  // The site's protection wants a check in the browser before searches work again.
  openCheck(): void {
    bridge.price.openCheck();
  }

  openTrade(): void {
    const url = this.svc.tradeUrl() || this.svc.siteHome();
    if (url) void bridge.files.openExternal(url);
  }

  changeLeague(id: string): void {
    if (id === this.svc.league()) return;
    const searched = this.svc.searched();
    this.svc.pickLeague(id);
    this.catPrices.set(new Map());
    this.augPrices.set(new Map());
    if (this.catOpen() || this.catSel()) void this.loadCatPrices();
    const it = this.item();
    if (it) void this.loadExtraction(it);
    if (this.plan()?.stats.some((s) => s.tag === 'enchant')) void this.svc.loadOils();
    const p = this.plan();
    // An exchange item not searched yet keeps waiting for the Search button; only its reference follows the league.
    if (p?.mode === 'bulk' && !searched) this.svc.loadReference(p);
    else if (p) void this.search();
  }
}
