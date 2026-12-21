// Automatic price check (price-check/filters/auto-price.ts): modifier ranking, the search tuning and the suggested price.
// Usage: node --no-warnings scripts/test-auto-price.mjs
import assert from 'node:assert/strict';

const { autoEligible, autoTune, rankCandidates, planWithTop, suggestPrice, AUTO_MAX_PROBES } = await import('../renderer/src/web/price-check/filters/auto-price.ts');

let failed = 0;
let ran = 0;
async function test(name, fn) {
  ran++;
  try {
    await fn();
  } catch (err) {
    failed++;
    console.log(`ERRO: ${name}\n  ${String(err?.message ?? err).split('\n').slice(0, 12).join('\n  ')}`);
  }
}

const stat = (o) => ({ kind: 'stat', tradeId: 'explicit.' + o.key, tag: 'explicit', text: o.key, value: 10, enabled: false, min: 10, max: null, ...o });
const plan = (stats, o = {}) => ({ mode: 'search', rarity: 'Rare', unique: null, gem: null, isWaystone: false, statsIgnored: false, preset: 'pseudo', stats, filters: {}, ...o });

const item = () =>
  plan([
    { key: 'pseudo.life', kind: 'stat', tradeId: 'pseudo.pseudo_total_life', tag: 'pseudo', text: '+80 life', value: 80, enabled: true, min: 80, max: null },
    { key: 'pseudo.ms', kind: 'stat', tradeId: 'pseudo.pseudo_increased_movement_speed', tag: 'pseudo', text: '30% ms', value: 30, enabled: true, min: 30, max: null },
    stat({ key: 'low', tier: 6, roll: 0.9 }),
    stat({ key: 't1', tier: 1, roll: 0.2 }),
    stat({ key: 't3', tier: 3 }),
    stat({ key: 'rune', tag: 'rune' }),
    stat({ key: 'hidden', hidden: true, tier: 1 }),
    stat({ key: 'implicit', tag: 'implicit', tier: 1 }),
    { key: 'ench', kind: 'stat', tradeId: 'enchant.x', tag: 'enchant', text: 'anoint', value: null, option: 3, enabled: true, min: null, max: null },
  ]);

await test('só mágicos e raros fora dos presets próprios entram', () => {
  assert.ok(autoEligible(item(), 'Boots'));
  assert.ok(autoEligible(plan([], { rarity: 'Magic' }), 'Rings'));
  assert.ok(!autoEligible(plan([], { rarity: 'Unique', unique: { name: 'x', type: 'y' } }), 'Boots'));
  assert.ok(!autoEligible(plan([], { statsIgnored: true }), 'Boots'));
  assert.ok(!autoEligible(plan([], { preset: 'base' }), 'Boots'));
  assert.ok(!autoEligible(item(), 'Life Flasks'));
  assert.ok(!autoEligible(item(), 'Tablets'));
  assert.ok(!autoEligible(plan([], { mode: 'bulk' }), 'Boots'));
});

await test('ordem: movimento, pseudos, tier 1, tier 3, tier baixo; runa, implícito, escondido e encantamento ficam de fora', () => {
  const p = item();
  const keys = rankCandidates(p).map((i) => p.stats[i].key);
  assert.deepEqual(keys, ['pseudo.ms', 't1', 'pseudo.life', 't3', 'low']);
});

await test('planWithTop liga só os k primeiros e mantém o resto como estava', () => {
  const p = item();
  const order = rankCandidates(p);
  const q = planWithTop(p, order, 2);
  const on = q.stats.filter((s) => s.enabled).map((s) => s.key);
  assert.deepEqual(on, ['pseudo.ms', 't1', 'ench']);
  assert.equal(p.stats[0].enabled, true, 'o plano original não muda');
});

// Fake site: each checked candidate cuts the listings by `cut`.
const site = (base, cut) => {
  const calls = [];
  const probe = async (p) => {
    const k = rankCandidates(item()).filter((i) => p.stats[i].enabled).length;
    calls.push(k);
    return Math.floor(base / cut ** k);
  };
  return { probe, calls };
};

await test('com todos dando anúncios suficientes basta uma pesquisa', async () => {
  const s = site(100000, 2);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 5);
  assert.deepEqual(s.calls, [5]);
});

await test('busca binária acha o maior k com pelo menos 10 anúncios', async () => {
  // 2000 / 4^k: k=1 500, k=2 125, k=3 31, k=4 7, k=5 1
  const s = site(2000, 4);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 3);
  assert.equal(r.total, 31);
  assert.ok(r.probes <= AUTO_MAX_PROBES);
  assert.equal(r.plan.stats.filter((x) => x.enabled && x.tag !== 'enchant').length, 3);
});

await test('nada chega a 10: fica com o maior k que ainda teve anúncio', async () => {
  // 30 / 4^k: k=1 7, k=2 1, k=3+ 0
  const s = site(30, 4);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 2);
  assert.equal(r.total, 1);
});

await test('primeira pesquisa falhou (limite): sem ajuste', async () => {
  assert.equal(await autoTune(item(), async () => null), null);
});

await test('falha no meio: usa o melhor que já sabia', async () => {
  let n = 0;
  const r = await autoTune(item(), async () => (++n === 1 ? 3 : n === 2 ? 50 : null));
  // k=5 → 3, k=3 → 50, k=4 failed
  assert.equal(r.used, 3);
});

await test('sem candidatos: sem ajuste e sem pesquisa', async () => {
  let n = 0;
  assert.equal(await autoTune(plan([]), async () => ++n), null);
  assert.equal(n, 0);
});

await test('preço sugerido: o mais barato, ignorando price fixer e os meus anúncios', () => {
  const rows = [0.2, 2, 2.2, 2.5, 3, 4, 10].map((div) => ({ div }));
  rows.push({ div: 0.1, mine: true }, { div: null });
  const s = suggestPrice(rows);
  assert.equal(s.price, 2);
  assert.equal(s.skipped, 1);
  assert.equal(s.n, 6);
  assert.equal(s.high, 10);
  assert.equal(s.mid, 2.75);
});

await test('preço sugerido: poucos anúncios não descartam nada', () => {
  const s = suggestPrice([{ div: 0.1 }, { div: 5 }]);
  assert.equal(s.price, 0.1);
  assert.equal(s.skipped, 0);
  assert.equal(suggestPrice([]), null);
});

await test('preço sugerido: iscas isoladas saem; um grupo barato é mercado e fica', () => {
  assert.equal(suggestPrice([0.1, 0.2, 5, 5, 5, 5, 5, 5, 5].map((div) => ({ div }))).skipped, 2);
  assert.equal(suggestPrice([0.1, 0.1, 0.1, 0.1, 5, 5, 5, 5, 5].map((div) => ({ div }))).skipped, 0);
  // never more than a third
  assert.equal(suggestPrice([0.01, 0.02, 0.04, 0.08, 5, 5].map((div) => ({ div }))).skipped, 2);
});

console.log(failed ? `\n${failed}/${ran} testes do preço automático falharam.` : `\n${ran} testes do preço automático passaram.`);
process.exit(failed ? 1 : 0);
