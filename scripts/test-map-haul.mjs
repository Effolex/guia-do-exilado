// Usage: npm run test:map-haul
// Currency counted for the map: which copies count (clipboard-watch.cjs, currency-count.cjs), which map gets them and the total.
import { createRequire } from 'node:module';
import { collector, installTsHarness, provide, requireMain, signal } from './fixtures/test-harness.mjs';

const { ok, same, done } = collector('currency do mapa');
const stack = (name, n, cls = 'Stackable Currency') => `Item Class: ${cls}\r\nRarity: Currency\r\n${name}\r\n--------\r\nStack Size: ${n}/20\r\n`;

// ---------- Which copies count ----------
{
  const require = createRequire(import.meta.url);
  const shared = require('../main/src/app/shared.cjs');
  const clip = { seq: 1, text: '' };
  const st = { c: false, focused: true, pending: null };
  const sent = [];
  const calls = [];
  const ipc = {};
  const watch = requireMain('shortcuts/clipboard-watch.cjs', {
    electron: { clipboard: { readText: async () => clip.text }, ipcMain: { on: (ch, fn) => (ipc[ch] = fn) } },
    real: ['app/shared.cjs', 'app/item-text.cjs', 'app/item-route.cjs', 'shortcuts/currency-count.cjs'],
    stubs: {
      'app/win32.cjs': { clipboardSequence: () => clip.seq, foregroundInfo: () => ({ poeFocused: st.focused }), isKeyDown: (vk) => (vk === 0x43 ? st.c : true), COPY_WAIT_MS: 1000 },
      'windowing/overlays.cjs': { send: (_w, ch, v) => sent.push([ch, v]) },
      'windowing/price-window.cjs': { priceRequestAge: () => -1, hasPendingPrice: () => !!st.pending, takePendingPrice: () => [st.pending, (st.pending = null)][0] },
      'windowing/compare-window.cjs': { compareRequestAge: () => -1, hasPendingCompare: () => false, takePendingCompare: () => null },
    },
    calls,
  });
  const currency = require('../main/src/shortcuts/currency-count.cjs');
  currency.registerCurrencyIpc();
  shared.config = { itemInfo: { enabled: true } };
  shared.hotkeysActive = true;
  const copy = async (text) => {
    clip.text = text;
    clip.seq++;
    await watch.clipboardTick();
    const out = sent.splice(0).filter(([ch]) => ch === 'currency:item').length;
    const popup = calls.splice(0).filter(([, fn]) => fn === 'showItem').length;
    return [out, popup];
  };
  const EX = stack('Exalted Orb', 10);
  same(await copy(EX), [0, 1], 'desligado: Ctrl+C abre a janela do item, como antes');
  currency.toggle();
  watch.stopClipboardWatch();
  same(sent.splice(0), [['currency:mode', true]], 'atalho liga e avisa a janela principal');
  same(await copy(EX), [1, 0], 'ligado: soma e não abre a janela do item');
  same(await copy(EX), [1, 0], 'outra pilha igual também soma');
  st.c = true;
  same([await copy(EX), await copy(EX)], [[1, 0], [0, 0]], 'tecla segurada: conta uma vez');
  st.c = false;
  currency.watchKey();
  same(await copy(EX), [1, 0], 'soltou e apertou de novo: conta');
  same(await copy('Classe do Item: Moedas Empilháveis\r\nRaridade: Moeda\r\nOrbe Exaltado\r\n--------\r\nTamanho da Pilha: 3/20\r\n'), [1, 0], 'jogo em português');
  same(await copy('Item Class: Uncut Skill Gems\r\nRarity: Currency\r\nUncut Skill Gem (Level 19)\r\n--------\r\nItem Level: 19\r\n'), [1, 0], 'gema bruta');
  same(await copy('Item Class: Stackable Currency\r\nRarity: Currency\r\nCryptic Key\r\n--------\r\nOpens a Strongbox again\r\n'), [1, 0], 'Cryptic Key: não empilha, mas conta');
  same(await copy('Classe do Item: Moedas Empilháveis\r\nRaridade: Moeda\r\nChave Críptica\r\n--------\r\nx\r\n'), [1, 0], 'Cryptic Key em português');
  same(await copy('Item Class: Vault Keys\r\nRarity: Normal\r\nTwilight Reliquary Key\r\n--------\r\nx\r\n'), [1, 0], 'Reliquary Key');
  same(await copy('Item Class: Inscribed Ultimatum\r\nRarity: Currency\r\nInscribed Ultimatum\r\n--------\r\nx\r\n'), [0, 1], 'provação: segue abrindo a janela do item');
  same(await copy('Item Class: Rings\r\nRarity: Rare\r\nFoo Band\r\nRuby Ring\r\n'), [0, 1], 'equipamento: segue abrindo a janela do item');
  shared.forceShowUntil = Date.now() + 5000;
  same(await copy(EX), [0, 1], 'omnikey não soma');
  shared.forceShowUntil = 0;
  st.pending = { until: Date.now() + 5000, locked: false };
  same(await copy(EX), [0, 0], 'pesquisa de preço não soma');
  st.focused = false;
  same(await copy(EX), [0, 0], 'fora do jogo nada é lido');
  st.focused = true;
  ipc['currency:stop']();
  watch.stopClipboardWatch();
  same(sent.splice(0), [['currency:mode', false]], 'desligar pela cápsula');
  ipc['currency:start']();
  watch.stopClipboardWatch();
  same([sent.splice(0), currency.isOn()], [[['currency:mode', true]], true], 'ligar pela cápsula');
  ipc['currency:start']();
  watch.stopClipboardWatch();
  same(currency.isOn(), true, 'clique duplo em ligar não desliga');
  sent.splice(0);
  ipc['currency:stop']();
  watch.stopClipboardWatch();
  sent.splice(0);
  same(await copy(EX), [0, 1], 'desligado de novo');
  shared.hotkeysActive = false;
}

// ---------- Which map, and the total ----------
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.fetch = async () => ({ ok: false, status: 404 });
const on = {};
const offered = [];
// Units per divine: 400 exalted, 40 chaos.
const lines = { 'cryptic-key': 0.3, 'twilight-reliquary-key': 0.05, divine: 1, exalted: 1 / 400, chaos: 1 / 40 };
const names = { 'cryptic-key': 'Cryptic Key', 'twilight-reliquary-key': 'Twilight Reliquary Key', divine: 'Divine Orb', exalted: 'Exalted Orb', chaos: 'Chaos Orb', mystery: 'Mystery Orb' };
// Same item, other id on poe.ninja (real case of 27/12/2026).
const forgemarks = { 'crimson-silver': { value: 0.1, name: 'Sanguar Oil' }, 'auric-gold': { value: 2, name: 'Auric Gold' } };
const asked = [];
const bridge = {
  currency: { onMode: (cb) => (on.mode = cb), onItem: (cb) => (on.item = cb), onScan: (cb) => (on.scan = cb), onRemove: (cb) => (on.remove = cb), removable: (...a) => offered.push(a), ready() {}, stop() {} },
  price: {
    leagues: async () => ({ ok: true, data: { list: [{ id: 'L', text: 'L' }], suggested: 'L' } }),
    data: async () => ({ ok: true, data: { stats: [], items: [], static: [{ id: 'Currency', label: null, entries: Object.entries(names).map(([id, text]) => ({ id, text })) }, { id: 'Forgemarks', label: null, entries: [{ id: 'sanguar-oil', text: 'Sanguar Oil' }, { id: 'auric-gold', text: 'Auric Gold' }] }] } }),
    authStatus: async () => ({ ok: true, data: { loggedIn: false } }),
    ninja: async (league, type) => (asked.push([league, type]), { ok: true, data: { rates: { exalted: 400, chaos: 40 }, primary: 'divine', lines: type === 'Forgemarks' ? forgemarks : Object.fromEntries(Object.entries(lines).map(([id, value]) => [id, { value, name: names[id] }])) } }),
  },
};
class I18n {}
installTsHarness({ virtual: { '../i18n/i18n': { I18n, TPipe: class {} }, '../../i18n/i18n': { I18n, TPipe: class {} }, './bridge': { bridge }, '../background/bridge': { bridge }, '../../background/bridge': { bridge }, rxjs: { Subject: class {} } } });
const web = '../renderer/src/web/';
const { ConfigService } = await import(web + 'background/config.service.ts');
const { DataService } = await import(web + 'background/data.service.ts');
const { ItemLangService } = await import(web + 'item-check/item-lang.service.ts');
const { PriceDataService } = await import(web + 'price-check/trade/price-data.service.ts');
const { PriceService } = await import(web + 'price-check/trade/price.service.ts');
const { MapClockService } = await import(web + 'map-check/map-clock.service.ts');
const { MapTrackerService } = await import(web + 'map-check/map-tracker.service.ts');
const { SessionTrackerService } = await import(web + 'map-check/session-tracker.service.ts');
const { MapHaulService } = await import(web + 'map-check/map-haul.service.ts');
const { haulFor, haulPerHour, readBags, readHaul } = await import(web + 'map-check/map-haul.ts');

const clock = signal(null);
provide(ConfigService, { config: signal({ price: { league: '', accountName: '', coreCurrency: 'exalted' } }), patch() {} });
provide(DataService, { gameName: (n) => n });
provide(I18n, { t: (k, v) => k + (v ? JSON.stringify(v) : ''), lang: () => 'pt-BR' });
provide(ItemLangService, { isPt: () => false, translate: (t) => t });
provide(MapClockService, { clock });
const runs = signal([]);
const cleared = [];
const maps = {
  mapOf: (id) => ({ name: id }),
  runs,
  cleared$: { subscribe: (fn) => cleared.push(fn) },
  runOf: (id, seed) => runs().find((r) => r.mapId === id && r.seed === seed),
  setDiv: (run, div) => runs.update((l) => l.map((r) => (r === run ? { ...r, div } : r))),
};
provide(MapTrackerService, maps);
// The maps of the open session.
const inSession = signal([]);
provide(SessionTrackerService, { currentMaps: inSession });
provide(PriceDataService, new PriceDataService());
const prices = new PriceService();
provide(PriceService, prices);
const haul = new MapHaulService();

const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};
const take = async (name, n) => {
  on.item(stack(name, n));
  await settle();
};
const at = (areaId, seed, inside = true) => clock.set({ areaId, seed, secs: 0, since: inside ? 1 : null, inside, seen: true });
const total = () => haul.view().total.map((a) => a.n + ' ' + a.unit).join(' = ');

same(haul.view(), null, 'desligado e sem nada: não aparece');
on.mode(true);
same(haul.view().note, 'haul.noMap', 'ligado fora de mapa: diz para entrar em um');
await take('Exalted Orb', 5);
same([haul.view().note, haul.view().canUndo], ['haul.noMap', false], 'sem mapa nada é contado');
at('mapsteppe', '1');
await take('Exalted Orb', 5);
same([total(), haul.view().note], ['5 ex', '+5 Exalted Orb'], 'menos de 1 chaos: só exalted');
await take('Exalted Orb', 5);
same(total(), '1 c = 10 ex', '1 chaos ou mais: chaos e exalted');
await take('Chaos Orb', 38);
same(total(), '39 c = 390 ex', 'quase 1 divine: ainda chaos e exalted');
await take('Chaos Orb', 1);
same(total(), '1 div = 40 c', '1 divine ou mais: divine e chaos');
haul.undo();
same([total(), haul.view().note], ['39 c = 390 ex', '−1 Chaos Orb'], 'desfazer tira a última');
at('mapsteppe', '1', false);
await take('Chaos Orb', 1);
same([total(), haul.view().map], ['1 div = 40 c', 'mapsteppe'], 'no esconderijo: soma no mapa de onde saiu');
on.mode(false);
same(haul.view(), null, 'desligado no esconderijo: some');
at('mapsteppe', '1');
same([haul.view().on, total()], [false, '1 div = 40 c'], 'desligado dentro do mapa: o total fica');
on.mode(true);
await take('Mystery Orb', 2);
same([total(), haul.view().note], ['1 div = 40 c', '+2 Mystery Orb · haul.unpriced{"n":1}'], 'sem preço: avisa e não entra no total');
at('mapsteppe', '2');
await take('Divine Orb', 2);
same(total(), '2 div = 80 c', 'mesmo mapa em outra instância: começa do zero');
on.item(stack('Divine Orb', 1));
on.item(stack('Divine Orb', 1));
await settle();
same(total(), '4 div = 160 c', 'duas cópias seguidas: as duas entram');
on.item(stack('Divine Orb', 1));
at('mapmire', '3');
haul.followMap(); // the effect of the app
await settle();
same([total(), haul.view().canUndo], ['0 ex', false], 'entrou em outro mapa antes da leitura terminar: não soma no mapa errado');
// The effect of the app: the total goes to the run of that map.
const record = (counting) => haul.record(haul.haul(), counting);
runs.set([{ mapId: 'mapmire', seed: '3', secs: 60 }]);
record(false);
same(runs()[0].div, undefined, 'na cidade sem contar nada: o mapa não vira zero');
record(true);
same(runs()[0].div, 0, 'contando dentro do mapa: vale zero até a primeira pilha');
await take('Divine Orb', 3);
await take('Chaos Orb', 20);
record(true);
same(runs()[0].div, 3.5, 'total guardado no mapa');
haul.undo();
record(false);
same(runs()[0].div, 3, 'desfazer também corrige o que foi guardado');
lines.divine = 1;
lines.chaos = 1 / 10;
same(total(), '3 div = 120 c', 'preço que muda depois não mexe no que já foi contado');
cleared.forEach((fn) => fn([]));
same(haul.haul().stacks.length, 1, 'histórico apagado na primeira ida ao mapa: segue contando');
runs.set([{ mapId: 'mapmire', seed: '3', secs: 0 }]);
cleared.forEach((fn) => fn([]));
same(haul.haul().stacks.length, 0, 'histórico apagado: a conta recomeça junto do tempo');
// Items that do not stack: one per copy.
at('mapsteppe', '6');
on.item('Item Class: Stackable Currency\r\nRarity: Currency\r\nCryptic Key\r\n--------\r\nOpens a Strongbox again\r\n');
await settle();
same([haul.view().div, haul.view().note], [0.3, '+1 Cryptic Key'], 'Cryptic Key entra no total com preço');
on.item('Item Class: Vault Keys\r\nRarity: Normal\r\nTwilight Reliquary Key\r\n--------\r\nOpens a chest\r\n');
await settle();
same([haul.view().div, haul.view().note], [0.35, '+1 Twilight Reliquary Key'], 'Reliquary Key também');
// Divines per hour in the capsule.
const rate = (now) => haulPerHour(haul.view(), now);
at('mapsteppe', '7');
same(rate(1000), null, 'nada contado: sem divines por hora');
await take('Divine Orb', 2);
clock.set({ areaId: 'mapsteppe', seed: '7', secs: 300, since: 1000, inside: true, seen: true });
same([rate(1000), rate(301_000)], [24, 12], 'dentro do mapa: cai enquanto o tempo passa, somando as idas');
clock.set({ areaId: 'mapsteppe', seed: '7', secs: 600, since: null, inside: false, seen: true });
same([rate(1000), rate(9e9)], [12, 12], 'no esconderijo: o tempo do mapa está parado');
runs.set([{ mapId: 'mapsteppe', seed: '7', secs: 1200 }]);
clock.set(null);
same(rate(1000), 6, 'app reaberto na cidade: usa o tempo do histórico');
// Maps finished without counting share the next count.
{
  const go = (seed, secs = 0) => {
    clock.set({ areaId: 'mapsteppe', seed, secs, since: null, inside: true, seen: true });
    runs.update((l) => [...l, { mapId: 'mapsteppe', seed, at: Number(seed), secs: 0 }]);
    haul.followMap();
  };
  const leave = (seed, secs) => {
    runs.update((l) => l.map((r) => (r.seed === seed ? { ...r, secs } : r)));
    inSession.set(runs().filter((r) => r.secs > 0));
  };
  const divs = () => (record(false), runs().map((r) => r.div));
  runs.set([]);
  haul.haul.set(null);
  go('21');
  same(haul.split(), null, 'primeiro mapa: nada para dividir');
  leave('21', 600);
  go('22');
  same(haul.split(), { on: true, maps: 2, names: 'mapsteppe' }, 'mapa novo: já vem marcado');
  leave('22', 600);
  go('23', 1200);
  leave('23', 1200);
  same(haul.split().maps, 3, 'vai juntando os mapas sem contagem');
  await take('Divine Orb', 6);
  same([divs(), haul.view().div, haul.view().maps, haulPerHour(haul.view(), 0)], [[2, 2, 2], 6, 3, 9], 'partes iguais; divines por hora com o tempo dos três');
  haul.toggleSplit();
  same([divs(), haulPerHour(haul.view(), 0)], [[undefined, undefined, 6], 18], 'desmarcado depois de contar: tudo volta para o mapa atual');
  haul.toggleSplit();
  haul.undo();
  same(divs().slice(0, 2), [undefined, undefined], 'desfazer a única pilha: os anteriores voltam a ficar sem contagem');
  await take('Divine Orb', 3);
  same(divs(), [1, 1, 1], 'marcado de novo');
  same(readHaul(JSON.stringify(haul.haul())).waiting, haul.haul().waiting, 'a divisão volta depois de reabrir o app');
  go('24');
  same(haul.split(), null, 'depois de contar: o próximo mapa começa um grupo novo');
  leave('24', 60);
  go('25');
  haul.toggleSplit();
  leave('25', 60);
  go('26');
  same([haul.split().maps, haul.split().on], [2, true], 'desmarcou: os de antes saem, e o próximo mapa vem marcado');
  await take('Divine Orb', 4);
  same(divs(), [1, 1, 1, undefined, 2, 2], 'a contagem já feita não é dividida de novo');
  go('27');
  leave('27', 60);
  inSession.set([]);
  go('28');
  same(haul.split(), null, 'mapa de outra sessão ou apagado dela não entra');
}
// The inventory read from the screen: what the player always carries is not loot.
{
  runs.set([]);
  let scanId = 0;
  const scan = async (items, doubts = [], hidden = 0, own = undefined) => {
    on.scan({ own, id: ++scanId, ok: true, items: Object.entries(items).map(([id, n]) => ({ name: names[id].toLowerCase(), icon: id + '.png', n })), doubts, hidden });
    await settle();
  };
  const go = (seed, inside = true) => (at('mapsteppe', seed, inside), haul.followMap());
  const div = () => haul.view().div;
  go('41');
  await scan({ exalted: 20 }, [{ name: 'divine orb', icon: '', n: null }]);
  ok(haul.view().note.startsWith('haul.read.again'), 'primeira leitura com dúvida: pede para ler de novo');
  await scan({ exalted: 20, chaos: 4 });
  same([div(), haul.view().note], [0, 'haul.read.own{"n":2}'], 'primeira leitura: é o estoque do jogador, nada somado');
  await scan({ exalted: 20, chaos: 4, divine: 1 });
  same([div(), haul.view().got], [1, [{ name: 'Divine Orb', icon: 'divine.png', n: 1 }]], 'soma só o que passou do estoque e mostra o que leu');
  go('41', false);
  await scan({ exalted: 20, chaos: 4, divine: 1 });
  same([div(), haul.view().note], [1, 'haul.read.same'], 'tecla de novo no esconderijo: não soma outra vez nem vira estoque');
  await scan({ exalted: 20, chaos: 4, divine: 3, mystery: 2 });
  same(div(), 3, 'leitura seguinte soma só o que entrou depois');
  haul.undo();
  same([div(), haul.haul().stacks.length, haul.view().got], [1, 1, []], 'desfazer tira a leitura inteira');
  await scan({ exalted: 20, chaos: 4, divine: 3 });
  same(div(), 3, 'e ela pode ser lida de novo');
  await take('Mystery Orb', 2);
  await scan({ exalted: 20, chaos: 4, divine: 3, mystery: 2 });
  same(haul.haul().stacks.filter((s) => s.id === 'mystery').length, 1, 'pilha já somada com Ctrl+C não soma de novo na leitura');
  await scan({ exalted: 20, divine: 3, mystery: 2 }, [{ name: 'chaos orb', icon: '', n: null }]);
  ok(haul.view().note.includes('Chaos Orb'), 'dúvida: diz qual não foi lida');
  await scan({ exalted: 20, chaos: 4, divine: 3, mystery: 2 });
  same(div(), 3, 'estoque que não deu para ler uma vez não vira ganho depois');
  await scan({ exalted: 15, chaos: 4 });
  ok(haul.view().note.startsWith('haul.read.own{"n":2}'), 'guardou o loot no esconderijo: o estoque é atualizado');
  go('42');
  await scan({ exalted: 16, chaos: 4 });
  same([haul.haul().stacks.map((s) => [s.id, s.n])], [[['exalted', 1]]], 'mapa seguinte: conta sobre o estoque novo');
  go('42', false);
  go('43');
  await scan({ exalted: 17, chaos: 4 });
  same([haul.haul().stacks.map((s) => [s.id, s.n])], [[['exalted', 2]]], 'outro mapa: volta a comparar com o estoque');
  const loot = haul.haul().stacks.length;
  await scan({ exalted: 30 }, [{ name: 'chaos orb', icon: '', n: null }], 0, true);
  ok(haul.view().note.startsWith('haul.read.again'), 'recalibrar com dúvida: pede para ler de novo');
  same(haul.bags().own, { exalted: 15, chaos: 4 }, 'e o estoque salvo continua o mesmo');
  await scan({ exalted: 30, divine: 1 }, [], 0, true);
  same([haul.haul().stacks.length, haul.bags().own, haul.view().note], [loot, { exalted: 30, divine: 1 }, 'haul.read.own{"n":2}'], 'recalibrar dentro do mapa: troca o estoque e não soma nada');
  haul.undo();
  same(haul.bags().own, { exalted: 30, divine: 1 }, 'desfazer a leitura anterior não traz o estoque antigo de volta');
  await scan({ exalted: 32, divine: 1 });
  same(haul.haul().stacks.map((s) => [s.id, s.n]), [['exalted', 2]], 'depois de recalibrar, soma só o que passou do estoque novo');
  // The list of what was added waits for the next action of the player, however long it takes.
  const names2 = () => haul.view().got.map((g) => g.name);
  same(names2(), ['Exalted Orb'], 'a lista do que somou fica embaixo da cápsula');
  go('43', false);
  go('43');
  same(names2(), ['Exalted Orb'], 'ir ao esconderijo e voltar ao mesmo mapa não tira a lista');
  await take('Mystery Orb', 1);
  same(names2(), [], 'Ctrl+C tira a lista');
  await scan({ exalted: 33, divine: 1, mystery: 1 });
  same(names2().length > 0, true, 'nova leitura mostra a lista de novo');
  on.mode(false);
  on.mode(true);
  same(names2(), [], 'parar de contar tira a lista');
  await scan({ exalted: 34, divine: 1, mystery: 1 });
  same(names2(), ['Exalted Orb'], 'outra leitura');
  go('43', false);
  go('44');
  same(names2(), [], 'outro mapa tira a lista');
  // The x over each item read.
  go('50');
  await scan({ exalted: 10, chaos: 5 }, [], 0, true);
  const x = async (item, id = scanId) => (on.remove({ scan: id, item }), await settle());
  const got = () => haul.haul().stacks.map((s) => [s.id, s.n]);
  await scan({ exalted: 12, chaos: 5, divine: 3 });
  same([got(), offered.at(-1)], [[['exalted', 2], ['divine', 3]], [scanId, [0, 2]]], 'x só no que foi somado: o que já era do estoque não tem');
  await x(2, scanId - 1);
  same(got().length, 2, 'x de uma leitura antiga não faz nada');
  await x(0);
  same([got(), haul.bags().own.exalted, names2()], [[['divine', 3]], 10, ['Divine Orb']], 'x tira só o que passou do estoque, também da lista');
  await x(0);
  same(got(), [['divine', 3]], 'o mesmo x duas vezes não tira de novo');
  await scan({ exalted: 12, chaos: 5, divine: 3 });
  same(got(), [['divine', 3]], 'ler de novo não traz de volta o que foi tirado');
  await scan({ exalted: 12, chaos: 5, divine: 4 });
  await x(2);
  same(got(), [['divine', 3]], 'x tira só a parte daquela leitura');
  await take('Divine Orb', 1);
  await scan({ exalted: 12, chaos: 5, divine: 4 });
  same(got().reduce((t, [, n]) => t + n, 0), 4, 'tirado e somado de volta com Ctrl+C: a leitura seguinte não conta de novo');
  await scan({ exalted: 12, chaos: 5 }, [], 0, true);
  await x(0);
  same([haul.bags().own, haul.view().note], [{ exalted: 0, chaos: 5 }, 'haul.read.notOwn{"n":12,"name":"Exalted Orb"}'], 'depois de salvar o estoque, o x tira do estoque');
  await scan({ exalted: 12, chaos: 5 });
  same(got().at(-1), ['exalted', 12], 'e a leitura seguinte soma a pilha');
  go('50', false);
  go('51');
  await scan({ exalted: 32, divine: 1 });
  on.scan({ ok: false, error: 'closed' });
  await settle();
  same([haul.view().note, haul.haul().stacks.length], ['haul.read.closed', 2], 'inventário fechado: avisa e não mexe na conta');
  same([readBags('{"own":{"a":1},"last":{"a":"x"}}'), readBags('{')], [{ own: { a: 1 }, last: null }, { own: null, last: null }], 'estoque estragado é ignorado');
}
same(readHaul('{"areaId":"a","seed":"1","stacks":[{"id":"x","group":"g","text":"X","n":2}]}').stacks[0].one, null, 'pilha salva pela versão anterior: preço procurado de novo');
same(haulFor(null, { areaId: 'a', seed: '1' }).stacks, [], 'mapa novo sem nada');
ok(asked.every(([league]) => league === 'L'), 'preços sempre da liga atual');
same(readHaul('{"areaId":"a","seed":"1","stacks":[{"id":"x"},null]}'), { areaId: 'a', seed: '1', stacks: [], waiting: [] }, 'dado estragado é ignorado');
same([readHaul(null), readHaul('{')], [null, null], 'nada salvo');
same(await prices.unitPrice({ id: 'auric-gold', group: 'Forgemarks', text: 'Auric Gold' }), 2, 'item da liga: preço da categoria dele');
same(await prices.unitPrice({ id: 'sanguar-oil', group: 'Forgemarks', text: 'Sanguar Oil' }), 0.1, 'id diferente no poe.ninja: acha pelo nome');
same(await prices.unitPrice({ id: 'bloodstone-of-sevira', group: 'Forgemarks', text: 'Bloodstone of Sevira' }), null, 'sem preço no poe.ninja: nada é inventado');
done();
