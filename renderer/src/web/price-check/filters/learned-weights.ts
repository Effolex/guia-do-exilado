import { filterKey, type LearnedWeights } from './auto-price';
import type { PricePlan } from './interfaces';

// "Research weights" results, kept on this computer only: per item type (or per unique), how much each modifier sets the price.
const STORE_KEY = 'price-weights-v2';
// Market rarity changes over a league: older research is ignored.
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

interface Entry {
  w: number;
  at: number;
  // The item's value when it was researched: the weight of "+80% resistance" says little about "+20%".
  v?: number;
}
type Store = Record<string, Record<string, Entry>>;

// A researched weight applies to values within this share of the researched one.
const VALUE_BAND = 0.3;

/** One scope per unique name, else per trade category. */
export function weightScope(plan: Pick<PricePlan, 'unique' | 'category'>, itemClass: string): string {
  return plan.unique ? 'u:' + plan.unique.name : 'c:' + (plan.category ?? itemClass);
}

function read(): Store {
  try {
    const raw = globalThis.localStorage?.getItem(STORE_KEY);
    const j = raw ? JSON.parse(raw) : {};
    return j && typeof j === 'object' ? (j as Store) : {};
  } catch {
    return {};
  }
}

export function loadWeights(scope: string, values: Record<string, number | null> = {}, now = Date.now()): LearnedWeights | undefined {
  const s = read()[scope];
  if (!s) return undefined;
  const out: LearnedWeights = {};
  for (const [k, e] of Object.entries(s)) {
    if (!e || typeof e.w !== 'number' || now - e.at >= MAX_AGE_MS) continue;
    const v = values[k];
    if (e.v && v != null && Math.abs(v - e.v) > Math.abs(e.v) * VALUE_BAND) continue;
    out[k] = e.w;
  }
  return Object.keys(out).length ? out : undefined;
}

export function saveWeights(scope: string, weights: LearnedWeights, values: Record<string, number | null> = {}, now = Date.now()): void {
  try {
    const all = read();
    const cur = all[scope] ?? {};
    for (const [k, w] of Object.entries(weights)) cur[k] = { w, at: now, v: values[k] ?? undefined };
    all[scope] = cur;
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    // Full or blocked storage: the research still applies to this check.
  }
}

/** The plan's filter values by key, to match researched weights to the item's own values. */
export function planValues(plan: Pick<PricePlan, 'stats'>): Record<string, number | null> {
  return Object.fromEntries(plan.stats.map((s) => [filterKey(s), s.value]));
}

// Fewer listings than this with the modifier: too few to tell, no weight is saved for it.
const MIN_SAMPLE = 20;

/**
 * How much the modifier sets the price: listings with it are priced in divine `lift` times as often as the item type
 * in general; the weight is log2(lift), from -2 to 3. null = not enough listings to tell.
 */
export function valueWeight(base: number, baseDivine: number, withMod: number, withModDivine: number): number | null {
  if (base < MIN_SAMPLE || withMod < MIN_SAMPLE || baseDivine <= 0) return null;
  // One listing added to each side keeps a modifier with no divine listing from being minus infinity.
  const lift = ((withModDivine + 1) / (withMod + 1)) / ((baseDivine + 1) / (base + 1));
  return Math.max(-2, Math.min(3, Math.round(Math.log2(lift) * 100) / 100));
}

/**
 * The item type has more listings than the site counts, so there is no "type in general" to compare with: each
 * modifier's share of divine listings is compared with the middle one of the item's own modifiers (weight 1).
 * A modifier clearly under it (less than two thirds) ends below USELESS_WEIGHT.
 */
export function relativeWeights(shares: Record<string, { n: number; div: number }>): LearnedWeights {
  const rows = Object.entries(shares)
    .filter(([, x]) => x.n >= MIN_SAMPLE)
    .map(([k, x]) => ({ k, share: (x.div + 1) / (x.n + 1) }));
  if (rows.length < 2) return {};
  const sorted = rows.map((r) => r.share).sort((a, b) => a - b);
  const mid = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return Object.fromEntries(rows.map((r) => [r.k, Math.max(-2, Math.min(3, Math.round((1 + Math.log2(r.share / mid)) * 100) / 100))]));
}
