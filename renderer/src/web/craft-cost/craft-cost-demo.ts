// Sample for the browser only (#/stash-prices?demo=1&craft=open).
import { iconKey } from '../background/icons.service';
import type { CraftCostView } from '../background/models';

export function demoCraftView(phase: string): CraftCostView {
  const row = (id: string, name: string, had: number, now: number | null) => ({ id, key: iconKey(name), name, image: '', had, paid: 0, now, spent: now === null ? null : had - now });
  const base: CraftCostView = { phase: 'idle', before: null, after: null, rows: [], pending: 0, total: [], note: '', canUndo: false, buying: false, paying: [], other: '' };
  if (phase === 'idle') return base;
  const open = phase === 'open' || phase === 'pay' || phase === 'buy';
  const done = phase === 'done';
  return {
    ...base,
    phase: open ? 'open' : done ? 'done' : 'end',
    before: { name: 'Sapphire Ring', rarity: 'normal' },
    after: open ? null : { name: 'Dread Turn', rarity: 'rare' },
    rows: [
      row('transmute', 'Orb of Transmutation', 120, open ? null : 119),
      row('greater-regal-orb', 'Greater Regal Orb', 6, open ? null : 5),
      row('exalted', 'Exalted Orb', 340, open ? null : 311),
      row('omen', 'Omen of Sinistral Exaltation', 1, done ? 0 : null),
    ],
    pending: open ? 4 : done ? 0 : 1,
    total: open ? [{ n: '0', unit: 'ex' }] : [{ n: '1,4', unit: 'div' }, { n: '56', unit: 'c' }],
    canUndo: true,
    buying: phase === 'buy',
    paying: phase === 'pay' ? ['transmute', 'greater-regal-orb', 'exalted'] : [],
    other: phase === 'other' ? 'Gale Knuckle' : '',
  };
}
