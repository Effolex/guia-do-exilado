// Minha build › Mercado: the build item's lines as trade stats, weights from their order, the search bodies and the score of a listing.
// No Angular here (tested by scripts/test-market-query.mjs).
import type { FollowItem } from '../../../../../ipc/models';

export type MarketCurrency = 'divine' | 'exalted' | 'chaos';
export type MarketMode = 'exact' | 'attrs';
// Trade status: Instant Buyout, In Person (seller online) or both.
export type MarketListing = 'securable' | 'online' | 'available';
export const MARKET_LISTINGS: MarketListing[] = ['securable', 'online', 'available'];

export const MARKET_CURRENCIES: MarketCurrency[] = ['divine', 'exalted', 'chaos'];

// Pseudo stats the site adds up over the whole item (implicit, explicit, runes and "all Elemental Resistances").
export type PseudoKind = 'fire' | 'cold' | 'lightning' | 'chaos' | 'allEle' | 'eleRes' | 'allRes' | 'life' | 'mana' | 'str' | 'dex' | 'int' | 'allAttr' | 'move';
// Elemental resistances as one total or one stat per element (chaos always stays apart from the elemental total).
export type ResMode = 'total' | 'each';

export const PSEUDO_BY_KEY: Record<string, { id: string; kind: PseudoKind }> = {
  '#% to fire resistance': { id: 'pseudo.pseudo_total_fire_resistance', kind: 'fire' },
  '#% to cold resistance': { id: 'pseudo.pseudo_total_cold_resistance', kind: 'cold' },
  '#% to lightning resistance': { id: 'pseudo.pseudo_total_lightning_resistance', kind: 'lightning' },
  '#% to chaos resistance': { id: 'pseudo.pseudo_total_chaos_resistance', kind: 'chaos' },
  '#% to all elemental resistances': { id: 'pseudo.pseudo_total_all_elemental_resistances', kind: 'allEle' },
  '# to maximum life': { id: 'pseudo.pseudo_total_life', kind: 'life' },
  '# to maximum mana': { id: 'pseudo.pseudo_total_mana', kind: 'mana' },
  '# to strength': { id: 'pseudo.pseudo_total_strength', kind: 'str' },
  '# to dexterity': { id: 'pseudo.pseudo_total_dexterity', kind: 'dex' },
  '# to intelligence': { id: 'pseudo.pseudo_total_intelligence', kind: 'int' },
  '# to all attributes': { id: 'pseudo.pseudo_total_all_attributes', kind: 'allAttr' },
  '#% increased movement speed': { id: 'pseudo.pseudo_increased_movement_speed', kind: 'move' },
};

// Pseudo ids a source can name directly (Maxroll stat priority).
const PSEUDO_BY_ID: Record<string, PseudoKind> = {
  ...Object.fromEntries(Object.values(PSEUDO_BY_KEY).map((p) => [p.id, p.kind])),
  'pseudo.pseudo_total_elemental_resistance': 'eleRes',
  'pseudo.pseudo_total_resistance': 'allRes',
};
const PSEUDO_ID: Record<PseudoKind, string> = Object.fromEntries(Object.entries(PSEUDO_BY_ID).map(([id, k]) => [k, id])) as Record<PseudoKind, string>;
const ELEMENTS: PseudoKind[] = ['fire', 'cold', 'lightning'];
const ELE_KINDS = new Set<PseudoKind>(['fire', 'cold', 'lightning', 'allEle']);

export interface MarketStat {
  // Searched id: pseudo total, local version on armour and weapons, or the explicit one.
  id: string;
  // Site text of that id ("+#% total to Fire Resistance").
  label: string;
  // The build item's lines merged into this stat.
  lines: string[];
  // Hash part of the ids that count for it on a listing (explicit, local twin); empty for pseudo stats.
  hashes: string[];
  pseudo: PseudoKind | null;
  // Value on the build item (sum when several lines give the same stat; average of "# to #").
  target: number;
  enabled: boolean;
  // With "compare with my item": the listing must have at least the equipped value of this stat.
  floor: boolean;
  // The source marks it as required: the listing must have it (at least `min` when given).
  required: boolean;
  min: number | null;
  // In the build's priority but not on the build item (weighted by the game range only).
  absent?: boolean;
  // No number ("Grants Onslaught during effect"): never weighted, an AND "has it" filter.
  flag?: boolean;
  // Added by the player in the Market.
  custom?: boolean;
  // The build's value before the player typed another one in "Build" (reset brings it back).
  orig?: number;
  // Minimum typed by the player (instead of the build's or my item's).
  userMin?: number;
}

// A trade stat the player adds to a slot's priority: valued 0 on the build item, weighted by the game range.
export function customStat(entry: { id: string; text: string; local?: string }, slot: string): MarketStat {
  const kind = PSEUDO_BY_ID[entry.id] ?? null;
  const flag = !entry.text.includes('#');
  const at = baseSlot(slot);
  const useLocal = !!entry.local && (at === 'weapon' || (LOCAL_SLOTS.has(at) && LOCAL_DEFENCE.test(entry.text)));
  return {
    id: kind ? entry.id : useLocal ? entry.local! : entry.id,
    label: entry.text,
    lines: kind ? [] : [entry.text],
    hashes: kind ? [] : [...new Set([hashOf(entry.id), ...(entry.local ? [hashOf(entry.local)] : [])])],
    pseudo: kind,
    target: 0,
    enabled: true,
    floor: true,
    required: false,
    min: null,
    absent: !flag,
    flag: flag || undefined,
    custom: true,
  };
}

// A line of the build item as the price data reads it.
export interface LineMatch {
  id: string;
  text: string;
  local?: string;
  values: number[];
}

export type LineMatcher = (text: string, implicit: boolean) => LineMatch | null;

const LOCAL_SLOTS = new Set(['weapon', 'offhand', 'helmet', 'body', 'gloves', 'boots']);

// Second weapon set: 'weaponSwap' / 'offhandSwap' search like 'weapon' / 'offhand'.
export const baseSlot = (slot: string) => slot.replace(/Swap$/, '');
export const isSwapSlot = (slot: string) => /Swap$/.test(slot);

// Gear of one weapon set: the other set's weapons are left out (only the set in hand counts on the sheet).
export function activeSet<T extends { slot: string }>(items: T[], swap: boolean): T[] {
  return items.filter((it) => (swap ? !/^(weapon|offhand)$/.test(it.slot) : !isSwapSlot(it.slot)));
}
const LOCAL_DEFENCE = /armour|evasion|energy shield|block|ward/i;

export const tradeKeyOf = (t: string): string => t.replace(/\+#/g, '#').replace(/\s+/g, ' ').trim().toLowerCase();
const hashOf = (id: string): string => id.slice(id.indexOf('.') + 1);
const mean = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

function newStat(id: string, line: string, m: LineMatch | null, kind: PseudoKind | null, target: number): MarketStat {
  return {
    id,
    label: kind || !m ? '' : m.text,
    lines: line ? [line] : [],
    hashes: kind || !m ? [] : [...new Set([hashOf(m.id), ...(m.local ? [hashOf(m.local)] : [])])],
    pseudo: kind,
    target,
    enabled: true,
    floor: true,
    required: false,
    min: null,
  };
}

function pseudoStat(kind: PseudoKind, item: Pick<FollowItem, 'mods'>, label: string): MarketStat {
  return newStat(PSEUDO_ID[kind], label, null, kind, pseudoValue(kind, item.mods));
}

// Build item lines → stats. With the source's stat priority (Maxroll), its order and its required ones;
// otherwise every line of the item in the build's order. Lines the site does not know come back in `unmatched`.
export function itemStats(item: FollowItem, match: LineMatcher, resMode: ResMode = 'each'): { stats: MarketStat[]; unmatched: string[] } {
  const stats: MarketStat[] = [];
  const unmatched: string[] = [];
  const local = LOCAL_SLOTS.has(baseSlot(item.slot));
  const add = (s: MarketStat): MarketStat => {
    const prev = stats.find((x) => x.id === s.id);
    if (!prev) {
      stats.push(s);
      return s;
    }
    if (!prev.pseudo) prev.target += s.target;
    prev.lines.push(...s.lines.filter((l) => !prev.lines.includes(l)));
    prev.required ||= s.required;
    return prev;
  };
  const fromLine = (raw: string, implicit: boolean): MarketStat | null => {
    // A line the source left as a range ("(30-34)% increased ...") is read at its middle.
    const line = raw.replace(/\((-?\d+(?:\.\d+)?)\s*[-—–]\s*(-?\d+(?:\.\d+)?)\)/g, (_m, a: string, b: string) => String((parseFloat(a) + parseFloat(b)) / 2));
    // Charms and flasks: the site writes their own stats with "(Charm)" / "(Flask)".
    const kind = /^charm/.test(item.slot) ? ' (Charm)' : /^flask/.test(item.slot) ? ' (Flask)' : '';
    const m = match(line, implicit) ?? (kind ? match(line + kind, implicit) : null);
    const pseudo = m ? PSEUDO_BY_KEY[tradeKeyOf(m.text)] : undefined;
    // An implicit only counts through a pseudo total (the base brings the rest).
    if (implicit && !pseudo) return null;
    if (!m) {
      unmatched.push(line);
      return null;
    }
    // A stat with no number ("Strikes deal Splash Damage"): only "has it" (kept when the build requires it).
    if (!m.values.length) return { ...newStat(m.id, line, m, null, 0), flag: true };
    // A pseudo total reads the whole build item, so a stat given twice is not counted twice.
    if (pseudo) return newStat(pseudo.id, line, m, pseudo.kind, pseudoValue(pseudo.kind, item.mods));
    // Local version: any stat on a weapon; on armour only its defences (crit or attack speed there are global).
    const useLocal = !!m.local && (baseSlot(item.slot) === 'weapon' || (local && LOCAL_DEFENCE.test(m.text)));
    return newStat(useLocal ? m.local! : m.id, line, m, null, mean(m.values));
  };

  const prio = item.priority;
  if (prio && (prio.required.length || prio.optional.length)) {
    for (const [list, required] of [[prio.required, true], [prio.optional, false]] as const) {
      for (const e of list) {
        const kind = PSEUDO_BY_ID[e.id];
        let made: MarketStat[] = [];
        if (kind === 'allRes' || kind === 'eleRes') {
          if (resMode === 'each') {
            const each = [...ELEMENTS, ...(kind === 'allRes' ? (['chaos'] as PseudoKind[]) : [])].map((k) => pseudoStat(k, item, ''));
            made = each.filter((x) => x.target > 0);
          }
          if (!made.length) made = [pseudoStat(kind, item, '')];
        } else if (kind) made = [pseudoStat(kind, item, '')];
        else if (e.text) {
          const st = fromLine(e.text, false);
          // The build item does not roll it (line from another item): its value here is 0.
          if (st && e.absent) {
            st.target = 0;
            st.absent = true;
          }
          if (st) made = [st];
        } else unmatched.push(e.id);
        for (const st of made) {
          const kept = add(st);
          if (required) {
            kept.required = true;
            // A total split per element does not pass its minimum to each element.
            if (e.value != null && made.length === 1) kept.min = e.value;
          }
        }
      }
    }
    for (const s of stats) if (s.target === 0 && !s.required && !s.absent && !s.flag) unmatched.push(...s.lines);
    return { stats: stats.filter((s) => s.target !== 0 || s.required || s.absent || s.flag), unmatched };
  }

  item.mods.forEach((line, i) => {
    // "+12% to Fire and Cold Resistances": counted in each element's total (or the elemental total), not as its own stat.
    const pair = /^\+?\d+(?:\.\d+)?% to (Fire|Cold|Lightning|Chaos) and (Fire|Cold|Lightning|Chaos) Resistances$/i.exec(line.trim());
    if (pair) {
      for (const el of [pair[1], pair[2]].map((x) => x.toLowerCase() as PseudoKind)) {
        if (resMode === 'total' && el !== 'chaos') add(pseudoStat('eleRes', item, line));
        else add(pseudoStat(el, item, line));
      }
      return;
    }
    const st = fromLine(line, i < item.implicitCount);
    if (!st) return;
    // A unique's own "has it" lines would leave only that unique: off until the player ticks them.
    if (st.flag) st.enabled = item.rarity !== 'unique';
    else if (st.target === 0) return void unmatched.push(line);
    // Elemental lines become one total in "total" mode, where the first of them was.
    if (resMode === 'total' && st.pseudo && ELE_KINDS.has(st.pseudo)) add(pseudoStat('eleRes', item, line));
    else add(st);
  });
  return { stats: stats.filter((s) => s.target !== 0 || s.flag), unmatched };
}

// True when the item has elemental resistance that "total" or "each" would read differently.
export function hasEleRes(item: FollowItem): boolean {
  return pseudoValue('eleRes', item.mods) > 0 || !!item.priority?.optional.concat(item.priority.required).some((e) => /pseudo_total_(elemental_)?resistance$/.test(e.id));
}

// What 100 % means: the stat at the game's highest roll for this kind of item ('range'),
// or exactly the build item's roll ('build').
export type WeightMode = 'range' | 'build';
export interface StatRange {
  min: number;
  max: number;
}
export type RangeOf = (s: MarketStat) => StatRange | null;

// Stats with priority points (the "has it" ones are only filters).
const enabledStats = (stats: MarketStat[]) => stats.filter((s) => s.enabled && !s.flag && (s.target !== 0 || s.required || s.absent));

// Priority points by order: the first of n enabled stats is worth n, the last 1;
// a stat the build marks as required counts double, so it always outweighs the optional ones.
export function statPriority(stats: MarketStat[]): Map<string, number> {
  const on = enabledStats(stats);
  return new Map(on.map((s, i) => [s.id, (on.length - i) * (s.required ? 2 : 1)]));
}

// The span a stat is measured on: min..max roll of the game, or 0..build value.
// A stat the build item does not have (added by the player, or a priority of the source) uses the game range in both modes.
function spanOf(s: MarketStat, mode: WeightMode, rangeOf?: RangeOf): StatRange | null {
  const r = rangeOf?.(s);
  if (mode === 'range' && r && r.max > r.min) return r;
  // A penalty ("-5% to all Maximum ..."): from the build's value up to none, so less of it scores more.
  if (s.target < 0) return { min: s.target, max: 0 };
  if (s.target !== 0) return { min: 0, max: s.target };
  return r && r.max > r.min ? r : null;
}

// Weights sent to the trade site (its sum is linear: weight × value): points × 100 ÷ span, so one span is worth the stat's points.
export function statWeights(stats: MarketStat[], mode: WeightMode = 'build', rangeOf?: RangeOf): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, pts] of statPriority(stats)) {
    const s = stats.find((x) => x.id === id)!;
    const span = spanOf(s, mode, rangeOf);
    if (span) out.set(id, Math.round(((pts * 100) / (span.max - span.min)) * 1000) / 1000);
  }
  return out;
}

// Score of the reference (build item or max rolls): 100 % in the results.
// Only stats that can be measured (a span) count: points no listing can earn would lower every %.
export function buildScore(stats: MarketStat[], mode: WeightMode = 'build', rangeOf?: RangeOf): number {
  let sum = 0;
  for (const [id, pts] of statPriority(stats)) {
    const s = stats.find((x) => x.id === id)!;
    if (spanOf(s, mode, rangeOf)) sum += pts * 100;
  }
  return sum;
}

// Where a value sits in its span: 0 at the lowest roll, 1 at the highest (a bit over 1 allowed: fractured, quality, runes).
export function rollShare(v: number, span: StatRange): number {
  if (!v && span.min >= 0) return 0;
  return Math.max(0, Math.min(1.25, (v - span.min) / (span.max - span.min)));
}

// The app's score: each stat's points × a curve of how close it is to the top roll.
// 'range' rewards the top rolls more than a straight line ((n + n²) / 2: half way is worth 37.5 %, not 50 %);
// 'build' stays linear like the site's sum.
export function scoreValues(values: Map<string, number>, stats: MarketStat[], mode: WeightMode = 'build', rangeOf?: RangeOf): number {
  let score = 0;
  for (const [id, pts] of statPriority(stats)) {
    const s = stats.find((x) => x.id === id)!;
    const span = spanOf(s, mode, rangeOf);
    if (!span) continue;
    const n = rollShare(values.get(id) ?? 0, span);
    score += pts * 100 * (mode === 'range' ? (n + n * n) / 2 : n);
  }
  return score;
}

// --- Roll ranges of the game (poe2db mods of the item class, data/craft/*.json) ---

const DASH_RANGE = /\(([+-]?\d+(?:\.\d+)?)\s*[—–-]\s*([+-]?\d+(?:\.\d+)?)\)/g;

// "+(150—174) to maximum Life" → key "# to maximum life", 150..174; "(1—2) to (3—4) ..." → averages 2..3.
export function craftLineRange(text: string): { key: string; min: number; max: number } | null {
  const lows: number[] = [];
  const highs: number[] = [];
  const t = text.replace(DASH_RANGE, (_m, a: string, b: string) => {
    const [x, y] = [parseFloat(a), parseFloat(b)].sort((p, q) => p - q);
    lows.push(x);
    highs.push(y);
    return '#';
  });
  if (!lows.length) return null;
  const key = tradeKeyOf(t.replace(/[+-]?\d+(?:\.\d+)?/g, '#'));
  return { key, min: mean(lows), max: mean(highs) };
}

// Lowest and highest roll per line key over every tier of the class (prefixes and suffixes only).
// Tiers above `ilvl` (an item level the market sells; 82 is the top of rare drops) are left out.
export function craftRanges(mods: { en?: string; gen?: number; lvl?: number }[], ilvl = 82): Map<string, StatRange> {
  const out = new Map<string, StatRange>();
  for (const m of mods) {
    if ((m.gen !== 1 && m.gen !== 2) || typeof m.en !== 'string') continue;
    if (typeof m.lvl === 'number' && m.lvl > ilvl) continue;
    for (const line of m.en.split(/\n/)) {
      const r = craftLineRange(line);
      if (!r) continue;
      const prev = out.get(r.key);
      out.set(r.key, prev ? { min: Math.min(prev.min, r.min), max: Math.max(prev.max, r.max) } : { min: r.min, max: r.max });
    }
  }
  return out;
}

const PSEUDO_KEY: Partial<Record<PseudoKind, string>> = Object.fromEntries(Object.entries(PSEUDO_BY_KEY).map(([k, p]) => [p.kind, k]));
const lineKey = (line: string) => tradeKeyOf(line.replace(/[+-]?\d+(?:\.\d+)?/g, '#'));

// A stat's range on this class: its own line, or for a pseudo total the mods that add to it (up to three suffixes of resistance).
// Highest pseudo total a rare of the class can roll: its explicit lines that add to it, at most 3 suffixes
// (resistances and attributes are suffixes), "all" mods counting once per element they give.
function pseudoMax(kind: PseudoKind, ranges: Map<string, StatRange>): number {
  const top = (key: string) => ranges.get(key)?.max ?? 0;
  const parts = PSEUDO_PARTS[kind].map(([key, mult]) => top(key) * mult).filter((v) => v > 0);
  if (!parts.length) return 0;
  // One mod per line kind, the three biggest (a rare has 3 suffixes; life, mana and speed are a single mod).
  return parts
    .sort((a, b) => b - a)
    .slice(0, kind === 'life' || kind === 'mana' || kind === 'move' ? 1 : 3)
    .reduce((a, b) => a + b, 0);
}

export function statRange(s: MarketStat, ranges: Map<string, StatRange>): StatRange | null {
  if (s.pseudo) {
    const max = pseudoMax(s.pseudo, ranges);
    return max > 0 ? { min: 0, max } : null;
  }
  for (const line of s.lines) {
    const r = ranges.get(lineKey(line));
    if (r) return r;
  }
  return null;
}

// Classes of the trade category in data/craft (Boots → Boots_str, Boots_dex...).
export const CRAFT_PREFIX: Record<string, string> = {
  'armour.helmet': 'Helmets_',
  'armour.chest': 'Body_Armours_',
  'armour.gloves': 'Gloves_',
  'armour.boots': 'Boots_',
  'armour.shield': 'Shields_',
  'armour.focus': 'Foci',
  'armour.buckler': 'Bucklers',
  'armour.quiver': 'Quivers',
  'accessory.amulet': 'Amulets',
  'accessory.ring': 'Rings',
  'accessory.belt': 'Belts',
  'weapon.bow': 'Bows',
  'weapon.crossbow': 'Crossbows',
  'weapon.wand': 'Wands',
  'weapon.staff': 'Staves',
  'weapon.warstaff': 'Quarterstaves',
  'weapon.sceptre': 'Sceptres',
  'weapon.spear': 'Spears',
  'weapon.flail': 'Flails',
  'weapon.dagger': 'Daggers',
  'weapon.claw': 'Claws',
  'weapon.talisman': 'Talismans',
  'weapon.onemace': 'One_Hand_Maces',
  'weapon.twomace': 'Two_Hand_Maces',
  'weapon.onesword': 'One_Hand_Swords',
  'weapon.twosword': 'Two_Hand_Swords',
  'weapon.oneaxe': 'One_Hand_Axes',
  'weapon.twoaxe': 'Two_Hand_Axes',
};

const SLOT_CATEGORY: Record<string, string> = {
  helmet: 'armour.helmet',
  body: 'armour.chest',
  gloves: 'armour.gloves',
  boots: 'armour.boots',
  amulet: 'accessory.amulet',
  ring1: 'accessory.ring',
  ring2: 'accessory.ring',
  ring3: 'accessory.ring',
  belt: 'accessory.belt',
};

// Checked in order: "Crossbow" before "Bow", "Quarterstaff" before "Staff".
const BASE_CATEGORY: readonly [RegExp, string][] = [
  [/crossbow/i, 'weapon.crossbow'],
  [/bow\b/i, 'weapon.bow'],
  [/quarterstaff/i, 'weapon.warstaff'],
  [/staff/i, 'weapon.staff'],
  [/wand/i, 'weapon.wand'],
  [/sceptre/i, 'weapon.sceptre'],
  [/spear/i, 'weapon.spear'],
  [/flail/i, 'weapon.flail'],
  [/dagger/i, 'weapon.dagger'],
  [/claw/i, 'weapon.claw'],
  [/talisman/i, 'weapon.talisman'],
  [/quiver/i, 'armour.quiver'],
  [/focus/i, 'armour.focus'],
  [/buckler/i, 'armour.buckler'],
  [/shield|targe/i, 'armour.shield'],
];

// Trade category of the slot; weapons and off hands by their base name ('' when unknown).
export function slotCategory(slot: string, base: string): string {
  if (SLOT_CATEGORY[baseSlot(slot)]) return SLOT_CATEGORY[baseSlot(slot)];
  if (/^charm/.test(slot)) return 'flask.charm';
  if (/^flask/.test(slot)) return /mana/i.test(base) ? 'flask.mana' : 'flask.life';
  return BASE_CATEGORY.find(([re]) => re.test(base))?.[1] ?? '';
}

// Explicit lines that add up to a pseudo total (trade keys) and how much each counts: the pseudo totals of the site
// also count runes and implicits, these do not.
const PAIRS = (el: string): [string, number][] =>
  ['fire', 'cold', 'lightning', 'chaos']
    .filter((x) => x !== el)
    .map((x) => {
      const [a, b] = ['fire', 'cold', 'lightning', 'chaos'].filter((y) => y === el || y === x);
      return [`#% to ${a} and ${b} resistances`, 1];
    });
const RES_PARTS = (el: string): [string, number][] => [[`#% to ${el} resistance`, 1], ...(el === 'chaos' ? [] : ([['#% to all elemental resistances', 1]] as [string, number][])), ...PAIRS(el)];
const ATTR_PARTS = (at: string): [string, number][] => [
  [`# to ${at}`, 1],
  ['# to all attributes', 1],
  ...['strength', 'dexterity', 'intelligence']
    .filter((x) => x !== at)
    .map((x): [string, number] => {
      const [a, b] = ['strength', 'dexterity', 'intelligence'].filter((y) => y === at || y === x);
      return [`# to ${a} and ${b}`, 1];
    }),
];
function totalParts(els: string[]): [string, number][] {
  const out = new Map<string, number>();
  for (const el of els) for (const [k, m] of RES_PARTS(el)) out.set(k, (out.get(k) ?? 0) + m);
  return [...out];
}
export const PSEUDO_PARTS: Record<PseudoKind, [string, number][]> = {
  fire: RES_PARTS('fire'),
  cold: RES_PARTS('cold'),
  lightning: RES_PARTS('lightning'),
  chaos: RES_PARTS('chaos'),
  allEle: [['#% to all elemental resistances', 1]],
  eleRes: totalParts(['fire', 'cold', 'lightning']),
  allRes: totalParts(['fire', 'cold', 'lightning', 'chaos']),
  life: [['# to maximum life', 1]],
  mana: [['# to maximum mana', 1]],
  str: ATTR_PARTS('strength'),
  dex: ATTR_PARTS('dexterity'),
  int: ATTR_PARTS('intelligence'),
  allAttr: [['# to all attributes', 1]],
  move: [['#% increased movement speed', 1]],
};
// Explicit ids of a pseudo total with how much each counts (empty when unknown).
export type PartsOf = (kind: PseudoKind) => { id: string; mult: number }[];

export interface MarketPlan {
  // Without runes: pseudo totals become their explicit lines (the site's pseudo totals count runes).
  parts?: PartsOf;
  weights?: Map<string, number>;
  mode: MarketMode;
  item: Pick<FollowItem, 'name' | 'base' | 'rarity'>;
  category: string;
  stats: MarketStat[];
}

export interface MarketPrice {
  max: number;
  // null = the site's "Exalted Orb Equivalent" (max already converted).
  option: MarketCurrency | null;
}

// The exact item is possible for a unique (name and base) or a base the source gave.
export function canExact(item: Pick<FollowItem, 'name' | 'base' | 'rarity'>): boolean {
  return !!item.base && (item.rarity !== 'unique' || !!item.name);
}

const ANON_MAX_FILTERS = 6;

// Signed in: Weighted Sum v2 sorted by its sum. Signed out the site refuses weights ("too complex"):
// at least half of the top stats, sorted by the first one, then the app scores them.
// `mins`: stat id → minimum (null = only has it), sent as an AND group next to the weighted sum:
// the required stats of the build and the floors of the equipped item.
export function marketBodies(plan: MarketPlan, price: MarketPrice, listing: MarketListing, mins: Map<string, number | null> = new Map()): { postBody: unknown; anonymousPostBody: unknown } {
  const type: Record<string, unknown> = {};
  const query: Record<string, unknown> = { status: { option: listing } };
  const exact = plan.mode === 'exact' && canExact(plan.item);
  if (exact && plan.item.rarity === 'unique') {
    query['name'] = plan.item.name;
    query['type'] = plan.item.base;
    type['rarity'] = { option: 'unique' };
  } else {
    if (exact) query['type'] = plan.item.base;
    else if (plan.category) type['category'] = { option: plan.category };
    type['rarity'] = { option: 'nonunique' };
  }
  const priceFilter: Record<string, unknown> = { max: price.max };
  if (price.option) priceFilter['option'] = price.option;
  const filters = { type_filters: { filters: type }, trade_filters: { filters: { price: priceFilter, collapse: { option: 'true' } } } };

  const weights = plan.weights ?? statWeights(plan.stats);
  const kindOf = new Map(plan.stats.map((s) => [s.id, s.pseudo]));
  const partsFor = (id: string) => {
    const k = kindOf.get(id);
    const parts = k && plan.parts ? plan.parts(k) : [];
    return parts.length ? parts : null;
  };
  const minValue = (min: number | null) => (min == null ? {} : { min: min > 0 ? Math.floor(min) : min });
  // Signed in, a pseudo minimum without runes is a sum of its explicit lines (a "weight" group with a minimum).
  const extraOf = (split: boolean) => {
    const and: unknown[] = [];
    const sums: unknown[] = [];
    for (const [id, min] of mins) {
      const parts = split ? partsFor(id) : null;
      if (parts && min != null) sums.push({ type: 'weight', value: { min: Math.floor(min) }, filters: parts.map((p) => ({ id: p.id, value: { weight: p.mult }, disabled: false })) });
      else if (parts) sums.push({ type: 'count', value: { min: 1 }, filters: parts.map((p) => ({ id: p.id, disabled: false })) });
      else and.push({ id, value: minValue(min), disabled: false });
    }
    return [...(and.length ? [{ type: 'and', filters: and }] : []), ...sums];
  };
  const extra = extraOf(true);
  const flat = new Map<string, number>();
  for (const [id, weight] of weights) {
    const parts = partsFor(id);
    if (!parts) flat.set(id, (flat.get(id) ?? 0) + weight);
    else for (const p of parts) flat.set(p.id, (flat.get(p.id) ?? 0) + weight * p.mult);
  }
  const weighted = [...flat].map(([id, weight]) => ({ id, value: { weight: Math.round(weight * 1000) / 1000 }, disabled: false }));
  const postBody = weighted.length
    ? { query: { ...query, filters, stats: [{ type: 'weight2', value: { min: 1 }, filters: weighted }, ...extra] }, sort: { 'statgroup.0': 'desc' } }
    : { query: { ...query, filters, stats: extra }, sort: { price: 'asc' } };

  const top = [...weights.keys()].slice(0, ANON_MAX_FILTERS);
  // A unique is already narrow: its cheapest listings are enough to score.
  const anonymousPostBody =
    top.length && !(exact && plan.item.rarity === 'unique')
      ? { query: { ...query, filters, stats: [{ type: 'count', value: { min: Math.max(1, Math.min(3, Math.ceil(top.length / 2))) }, filters: top.map((id) => ({ id })) }, ...extraOf(false)] }, sort: { [`stat.${top[0]}`]: 'desc' } }
      : { query: { ...query, filters, stats: extraOf(false) }, sort: { price: 'asc' } };
  return { postBody, anonymousPostBody };
}

// Max price in the site's exalted equivalent from divine-based rates (rates[x] = x per Divine); null without rates.
export function toExaltedMax(amount: number, currency: MarketCurrency, rates: Record<string, number> | null): number | null {
  if (currency === 'exalted') return amount;
  const ex = rates?.['exalted'];
  if (!(typeof ex === 'number' && ex > 0)) return null;
  if (currency === 'divine') return Math.round(amount * ex * 100) / 100;
  const ch = rates?.['chaos'];
  return typeof ch === 'number' && ch > 0 ? Math.round(((amount * ex) / ch) * 100) / 100 : null;
}

// --- Score of a listing ---

const NUM = /[+-]?\d+(?:\.\d+)?/g;
const numsOf = (line: string): number[] => [...line.matchAll(NUM)].map((m) => parseFloat(m[0]));

// Same totals the site's pseudo stats give, read from the listing's lines (used when the site sends no sum).
export function pseudoValue(kind: PseudoKind, lines: string[]): number {
  let sum = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (/maximum .*resistance|while|per |if |during|when /i.test(line)) continue;
    const n = numsOf(line)[0] ?? 0;
    const res = /^[+-]?\d+(?:\.\d+)?% to (.+?) Resistances?$/i.exec(line);
    if (res) {
      const what = res[1].toLowerCase();
      const ele = /all elemental/.test(what);
      const els = ele ? 3 : ['fire', 'cold', 'lightning'].filter((x) => what.includes(x)).length;
      if (kind === 'eleRes') sum += n * els;
      else if (kind === 'allRes') sum += n * (els + (what.includes('chaos') ? 1 : 0));
      else if (kind === 'allEle' && ele) sum += n;
      else if ((kind === 'fire' || kind === 'cold' || kind === 'lightning') && (ele || what.includes(kind))) sum += n;
      else if (kind === 'chaos' && what.includes('chaos')) sum += n;
      continue;
    }
    if (kind === 'life' && /^\+?\d+ to maximum Life$/i.test(line)) sum += n;
    else if (kind === 'mana' && /^\+?\d+ to maximum Mana$/i.test(line)) sum += n;
    else if (kind === 'move' && /^\d+(?:\.\d+)?% increased Movement Speed$/i.test(line)) sum += n;
    else {
      const attr = /^\+?\d+ to (.+)$/i.exec(line);
      if (!attr) continue;
      const what = attr[1].toLowerCase();
      if (!/^(strength|dexterity|intelligence|all attributes)( and (strength|dexterity|intelligence))?$/.test(what)) continue;
      if (kind === 'allAttr' && what === 'all attributes') sum += n;
      else if (kind === 'str' && (what.includes('strength') || what === 'all attributes')) sum += n;
      else if (kind === 'dex' && (what.includes('dexterity') || what === 'all attributes')) sum += n;
      else if (kind === 'int' && (what.includes('intelligence') || what === 'all attributes')) sum += n;
    }
  }
  return sum;
}

export interface ListingLines {
  // Implicit, explicit, fractured, crafted, desecrated, rune and enchant lines (pseudo totals).
  all: string[];
  // Explicit-like lines (explicit, fractured, crafted, desecrated): what an explicit id counts.
  explicit: string[];
}

// Value of each stat on a listing.
export function listingValues(lines: ListingLines, stats: MarketStat[], hashOfLine: (text: string) => { hash: string; values: number[] } | null): Map<string, number> {
  const read = lines.explicit.map((l) => hashOfLine(l));
  const out = new Map<string, number>();
  for (const s of stats) {
    let v = 0;
    if (s.pseudo) v = pseudoValue(s.pseudo, lines.all);
    else for (const r of read) if (r && s.hashes.includes(r.hash)) v += mean(r.values);
    out.set(s.id, v);
  }
  return out;
}

// "Sum: 123.4" the site puts first in pseudoMods of a weighted search.
export function siteSum(pseudoMods: unknown): number | null {
  const pm = Array.isArray(pseudoMods) ? pseudoMods[0] : null;
  const line = typeof pm === 'string' ? pm : (pm as { description?: string } | null)?.description || '';
  const m = /Sum:\s*([+-]?\d+(?:\.\d+)?)/.exec(String(line));
  return m ? Number(m[1]) : null;
}

// Value of each stat on an item of the build or the equipped character (same reading as a listing).
export function itemValues(item: Pick<FollowItem, 'mods' | 'implicitCount'>, stats: MarketStat[], hashOfLine: (text: string) => { hash: string; values: number[] } | null): Map<string, number> {
  const all = item.mods;
  const read = item.mods.slice(item.implicitCount).map((l) => hashOfLine(l));
  const out = new Map<string, number>();
  for (const s of stats) {
    let v = 0;
    if (s.pseudo) v = pseudoValue(s.pseudo, all);
    else for (const r of read) if (r && s.hashes.includes(r.hash)) v += mean(r.values);
    out.set(s.id, v);
  }
  return out;
}


// --- Combined search: resistances of several slots together ---

export type ResSet = { fire: number; cold: number; lightning: number; chaos: number };
export const RES_KEYS = ['fire', 'cold', 'lightning', 'chaos'] as const;
export const RES_CAP = 75;
export const CAP75: ResSet = { fire: RES_CAP, cold: RES_CAP, lightning: RES_CAP, chaos: RES_CAP };

// Rune effects poe.ninja puts among the implicits (no "{rune}" tag): Bonded lines, Runic Ward and the
// resistance runes (10/14/18/22%). Only on an item with sockets; the rest are the item's own lines.
const RUNE_TAG = /^(Bonded:|Runic Ward)/;
const RUNE_RES = /^\+(\d+)% to (Fire|Cold|Lightning) Resistance$/;
const RUNE_VALUES = [10, 14, 18, 22];
// A value runes can give with `n` sockets (two Greater runes on one element show as one "+36%").
function runeSum(v: number, n: number): boolean {
  if (n <= 0) return false;
  return RUNE_VALUES.some((r) => r === v || (v > r && runeSum(v - r, n - 1)));
}
export function ownLines(item: Pick<FollowItem, 'mods' | 'implicitCount' | 'sockets' | 'runes'>): string[] {
  if (item.runes || !item.sockets) return item.mods;
  // The rune lines come first (among the implicits or right after them) and use up at most the item's sockets.
  let sockets = item.sockets;
  const drop = new Set<number>();
  for (let i = 0; i < item.mods.length; i++) {
    const line = item.mods[i];
    const res = RUNE_RES.exec(line);
    if (RUNE_TAG.test(line)) drop.add(i);
    else if (res && sockets > 0 && runeSum(Number(res[1]), sockets)) {
      drop.add(i);
      sockets -= Math.max(1, Math.round(Number(res[1]) / 22));
    } else if (i >= item.implicitCount) break;
  }
  return item.mods.filter((_l, j) => !drop.has(j));
}

// The item's own lines split into implicits and explicits (rune lines out).
export function ownParts(item: Pick<FollowItem, 'mods' | 'implicitCount' | 'sockets' | 'runes'>): { implicit: string[]; explicit: string[] } {
  const own = new Set<number>();
  const kept = ownLines(item);
  let k = 0;
  item.mods.forEach((l, i) => {
    if (k < kept.length && kept[k] === l) {
      own.add(i);
      k++;
    }
  });
  return {
    implicit: item.mods.filter((_l, i) => own.has(i) && i < item.implicitCount),
    explicit: item.mods.filter((_l, i) => own.has(i) && i >= item.implicitCount),
  };
}

// Maximum resistance changes of some lines ("-6% to all Maximum Elemental Resistances").
export function maxResOf(lines: string[]): ResSet {
  const out = { ...ZERO_RES };
  for (const l of lines) {
    const m = /^([+-]?\d+)% to (all Maximum Elemental|all Maximum|Maximum (Fire|Cold|Lightning|Chaos)) Resistances?$/i.exec(l.trim());
    if (!m) continue;
    const n = Number(m[1]);
    if (/^all Maximum$/i.test(m[2])) for (const k of RES_KEYS) out[k] += n;
    else if (/all/i.test(m[2])) for (const k of ['fire', 'cold', 'lightning'] as const) out[k] += n;
    else out[m[3].toLowerCase() as keyof ResSet] += n;
  }
  return out;
}

// Resistances an item gives (implicit, explicit, runes: what the character really gets).
export function itemRes(lines: string[]): ResSet {
  return { fire: pseudoValue('fire', lines), cold: pseudoValue('cold', lines), lightning: pseudoValue('lightning', lines), chaos: pseudoValue('chaos', lines) };
}

export const addRes = (a: ResSet, b: ResSet, sign = 1): ResSet => ({ fire: a.fire + sign * b.fire, cold: a.cold + sign * b.cold, lightning: a.lightning + sign * b.lightning, chaos: a.chaos + sign * b.chaos });
export const ZERO_RES: ResSet = { fire: 0, cold: 0, lightning: 0, chaos: 0 };

export interface ComboPick<T> {
  slot: string;
  item: T;
  res: ResSet;
  pct: number;
  div: number | null;
  // The listing's own cost-benefit adjustment (same value the slot's search shows).
  adj?: number;
  // Maximum resistance the listing changes ("-6% to all Maximum Elemental Resistances").
  maxRes?: ResSet;
}

export interface Combo<T> {
  picks: ComboPick<T>[];
  total: ResSet;
  // Mean of the four resistances counted up to the cap (what the character keeps); overcap is wasted.
  capped: number;
  over: number;
  pct: number;
  div: number | null;
  // Cost-benefit: mean of the listings' own adjustments (the same values the slot searches show).
  adj: number;
  // Cap of this mix (the gear that stays and the listings' own maximum resistance).
  cap: ResSet;
}

// Cost-benefit from the search itself: the points one doubling of the price buys there (least squares of score on
// log2(price)); a listing gets + when cheaper than the median for its score and - when dearer.
// Fewer than 4 priced listings or a market where price does not buy score: no adjustment.
export function priceAdjuster(points: { score: number; div: number | null }[]): (div: number | null) => number {
  const pts = points.filter((p) => p.div != null && p.div > 0).map((p) => ({ x: Math.log2(p.div!), y: p.score }));
  if (pts.length < 4) return () => 0;
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const vx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  const slope = vx > 0 ? pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / vx : 0;
  const perDoubling = Math.max(0, Math.min(15, slope));
  const xs = pts.map((p) => p.x).sort((a, b) => a - b);
  const median = xs[Math.floor(xs.length / 2)];
  return (div) => (div != null && div > 0 && perDoubling ? Math.round(-perDoubling * (Math.log2(div) - median) * 10) / 10 + 0 : 0);
}

// Every mix of one listing per slot (best `perSlot` of each, about 5000 mixes at most) on top of `base`
// (other sources + the gear that stays). Best first: highest capped mean, then less overcap, then better score, then cheaper.
// Returns the best `keep` by score and the best `keep` by score + cost-benefit (sort them with sortCombos).
export function bestResCombos<T>(base: ResSet, slots: { slot: string; options: ComboPick<T>[] }[], perSlot = 10, keep = 12, cap: ResSet = CAP75): Combo<T>[] {
  const used = slots.filter((s) => s.options.length);
  const n = Math.min(perSlot, Math.max(2, Math.floor(Math.pow(5000, 1 / Math.max(1, used.length)))));
  const lists = used.map((s) => s.options.slice(0, n));
  if (!lists.length) return [];
  const out: Combo<T>[] = [];
  const walk = (i: number, picks: ComboPick<T>[], total: ResSet) => {
    if (i === lists.length) {
      let capped = 0;
      let over = 0;
      const myCap = picks.reduce((c, p) => (p.maxRes ? addRes(c, p.maxRes) : c), cap);
      for (const k of RES_KEYS) {
        capped += Math.min(total[k], myCap[k]);
        over += Math.max(0, total[k] - myCap[k]);
      }
      const divs = picks.map((p) => p.div);
      out.push({
        picks,
        total,
        capped: Math.round((capped / 4) * 10) / 10,
        over: Math.round(over),
        pct: Math.round(picks.reduce((a, p) => a + p.pct, 0) / picks.length),
        div: divs.every((d) => d != null) ? divs.reduce((a: number, d) => a + d!, 0) : null,
        adj: Math.round((picks.reduce((a, p) => a + (p.adj ?? 0), 0) / picks.length) * 10) / 10,
        cap: myCap,
      });
      return;
    }
    for (const o of lists[i]) walk(i + 1, [...picks, o], addRes(total, o.res));
  };
  walk(0, [], base);
  const best = new Set([...sortCombos(out, false).slice(0, keep), ...sortCombos(out, true).slice(0, keep)]);
  return [...best];
}

// Score order, or score + cost-benefit.
export function sortCombos<T>(list: Combo<T>[], value: boolean): Combo<T>[] {
  const key = (c: Combo<T>) => c.capped + (value ? c.adj : 0);
  return [...list].sort((a, b) => key(b) - key(a) || a.over - b.over || b.pct - a.pct || (a.div ?? Infinity) - (b.div ?? Infinity));
}

// Resistance runes (data/augments.json, armour): the best one per element closes what the mix lacks up to 75%.
export const RES_RUNES: Record<'fire' | 'cold' | 'lightning', { name: string; value: number }> = {
  fire: { name: 'Greater Desert Rune', value: 18 },
  cold: { name: 'Greater Glacial Rune', value: 18 },
  lightning: { name: 'Greater Storm Rune', value: 18 },
};

// Runes to reach the cap: what each element lacks, how many runes that takes and how many sockets the new items have.
export function runeFill(total: ResSet, sockets: number, cap: ResSet = CAP75): { need: { el: 'fire' | 'cold' | 'lightning'; runes: number; lack: number }[]; used: number; fits: boolean } {
  const need = (['fire', 'cold', 'lightning'] as const)
    .map((el) => ({ el, lack: Math.max(0, Math.ceil(cap[el] - total[el])), runes: Math.ceil(Math.max(0, cap[el] - total[el]) / RES_RUNES[el].value) }))
    .filter((n) => n.runes > 0);
  const used = need.reduce((a, n) => a + n.runes, 0);
  return { need, used, fits: used <= sockets };
}

// Rune balancing: up to `count` Greater runes (18%) where they raise a resistance still below 75% the most.
export function balanceRunes(total: ResSet, count: number, cap: ResSet = CAP75): { add: Record<'fire' | 'cold' | 'lightning', number>; after: ResSet; used: number } {
  const add = { fire: 0, cold: 0, lightning: 0 };
  const after = { ...total };
  let used = 0;
  for (; used < count; used++) {
    const el = (['fire', 'cold', 'lightning'] as const).filter((k) => after[k] < cap[k]).sort((a, b) => after[a] - after[b])[0];
    if (!el) break;
    add[el]++;
    after[el] += RES_RUNES[el].value;
  }
  return { add, after, used };
}

// A unique's own roll range of a stat (the source's "(30-34)" before it was rolled), when the source gives it.
export function uniqueRange(item: Pick<FollowItem, 'rarity' | 'lineRanges'>, s: MarketStat): StatRange | null {
  if (item.rarity !== 'unique' || !item.lineRanges) return null;
  for (const line of s.lines) {
    const r = item.lineRanges[line];
    if (r && r.max > r.min) return r;
  }
  return null;
}

// Resistances of the gear without its runes, the cap per element of that gear, and the "other sources"
// (sheet number in parentheses minus the gear). odd = some element well below zero (typed capped values or old gear).
// withRunes: what the character really gets (the sheet counts runes); without: the item's own lines.
export function gearResOf(items: Pick<FollowItem, 'slot' | 'mods' | 'implicitCount' | 'sockets' | 'runes'>[], withRunes = false): ResSet {
  return items
    .filter((it) => !/^(flask|charm)/.test(it.slot))
    .reduce((t, it) => addRes(t, itemRes(withRunes ? [...it.mods, ...(it.runes ?? [])] : ownLines(it))), ZERO_RES);
}
export function capOf(items: Pick<FollowItem, 'mods'>[]): ResSet {
  const mx = maxResOf(items.flatMap((it) => it.mods));
  return { fire: RES_CAP + mx.fire, cold: RES_CAP + mx.cold, lightning: RES_CAP + mx.lightning, chaos: RES_CAP + mx.chaos };
}
export function otherSourcesOf(sheet: ResSet, gear: ResSet): { other: ResSet; odd: boolean } {
  const other = addRes(sheet, gear, -1);
  return { other, odd: RES_KEYS.some((k) => other[k] < -10) };
}

// Fingerprint of a build item (what the author can change: name, base, lines, priority): a saved plan made for
// another fingerprint means the build changed under it.
export function itemSig(item: Pick<FollowItem, 'name' | 'base' | 'rarity' | 'mods' | 'priority'>): string {
  const text = JSON.stringify([item.name, item.base, item.rarity, item.mods, item.priority ?? null]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// Totals under an item box, like the trade site's: sum of the weights, the resistances and attributes, and each
// priority stat's value. `label` turns a stat into its name; zero values are left out.
export function itemSummary(
  stats: MarketStat[],
  values: Record<string, number>,
  lines: string[],
  label: (s: MarketStat) => string,
): { res: number; attrs: { str: number; dex: number; int: number }; stats: { label: string; value: number }[] } {
  const res = pseudoValue('allRes', lines);
  const attrs = { str: pseudoValue('str', lines), dex: pseudoValue('dex', lines), int: pseudoValue('int', lines) };
  const out = stats
    .filter((s) => s.enabled && !s.flag && (values[s.id] ?? 0) !== 0)
    .map((s) => ({ label: label(s), value: Math.round(values[s.id] * 10) / 10 }));
  return { res, attrs, stats: out };
}

// Short form of a mod line for the narrow "my item" column; still readable ("+12% all Elem Res", "10% inc MS").
const SHORT: [RegExp, string][] = [
  [/all Elemental Resistances/gi, 'all Elem Res'],
  [/Elemental Resistances?/gi, 'Elem Res'],
  [/ Resistances?/gi, ' Res'],
  [/Maximum Elemental/gi, 'Max Elem'],
  [/Maximum/gi, 'Max'],
  [/maximum/g, 'max'],
  [/Movement Speed/gi, 'MS'],
  [/Critical Hit Chance/gi, 'Crit'],
  [/Critical Hits?/gi, 'Crits'],
  [/Critical Damage Bonus/gi, 'Crit Dmg'],
  [/Attack Speed/gi, 'Atk Speed'],
  [/Energy Shield/gi, 'ES'],
  [/Evasion Rating/gi, 'Evasion'],
  [/ and /g, ' & '],
  [/increased/g, 'inc'],
  [/reduced/g, 'red'],
  [/Damage/g, 'Dmg'],
  [/Physical/g, 'Phys'],
  [/Lightning/g, 'Light'],
  [/Intelligence/g, 'Int'],
  [/Dexterity/g, 'Dex'],
  [/Strength/g, 'Str'],
  [/ to (?=[A-Za-z])/g, ' '],
];
export function shortLine(line: string): string {
  return SHORT.reduce((t, [re, to]) => t.replace(re, to), line).replace(/\s+/g, ' ').trim();
}

// An item copied in game (Ctrl+C or Ctrl+Alt+C) as the slot's reference instead of the build's item.
// Ranges "521(500-600)%" give the value and, for a unique, its roll range; "(rune)" lines are runes.
export function parsePastedItem(text: string, slot: string): FollowItem | null {
  const sections = String(text || '')
    .replace(/\r/g, '')
    .split(/^-{4,}$/m)
    .map((sec) => sec.split('\n').map((l) => l.trim()).filter(Boolean));
  const head = sections[0] ?? [];
  const rarityLine = head.find((l) => /^Rarity:/i.test(l));
  if (!rarityLine) return null;
  const rarity = rarityLine.replace(/^Rarity:\s*/i, '').trim().toLowerCase();
  const names = head.filter((l) => !/^(Item Class|Rarity):/i.test(l));
  const name = names[0] ?? '';
  const base = names.length > 1 ? names[1] : rarity === 'unique' ? '' : name;
  const implicit: string[] = [];
  const explicit: string[] = [];
  const runes: string[] = [];
  const lineRanges: Record<string, { min: number; max: number }> = {};
  let sockets = 0;
  const last = sections.length - 1;
  sections.slice(1).forEach((sec, i) => {
    const props = sec.every((l) => /^[^:{]+:\s/.test(l) || /^(Corrupted|Mirrored|Unidentified|Sanctified)$/i.test(l));
    if (props) {
      for (const l of sec) {
        const m = /^Sockets:\s*(.*)$/i.exec(l);
        if (m) sockets = (m[1].match(/S/gi) || []).length;
      }
      return;
    }
    let kind: 'implicit' | 'explicit' = 'explicit';
    const hasHeaders = sec.some((l) => /^\{.*\}$/.test(l));
    // Unique flavour text: the last block, no numbers and no modifier header.
    if (!hasHeaders && i + 1 === last && rarity === 'unique' && !sec.some((l) => /\d/.test(l))) return;
    for (const raw of sec) {
      const h = /^\{\s*(.*?)\s*\}$/.exec(raw);
      if (h) {
        kind = /implicit/i.test(h[1]) ? 'implicit' : 'explicit';
        continue;
      }
      let line = raw.replace(/\s+—\s+Unscalable Value$/i, '').replace(/\s*\((augmented|crafted|fractured|desecrated|enchant)\)$/i, '');
      const isRune = /\(rune\)$/i.test(line);
      const isImplicit = /\(implicit\)$/i.test(line);
      line = line.replace(/\s*\((rune|implicit)\)$/i, '');
      // "521(500-600)%": the value is the roll, the parentheses its range.
      let lo: number[] = [];
      let hi: number[] = [];
      line = line.replace(/([+-]?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_m, v: string, a: string, b: string) => {
        const [x, y] = [parseFloat(a), parseFloat(b)].sort((p, q) => p - q);
        lo.push(x);
        hi.push(y);
        return v;
      });
      if (lo.length) {
        const avg = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length;
        lineRanges[line] = { min: avg(lo), max: avg(hi) };
        lo = [];
        hi = [];
      }
      if (isRune) runes.push(line);
      else if (kind === 'implicit' || isImplicit) implicit.push(line);
      else explicit.push(line);
    }
  });
  return {
    slot: slot as FollowItem['slot'],
    name,
    base,
    rarity,
    mods: [...implicit, ...explicit],
    implicitCount: implicit.length,
    ...(runes.length ? { runes } : {}),
    ...(sockets ? { sockets } : {}),
    ...(Object.keys(lineRanges).length ? { lineRanges } : {}),
  };
}
