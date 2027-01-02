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
  // Quantities by id, as the stash tabs were read from the screen before the craft. Only what changes becomes a row.
  shelf?: Record<string, number>;
  // Of those, the ones read again after the finished item was copied.
  again?: string[];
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

// Everything the screen showed before the craft was read again: another tab may still be missing.
const shelfRead = (c: Craft): boolean => Object.entries(c.shelf ?? {}).every(([id, n]) => !n || !!c.again?.includes(id));

// The item was copied again and every stack was read.
export const isComplete = (c: Craft): boolean => c.after !== null && c.rows.length > 0 && !pendingRows(c) && shelfRead(c);

export type StackResult = 'recorded' | 'bought' | 'read' | 'equal' | 'late' | 'more';

// A purchase before the end makes an earlier reading old; at the end the stack was copied after it.
const again = (c: Craft, r: CraftRow): number | null => (c.after === null ? null : r.now);

// What the screen showed of this stack before the craft.
function fromShelf(c: Craft, { n: _n, ...kind }: CraftStack): CraftRow | undefined {
  const start = c.shelf?.[kind.id];
  return start === undefined ? undefined : { ...kind, start, bought: 0, paid: 0, now: null, early: false };
}

// Purchases are paid with these: they are rows from the start.
const PAY_WITH = ['divine', 'exalted', 'chaos'];

// The stacks of a reading the craft needs: what changed, and what already has a row.
export function readingUse(c: Craft, stacks: readonly { id: string; n: number }[]): { first: boolean; ids: string[] } {
  const rows = new Map(c.rows.map((r) => [r.id, hadOf(r)]));
  const shelf = c.shelf ?? {};
  const moved = stacks.filter((s) => (rows.get(s.id) ?? shelf[s.id] ?? s.n) !== s.n).map((s) => s.id);
  // Nothing moved yet, or a tab not read before: still the "before".
  const first = c.after === null && !moved.length && stacks.some((s) => shelf[s.id] === undefined);
  const use = first ? stacks.filter((s) => PAY_WITH.includes(s.id) && s.n > 0 && !rows.has(s.id)).map((s) => s.id) : [...moved.filter((id) => !rows.has(id)), ...stacks.filter((s) => rows.has(s.id)).map((s) => s.id)];
  return { first, ids: use };
}

// A whole stash tab read from the screen. `stacks` carries the price only of what readingUse() asked for.
export function addReading(c: Craft, stacks: readonly CraftStack[]): { craft: Craft; result: 'first' | 'read' | 'same'; more: string[] } {
  const { first, ids } = readingUse(c, stacks);
  const use = stacks.filter((s) => ids.includes(s.id));
  if (first) {
    const shelf = { ...Object.fromEntries(stacks.map((s) => [s.id, s.n])), ...c.shelf };
    return { craft: { ...c, shelf, rows: [...c.rows, ...use.flatMap((s) => fromShelf({ ...c, shelf }, s) ?? [])] }, result: 'first', more: [] };
  }
  let craft = c.after !== null && c.shelf ? { ...c, again: [...new Set([...(c.again ?? []), ...stacks.map((s) => s.id)])] } : c;
  const more: string[] = [];
  for (const s of use) {
    const r = addStack(craft, s);
    craft = r.craft;
    if (r.result === 'more') more.push(s.text);
  }
  return { craft, result: craft === c ? 'same' : 'read', more };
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

export const removeRow = (c: Craft, id: string): Craft => ({ ...c, rows: c.rows.filter((r) => r.id !== id) });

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
  const again = Array.isArray(v.again) ? { again: v.again.filter((id: unknown) => typeof id === 'string') } : {};
  const shelf = v.shelf && typeof v.shelf === 'object' && Object.values(v.shelf).every(isCount) ? { shelf: v.shelf } : {};
  return { id: v.id, at: v.at, before: v.before, after: typeof v.after === 'string' ? v.after : null, done: v.done === true, rows, ...shelf, ...again };
}

export function readHistory(raw: string | null): SavedCraft[] {
  const v = parse<SavedCraft[]>(raw);
  if (!Array.isArray(v)) return [];
  return (v as (SavedCraft | null)[])
    .filter((c): c is SavedCraft => !!c && typeof c.id === 'string' && isCount(c.at) && typeof c.before === 'string' && typeof c.after === 'string' && Array.isArray(c.rows))
    .map((c) => ({ ...c, base: amount(c.base), sold: amount(c.sold), rows: c.rows.filter((r) => !!r && typeof r.text === 'string' && isCount(r.n)).map((r) => ({ text: r.text, image: String(r.image ?? ''), n: r.n, one: amount(r.one) })) }));
}
