// Automatic price check (price-check/filters/auto-price.ts): modifier ranking, the search tuning and the suggested price.
// Usage: node --no-warnings scripts/test-auto-price.mjs
import assert from 'node:assert/strict';
import './item-fixtures.mjs'; // registers the hook that resolves the app's extensionless TypeScript imports

const { USELESS_WEIGHT, autoEligible, autoKind, autoTune, compareKeys, variantKeys, rankCandidates, planWithTop, suggestPrice, likeness, likenessScore, AUTO_MAX_PROBES } = await import('../renderer/src/web/price-check/filters/auto-price.ts');
const { valueWeight, relativeWeights, weightScope } = await import('../renderer/src/web/price-check/filters/learned-weights.ts');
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

const NOW = Date.UTC(2026, 11, 21);
const DAY = 86400000;

// Rare ring from a real report: three tier 1 minion/rarity mods, total resistance 81 and a weak flat damage mod.
const ring = () =>
  plan(
    [
      { key: 'pseudo.res', kind: 'stat', tradeId: 'pseudo.pseudo_total_elemental_resistance', tag: 'pseudo', text: '+81% res', value: 81, enabled: true, min: 81, max: null },
      stat({ key: 'miniondmg', tier: 1, roll: 0, value: 16, min: 16 }),
      stat({ key: 'flatphys', tier: 5, roll: 0, value: 7.5, min: 7.5 }),
      stat({ key: 'rarity', tier: 1, roll: 0.67, value: 18, min: 18, tag: 'desecrated' }),
      stat({ key: 'minionspeed', tier: 1, roll: 0, value: 7, min: 7 }),
      stat({ key: 'allres', tier: 2, hidden: true, value: 12 }),
    ],
    { category: 'accessory.ring' },
  );

// Fake site: answers by the shape of the search.
const shape = (p) => {
  const on = p.stats.filter((s) => s.enabled && !s.hidden).map((s) => s.key);
  return { on, min: p.countGroup?.min ?? null, soft: !!p.countGroup?.soft, keys: p.countGroup?.keys ?? [] };
};

await test('raro: nenhum mod principal sai; primeiro todos, depois todos presentes com um mais fraco', async () => {
  const calls = [];
  const r = await autoTune(ring(), async (p) => {
    const s = shape(p);
    calls.push(s);
    return s.min === null ? 1 : s.soft ? 6 : 400;
  });
  assert.equal(calls.length, 2);
  // the weak tier 5 mod is never required
  assert.deepEqual(calls[0].on.sort(), ['miniondmg', 'minionspeed', 'pseudo.res', 'rarity']);
  assert.equal(r.mode, 'soft');
  assert.equal(r.used, 3);
  assert.equal(r.of, 4);
  assert.deepEqual(r.plan.countGroup.keys.sort(), ['miniondmg', 'minionspeed', 'pseudo.res', 'rarity']);
  // all present at 60% of the value, three of them at 85%
  assert.equal(r.plan.countGroup.soft['pseudo.res'], 48);
  assert.equal(r.plan.stats.find((x) => x.key === 'pseudo.res').min, 68);
});

await test('raro: busca com um mais fraco vira AND no valor baixo + grupo count no valor alto', async () => {
  const r = await autoTune(ring(), async (p) => (shape(p).soft ? 6 : 1));
  const body = buildSearchQuery({ ...r.plan, filters: FILTERS, rarity: 'Rare' }, 'securable');
  const and = body.query.stats[0].filters.filter((f) => !f.disabled);
  assert.equal(and.find((f) => f.id === 'pseudo.pseudo_total_elemental_resistance').value.min, 48);
  assert.equal(and.length, 4);
  const count = body.query.stats.find((g) => g.type === 'count' && g.value.min === 3);
  assert.equal(count.filters.find((f) => f.id === 'pseudo.pseudo_total_elemental_resistance').value.min, 68);
});

await test('raro: sem anúncios nos passos apertados afrouxa até "pelo menos N"; nada chega = o passo que achou mais', async () => {
  const seen = [];
  const r = await autoTune(ring(), async (p) => {
    const s = shape(p);
    seen.push(`${s.min}${s.soft ? 's' : ''}`);
    return s.min === 2 && !s.soft ? 30 : 0;
  });
  assert.deepEqual(seen, ['null', '3s', '2s', '3', '2']);
  assert.equal(r.mode, 'count');
  assert.equal(r.used, 2);
  const few = await autoTune(ring(), async (p) => (shape(p).min === 3 && shape(p).soft ? 2 : 0));
  assert.equal(few.mode, 'soft');
  assert.equal(few.total, 2);
});

await test('raro: o preço vem do anúncio próximo ajustado, não do único idêntico nem do lixo barato', () => {
  const ck = compareKeys(ring());
  const mine = { 'pseudo.res': 81, miniondmg: 16, flatphys: 7.5, rarity: 18, minionspeed: 7 };
  const rows = [
    { div: 0.02, instant: true, values: { miniondmg: 14, rarity: 16, minionspeed: 6 } }, // no resistance: far from the item
    { div: 15, instant: true, values: { ...mine, 'pseudo.res': 60 } }, // the same with less resistance
    { div: 120, instant: true, values: mine },
  ];
  const s = suggestPrice(rows, ck, { now: NOW });
  assert.equal(s.basis, 'similar');
  assert.equal(s.near, 2);
  assert.ok(s.price > 15 && s.price < 22, `preço ${s.price}`);
});

// A plan with its own preset (flask): the filters the preset checked, dropped from the weakest when listings are few.
const flask = () =>
  plan([stat({ key: 'a', tier: 1, enabled: true }), stat({ key: 'b', tier: 2, enabled: true }), stat({ key: 'c', tier: 3, enabled: true }), stat({ key: 'd', tier: 4, enabled: true }), stat({ key: 'e', tier: 5, enabled: true })], { category: 'flask.life' });
const site = (base, cut) => {
  const calls = [];
  const probe = async (p) => {
    const k = p.stats.filter((s) => s.enabled).length;
    const loose = p.stats.some((s) => s.enabled && s.min < s.value);
    calls.push({ k, loose });
    return Math.floor((base / cut ** k) * (loose ? 2 : 1));
  };
  return { probe, calls };
};

await test('preset: com todos dando anúncios suficientes basta uma pesquisa', async () => {
  const s = site(100000, 2);
  const r = await autoTune(flask(), s.probe);
  assert.equal(r.used, 5);
  assert.equal(r.mode, 'all');
  assert.equal(s.calls.length, 1);
});

await test('preset: valores afrouxados antes de tirar um filtro; depois o maior k com 10 anúncios', async () => {
  const one = site(200, 2); // exact 6, loose 12
  const r1 = await autoTune({ ...flask(), category: null, rarity: 'Normal' }, one.probe);
  assert.equal(r1.used, 5);
  assert.equal(r1.relaxed, true);
  const s = site(1000, 4); // loose: k=1 500, k=2 125, k=3 31, k=4 7
  const r = await autoTune({ ...flask(), category: null, rarity: 'Normal' }, s.probe);
  assert.equal(r.used, 3);
  assert.equal(r.mode, 'top');
  assert.ok(r.probes <= AUTO_MAX_PROBES);
});

await test('primeira pesquisa falhou (limite): sem ajuste; sem candidatos: sem pesquisa', async () => {
  assert.equal(await autoTune(ring(), async () => null), null);
  assert.equal(await autoTune(flask(), async () => null), null);
  let n = 0;
  assert.equal(await autoTune(plan([]), async () => ++n), null);
  assert.equal(n, 0);
});

await test('pesos pesquisados: mod sem valor deixa de ser exigido e quase não conta na comparação', async () => {
  const learned = { rarity: 0.1, flatphys: 2 };
  const calls = [];
  await autoTune(ring(), async (p) => (calls.push(shape(p)), 50), { learned });
  assert.deepEqual(calls[0].on.sort(), ['flatphys', 'miniondmg', 'minionspeed', 'pseudo.res']);
  const ck = compareKeys(ring(), learned);
  assert.ok(ck.find((k) => k.key === 'rarity').weight < 0.5);
});

await test('pesos pesquisados mudam a ordem', () => {
  const p = item();
  const keys = rankCandidates(p, { low: 3.5 }).map((i) => p.stats[i].key);
  assert.equal(keys[0], 'low');
});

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

await test('mod em que menos é melhor: máximo em vez de mínimo, fora da comparação', () => {
  const low = { key: 'low', lowerBetter: true, value: 20, min: null, max: 20 };
  const u = plan([stat({ ...low, ranged: true, lo: 15, hi: 30, roll: 0.6 }), stat({ key: 'glob', ranged: true, value: 12, lo: 9, hi: 12, roll: 1 })], { unique: { name: 'X', type: 'Y' } });
  const any = planWithTop(u, rankCandidates(u), 0).stats[0];
  assert.deepEqual([any.enabled, any.min, any.max], [true, null, 30]);
  assert.deepEqual(compareKeys(u).map((k) => k.key), ['glob']);
  const rare = plan([stat({ ...low, tier: 1, enabled: true }), stat({ key: 'a', tier: 1 })]);
  const order = rankCandidates(rare);
  assert.deepEqual(order, [1]);
  assert.deepEqual([planWithTop(rare, order, 0).stats[0].enabled, planWithTop(rare, order, 0).stats[0].max], [true, 20]);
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
  assert.ok(s.price > 3 && s.price < 3.2, `preço ${s.price}`); // the 3 div one is slightly worse, the 4 div one equal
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

await test('preço: um anúncio melhor puxa para baixo do preço dele', () => {
  const rows = [
    { div: 9, values: { a: 100, b: 50 } },
    { div: 8, values: { a: 150, b: 80 } },
  ];
  const s = suggestPrice(rows, keys, { now: NOW });
  assert.equal(s.basis, 'similar');
  assert.ok(s.price < 8, `preço ${s.price}`);
  assert.ok(s.price >= 8 * 0.6 - 1e-9);
});

await test('preço: nada próximo = chute a partir dos menos distantes, no máximo 50% acima deles', () => {
  // scores 0.8, 0.6, 0.3: nothing reaches 0.85
  const rows = [
    { div: 550, values: { a: 80, b: 40 } },
    { div: 260, values: { a: 60, b: 30 } },
    { div: 1, values: { a: 30, b: 15 } },
  ];
  const s = suggestPrice(rows, keys, { now: NOW });
  assert.equal(s.basis, 'closest');
  assert.equal(s.near, 0);
  assert.equal(s.price, 1.5);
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

await test('pesos: mod que aparece mais em anúncios em divine vale mais; sem diferença = inútil', () => {
  // type: 5000 listings, 250 in divine (5%)
  assert.ok(valueWeight(5000, 250, 400, 80) > 1.9); // 20% of them in divine
  assert.ok(Math.abs(valueWeight(5000, 250, 400, 20)) < USELESS_WEIGHT); // 5%: the same as the type
  assert.ok(valueWeight(5000, 250, 400, 2) < 0);
  assert.equal(valueWeight(5000, 250, 10, 5), null, 'poucos anúncios não dizem nada');
  assert.equal(weightScope({ unique: { name: 'Headhunter' }, category: 'accessory.belt' }, 'Belts'), 'u:Headhunter');
  assert.equal(weightScope({ unique: null, category: 'armour.boots' }, 'Boots'), 'c:armour.boots');
});

await test('pesos comparados entre os mods do item quando o tipo tem anúncios demais', () => {
  const w = relativeWeights({ a: { n: 1000, div: 300 }, b: { n: 1000, div: 100 }, c: { n: 1000, div: 20 }, few: { n: 5, div: 5 } });
  assert.equal(w.b, 1);
  assert.ok(w.a > 2);
  assert.ok(w.c < USELESS_WEIGHT);
  assert.equal(w.few, undefined);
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
