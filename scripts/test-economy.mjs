// Usage: npm run test:economy
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import Module, { registerHooks } from 'node:module';
import * as m from '../dataParser/status-economy/economy-math.mjs';
import { readState } from '../dataParser/status-economy/economy-hourly.mjs';

registerHooks({
  resolve: (spec, ctx, next) => (/^\.\.?\//.test(spec) && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const view = await import('../renderer/src/web/economy/economy-history.ts');
const trade = await import('../renderer/src/web/economy/economy-trade.ts');

const { EXALTED: EX, DIVINE: DIV, CHAOS: CH, HOUR, DAY } = m;
const OMEN = 'Metadata/Items/Currency/OmenTest';
const RUNE = 'Metadata/Items/SoulCores/TestRune';
let checks = 0;
const test = (name, fn) => {
  try {
    fn();
    checks++;
  } catch (err) {
    console.log(`ERRO: ${name}\n${err.message}`);
    process.exitCode = 1;
  }
};
const market = (a, b, va, vb, lo = [1, vb / va], hi = lo) => ({
  league: 'L',
  market_id: `${a}|${b}`,
  market_pair: [a, b],
  volume_traded: { [a]: va, [b]: vb },
  lowest_ratio: { [a]: lo[0], [b]: lo[1] },
  highest_ratio: { [a]: hi[0], [b]: hi[1] },
});
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test('lê o par e as taxas mínima e máxima', () => {
  const r = m.readMarket(market(DIV, EX, 10, 3000, [1, 290], [1, 310]));
  assert.equal(r.a, DIV);
  near(r.vwap, 300);
  near(r.lo, 290);
  near(r.hi, 310);
  assert.equal(m.readMarket(market(DIV, EX, 0, 10)), null);
  assert.equal(m.readMarkets([market(DIV, EX, 1, 300), { ...market(CH, EX, 1, 10), league: 'X' }], 'L').length, 1);
});

test('preço em Exalted direto e por outra moeda', () => {
  const { prices, units } = m.hourPrices(m.readMarkets([market(DIV, EX, 10, 3000), market(OMEN, DIV, 20, 10), market(CH, EX, 100, 1000)]));
  near(prices.get(EX), 1);
  near(prices.get(DIV), 300, 1e-3);
  near(prices.get(OMEN), 150, 1e-3);
  near(prices.get(CH), 10, 1e-3);
  assert.equal(units.get(DIV), 20);
});

test('margem do par: espalhamento, erro de digitação e arredondamento do jogo', () => {
  near(m.pairMargin(m.readMarket(market(OMEN, CH, 10, 220, [1, 20], [1, 23]))), 0.15);
  assert.equal(m.pairMargin(m.readMarket(market(DIV, EX, 10, 3000, [1, 40], [1, 310]))), null);
  assert.equal(m.pairMargin(m.readMarket(market(OMEN, DIV, 10, 35, [1, 3], [1, 4]))), 0);
});

test('par mostrado como preço do item mais caro na moeda mais barata', () => {
  const mk = m.readMarkets([market(CH, OMEN, 2200, 100, [23, 1], [20, 1]), market(CH, EX, 1000, 100)]);
  const { prices } = m.hourPrices(mk);
  const [p] = m.marginPairs(mk, prices, { [`${CH}|${OMEN}`]: [0.1, 0.12, null, 0.05] });
  assert.equal(p.item, OMEN);
  assert.equal(p.cur, CH);
  near(p.buy, 20);
  near(p.sell, 23);
  near(p.m, 0.15, 1e-3);
  assert.equal(p.hits, 3);
  assert.equal(p.vh, 100);
});

test('voltas: acha ganho num triângulo e ignora o que não dá lucro', () => {
  // 100 ex → 1/3 div → 10/3 omen → 105 ex: the omen sells for more than the divine route costs.
  const mk = m.readMarkets([market(DIV, EX, 100, 30000), market(OMEN, DIV, 1000, 100), market(OMEN, EX, 1000, 31500)]);
  const { prices } = m.hourPrices(mk);
  const loops = m.findLoops(mk, prices, { minLegEx: 1 });
  const best = loops[0];
  assert.ok(best, 'nenhuma volta');
  assert.deepEqual(best.steps[0], best.steps[3]);
  assert.ok(best.gain > 0.03 && best.gain < 0.08, `ganho ${best.gain}`);
  assert.equal(loops.length, 1, 'a mesma volta começando de outra moeda');
  assert.equal(best.steps[0], EX);
  const flat = m.readMarkets([market(DIV, EX, 100, 30000), market(OMEN, DIV, 1000, 100), market(OMEN, EX, 1000, 30000)]);
  assert.equal(m.findLoops(flat, m.hourPrices(flat).prices, { minLegEx: 1 }).length, 0);
});

test('subida do começo de liga: dia 1 contra dia 7', () => {
  const start = 1_000_000 * HOUR;
  const hours = [];
  for (let h = 0; h < 8 * 24; h += 2) {
    const d = Math.floor(h / 24);
    hours.push({ t: start + h * HOUR, prices: new Map([[OMEN, d === 0 ? 10 : d === 6 ? 40 : 20]]), units: new Map([[OMEN, 5]]) });
  }
  const s = m.leagueStartStats(hours, start)[OMEN];
  near(s.d1, 10);
  near(s.d7, 40);
  near(s.chg, 3);
  near(s.vx, 106);
  near(m.meanChange([1, 3]), Math.sqrt(8) - 1);
  const rel = m.againstDivine({ [m.DIVINE]: { d1: 50, d7: 200, chg: 3, vx: 1 }, [OMEN]: { d1: 10, d7: 80, chg: 7, vx: 1 }, [m.EXALTED]: { d1: 1, d7: 1, chg: 0, vx: 1 } });
  near(rel.items[OMEN].chg, 1);
  near(rel.items[m.EXALTED].chg, -0.75);
  assert.equal(rel.items[m.DIVINE], undefined);
  assert.equal(rel.div1, 50);
  assert.equal(m.meanChange([]), null);
  const thin = hours.map((h) => ({ ...h, units: new Map([[OMEN, h.t - start < DAY ? 0.5 : 5]]) }));
  near(m.leagueStartStats(thin, start)[OMEN].d1, 20);
  assert.equal(m.volumeLevel(5000), 'high');
  assert.equal(m.volumeLevel(10), 'low');
});

test('nota de tendência: subida firme × sobe e desce', () => {
  const up = m.trendScore({ c24: 0.05, c7: 0.3, c30: 0.5, refsUp: 3, refsN: 3, volEx: 10000, vola: 0.03, coverage: 1, unitsPerHour: 100 });
  assert.ok(up.score >= 70, `nota ${up.score}`);
  assert.equal(up.verdict, 'strong');
  assert.equal(up.conf, 4);
  const down = m.trendScore({ c24: -0.05, c7: -0.3, c30: -0.4, refsUp: 0, refsN: 3, volEx: 100, vola: 0.04, coverage: 0.9, unitsPerHour: 50 });
  assert.equal(down.verdict, 'falling');
  const wild = m.trendScore({ c24: 0.1, c7: 0.2, c30: 0, refsUp: 2, refsN: 3, volEx: 100, vola: 0.4, coverage: 0.2, unitsPerHour: 1 });
  assert.equal(wild.verdict, 'risky');
  assert.equal(wild.conf, 1);
});

test('histórico de hora em hora: alinhado, fora de ordem e limitado', () => {
  const s = m.emptyState('L');
  const t0 = 500_000 * HOUR;
  m.addHour(s, t0 + 2 * HOUR, m.readMarkets([market(DIV, EX, 1, 300)]), 3);
  m.addHour(s, t0, m.readMarkets([market(DIV, EX, 1, 280), market(OMEN, EX, 1, 50)]), 3);
  m.addHour(s, t0 + HOUR, m.readMarkets([market(DIV, EX, 1, 290)]), 3);
  assert.deepEqual(s.hours, [t0, t0 + HOUR, t0 + 2 * HOUR]);
  assert.deepEqual(s.items[DIV].p, [280, 290, 300]);
  assert.deepEqual(s.items[OMEN].p, [50, null, null]);
  m.addHour(s, t0 + 3 * HOUR, m.readMarkets([market(DIV, EX, 1, 310)]), 3);
  assert.equal(s.hours.length, 3);
  assert.equal(s.items[OMEN], undefined);
  m.addHour(s, t0 + 3 * HOUR, m.readMarkets([market(DIV, EX, 1, 999)]), 3);
  assert.deepEqual(s.items[DIV].p, [290, 300, 310]);
});

test('resumo do item: 24h, 7d e série', () => {
  const s = m.emptyState('L');
  const t0 = 600_000 * HOUR;
  for (let h = 0; h <= 8 * 24; h++) m.addHour(s, t0 + h * HOUR, m.readMarkets([market(DIV, EX, 10, 10 * (200 + h)), market(OMEN, EX, 10, 100)]));
  const sum = m.itemSummary(s, DIV, { n: 'Divine Orb' });
  assert.equal(sum.n, 'Divine Orb');
  near(sum.c24, (392 - 1) / (368 - 1) - 1, 0.02);
  assert.ok(sum.c7 > 0.5, `7d ${sum.c7}`);
  assert.equal(sum.c30, null);
  assert.equal(sum.s.length, 60);
  assert.ok(sum.s.at(-1) > sum.s.find((x) => x !== null));
  assert.equal(m.itemSummary(s, OMEN).c24, 0);
});

test('categoria pelo id e pela classe', () => {
  assert.equal(m.categoryOf('Metadata/Items/Currency/OmenX', { item_class: 'Omen', name: 'Omen of Light' }), 'Ritual');
  assert.equal(m.categoryOf('Metadata/Items/SoulCores/X', { item_class: 'SoulCore', name: 'Greater Desert Rune' }), 'Runes');
  assert.equal(m.categoryOf('Metadata/Items/SoulCores/Y', { item_class: 'SoulCore', name: "Quipolatl's Thesis" }), 'SoulCores');
  assert.equal(m.categoryOf('Metadata/Items/Currency/Z', { item_class: 'StackableCurrency', name: 'Greater Essence of Battle' }), 'Essences');
  assert.equal(m.categoryOf('Metadata/Items/Gems/SkillGemUncut20', { item_class: 'UncutSkillGemStackable', name: 'Uncut Skill Gem (Level 20)' }), 'UncutGems');
  assert.equal(m.categoryOf('Metadata/Items/MapFragments/K', { item_class: 'VaultKey', name: 'Key' }), 'Fragments');
  assert.equal(m.categoryOf(DIV, { item_class: 'StackableCurrency', name: 'Divine Orb' }), 'Currency');
});

// App side: ordering of the league start list and the price shown in Exalted or Divine.
const ls = (name, per, vol = 'mid') => ({ id: name, name, cat: 'Currency', img: '', per, avg: per.filter(Boolean).reduce((a, x) => a + x.chg, 0) / per.filter(Boolean).length, up: per.filter((x) => x && x.chg > 0).length, of: per.filter(Boolean).length, vol });
const L = (chg) => ({ d1: 1, d7: 1 + chg, chg, vx: 100 });
const items = [ls('A', [L(1), L(2), L(3)]), ls('B', [L(5), null, L(-0.5)], 'low'), ls('C', [L(-0.4), L(-0.3), L(-0.6)], 'high')];

const data = { items, leagues: [{ div1: null, div7: null }, { div1: null, div7: null }, { div1: null, div7: null }] };

test('começo de liga: média, só a última e vender cedo', () => {
  assert.deepEqual(view.rankLeagueStart(data, { mode: 'avg', dir: 'buy', minVol: 'low' }).map((r) => r.item.name), ['A', 'B', 'C']);
  assert.deepEqual(view.rankLeagueStart(data, { mode: 'last', dir: 'buy', minVol: 'low' }).map((r) => r.item.name), ['A', 'B', 'C']);
  assert.deepEqual(view.rankLeagueStart(data, { mode: 'last', dir: 'sell', minVol: 'low' }).map((r) => r.item.name), ['C', 'B', 'A']);
  assert.deepEqual(view.rankLeagueStart(data, { mode: 'avg', dir: 'buy', minVol: 'mid' }).map((r) => r.item.name), ['A', 'C']);
  const a = view.rankLeagueStart(data, { mode: 'avg', dir: 'buy', minVol: 'low' })[0];
  near(a.chg, Math.cbrt(24) - 1);
  near(a.d1, 1);
  // Prices go through Divine at each league's rate: 1 ex at 10 ex/div and 1 ex at 20 ex/div = 0.075 div, shown at 15 ex/div.
  const two = { items: [ls('D', [{ d1: 1, d7: 4, chg: 1, vx: 1 }, { d1: 1, d7: 4, chg: 1, vx: 1 }])], leagues: [{ div1: 10, div7: 20 }, { div1: 20, div7: 40 }] };
  const d = view.rankLeagueStart(two, { mode: 'avg', dir: 'buy', minVol: 'low' })[0];
  near(d.d1, 0.075 * 15);
  near(d.div1, 15);
  near(d.chg, 1);
});

test('preço em Exalted ou Divine', () => {
  assert.deepEqual(view.priceIn(50, 300), { value: 50, unit: 'ex' });
  assert.deepEqual(view.priceIn(600, 300), { value: 2, unit: 'div' });
  assert.deepEqual(view.priceIn(600, null), { value: 600, unit: 'ex' });
  assert.deepEqual(view.priceIn(300, 300, m.DIVINE), { value: 300, unit: 'ex' });
});

test('nota: filtros da tabela', () => {
  const rows = [
    { id: '1', n: 'Omen of Light', c: 'Ritual', vh: 300, vx: 9000 },
    { id: '2', n: 'Divine Orb', c: 'Currency', vh: 9000, vx: 1e6 },
  ];
  assert.deepEqual(view.filterItems(rows, { cat: 'Ritual', text: '' }).map((r) => r.id), ['1']);
  assert.deepEqual(view.filterItems(rows, { cat: '', text: 'divine' }).map((r) => r.id), ['2']);
});

test('gamble: bases pelo único mais caro', () => {
  const catalog = [
    { name: 'Astramentis', base: 'Onyx Amulet' },
    { name: 'Headhunter', base: 'Heavy Belt' },
    { name: 'Other Belt', base: 'Heavy Belt' },
    { name: 'No Price', base: 'Plain Ring' },
  ];
  const prices = { Astramentis: 8, Headhunter: 240 };
  const rows = trade.gambleRows(catalog, (n) => (prices[n] ? { div: prices[n], icon: '' } : null));
  assert.deepEqual(rows.map((r) => r.base), ['Heavy Belt', 'Onyx Amulet']);
  assert.equal(rows[0].best, 240);
  assert.deepEqual(rows[0].uniques.map((u) => u.name), ['Headhunter', 'Other Belt']);
});

test('trade: busca da base branca e anúncio mais barato', () => {
  const q = trade.baseSearch('Heavy Belt');
  assert.equal(q.query.type, 'Heavy Belt');
  assert.equal(q.query.filters.type_filters.filters.rarity.option, 'normal');
  assert.match(trade.searchUrl('Conquerors of Wraeclast', q), /^https:\/\/pathofexile2\.com\/trade\/search\/poe2\/Conquerors%20of%20Wraeclast\/H4sI[\w-]+$/);
  assert.equal(trade.uniqueSearch('Headhunter', 'Heavy Belt').query.name, 'Headhunter');
  // The site already ranked them across currencies: 2 exalted is cheaper than 1 divine, so the first priced one wins.
  assert.deepEqual(trade.firstPricedListing([null, { listing: {} }, { listing: { price: { amount: 0, currency: 'chaos' } } }, { listing: { price: { amount: 2, currency: 'exalted' } } }, { listing: { price: { amount: 1, currency: 'divine' } } }]), { amount: 2, currency: 'exalted' });
  assert.equal(trade.firstPricedListing([]), null);
});

const fakeNet = {};
const loadMain = Module._load;
Module._load = function (req, ...rest) {
  return req === 'electron' ? { net: fakeNet } : loadMain.call(this, req, ...rest);
};
const hist = Module.createRequire(import.meta.url)('../main/src/trade/economy-history.cjs');
Module._load = loadMain;

test('app: só campos conhecidos do arquivo passam', () => {
  const { clean, leagueSlug } = hist;
  assert.equal(leagueSlug('HC Conquerors of Wraeclast'), 'hc-conquerors-of-wraeclast');
  assert.equal(clean({ v: 2, items: [] }, 'L'), null);
  const c = clean({ v: 1, items: [{ id: DIV, n: 'Divine Orb', img: 'javascript:alert(1)', p: '3', verdict: 'evil', s: [1, 'x'], extra: 1 }], pairs: [{ item: DIV, m: 0.1 }], loops: 'no' }, 'L');
  assert.equal(c.items[0].img, '');
  assert.equal(c.items[0].p, 0);
  assert.equal(c.items[0].verdict, 'steady');
  assert.deepEqual(c.items[0].s, [1, null]);
  assert.equal(c.items[0].extra, undefined);
  assert.deepEqual(c.loops, []);
  assert.equal(c.league, 'L');
});

test('moeda do anúncio sempre com imagem e nome oficial', () => {
  const none = () => '';
  assert.deepEqual(trade.currencyPicture('exalted', none), { icon: 'icons/ninja/currency-exalted.png', name: 'Exalted Orb' });
  assert.equal(trade.currencyPicture('Divine', (n) => (n === 'Divine Orb' ? 'icons/x.png' : '')).icon, 'icons/x.png');
  assert.equal(trade.currencyPicture(DIV, none).name, 'Divine Orb');
  assert.equal(trade.currencyPicture(CH, none).icon, 'icons/ninja/currency-chaos.png');
  assert.deepEqual(trade.currencyPicture('constructor', none), { icon: '', name: '' });
  assert.deepEqual(trade.currencyPicture('unknown-thing', none), { icon: '', name: '' });
  for (const id of ['divine', 'exalted', 'chaos', 'alch', 'regal', 'vaal', 'annul', 'chance', 'mirror']) {
    assert.ok(fs.existsSync(path.join(import.meta.dirname, '../renderer/public', trade.currencyPicture(id, none).icon)), id);
  }
});

const body = (parts, length) => ({
  headers: { get: (h) => (h === 'content-length' && length !== undefined ? String(length) : null) },
  body: new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }),
});

await (async () => {
  try {
    assert.equal(await hist.readCapped(body(['{"a":', '1}']), 100), '{"a":1}');
    await assert.rejects(hist.readCapped(body(['x'], 500), 100), /too large/);
    await assert.rejects(hist.readCapped(body(['a'.repeat(60), 'b'.repeat(60)]), 100), /too large/);
    let calls = 0;
    fakeNet.fetch = async () => {
      calls++;
      return { status: 404, ok: false };
    };
    assert.equal(await hist.economyHistory('x'.repeat(200)), null);
    assert.equal(calls, 0);
    for (let i = 0; i < 9; i++) await hist.economyHistory('League ' + i);
    assert.equal(calls, 9);
    await hist.economyHistory('League 8');
    assert.equal(calls, 9);
    await hist.economyHistory('League 0');
    assert.equal(calls, 10);
    checks++;
  } catch (err) {
    console.log(`ERRO: app: leitura com limite e memória curta\n${err.message}`);
    process.exitCode = 1;
  }
})();

test('action: estado ilegível para a execução, liga nova começa vazia', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-eco-'));
  try {
    assert.equal(readState(dir, 'nova'), null);
    fs.writeFileSync(path.join(dir, 'ok.json.gz'), zlib.gzipSync(JSON.stringify(m.emptyState('L'))));
    assert.equal(readState(dir, 'ok').league, 'L');
    fs.writeFileSync(path.join(dir, 'ruim.json.gz'), 'not gzip');
    assert.throws(() => readState(dir, 'ruim'), /unreadable/);
    fs.writeFileSync(path.join(dir, 'forma.json.gz'), zlib.gzipSync('{"v":1}'));
    assert.throws(() => readState(dir, 'forma'), /shape/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(process.exitCode ? 'economia: com erros' : `economia: ${checks} grupos ok`);
