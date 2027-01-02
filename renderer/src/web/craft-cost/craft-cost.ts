// What a craft cost: the stacks the player copied before and after, plus the item at both ends. Pure (scripts/test-craft-cost.mjs).
import { translateHeader } from '../../parser/item-lang';
import { LEGACY_RANGE, dropReminders } from '../../parser/item-parser';
import { ROLL_RANGE, UNSCALABLE } from '../item-check/item-tiers-view';

export interface CraftStack {
  id: string;
  group: string;
  // English name, as the trade site writes it.
  text: string;
  image: string;
  n: number;
  // Divine per unit; null = no price.
  one: number | null;
}

export interface CraftRow extends Omit<CraftStack, 'n'> {
  start: number;
  // Added in the middle of the craft.
  bought: number;
  // Left to pay for purchases: not spent in the craft.
  paid: number;
  // Last quantity copied after the first; null = not copied again yet.
  now: number | null;
  // `now` was read before the final item: more may have been used since.
  early: boolean;
}

export interface Craft {
  id: string;
  at: number;
  // Item texts as the game copied them, in the game's language.
  before: string;
  after: string | null;
  done: boolean;
  rows: CraftRow[];
  // Quantities by id, as the stash tabs were read from the screen before the craft, all tabs together. Only what changes becomes a row.
  shelf?: Bag;
  tabs?: CraftTab[];
}

type Bag = Record<string, number>;

// How a stash tab is known again: a special one by its id, an ordinary one by the colours of the tab names (the open one is lighter) or by what is in it.
interface TabMark {
  key: string;
  strip?: number[];
  // 'column,row name' of each stack.
  layout?: string[];
}

export interface CraftTab extends TabMark {
  before: Bag;
  // Last reading after the first; null = not read again.
  now: Bag | null;
  // Ids read again after the finished item was copied.
  again: string[];
  // In more than one stack: a single copy does not say how many there are.
  many: string[];
  // Not certain in the first reading.
  unsure: string[];
  // Boxes nothing is known of.
  blind: number;
}

// One reading of a tab; stacks of the same currency are already together.
export interface TabReading extends TabMark {
  stacks: CraftStack[];
  many: string[];
  unsure: string[];
  blind: number;
}

export interface SpentRow {
  text: string;
  image: string;
  n: number;
  one: number | null;
}

export interface SavedCraft {
  id: string;
  at: number;
  before: string;
  // '' = finished without copying the item again.
  after: string;
  rows: SpentRow[];
  // In divine, typed by the player.
  base: number | null;
  sold: number | null;
}

const MAX_SAVED = 100;

// ---------- The item ----------

const HEAD = /^(?:Item Class|Rarity|Classe do Item|Raridade): /;
const field = (text: string, re: RegExp): string => re.exec(text)?.[1].trim() ?? '';

export interface ItemHead {
  itemClass: string;
  rarity: string;
  name: string;
  // '' when the name hides it (magic items carry the base inside the name).
  base: string;
  level: string;
}

const RARITY: Record<string, string> = { normal: 'normal', magic: 'magic', mágico: 'magic', rare: 'rare', raro: 'rare', unique: 'unique', único: 'unique' };

export function itemHead(text: string): ItemHead {
  const lines = clean(text).split('\n');
  const end = lines.findIndex((l) => l === SEP);
  const names = lines.slice(0, end < 0 ? lines.length : end).filter((l) => l && !HEAD.test(l));
  const rarity = RARITY[field(text, /^(?:Rarity|Raridade): (.+)$/m).toLowerCase()] ?? '';
  const plain = (s: string) => s.replace(/^Superior | Superior$/i, '');
  return {
    itemClass: field(text, /^(?:Item Class|Classe do Item): (.+)$/m),
    rarity,
    name: names[0] ?? '',
    base: plain(names[1] ?? (rarity === 'magic' ? '' : (names[0] ?? ''))),
    level: field(text, /^(?:Item Level|Nível do Item): (\d+)/m),
  };
}

// Crafting changes the name, the rarity and the mods; the class, the item level and the base stay.
export function sameItem(a: string, b: string): boolean {
  const x = itemHead(a);
  const y = itemHead(b);
  if (x.itemClass !== y.itemClass || (x.level && y.level && x.level !== y.level)) return false;
  if (x.base && y.base) return x.base === y.base;
  if (x.base) return y.name.includes(x.base);
  return !y.base || x.name.includes(y.base);
}

const SEP = '--------';
const WARNING = /^(?:You cannot use this item|Você não pode usar este item)\./;

// Without the "cannot use" warning, which comes in its own block before the name.
export function clean(text: string): string {
  const lines = text.replace(/[\r\u200b]/g, '').trim().split('\n').map((l) => l.trim());
  const at = lines.findIndex((l) => WARNING.test(l));
  if (at >= 0) lines.splice(at, lines[at + 1] === SEP ? 2 : 1);
  return lines.join('\n');
}

export interface ItemLine {
  text: string;
  // Not in the other item.
  changed: boolean;
}

export interface ItemRow {
  lines: ItemLine[];
  side: '' | 'prefix' | 'suffix';
  // 1 = the best, as the game writes it.
  tier: number | null;
  // 'fractured', 'rune'...: the label of the price check (price.tag.*).
  tag: string;
}

const TAGS = ['fractured', 'desecrated', 'crafted', 'implicit', 'rune', 'enchant', 'corrupted'];
const TAG_PT: Record<string, string> = { implícito: 'implicit', runa: 'rune', encantamento: 'enchant', melhoria: 'enchant', profanado: 'desecrated', criado: 'crafted', rompido: 'fractured', fraturado: 'fractured' };
const LINE_TAG = /\s\((implicit|rune|enchant|desecrated|crafted|fractured|implícito|runa|encantamento|melhoria|profanado|criado|rompido|fraturado)\)$/i;

// { Fractured Prefix Modifier "Slavedriver's" (Tier: 1) — Minion, Gem }
function modRow(header: string): ItemRow {
  const en = /Modifier|Enhancement/.test(header) ? header : translateHeader(header);
  const words = en.replace(/["(—].*/, '').toLowerCase();
  return {
    lines: [],
    side: words.includes('prefix') ? 'prefix' : words.includes('suffix') ? 'suffix' : '',
    tier: Number(/\(Tier: (\d+)\)/i.exec(en)?.[1]) || null,
    tag: TAGS.find((t) => words.includes(t)) ?? (words.includes('enhancement') ? 'enchant' : ''),
  };
}

// The blocks under the name, as the item card shows them: no mod headers, roll ranges or reminder texts.
function readBlocks(text: string): ItemRow[][] {
  const blocks: string[][] = [[]];
  for (const l of clean(text).split('\n')) {
    if (l === SEP) blocks.push([]);
    else if (l) blocks[blocks.length - 1].push(l);
  }
  return blocks
    .slice(1)
    .map((block) => {
      const rows: ItemRow[] = [];
      let mod: ItemRow | null = null;
      for (const l of dropReminders(block)) {
        if (l.startsWith('{') && l.endsWith('}')) {
          rows.push((mod = modRow(l)));
          continue;
        }
        const own = LINE_TAG.exec(l)?.[1].toLowerCase() ?? '';
        const line = { text: l.replace(LINE_TAG, '').replace(/ \(augmented\)$/, '').replace(UNSCALABLE, '').replace(ROLL_RANGE, '$1').replace(LEGACY_RANGE, ''), changed: false };
        if (mod) mod.lines.push(line);
        else rows.push({ lines: [line], side: '', tier: null, tag: TAG_PT[own] ?? own });
      }
      return rows.filter((r) => r.lines.length);
    })
    .filter((b) => b.length);
}

// `other` marks what the craft changed.
export function itemBlocks(text: string, other: string): ItemRow[][] {
  const known = new Set(readBlocks(other).flatMap((b) => b.flatMap((r) => r.lines.map((l) => l.text))));
  return readBlocks(text).map((b) => b.map((r) => ({ ...r, lines: r.lines.map((l) => ({ ...l, changed: !known.has(l.text) })) })));
}

// ---------- The craft ----------

export const newCraft = (text: string, at: number): Craft => ({ id: String(at), at, before: clean(text), after: null, done: false, rows: [] });

export const isActive = (c: Craft | null): c is Craft => !!c && !c.done;

// What there was for the craft.
export const hadOf = (r: CraftRow): number => r.start + r.bought - r.paid;

export const spentOf = (r: CraftRow): number | null => (r.now === null ? null : Math.max(0, hadOf(r) - r.now));

export const pendingRows = (c: Craft): number => c.rows.filter((r) => r.now === null || r.early).length;

// Tabs read before the craft with something not read again after it.
export const tabsLeft = (c: Craft): number => (c.tabs ?? []).filter((t) => Object.entries(t.before).some(([id, n]) => n > 0 && !t.again.includes(id))).length;

// The copy of one stack says nothing about the others.
export const isSpread = (c: Craft, id: string): boolean => (c.tabs ?? []).some((t) => t.many.includes(id)) || (c.tabs ?? []).filter((t) => (t.now ?? t.before)[id] > 0).length > 1;

// A stack copied by hand, or a tab read.
export const hasRecord = (c: Craft): boolean => c.rows.length > 0 || !!c.tabs?.length;

// The item was copied again and every stack was read.
export const isComplete = (c: Craft): boolean => c.after !== null && hasRecord(c) && !pendingRows(c) && !tabsLeft(c);

export type StackResult = 'recorded' | 'bought' | 'read' | 'equal' | 'late' | 'more';

// A purchase before the end makes an earlier reading old; at the end the stack was copied after it.
const again = (c: Craft, r: CraftRow): number | null => (c.after === null ? null : r.now);

// What the screen showed of this stack before the craft.
function fromShelf(c: Craft, { n: _n, ...kind }: CraftStack): CraftRow | undefined {
  const start = c.shelf?.[kind.id];
  return start === undefined ? undefined : { ...kind, start, bought: 0, paid: 0, now: null, early: false };
}

// What the player says about a currency that only the reading has: it becomes a row.
export function withRow(c: Craft, kind: Omit<CraftStack, 'n'>): Craft {
  const row = c.rows.some((r) => r.id === kind.id) ? undefined : fromShelf(c, { ...kind, n: 0 });
  return row ? { ...c, rows: [...c.rows, row] } : c;
}

// Said by the player after the finished item was copied: no tab has to be read again for it.
export const markRead = (c: Craft, id: string): Craft =>
  c.after === null || !c.tabs ? c : { ...c, tabs: c.tabs.map((t) => (t.before[id] === undefined || t.again.includes(id) ? t : { ...t, again: [...t.again, id] })) };

// The usual ones first.
const PAY_WITH = ['divine', 'exalted', 'chaos'];

export function payersOf(c: Craft, bought: string): string[] {
  const rows = c.rows.filter((r) => hadOf(r) > 0).map((r) => r.id);
  const shelf = Object.entries(c.shelf ?? {}).flatMap(([id, n]) => (n > 0 && !c.rows.some((r) => r.id === id) ? [id] : []));
  const ids = [...rows, ...shelf].filter((id) => id !== bought);
  return [...PAY_WITH.filter((id) => ids.includes(id)), ...ids.filter((id) => !PAY_WITH.includes(id))];
}

// The game draws the strip always the same: two readings of a tab gave 0, two different tabs 26.
const SAME_STRIP = 6;
const SAME_LAYOUT = 0.8;
const MIN_LAYOUT = 3;

const sameStrip = (a: number[] = [], b: number[] = []): boolean => a.length > 0 && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= SAME_STRIP);

// The names moved, or the mouse was on them.
function sameLayout(a: string[] = [], b: string[] = []): boolean {
  const both = a.filter((x) => b.includes(x)).length;
  return both >= MIN_LAYOUT && both >= SAME_LAYOUT * Math.max(a.length, b.length);
}

// Nothing in common: another tab, whose name is not on the strip.
const isOther = (a: string[] = [], b: string[] = []): boolean => a.length >= MIN_LAYOUT && b.length >= MIN_LAYOUT && !a.some((x) => b.some((y) => x.replace(/^\S+ /, '') === y.replace(/^\S+ /, '')));

const OLD_TAB = 'old';

function findTab(c: Craft, r: TabReading): CraftTab | undefined {
  const tabs = c.tabs ?? [];
  // Read by the version that kept no tabs: only special ones could be.
  if (r.key) return tabs.find((t) => t.key === r.key) ?? tabs.find((t) => t.key === OLD_TAB && r.stacks.some((s) => t.before[s.id] !== undefined));
  return tabs.find((t) => !t.key && sameStrip(t.strip, r.strip) && !isOther(t.layout, r.layout)) ?? tabs.find((t) => !t.key && sameLayout(t.layout, r.layout));
}

const totalOf = (tabs: readonly CraftTab[], id: string): number => tabs.reduce((sum, t) => sum + ((t.now ?? t.before)[id] ?? 0), 0);

function withTabs(c: Craft, tabs: CraftTab[]): Craft {
  const shelf: Bag = {};
  for (const t of tabs) for (const [id, n] of Object.entries(t.before)) shelf[id] = (shelf[id] ?? 0) + n;
  return { ...c, tabs, shelf };
}

export type ReadingResult = 'first' | 'read' | 'same' | 'unread';

// Before the craft: what the tab holds joins what the others hold.
function firstReading(c: Craft, r: TabReading): Craft {
  const before: Bag = {};
  const now: Bag = {};
  let rows = c.rows;
  for (const s of r.stacks) {
    const row = rows.find((x) => x.id === s.id);
    before[s.id] = now[s.id] = s.n;
    if (!row) continue;
    const put = (next: Partial<CraftRow>) => (rows = rows.map((x) => (x === row ? { ...x, ...next } : x)));
    if (c.shelf?.[s.id] !== undefined) put({ start: row.start + s.n, now: row.now === null ? null : row.now + s.n });
    // Copied by hand before: some was already used, or that was only one of the stacks.
    else if (s.n < hadOf(row)) {
      before[s.id] = hadOf(row);
      put({ now: s.n, early: true });
    } else if (row.now === null && !row.bought && !row.paid) put({ start: s.n });
  }
  const { stacks, ...mark } = r;
  const used = stacks.some((s) => before[s.id] !== now[s.id]);
  return withTabs({ ...c, rows }, [...(c.tabs ?? []), { ...mark, before, now: used ? now : null, again: [] }]);
}

// A whole stash tab read from the screen.
export function addReading(c: Craft, r: TabReading): { craft: Craft; result: ReadingResult; more: string[] } {
  const ended = c.after !== null;
  const tab = findTab(c, r);
  if (!tab && !ended) return { craft: firstReading(c, r), result: 'first', more: [] };
  const byId = new Map(r.stacks.map((s) => [s.id, s]));
  const more: string[] = [];
  const add = (into: Craft, s: CraftStack): Craft => {
    const { craft, result } = addStack(into, s);
    if (result === 'more') more.push(s.text);
    return craft;
  };
  // Copied by hand, and in no tab read before.
  const byHand = (into: Craft): Craft => r.stacks.filter((s) => c.shelf?.[s.id] === undefined && c.rows.some((x) => x.id === s.id)).reduce(add, into);
  if (!tab) {
    const craft = byHand(c);
    return { craft, result: craft === c ? 'unread' : 'read', more };
  }

  const was = tab.now ?? tab.before;
  const before = { ...tab.before };
  const now = { ...was };
  const read: string[] = [];
  for (const id of new Set([...Object.keys(was), ...byId.keys()])) {
    const stack = byId.get(id);
    if (r.unsure.includes(id)) continue;
    // Not certain the first time, and nothing was used since.
    if (before[id] === undefined && stack && tab.unsure.includes(id) && !ended && !tab.now) before[id] = stack.n;
    if (before[id] === undefined) continue;
    // A stack used up leaves its box empty in an ordinary tab; a special one always shows its boxes.
    const n = stack?.n ?? (r.key ? null : 0);
    // It may be in one of the boxes that could not be read.
    if (n === null || (n < (was[id] ?? 0) && r.blind > tab.blind)) continue;
    now[id] = n;
    read.push(id);
  }
  const moved = read.some((id) => now[id] !== (was[id] ?? before[id]));
  const again = ended ? [...new Set([...tab.again, ...read])] : tab.again;
  const { stacks: _stacks, unsure: _unsure, blind: _blind, many, ...mark } = r;
  const next: CraftTab = { ...tab, ...mark, before, now: moved || tab.now ? now : null, again, many: [...new Set([...tab.many, ...many])] };
  const learnt = Object.keys(before).length > Object.keys(tab.before).length;
  const tabs = (c.tabs ?? []).map((t) => (t === tab ? next : t));
  let craft = withTabs(c, tabs);
  for (const id of read) {
    const n = totalOf(tabs, id);
    const row = craft.rows.find((x) => x.id === id);
    const stack = byId.get(id);
    if (!row && n === craft.shelf![id]) continue;
    // Gone from the tab and in no row yet: the caller fills in what it is.
    craft = add(craft, row ? { ...row, n } : (stack && { ...stack, n }) ?? { id, group: '', text: '', image: '', n, one: null });
    // The same currency is in a tab still to be read again.
    const waits = ended && tabs.some((t) => t.before[id] > 0 && !t.again.includes(id));
    if (waits) craft = { ...craft, rows: craft.rows.map((x) => (x.id === id ? { ...x, early: true } : x)) };
  }
  craft = byHand(craft);
  const changed = ended || moved || learnt || craft.rows.some((x, i) => x !== c.rows[i]);
  return changed ? { craft, result: 'read', more } : { craft: c, result: 'same', more };
}

// First copy = what the player had; the next ones = what is left. `buy`: this stack was bought in the middle of the craft.
export function addStack(c: Craft, s: CraftStack, buy = false): { craft: Craft; result: StackResult } {
  const { n, ...kind } = s;
  const row0 = c.rows.find((r) => r.id === s.id);
  const old = row0 ?? fromShelf(c, s);
  const put = (row: CraftRow): Craft => ({ ...c, rows: row0 ? c.rows.map((r) => (r === row0 ? row : r)) : [...c.rows, row] });
  if (buy) return { craft: put(old ? { ...old, bought: old.bought + n, now: again(c, old) } : { ...kind, start: 0, bought: n, paid: 0, now: null, early: false }), result: 'bought' };
  if (!old) return c.after === null ? { craft: put({ ...kind, start: n, bought: 0, paid: 0, now: null, early: false }), result: 'recorded' } : { craft: c, result: 'late' };
  // The same copy twice in a row says nothing before the craft ends.
  if (c.after === null && old.now === null && n === hadOf(old)) return { craft: c, result: 'equal' };
  return { craft: put({ ...old, now: n, early: c.after === null }), result: n > hadOf(old) ? 'more' : 'read' };
}

// The purchase took `n` of this stack.
export const payWith = (c: Craft, id: string, n: number): Craft => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, paid: r.paid + n, now: again(c, r) } : r)) });

// The purchase just copied was of `n`, not of `copied`. null = not possible.
export function rebuy(c: Craft, id: string, copied: number, n: number): Craft | null {
  const row = c.rows.find((r) => r.id === id);
  const bought = (row?.bought ?? 0) + n - copied;
  if (!row || !Number.isInteger(n) || n <= 0 || bought < 0 || row.start + bought < row.paid) return null;
  return n === copied ? c : { ...c, rows: c.rows.map((r) => (r === row ? { ...r, bought } : r)) };
}

// Typed by the player.
export function editRow(c: Craft, id: string, start: number, bought: number, now: number | null): Craft {
  const had = start + bought;
  const row = c.rows.find((r) => r.id === id);
  const whole = [start, bought, now ?? 0].every((n) => Number.isInteger(n) && n >= 0);
  if (!row || !whole || had < row.paid || (now ?? 0) > had - row.paid || (c.done && now === null)) return c;
  if (start === row.start && bought === row.bought && now === row.now && !row.early) return c;
  return { ...c, rows: c.rows.map((r) => (r === row ? { ...r, start, bought, now, early: c.after === null && now !== null } : r)) };
}

// No stack left to copy; a second click takes the mark back.
export const toggleEmpty = (c: Craft, id: string): Craft => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, now: r.now === 0 && !r.early ? null : 0, early: false } : r)) });

// Finished by the player: a stack that was not copied again was not used, one read along the way keeps its last copy.
export const settle = (c: Craft): Craft => ({ ...c, done: true, rows: c.rows.map((r) => ({ ...r, now: r.now ?? hadOf(r), early: false })) });

// Out of the tabs too, or the next reading would bring it back.
export function removeRow(c: Craft, id: string): Craft {
  const next = { ...c, rows: c.rows.filter((r) => r.id !== id) };
  const without = (bag: Bag): Bag => Object.fromEntries(Object.entries(bag).filter(([k]) => k !== id));
  const others = (ids: string[]): string[] => ids.filter((k) => k !== id);
  return c.tabs ? withTabs(next, c.tabs.map((t) => ({ ...t, before: without(t.before), now: t.now && without(t.now), again: others(t.again), many: others(t.many), unsure: others(t.unsure) }))) : next;
}

// In divine; `unpriced` = kinds left out of the total.
export function costOf(rows: readonly { n: number; one: number | null }[]): { div: number; unpriced: number } {
  let div = 0;
  let unpriced = 0;
  for (const r of rows) {
    if (!r.n) continue;
    if (r.one === null) unpriced++;
    else div += r.one * r.n;
  }
  return { div, unpriced };
}

export const spentRows = (c: Craft): SpentRow[] => c.rows.map((r) => ({ text: r.text, image: r.image, n: spentOf(r) ?? 0, one: r.one })).filter((r) => r.n > 0);

export function saveCraft(list: SavedCraft[], c: Craft): SavedCraft[] {
  // Corrected after it was saved: the prices the player wrote down stay.
  const old = list.find((s) => s.id === c.id);
  const saved: SavedCraft = { id: c.id, at: c.at, before: c.before, after: c.after ?? '', rows: spentRows(c), base: old?.base ?? null, sold: old?.sold ?? null };
  return [saved, ...list.filter((s) => s.id !== c.id)].slice(0, MAX_SAVED);
}

// ---------- Saved by an older version or damaged: only what is whole comes back ----------

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const amount = (v: unknown): number | null => (isCount(v) && v > 0 ? v : null);

const isBag = (v: unknown): v is Bag => !!v && typeof v === 'object' && Object.values(v).every(isCount);
const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string');
const isTab = (t: CraftTab | null): boolean => !!t && typeof t.key === 'string' && isBag(t.before) && (t.now === null || isBag(t.now)) && isIds(t.again) && isIds(t.many) && isIds(t.unsure) && isCount(t.blind);

function parse<T>(raw: string | null): Partial<T> | null {
  try {
    const v = JSON.parse(raw ?? 'null');
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

export function readCraft(raw: string | null): Craft | null {
  const v = parse<Craft>(raw);
  if (!v || typeof v.id !== 'string' || !isCount(v.at) || typeof v.before !== 'string' || !Array.isArray(v.rows)) return null;
  const rows = v.rows
    .filter((r) => !!r && [r.id, r.group, r.text].every((s) => typeof s === 'string') && isCount(r.start) && isCount(r.bought))
    .map((r) => ({ ...r, image: String(r.image ?? ''), paid: isCount(r.paid) ? r.paid : 0, now: isCount(r.now) ? r.now : null, one: amount(r.one), early: isCount(r.now) && (typeof r.early === 'boolean' ? r.early : typeof v.after !== 'string') }));
  const craft: Craft = { id: v.id, at: v.at, before: v.before, after: typeof v.after === 'string' ? v.after : null, done: v.done === true, rows };
  if (Array.isArray(v.tabs) && v.tabs.every(isTab)) return withTabs(craft, v.tabs);
  // Read by the version that kept no tabs.
  return isBag(v.shelf) ? withTabs(craft, [{ key: OLD_TAB, before: v.shelf, now: null, again: [], many: [], unsure: [], blind: 0 }]) : craft;
}

export function readHistory(raw: string | null): SavedCraft[] {
  const v = parse<SavedCraft[]>(raw);
  if (!Array.isArray(v)) return [];
  return (v as (SavedCraft | null)[])
    .filter((c): c is SavedCraft => !!c && typeof c.id === 'string' && isCount(c.at) && typeof c.before === 'string' && typeof c.after === 'string' && Array.isArray(c.rows))
    .map((c) => ({ ...c, base: amount(c.base), sold: amount(c.sold), rows: c.rows.filter((r) => !!r && typeof r.text === 'string' && isCount(r.n)).map((r) => ({ text: r.text, image: String(r.image ?? ''), n: r.n, one: amount(r.one) })) }));
}
