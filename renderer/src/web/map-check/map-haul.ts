// Currency counted for one map. Pure (scripts/test-map-haul.mjs).

// One counted stack.
export interface HaulStack {
  id: string;
  group: string;
  // English name, as the trade site writes it.
  text: string;
  n: number;
  // Divine per unit when it was counted: the total of a finished map never changes. null = no price.
  one: number | null;
}

export interface MapHaul {
  areaId: string;
  seed: string | null;
  stacks: HaulStack[];
}

type Instance = Pick<MapHaul, 'areaId' | 'seed'>;

export const sameMap = (a: Instance, b: Instance): boolean => a.areaId === b.areaId && a.seed === b.seed;

// Town and hideout keep the map just left; another map starts from zero.
export function haulFor(h: MapHaul | null, map: Instance | null): MapHaul | null {
  if (!map || (h && sameMap(h, map))) return h;
  return { areaId: map.areaId, seed: map.seed, stacks: [] };
}

export const addStack = (h: MapHaul, s: HaulStack): MapHaul => ({ ...h, stacks: [...h.stacks, s] });
export const undoStack = (h: MapHaul): MapHaul => ({ ...h, stacks: h.stacks.slice(0, -1) });

// In divine; `unpriced` = stacks left out of the total.
export function haulTotal(h: MapHaul): { div: number; unpriced: number } {
  let div = 0;
  let unpriced = 0;
  for (const s of h.stacks) {
    if (s.one === null) unpriced++;
    else div += s.one * s.n;
  }
  return { div, unpriced };
}

// Null until there is something to divide.
export function haulPerHour(h: { div: number; secs: number; since: number | null }, now: number): number | null {
  const secs = h.secs + (h.since === null ? 0 : Math.max(0, now - h.since) / 1000);
  return h.div > 0 && secs > 0 ? h.div / (secs / 3600) : null;
}

// Saved by an older version or damaged: only what is whole comes back.
export function readHaul(raw: string | null): MapHaul | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<MapHaul> | null;
    if (!v || typeof v.areaId !== 'string' || !Array.isArray(v.stacks)) return null;
    const stacks = v.stacks.filter((s) => !!s && typeof s.id === 'string' && typeof s.group === 'string' && typeof s.text === 'string' && Number.isFinite(s.n) && s.n > 0).map((s) => ({ ...s, one: typeof s.one === 'number' && s.one > 0 ? s.one : null }));
    return { areaId: v.areaId, seed: typeof v.seed === 'string' ? v.seed : null, stacks };
  } catch {
    return null;
  }
}
