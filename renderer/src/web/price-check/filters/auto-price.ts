import { applyRange } from './adjust-filters';
import type { PricePlan, StatFilter } from './interfaces';
import { withRange } from './util';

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

/**
 * Researched weights, by filter key: how much more often listings with the modifier are priced in divine than the
 * item type in general (log2 of that ratio). 0 = makes no difference (useless for the price), 1 = twice as often.
 */
export type LearnedWeights = Record<string, number>;
// A researched weight under this: the modifier does not set the price. It is not required and barely counts in the comparison.
export const USELESS_WEIGHT = 0.4;
// Filters scoring at least this are the item's core: the search never leaves one out by its own choice.
const CORE_SCORE = 1;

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
  // The steps below only know minimums: a modifier where lower is better keeps the state and the maximum of the plan.
  if (s.lowerBetter) return false;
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
  if (w !== undefined) return w < USELESS_WEIGHT ? 0.2 : Math.min(4, 1 + w) + 0.2 * (s.roll ?? 0.5);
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
      if (ranked.has(i)) return { ...s, enabled: true, min: s.lowerBetter ? null : (s.lo ?? null), max: s.lowerBetter ? (s.hi ?? null) : null };
      return isUniqueOwnMod(s) && s.option === undefined ? { ...s, enabled: true } : s;
    });
    return { ...plan, stats, countGroup: undefined };
  }
  const others = order.slice(k).filter((i) => plan.stats[i].kind === 'stat');
  const stats = plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s));
  const countGroup = rest > 0 && others.length >= rest ? { min: rest, keys: others.map((i) => plan.stats[i].key) } : undefined;
  return { ...plan, stats, countGroup };
}

// Comparable listings wanted from a step of the ladder: few, but close to the item, beat many that lack a modifier.
export const LADDER_TARGET = 5;
// "All present, one may be weaker": the lower value every core modifier must still have.
const SOFT_PCT = 40;

// Core modifiers checked (near the item's value), minor ones unchecked, properties checked. `min` = how many of the
// core ones must be near the value ("count" group); `soft` = the others must still be there, at a lower value.
function ladderPlan(plan: PricePlan, core: number[], props: number[], order: number[], min: number | null, soft: boolean): PricePlan {
  const on = new Set([...core, ...props]);
  const ranked = new Set(order);
  const stats = plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s));
  if (min === null) return { ...plan, stats, countGroup: undefined };
  const keys = core.map((i) => plan.stats[i].key);
  const softMin = soft ? Object.fromEntries(core.map((i) => [plan.stats[i].key, withRange(plan.stats[i].value!, SOFT_PCT).min ?? 0])) : undefined;
  return { ...plan, stats, countGroup: { min, keys, soft: softMin } };
}

/** A filter the listings are compared on: the key is the same in `listingValues` (stat text key, pseudo id or "prop:x"). */
export interface CompareKey {
  key: string;
  value: number;
  weight: number;
}

export interface AutoResult {
  plan: PricePlan;
  // 'all': every core modifier near the item's value. 'soft': all present, `used` of them near the value.
  // 'count': at least `used` of them near the value. 'top': only the `used` best ones (uniques: the others at any roll).
  mode: 'all' | 'soft' | 'count' | 'top';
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
    // The comparison reads a bigger number as a better listing.
    .filter((s) => s.value !== null && s.value > 0 && !s.lowerBetter)
    .map((s) => ({ key: s.key, value: s.value!, weight: autoScore(s, unique, learned) }));
}

// `probe` returns the site's listing count for a plan, or null when the search failed (limit, network): tuning stops there.
export async function autoTune(
  plan: PricePlan,
  probe: (p: PricePlan) => Promise<number | null>,
  opts: { target?: number; ladderTarget?: number; maxProbes?: number; learned?: LearnedWeights; relaxPct?: number } = {},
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
  const done = (p: PricePlan, used: number, total: number, relaxed: boolean, rest = 0): AutoResult => ({ plan: p, mode: used === n ? 'all' : 'top', used, of: n, total, probes, relaxed, rest, compare });

  // A rare or magic piece: no core modifier is dropped by guessing. The site is asked for listings that have them all,
  // then all with one weaker, then with one missing... and the first step with enough listings is the comparison.
  if (autoKind(plan) === 'mods') {
    const scoreOf = (i: number) => autoScore(plan.stats[i], false, opts.learned);
    const core = order.filter((i) => plan.stats[i].kind === 'stat' && scoreOf(i) >= CORE_SCORE);
    const props = order.filter((i) => plan.stats[i].kind !== 'stat');
    const c = core.length;
    if (c + props.length > 0) {
      const steps: { min: number | null; soft: boolean }[] = [{ min: null, soft: false }];
      if (c >= 2) steps.push({ min: c - 1, soft: true });
      if (c >= 4) steps.push({ min: c - 2, soft: true });
      if (c >= 2) steps.push({ min: c - 1, soft: false });
      if (c >= 3) steps.push({ min: c - 2, soft: false });
      if (c >= 6) steps.push({ min: Math.ceil(c / 2), soft: false });
      const tried: { plan: PricePlan; total: number; step: (typeof steps)[number] }[] = [];
      for (const step of steps) {
        const p = ladderPlan(relaxedPlan, core, props, order, step.min, step.soft);
        const t = await ask(p);
        if (t === null) break;
        tried.push({ plan: p, total: t, step });
        if (t >= (opts.ladderTarget ?? LADDER_TARGET)) break;
      }
      if (!tried.length) return null;
      // Enough listings: the last step. Otherwise the tightest step that found the most.
      const last = tried[tried.length - 1];
      const pick = last.total >= (opts.ladderTarget ?? LADDER_TARGET) ? last : tried.reduce((a, b) => (b.total > a.total ? b : a));
      const mode = pick.step.min === null ? 'all' : pick.step.soft ? 'soft' : 'count';
      return { plan: pick.plan, mode, used: pick.step.min ?? c, of: c, total: pick.total, probes, relaxed: true, rest: 0, compare };
    }
  }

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
  // How the price was found: from the listings close to the item, from the closest of the distant ones, or only by price.
  basis: 'similar' | 'closest' | 'price';
  // Listings close enough to set the price.
  near: number;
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
// Listings at least this close to the item (weighted values, 1 = the same) set the price.
const NEAR_SCORE = 0.85;
// Price grows faster than the values: a listing 10% weaker is worth about 20% less.
const PRICE_CURVE = 2;
// How far a listing's price is moved up (it is worse than the item) or down (it is better).
const MAX_UP = 1.5;
const MAX_DOWN = 0.6;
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
  const withScore = scored.filter((r) => r.score !== null) as { div: number; score: number }[];
  if (!keys.length || !withScore.length) return { ...base, ...counts, near: 0, price: divs[0], basis: 'price' };
  // What each listing says the item is worth: its price moved by how much better or worse it is than the item.
  // The lowest of them is the price: nobody pays more for the item than for an equivalent listing.
  const worth = (r: { div: number; score: number }) => r.div * Math.min(MAX_UP, Math.max(MAX_DOWN, (1 / Math.max(r.score, 0.01)) ** PRICE_CURVE));
  const near = withScore.filter((r) => r.score >= NEAR_SCORE);
  if (near.length) return { ...base, ...counts, near: near.length, price: Math.min(...near.map(worth)), basis: 'similar' };
  // Nothing close: the cheapest of the closest ones, raised. A guess, shown as low confidence.
  const closest = [...withScore].sort((a, b) => b.score - a.score).slice(0, CLOSEST);
  return { ...base, ...counts, near: 0, price: Math.min(...closest.map(worth)), basis: 'closest' };
}
