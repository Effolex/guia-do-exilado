// Automatic price check (price-check/filters/auto-price.ts): modifier ranking, the search tuning and the suggested price.
// Usage: node --no-warnings scripts/test-auto-price.mjs
import assert from 'node:assert/strict';
import './item-fixtures.mjs'; // registers the hook that resolves the app's extensionless TypeScript imports

const { autoEligible, autoKind, autoTune, compareKeys, variantKeys, rankCandidates, planWithTop, suggestPrice, likeness, likenessScore, AUTO_MAX_PROBES } = await import('../renderer/src/web/price-check/filters/auto-price.ts');
const { rarityWeight, weightScope } = await import('../renderer/src/web/price-check/filters/learned-weights.ts');
const { listingValues } = await import('../renderer/src/web/price-check/trade/listing-values.ts');
const { buildSearchQuery } = await import('../renderer/src/web/price-check/trade/pathofexile-trade.ts');

const NUM = { enabled: false, min: null, max: null };
const FILTERS = { byBase: false, rarity: { enabled: false, value: 'rare' }, ilvl: NUM, quality: NUM, gemLevel: NUM, tier: NUM, sockets: NUM, gemSockets: NUM, unidTier: NUM, areaLevel: NUM, reqLevel: NUM, corrupted: 'any', twiceCorrupted: 'any', mirrored: 'any', sanctified: 'any', foil: 'any', noFractured: false, listed: '', currency: '' };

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

await test('qualquer item pesquisado por anúncios entra; a troca (moedas) não tem filtros', () => {
  assert.ok(autoEligible(item()));
  assert.ok(autoEligible(plan([], { rarity: 'Normal' })));
  assert.ok(autoEligible(plan([], { gem: 'Fireball' })));
  assert.ok(!autoEligible(plan([], { mode: 'bulk' })));
});

await test('itens com preset próprio (frasco, relíquia, base, normal): só os filtros já ligados entram, para poder tirar o mais fraco', () => {
  const stats = () => [stat({ key: 'on1', tier: 1, enabled: true }), stat({ key: 'on5', tier: 5, enabled: true }), stat({ key: 'off', tier: 1 }), stat({ key: 'opt', enabled: true, option: 2 })];
  for (const o of [{ category: 'flask.life' }, { category: 'sanctum.relic' }, { preset: 'base' }, { rarity: 'Normal' }, { statsIgnored: true }]) {
    const p = plan(stats(), o);
    assert.equal(autoKind(p), 'preset');
    assert.deepEqual(rankCandidates(p).map((i) => p.stats[i].key), ['on1', 'on5']);
  }
  assert.equal(autoKind(plan([], { category: 'armour.boots' })), 'mods');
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

// Fake site: each checked candidate cuts the listings by `cut`; loosened values double them; a "count" group halves them.
const site = (base, cut) => {
  const calls = [];
  const probe = async (p) => {
    const ranked = rankCandidates(item());
    const k = ranked.filter((i) => p.stats[i].enabled).length;
    const loose = p.stats.some((s) => s.enabled && s.value !== null && s.min !== null && s.min < s.value);
    calls.push({ k, loose, rest: p.countGroup?.min ?? 0 });
    return Math.floor((base / cut ** k) * (loose ? 2 : 1) * (p.countGroup ? 0.5 : 1));
  };
  return { probe, calls };
};

await test('com todos dando anúncios suficientes basta uma pesquisa', async () => {
  const s = site(100000, 2);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 5);
  assert.equal(r.relaxed, false);
  assert.equal(s.calls.length, 1);
});

await test('valores a 85% antes de tirar um modificador', async () => {
  // exact k=5: 64/2^5 = 2; loose: 4... with base 200: exact 6, loose 12
  const s = site(200, 2);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 5);
  assert.equal(r.relaxed, true);
  assert.equal(s.calls.length, 2);
  const t1 = r.plan.stats.find((x) => x.key === 't1');
  assert.ok(t1.min < t1.value, 'mínimo afrouxado');
});

await test('busca binária (valores afrouxados) acha o maior k com 10 anúncios e tenta "pelo menos N dos outros"', async () => {
  // loose: 2*1000/4^k: k=1 500, k=2 125, k=3 31, k=4 7
  const s = site(1000, 4);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 3);
  assert.ok(r.probes <= AUTO_MAX_PROBES);
  // rest = ceil(2/2) = 1, count group halves: 15 >= 10 → kept
  assert.equal(r.rest, 1);
  assert.deepEqual(r.plan.countGroup.keys, ['t3', 'low']);
  assert.equal(r.plan.stats.filter((x) => x.enabled && x.tag !== 'enchant').length, 3);
});

await test('"pelo menos N dos outros" que derruba demais não entra', async () => {
  // loose: 2*300/4^k: k=1 150, k=2 37, k=3 9 → best 2; rest ceil(3/2)=2 → 18 >= 10 kept... use 200: k=2 25, rest → 12
  const s = site(120, 4);
  const r = await autoTune(item(), s.probe);
  // loose k=2: 15, rest → 7 < 10 → dropped
  assert.equal(r.used, 2);
  assert.equal(r.rest, 0);
  assert.equal(r.plan.countGroup, undefined);
});

await test('nada chega a 10: fica com o maior k que ainda teve anúncio', async () => {
  // loose: 2*12/4^k: k=1 6, k=2 1, k=3+ 0
  const s = site(12, 4);
  const r = await autoTune(item(), s.probe);
  assert.equal(r.used, 2);
  assert.equal(r.total, 1);
});

await test('primeira pesquisa falhou (limite): sem ajuste', async () => {
  assert.equal(await autoTune(item(), async () => null), null);
});

await test('falha na segunda: fica com todos nos valores do item', async () => {
  let n = 0;
  const r = await autoTune(item(), async () => (++n === 1 ? 3 : null));
  assert.equal(r.used, 5);
  assert.equal(r.relaxed, false);
});

await test('sem candidatos: sem ajuste e sem pesquisa', async () => {
  let n = 0;
  assert.equal(await autoTune(plan([]), async () => ++n), null);
  assert.equal(n, 0);
});

await test('pesos pesquisados mudam a ordem', () => {
  const p = item();
  const keys = rankCandidates(p, { low: 3.5 }).map((i) => p.stats[i].key);
  assert.equal(keys[0], 'low');
});

const NOW = Date.UTC(2026, 11, 21);
const DAY = 86400000;

const morior = () =>
  plan(
    [
      stat({ key: 'def', ranged: true, roll: 0.61, value: 361, min: 361, lo: 300, hi: 400 }),
      stat({ key: 'glob', ranged: true, roll: 1, value: 12, min: 12, lo: 9, hi: 12 }),
      stat({ key: 'res', ranged: true, roll: 1, value: 10, min: 10, lo: 8, hi: 10 }),
      stat({ key: 'mana', ranged: true, roll: 0.6, value: 56, min: 56, lo: 50, hi: 60 }),
      stat({ key: 'fixed' }),
      stat({ key: 'rune', tag: 'rune' }),
    ],
    { rarity: 'Unique', unique: { name: 'Morior Invictus', type: 'Grand Regalia' } },
  );

await test('único: nenhum mod sai da busca; os fora do topo ficam em qualquer roll (mesma variação)', () => {
  const u = morior();
  assert.equal(autoKind({ ...u, category: 'flask.life' }), 'unique', 'frasco único também');
  const order = rankCandidates(u);
  assert.deepEqual(order.map((i) => u.stats[i].key), ['glob', 'res', 'def', 'mana']);
  const q = planWithTop(u, order, 3);
  const by = Object.fromEntries(q.stats.map((x) => [x.key, x]));
  assert.ok(by.mana.enabled, 'mana continua na busca');
  assert.equal(by.mana.min, 50, 'no pior roll');
  assert.equal(by.def.min, 361);
  assert.ok(by.fixed.enabled, 'mod fixo também identifica a variação');
  assert.ok(!by.rune.enabled);
  assert.equal(q.countGroup, undefined);
  const none = planWithTop(u, order, 0);
  assert.ok(none.stats.filter((x) => x.key !== 'rune').every((x) => x.enabled));
});

await test('único: anúncio com mod que o item não tem é outra variação e fica fora da conta', () => {
  const u = morior();
  const ck = compareKeys(u);
  const mine = { def: 361, glob: 12, res: 10, mana: 56, fixed: 10 };
  const rows = [
    { div: 120, instant: true, values: { def: 380, glob: 12, res: 10, spirit: 12 } },
    { div: 3, instant: true, values: { ...mine, mana: 52 } },
    { div: 4, instant: true, values: mine },
    { div: 600, instant: true, values: { def: 400, glob: 12, res: 10, spirit: 14 } },
  ];
  const s = suggestPrice(rows, ck, { now: NOW, variant: variantKeys(u) });
  assert.equal(s.other, 2);
  assert.equal(s.price, 3);
  assert.equal(s.basis, 'similar');
});

const keys = [
  { key: 'a', value: 100, weight: 2 },
  { key: 'b', value: 50, weight: 1 },
];
await test('comparação: igual, melhor e pior', () => {
  assert.equal(likeness(likenessScore(keys, { a: 100, b: 50 })), 'similar');
  assert.equal(likeness(likenessScore(keys, { a: 130, b: 60 })), 'better');
  assert.equal(likeness(likenessScore(keys, { a: 100 })), 'worse');
  assert.equal(likenessScore(keys, undefined), null);
  // one huge roll does not hide a missing mod: (2*1.5 + 0)/3 = 1
  assert.equal(likenessScore(keys, { a: 1000 }), 1);
});

await test('preço: do mais barato parecido, ignorando price fixer e os meus anúncios', () => {
  const rows = [0.2, 2, 2.2, 2.5, 3, 4, 10].map((div) => ({ div, values: { a: 100, b: 50 } }));
  rows.push({ div: 0.1, mine: true }, { div: null });
  const s = suggestPrice(rows, keys, { now: NOW });
  assert.equal(s.price, 2);
  assert.equal(s.skipped, 1);
  assert.equal(s.basis, 'similar');
  assert.equal(s.similar, 6);
});

await test('preço: nunca acima de um anúncio melhor', () => {
  const rows = [
    { div: 9, values: { a: 100, b: 50 } },
    { div: 8, values: { a: 150, b: 80 } },
  ];
  const s = suggestPrice(rows, keys, { now: NOW });
  assert.equal(s.basis, 'ceiling');
  assert.ok(Math.abs(s.price - 7.2) < 1e-9);
});

await test('preço: só piores = o mais barato dos mais próximos com ajuste, não o mais caro deles', () => {
  // scores: 0.9, 0.8, 0.6, 0.3 → closest three: 5, 550, 260 div → cheapest 5, premium 1/0.9
  const rows = [
    { div: 5, values: { a: 90, b: 45 } },
    { div: 550, values: { a: 80, b: 40 } },
    { div: 260, values: { a: 60, b: 30 } },
    { div: 1, values: { a: 30, b: 15 } },
  ];
  const s = suggestPrice(rows, keys, { now: NOW });
  assert.equal(s.basis, 'closest');
  assert.ok(Math.abs(s.price - 5 / 0.9) < 1e-9);
  // only better: a little under the cheapest
  assert.equal(suggestPrice([{ div: 10, values: { a: 200, b: 100 } }], keys, { now: NOW }).price, 9);
});

await test('compra imediata nunca é isca; anúncio sem mods lidos não conta como pior', () => {
  const rows = [{ div: 0.2, instant: true }, ...[5, 5, 5, 5, 5, 5].map((div) => ({ div }))];
  assert.equal(suggestPrice(rows).skipped, 0);
  assert.equal(likenessScore(keys, {}), null);
});

await test('preço sem comparação: o mais barato', () => {
  const s = suggestPrice([{ div: 0.1 }, { div: 5 }]);
  assert.equal(s.price, 0.1);
  assert.equal(s.basis, 'price');
  assert.equal(suggestPrice([]), null);
});

await test('preço: iscas isoladas saem; um grupo barato é mercado e fica', () => {
  assert.equal(suggestPrice([0.1, 0.2, 5, 5, 5, 5, 5, 5, 5].map((div) => ({ div }))).skipped, 2);
  assert.equal(suggestPrice([0.1, 0.1, 0.1, 0.1, 5, 5, 5, 5, 5].map((div) => ({ div }))).skipped, 0);
  assert.equal(suggestPrice([0.01, 0.02, 0.04, 0.08, 5, 5].map((div) => ({ div }))).skipped, 2);
});

await test('preço: anúncio velho e barato cai como isca mais cedo; velhos saem quando há recentes', () => {
  // 3 vs median 5: 0.6 share — fresh stays, stale (>7 days) is bait
  const fresh = suggestPrice([3, 5, 5, 5, 5].map((div) => ({ div, indexedAt: NOW - DAY })), [], { now: NOW });
  assert.equal(fresh.skipped, 0);
  const old = suggestPrice([{ div: 3, indexedAt: NOW - 20 * DAY }, ...[5, 5, 5, 5].map((div) => ({ div, indexedAt: NOW - DAY }))], [], { now: NOW });
  assert.equal(old.skipped, 1);
  const mixed = suggestPrice([...[4, 4.5].map((div) => ({ div, indexedAt: NOW - 30 * DAY })), ...[5, 5, 6].map((div) => ({ div, indexedAt: NOW - DAY }))], [], { now: NOW });
  assert.equal(mixed.stale, 2);
  assert.equal(mixed.price, 5);
});

await test('preço: vendedores offline saem quando há 3 online', () => {
  const s = suggestPrice([{ div: 1, status: 'offline' }, ...[3, 3, 3].map((div) => ({ div, status: 'online' }))]);
  assert.equal(s.price, 3);
});

await test('pesos: raridade em log10 e escopo por único ou categoria', () => {
  assert.equal(rarityWeight(9999, 9999), 0);
  assert.equal(rarityWeight(9999, 99), 2);
  assert.equal(weightScope({ unique: { name: 'Headhunter' }, category: 'accessory.belt' }, 'Belts'), 'u:Headhunter');
  assert.equal(weightScope({ unique: null, category: 'armour.boots' }, 'Boots'), 'c:armour.boots');
});

await test('valores do anúncio: mods somados, totais (pseudo) e propriedades com as mesmas chaves do item', () => {
  const match = (text) => {
    const m = /^\+?(\d+)% to (Fire|Cold) Resistance$/.exec(text);
    if (m) return { key: `#% to ${m[2].toLowerCase()} resistance`, values: [Number(m[1])] };
    const l = /^\+?(\d+) to maximum Life$/.exec(text);
    return l ? { key: '# to maximum life', values: [Number(l[1])] } : null;
  };
  const v = listingValues(
    {
      explicitMods: ['+30% to Fire Resistance', { description: '+20% to [Resistances|Cold Resistance]' }, '+50 to maximum Life'],
      fracturedMods: ['+10% to Fire Resistance'],
      properties: [{ name: '[Armour]', values: [['412', 1]] }],
      extended: { dps: 210.5 },
    },
    match,
    'Boots',
  );
  assert.equal(v['#% to fire resistance'], 40);
  assert.equal(v['pseudo.pseudo_total_elemental_resistance'], 60);
  assert.equal(v['pseudo.pseudo_total_life'], 50);
  assert.equal(v['prop:ar'], 412);
  assert.equal(v['prop:dps'], 210.5);
});

await test('busca: "pelo menos N" vira grupo count e os membros não repetem como desligados', () => {
  const p = planWithTop(item(), rankCandidates(item()), 2, 1);
  const body = buildSearchQuery({ ...p, filters: FILTERS, category: 'armour.boots', rarity: 'Rare' }, 'securable');
  const groups = body.query.stats;
  const count = groups.find((g) => g.type === 'count' && g.value.min === 1 && g.filters.some((f) => f.id === 'explicit.low'));
  assert.ok(count, 'grupo count');
  assert.deepEqual(count.filters.map((f) => f.id).sort(), ['explicit.low', 'explicit.t3', 'pseudo.pseudo_total_life'].sort());
  assert.ok(!groups[0].filters.some((f) => f.id === 'explicit.low'), 'não repete como desligado');
});

console.log(failed ? `\n${failed}/${ran} testes do preço automático falharam.` : `\n${ran} testes do preço automático passaram.`);
process.exit(failed ? 1 : 0);
