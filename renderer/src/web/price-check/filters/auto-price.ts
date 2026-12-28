import { applyRange } from './adjust-filters';
import type { PricePlan, StatFilter } from './interfaces';
import { LOOSE_DEFAULT, SKILL_LEVEL, withRange } from './util';

// Automatic search for magic, rare and unique items. The modifiers are ranked by how much they usually set the price
// (or by the weights the player researched on the market), and the trade site is asked how many listings have the best
// ones. It keeps the most modifiers that still bring enough comparable listings ("search the most valuable mods first,
// add one at a time"), then the price comes from comparing each listing with the item (see compareListing).

// Comparable listings wanted before stopping to add modifiers.
export const AUTO_TARGET = 10;
// Searches the tuning may spend (the site allows 5 every 10 s; a sixth waits for the limit; the final search comes from the cache).
export const AUTO_MAX_PROBES = 6;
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

// The implicit can share its text with an explicit modifier (rarity on a Gold Amulet): apart, each is its own filter.
export const filterKey = (s: Pick<StatFilter, 'key' | 'tag'>): string => (s.tag === 'implicit' ? 'implicit:' + s.key : s.key);
const RARITY = /^#% increased rarity of items found$/;
// Global defences on an amulet: listings with top tiers of both sell for a few exalted (trade, 26/12/2026).
const AMULET_DEFENCE = /^#% increased (armour|evasion rating)$/;
const MINOR_SCORE = 0.5;
// Fillers whatever their tier: a ring with them is not worth more than one with the same main modifiers (trade, 27/12/2026).
const FILLER = /per enemy killed$|light radius|^# to (strength|dexterity|intelligence)$/;
// A whole slot more or less is worth more than any percentage of a belt's other rolls.
const CHARM_SLOTS = /charm slot/;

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
// Unique: the modifiers with a roll range, the base implicit included (charm slots of a belt). Its own ones are never dropped, only loosened down to "any roll" (see planWithTop):
// some uniques roll their modifiers from a pool (Morior Invictus), and a search without one of them compares other variants.
export function isCandidate(s: StatFilter, kind: AutoKind): boolean {
  if (s.hidden) return false;
  if (kind === 'unique') return s.kind === 'stat' && !!s.tradeId && s.value !== null && s.option === undefined && !!s.ranged && !s.variant && (isUniqueOwnMod(s) || isRolledImplicit(s));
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

// The base implicit of a unique: it does not tell the variant apart, but its roll counts like the others.
const isRolledImplicit = (s: StatFilter): boolean => s.tag === 'implicit' && !!s.ranged && s.origin !== 'corrupted';

// Higher = sets the price more. Tier 1 is the best tier of a modifier; the roll (0..1) breaks ties inside the tier.
// A researched weight wins over the guess.
export function autoScore(s: StatFilter, unique = false, learned?: LearnedWeights): number {
  const w = learned?.[filterKey(s)];
  if (w !== undefined) return w < USELESS_WEIGHT ? 0.2 : Math.min(4, 1 + w) + 0.2 * (s.roll ?? 0.5);
  if (unique) return (CHARM_SLOTS.test(s.key) ? 2 : 1) + 2 * (s.roll ?? 0.5);
  if (s.kind === 'prop') return s.propKey && DPS_PROPS.has(s.propKey) ? 3 : s.propKey === 'spirit' ? 2.5 : 1.5;
  if (s.tag === 'pseudo') return /movement_speed$/.test(s.tradeId) ? 3 : 2;
  const t = s.tier;
  const base = t == null ? 1 : t <= 1 ? 2.2 : t === 2 ? 1.8 : t === 3 ? 1.2 : t === 4 ? 0.8 : 0.4;
  const wanted = SKILL_LEVEL.test(s.key) ? 1.2 : RARITY.test(s.key) ? 0.5 : 0;
  return base + wanted + 0.3 * (s.roll ?? 0.5);
}

// The explicit modifier with the same text as this implicit: together they make the total the buyer looks at.
function explicitTwin(plan: PricePlan, s: StatFilter): StatFilter | undefined {
  if (s.tag !== 'implicit' || s.hidden || !s.tradeId || s.value === null || s.option !== undefined || s.lowerBetter) return undefined;
  return plan.stats.find((x) => x !== s && x.key === s.key && x.tag !== 'implicit' && x.tag !== 'pseudo' && isCandidate(x, 'mods'));
}

// autoScore with what only the whole item tells: its type and the implicit that adds to an explicit modifier.
function scoreIn(plan: PricePlan, s: StatFilter, learned?: LearnedWeights): number {
  const score = autoScore(s, !!plan.unique, learned);
  if (plan.unique || learned?.[filterKey(s)] !== undefined) return score;
  if (FILLER.test(s.key) || (plan.category === 'accessory.amulet' && AMULET_DEFENCE.test(s.key))) return Math.min(MINOR_SCORE, score);
  const twin = autoKind(plan) === 'mods' ? explicitTwin(plan, s) : undefined;
  return twin ? Math.max(score, 0.9 * autoScore(twin, false, learned)) : score;
}

// The window checks few filters and may leave a total (resistance, life...) off, back to its separate lines. Buyers compare
// the total, whatever modifiers make it: the automatic search goes back to it.
const MAIN_TOTALS = /^pseudo\.pseudo_(total_(elemental_resistance|chaos_resistance|life)|increased_movement_speed)$/;
export function withTotals(plan: PricePlan): PricePlan {
  if (autoKind(plan) !== 'mods') return plan;
  const off = plan.stats.filter((s) => s.tag === 'pseudo' && !s.enabled && !s.hidden && !!s.sources?.length && MAIN_TOTALS.test(s.tradeId));
  if (!off.length) return plan;
  const inside = new Set(off.flatMap((s) => s.sources!));
  return { ...plan, stats: plan.stats.map((s) => (off.includes(s) ? { ...s, enabled: true } : inside.has(s.tradeId) ? { ...s, enabled: false, hidden: true } : s)) };
}

// Indexes into plan.stats, best first.
export function rankCandidates(plan: PricePlan, learned?: LearnedWeights): number[] {
  const kind = autoKind(plan);
  return plan.stats
    .map((s, i) => ({ i, s }))
    .filter(({ s }) => isCandidate(s, kind) || (kind === 'mods' && !!explicitTwin(plan, s)))
    .sort((a, b) => scoreIn(plan, b.s, learned) - scoreIn(plan, a.s, learned) || a.i - b.i)
    .map(({ i }) => i);
}

// The plan with only the first `k` ranked filters checked (and, with `rest`, at least that many of the others in a
// "count" group); filters outside the ranking keep their state.
// Unique: every own modifier stays checked, so only the same variant is compared; the first `k` at the item's value,
// the others at any roll (the worst of the range). An implicit left out of the first `k` is unchecked: it is not part of the variant.
export function planWithTop(plan: PricePlan, order: number[], k: number, rest = 0): PricePlan {
  const on = new Set(order.slice(0, k));
  const ranked = new Set(order);
  if (plan.unique) {
    const stats = plan.stats.map((s, i) => {
      if (on.has(i)) return { ...s, enabled: true };
      if (ranked.has(i) && isRolledImplicit(s)) return { ...s, enabled: false };
      if (ranked.has(i)) return { ...s, enabled: true, min: s.lowerBetter ? null : (s.lo ?? null), max: s.lowerBetter ? (s.hi ?? null) : null };
      return isUniqueOwnMod(s) && s.option === undefined ? { ...s, enabled: true } : s;
    });
    return { ...plan, stats, countGroup: undefined };
  }
  const others = order.slice(k).filter((i) => plan.stats[i].kind === 'stat');
  const stats = plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s));
  const countGroup = rest > 0 && others.length >= rest ? { min: rest, ids: others.map((i) => plan.stats[i].tradeId) } : undefined;
  return { ...plan, stats, countGroup };
}

// Comparable listings wanted from a step of the ladder: few, but close to the item, beat many that lack a modifier.
export const LADDER_TARGET = 5;
// One or two main modifiers and more listings than this: they say little about the item, so its minor ones are asked for too.
const THIN_CORE = 2;
export const THIN_TOTAL = 100;
// "All present, one may be weaker": how much further below the search margin that one may be.
const SOFT_EXTRA_PCT = 25;

// Core modifiers checked (near the item's value), minor ones unchecked, properties checked. `min` = how many of the
// core ones must be near the value ("count" group); the others must still be there, at a lower value.
function ladderPlan(plan: PricePlan, core: number[], props: number[], order: number[], min: number | null, softPct: number): PricePlan {
  const on = new Set([...core, ...props]);
  const ranked = new Set(order);
  const stats = plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s));
  if (min === null) return { ...plan, stats, countGroup: undefined };
  const softOf = (s: StatFilter): number => (SKILL_LEVEL.test(s.key) ? s.value! : (withRange(s.value!, softPct).min ?? 0));
  const soft = Object.fromEntries(core.map((i) => [plan.stats[i].tradeId, softOf(plan.stats[i])]));
  return { ...plan, stats, countGroup: { min, ids: core.map((i) => plan.stats[i].tradeId), soft } };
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
  // 'top': only the `used` best ones (uniques: the others at any roll).
  mode: 'all' | 'soft' | 'top';
  used: number;
  of: number;
  total: number;
  probes: number;
  // Values loosened by the player's margin.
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
  return rankCandidates(plan, learned)
    .map((i) => plan.stats[i])
    // The comparison reads a bigger number as a better listing.
    .filter((s) => s.value !== null && s.value > 0 && !s.lowerBetter)
    .map((s) => ({ key: filterKey(s), value: s.value!, weight: scoreIn(plan, s, learned) }));
}

// `probe` returns the site's listing count for a plan, null when the search failed (limit, network): tuning stops there;
// 'refused' = too many filters for the site: a later step, with fewer, may still pass.
export async function autoTune(
  plan: PricePlan,
  probe: (p: PricePlan) => Promise<number | null | 'refused'>,
  opts: { target?: number; ladderTarget?: number; maxProbes?: number; learned?: LearnedWeights; relaxPct?: number } = {},
): Promise<AutoResult | null> {
  const target = opts.target ?? AUTO_TARGET;
  const maxProbes = opts.maxProbes ?? AUTO_MAX_PROBES;
  const order = rankCandidates(plan, opts.learned);
  const n = order.length;
  if (!n) return null;
  const compare = compareKeys(plan, opts.learned);
  // The margin is the player's choice (the slider): every step searches with it.
  const relaxPct = opts.relaxPct ?? LOOSE_DEFAULT;
  const loosened = applyRange(plan, relaxPct);
  const relaxedPlan = { ...loosened, stats: loosened.stats.map((s) => (SKILL_LEVEL.test(s.key) && s.value !== null ? { ...s, min: s.value } : s)) };
  let probes = 0;
  let failed = false;
  const ask = async (p: PricePlan): Promise<number | null> => {
    if (failed || probes >= maxProbes) return null;
    probes++;
    const t = await probe(p);
    if (t === 'refused') return null;
    if (t === null) failed = true;
    return t;
  };
  const done = (p: PricePlan, used: number, total: number, rest = 0): AutoResult => ({ plan: p, mode: used === n ? 'all' : 'top', used, of: n, total, probes, relaxed: relaxPct > 0, rest, compare });

  // A rare or magic piece: no core modifier is dropped by guessing. The site is asked for listings that have them all,
  // then all with one weaker, then without the least valuable one... and the first step with enough listings is the
  // comparison. Never "any N of them": the cheapest listings would be the ones missing the modifier that sets the price.
  if (autoKind(plan) === 'mods') {
    const scoreOf = (i: number) => scoreIn(plan, plan.stats[i], opts.learned);
    const core = order.filter((i) => plan.stats[i].kind === 'stat' && scoreOf(i) >= CORE_SCORE);
    const props = order.filter((i) => plan.stats[i].kind !== 'stat');
    const c = core.length;
    if (c + props.length > 0) {
      // `top`: how many of the core ones (best first) are asked for; `soft`: how many of them near the value.
      const steps: { top: number; soft: number | null }[] = [{ top: c, soft: null }];
      if (c >= 2) steps.push({ top: c, soft: c - 1 });
      if (c >= 4) steps.push({ top: c, soft: c - 2 });
      if (c >= 2) steps.push({ top: c - 1, soft: null });
      if (c >= 3) steps.push({ top: c - 2, soft: null });
      if (c >= 6) steps.push({ top: Math.ceil(c / 2), soft: null });
      const tried: { plan: PricePlan; total: number; step: (typeof steps)[number] }[] = [];
      for (const step of steps) {
        const p = ladderPlan(relaxedPlan, core.slice(0, step.top), props, order, step.soft, relaxPct + SOFT_EXTRA_PCT);
        const t = await ask(p);
        if (t === null) {
          if (failed) break;
          continue;
        }
        tried.push({ plan: p, total: t, step });
        if (t >= (opts.ladderTarget ?? LADDER_TARGET)) break;
      }
      if (!tried.length) return null;
      // Enough listings: the last step. Otherwise the tightest step that found the most.
      const last = tried[tried.length - 1];
      const pick = last.total >= (opts.ladderTarget ?? LADDER_TARGET) ? last : tried.reduce((a, b) => (b.total > a.total ? b : a));
      if (pick.step.top === c && pick.step.soft === null && !props.length && c <= THIN_CORE && pick.total > THIN_TOTAL) {
        // Best tier first, fillers included: with so few main ones, three attributes together tell the item apart.
        const own = (i: number) => autoScore(plan.stats[i], false, opts.learned);
        const minor = order.filter((i) => plan.stats[i].kind === 'stat' && !core.includes(i)).sort((a, b) => own(b) - own(a) || a - b);
        let best: { plan: PricePlan; total: number; k: number } | null = null;
        // The most minor ones that still bring enough listings.
        for (let lo = 1, hi = minor.length; lo <= hi; ) {
          const k = Math.ceil((lo + hi) / 2);
          const p = ladderPlan(relaxedPlan, [...core, ...minor.slice(0, k)], props, order, null, 0);
          const t = await ask(p);
          if (t === null && (failed || probes >= maxProbes)) break;
          if (t !== null && t >= target) {
            best = { plan: p, total: t, k };
            lo = k + 1;
          } else hi = k - 1;
        }
        const of = c + minor.length;
        if (best) return { plan: best.plan, mode: best.k === minor.length ? 'all' : 'top', used: c + best.k, of, total: best.total, probes, relaxed: relaxPct > 0, rest: 0, compare };
      }
      const mode = pick.step.soft !== null ? 'soft' : pick.step.top === c ? 'all' : 'top';
      return { plan: pick.plan, mode, used: pick.step.soft ?? pick.step.top, of: c, total: pick.total, probes, relaxed: relaxPct > 0, rest: 0, compare };
    }
  }

  // 1. Every modifier: an item with few of them is often settled here. The listing comparison sorts better and worse rolls.
  const loose = await ask(planWithTop(relaxedPlan, order, n));
  if (loose === null) return null;
  if (loose >= target) return done(planWithTop(relaxedPlan, order, n), n, loose);
  // 2. The largest k that still reaches the target (more filters never bring more listings).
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
    best = withAny?.[0] ?? tried[tried.length - 1][0];
    return done(planWithTop(relaxedPlan, order, best), best, totals.get(best) ?? 0);
  }
  // 3. Closer comparables: the best k plus "at least half of the others" (rounded up), when that still reaches the target.
  const left = n - best;
  if (left >= 2 && !plan.unique) {
    const rest = Math.ceil(left / 2);
    const withRest = planWithTop(relaxedPlan, order, best, rest);
    if (withRest.countGroup) {
      const t = await ask(withRest);
      if (t !== null && t >= target) return done(withRest, best, t, rest);
    }
  }
  return done(planWithTop(relaxedPlan, order, best), best, totals.get(best) ?? 0);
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
// Unique: every copy has the same modifiers, so better rolls in a listing only lower the price a little below it.
const MAX_DOWN_UNIQUE = 0.9;
const CLOSEST = 3;

const isPseudoOrProp = (key: string): boolean => /^(pseudo\.|prop:|implicit:)/.test(key);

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
  const maxDown = known ? MAX_DOWN_UNIQUE : MAX_DOWN;
  const worth = (r: { div: number; score: number }) => r.div * Math.min(MAX_UP, Math.max(maxDown, (1 / Math.max(r.score, 0.01)) ** PRICE_CURVE));
  const near = withScore.filter((r) => r.score >= NEAR_SCORE);
  if (near.length) return { ...base, ...counts, near: near.length, price: Math.min(...near.map(worth)), basis: 'similar' };
  // Nothing close: the cheapest of the closest ones, raised, but never above every listing found. A guess, shown as low confidence.
  const closest = [...withScore].sort((a, b) => b.score - a.score).slice(0, CLOSEST);
  return { ...base, ...counts, near: 0, price: Math.min(divs[divs.length - 1], ...closest.map(worth)), basis: 'closest' };
}
