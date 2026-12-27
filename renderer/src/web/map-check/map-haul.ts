// Currency counted for one map, or split between it and the ones before it that were not counted. Pure (scripts/test-map-haul.mjs).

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

interface Instance {
  areaId: string;
  seed: string | null;
}

// A map finished without counting. `div` = what its history had before, to put back when the split is undone.
export interface WaitingMap extends Instance {
  div?: number;
}

export interface MapHaul extends Instance {
  stacks: HaulStack[];
  // They share this count in equal parts, unless the player turned it off (`alone`).
  waiting: WaitingMap[];
  alone?: boolean;
}

export const sameMap = (a: Instance, b: Instance): boolean => a.areaId === b.areaId && a.seed === b.seed;

// Town and hideout keep the map just left; another map starts from zero, with the maps still not counted waiting.
// `still` gives a waiting map back, or null when it can no longer take part.
export function haulFor(h: MapHaul | null, map: Instance | null, still: (w: WaitingMap) => WaitingMap | null = (w) => w): MapHaul | null {
  if (!map || (h && sameMap(h, map))) return h;
  const left: WaitingMap[] = !h || h.stacks.length ? [] : [...(h.alone ? [] : h.waiting), { areaId: h.areaId, seed: h.seed }];
  const waiting = left.filter((w) => !sameMap(w, map)).flatMap((w) => still(w) ?? []);
  return { areaId: map.areaId, seed: map.seed, stacks: [], waiting };
}

// How many maps the count is split between.
export const haulMaps = (h: MapHaul): number => (h.alone ? 1 : 1 + h.waiting.length);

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
    const waiting = (Array.isArray(v.waiting) ? v.waiting : [])
      .filter((w) => !!w && typeof w.areaId === 'string')
      .map((w) => ({ areaId: w.areaId, seed: typeof w.seed === 'string' ? w.seed : null, ...(typeof w.div === 'number' && w.div >= 0 ? { div: w.div } : {}) }));
    return { areaId: v.areaId, seed: typeof v.seed === 'string' ? v.seed : null, stacks, waiting, ...(v.alone === true ? { alone: true } : {}) };
  } catch {
    return null;
  }
}
