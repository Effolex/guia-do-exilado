import type { LearnedWeights } from './auto-price';
import type { PricePlan } from './interfaces';

// "Research weights" results, kept on this computer only: per item type (or per unique), how rare each modifier is.
const STORE_KEY = 'price-weights-v1';
// Market rarity changes over a league: older research is ignored.
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

interface Entry {
  w: number;
  at: number;
}
type Store = Record<string, Record<string, Entry>>;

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

export function loadWeights(scope: string, now = Date.now()): LearnedWeights | undefined {
  const s = read()[scope];
  if (!s) return undefined;
  const out: LearnedWeights = {};
  for (const [k, e] of Object.entries(s)) if (e && typeof e.w === 'number' && now - e.at < MAX_AGE_MS) out[k] = e.w;
  return Object.keys(out).length ? out : undefined;
}

export function saveWeights(scope: string, weights: LearnedWeights, now = Date.now()): void {
  try {
    const all = read();
    const cur = all[scope] ?? {};
    for (const [k, w] of Object.entries(weights)) cur[k] = { w, at: now };
    all[scope] = cur;
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    // Full or blocked storage: the research still applies to this check.
  }
}

/** log10 of how many more listings the type has than the ones with the modifier: 0 = every listing has it. */
export function rarityWeight(base: number, withMod: number): number {
  return Math.max(0, Math.round(Math.log10((base + 1) / (withMod + 1)) * 100) / 100);
}
