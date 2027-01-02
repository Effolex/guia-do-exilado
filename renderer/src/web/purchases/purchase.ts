// Price the seller asked, as the game writes it in the copied text. Pure (scripts/test-purchases.mjs).
import type { Purchase } from '../../../../ipc/models';
import { currencyPicture } from '../economy/economy-trade';

export interface AskingPrice {
  amount: number;
  // Trade site id: "divine", "greater-exalted-orb".
  currency: string;
}

const NOTE = /^(?:Note|Nota): ~(?:b\/o|price) (\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))? ([a-z][a-z0-9-]*)$/m;
const STACK = /^(?:Stack Size|Tamanho da Pilha): ([\d.,]+)/m;

const plain = (text: string): string => text.replace(/[\r\u200b]/g, '').replace(/[ \t]+$/gm, '').trim();

// null = no price in the text: the item is not for sale.
export function askingPrice(text: string): AskingPrice | null {
  const t = plain(text);
  const m = NOTE.exec(t);
  if (!m) return null;
  const per = m[2] === undefined ? 0 : Number(m[2]);
  // "3/10" = 3 for every 10 units of the stack.
  const stack = Number(STACK.exec(t)?.[1].replace(/\D/g, '')) || 1;
  const amount = m[2] === undefined ? Number(m[1]) : Math.round((Number(m[1]) / per) * stack * 100) / 100;
  return Number.isFinite(amount) && amount > 0 ? { amount, currency: m[3] } : null;
}

export const sameCopy = (a: string, b: string): boolean => plain(a) === plain(b);

// The price has its own place on the screen.
export const withoutNote = (text: string): string => plain(text).replace(/\n-{8}\n(?:Note|Nota): [^\n]*$/, '');

// Official name and local picture of a currency id; the icon list ignores apostrophes, so the id itself finds the rest.
export function payPicture(id: string, lookup: (name: string) => string): { icon: string; name: string } {
  const known = currencyPicture(id, lookup);
  if (known.name) return known;
  const words = id.replace(/-/g, ' ');
  return { icon: lookup(words), name: words.replace(/\b[a-z]/g, (c) => c.toUpperCase()) };
}

// In divine; `unpriced` = purchases left out of the total.
export function totalSpent(list: readonly Purchase[]): { div: number; unpriced: number } {
  const priced = list.filter((p) => p.one !== null);
  return { div: priced.reduce((sum, p) => sum + p.amount * p.one!, 0), unpriced: list.length - priced.length };
}
