import type { HotkeyId } from '../ui/hotkey-state';
import { FIX_FLOWS, flowTextKeys } from './help-fix';
import { LISTED_HOTKEYS } from './help-hotkeys';
import { blockText, plain } from './help-text';
import { GAME_TOPICS, slidesOf } from './help-topics';
import type { HelpSection } from './help-types';

export interface HelpHit {
  icon: string;
  title: string;
  snippet: string;
  // Exactly one of these says what the hit opens.
  topic?: string;
  flow?: string;
  key?: HotkeyId;
}

export interface HelpSearchContext {
  t: (key: string) => string;
  hotkeys: Readonly<Partial<Record<HotkeyId, string>>>;
  // The player's key as text, for snippets.
  keyText: (id: string) => string;
  sections: readonly HelpSection[];
}

// Shorter queries match almost everything.
export const MIN_QUERY = 2;
const foldText = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function searchHelp(query: string, { t, hotkeys, keyText, sections }: HelpSearchContext): HelpHit[] {
  const q = foldText(query.trim());
  if (q.length < MIN_QUERY) return [];
  const find = (texts: readonly string[]) => texts.map((x) => plain(x, keyText)).find((x) => x && foldText(x).includes(q));

  const keys = LISTED_HOTKEYS.map((id): HelpHit => ({ icon: 'keyboard', title: t('help.hk.' + id), snippet: hotkeys[id] || t('help.unset'), key: id })).filter(
    (h) => foldText(h.title).includes(q) || foldText(hotkeys[h.key!] ?? '') === q,
  );
  const app = sections.flatMap((s): HelpHit[] => {
    const snippet = find([s.title, s.short, s.intro, ...s.blocks.map(blockText)]);
    return snippet ? [{ icon: s.icon, title: s.title, snippet, topic: s.id }] : [];
  });
  const game = GAME_TOPICS.flatMap((g): HelpHit[] => {
    const slides = slidesOf(g.id).flatMap((s) => [`start2.${s.id}.title`, `start2.${s.id}.text`, ...s.points.flatMap((p) => [`start2.${s.id}.${p.id}.t`, `start2.${s.id}.${p.id}.d`])]);
    const snippet = find(['start2.topic.' + g.id, ...slides].map(t));
    return snippet ? [{ icon: 'book', title: t('start2.topic.' + g.id), snippet, topic: g.id }] : [];
  });
  const problems = FIX_FLOWS.flatMap((f): HelpHit[] => {
    const snippet = find(flowTextKeys(f).map(t));
    return snippet ? [{ icon: f.icon, title: t(f.title), snippet, flow: f.id }] : [];
  });
  return [...keys, ...app, ...game, ...problems];
}
