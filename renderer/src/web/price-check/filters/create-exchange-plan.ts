// Returns null for items not sold on the exchange market.
import type { PricePlan } from './interfaces';
import type { ParsedItem } from '../../../parser/item-parser';
import type { PriceDataService } from '../trade/price-data.service';

export function createExchangePlan(item: ParsedItem, data: PriceDataService, base: PricePlan): PricePlan | null {
  const found = exchangeItem(item, data);
  if (!found) return null;
  const { stackShown, ...bulk } = found;
  return { ...base, mode: 'bulk', title: bulk.text, subtitle: stackShown ? `x${stackShown}` : '', bulk: { ...bulk, minStock: false } };
}

// Also counts the currency of a map (map-check/map-haul.service.ts).
export function exchangeItem(item: ParsedItem, data: PriceDataService): { id: string; text: string; image: string; group: string; stack: number; stackShown?: string } | null {
  const rarity = item.rarity;
  const prop = (label: string) => item.properties.find((p) => p.label === label)?.value;
  // Like EE2: thousands separators go first ("1,234/5000"; Portuguese writes "1.234").
  const stack = /^(\d+)/.exec((prop('Stack Size') ?? '').replace(/[^\d/]/g, ''))?.[1];

  // Uncut gems: the exchange market has one entry per level ("Uncut Skill Gem (Level 5)").
  // The game writes the level in the name ("Uncut Spirit Gem (Level 18)"); EE2 sends it to the exchange by that name.
  // A Portuguese name the lists do not translate ("Gema de Reforço Bruta (Nível 5)") still has the class and the level.
  const byClass = /^(Uncut (?:Skill|Support|Spirit) Gem)s?$/i.exec(item.itemClass);
  const uncut = /^(Uncut (?:Skill|Support|Spirit) Gem)(?: \(Level (\d+)\))?$/i.exec(item.name || item.base || '') ?? (byClass && [byClass[0], byClass[1], /\((?:Level|Nível) (\d+)\)/.exec(item.name)?.[1]]);
  const uncutLvl = Number(uncut?.[2]) || Number(/(\d+)/.exec(prop('Level') ?? '')?.[1]) || 0;
  if (uncut && uncutLvl) {
    const u = data.currency(`${uncut[1]} (Level ${uncutLvl})`);
    if (u) return { id: u.id, text: u.text, image: u.image, group: u.group, stack: Number(stack) || 1, stackShown: stack };
  }

  const cur = (item.name && data.currency(item.name)) || (item.base && data.currency(item.base)) || undefined;
  const stackable = !!stack || rarity === 'Currency' || /Currency|Fragments|Omens|Essences|Runes|Soul Cores|Uncut|Idols|Abyss|Delirium|Breach|Ritual|Expedition|Verisium|Vaal/i.test(item.itemClass);
  // Lineage gems go to the exchange while the site lists them there; without it, see createGemPlan.
  const lineage = cur?.group === 'LineageSupportGems';
  if (cur && (lineage || (stackable && rarity !== 'Gem' && !/Gems$/.test(item.itemClass)))) {
    return { id: cur.id, text: cur.text, image: cur.image, group: cur.group, stack: Number(stack) || 1, stackShown: stack };
  }
  return null;
}
