// Types and pure helpers for the hourly Currency Exchange history (status repo file) and the league start list.
export const DIVINE_ID = 'Metadata/Items/Currency/CurrencyModValues';
export const EXALTED_ID = 'Metadata/Items/Currency/CurrencyAddModToRare';

export type Verdict = 'strong' | 'watch' | 'steady' | 'falling' | 'risky';

export interface EcoItem {
  id: string;
  n: string;
  c: string;
  img: string;
  // Price in Exalted now, changes as fractions (0.1 = +10%), units traded per hour and their value in Exalted.
  p: number;
  c24: number | null;
  c7: number | null;
  c30: number | null;
  vh: number;
  vx: number;
  // 60 blocks of 12 h (30 days): price and units per hour.
  s: (number | null)[];
  sv: number[];
  score: number;
  verdict: Verdict;
  conf: number;
  up: number;
  refs: number;
}

export interface EcoPair {
  item: string;
  cur: string;
  buy: number;
  sell: number;
  m: number;
  vh: number;
  vx: number;
  hits: number;
  seen: number;
  conf: number;
}

export interface EcoLoop {
  steps: string[];
  amounts: number[];
  gain: number;
  conf: number;
}

export interface EcoSummary {
  v: number;
  league: string;
  hour: number;
  updated: string;
  div: number | null;
  chaos: number | null;
  items: EcoItem[];
  pairs: EcoPair[];
  loops: EcoLoop[];
}

export interface LeagueStartPer {
  d1: number;
  d7: number;
  chg: number;
  vx: number;
}

export interface LeagueStartItem {
  id: string;
  name: string;
  cat: string;
  img: string;
  per: (LeagueStartPer | null)[];
  avg: number;
  up: number;
  of: number;
  vol: 'low' | 'mid' | 'high';
}

export interface LeagueStartData {
  generated: string;
  days: number;
  // Divine price in Exalted on day 1 and day 7 of each league.
  leagues: { name: string; start: number; div1: number | null; div7: number | null }[];
  items: LeagueStartItem[];
}

export interface LeagueStartOpts {
  mode: 'avg' | 'last';
  dir: 'buy' | 'sell';
  minVol: 'low' | 'mid' | 'high';
}

export interface LeagueStartRow {
  item: LeagueStartItem;
  // Prices in Exalted at each day's Divine rate (averaged over the leagues picked); change measured in Divine.
  d1: number;
  d7: number;
  div1: number | null;
  div7: number | null;
  chg: number;
}

const VOL_RANK = { low: 0, mid: 1, high: 2 } as const;

// "Buy early" = what rose the most; "sell early" = what fell the most.
export function rankLeagueStart(data: Pick<LeagueStartData, 'items' | 'leagues'>, o: LeagueStartOpts): LeagueStartRow[] {
  const rows: LeagueStartRow[] = [];
  const lastIdx = data.leagues.length - 1;
  for (const item of data.items) {
    if (VOL_RANK[item.vol] < VOL_RANK[o.minVol]) continue;
    const idx = item.per.map((x, i) => (x && (o.mode === 'avg' || i === lastIdx) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const mean = (f: (i: number) => number | null) => {
      const v = idx.map(f).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const div1 = mean((i) => data.leagues[i]?.div1 ?? null);
    const div7 = mean((i) => data.leagues[i]?.div7 ?? null);
    // Each league's price in Divine, shown back in Exalted at the average rate of that day.
    const inDiv = (i: number, k: 'd1' | 'd7') => {
      const rate = k === 'd1' ? data.leagues[i]?.div1 : data.leagues[i]?.div7;
      return rate ? item.per[i]![k] / rate : null;
    };
    const d1 = div1 ? (mean((i) => inDiv(i, 'd1')) ?? 0) * div1 : (mean((i) => item.per[i]!.d1) ?? 0);
    const d7 = div7 ? (mean((i) => inDiv(i, 'd7')) ?? 0) * div7 : (mean((i) => item.per[i]!.d7) ?? 0);
    // Geometric mean of the changes: one wild league does not decide the order.
    const chg = Math.exp(idx.reduce((a, i) => a + Math.log(1 + Math.max(item.per[i]!.chg, -0.99)), 0) / idx.length) - 1;
    rows.push({ item, d1, d7, div1, div7, chg });
  }
  return rows.sort((a, b) => (o.dir === 'buy' ? b.chg - a.chg : a.chg - b.chg));
}

// Prices worth a Divine or more read better in Divine; the Divine itself stays in Exalted.
export function priceIn(pEx: number, divEx: number | null, id = ''): { value: number; unit: 'ex' | 'div' } {
  if (!divEx || id === DIVINE_ID || pEx < divEx) return { value: pEx, unit: 'ex' };
  return { value: pEx / divEx, unit: 'div' };
}

export function filterItems<T extends { n: string; c: string }>(items: T[], f: { cat: string; text: string }): T[] {
  const q = f.text.trim().toLowerCase();
  return items.filter((i) => (!f.cat || i.c === f.cat) && (!q || i.n.toLowerCase().includes(q)));
}
