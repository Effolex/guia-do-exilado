export interface ItemArtMaps {
  uniques: Record<string, string>;
  bases: Record<string, string>;
}

export interface ArtItem {
  name: string;
  base: string;
  rarity?: string;
  icon?: string;
  category?: string;
}

// A base whose art stands for the whole item class, for an item the source names only by class (Maxroll rares).
const CLASS_ART: Record<string, string> = {
  'weapon.onemace': 'marauding mace',
  'weapon.twomace': 'aberrant sledge',
  'weapon.onesword': 'broadsword',
  'weapon.twosword': 'broad greatsword',
  'weapon.spear': 'ironhead spear',
  'weapon.sceptre': 'shrine sceptre',
  'weapon.wand': 'acrid wand',
  'weapon.flail': 'abyssal flail',
  'weapon.bow': 'composite bow',
  'weapon.crossbow': 'alloy crossbow',
  'weapon.staff': 'ashen staff',
  'weapon.warstaff': 'aegis quarterstaff',
  'weapon.dagger': 'obsidian dagger',
  'weapon.claw': 'crude claw',
  'weapon.talisman': 'ashbark talisman',
  'armour.helmet': 'closed helm',
  'armour.chest': 'champion cuirass',
  'armour.gloves': 'embroidered gloves',
  'armour.boots': 'cavalry boots',
  'armour.shield': 'defiant tower shield',
  'armour.buckler': 'ancient buckler',
  'armour.focus': 'crystal focus',
  'armour.quiver': 'broadhead quiver',
  'accessory.belt': 'heavy belt',
  'accessory.ring': 'iron ring',
  'accessory.amulet': 'amber amulet',
};

// A magic item's base carries its affixes ("Concentrated Ultimate Life Flask of the Abundant"): drop the suffix, then prefix words.
function baseArt(base: string, bases: Record<string, string>): string {
  const full = base.toLowerCase().trim();
  if (bases[full]) return bases[full];
  const words = full.replace(/\s+of\s+.*$/, '').split(/\s+/);
  for (let i = 0; i < words.length; i++) {
    const hit = bases[words.slice(i).join(' ')];
    if (hit) return hit;
  }
  return '';
}

// Source art first, then the unique's own picture, then the base, then any base of the item's class.
export function itemArt(item: ArtItem, maps: ItemArtMaps, uniqueBase = ''): string {
  if (item.icon) return item.icon;
  const name = item.name.toLowerCase();
  const unique = !item.rarity || item.rarity.toLowerCase() === 'unique' ? maps.uniques[name] : undefined;
  return unique ?? maps.bases[name] ?? (baseArt(item.base, maps.bases) || maps.bases[uniqueBase.toLowerCase()] || maps.bases[CLASS_ART[item.category ?? ''] ?? ''] || '');
}
