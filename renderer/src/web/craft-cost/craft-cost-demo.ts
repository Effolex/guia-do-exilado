// Sample for the browser only (#/stash-prices?demo=1&craft=open).
import { iconKey } from '../background/icons.service';
import type { CraftCostView } from '../background/models';

const DEMO_SHELF: [string, number][] = [
  ['Orb of Transmutation', 68], ['Greater Orb of Transmutation', 127], ['Perfect Orb of Transmutation', 16], ['Orb of Augmentation', 0], ['Greater Orb of Augmentation', 159], ['Perfect Orb of Augmentation', 35],
  ['Regal Orb', 59], ['Greater Regal Orb', 34], ['Perfect Regal Orb', 9], ['Exalted Orb', 75], ['Greater Exalted Orb', 57], ['Perfect Exalted Orb', 14], ['Chaos Orb', 783], ['Greater Chaos Orb', 18],
  ['Perfect Chaos Orb', 8], ['Orb of Alchemy', 145], ['Vaal Orb', 62], ['Orb of Annulment', 20], ['Orb of Chance', 24], ['Fracturing Orb', 0], ['Divine Orb', 211], ['Mirror of Kalandra', 0], ["Hinekora's Lock", 0],
  ["Lesser Jeweller's Orb", 33], ["Greater Jeweller's Orb", 2], ["Perfect Jeweller's Orb", 1], ["Artificer's Orb", 56], ["Arcanist's Etcher", 45], ["Armourer's Scrap", 176], ["Blacksmith's Whetstone", 18],
  ["Glassblower's Bauble", 13], ["Gemcutter's Prism", 88], ['Scroll of Wisdom', 63],
];

export function demoCraftView(phase: string): CraftCostView {
  const row = (id: string, name: string, had: number, now: number | null) => ({ id, key: iconKey(name), name, image: '', had, bought: 0, paid: 0, now, spent: now === null ? null : had - now, wait: false });
  const base: CraftCostView = { phase: 'idle', before: null, after: null, rows: [], pending: 0, total: [], note: '', undo: '', buying: false, paying: [], purchase: null, finishing: false, mini: false, noStash: false, other: '', readKey: 'F10', read: false, shelf: [], tabs: 0, tabsLeft: 0 };
  if (phase === 'idle') return base;
  const read = phase === 'read';
  const open = read || phase === 'open' || phase === 'mini' || ['nostash', 'undone', 'pay', 'buy', 'finishing'].includes(phase);
  const done = phase === 'done';
  return {
    ...base,
    note: phase === 'undone' ? 'Desfeito: Orb of Transmutation: sobraram 118' : '',
    phase: open ? 'open' : done ? 'done' : 'end',
    before: { name: 'Sapphire Ring', rarity: 'normal' },
    after: open ? null : { name: 'Dread Turn', rarity: 'rare' },
    mini: phase === 'mini',
    noStash: phase === 'nostash',
    finishing: phase === 'finishing',
    rows: read ? [row('Exalted Orb', 'Exalted Orb', 75, 70), row('Regal Orb', 'Regal Orb', 59, 58)] : [
      row('transmute', 'Orb of Transmutation', 120, open ? null : 119),
      row('greater-regal-orb', 'Greater Regal Orb', 6, open ? null : 5),
      row('exalted', 'Exalted Orb', 340, phase === 'open' || phase === 'mini' ? 325 : open ? null : 311),
      { ...row('omen', 'Omen of Sinistral Exaltation', phase === 'pay' ? 4 : 1, done ? 0 : null), bought: phase === 'pay' ? 3 : 0, wait: !open && !done },
    ],
    pending: open ? 4 : done ? 0 : 1,
    total: open ? [{ n: phase === 'open' || phase === 'mini' ? '15' : '0', unit: 'ex' }] : [{ n: '1,4', unit: 'div' }, { n: '56', unit: 'c' }],
    read,
    tabs: read ? 2 : 0,
    shelf: read ? DEMO_SHELF.map(([name, n]) => ({ id: name, key: iconKey(name), name, image: '', n })) : [],
    undo: 'Exalted Orb: sobraram 325',
    buying: phase === 'buy',
    paying: phase === 'pay' ? ['transmute', 'greater-regal-orb', 'exalted'] : [],
    purchase: phase === 'pay' ? { id: 'omen', n: 3 } : null,
    other: phase === 'other' ? 'Gale Knuckle' : '',
  };
}
