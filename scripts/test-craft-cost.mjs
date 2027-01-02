// Usage: npm run test:craft-cost
// Cost of a craft in the F7 overlay: the key as a toggle, which copies count, start and end by the item, and the history.
import { createRequire } from 'node:module';
import { collector, installTsHarness, provide, requireMain, signal } from './fixtures/test-harness.mjs';

const { ok, same, done } = collector('gasto de craft');
const stack = (name, n) => `Item Class: Stackable Currency\r\nRarity: Currency\r\n${name}\r\n--------\r\nStack Size: ${n}/20\r\n`;
const item = (rarity, names, mods = [], { cls = 'Rings', level = 82 } = {}) => `Item Class: ${cls}\r\nRarity: ${rarity}\r\n${names.join('\r\n')}\r\n--------\r\nItem Level: ${level}\r\n${mods.length ? '--------\r\n' + mods.join('\r\n') + '\r\n' : ''}`;
const RING = item('Normal', ['Sapphire Ring']);
const MAGIC = item('Magic', ["Beryl Sapphire Ring of the Fox"], ['+20 to maximum Life']);
const RARE = item('Rare', ['Dread Turn', 'Sapphire Ring'], ['+90 to maximum Life', '+30% to Fire Resistance']);

const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
};

// ---------- F7 shows and hides; which copies go to the craft ----------
{
  const require = createRequire(import.meta.url);
  const shared = require('../main/src/app/shared.cjs');
  const clip = { seq: 1, text: '' };
  const st = { c: false, focused: true, ready: true };
  const sent = [];
  const calls = [];
  const cleared = { n: 0 };
  const ipc = {};
  // Who has the keyboard; refuse: Windows keeps it in the game.
  const os = { fg: 'game', refuse: false };
  class BrowserWindow {
    webContents = { on() {}, getZoomFactor: () => 1 };
    __ready = false;
    shown = false;
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
    loadURL() {}
    on() {}
    isDestroyed = () => false;
    canFocus = false;
    isVisible = () => this.shown;
    isFocused = () => os.fg === this;
    isFocusable = () => this.canFocus;
    setFocusable(v) {
      this.canFocus = v;
    }
    focus() {
      if (this.canFocus && !os.refuse) os.fg = this;
    }
    blur() {
      if (os.fg === this) os.fg = 'other';
    }
    setBounds() {}
    getBounds = () => ({ x: 0, y: 0, width: 1, height: 1 });
    showInactive() {
      this.shown = true;
    }
    hide() {
      this.shown = false;
    }
  }
  const watch = requireMain('shortcuts/clipboard-watch.cjs', {
    electron: { BrowserWindow, clipboard: { readText: async () => clip.text }, ipcMain: { on: (ch, fn) => (ipc[ch] = fn), handle: (ch, fn) => (ipc[ch] = fn) }, screen: { getDisplayNearestPoint: () => ({ bounds: { width: 1920, height: 1080 }, scaleFactor: 1 }), getCursorScreenPoint: () => ({ x: 0, y: 0 }) } },
    real: ['app/shared.cjs', 'app/item-text.cjs', 'app/item-route.cjs', 'shortcuts/currency-count.cjs', 'shortcuts/craft-cost.cjs', 'windowing/stash-window.cjs', 'windowing/overlay-exclusive.cjs', 'windowing/overlay-show.cjs'],
    stubs: {
      'app/constants.cjs': { PRELOAD: '' },
      'app/win32.cjs': { clipboardSequence: () => clip.seq, foregroundInfo: () => ({ poeFocused: st.focused }), isKeyDown: (vk) => (vk === 0x43 ? st.c : vk === 0x11), COPY_WAIT_MS: 1000, gameClientRect: () => null, foregroundHandle: () => os.fg, sameWindow: (a, b) => a === b, restoreForeground: (h) => ((os.fg = h), true), focusGameWindow: () => ((os.fg = 'game'), true) },
      'windowing/overlays.cjs': { send: (_w, ch, v) => sent.push([ch, v]), whenOverlayReady: async (w) => (await new Promise((r) => setImmediate(r)), (w.__ready = st.ready)) },
      'windowing/scan-marks.cjs': { clearStashMarks: () => void cleared.n++ },
      'windowing/price-window.cjs': { priceRequestAge: () => -1, hasPendingPrice: () => false, takePendingPrice: () => null },
      'windowing/compare-window.cjs': { compareRequestAge: () => -1, hasPendingCompare: () => false, takePendingCompare: () => null },
    },
    calls,
  });
  const currency = require('../main/src/shortcuts/currency-count.cjs');
  const craft = require('../main/src/shortcuts/craft-cost.cjs');
  const stash = require('../main/src/windowing/stash-window.cjs');
  currency.registerCurrencyIpc();
  craft.registerCraftIpc();
  stash.registerStashIpc();
  shared.config = { itemInfo: { enabled: true } };
  shared.hotkeysActive = true;
  const press = async () => (stash.toggleStash(), await settle(), stash.isStashOpen());
  same([await press(), await press(), await press()], [true, false, true], 'F7 liga, desliga e liga');
  stash.hideStash();
  shared.stashWin.__ready = false;
  stash.toggleStash();
  stash.toggleStash();
  await settle();
  same(stash.isStashOpen(), false, 'F7 de novo enquanto carrega: não abre depois');
  st.focused = false;
  same(await press(), false, 'fora do jogo não abre');
  st.focused = true;
  same(await press(), true, 'e a próxima vez abre normalmente');
  stash.hideStash();
  st.ready = false;
  shared.stashWin.__ready = false;
  same(await press(), false, 'página não carregou');
  st.ready = true;
  same(await press(), true, 'a tecla volta a abrir depois da falha');

  const copy = async (text) => {
    clip.text = text;
    clip.seq++;
    sent.length = calls.length = 0;
    await watch.clipboardTick();
    return [sent.find(([ch]) => /:item$/.test(ch))?.[0] ?? '', calls.some(([, fn]) => fn === 'showItem')];
  };
  same(await copy(RING), ['', true], 'sem a janela principal pronta: tudo como antes');
  ipc['craft:state']({}, { phase: 'idle' });
  same(await copy(stack('Exalted Orb', 5)), ['', true], 'pilha sem craft começado: abre a janela do item');
  same(await copy(RING), ['craft:item', false], 'item com o F7 aberto: vai para o craft');
  ipc['craft:state']({}, { phase: 'open' });
  currency.toggle();
  same(await copy(stack('Exalted Orb', 5)), ['craft:item', false], 'pilha durante o craft: não soma também no mapa');
  same(sent.find(([ch]) => ch === 'craft:item')[1].stack, true, 'diz que é uma pilha');
  st.c = true;
  same([await copy(RING), await copy(RING)], [['craft:item', false], ['', false]], 'Ctrl+C segurado conta uma vez');
  st.c = false;
  currency.watchKey();
  ipc['craft:state']({}, { phase: 'done' });
  same(await copy(stack('Exalted Orb', 6)), ['currency:item', false], 'craft terminado: a pilha volta para o mapa');
  ipc['craft:state']({}, { phase: 'open' });
  stash.hideStash();
  same(await copy(stack('Exalted Orb', 7)), ['currency:item', false], 'F7 fechado: a pilha vai para o mapa');
  same(await copy(RING), ['', true], 'F7 fechado: o item abre a janela dele');
  // The marks over the stash go with the overlay.
  const clears = (fn) => ((cleared.n = 0), fn(), cleared.n > 0);
  const state = (v) => () => ipc['craft:state']({}, v);
  same(await press(), true, 'F7 aberto de novo');
  state({ phase: 'open' })();
  same(
    [clears(() => stash.toggleStash()), clears(state({ phase: 'open' })), clears(state({ phase: 'open', mini: true })), clears(state({ phase: 'open', mini: true })), clears(state({ phase: 'open', noStash: true })), clears(state({ phase: 'done' })), clears(state({ phase: 'idle' }))],
    [true, false, true, false, true, true, true],
    'marcas da leitura somem ao fechar com o F7, minimizar, esconder no olho, finalizar e descartar',
  );
  state({ phase: 'open' })();
  // Typing an amount: the panel gets the keyboard on a click and the game gets it back.
  stash.hideStash();
  same([await ipc['stash:focus'](), os.fg], [false, 'game'], 'com o F7 fechado, o teclado não sai do jogo');
  await press();
  same([await ipc['stash:focus'](), os.fg === shared.stashWin, stash.isStashTyping()], [true, true, true], 'clicar no campo passa o teclado para o painel');
  ipc['stash:blur']();
  same([os.fg, shared.stashWin.canFocus, stash.isStashOpen()], ['game', false, true], 'terminar devolve o teclado ao jogo e o painel fica');
  await ipc['stash:focus']();
  await press();
  same([os.fg, stash.isStashOpen()], ['game', false], 'fechar o F7 digitando também devolve');
  await press();
  os.refuse = true;
  same([await ipc['stash:focus'](), os.fg, shared.stashWin.canFocus], [false, 'game', false], 'o Windows recusou: o teclado continua no jogo');
  os.refuse = false;
  stash.hideStash();
  // Shown only as its cost.
  const exclusive = require('../main/src/windowing/overlay-exclusive.cjs');
  ipc['craft:state']({}, { phase: 'open', mini: true });
  await press();
  exclusive.closeOthers('price');
  same([stash.isStashOpen(), exclusive.closeUnpinned(), await copy(stack('Exalted Orb', 8))], [true, [], ['craft:item', false]], 'minimizado: Esc e outra janela não fecham, e continua contando');
  same(await press(), false, 'mas o F7 fecha');
  await press();
  ipc['craft:state']({}, { phase: 'done', mini: true });
  exclusive.closeOthers('price');
  same(stash.isStashOpen(), false, 'sem craft em andamento, outra janela fecha como antes');
  watch.stopClipboardWatch();
  shared.hotkeysActive = false;
}

// ---------- The craft ----------
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.fetch = async () => ({ ok: false, status: 404 });
const on = {};
const values = { divine: 1, exalted: 1 / 400, chaos: 1 / 40, regal: 1 / 100 };
const names = { divine: 'Divine Orb', exalted: 'Exalted Orb', chaos: 'Chaos Orb', regal: 'Regal Orb', mystery: 'Mystery Orb' };
const bridge = {
  craft: { onItem: (cb) => (on.item = cb), onScan: (cb) => (on.scan = cb), onCommand: (cb) => (on.cmd = cb), sendState() {} },
  price: {
    leagues: async () => ({ ok: true, data: { list: [{ id: 'L', text: 'L' }], suggested: 'L' } }),
    data: async () => ({ ok: true, data: { stats: [], items: [], static: [{ id: 'Currency', label: null, entries: Object.entries(names).map(([id, text]) => ({ id, text })) }] } }),
    authStatus: async () => ({ ok: true, data: { loggedIn: false } }),
    ninja: async () => ({ ok: true, data: { rates: { exalted: 400, chaos: 40 }, primary: 'divine', lines: Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value, name: names[id] }])) } }),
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
const { CraftCostService } = await import(web + 'craft-cost/craft-cost.service.ts');
const { itemBlocks, itemHead, readCraft, readHistory, sameItem } = await import(web + 'craft-cost/craft-cost.ts');

provide(ConfigService, { config: signal({ price: { league: '', accountName: '', coreCurrency: 'exalted' } }), patch() {} });
provide(DataService, { gameName: (n) => n });
provide(I18n, { t: (k) => k, lang: () => 'pt-BR' });
provide(ItemLangService, { isPt: () => false, translate: (t) => t });
provide(PriceDataService, new PriceDataService());
provide(PriceService, new PriceService());
const cost = new CraftCostService();
const take = async (text, isStack = true) => {
  // A craft's id is the time it started: two of them never share a millisecond.
  if (!isStack) await new Promise((r) => setTimeout(r, 3));
  on.item({ text, stack: isStack });
  await settle();
};
const orb = (id, n) => take(stack(names[id], n));
const total = () => cost.view().total.map((a) => a.n + ' ' + a.unit).join(' = ');
const rows = () => cost.view().rows.map((r) => [r.id, r.had, r.now, r.spent]);

same(cost.view().phase, 'idle', 'nada começado');
await take(RING, false);
same([cost.view().phase, cost.view().before], ['open', { name: 'Sapphire Ring', rarity: 'normal' }], 'Ctrl+C no item começa o craft');
await take(RING, false);
same([cost.view().phase, cost.view().note], ['open', 'craftcost.unchanged'], 'o mesmo item sem mudança não finaliza');
await orb('exalted', 300);
await orb('regal', 5);
await orb('chaos', 20);
await orb('chaos', 20);
same([rows(), cost.view().note], [[['exalted', 300, null, null], ['regal', 5, null, null], ['chaos', 20, null, null]], 'craftcost.did.equal'], 'pilhas gravadas; copiar duas vezes sem gastar não conta como lida');
on.cmd({ type: 'buy' });
await orb('regal', 3);
same([rows()[1], cost.view().buying], [['regal', 8, null, null], false], 'compra no meio soma no que havia, uma pilha por clique');
on.cmd({ type: 'pay-skip' });
await take(item('Rare', ['Gale Knuckle', 'Ruby Ring']), false);
same([cost.view().phase, cost.view().other], ['open', 'Gale Knuckle'], 'outro item: pergunta em vez de finalizar');
await take(RARE, false);
same([cost.view().phase, cost.view().after, cost.view().pending, cost.view().other], ['end', { name: 'Dread Turn', rarity: 'rare' }, 3, ''], 'o mesmo item craftado finaliza, com outro nome e raridade');
await orb('divine', 2);
same([rows().length, cost.view().note], [3, 'craftcost.did.late'], 'currency que não foi gravada antes: avisa e não entra');
await orb('exalted', 100);
await orb('regal', 7);
same([cost.view().phase, cost.history().length], ['end', 0], 'falta uma pilha: ainda não salva');
on.cmd({ type: 'empty', id: 'chaos' });
same([cost.view().phase, rows()], ['done', [['exalted', 300, 100, 200], ['regal', 8, 7, 1], ['chaos', 20, 0, 20]]], 'Acabou fecha a última e o craft termina sozinho');
same(total(), '1,01 div = 40,4 c', 'total: 0,5 + 0,01 + 0,5 divine');
const saved = cost.history()[0];
same([saved.rows.map((r) => [r.text, r.n]), itemHead(saved.before).name, itemHead(saved.after).name], [[['Exalted Orb', 200], ['Regal Orb', 1], ['Chaos Orb', 20]], 'Sapphire Ring', 'Dread Turn'], 'histórico: gasto, item inicial e item final');
on.cmd({ type: 'undo' });
same([cost.view().phase, cost.history().length], ['end', 0], 'desfazer reabre o craft e tira do histórico');
await orb('chaos', 20);
same([cost.view().phase, cost.history()[0].rows.length], ['done', 2], 'currency que sobrou inteira não aparece no gasto');
cost.patch(saved.id, { base: 2, sold: 5 });
same([cost.history()[0].base, cost.history()[0].sold], [2, 5], 'preço do item base e de venda');

// Stacks copied before the item at the end, and prices.
await new Promise((r) => setTimeout(r, 2));
await take(MAGIC, false);
same(cost.view().phase, 'open', 'outro Ctrl+C em item depois de terminar começa um craft novo');
await orb('exalted', 10);
await orb('mystery', 4);
await orb('exalted', 6);
await orb('mystery', 1);
same([cost.view().phase, rows()[0], total()], ['open', ['exalted', 10, 6, 4], '4 ex'], 'durante o craft: copiar de novo mostra o gasto até agora e não mexe no início');
await take(RARE, false);
same([cost.view().phase, cost.view().pending], ['end', 2], 'lidas antes do item: pode ter usado mais, não salva sozinho');
on.cmd({ type: 'finish' });
same([cost.view().phase, total(), cost.view().note, cost.history().length], ['done', '4 ex', 'haul.unpriced', 2], 'e termina com ele; sem preço avisa e fica fora do total');

// The item is not recognised: the player decides.
await take(RING, false);
await orb('exalted', 10);
await take(item('Rare', ['X', 'Sapphire Ring'], [], { level: 10 }), false);
same(cost.view().other, 'X', 'nível do item diferente: pergunta');
on.cmd({ type: 'same' });
same([cost.view().phase, cost.view().after.name], ['end', 'X'], 'É o mesmo');
await orb('exalted', 15);
same([cost.view().note, rows()[0][3]], ['craftcost.did.more', 0], 'mais do que havia: avisa, e o gasto não fica negativo');
on.cmd({ type: 'undo' });
on.cmd({ type: 'discard' });
same([cost.view().phase, cost.history().length], ['idle', 2], 'descartar não salva');
on.item({ text: stack('Exalted Orb', 9), stack: true });
await take(RING, false);
same(rows(), [], 'cópia de antes do craft não entra no craft novo');
await take(RARE, false);
same([cost.view().phase, cost.view().note, cost.history().length], ['end', 'craftcost.noStacks', 2], 'sem nenhuma currency gravada: não salva um craft vazio');

on.cmd({ type: 'discard' });

// A purchase takes one currency and brings another: what was paid is not spent on the craft.
await take(RING, false);
await orb('regal', 5);
on.cmd({ type: 'remove', id: 'regal' });
on.cmd({ type: 'buy' });
await orb('regal', 5);
same(cost.view().paying, [], 'nenhuma outra currency gravada: não pergunta o pagamento');
await orb('exalted', 300);
await orb('exalted', 290);
on.cmd({ type: 'buy' });
await orb('regal', 3);
same(cost.view().paying, ['exalted'], 'depois da compra pergunta com o que pagou, menos a própria comprada');
for (const n of [0, -5, 1.5, 301, NaN]) on.cmd({ type: 'pay', id: 'exalted', n });
on.cmd({ type: 'pay', id: 'regal', n: 1 });
same(cost.view().paying, ['exalted'], 'quantidade ou moeda que não vale: continua perguntando');
on.cmd({ type: 'pay', id: 'exalted', n: 100 });
same([cost.view().paying, cost.view().rows[1].paid, rows()[1]], [[], 100, ['exalted', 300, null, null]], 'pago registrado; a leitura de antes da compra não vale mais');
await orb('exalted', 200);
same(cost.view().note, 'craftcost.did.equal', 'o que havia agora já desconta o pago');
on.cmd({ type: 'buy' });
on.cmd({ type: 'pay-only' });
same([cost.view().buying, cost.view().paying], [false, ['exalted', 'regal']], 'Só paguei: pergunta sem esperar uma pilha');
on.cmd({ type: 'pay', id: 'exalted', n: 50 });
on.cmd({ type: 'undo' });
same(cost.view().rows[1].paid, 100, 'desfazer devolve o pagamento');
await take(RARE, false);
await orb('exalted', 180);
on.cmd({ type: 'pay-only' });
await orb('regal', 6);
same([cost.view().phase, rows()], ['end', [['regal', 8, 6, 2], ['exalted', 300, 180, 20]]], 'com a pergunta aberta o craft não é salvo');
const before = cost.history().length;
on.cmd({ type: 'pay', id: 'exalted', n: 5 });
same([cost.view().phase, cost.history().length - before, cost.history()[0].rows.map((r) => r.n)], ['done', 1, [2, 15]], 'pagamento lembrado no fim: desconta, mantém a leitura e salva');
on.cmd({ type: 'undo' });
on.cmd({ type: 'pay-only' });
on.cmd({ type: 'pay-skip' });
same([cost.view().phase, cost.history()[0].rows.map((r) => r.n)], ['done', [2, 20]], 'Paguei com outra: não desconta nada e termina');
on.cmd({ type: 'undo' });
on.cmd({ type: 'buy' });
await orb('regal', 1);
on.cmd({ type: 'remove', id: 'exalted' });
same([cost.view().phase, cost.view().paying], ['done', []], 'tirar da conta a única moeda da pergunta: ela some e o craft termina');
same(readCraft(JSON.stringify({ ...cost.craft(), rows: cost.craft().rows.map(({ paid, ...r }) => r) })).rows[0].paid, 0, 'craft salvo pela versão anterior continua valendo');

// Amounts corrected by hand.
await take(RING, false);
await orb('exalted', 300);
await orb('regal', 5);
on.cmd({ type: 'edit', id: 'exalted', start: 250, bought: 0, now: null });
same([rows()[0], cost.view().note], [['exalted', 250, null, null], 'craftcost.did.edited'], 'valor inicial corrigido, final ainda por copiar');
on.cmd({ type: 'undo' });
same(rows()[0][1], 300, 'desfazer volta o valor');
on.cmd({ type: 'buy' });
await orb('regal', 3);
on.cmd({ type: 'pay', id: 'exalted', n: 100 });
for (const [start, bought, now] of [[99, 0, null], [300, 0, 201], [-1, 0, null], [1.5, 0, null], [300, 0, NaN], [300, -1, null], [50, 49, null]]) on.cmd({ type: 'edit', id: 'exalted', start, bought, now });
same(rows()[0], ['exalted', 300, null, null], 'menos do que o pago, ou sobrando mais do que tinha: não muda');
on.cmd({ type: 'edit', id: 'regal', start: 10, bought: 0, now: null });
same(rows()[1], ['regal', 10, null, null], 'início e compra corrigidos');
await take(RARE, false);
await orb('exalted', 180);
on.cmd({ type: 'edit', id: 'regal', start: 10, bought: 0, now: 4 });
same([cost.view().phase, rows()], ['done', [['exalted', 300, 180, 20], ['regal', 10, 4, 6]]], 'valor final digitado no lugar da cópia termina o craft');
const size = cost.history().length;
cost.patch(cost.history()[0].id, { base: 2, sold: 5 });
on.cmd({ type: 'edit', id: 'regal', start: 10, bought: 0, now: null });
on.cmd({ type: 'edit', id: 'regal', start: 10, bought: 0, now: 9 });
const last = () => [cost.history().length - size, cost.history()[0].rows.map((r) => r.n), cost.history()[0].base, cost.history()[0].sold];
same([cost.view().phase, last()], ['done', [0, [20, 1], 2, 5]], 'corrigir depois de salvo atualiza o histórico e mantém os preços anotados');
on.cmd({ type: 'undo' });
same([cost.view().phase, last()], ['done', [0, [20, 6], 2, 5]], 'e desfazer também');

// Undo says what it took back and what comes next.
await take(RING, false);
await orb('exalted', 300);
await orb('exalted', 400);
same([cost.view().note, cost.view().undo], ['craftcost.did.more', 'craftcost.did.read'], 'o passo tem nome curto, e o aviso continua');
const undone = [];
for (let i = 0; i < 3; i++) {
  on.cmd({ type: 'undo' });
  undone.push(cost.view().undo);
}
same(undone.slice(0, 2), ['craftcost.did.recorded', 'craftcost.step.begin'], 'desfazer mostra o próximo passo que será desfeito');
same(cost.view().note, 'craftcost.undone', 'e o que acabou de ser desfeito');
await take(RING, false);
on.cmd({ type: 'discard' });
same([cost.view().phase, cost.view().undo], ['idle', 'craftcost.step.discard'], 'descartar também tem nome');

// The purchase was not the whole copied stack.
await take(RING, false);
await orb('exalted', 300);
await orb('regal', 5);
on.cmd({ type: 'buy' });
await orb('regal', 40);
same(cost.view().purchase, { id: 'regal', n: 40 }, 'a pergunta mostra quanto foi copiado na compra');
for (const bought of [0, -1, 1.5, NaN]) {
  on.cmd({ type: 'pay', id: 'exalted', n: 100, bought });
  on.cmd({ type: 'pay-skip', bought });
}
same([cost.view().paying, cost.view().rows[1].bought], [['exalted'], 40], 'quantidade comprada que não vale: continua perguntando');
on.cmd({ type: 'pay', id: 'exalted', n: 100, bought: 12 });
same([cost.view().rows.map((r) => [r.had, r.bought, r.paid]), cost.view().purchase], [[[300, 0, 100], [17, 12, 0]], null], 'compra corrigida junto com o pagamento');
on.cmd({ type: 'undo' });
same(cost.view().rows.map((r) => [r.had, r.paid]), [[300, 0], [45, 0]], 'e um desfazer volta os dois');
on.cmd({ type: 'buy' });
await orb('regal', 8);
on.cmd({ type: 'pay-skip', bought: 3 });
same([cost.view().rows[1].bought, cost.view().paying], [43, []], 'Paguei com outra também usa a quantidade corrigida, só da última compra');
on.cmd({ type: 'edit', id: 'regal', start: 5, bought: 20, now: null });
same([cost.view().rows[1].had, cost.view().rows[1].bought], [25, 20], 'pelo lápis, a compra muda e o início fica');
on.cmd({ type: 'edit', id: 'exalted', start: 300, bought: 7, now: null });
same(cost.view().rows[0].bought, 7, 'compra esquecida, digitada sem Ctrl+C');
await orb('regal', 21);
same(rows()[1], ['regal', 25, 21, 4], 'e o gasto conta com ela');
on.cmd({ type: 'pay-only' });
same(cost.view().purchase, null, 'Só paguei não pergunta quanto comprou');
on.cmd({ type: 'discard' });

// Used more after looking at the cost.
await take(RING, false);
await orb('exalted', 300);
await orb('regal', 5);
await orb('exalted', 250);
await orb('exalted', 200);
same([rows()[0], total()], [['exalted', 300, 200, 100], '10 c = 100 ex'], 'cada cópia atualiza o gasto');
await take(RARE, false);
await orb('regal', 5);
same(cost.view().rows.map((r) => r.wait), [true, false], 'só a lida antes do item continua esperando');
await orb('exalted', 150);
same([cost.view().phase, rows()[0][3]], ['done', 150], 'copiar de novo no fim vale mais do que a leitura do meio');
await take(RING, false);
await orb('regal', 5);
await orb('regal', 2);
await take(RARE, false);
on.cmd({ type: 'empty', id: 'regal' });
same([cost.view().phase, rows()[0][3]], ['done', 5], 'Acabou também vale para uma lida no meio');

// Finished without copying everything again.
await take(RING, false);
on.cmd({ type: 'finish' });
same([cost.view().phase, cost.view().finishing], ['open', false], 'sem currency gravada não há o que finalizar');
await orb('exalted', 300);
await orb('regal', 5);
await orb('chaos', 20);
await take(RARE, false);
await orb('exalted', 280);
on.cmd({ type: 'finish' });
same([cost.view().phase, rows().map((r) => r[3]), cost.history()[0].rows.map((r) => r.text)], ['done', [20, 0, 0], ['Exalted Orb']], 'Finalizar: o que não foi copiado de novo não foi gasto');
on.cmd({ type: 'undo' });
same([cost.view().phase, rows()[1]], ['end', ['regal', 5, null, null]], 'desfazer reabre o craft como estava');
on.cmd({ type: 'discard' });
await take(RING, false);
await orb('exalted', 300);
await orb('regal', 5);
await orb('exalted', 290);
const count = cost.history().length;
on.cmd({ type: 'finish' });
same([cost.view().phase, cost.view().finishing, cost.history().length], ['open', true, count], 'antes do item final: pede o item primeiro');
await take(RARE, false);
same([cost.view().phase, cost.view().finishing, rows().map((r) => r[3]), itemHead(cost.history()[0].after).name], ['done', false, [10, 0], 'Dread Turn'], 'e o Ctrl+C no item pronto já salva, com a última cópia de cada uma');
await take(RING, false);
await orb('exalted', 300);
await orb('exalted', 299);
on.cmd({ type: 'finish' });
on.cmd({ type: 'finish' });
same([cost.view().phase, cost.history()[0].after, cost.history()[0].rows[0].n], ['done', '', 1], 'segundo clique salva sem o item final');
same(readHistory(JSON.stringify(cost.history())), cost.history(), 'e volta igual depois de reabrir');

// Minimised.
await take(RING, false);
on.cmd({ type: 'mini' });
await orb('exalted', 300);
await orb('exalted', 280);
same([cost.view().mini, total()], [true, '2 c = 20 ex'], 'minimizado continua contando');
await take(item('Rare', ['Gale Knuckle', 'Ruby Ring']), false);
same(cost.view().mini, false, 'uma pergunta abre o painel');
on.cmd({ type: 'same' });
same(cost.view().mini, true, 'e respondida, volta a minimizar');
on.cmd({ type: 'mini' });
on.cmd({ type: 'discard' });

// Only the stash prices hidden.
on.cmd({ type: 'stash' });
same([cost.view().noStash, cost.view().mini], [true, false], 'esconder o baú vale sem craft e não minimiza');
await take(RING, false);
await orb('exalted', 300);
await orb('exalted', 280);
same([cost.view().noStash, total()], [true, '2 c = 20 ex'], 'com o baú escondido continua contando');
on.cmd({ type: 'stash' });
same(cost.view().noStash, false, 'e volta a mostrar');
on.cmd({ type: 'discard' });

// ---------- Recognising the item ----------
ok(sameItem(RING, MAGIC) && sameItem(MAGIC, RARE) && sameItem(RARE, item('Unique', ['Dream Fragments', 'Sapphire Ring'])), 'normal, mágico, raro e único da mesma base');
ok(!sameItem(RING, item('Rare', ['Dread Turn', 'Sapphire Ring'], [], { cls: 'Amulets' })), 'classe diferente');
ok(!sameItem(RING, item('Magic', ['Beryl Ruby Ring'])), 'base diferente no nome do mágico');
ok(sameItem(item('Normal', ['Superior Sapphire Ring']), RARE), 'qualidade no nome não atrapalha');
const pt = (r, n) => `Classe do Item: Anéis\nRaridade: ${r}\n${n}\n--------\nNível do Item: 82\n`;
ok(sameItem(pt('Normal', 'Anel de Safira'), pt('Raro', 'Volta Sombria\nAnel de Safira')) && itemHead(pt('Mágico', 'Anel de Safira da Raposa')).rarity === 'magic', 'jogo em português');
const warned = 'Item Class: Rings\nRarity: Rare\nYou cannot use this item. Its stats will be ignored\n--------\nDread Turn\nSapphire Ring\n--------\nItem Level: 82\n';
same([itemHead(warned).name, sameItem(warned, RING)], ['Dread Turn', true], 'aviso de item que não dá para usar fica fora do nome');
same(itemBlocks(RARE, RING).map((b) => b.map((r) => r.lines[0].changed)), [[false], [true, true]], 'o que mudou no item fica marcado');
const short = (text, other = '') => itemBlocks(text, other).flat().map((r) => [r.side && r.side[0] + (r.tier ?? ''), r.tag, ...r.lines.map((l) => l.text)]);
const SCEPTRE = `Item Class: Sceptres
Rarity: Rare
Dread Call
Rattling Sceptre
--------
Quality: +20% (augmented)
--------
Item Level: 82
--------
+36% to Cold Resistance (rune)
--------
{ Fractured Prefix Modifier "Slavedriver's" (Tier: 1) — Minion, Gem }
+4 to Level of all Minion Skills
{ Prefix Modifier "Stalker's" (Tier: 4) — Evasion }
+40(40-50) to Evasion Rating
-15(-20--10)% to Chaos Resistance
(Reminder text that
takes two lines)
{ Suffix Modifier "of Progression" (Tier: 2) — Elemental, Fire, Cold, Lightning, Resistance }
Allies in your Presence have +15(15-16)% to all Elemental Resistances
{ Crafted Suffix Modifier "of the Stars" }
+15 to Spirit — Unscalable Value`;
same(
  short(SCEPTRE),
  [
    ['', '', 'Quality: +20%'],
    ['', '', 'Item Level: 82'],
    ['', 'rune', '+36% to Cold Resistance'],
    ['p1', 'fractured', '+4 to Level of all Minion Skills'],
    ['p4', '', '+40 to Evasion Rating', '-15% to Chaos Resistance'],
    ['s2', '', 'Allies in your Presence have +15% to all Elemental Resistances'],
    ['s', 'crafted', '+15 to Spirit'],
  ],
  'cópia avançada: lado, tier e texto limpo, sem cabeçalho, faixa nem lembrete',
);
same(
  short('Classe do Item: Botas\nRaridade: Raro\nTrilha\nSabatões\n--------\n{ Rompido: Modificador de Prefixo "do Cão Infernal"(Nível: 1) — Velocidade }\nVelocidade de movimento aumentada em 35%\n{ Modificador de Sufixo "do Magma"(Nível: 2) — Fogo }\n+38(36-40)% à resistência a dano de fogo'),
  [['p1', 'fractured', 'Velocidade de movimento aumentada em 35%'], ['s2', '', '+38% à resistência a dano de fogo']],
  'e com o jogo em português',
);
const rolled = SCEPTRE.replace('+40(40-50)', '+47(40-50)');
same(itemBlocks(rolled, SCEPTRE).flat().flatMap((r) => r.lines).filter((l) => l.changed).map((l) => l.text), ['+47 to Evasion Rating'], 'só a linha que mudou de valor fica marcada');

// ---------- Saved data ----------
same([readCraft(null), readCraft('{'), readCraft('{"id":"1"}'), readHistory('{}'), readHistory('[null,{"id":"1"}]')], [null, null, null, [], []], 'dado estragado é ignorado');
same(readHistory(JSON.stringify(cost.history())), cost.history(), 'o histórico volta igual depois de reabrir');
same(readCraft(JSON.stringify(cost.craft())), cost.craft(), 'o craft em andamento também');

// The stash tab read from the screen, before and after.
{
  const scan = async (items, doubts = [], special = 'currency') => {
    on.scan({ ok: true, special, items: Object.entries(items).map(([id, n]) => ({ name: names[id].toLowerCase(), icon: '', n })), doubts: doubts.map((id) => ({ name: names[id].toLowerCase(), icon: '', n: null })), hidden: 0 });
    await settle();
  };
  on.cmd({ type: 'discard' });
  await take(RING, false);
  await scan({ exalted: 300, chaos: 20, regal: 5, mystery: 0, divine: 2 });
  same([rows(), cost.view().read], [[], true], 'antes: guarda a aba; só o que mudar vira linha');
  same(cost.view().shelf.map((x) => [x.name, x.n]), [['Exalted Orb', 300], ['Chaos Orb', 20], ['Regal Orb', 5], ['Mystery Orb', 0], ['Divine Orb', 2]], 'o painel recebe tudo o que foi gravado, não só as linhas');
  await scan({ exalted: 300, chaos: 20, regal: 5, mystery: 0, divine: 2 });
  same(cost.view().note, 'craftcost.read.same', 'nada mudou');
  await scan({ exalted: 290, chaos: 20, regal: 5, mystery: 0, divine: 2 });
  same(rows()[0], ['exalted', 300, 290, 10], 'no meio do craft: mostra o gasto até agora');
  on.cmd({ type: 'undo' });
  same(rows(), [], 'desfazer tira a leitura inteira');
  on.cmd({ type: 'buy' });
  await orb('regal', 3);
  same([rows().at(-1), cost.view().paying], [['regal', 8, null, null], ['divine', 'exalted', 'chaos']], 'compra: soma no que a leitura mostrou e pergunta com o que pagou, as de sempre primeiro');
  on.cmd({ type: 'pay', id: 'divine', n: 3 });
  same(cost.view().paying.length, 3, 'não paga mais do que a leitura mostrou');
  on.cmd({ type: 'pay', id: 'divine', n: 1 });
  same(cost.view().rows.find((r) => r.id === 'divine')?.paid, 1, 'paga com uma que só a leitura tem');
  await take(RARE, false);
  const before = cost.history().length;
  await scan({ exalted: 100, regal: 6, mystery: 0, divine: 1 }, ['chaos']);
  same([cost.view().phase, cost.view().note], ['end', 'craftcost.read.read craftcost.read.missed'], 'uma não foi lida: avisa e espera');
  await orb('chaos', 20);
  on.cmd({ type: 'finish' });
  same([cost.view().phase, cost.history().length, cost.history()[0].rows.map((r) => [r.text, r.n])], ['done', before + 1, [['Regal Orb', 2], ['Exalted Orb', 200]]], 'depois: a diferença é o gasto, sem o que foi pago na compra');
  ok(readCraft(JSON.stringify(cost.craft())).shelf.exalted === 300, 'a leitura volta depois de reabrir o app');

  await new Promise((r) => setTimeout(r, 3));
  await take(RING, false);
  await scan({ exalted: 50, chaos: 20 });
  await scan({ regal: 4 }, [], 'runes1');
  await take(RARE, false);
  await scan({ exalted: 40, chaos: 20 });
  same(cost.view().phase, 'end', 'duas abas lidas antes: espera a segunda');
  same([cost.view().tabs, cost.view().tabsLeft], [2, 1], 'e diz quantas faltam');
  await scan({ regal: 1 }, [], 'runes1');
  same([cost.view().phase, rows()], ['done', [['exalted', 50, 40, 10], ['regal', 4, 1, 3]]], 'todas lidas de novo: termina sozinho');

  await new Promise((r) => setTimeout(r, 3));
  await take(RING, false);
  await orb('exalted', 30);
  await scan({ exalted: 25, chaos: 9 });
  same(rows(), [['exalted', 30, 25, 5]], 'pilha gravada com Ctrl+C e já gasta: a leitura vale como a quantidade de agora');
  on.cmd({ type: 'discard' });

  // Any currency of the reading can be corrected, not only the ones with a row.
  await new Promise((r) => setTimeout(r, 3));
  await take(RING, false);
  await scan({ exalted: 50, regal: 4, chaos: 20 });
  on.cmd({ type: 'edit', id: 'regal', start: 6, bought: 0, now: 2 });
  await settle();
  same(rows(), [['regal', 6, 2, 4]], 'corrigir pelo ícone: vira linha');
  ok(total() !== '0 ex' && total() !== '', 'e entra no total');
  on.cmd({ type: 'remove', id: 'chaos' });
  same(cost.view().shelf.map((x) => x.id), ['exalted', 'regal'], 'tirar da conta uma que só a leitura tem');
  await scan({ exalted: 50, regal: 2, chaos: 5 });
  same(rows().map((r) => r[0]), ['regal'], 'e a leitura seguinte não a traz de volta');
  await take(RARE, false);
  same(cost.view().phase, 'end', 'falta reler');
  on.cmd({ type: 'empty', id: 'exalted' });
  same([cost.view().phase, rows().at(-1)], ['end', ['exalted', 50, 0, 50]], 'Acabou também vale para uma que só a leitura tem');
  on.cmd({ type: 'edit', id: 'regal', start: 6, bought: 0, now: 1 });
  same([cost.view().phase, cost.view().tabsLeft], ['done', 0], 'o que foi dito à mão não precisa de nova leitura');

  await new Promise((r) => setTimeout(r, 3));
  await take(RING, false);
  await scan({ exalted: 50 });
  await take(RARE, false);
  await scan({ exalted: 50 });
  same([cost.view().phase, cost.history()[0].rows], ['done', []], 'nada foi gasto: termina do mesmo jeito');
  on.scan({ ok: false, error: 'closed' });
  await settle();
  same(cost.view().note, 'craftcost.read.closed', 'aba não encontrada: avisa');

  // ---------- Ordinary tabs ----------
  // list = [column, row, id, n]; strip = the colours of the tab names.
  const A = [10, 10, 40, 10];
  const B = [10, 40, 10, 10];
  const tab = async (strip, list, doubts = [], hidden = 0) => {
    on.scan({
      ok: true,
      id: 1,
      tab: strip,
      layout: list.map(([x, y, id]) => `${x},${y} ${names[id].toLowerCase()}`),
      items: list.map(([, , id, n]) => ({ name: names[id].toLowerCase(), icon: '', n })),
      doubts: doubts.map((id) => ({ name: id && names[id].toLowerCase(), icon: '', n: null })),
      hidden,
    });
    await settle();
  };
  const fresh = async () => {
    on.cmd({ type: 'discard' });
    await new Promise((r) => setTimeout(r, 3));
    await take(RING, false);
  };
  const shelf = () => Object.fromEntries(cost.view().shelf.map((x) => [x.name, x.n]));
  await fresh();
  await tab(A, [[0, 0, 'regal', 5], [1, 0, 'regal', 7], [2, 0, 'exalted', 20]]);
  same(shelf(), { 'Regal Orb': 12, 'Exalted Orb': 20 }, 'aba comum: pilhas iguais viram uma quantidade só');
  await tab(A, [[0, 0, 'regal', 5], [1, 0, 'regal', 7], [2, 0, 'exalted', 20]]);
  same([shelf()['Regal Orb'], cost.view().tabs, cost.view().note], [12, 1, 'craftcost.read.same'], 'a mesma aba duas vezes não soma em dobro');
  await tab(B.map((v) => v + 30), [[0, 0, 'regal', 5], [1, 0, 'regal', 7], [2, 0, 'exalted', 20]]);
  same(cost.view().tabs, 1, 'nem com o mouse em cima do nome da aba: o conteúdo é o mesmo');
  await tab(B, [[3, 3, 'regal', 10], [4, 4, 'exalted', 30], [5, 5, 'mystery', 2]]);
  same([shelf(), rows()], [{ 'Regal Orb': 22, 'Exalted Orb': 50, 'Mystery Orb': 2 }, []], 'outra aba: soma com a primeira');
  await orb('regal', 5);
  same([cost.view().note, rows().length], ['craftcost.did.spread', 0], 'Ctrl+C em uma de várias pilhas: avisa em vez de contar as outras como gastas');
  await take(RARE, false);
  await tab(A, [[2, 0, 'exalted', 15]]);
  same([cost.view().phase, cost.view().tabsLeft, rows()], ['end', 1, [['regal', 22, 10, 12], ['exalted', 50, 45, 5]]], 'pilha que sumiu foi gasta; falta a outra aba');
  same(cost.view().rows.map((r) => r.wait), [true, true], 'o que também está na outra aba continua esperando');
  await tab([90, 10, 10, 10], [[0, 0, 'chaos', 9]]);
  same([cost.view().phase, cost.view().note], ['end', 'craftcost.read.unread'], 'aba que não foi lida antes não entra na conta');
  await tab(B, [[3, 3, 'regal', 10], [4, 4, 'exalted', 30], [5, 5, 'mystery', 1]]);
  same([cost.view().phase, rows(), cost.history()[0].rows.map((r) => [r.text, r.n])], ['done', [['regal', 22, 10, 12], ['exalted', 50, 45, 5], ['mystery', 2, 1, 1]], [['Regal Orb', 12], ['Exalted Orb', 5], ['Mystery Orb', 1]]], 'todas relidas: termina com a soma certa');

  await fresh();
  await tab(A, [[0, 0, 'regal', 5], [1, 0, 'mystery', 7]]);
  await tab(A, [[1, 0, 'mystery', 7]], [''], 0);
  same(rows(), [], 'pilha que sumiu com um espaço não lido: pode estar ali, não vira gasto');
  await tab(A, [[1, 0, 'mystery', 7]], ['regal']);
  same(rows(), [], 'pilha com número duvidoso também não');
  await tab(A, [[0, 0, 'regal', 5], [1, 0, 'mystery', 4]]);
  same(rows(), [['mystery', 7, 4, 3]], 'lida com certeza: mostra o gasto');
  const kept = cost.craft();
  same(readCraft(JSON.stringify(kept)), kept, 'as abas voltam depois de reabrir o app');
  await fresh();
  await tab(A, [[0, 0, 'regal', 5]], ['mystery']);
  await tab(A, [[0, 0, 'regal', 5], [1, 0, 'mystery', 7]]);
  same([shelf()['Mystery Orb'], rows()], [7, []], 'dúvida da primeira leitura entra na segunda');
  const old = { ...cost.craft(), tabs: undefined, shelf: { exalted: 300, chaos: 20 }, rows: [] };
  same(readCraft(JSON.stringify(old)).tabs.map((t) => [t.key, t.before]), [['old', { exalted: 300, chaos: 20 }]], 'craft lido pela versão anterior continua valendo');
  on.scan({ ok: false, error: 'quad' });
  await settle();
  same(cost.view().note, 'craftcost.read.quad', 'aba quad: avisa');
}
done();
