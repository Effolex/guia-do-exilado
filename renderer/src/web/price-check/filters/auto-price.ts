import { applyRange } from './adjust-filters';
import type { PricePlan, StatFilter } from './interfaces';

// Automatic search for magic, rare and unique items. The modifiers are ranked by how much they usually set the price
// (or by the weights the player researched on the market), and the trade site is asked how many listings have the best
// ones. It keeps the most modifiers that still bring enough comparable listings ("search the most valuable mods first,
// add one at a time"), then the price comes from comparing each listing with the item (see compareListing).

// Comparable listings wanted before stopping to add modifiers.
export const AUTO_TARGET = 10;
// Searches the tuning may spend (the site allows 5 every 10 s; a sixth waits for the limit; the final search comes from the cache).
export const AUTO_MAX_PROBES = 6;
// The values are loosened by this much before a modifier is dropped.
export const AUTO_RELAX_PCT = 15;
// Categories whose own preset already decides every modifier (all count, or only the top tiers): flasks, charms, relics, tablets, waystones.
const OWN_PRESET = /^(flask\.|sanctum\.|map\.)/;
const CANDIDATE_TAGS = new Set<StatFilter['tag']>(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum']);
const DPS_PROPS = new Set(['dps', 'pdps', 'edps']);

/** Learned weights: how rare each modifier is on the market (log10 of base listings / listings with it). */
export type LearnedWeights = Record<string, number>;

// Every item searched by its listings; the exchange (currency, runes...) has no filters to pick, only the price to suggest.
export function autoEligible(plan: PricePlan): boolean {
  return plan.mode === 'search';
}

// 'unique': the modifiers with a roll range. 'mods': a rare or magic piece, the tuning decides which modifiers count.
// 'preset': everything else (normal items, gems, flasks, relics, tablets, the base preset, twice corrupted): the filters
// the plan checked stay, and the tuning only drops the weakest when they bring too few listings.
type AutoKind = 'unique' | 'mods' | 'preset';
export function autoKind(plan: PricePlan): AutoKind {
  if (plan.unique) return 'unique';
  const tuned = (plan.rarity === 'Rare' || plan.rarity === 'Magic') && !plan.gem && !plan.isWaystone && !plan.statsIgnored && plan.preset !== 'base' && !OWN_PRESET.test(plan.category ?? '');
  return tuned ? 'mods' : 'preset';
}

// Filters the tuning may turn on or off. Rare/magic: the item's own modifiers (not runes, implicits or anything hidden),
// the totals the plan already checks (resistances, life, movement speed) and the checked properties (DPS, defences, spirit).
// Unique: the modifiers with a roll range. They are never dropped, only loosened down to "any roll" (see planWithTop):
// some uniques roll their modifiers from a pool (Morior Invictus), and a search without one of them compares other variants.
export function isCandidate(s: StatFilter, kind: AutoKind): boolean {
  if (s.hidden) return false;
  if (kind === 'unique') return s.kind === 'stat' && !!s.tradeId && s.value !== null && s.option === undefined && !!s.ranged && !s.variant && isUniqueOwnMod(s);
  if (kind === 'preset') return s.enabled && s.kind === 'stat' && !!s.tradeId && s.value !== null && s.option === undefined && s.origin !== 'corrupted';
  if (s.kind === 'prop') return s.enabled && s.value !== null;
  if (s.kind !== 'stat' || !s.tradeId || s.value === null || s.option !== undefined) return false;
  if (s.tag === 'pseudo') return s.enabled;
  return CANDIDATE_TAGS.has(s.tag) && s.origin !== 'corrupted';
}

// A unique's own modifier (not the base implicit, runes, the granted skill or a corruption enhancement).
const UNIQUE_OWN_TAGS = new Set<StatFilter['tag']>(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum']);
function isUniqueOwnMod(s: StatFilter): boolean {
  return !s.hidden && s.kind === 'stat' && !!s.tradeId && UNIQUE_OWN_TAGS.has(s.tag) && s.origin !== 'corrupted';
}

// Higher = sets the price more. Tier 1 is the best tier of a modifier; the roll (0..1) breaks ties inside the tier.
// A researched weight wins over the guess.
export function autoScore(s: StatFilter, unique = false, learned?: LearnedWeights): number {
  const w = learned?.[s.key];
  if (w !== undefined) return 1 + w + 0.2 * (s.roll ?? 0.5);
  if (unique) return 1 + 2 * (s.roll ?? 0.5);
  if (s.kind === 'prop') return s.propKey && DPS_PROPS.has(s.propKey) ? 3 : s.propKey === 'spirit' ? 2.5 : 1.5;
  if (s.tag === 'pseudo') return /movement_speed$/.test(s.tradeId) ? 3 : 2;
  const t = s.tier;
  const base = t == null ? 1 : t <= 1 ? 2.2 : t === 2 ? 1.8 : t === 3 ? 1.2 : t === 4 ? 0.8 : 0.4;
  return base + 0.3 * (s.roll ?? 0.5);
}

// Indexes into plan.stats, best first.
export function rankCandidates(plan: PricePlan, learned?: LearnedWeights): number[] {
  const unique = !!plan.unique;
  const kind = autoKind(plan);
  return plan.stats
    .map((s, i) => ({ i, s }))
    .filter(({ s }) => isCandidate(s, kind))
    .sort((a, b) => autoScore(b.s, unique, learned) - autoScore(a.s, unique, learned) || a.i - b.i)
    .map(({ i }) => i);
}

// The plan with only the first `k` ranked filters checked (and, with `rest`, at least that many of the others in a
// "count" group); filters outside the ranking keep their state.
// Unique: every own modifier stays checked, so only the same variant is compared; the first `k` at the item's value,
// the others at any roll (the worst of the range).
export function planWithTop(plan: PricePlan, order: number[], k: number, rest = 0): PricePlan {
  const on = new Set(order.slice(0, k));
  const ranked = new Set(order);
  if (plan.unique) {
    const stats = plan.stats.map((s, i) => {
      if (on.has(i)) return { ...s, enabled: true };
      if (ranked.has(i)) return { ...s, enabled: true, min: s.lo ?? null, max: null };
      return isUniqueOwnMod(s) && s.option === undefined ? { ...s, enabled: true } : s;
    });
    return { ...plan, stats, countGroup: undefined };
  }
  const others = order.slice(k).filter((i) => plan.stats[i].kind === 'stat');
  const stats = plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s));
  const countGroup = rest > 0 && others.length >= rest ? { min: rest, keys: others.map((i) => plan.stats[i].key) } : undefined;
  return { ...plan, stats, countGroup };
}

/** A filter the listings are compared on: the key is the same in `listingValues` (stat text key, pseudo id or "prop:x"). */
export interface CompareKey {
  key: string;
  value: number;
  weight: number;
}

export interface AutoResult {
  plan: PricePlan;
  used: number;
  of: number;
  total: number;
  probes: number;
  // Values loosened by AUTO_RELAX_PCT.
  relaxed: boolean;
  // "At least N of the others" added.
  rest: number;
  compare: CompareKey[];
}

// Unique: the keys of all its own modifiers. A listing with a modifier outside them is another variant of the unique.
export function variantKeys(plan: PricePlan): string[] | undefined {
  return plan.unique ? plan.stats.filter(isUniqueOwnMod).map((s) => s.key) : undefined;
}

export function compareKeys(plan: PricePlan, learned?: LearnedWeights): CompareKey[] {
  const unique = !!plan.unique;
  return rankCandidates(plan, learned)
    .map((i) => plan.stats[i])
    .filter((s) => s.value !== null && s.value > 0)
    .map((s) => ({ key: s.key, value: s.value!, weight: autoScore(s, unique, learned) }));
}

// `probe` returns the site's listing count for a plan, or null when the search failed (limit, network): tuning stops there.
export async function autoTune(
  plan: PricePlan,
  probe: (p: PricePlan) => Promise<number | null>,
  opts: { target?: number; maxProbes?: number; learned?: LearnedWeights; relaxPct?: number } = {},
): Promise<AutoResult | null> {
  const target = opts.target ?? AUTO_TARGET;
  const maxProbes = opts.maxProbes ?? AUTO_MAX_PROBES;
  const order = rankCandidates(plan, opts.learned);
  const n = order.length;
  if (!n) return null;
  const compare = compareKeys(plan, opts.learned);
  const relaxedPlan = applyRange(plan, opts.relaxPct ?? AUTO_RELAX_PCT);
  let probes = 0;
  let failed = false;
  const ask = async (p: PricePlan): Promise<number | null> => {
    if (failed || probes >= maxProbes) return null;
    probes++;
    const t = await probe(p);
    if (t === null) failed = true;
    return t;
  };
  const done = (p: PricePlan, used: number, total: number, relaxed: boolean, rest = 0): AutoResult => ({ plan: p, used, of: n, total, probes, relaxed, rest, compare });

  // 1. Every modifier at the item's values: an item with few of them is often settled here.
  const exact = await ask(planWithTop(plan, order, n));
  if (exact === null) return null;
  if (exact >= target) return done(planWithTop(plan, order, n), n, exact, false);
  // 2. Every modifier, values loosened: the listing comparison then sorts better and worse rolls.
  const loose = await ask(planWithTop(relaxedPlan, order, n));
  if (loose === null) return done(planWithTop(plan, order, n), n, exact, false);
  if (loose >= target) return done(planWithTop(relaxedPlan, order, n), n, loose, true);
  // 3. Loosened values, the largest k that still reaches the target (more filters never bring more listings).
  const totals = new Map<number, number>([[n, loose]]);
  let best = 0;
  let lo = 1;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const t = await ask(planWithTop(relaxedPlan, order, mid));
    if (t === null) break;
    totals.set(mid, t);
    if (t >= target) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (!best) {
    // Nothing reached the target: the most modifiers that still had a listing, else the most general search tried.
    const tried = [...totals.entries()].sort((a, b) => b[0] - a[0]);
    const withAny = tried.find(([, t]) => t > 0);
    if (!withAny && exact > 0) return done(planWithTop(plan, order, n), n, exact, false);
    best = withAny?.[0] ?? tried[tried.length - 1][0];
    return done(planWithTop(relaxedPlan, order, best), best, totals.get(best) ?? 0, true);
  }
  // 4. Closer comparables: the best k plus "at least half of the others" (rounded up), when that still reaches the target.
  const left = n - best;
  if (left >= 2 && !plan.unique) {
    const rest = Math.ceil(left / 2);
    const withRest = planWithTop(relaxedPlan, order, best, rest);
    if (withRest.countGroup) {
      const t = await ask(withRest);
      if (t !== null && t >= target) return done(withRest, best, t, true, rest);
    }
  }
  return done(planWithTop(relaxedPlan, order, best), best, totals.get(best) ?? 0, true);
}

// ---------- comparing listings with the item ----------

export type Likeness = 'better' | 'similar' | 'worse';
// Weighted value ratio of the listing to the item: within this band it is "similar".
const SIMILAR_LO = 0.92;
const SIMILAR_HI = 1.08;
// A listing's value can count up to this much above the item's (a huge roll on one mod does not hide a missing one).
const RATIO_CAP = 1.5;

/** 1 = same as the item, above = better, below = worse; null without anything to compare. */
export function likenessScore(keys: CompareKey[], values: Record<string, number> | undefined): number | null {
  // Nothing read from the listing (its text did not match the site's list): not comparable, never "worse".
  if (!values || !keys.length || !Object.keys(values).length) return null;
  let sum = 0;
  let wsum = 0;
  for (const k of keys) {
    const v = values[k.key] ?? 0;
    sum += k.weight * Math.min(RATIO_CAP, Math.max(0, v / k.value));
    wsum += k.weight;
  }
  return wsum ? sum / wsum : null;
}

export function likeness(score: number | null): Likeness | null {
  if (score === null) return null;
  return score >= SIMILAR_HI ? 'better' : score < SIMILAR_LO ? 'worse' : 'similar';
}

// ---------- suggested price ----------

export interface PriceRow {
  div: number | null;
  mine?: boolean;
  gone?: boolean;
  // ms since 1970; 0 = unknown.
  indexedAt?: number;
  status?: 'online' | 'afk' | 'offline';
  // Instant buyout: anyone can buy it at once, so a low price is real and never bait.
  instant?: boolean;
  values?: Record<string, number>;
}

export interface PriceSuggestion {
  // Price to list at, in divine.
  price: number;
  low: number;
  mid: number;
  high: number;
  n: number;
  // Listings left out for being far below the others (price fixers or mistakes).
  skipped: number;
  // How the price was found: from similar listings, under the cheapest better one, from the closest worse ones, or only by price.
  basis: 'similar' | 'ceiling' | 'closest' | 'price';
  better: number;
  similar: number;
  worse: number;
  // Other variants of the unique (a modifier the item does not have): not compared.
  other: number;
  // Listings older than STALE_DAYS that were set aside (enough recent ones).
  stale: number;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const DAY = 24 * 60 * 60 * 1000;
// Older listings: their price did not sell, or the seller left. Set aside when there are enough recent ones.
export const STALE_DAYS = 7;
const MIN_RECENT = 3;
// A listing under this share of the next ones is bait; an old one already under this larger share.
const FIXER_SHARE = 0.5;
const FIXER_SHARE_STALE = 0.65;
// The item never sells above a better one: a little under the cheapest better listing.
const UNDER_BETTER = 0.9;
// From worse listings only: the closest ones, raised by how much better the item is, at most this much.
const MAX_PREMIUM = 1.25;
const CLOSEST = 3;

const isPseudoOrProp = (key: string): boolean => key.startsWith('pseudo.') || key.startsWith('prop:');

export function suggestPrice(rows: PriceRow[], keys: CompareKey[] = [], opts: { now?: number; variant?: string[] } = {}): PriceSuggestion | null {
  const now = opts.now ?? Date.now();
  let list = rows.filter((r) => !r.mine && !r.gone && r.div !== null && r.div > 0).sort((a, b) => a.div! - b.div!);
  // Another variant of the unique says nothing about this one.
  const known = opts.variant ? new Set(opts.variant) : null;
  const isOther = (r: PriceRow) => !!known && !!r.values && Object.keys(r.values).some((k) => !isPseudoOrProp(k) && !known.has(k));
  const sameVariant = list.filter((r) => !isOther(r));
  const other = list.length - sameVariant.length;
  list = sameVariant;
  // Offline sellers rarely answer: left out when there are enough sellers online.
  const online = list.filter((r) => r.status !== 'offline');
  if (online.length >= MIN_RECENT) list = online;
  list = list.slice(0, 20);
  if (!list.length) return null;
  const isStale = (r: PriceRow) => !!r.indexedAt && now - r.indexedAt > STALE_DAYS * DAY;
  let start = 0;
  const maxSkip = Math.floor(list.length / 3);
  while (start < maxSkip && !list[start].instant) {
    const next = list.slice(start + 1, start + 6).map((r) => r.div!);
    const share = isStale(list[start]) ? FIXER_SHARE_STALE : FIXER_SHARE;
    if (next.length < 3 || list[start].div! >= median(next) * share) break;
    start++;
  }
  let real = list.slice(start);
  const recent = real.filter((r) => !isStale(r));
  const stale = recent.length >= MIN_RECENT ? real.length - recent.length : 0;
  if (stale) real = recent;
  const divs = real.map((r) => r.div!);
  const firstTen = divs.slice(0, 10);
  const base = { low: divs[0], mid: median(firstTen), high: firstTen[firstTen.length - 1], n: real.length, skipped: start, stale, other };
  const scored = real.map((r) => {
    const score = likenessScore(keys, r.values);
    return { div: r.div!, score, like: likeness(score) };
  });
  const better = scored.filter((r) => r.like === 'better');
  const similar = scored.filter((r) => r.like === 'similar');
  const worse = scored.filter((r) => r.like === 'worse');
  const counts = { better: better.length, similar: similar.length, worse: worse.length };
  if (!keys.length || !scored.some((r) => r.like)) return { ...base, ...counts, price: divs[0], basis: 'price' };
  // Nobody pays more for this item than a better one costs.
  const cap = better.length ? better[0].div * UNDER_BETTER : Infinity;
  // Similar listings: the cheapest one is the market price for this item.
  if (similar.length) return { ...base, ...counts, price: Math.min(similar[0].div, cap), basis: similar[0].div <= cap ? 'similar' : 'ceiling' };
  if (!worse.length) return { ...base, ...counts, price: cap, basis: 'ceiling' };
  // Only worse ones: the cheapest of the closest to the item, raised by how much better the item is (asking prices
  // of worse items are no floor: the dearest of them just did not sell).
  const closest = [...worse].sort((a, b) => b.score! - a.score!).slice(0, CLOSEST);
  const pick = closest.reduce((a, b) => (b.div < a.div ? b : a));
  const premium = Math.min(MAX_PREMIUM, 1 / Math.max(pick.score!, 0.01));
  const price = pick.div * premium;
  return { ...base, ...counts, price: Math.min(price, cap), basis: price <= cap ? 'closest' : 'ceiling' };
}
