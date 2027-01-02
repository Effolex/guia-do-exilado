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
  // Which reading of the screen it came from: they are undone together.
  read?: number;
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
export const undoStack = (h: MapHaul): MapHaul => {
  const read = h.stacks.at(-1)?.read;
  return { ...h, stacks: read ? h.stacks.filter((s) => s.read !== read) : h.stacks.slice(0, -1) };
};

// Part of what a reading added, taken out by the player.
export const takeOut = (h: MapHaul, read: number, id: string, n: number): MapHaul => ({ ...h, stacks: h.stacks.flatMap((s) => (s.read !== read || s.id !== id ? [s] : s.n > n ? [{ ...s, n: s.n - n }] : [])) });

// ---------- The inventory read from the screen ----------

// Quantity by item id.
export type Bag = Record<string, number>;

export interface Bags {
  // What always stays with the player; null = never read.
  own: Bag | null;
  // Last reading since the player went into the map; what it had was already counted.
  last: Bag | null;
}

const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((n) => typeof n === 'number' && n >= 0);

// The first reading ever says what is the player's own. Later ones count what is over it; with nothing over it, away from the map, the player's own changed.
// partial: some boxes were not read, so a missing item may still be there.
export function readBag(b: Bags, seen: Bag, inside: boolean, partial = false): { bags: Bags; gain: Bag; result: 'own' | 'gain' | 'same' } {
  if (!b.own) return { bags: { own: seen, last: seen }, gain: {}, result: 'own' };
  const before = b.last ?? b.own;
  const now = partial ? Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(seen)])].map((id) => [id, Math.max(before[id] ?? 0, seen[id] ?? 0)])) : seen;
  const gain = Object.fromEntries(Object.entries(now).flatMap(([id, n]) => (n > (before[id] ?? 0) ? [[id, n - (before[id] ?? 0)]] : [])));
  if (Object.keys(gain).length) return { bags: { ...b, last: now }, gain, result: 'gain' };
  const differs = (x: Bag) => Object.keys({ ...x, ...now }).some((id) => (x[id] ?? 0) !== (now[id] ?? 0));
  // The key pressed twice in a row: the loot is still there and is not the player's own.
  return inside || partial || !differs(before) || !differs(b.own) ? { bags: { ...b, last: now }, gain, result: 'same' } : { bags: { own: now, last: now }, gain, result: 'own' };
}

// Not the player's own after all: the next reading counts it.
export function notOwn(b: Bags, id: string, n: number): Bags {
  const less = (bag: Bag | null) => bag && { ...bag, [id]: Math.max(0, (bag[id] ?? 0) - n) };
  return { own: less(b.own), last: less(b.last) };
}

// A stack counted by hand: the next reading must not count it again.
export function bagWith(b: Bags, id: string, n: number): Bags {
  const from = b.last ?? b.own;
  return from ? { ...b, last: { ...from, [id]: Math.max(0, (from[id] ?? 0) + n) } } : b;
}

export function readBags(raw: string | null): Bags {
  try {
    const v = JSON.parse(raw ?? 'null');
    return { own: isBag(v?.own) ? v.own : null, last: isBag(v?.last) ? v.last : null };
  } catch {
    return { own: null, last: null };
  }
}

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
