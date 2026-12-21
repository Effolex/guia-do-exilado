import type { PricePlan, StatFilter } from './interfaces';

// Automatic search for magic and rare items: the modifiers are ranked by how much they usually set the price, and the
// trade site is asked how many listings have the best ones at the item's values. It keeps the most modifiers that still
// bring enough comparable listings (the "search the most valuable mods first, add one at a time" method, done by binary search).

// Comparable listings wanted before stopping to add modifiers.
export const AUTO_TARGET = 10;
// Searches the tuning may spend (the site allows 5 searches every 10 s; the final search comes from the cache).
export const AUTO_MAX_PROBES = 4;
// Classes whose own preset already decides every modifier (all count, or only the top tiers).
const OWN_PRESET = /Flasks$|^Charms$|^Relics$|^Tablets$|^Coins?$/;
const CANDIDATE_TAGS = new Set<StatFilter['tag']>(['explicit', 'fractured', 'desecrated', 'crafted', 'sanctum']);
const DPS_PROPS = new Set(['dps', 'pdps', 'edps']);

export function autoEligible(plan: PricePlan, itemClass: string): boolean {
  return plan.mode === 'search' && !plan.unique && !plan.gem && !plan.isWaystone && !plan.statsIgnored && plan.preset !== 'base' && (plan.rarity === 'Rare' || plan.rarity === 'Magic') && !OWN_PRESET.test(itemClass);
}

// Filters the tuning may turn on or off: the item's own modifiers (not runes, implicits or anything hidden), the totals
// the plan already checks (resistances, life, movement speed) and the checked properties (DPS, defences, spirit).
function isCandidate(s: StatFilter): boolean {
  if (s.hidden) return false;
  if (s.kind === 'prop') return s.enabled && s.value !== null;
  if (s.kind !== 'stat' || !s.tradeId || s.value === null || s.option !== undefined) return false;
  if (s.tag === 'pseudo') return s.enabled;
  return CANDIDATE_TAGS.has(s.tag) && s.origin !== 'corrupted';
}

// Higher = sets the price more. Tier 1 is the best tier of a modifier; the roll (0..1) breaks ties inside the tier.
export function autoScore(s: StatFilter): number {
  if (s.kind === 'prop') return s.propKey && DPS_PROPS.has(s.propKey) ? 3 : s.propKey === 'spirit' ? 2.5 : 1.5;
  if (s.tag === 'pseudo') return /movement_speed$/.test(s.tradeId) ? 3 : 2;
  const t = s.tier;
  const base = t == null ? 1 : t <= 1 ? 2.2 : t === 2 ? 1.8 : t === 3 ? 1.2 : t === 4 ? 0.8 : 0.4;
  return base + 0.3 * (s.roll ?? 0.5);
}

// Indexes into plan.stats, best first.
export function rankCandidates(plan: PricePlan): number[] {
  return plan.stats
    .map((s, i) => ({ i, s }))
    .filter(({ s }) => isCandidate(s))
    .sort((a, b) => autoScore(b.s) - autoScore(a.s) || a.i - b.i)
    .map(({ i }) => i);
}

// The plan with only the first `k` ranked filters checked; filters outside the ranking keep their state.
export function planWithTop(plan: PricePlan, order: number[], k: number): PricePlan {
  const on = new Set(order.slice(0, k));
  const ranked = new Set(order);
  return { ...plan, stats: plan.stats.map((s, i) => (ranked.has(i) ? { ...s, enabled: on.has(i) } : s)) };
}

export interface AutoResult {
  plan: PricePlan;
  used: number;
  of: number;
  total: number;
  probes: number;
}

// `probe` returns the site's listing count for a plan, or null when the search failed (limit, network): tuning stops there.
export async function autoTune(plan: PricePlan, probe: (p: PricePlan) => Promise<number | null>, target = AUTO_TARGET, maxProbes = AUTO_MAX_PROBES): Promise<AutoResult | null> {
  const order = rankCandidates(plan);
  const n = order.length;
  if (!n) return null;
  const totals = new Map<number, number>();
  let probes = 0;
  let failed = false;
  const tryK = async (k: number): Promise<number | null> => {
    const known = totals.get(k);
    if (known !== undefined) return known;
    if (failed || probes >= maxProbes) return null;
    probes++;
    const t = await probe(planWithTop(plan, order, k));
    if (t === null) {
      failed = true;
      return null;
    }
    totals.set(k, t);
    return t;
  };
  // Every modifier first: an item with few of them is often settled in one search.
  const all = await tryK(n);
  if (all === null) return null;
  let best = all >= target ? n : 0;
  if (!best) {
    // More checked filters never bring more listings, so the largest k that still reaches the target is found by halving.
    let lo = 1;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const t = await tryK(mid);
      if (t === null) break;
      if (t >= target) {
        best = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
  }
  if (!best) {
    // Nothing reached the target: the most modifiers that still had a listing, else the most general search tried.
    const tried = [...totals.entries()].sort((a, b) => b[0] - a[0]);
    best = tried.find(([, t]) => t > 0)?.[0] ?? tried[tried.length - 1][0];
  }
  return { plan: planWithTop(plan, order, best), used: best, of: n, total: totals.get(best) ?? 0, probes };
}

export interface PriceSuggestion {
  // Price to list at, in divine: the cheapest listing that does not look like a price fixer.
  price: number;
  low: number;
  mid: number;
  high: number;
  n: number;
  // Listings left out for being far below the others.
  skipped: number;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// A listing under half of the next ones is taken as bait (a price fixer or a mistake) and skipped, at most a third of them.
const FIXER_SHARE = 0.5;

export function suggestPrice(rows: { div: number | null; mine?: boolean; gone?: boolean }[]): PriceSuggestion | null {
  const divs = rows
    .filter((r) => !r.mine && !r.gone && r.div !== null && r.div > 0)
    .map((r) => r.div!)
    .sort((a, b) => a - b)
    .slice(0, 20);
  if (!divs.length) return null;
  let start = 0;
  const maxSkip = Math.floor(divs.length / 3);
  while (start < maxSkip) {
    const next = divs.slice(start + 1, start + 6);
    if (next.length < 3 || divs[start] >= median(next) * FIXER_SHARE) break;
    start++;
  }
  const real = divs.slice(start);
  const firstTen = real.slice(0, 10);
  return { price: real[0], low: real[0], mid: median(firstTen), high: firstTen[firstTen.length - 1], n: real.length, skipped: start };
}
