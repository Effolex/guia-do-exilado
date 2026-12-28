import { Injectable, computed, inject, signal } from '@angular/core';
import { TRADE_HOME, tradeSiteUrl, travelSpent } from '../../background/trade-site';
import { bridge } from '../../background/bridge';
import { ConfigService } from '../../background/config.service';
import { I18n } from '../../i18n/i18n';
import { PriceDataService } from './price-data.service';
import { buildExchangeQuery, exchangeMinimum, exchangeSiteUrl } from './pathofexile-bulk';
import { buildSearchQuery, searchSiteUrl, statIds } from './pathofexile-trade';
import { siteErrorKey } from './site-error';
import { type Listing, type PricePlan } from '../filters/interfaces';
import type { BulkRow, ExchangeResult, FetchedItem, ListingRow, NinjaRef } from './price.models';
import { DIV_FROM, PAGE_SIZE, fullDate, groupListings, needMorePages, normalizedPrice, ownRows, sellerStatus, timeAgo, toListingRows } from './listing-rows';
import { ninjaLeagueSlug } from '../../background/ninja-slug';
import { listingValues } from './listing-values';

export type { BulkRow, ListingRow, NinjaRef } from './price.models';

const NINJA_BASE = 'https://poe.ninja/poe2/economy';

type NinjaPage = NonNullable<Extract<Awaited<ReturnType<typeof bridge.price.ninja>>, { ok: true }>['data']>;

// The trade site's group and poe.ninja's page differ for some items (checked 17/12/2026): try them in this order.
const NINJA_TYPES_BY_GROUP: Record<string, string[]> = {
  Expedition: ['Expedition', 'Ritual', 'Runes', 'Idols'],
  Ritual: ['Ritual', 'Fragments', 'SoulCores', 'Idols'],
  Vaal: ['Currency', 'SoulCores'],
  Delirium: ['Delirium', 'Fragments'],
};

function ninjaTypesOf(group: string): string[] {
  return NINJA_TYPES_BY_GROUP[group] ?? [group];
}

// What the last search sent, so the site buttons work even when it failed.
type LastRequest = { mode: 'search'; body: unknown } | { mode: 'bulk'; want: string; listing: Listing; minimum?: number };

// One query per player action.
@Injectable({ providedIn: 'root' })
export class PriceService {
  private cfg = inject(ConfigService);
  private data = inject(PriceDataService);
  private i18n = inject(I18n);

  readonly league = signal('');
  readonly leagues = signal<{ id: string; text: string }[]>([]);
  readonly leaguesError = signal('');
  readonly autoLeague = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly retry = signal(0);
  // 'blocked': the site's protection asked for a check in the browser.
  readonly errorCode = signal('');
  private readonly lastRequest = signal<LastRequest | null>(null);
  // Pay currency picked in the exchange list; '' = the one of the cheapest offer.
  readonly bulkPick = signal('');
  // Everything the site returned; `listings` and `bulk` are what the window shows and compares.
  private readonly allListings = signal<ListingRow[]>([]);
  readonly total = signal(0);
  private readonly allBulk = signal<BulkRow[]>([]);
  // Account signed in on the trade site: used when no account name is set.
  private readonly siteAccount = signal('');
  private readonly myAccounts = computed(() => [this.cfg.config().price.accountName.trim() || this.siteAccount()].filter(Boolean));
  readonly knowsAccount = computed(() => this.myAccounts().length > 0);
  readonly hideMine = computed(() => !!this.cfg.config().price.hideMine);
  readonly listings = computed(() => ownRows(this.allListings(), this.myAccounts(), this.hideMine()));
  readonly bulk = computed(() => ownRows(this.allBulk(), this.myAccounts(), this.hideMine()));
  // Own rows left out of the current results.
  readonly hiddenMine = computed(() => this.allListings().length - this.listings().length + this.allBulk().length - this.bulk().length);
  readonly reference = signal<NinjaRef | null>(null);
  readonly queryId = signal('');
  readonly searched = signal(false);
  // Search too complex for the site: ran again simpler ("any origin" mods as normal, unchecked ones left out).
  readonly simplified = signal(false);
  private values = new Map<string, number>();
  readonly oilValues = signal<Record<string, number>>({});
  private rates: Record<string, number> = {};
  private token = 0;
  private leagueFromSetting = false;
  private leagueChecked = false;
  readonly core = computed(() => this.cfg.config().price.coreCurrency);

  async prepare(): Promise<string | null> {
    // The price reference loads in the background and the search never waits for it (only the Divine value would be missing).
    const [err, lerr] = await Promise.all([this.data.load(), this.resolveLeague()]);
    if (err || lerr) return err || lerr;
    void this.loadCurrency();
    void this.loadAccount();
    return null;
  }

  // In the background: the results are marked again when the answer arrives.
  async loadAccount(): Promise<void> {
    if (this.cfg.config().price.accountName.trim()) return;
    try {
      const r = await bridge.price.authStatus();
      if (r.ok) this.siteAccount.set(r.data.loggedIn ? r.data.account : '');
    } catch {
      // Without the site account only the name in the settings is used.
    }
  }

  private async resolveLeague(): Promise<string | null> {
    const wanted = this.cfg.config().price.league;
    if (this.league() && (!wanted || this.leagueChecked)) return null;
    const r = await bridge.price.leagues();
    if (r.ok) this.leagues.set(r.data.list);
    // The league was changed while the list was loading: starts over with the current choice.
    if (this.cfg.config().price.league !== wanted) return this.resolveLeague();
    if (wanted) {
      this.leagueChecked = true;
      // An ended league goes back to automatic; offline, or a private league "(PL12345)" the public list never shows, keeps the saved one.
      if (!r.ok || !r.data.list.length || /\(PL\d+\)$/.test(wanted) || r.data.list.some((l) => l.id === wanted)) {
        this.league.set(wanted);
        this.autoLeague.set(false);
        return null;
      }
      this.leagueFromSetting = false;
      this.values.clear();
      this.cfg.patch('price', { league: '' });
    }
    if (!r.ok) return r.error;
    this.league.set(r.data.suggested);
    this.autoLeague.set(true);
    return null;
  }

  async loadLeagues(): Promise<void> {
    const r = await bridge.price.leagues();
    if (r.ok) this.leagues.set(r.data.list);
    this.leaguesError.set(r.ok ? '' : r.error);
  }

  pickLeague(id: string): void {
    if (!id || id === this.league()) return;
    this.reset();
    this.league.set(id);
    this.autoLeague.set(false);
    this.leagueFromSetting = true;
    this.values.clear();
    this.rates = {};
    this.oilValues.set({});
    void this.loadCurrency();
    this.cfg.patch('price', { league: id });
  }

  syncLeague(): void {
    const wanted = this.cfg.config().price.league;
    if (wanted && wanted !== this.league()) {
      this.league.set(wanted);
      this.autoLeague.set(false);
      this.values.clear();
      this.rates = {};
    } else if (!wanted && this.leagueFromSetting) {
      this.league.set('');
      this.values.clear();
      this.rates = {};
    }
    this.leagueFromSetting = !!wanted;
  }

  reset(): void {
    this.token++;
    this.busy.set(false);
    this.bulkPick.set('');
    this.travelMsg.set(null);
    this.error.set(null);
    this.retry.set(0);
    this.errorCode.set('');
    this.lastRequest.set(null);
    this.allListings.set([]);
    this.allBulk.set([]);
    this.total.set(0);
    this.reference.set(null);
    this.queryId.set('');
    this.searched.set(false);
  }

  // Units per Divine for the header rate; tagged with the league so a league switch hides the old one.
  readonly divRates = signal<{ league: string; rates: Record<string, number> } | null>(null);

  // The main process answers from memory unless the prices are old.
  private async loadCurrency(): Promise<void> {
    const league = this.league();
    try {
      const r = await bridge.price.ninja(league, 'Currency');
      if (!r.ok || !r.data || league !== this.league()) return;
      this.rates = r.data.rates;
      this.divRates.set({ league, rates: r.data.rates });
      for (const [id, l] of Object.entries(r.data.lines)) this.values.set(id, l.value);
      this.values.set(r.data.primary || 'divine', 1);
      this.refreshDiv();
    } catch {
      // Without poe.ninja the listings still show, only without the value in Divine.
    }
  }

  // For listings already on screen when the prices arrive late.
  private refreshDiv(): void {
    const rows = this.allListings();
    if (rows.some((x) => x.div === null)) this.allListings.set(rows.map((x) => (x.div === null && x.currency ? { ...x, div: this.toDiv(x.currency, x.amount) } : x)));
    const bulk = this.allBulk();
    if (bulk.some((x) => x.div === null)) {
      const done = bulk.map((x) => (x.div === null ? { ...x, div: this.toDiv(x.have, x.rate) } : x));
      this.allBulk.set(done.sort((a, b) => (a.div ?? Infinity) - (b.div ?? Infinity)));
    }
  }

  async loadAugmentPrices(): Promise<Map<string, number>> {
    const lg = this.league();
    const out = new Map<string, number>();
    for (const type of ['Runes', 'SoulCores']) {
      try {
        const r = await bridge.price.ninja(lg, type);
        if (!r.ok || !r.data) continue;
        for (const l of Object.values(r.data.lines)) out.set(l.name.toLowerCase(), l.value);
      } catch {
        // Optional extra: the check goes on without these prices.
      }
    }
    return out;
  }

  async loadCatalystPrices(): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    try {
      const r = await bridge.price.ninja(this.league(), 'Breach');
      if (r.ok && r.data) for (const [id, l] of Object.entries(r.data.lines)) out.set(id, l.value);
    } catch {
      // Optional extra: the catalyst list shows without prices.
    }
    return out;
  }

  async loadOils(): Promise<void> {
    const lg = this.league();
    if (!lg) return;
    try {
      const r = await bridge.price.ninja(lg, 'Delirium');
      if (!r.ok || !r.data || lg !== this.league()) return;
      const out: Record<string, number> = {};
      for (const [id, l] of Object.entries(r.data.lines)) out[id] = l.value;
      this.oilValues.set(out);
    } catch {
      // Optional extra: anoints show without oil prices.
    }
  }

  toDiv(id: string, amount: number): number | null {
    const v = this.values.get(id);
    return v === undefined ? null : v * amount;
  }

  // A value in divine shown in another currency; null while that currency's price is unknown.
  inCurrency(div: number, id: string): number | null {
    if (id === 'divine') return div;
    const one = this.toDiv(id, 1);
    return one && one > 0 ? div / one : null;
  }

  // The value in the main currencies: worth at least 1 divine = divine and chaos; at least 1 chaos = chaos and exalted; less = exalted.
  amounts(div: number): { id: string; n: string; short: 'div' | 'ex' | 'c' }[] {
    this.divRates(); // the currency prices may arrive later
    const chaos = this.inCurrency(div, 'chaos');
    const ids = div >= 1 ? ['divine', 'chaos'] : chaos !== null && chaos >= 1 ? ['chaos', 'exalted'] : ['exalted'];
    return ids
      .map((id) => ({ id, v: this.inCurrency(div, id) }))
      .filter((x): x is { id: string; v: number } => x.v !== null)
      .map((x) => ({ id: x.id, n: this.num(x.v), short: x.id === 'divine' ? 'div' : x.id === 'exalted' ? 'ex' : 'c' }));
  }

  // The same total ready to draw; nothing counted is "0 ex".
  totalIn(div: number): { n: string; unit: 'div' | 'ex' | 'c' }[] {
    const list = div > 0 ? this.amounts(div) : [];
    return list.length ? list.map((a) => ({ n: a.n, unit: a.short })) : [{ n: this.num(div), unit: div > 0 ? 'div' : 'ex' }];
  }

  parts(div: number | null | undefined): { n: string; id: string; text: string } {
    const core = this.core();
    const perDiv = this.rates[core];
    const useDiv = div == null || div >= DIV_FROM || !perDiv;
    const id = useDiv ? 'divine' : core;
    const v = div == null ? 0 : useDiv ? div : div * perDiv;
    return { n: div == null ? '—' : this.num(v), id, text: this.data.currency(id)?.text ?? id };
  }

  currencyText(id: string): string {
    return this.data.currency(id)?.text ?? id;
  }

  image(id: string): string {
    return this.data.currency(id)?.image ?? '';
  }

  format(div: number | null | undefined): string {
    if (div == null) return '—';
    const core = this.core();
    const perDiv = this.rates[core];
    if (div >= DIV_FROM || !perDiv) return `${this.num(div)} div`;
    return `${this.num(div * perDiv)} ${core === 'exalted' ? 'ex' : 'c'}`;
  }

  // Listing price converted like EE2 shows it next to the original: "(12 ex)".
  normalized(row: ListingRow): string {
    const v = normalizedPrice(row, this.core(), this.rates[this.core()]);
    if (!v) return '';
    return `${this.num(v.n)} ${v.id === 'divine' ? 'div' : v.id === 'exalted' ? 'ex' : 'c'}`;
  }

  num(n: number): string {
    const r = n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
    return r.toLocaleString(this.i18n.lang() === 'en' ? 'en-US' : 'pt-BR');
  }

  // The site's own text stays in debug.log (written by the main process).
  private fail(r: { error: string; retry?: number; status?: number; code?: string }): void {
    const key = siteErrorKey(r);
    this.error.set(key ? this.i18n.t(key) : r.error);
    this.retry.set(r.retry ?? 0);
    this.errorCode.set(r.code ?? '');
  }

  // Many listings and few in common currencies: prices are probably fixed in cheap currencies.
  readonly likelyFixed = computed(() => {
    const rows = this.listings();
    if (rows.length <= 15) return false;
    const common = rows.filter((r) => /chaos|exalted|divine/i.test(r.currency) || (/^(aug|regal|transmute)$/i.test(r.currency) && r.amount < 30));
    return common.length < 5;
  });

  // One message per click.
  async whisper(row: ListingRow): Promise<void> {
    if (!row.whisper) return;
    const my = this.token;
    this.travelMsg.set(null);
    const sent = await bridge.price.whisper(row.whisper).catch(() => 'failed' as const);
    if (my === this.token && sent !== 'sent') this.travelMsg.set({ ok: false, text: this.i18n.t('price.whisper.' + sent) });
  }

  readonly travelMsg = signal<{ ok: boolean; text: string } | null>(null);
  readonly travelling = signal(false);

  // One request per click, same as the site's "Travel to Hideout"; an expired token asks for a new search.
  async travel(row: ListingRow): Promise<void> {
    if (!row.hideoutToken || this.travelling()) return;
    this.travelMsg.set(null);
    this.travelling.set(true);
    const my = this.token;
    const token = row.hideoutToken;
    try {
      const r = await bridge.price.travel(token);
      if (my !== this.token) return;
      // A token works once: after the site read it, it never goes back (a wait, login or 429 keeps it).
      if (travelSpent(r)) this.allListings.update((rows) => rows.map((x) => (x.hideoutToken === token ? { ...x, hideoutToken: '' } : x)));
      this.travelMsg.set(r.ok && r.data.success ? { ok: true, text: this.i18n.t('price.travelOk') } : { ok: false, text: this.i18n.t('price.travelFail', { why: r.ok ? '' : r.error }) });
    } finally {
      this.travelling.set(false);
    }
  }

  readonly bulkChips = computed(() => {
    const chips: { id: string; text: string; image: string; count: number }[] = [];
    for (const r of this.bulk()) {
      const c = chips.find((x) => x.id === r.have);
      if (c) c.count++;
      else chips.push({ id: r.have, text: r.haveText, image: r.image, count: 1 });
    }
    return chips;
  });

  readonly bulkHave = computed(() => {
    const chips = this.bulkChips();
    const sel = this.bulkPick();
    return chips.some((c) => c.id === sel) ? sel : (chips[0]?.id ?? '');
  });

  // The trade front page, for when nothing could be searched yet.
  readonly siteHome = computed(() => tradeSiteUrl(TRADE_HOME, this.siteLang()));

  private siteLang(): 'en' | 'pt' {
    return this.cfg.config().ui?.gameNames === 'pt' ? 'pt' : 'en';
  }

  readonly tradeUrl = computed(() => {
    const req = this.lastRequest();
    if (!req) return '';
    let url: string;
    if (req.mode === 'search') url = searchSiteUrl(this.league(), this.queryId(), req.body);
    else {
      // No offers to pick from: pays with the low-price currency (or divine).
      const have = this.bulkHave() || [this.core(), 'divine', 'exalted'].find((h) => h !== req.want)!;
      url = exchangeSiteUrl(this.league(), req.want, have, req.listing, req.minimum);
    }
    return tradeSiteUrl(url, this.siteLang());
  });

  async run(plan: PricePlan, listing: Listing, itemClass = ''): Promise<void> {
    const my = ++this.token;
    this.busy.set(true);
    this.travelMsg.set(null);
    this.error.set(null);
    this.retry.set(0);
    this.errorCode.set('');
    this.lastRequest.set(null);
    this.allListings.set([]);
    this.allBulk.set([]);
    this.total.set(0);
    this.reference.set(null);
    this.queryId.set('');
    this.simplified.set(false);
    try {
      if (plan.mode === 'bulk' && plan.bulk) await this.runBulk(plan, listing, my);
      else if (plan.mode === 'search') await this.runSearch(plan, listing, my, itemClass);
      if (my === this.token) this.searched.set(true);
    } catch {
      // A malformed answer must end in a message, not in a search that never finishes.
      if (my === this.token) this.fail({ error: this.i18n.t('price.unexpected') });
    } finally {
      if (my === this.token) this.busy.set(false);
    }
  }

  private async runSearch(plan: PricePlan, listing: Listing, my: number, itemClass: string): Promise<void> {
    const league = this.league();
    let body = buildSearchQuery(plan, listing);
    this.lastRequest.set({ mode: 'search', body });
    let s = await bridge.price.search(league, body);
    // The site refuses searches with many filters (each "special OR normal" group counts as 2): tries again without those groups.
    if (!s.ok && /too complex/i.test(s.error) && !plan.countGroup?.soft && plan.stats.some((x) => (x.enabled && x.kind === 'stat' && statIds(x).length > 1) || (!x.enabled && x.kind === 'stat'))) {
      body = buildSearchQuery(plan, listing, undefined, true);
      s = await bridge.price.search(league, body);
      if (my !== this.token) return;
      this.lastRequest.set({ mode: 'search', body });
      if (s.ok) this.simplified.set(true);
    }
    if (my !== this.token) return;
    if (!s.ok) return this.fail(s);
    this.total.set(s.data.total);
    this.queryId.set(s.data.id);
    const ids = s.data.result;
    const toRows = (data: unknown) => toListingRows(data as FetchedItem[], {
      accountName: this.cfg.config().price.accountName,
      league: this.league(),
      lang: this.i18n.lang(),
      currency: (id) => this.data.currency(id),
      toDiv: (id, amount) => this.toDiv(id, amount),
      values: (item) => {
        try {
          return listingValues(item, (text, types, ctx) => this.data.matchStat(text, types, ctx), itemClass);
        } catch {
          return undefined;
        }
      },
    });
    // The first two pages go together; the list shows as soon as the first arrives.
    const pages = [ids.slice(0, PAGE_SIZE), ids.slice(PAGE_SIZE, 2 * PAGE_SIZE)].filter((p) => p.length);
    const done: ListingRow[][] = [];
    let firstOk = true;
    await Promise.all(
      pages.map(async (page, i) => {
        const f = await bridge.price.fetch(page, s.data.id);
        if (my !== this.token) return;
        if (!f.ok) {
          if (i === 0) {
            firstOk = false;
            this.fail(f);
          }
          return;
        }
        done[i] = toRows(f.data);
        // Only the pages that arrived in order from the first one: page 2 alone would pass for the cheapest listings.
        const ready: ListingRow[] = [];
        for (let k = 0; k < pages.length && done[k]; k++) ready.push(...done[k]);
        if (ready.length) this.showListings(ready);
      }),
    );
    if (my !== this.token || !firstOk || pages.some((_, i) => !done[i])) return;
    // Then one page at a time while one seller fills the list; a page that fails just ends it.
    let raw = done.flat();
    let fetched = pages.length * PAGE_SIZE;
    while (needMorePages(ownRows(groupListings(raw), this.myAccounts(), this.hideMine()), fetched, ids.length)) {
      let f: Awaited<ReturnType<typeof bridge.price.fetch>>;
      try {
        f = await bridge.price.fetch(ids.slice(fetched, fetched + PAGE_SIZE), s.data.id);
      } catch {
        return;
      }
      if (my !== this.token || !f.ok) return;
      raw = [...raw, ...toRows(f.data)];
      fetched += PAGE_SIZE;
      this.showListings(raw);
    }
  }

  // Rows fetched before the currency prices arrived get their value now.
  private showListings(raw: ListingRow[]): void {
    this.allListings.set(groupListings(raw).map((x) => (x.div === null && x.currency ? { ...x, div: this.toDiv(x.currency, x.amount) } : x)));
  }

  private async runBulk(plan: PricePlan, listing: Listing, my: number): Promise<void> {
    const league = this.league();
    const item = plan.bulk!;
    // Like EE2: always divine, exalted and chaos (minus the one being priced), whatever the low-price currency is.
    const have = ['divine', 'exalted', 'chaos'].filter((h) => h !== item.id);
    const minimum = exchangeMinimum(item);
    this.lastRequest.set({ mode: 'bulk', want: item.id, listing, minimum });
    void this.loadNinja(plan, my);
    const r = await bridge.price.exchange(league, buildExchangeQuery(item.id, have, listing, minimum));
    if (my !== this.token) return;
    if (!r.ok) return this.fail(r);
    this.total.set(r.data.total);
    this.queryId.set(r.data.id);
    const rows: BulkRow[] = [];
    for (const raw of r.data.result as ExchangeResult[]) {
      // Like EE2: a listing with several offers may price another pair.
      if (raw.listing.offers?.length !== 1) continue;
      const offer = raw.listing.offers[0];
      if (!offer.item.amount) continue;
      const cur = this.data.currency(offer.exchange.currency);
      const rate = offer.exchange.amount / offer.item.amount;
      rows.push({
        have: offer.exchange.currency,
        haveText: cur?.text ?? offer.exchange.currency,
        image: cur?.image ?? '',
        rate,
        lot: offer.item.amount,
        lotPay: offer.exchange.amount,
        stock: offer.item.stock,
        ago: timeAgo(raw.listing.indexed, this.i18n.lang()),
        agoFull: fullDate(raw.listing.indexed, this.i18n.lang()),
        status: sellerStatus(raw.listing.account),
        account: raw.listing.account.name,
        ign: raw.listing.account.lastCharacterName ?? '',
        mine: false, // marked in `bulk`
        div: this.toDiv(offer.exchange.currency, rate),
      });
    }
    rows.sort((a, b) => (a.div ?? Infinity) - (b.div ?? Infinity));
    this.allBulk.set(rows.slice(0, 60));
  }

  // The poe.ninja reference alone, without asking the trade site for offers.
  loadReference(plan: PricePlan): void {
    if (plan.bulk) void this.loadNinja(plan, this.token);
  }

  private async loadNinja(plan: PricePlan, my: number): Promise<void> {
    try {
      await this.loadNinjaReference(plan, my);
    } catch {
      // Without poe.ninja the bulk listings still show, only without the reference card.
    }
  }

  // poe.ninja kept old ids for some items (Sanguar Oil is `crimson-silver` there, `sanguar-oil` on the trade site): the name decides then.
  private async ninjaPageOf(item: { id: string; group: string; text: string }): Promise<{ group: string; id: string; data: NinjaPage } | null> {
    const groups = ninjaTypesOf(item.group);
    const pages = await Promise.all(groups.map((g) => bridge.price.ninja(this.league(), g)));
    for (const [i, r] of pages.entries()) if (r.ok && r.data?.lines[item.id]) return { group: groups[i], id: item.id, data: r.data };
    const name = item.text.toLowerCase();
    for (const [i, r] of pages.entries()) {
      const id = r.ok && r.data && Object.entries(r.data.lines).find(([, l]) => l.name.toLowerCase() === name)?.[0];
      if (id) return { group: groups[i], id, data: r.data! };
    }
    return null;
  }

  // One unit of an exchange item in divine, without asking the trade site; null when poe.ninja has no price.
  async unitPrice(item: { id: string; group: string; text: string }): Promise<number | null> {
    try {
      const found = await this.ninjaPageOf(item);
      const value = found?.data.lines[found.id].value;
      return value && value > 0 ? value : null;
    } catch {
      return null;
    }
  }

  private async loadNinjaReference(plan: PricePlan, my: number): Promise<void> {
    const item = plan.bulk!;
    const found = await this.ninjaPageOf(item);
    if (my !== this.token || !found) return;
    const r = found;
    const line = r.data.lines[r.id];
    // Only the Currency page has a known address; for the other types the button has no link.
    const url = found.group === 'Currency' ? `${NINJA_BASE}/${ninjaLeagueSlug(this.league())}/currency/${line.detailsId}` : '';
    const sorted = Object.entries(r.data.lines)
      .filter(([, l]) => l.value > 0)
      .sort((a, b) => a[1].value - b[1].value);
    const at = sorted.findIndex(([id]) => id === r.id);
    const near = at < 0 ? [] : [...sorted.slice(Math.max(0, at - 2), at), ...sorted.slice(at + 1, at + 3)];
    const related = near.map(([, l]) => ({ name: l.name, div: l.value, change: l.change, image: l.image ? (l.image.startsWith('http') ? l.image : 'https://web.poecdn.com' + l.image) : '' }));
    this.reference.set({ name: line.name, div: line.value, change: line.change, volume: line.volume, url, spark: line.spark ?? [], related });
  }
}
