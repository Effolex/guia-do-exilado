import { BEGINNER_SLIDES, type BeginnerSlide } from './beginner-slides';
import { HELP_PT } from './help-content.pt';

export interface GameTopic {
  readonly id: BeginnerSlide['topic'];
  readonly img: string;
  readonly portrait?: true;
}

// Texts live in i18n as start2.topic.<id> and help.game.<id>.
export const GAME_TOPICS: readonly GameTopic[] = [
  { id: 'classes', img: 'builds/lich.webp', portrait: true },
  { id: 'gems', img: 'icons/quest/Uncut_Skill_Gem.webp' },
  { id: 'defences', img: 'icons/bases/BodyStr01.webp' },
  { id: 'currency', img: 'icons/ninja/currency-divine.png' },
  { id: 'flasks', img: 'icons/bases/FlaskLife01.webp' },
];

export const slidesOf = (topic: string): readonly BeginnerSlide[] => BEGINNER_SLIDES.filter((s) => s.topic === topic);

export type HelpTarget = { view: 'home' } | { view: 'keys' } | { view: 'topic'; id: string } | { view: 'fix'; flow: string };

const TOPIC_IDS: ReadonlySet<string> = new Set([...GAME_TOPICS.map((g) => g.id), ...HELP_PT.map((s) => s.id)]);

// ?s=<topic> · ?v=keys · ?v=fix&p=<problem>; anything else is the Start here page.
export function helpTarget(get: (param: string) => string | null): HelpTarget {
  const topic = get('s');
  if (topic && TOPIC_IDS.has(topic)) return { view: 'topic', id: topic };
  if (get('v') === 'keys') return { view: 'keys' };
  if (get('v') === 'fix') return { view: 'fix', flow: get('p') ?? '' };
  return { view: 'home' };
}
