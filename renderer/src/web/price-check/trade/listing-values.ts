import { filterKey } from '../filters/auto-price';
import type { StatFilter } from '../filters/interfaces';
import { pseudoFilters } from '../filters/pseudo/pseudo-mods';
import { value } from '../filters/util';
import { cleanMarkup, type TradeItem } from './price-tip';
import type { StatContext } from './stat-match';

type Matcher = (text: string, types: string[], ctx?: StatContext) => { key: string; values: number[] } | null;
type TradeMod = NonNullable<TradeItem['explicitMods']>[number];

const modText = (m: TradeMod): string => cleanMarkup(typeof m === 'string' ? m : String(m.description ?? m.text ?? ''));

// The listing's numbers under the same keys the item's filters use: modifier text key (explicit ones summed, like the
// item), pseudo id (totals worked out the same way as for the item) and "prop:x" (DPS, defences, spirit).
export function listingValues(it: TradeItem, match: Matcher, itemClass: string): Record<string, number> {
  const out: Record<string, number> = {};
  const ctx = { itemClass, rarity: it.rarity ?? '', name: it.name ?? '' };
  const stats: StatFilter[] = [];
  const lists: [TradeMod[] | undefined, StatFilter['tag'], string[]][] = [
    [it.implicitMods, 'implicit', ['implicit', 'explicit']],
    [it.fracturedMods, 'fractured', ['fractured', 'explicit']],
    [it.desecratedMods, 'desecrated', ['desecrated', 'explicit']],
    [it.explicitMods, 'explicit', itemClass === 'Relics' ? ['sanctum', 'explicit'] : ['explicit', 'fractured', 'crafted', 'desecrated']],
    [it.craftedMods, 'crafted', ['crafted', 'explicit']],
  ];
  for (const [list, tag, types] of lists) {
    for (const m of list ?? []) {
      const text = modText(m);
      if (!text) continue;
      const hit = match(text, types, ctx);
      const v = hit ? value(hit.values) : null;
      if (!hit || v === null) continue;
      const key = filterKey({ key: hit.key, tag });
      out[key] = (out[key] ?? 0) + v;
      stats.push({ key: hit.key, kind: 'stat', tradeId: '', tag, text, value: v, enabled: false, min: null, max: null });
    }
  }
  for (const p of pseudoFilters(stats, 0)) if (p.value !== null) out[p.key] = p.value;
  const prop = (re: RegExp): number | undefined => {
    const p = it.properties?.find((x) => re.test(cleanMarkup(x.name)));
    const raw = p?.values?.[0]?.[0];
    const n = raw === undefined ? NaN : Number(/-?\d+(\.\d+)?/.exec(cleanMarkup(String(raw)))?.[0]);
    return Number.isFinite(n) ? n : undefined;
  };
  const set = (k: string, v: number | undefined) => {
    if (v !== undefined && v > 0) out['prop:' + k] = v;
  };
  set('ar', prop(/^Armour$/));
  set('ev', prop(/^Evasion( Rating)?$/));
  set('es', prop(/^Energy Shield$/));
  set('spirit', prop(/^Spirit$/));
  set('dps', it.extended?.dps);
  set('pdps', it.extended?.pdps);
  set('edps', it.extended?.edps);
  return out;
}
