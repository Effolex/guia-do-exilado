import type { HotkeyId } from '../ui/hotkey-state';

// Big cards on the Start here page and at the top of "All hotkeys"; not repeated in the groups below.
export const TOP_HOTKEYS: readonly HotkeyId[] = ['priceLocked', 'omnikey', 'regexMenu', 'toggleHud', 'passiveTree'];

export interface HotkeyRow {
  // i18n key: the row name on screen. Two keys on one row are a pair (previous/next, up/down).
  label: string;
  keys: readonly HotkeyId[];
}

export interface HotkeyGroup {
  id: string;
  // Read inside an open overlay: one key, no modifiers.
  single?: true;
  rows: readonly HotkeyRow[];
}

const one = (...ids: HotkeyId[]): HotkeyRow[] => ids.map((id) => ({ label: 'help.hk.' + id, keys: [id] }));
const buyer = (id: HotkeyId, name: string): HotkeyRow => ({ label: 'help.buyer.' + name, keys: [id] });
const pair = (name: string, a: HotkeyId, b: HotkeyId): HotkeyRow => ({ label: 'help.pair.' + name, keys: [a, b] });

// One list per column; with the cards above, every key of the config appears once (scripts/test-help.mjs).
export const HOTKEY_COLUMNS: readonly (readonly HotkeyGroup[])[] = [
  [
    { id: 'items', rows: one('priceCheck', 'pobCompare', 'macroMenu', 'hideout') },
    { id: 'build', rows: one('followBuild', 'runeshape', 'rewardsScan') },
    { id: 'stream', rows: one('whiteboard') },
  ],
  [
    { id: 'campaign', rows: one('openGuide', 'guideHold', 'zoneLayouts', 'next', 'prev', 'pause') },
    { id: 'overlay', single: true, rows: [pair('gems', 'gemSetPrev', 'gemSetNext'), pair('tree', 'treePrev', 'treeNext'), pair('zoom', 'treeZoomOut', 'treeZoomIn')] },
  ],
  [
    { id: 'trade', rows: one('stashPrices', 'liveSearch') },
    {
      id: 'buyer',
      rows: [buyer('lastWhisperInvite', 'invite'), buyer('lastWhisperTrade', 'trade'), buyer('lastWhisperHideout', 'hideout'), buyer('lastWhisperThanks', 'thanks')],
    },
    { id: 'move', single: true, rows: [pair('vertical', 'treeUp', 'treeDown'), pair('horizontal', 'treeLeft', 'treeRight')] },
  ],
];

// Listed only when experimental.json turns the feature on (bridge.rewardsScan.available).
const EXPERIMENTAL_HOTKEYS: ReadonlySet<HotkeyId> = new Set<HotkeyId>(['rewardsScan']);

export function hotkeyColumns(experimental: boolean): readonly (readonly HotkeyGroup[])[] {
  if (experimental) return HOTKEY_COLUMNS;
  return HOTKEY_COLUMNS.map((col) => col.map((g) => ({ ...g, rows: g.rows.filter((r) => !r.keys.some((k) => EXPERIMENTAL_HOTKEYS.has(k))) })));
}

const keysOf = (groups: readonly HotkeyGroup[]): HotkeyId[] => groups.flatMap((g) => g.rows.flatMap((r) => r.keys));
export const LISTED_HOTKEYS: readonly HotkeyId[] = [...TOP_HOTKEYS, ...keysOf(hotkeyColumns(false).flat())];
// Keys that work over the game, without the ones read inside an open overlay.
export const GAME_HOTKEYS: readonly HotkeyId[] = [...TOP_HOTKEYS, ...keysOf(hotkeyColumns(false).flat().filter((g) => !g.single))];

// Windows reports a refused key the way Electron names it; the config may differ in case.
export function hasConflict(key: string, conflicts: readonly string[]): boolean {
  const k = key.toLowerCase();
  return !!k && conflicts.some((c) => c.toLowerCase() === k);
}
