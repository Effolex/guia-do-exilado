// Minha build › Mercado: stats from the build item, weights by order, search bodies and listing score. Usage: npm run test:market
import assert from 'node:assert/strict';
import path from 'node:path';
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (spec, ctx, next) => (spec.startsWith('.') && !path.extname(spec) && ctx.parentURL?.endsWith('.ts') ? next(spec + '.ts', ctx) : next(spec, ctx)),
});
const q = await import('../renderer/src/web/my-build/market/market-query.ts');

let errors = 0;
let checked = 0;
const test = (name, fn) => {
  checked++;
  try {
    fn();
  } catch (err) {
    errors++;
    console.log(`ERRO: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`);
  }
};

// Small stand-in for the price data: the site text with "#" and the numbers of the line.
const SITE = {
  '# to maximum life': { id: 'explicit.stat_life', text: '+# to maximum Life' },
  '#% to fire resistance': { id: 'explicit.stat_fire', text: '+#% to Fire Resistance' },
  '#% to chaos resistance': { id: 'explicit.stat_chaos', text: '+#% to Chaos Resistance' },
  '#% increased armour': { id: 'explicit.stat_armour', text: '#% increased Armour', local: 'explicit.stat_armour_local' },
  '# to level of all minion skills': { id: 'explicit.stat_minion', text: '+# to Level of all Minion Skills' },
  '# to # physical thorns damage': { id: 'explicit.stat_thorns', text: '# to # Physical Thorns damage' },
};
const match = (line) => {
  const values = [];
  const key = q.tradeKeyOf(line.replace(/[+-]?\d+(?:\.\d+)?/g, (n) => (values.push(parseFloat(n)), '#')));
  const hit = SITE[key];
  return hit ? { ...hit, values } : null;
};

const body = { slot: 'body', name: 'X', base: '', rarity: 'rare', mods: ['+28% to Fire Resistance', '+150 to maximum Life', '74% increased Armour', 'Some unknown line'], implicitCount: 0 };
const ring = { slot: 'ring2', name: 'Y', base: 'Amethyst Ring', rarity: 'rare', mods: ['+13% to Chaos Resistance', '+18% to Chaos Resistance', '+78 to maximum Life', '+1 to Level of all Minion Skills'], implicitCount: 1 };

test('linhas viram atributos na ordem da build, pseudo para res/vida, local na armadura', () => {
  const { stats, unmatched } = q.itemStats(body, match);
  assert.deepEqual(stats.map((s) => s.id), ['pseudo.pseudo_total_fire_resistance', 'pseudo.pseudo_total_life', 'explicit.stat_armour_local']);
  assert.deepEqual(unmatched, ['Some unknown line']);
  assert.deepEqual(stats[2].hashes, ['stat_armour', 'stat_armour_local']);
});

test('implícito de resistência soma no total; implícito sem pseudo fica fora', () => {
  const { stats } = q.itemStats(ring, match);
  assert.equal(stats[0].id, 'pseudo.pseudo_total_chaos_resistance');
  assert.equal(stats[0].target, 31);
  assert.equal(stats.length, 3);
});

test('pesos: 1º vale n, último 1, divididos pelo valor da build; item da build = buildScore', () => {
  const { stats } = q.itemStats(body, match);
  const w = q.statWeights(stats);
  assert.equal(w.get('pseudo.pseudo_total_fire_resistance'), Math.round((300 * 1000) / 28) / 1000);
  assert.equal(w.get('explicit.stat_armour_local'), Math.round((100 * 1000) / 74) / 1000);
  const own = stats.reduce((a, s) => a + w.get(s.id) * s.target, 0);
  assert.ok(Math.abs(own - q.buildScore(stats)) < 1, `${own} != ${q.buildScore(stats)}`);
  stats[0].enabled = false;
  assert.equal(q.statWeights(stats).size, 2);
  assert.equal(q.buildScore(stats), 300);
});

test('"# to #" usa a média', () => {
  const { stats } = q.itemStats({ slot: 'belt', name: '', base: '', rarity: 'rare', mods: ['83 to 125 Physical Thorns damage'], implicitCount: 0 }, match);
  assert.equal(stats[0].target, 104);
});

test('corpo da busca: weight2 ordenado pela soma, categoria, raridade e preço em exalted equivalente', () => {
  const { stats } = q.itemStats(body, match);
  const plan = { mode: 'attrs', item: body, category: q.slotCategory('body', ''), stats };
  const { postBody, anonymousPostBody } = q.marketBodies(plan, { max: 300, option: null }, 'securable');
  assert.equal(postBody.query.stats[0].type, 'weight2');
  assert.deepEqual(postBody.sort, { 'statgroup.0': 'desc' });
  assert.equal(postBody.query.filters.type_filters.filters.category.option, 'armour.chest');
  assert.equal(postBody.query.filters.type_filters.filters.rarity.option, 'nonunique');
  assert.deepEqual(postBody.query.filters.trade_filters.filters.price, { max: 300 });
  assert.equal(anonymousPostBody.query.stats[0].type, 'count');
  assert.equal(anonymousPostBody.query.stats[0].value.min, 2);
  assert.deepEqual(anonymousPostBody.sort, { 'stat.pseudo.pseudo_total_fire_resistance': 'desc' });
});

test('único exato: nome e base; sem login só os mais baratos', () => {
  const uni = { slot: 'weapon', name: "Tyranny's Grip", base: 'Ironhead Spear', rarity: 'unique', mods: ['+30 to Strength'], implicitCount: 0 };
  const { postBody, anonymousPostBody } = q.marketBodies({ mode: 'exact', item: uni, category: '', stats: [] }, { max: 2, option: 'divine' }, 'any');
  assert.equal(postBody.query.name, "Tyranny's Grip");
  assert.equal(postBody.query.type, 'Ironhead Spear');
  assert.equal(postBody.query.filters.type_filters.filters.rarity.option, 'unique');
  assert.deepEqual(postBody.query.filters.trade_filters.filters.price, { max: 2, option: 'divine' });
  assert.deepEqual(anonymousPostBody.sort, { price: 'asc' });
  assert.equal(q.canExact({ name: '', base: '', rarity: 'rare' }), false);
});

test('categoria pelo slot e pela base', () => {
  assert.equal(q.slotCategory('ring1', ''), 'accessory.ring');
  assert.equal(q.slotCategory('weapon', 'Siege Crossbow'), 'weapon.crossbow');
  assert.equal(q.slotCategory('weapon', 'Gemini Bow'), 'weapon.bow');
  assert.equal(q.slotCategory('weapon', 'Wrapped Quarterstaff'), 'weapon.warstaff');
  assert.equal(q.slotCategory('offhand', 'Twig Focus'), 'armour.focus');
  assert.equal(q.slotCategory('offhand', ''), '');
});

test('preço máximo convertido para exalted', () => {
  const rates = { exalted: 400, chaos: 20 };
  assert.equal(q.toExaltedMax(2, 'divine', rates), 800);
  assert.equal(q.toExaltedMax(10, 'chaos', rates), 200);
  assert.equal(q.toExaltedMax(5, 'exalted', null), 5);
  assert.equal(q.toExaltedMax(1, 'divine', null), null);
});

test('pseudo local: resistência a todos os elementos, atributos e vida', () => {
  const lines = ['+20% to Fire Resistance', '+10% to all Elemental Resistances', '+15% to Fire and Cold Resistances', '+30% to Maximum Fire Resistance', '+12 to Strength and Dexterity', '+5 to all Attributes', '+90 to maximum Life'];
  assert.equal(q.pseudoValue('fire', lines), 45);
  assert.equal(q.pseudoValue('lightning', lines), 10);
  assert.equal(q.pseudoValue('str', lines), 17);
  assert.equal(q.pseudoValue('int', lines), 5);
  assert.equal(q.pseudoValue('life', lines), 90);
});

test('nota do anúncio: igual à build dá buildScore; soma do site é lida', () => {
  const { stats } = q.itemStats(body, match);
  const w = q.statWeights(stats);
  const hashOfLine = (t) => {
    const m = match(t);
    return m ? { hash: m.id.slice(m.id.indexOf('.') + 1), values: m.values } : null;
  };
  const lines = ['+28% to Fire Resistance', '+150 to maximum Life', '74% increased Armour'];
  const s = q.scoreValues(q.listingValues({ all: lines, explicit: lines }, stats, hashOfLine), stats, 'build');
  assert.ok(Math.abs(s - q.buildScore(stats)) < 1, String(s));
  assert.equal(q.siteSum(['Sum: 512.5']), 512.5);
  assert.equal(q.siteSum([{ description: 'Sum: 7' }]), 7);
  assert.equal(q.siteSum([]), null);
});

test('piso do meu item: grupo AND com os mínimos, nas duas buscas; valores do meu item', () => {
  const { stats } = q.itemStats(body, match);
  const plan = { mode: 'attrs', item: body, category: 'armour.chest', stats };
  const floors = new Map([['pseudo.pseudo_total_life', 120.6]]);
  const { postBody, anonymousPostBody } = q.marketBodies(plan, { max: 10, option: null }, 'online', floors);
  assert.deepEqual(postBody.query.stats[1], { type: 'and', filters: [{ id: 'pseudo.pseudo_total_life', value: { min: 120 }, disabled: false }] });
  assert.equal(anonymousPostBody.query.stats[1].type, 'and');
  assert.equal(postBody.query.status.option, 'online');
  const hashOfLine = (t) => {
    const m = match(t);
    return m ? { hash: m.id.slice(m.id.indexOf('.') + 1), values: m.values } : null;
  };
  const mine = q.itemValues({ mods: ['+20% to Fire Resistance', '+90 to maximum Life', '30% increased Armour'], implicitCount: 0 }, stats, hashOfLine);
  assert.equal(mine.get('pseudo.pseudo_total_fire_resistance'), 20);
  assert.equal(mine.get('explicit.stat_armour_local'), 30);
  assert.ok(q.scoreValues(mine, stats) < q.buildScore(stats));
});

test('prioridade da build (Maxroll): ordem, obrigatórios e resistência total ou por elemento', () => {
  const belt = {
    slot: 'belt', name: 'Red Maps', base: '', rarity: 'rare', implicitCount: 0,
    mods: ['+34% to Cold Resistance', '+43% to Lightning Resistance', '+20% to Chaos Resistance', '+174 to maximum Life', '151 to 220 Physical Thorns damage'],
    priority: {
      required: [{ id: 'thorns_minimum_base_physical_damage', text: '151 to 220 Physical Thorns damage' }],
      optional: [{ id: 'base_maximum_life', text: '+174 to maximum Life' }, { id: 'pseudo.pseudo_total_resistance', text: '' }],
    },
  };
  const t = q.itemStats(belt, match, 'total').stats;
  assert.deepEqual(t.map((s) => s.id), ['explicit.stat_thorns', 'pseudo.pseudo_total_life', 'pseudo.pseudo_total_resistance']);
  assert.equal(t[0].required, true);
  assert.equal(t[2].target, 97);
  const e = q.itemStats(belt, match, 'each').stats;
  assert.deepEqual(e.map((s) => s.id), ['explicit.stat_thorns', 'pseudo.pseudo_total_life', 'pseudo.pseudo_total_cold_resistance', 'pseudo.pseudo_total_lightning_resistance', 'pseudo.pseudo_total_chaos_resistance']);
  const plan = { mode: 'attrs', item: belt, category: 'accessory.belt', stats: t };
  const { postBody } = q.marketBodies(plan, { max: 5, option: null }, 'securable', new Map([['explicit.stat_thorns', null]]));
  assert.deepEqual(postBody.query.stats[1].filters[0], { id: 'explicit.stat_thorns', value: {}, disabled: false });
  assert.equal(q.pseudoValue('allRes', ['+10% to all Elemental Resistances', '+5% to Chaos Resistance']), 35);
  assert.equal(q.pseudoValue('eleRes', ['+10% to all Elemental Resistances', '+12% to Fire and Cold Resistances']), 54);
});

test('sem prioridade, modo total junta fogo/frio/raio num total elemental; caos fica à parte', () => {
  const ring = { slot: 'ring1', name: '', base: '', rarity: 'rare', implicitCount: 0, mods: ['+20% to Fire Resistance', '+20% to Chaos Resistance', '+30% to Cold Resistance'] };
  const st = q.itemStats(ring, match, 'total').stats;
  assert.deepEqual(st.map((s) => s.id), ['pseudo.pseudo_total_elemental_resistance', 'pseudo.pseudo_total_chaos_resistance']);
  assert.equal(st[0].target, 50);
});

test('faixa do jogo: ranges do poe2db, peso pela faixa e curva perto do máximo', () => {
  assert.deepEqual(q.craftLineRange('(101—151) to (152—220) Physical Thorns damage'), { key: '# to # physical thorns damage', min: 126.5, max: 185.5 });
  const ranges = q.craftRanges([
    { gen: 1, en: '+(10—19) to maximum Life' },
    { gen: 1, en: '+(150—174) to maximum Life' },
    { gen: 2, en: '+(41—45)% to Cold Resistance' },
    { gen: 2, en: '+(6—10)% to Fire Resistance' },
    { gen: 3, en: '+(500—900) to maximum Life' },
  ]);
  assert.deepEqual(ranges.get('# to maximum life'), { min: 10, max: 174 });
  const life = { id: 'pseudo.pseudo_total_life', lines: [], pseudo: 'life', target: 100, enabled: true, required: false, hashes: [] };
  const res = { id: 'pseudo.pseudo_total_resistance', lines: [], pseudo: 'allRes', target: 60, enabled: true, required: false, hashes: [] };
  assert.deepEqual(q.statRange(life, ranges), { min: 0, max: 174 });
  assert.deepEqual(q.statRange(res, ranges), { min: 0, max: 55 });
  const stats = [life, res];
  const rangeOf = (s) => q.statRange(s, ranges);
  const w = q.statWeights(stats, 'range', rangeOf);
  assert.equal(w.get('pseudo.pseudo_total_life'), Math.round((200 / 174) * 1000) / 1000);
  const top = q.scoreValues(new Map([['pseudo.pseudo_total_life', 174], ['pseudo.pseudo_total_resistance', 55]]), stats, 'range', rangeOf);
  assert.equal(top, q.buildScore(stats));
  const half = q.scoreValues(new Map([['pseudo.pseudo_total_life', 87]]), stats, 'range', rangeOf);
  assert.equal(half, 200 * 0.375);
});

test('obrigatório vale o dobro e linha com faixa "(30-34)" é lida pelo meio', () => {
  const gloves = {
    slot: 'gloves', name: '', base: '', rarity: 'rare', implicitCount: 0,
    mods: ['+149 to maximum Life', '(30-34)% increased Armour'],
    priority: { required: [{ id: 'x', text: '(30-34)% increased Armour' }], optional: [{ id: 'base_maximum_life', text: '+149 to maximum Life' }] },
  };
  const { stats, unmatched } = q.itemStats(gloves, match, 'total');
  assert.deepEqual(unmatched, []);
  assert.equal(stats[0].target, 32);
  const pr = q.statPriority(stats);
  assert.equal(pr.get(stats[0].id), 4);
  assert.equal(pr.get('pseudo.pseudo_total_life'), 1);
});

test('prioridade sem número vira "tem"; atributo que o item da build não tem entra com valor 0', () => {
  const site = (line) => (line === 'Strikes deal Splash Damage' ? { id: 'explicit.stat_splash', text: line, values: [] } : match(line));
  const weapon = {
    slot: 'weapon', name: '', base: '', rarity: 'rare', implicitCount: 0, mods: ['Strikes deal Splash Damage'],
    priority: { required: [{ id: 'splash', text: 'Strikes deal Splash Damage' }], optional: [{ id: 'base_maximum_life', text: '+1 to maximum Life', absent: true }] },
  };
  const { stats, unmatched } = q.itemStats(weapon, site, 'total');
  assert.deepEqual(unmatched, []);
  assert.deepEqual(stats.map((s) => [s.id, s.target, !!s.required, !!s.absent, !!s.flag]), [['explicit.stat_splash', 0, true, false, true], ['pseudo.pseudo_total_life', 0, false, true, false]]);
  assert.deepEqual([...q.statPriority(stats).entries()], [['pseudo.pseudo_total_life', 1]]);
  assert.equal(q.statWeights(stats).size, 0);
});

test('sem runas: total vira as linhas explícitas no peso e o mínimo vira soma com mínimo', () => {
  const { stats } = q.itemStats(body, match, 'each');
  const ids = { '#% to fire resistance': 'explicit.fire', '#% to all elemental resistances': 'explicit.allele', '# to maximum life': 'explicit.life' };
  const parts = (k) => q.PSEUDO_PARTS[k].flatMap(([key, mult]) => (ids[key] ? [{ id: ids[key], mult }] : []));
  const plan = { mode: 'attrs', item: body, category: 'armour.chest', stats, parts, weights: new Map([['pseudo.pseudo_total_fire_resistance', 2], ['pseudo.pseudo_total_life', 1]]) };
  const { postBody, anonymousPostBody } = q.marketBodies(plan, { max: 5, option: null }, 'securable', new Map([['pseudo.pseudo_total_life', 80]]));
  const w = Object.fromEntries(postBody.query.stats[0].filters.map((f) => [f.id, f.value.weight]));
  assert.deepEqual(w, { 'explicit.fire': 2, 'explicit.allele': 2, 'explicit.life': 1 });
  assert.deepEqual(postBody.query.stats[1], { type: 'weight', value: { min: 80 }, filters: [{ id: 'explicit.life', value: { weight: 1 }, disabled: false }] });
  assert.equal(anonymousPostBody.query.stats[1].type, 'and');
  assert.deepEqual(q.PSEUDO_PARTS.allRes.find(([k]) => k === '#% to all elemental resistances'), ['#% to all elemental resistances', 3]);
});

test('BIS de resistência: prefere a mistura que fecha o cap sem sobra', () => {
  const pick = (slot, id, res, pct = 50) => ({ slot, item: id, res: { fire: 0, cold: 0, lightning: 0, chaos: 0, ...res }, pct, div: 1 });
  const base = { fire: 60, cold: 60, lightning: 75, chaos: 0 };
  const combos = q.bestResCombos(base, [
    { slot: 'boots', options: [pick('boots', 'b-fire', { fire: 30 }), pick('boots', 'b-cold', { cold: 15 })] },
    { slot: 'gloves', options: [pick('gloves', 'g-fire', { fire: 15 }), pick('gloves', 'g-cold', { cold: 15 })] },
  ]);
  assert.deepEqual(combos[0].picks.map((p) => p.item), ['b-cold', 'g-fire']);
  assert.equal(combos[0].over, 0);
  assert.equal(combos[0].capped, 56.3);
  assert.deepEqual(q.itemRes(['+10% to all Elemental Resistances', '+12% to Chaos Resistance']), { fire: 10, cold: 10, lightning: 10, chaos: 12 });
});

test('custo-benefício: pontos por dobra de preço tirados da busca', () => {
  const pts = [{ score: 60, div: 0.1 }, { score: 65, div: 0.2 }, { score: 70, div: 0.4 }, { score: 75, div: 0.8 }, { score: 80, div: 1.6 }];
  const adj = q.priceAdjuster(pts);
  assert.equal(adj(0.4), 0);
  assert.equal(adj(0.1), 10);
  assert.equal(adj(1.6), -10);
  assert.equal(q.priceAdjuster(pts.slice(0, 3))(5), 0);
});

test('peso: atributo fora do item da build usa a faixa do jogo também no modo item da build', () => {
  const life = { id: 'pseudo.pseudo_total_life', lines: [], pseudo: 'life', target: 0, enabled: true, required: false, absent: true, hashes: [] };
  const armour = { id: 'explicit.armour', lines: ['100% increased Armour'], pseudo: null, target: 100, enabled: true, required: true, hashes: ['armour'] };
  const rangeOf = (s) => (s.pseudo === 'life' ? { min: 0, max: 200 } : { min: 10, max: 110 });
  const w = q.statWeights([armour, life], 'build', rangeOf);
  // armour: 2 pts × 2 (required) × 100 ÷ 100 (build value); life: 1 pt × 100 ÷ 200 (game range).
  assert.equal(w.get('explicit.armour'), 4);
  assert.equal(w.get('pseudo.pseudo_total_life'), 0.5);
  assert.equal(q.buildScore([armour, life], 'build', rangeOf), 500);
  // Without a range the absent stat cannot be earned, so it leaves the 100% reference.
  assert.equal(q.buildScore([armour, life]), 400);
});

test('BIS: outras fontes + itens que ficam + novos, contando só até 75%', () => {
  const other = { fire: 30, cold: 30, lightning: 30, chaos: 0 };
  const helmet = { fire: 20, cold: 0, lightning: 0, chaos: 0 };
  const base = q.addRes(other, helmet);
  const pick = (slot, res, adj = 0) => ({ slot, item: slot, res: { ...q.ZERO_RES, ...res }, pct: 50, div: 1, adj });
  const [best] = q.bestResCombos(base, [{ slot: 'ring', options: [pick('ring', { fire: 40 }), pick('ring', { cold: 40, lightning: 5 })] }]);
  assert.deepEqual(best.total, { fire: 50, cold: 70, lightning: 35, chaos: 0 });
  assert.equal(best.capped, 38.8);
  assert.equal(best.over, 0);
});

test('BIS: custo-benefício é a média dos ajustes dos anúncios e só muda a ordem', () => {
  const pick = (slot, id, res, adj) => ({ slot, item: id, res: { ...q.ZERO_RES, ...res }, pct: 50, div: 1, adj });
  const combos = q.bestResCombos(q.ZERO_RES, [
    { slot: 'a', options: [pick('a', 'a-best', { fire: 30 }, -10), pick('a', 'a-cheap', { fire: 28 }, 8)] },
    { slot: 'b', options: [pick('b', 'b1', { cold: 10 }, 0)] },
  ]);
  assert.deepEqual(q.sortCombos(combos, false)[0].picks.map((p) => p.item), ['a-best', 'b1']);
  assert.deepEqual(q.sortCombos(combos, true)[0].picks.map((p) => p.item), ['a-cheap', 'b1']);
  assert.equal(q.sortCombos(combos, true)[0].adj, 4);
});

test('runas: quantas runas de 18% fecham o cap e se cabem nos encaixes', () => {
  const f = q.runeFill({ fire: 75, cold: 50, lightning: 70, chaos: 0 }, 2);
  assert.deepEqual(f.need.map((n) => [n.el, n.runes]), [['cold', 2], ['lightning', 1]]);
  assert.equal(f.used, 3);
  assert.equal(f.fits, false);
  assert.equal(q.runeFill({ fire: 80, cold: 75, lightning: 76, chaos: 0 }, 0).need.length, 0);
});

test('balanço de runas: Greater 18% onde mais falta, sem passar do cap à toa', () => {
  const b = q.balanceRunes({ fire: 75, cold: 40, lightning: 60, chaos: 0 }, 3);
  assert.deepEqual(b.add, { fire: 0, cold: 2, lightning: 1 });
  assert.deepEqual(b.after, { fire: 75, cold: 76, lightning: 78, chaos: 0 });
  assert.equal(q.balanceRunes({ fire: 80, cold: 75, lightning: 90, chaos: 0 }, 4).used, 0);
});

test('faixas: total pelo máximo de 3 sufixos, ilvl e faixa própria do único', () => {
  const ranges = q.craftRanges([
    { gen: 2, lvl: 1, en: '+(6—10)% to Fire Resistance' },
    { gen: 2, lvl: 70, en: '+(41—45)% to Fire Resistance' },
    { gen: 2, lvl: 70, en: '+(41—45)% to Cold Resistance' },
    { gen: 2, lvl: 70, en: '+(41—45)% to Lightning Resistance' },
    { gen: 2, lvl: 60, en: '+(23—27)% to Chaos Resistance' },
    { gen: 2, lvl: 80, en: '+(10—15)% to all Elemental Resistances' },
    { gen: 1, lvl: 83, en: '+(175—199) to maximum Life' },
    { gen: 1, lvl: 75, en: '+(150—174) to maximum Life' },
  ]);
  assert.deepEqual(ranges.get('# to maximum life'), { min: 150, max: 174 });
  const st = (pseudo) => ({ id: pseudo, lines: [], pseudo, target: 1, enabled: true, hashes: [] });
  assert.deepEqual(q.statRange(st('fire'), ranges), { min: 0, max: 60 });
  assert.deepEqual(q.statRange(st('allRes'), ranges), { min: 0, max: 135 });
  assert.deepEqual(q.statRange(st('life'), ranges), { min: 0, max: 174 });
  const brass = { rarity: 'unique', lineRanges: { '550% increased Armour': { min: 450, max: 550 } } };
  const armour = { id: 'x', lines: ['550% increased Armour'], pseudo: null, target: 550, enabled: true, hashes: [] };
  assert.deepEqual(q.uniqueRange(brass, armour), { min: 450, max: 550 });
  assert.equal(q.uniqueRange({ rarity: 'rare', lineRanges: brass.lineRanges }, armour), null);
});

test('runas do poe.ninja (sem tag) e cap pelo máximo de resistência', () => {
  const gloves = { mods: ['Runic Ward: 28', 'Bonded: +20 to maximum Life', 'Bonded: +20 to maximum Mana', '+18% to Fire Resistance', 'Adds 18 to 31 Cold damage to Attacks', '+27% to Cold Resistance', '+18% to Fire Resistance'], implicitCount: 3, sockets: 1 };
  assert.deepEqual(q.ownLines(gloves), ['Adds 18 to 31 Cold damage to Attacks', '+27% to Cold Resistance', '+18% to Fire Resistance']);
  assert.deepEqual(q.ownLines({ ...gloves, sockets: 0 }), gloves.mods);
  assert.deepEqual(q.maxResOf(['-6% to all Maximum Elemental Resistances', '+2% to Maximum Cold Resistance']), { fire: -6, cold: -4, lightning: -6, chaos: 0 });
  const cap = { fire: 69, cold: 69, lightning: 69, chaos: 75 };
  const [c] = q.bestResCombos({ fire: 80, cold: 60, lightning: 69, chaos: 0 }, [{ slot: 'a', options: [{ slot: 'a', item: 'x', res: { ...q.ZERO_RES }, pct: 1, div: 1 }] }], 10, 12, cap);
  assert.equal(c.over, 11);
  assert.deepEqual(q.runeFill(c.total, 1, cap).need.map((n) => [n.el, n.runes]), [['cold', 1]]);
});

// Eric's gear as poe.ninja sent it (18/12/2026): rune lines first, no tag.
const ERIC = [
  { slot: 'offhand', implicitCount: 4, sockets: 1, mods: ['Bonded: +20 to maximum Life', 'Bonded: +20 to maximum Mana', '+18% to Fire Resistance', 'Grants Skill: Raise Shield', '103% increased Armour', '+194 to maximum Life', '+25% to Fire Resistance', '+28% to Cold Resistance', '146 to 217 Physical Thorns damage', '+7% to Chaos Resistance'] },
  { slot: 'helmet', implicitCount: 1, sockets: 2, mods: ['+12% to all Elemental Resistances', '10% increased Movement Speed', '114% increased Armour and Evasion', '+125 to maximum Life', '+13% to Chaos Resistance'] },
  { slot: 'body', implicitCount: 0, sockets: 2, mods: ['550% increased Armour', '-6% to all Maximum Elemental Resistances', '+300 to Stun Threshold'] },
  { slot: 'gloves', implicitCount: 3, sockets: 1, mods: ['Runic Ward: 28', 'Bonded: +20 to maximum Life', 'Bonded: +20 to maximum Mana', '+18% to Fire Resistance', 'Adds 18 to 31 Cold damage to Attacks', '+125 to maximum Life', '+27% to Cold Resistance'] },
  { slot: 'boots', implicitCount: 4, sockets: 1, mods: ['Runic Ward: 81', 'Bonded: +20 to maximum Life', 'Bonded: +20 to maximum Mana', '+18% to Lightning Resistance', '5% increased Movement Speed', '20% increased Movement Speed', '+56 to maximum Life'] },
  { slot: 'amulet', implicitCount: 1, mods: ['+8% to all Elemental Resistances', '+7% to all Elemental Resistances'] },
  { slot: 'ring2', implicitCount: 1, mods: ['+9% to all Elemental Resistances'] },
  { slot: 'belt', implicitCount: 1, mods: ['+24% to Cold Resistance', '+41% to Lightning Resistance'] },
];

test('BIS com o equipamento do Eric: runas de 18% (escudo, luvas, botas) fora; cap 69 pelo Brass Dome', () => {
  // Without runes: fire 25 + 12 + 15 + 9; cold 28 + 12 + 27 + 15 + 9 + 24; lightning 12 + 15 + 9 + 41; chaos 7 + 13.
  assert.deepEqual(q.gearResOf(ERIC), { fire: 61, cold: 115, lightning: 77, chaos: 20 });
  assert.ok(!q.ownLines(ERIC[0]).includes('+18% to Fire Resistance'));
  assert.ok(q.ownLines(ERIC[0]).includes('+25% to Fire Resistance'));
  assert.ok(!q.ownLines(ERIC[4]).some((l) => /Bonded|Runic Ward|Lightning/.test(l)));
  assert.deepEqual(q.capOf(ERIC), { fire: 69, cold: 69, lightning: 69, chaos: 75 });
  // Without the Brass Dome (body in the combination) the cap goes back to 75.
  assert.deepEqual(q.capOf(ERIC.filter((i) => i.slot !== 'body')), q.CAP75);
});

test('outras fontes: ficha (entre parênteses) menos o equipamento; aviso quando dá muito negativo', () => {
  const gear = q.gearResOf(ERIC);
  const ok = q.otherSourcesOf({ fire: 97, cold: 145, lightning: 95, chaos: 20 }, gear);
  assert.deepEqual(ok.other, { fire: 36, cold: 30, lightning: 18, chaos: 0 });
  assert.equal(ok.odd, false);
  // The values that were typed before (55 / 110 / 55 / 20) give fire -6, lightning -22: warned.
  const bad = q.otherSourcesOf({ fire: 55, cold: 110, lightning: 55, chaos: 20 }, gear);
  assert.deepEqual(bad.other, { fire: -6, cold: -5, lightning: -22, chaos: 0 });
  assert.equal(bad.odd, true);
});

test('revisão: runas somadas, linhas de par, máximo de todas as resistências, penalidade e mínimo do total', () => {
  // Two Greater runes on one element show as one "+36%"; a real explicit roll after them stays.
  const shield = { mods: ['Bonded: +20 to maximum Life', '+36% to Fire Resistance', '+18% to Cold Resistance', '+25% to Fire Resistance'], implicitCount: 1, sockets: 2 };
  assert.deepEqual(q.ownLines(shield), ['+18% to Cold Resistance', '+25% to Fire Resistance']);
  assert.deepEqual(q.ownParts({ mods: ['Runic Ward: 5', '+10% to all Elemental Resistances', '+18% to Fire Resistance', '+30% to Cold Resistance'], implicitCount: 2, sockets: 1 }), { implicit: ['+10% to all Elemental Resistances'], explicit: ['+30% to Cold Resistance'] });
  assert.deepEqual(q.maxResOf(['+1% to all Maximum Resistances']), { fire: 1, cold: 1, lightning: 1, chaos: 1 });
  // A pair line goes into each element's total (each mode) or the elemental total, not as its own stat.
  const ring = { slot: 'ring1', name: '', base: '', rarity: 'rare', implicitCount: 0, mods: ['+12% to Fire and Cold Resistances'] };
  assert.deepEqual(q.itemStats(ring, match, 'each').stats.map((s) => [s.id, s.target]), [['pseudo.pseudo_total_fire_resistance', 12], ['pseudo.pseudo_total_cold_resistance', 12]]);
  assert.deepEqual(q.itemStats(ring, match, 'total').stats.map((s) => [s.id, s.target]), [['pseudo.pseudo_total_elemental_resistance', 24]]);
  // A penalty: less of it scores more.
  const pen = { id: 'p', lines: ['-5% x'], pseudo: null, target: -5, enabled: true, hashes: [] };
  assert.equal(q.scoreValues(new Map([['p', -5]]), [pen]), 0);
  assert.equal(q.scoreValues(new Map([['p', 0]]), [pen]), 100);
  assert.ok(q.statWeights([pen]).get('p') > 0);
  // A required total split per element does not copy its minimum to each element.
  const belt = { slot: 'belt', name: '', base: '', rarity: 'rare', implicitCount: 0, mods: ['+30% to Fire Resistance', '+30% to Cold Resistance'], priority: { required: [{ id: 'pseudo.pseudo_total_resistance', text: '', value: 80 }], optional: [] } };
  assert.ok(q.itemStats(belt, match, 'each').stats.every((s) => s.min == null));
  assert.equal(q.itemStats(belt, match, 'total').stats[0].min, 80);
});

test('BIS: outras fontes contam as runas do equipamento (a ficha conta); itens que ficam mantêm as runas', () => {
  const withRunes = q.gearResOf(ERIC, true);
  // Shield fire rune 18, gloves fire rune 18, boots lightning rune 18.
  assert.deepEqual(withRunes, { fire: 97, cold: 115, lightning: 95, chaos: 20 });
  assert.deepEqual(q.otherSourcesOf({ fire: 97, cold: 115, lightning: 95, chaos: 20 }, withRunes), { other: { ...q.ZERO_RES }, odd: false });
  // The listing's own max resistance changes the cap of the mix.
  const [c] = q.bestResCombos({ fire: 70, cold: 70, lightning: 70, chaos: 0 }, [{ slot: 'body', options: [{ slot: 'body', item: 'x', res: { ...q.ZERO_RES }, pct: 1, div: 1, maxRes: { fire: -6, cold: -6, lightning: -6, chaos: 0 } }] }]);
  assert.deepEqual(c.cap, { fire: 69, cold: 69, lightning: 69, chaos: 75 });
  assert.equal(c.over, 3);
});

test('build mudou: impressão do item muda com linha, base ou prioridade; igual para o mesmo item', () => {
  const a = { name: 'Red Maps', base: '', rarity: 'rare', mods: ['+30% to Fire Resistance'], priority: { required: [], optional: [{ id: 'x', text: '' }] } };
  assert.equal(q.itemSig(a), q.itemSig(structuredClone(a)));
  assert.notEqual(q.itemSig(a), q.itemSig({ ...a, mods: ['+35% to Fire Resistance'] }));
  assert.notEqual(q.itemSig(a), q.itemSig({ ...a, priority: { required: [{ id: 'x', text: '' }], optional: [] } }));
  assert.notEqual(q.itemSig(a), q.itemSig({ ...a, base: 'Heavy Belt' }));
});

test('totais da caixa do item: resistência total, atributos e valores da prioridade', () => {
  const lines = ['+36% to Fire Resistance', '+27 to Intelligence', '+10% to all Elemental Resistances', '+5 to all Attributes'];
  const stats = [
    { id: 'pseudo.pseudo_total_resistance', pseudo: 'allRes', lines: [], enabled: true, target: 60 },
    { id: 'explicit.es', pseudo: null, lines: ['135% increased Energy Shield'], enabled: true, target: 135 },
    { id: 'explicit.flag', pseudo: null, lines: ['Has it'], enabled: true, flag: true, target: 0 },
  ];
  const s = q.itemSummary(stats, { 'pseudo.pseudo_total_resistance': 66, 'explicit.es': 135, 'explicit.flag': 1 }, lines, (x) => x.id);
  assert.equal(s.res, 66);
  assert.deepEqual(s.attrs, { str: 5, dex: 5, int: 32 });
  assert.deepEqual(s.stats, [{ label: 'pseudo.pseudo_total_resistance', value: 66 }, { label: 'explicit.es', value: 135 }]);
});

test('abreviação clara das linhas do meu item', () => {
  assert.equal(q.shortLine('+12% to all Elemental Resistances'), '+12% all Elem Res');
  assert.equal(q.shortLine('10% increased Movement Speed'), '10% inc MS');
  assert.equal(q.shortLine('114% increased Armour and Evasion'), '114% inc Armour & Evasion');
  assert.equal(q.shortLine('+13% to Chaos Resistance'), '+13% Chaos Res');
  assert.equal(q.shortLine('-6% to all Maximum Elemental Resistances'), '-6% all Max Elem Res');
});

const { createRequire } = await import('node:module');
const { resistancesOf } = createRequire(import.meta.url)('../main/src/pob/pob-build-data.cjs');
test('resistências da ficha a partir do PoB do personagem (com o que passa do cap)', () => {
  const xml = '<PlayerStat stat="FireResist" value="69"/><PlayerStat stat="FireResistOverCap" value="14"/><PlayerStat stat="ColdResist" value="69"/><PlayerStat stat="ColdResistOverCap" value="9"/><PlayerStat stat="LightningResist" value="69"/><PlayerStat stat="LightningResistOverCap" value="8"/><PlayerStat stat="ChaosResist" value="67"/><PlayerStat stat="ChaosResistOverCap" value="0"/>';
  assert.deepEqual(resistancesOf(xml), { fire: 83, cold: 78, lightning: 77, chaos: 67 });
  assert.equal(resistancesOf('<PathOfBuilding2/>'), null);
});

const BRASS = `Item Class: Body Armours
Rarity: Unique
The Brass Dome
Champion Cuirass
--------
Quality: +20% (augmented)
Armour: 3516 (augmented)
--------
Requires: Level 58, 92 Str
--------
Sockets: S S 
--------
Item Level: 73
--------
36% increased Armour, Evasion and Energy Shield (rune)
--------
{ Implicit Modifier }
Grants 10(10-15)% of this item's Armour to Allies in your Presence
--------
{ Unique Modifier — Armour }
521(500-600)% increased Armour
{ Unique Modifier — Elemental, Fire, Cold, Lightning, Resistance }
-6(-10--5)% to all Maximum Elemental Resistances
{ Unique Modifier }
+243(200-300) to Stun Threshold
{ Unique Modifier — Critical }
Take no Extra Damage from Critical Hits — Unscalable Value
--------
The turtle's shell one day becomes its tomb.`;

test('item colado do jogo (Ctrl+Alt+C): nome, base, implícito, mods, runa, encaixes e faixas do único', () => {
  const it = q.parsePastedItem(BRASS, 'body');
  assert.equal(it.name, 'The Brass Dome');
  assert.equal(it.base, 'Champion Cuirass');
  assert.equal(it.rarity, 'unique');
  assert.equal(it.sockets, 2);
  assert.deepEqual(it.runes, ['36% increased Armour, Evasion and Energy Shield']);
  assert.equal(it.implicitCount, 1);
  assert.deepEqual(it.mods, ["Grants 10% of this item's Armour to Allies in your Presence", '521% increased Armour', '-6% to all Maximum Elemental Resistances', '+243 to Stun Threshold', 'Take no Extra Damage from Critical Hits']);
  assert.deepEqual(it.lineRanges['521% increased Armour'], { min: 500, max: 600 });
  assert.deepEqual(it.lineRanges['-6% to all Maximum Elemental Resistances'], { min: -10, max: -5 });
  assert.equal(q.parsePastedItem('qualquer coisa', 'body'), null);
});

test('item colado sem os cabeçalhos (Ctrl+C simples): raro com implícito marcado', () => {
  const t = 'Item Class: Rings\nRarity: Rare\nVortex Loop\nAmethyst Ring\n--------\nItem Level: 80\n--------\n+9% to Chaos Resistance (implicit)\n--------\n+30% to Fire Resistance\n+60 to maximum Life';
  const it = q.parsePastedItem(t, 'ring1');
  assert.deepEqual([it.name, it.base, it.implicitCount], ['Vortex Loop', 'Amethyst Ring', 1]);
  assert.deepEqual(it.mods, ['+9% to Chaos Resistance', '+30% to Fire Resistance', '+60 to maximum Life']);
});

test('2º set de armas: busca como arma, só um set conta na resistência', () => {
  assert.equal(q.slotCategory('weaponSwap', 'Gemini Bow'), q.slotCategory('weapon', 'Gemini Bow'));
  assert.equal(q.customStat({ id: 'explicit.x', text: '#% increased Physical Damage', local: 'explicit.y' }, 'weaponSwap').id, 'explicit.y');
  const gear = [
    { slot: 'weapon', mods: ['+20% to Fire Resistance'] },
    { slot: 'weaponSwap', mods: ['+30% to Cold Resistance'] },
    { slot: 'offhandSwap', mods: [] },
    { slot: 'helmet', mods: ['+10% to Fire Resistance'] },
  ];
  assert.deepEqual(q.activeSet(gear, false).map((i) => i.slot), ['weapon', 'helmet']);
  assert.deepEqual(q.activeSet(gear, true).map((i) => i.slot), ['weaponSwap', 'offhandSwap', 'helmet']);
  const r = q.gearResOf(q.activeSet(gear, false));
  assert.deepEqual([r.fire, r.cold], [30, 0]);
});

console.log(errors ? `${errors} de ${checked} testes falharam` : `${checked} testes ok`);
process.exit(errors ? 1 : 0);
