// Browser test without the app: #/ferramentas?tab=purchases&demo=1 and #/item?demo=1.
import type { Purchase } from '../../../../ipc/models';
import type { ExiladoBridge } from '../../../../ipc/types';

export const DEMO_SALE = `Item Class: Sceptres
Rarity: Unique
Sylvan's Effigy
Stoic Sceptre
--------
Quality: +20% (augmented)
Spirit: 172 (augmented)
--------
Requires: Level 62, 12 Int
--------
Sockets: S S 
--------
Item Level: 84
--------
Grants Skill: Level 19 Discipline
--------
{ Unique Modifier }
72(50-75)% increased Spirit
{ Unique Modifier — Attribute }
+11(6-12) to all Attributes
--------
Corrupted
--------
Note: ~b/o 4 divine`;

const RING = `Item Class: Rings
Rarity: Rare
Dread Turn
Sapphire Ring
--------
Item Level: 82
--------
{ Prefix Modifier "Athlete's" (Tier: 2) — Life }
+98(85-99) to maximum Life
--------
Note: ~price 45 exalted`;

export function demoPurchases(): ExiladoBridge['purchases'] {
  const at = Date.now();
  let list: Purchase[] = /[?&]demo=1/.test(location.hash) ? [{ id: 'a', at, text: DEMO_SALE, amount: 4, currency: 'divine', one: 1 }, { id: 'b', at: at - 9e6, text: RING, amount: 45, currency: 'exalted', one: 0.004 }] : [];
  let tell: (l: Purchase[]) => void = () => {};
  const set = (next: Purchase[]) => (tell((list = next)), true);
  return {
    list: async () => list,
    add: async (p) => {
      const id = String(Date.now());
      set([{ ...p, id, at: Date.now(), one: null }, ...list]);
      return id;
    },
    patch: async (id, values) => set(list.map((p) => (p.id === id ? { ...p, ...values } : p))),
    remove: async (id) => set(list.filter((p) => p.id !== id)),
    onChanged: (cb) => {
      tell = cb;
      return () => {};
    },
  };
}
