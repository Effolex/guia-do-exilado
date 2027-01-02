// Usage: npm run test:purchases
// Items bought: the seller's price in the copied text, the list kept by the main process and the rate of each purchase.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { collector, installTsHarness, provide, requireMain } from './fixtures/test-harness.mjs';

const { ok, same, done } = collector('compras');
const SALE = ["Item Class: Sceptres", 'Rarity: Unique', "Sylvan's Effigy", 'Stoic Sceptre', '--------', 'Item Level: 84', '--------', 'Corrupted', '--------', 'Note: ~b/o 4 divine', ''].join('\r\n');
const withNote = (note, extra = '') => `Item Class: Rings\r\nRarity: Rare\r\nDread Turn\r\nSapphire Ring\r\n--------\r\n${extra}Item Level: 82\r\n--------\r\n${note}\r\n`;

const sent = [];
const bridge = { purchases: {} };
class PriceDataService {}
class PriceService {}
installTsHarness({
  virtual: {
    '../background/bridge': { bridge },
    '../price-check/trade/price-data.service': { PriceDataService },
    '../price-check/trade/price.service': { PriceService },
  },
});
const { askingPrice, payPicture, sameCopy, totalSpent, withoutNote } = await import('../renderer/src/web/purchases/purchase.ts');

// ---------- The price in the text ----------
same(askingPrice(SALE), { amount: 4, currency: 'divine' }, 'item real mandado pelo Manoel');
same(askingPrice(withNote('Note: ~price 45 exalted')), { amount: 45, currency: 'exalted' }, '~price');
same(askingPrice(withNote('Nota: ~b/o 1.5 divine')), { amount: 1.5, currency: 'divine' }, 'português e decimal');
same(askingPrice(withNote('Note: ~b/o 2 greater-exalted-orb')), { amount: 2, currency: 'greater-exalted-orb' }, 'moeda com hífen');
same(askingPrice(withNote('Note: ~price 3/10 chaos', 'Stack Size: 20/20\r\n')), { amount: 6, currency: 'chaos' }, 'fração vale pela pilha');
for (const note of ['Note: vender depois', 'Note: ~b/o 0 divine', 'Note: ~b/o divine', 'Note: ~price 1/0 chaos', 'Corrupted', 'Note: ~skip']) same(askingPrice(withNote(note)), null, 'sem preço: ' + note);
ok(!withoutNote(SALE).includes('Note') && withoutNote(SALE).endsWith('Corrupted'), 'a nota sai do texto mostrado');
ok(sameCopy(SALE, SALE.replace(/\r/g, '')) && !sameCopy(SALE, withNote('')), 'mesma cópia');
const icons = (n) => ({ 'greater exalted orb': 'g.png', 'Divine Orb': 'd.png' })[n] ?? '';
same([payPicture('divine', icons), payPicture('greater-exalted-orb', icons)], [{ icon: 'd.png', name: 'Divine Orb' }, { icon: 'g.png', name: 'Greater Exalted Orb' }], 'imagem da moeda');
same(totalSpent([{ amount: 4, one: 1 }, { amount: 100, one: 0.01 }, { amount: 3, one: null }]), { div: 5, unpriced: 1 }, 'total');

// ---------- The list in the main process ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-compras-'));
const require = createRequire(import.meta.url);
// Each boot is a new run of the app: nothing stays in memory.
const boot = () => {
  delete require.cache[require.resolve('../main/src/purchases/purchases.cjs')];
  const ipc = {};
  requireMain('purchases/purchases.cjs', {
    electron: { app: { getPath: () => dir }, ipcMain: { handle: (ch, fn) => (ipc[ch] = (...a) => fn({}, ...a)) } },
    real: ['host-files/store.cjs', 'app/item-text.cjs'],
    stubs: { 'windowing/overlays.cjs': { send: (_w, ch, list) => sent.push([ch, list]) } },
  }).registerPurchasesIpc();
  return ipc;
};
let ipc = boot();
same(ipc['purchases:list'](), [], 'começa vazia');
const id = ipc['purchases:add']({ text: SALE, amount: 4, currency: 'divine', one: 99 });
ok(!!id, 'adicionou');
same(sent.at(-1)[1].map((p) => [p.id, p.amount, p.currency, p.one]), [[id, 4, 'divine', null]], 'avisa a janela principal');
const second = ipc['purchases:add']({ text: SALE, amount: 2, currency: 'chaos' });
same(ipc['purchases:list']().map((p) => p.id), [second, id], 'a mais nova primeiro; comprar outra igual vale');
for (const bad of [null, {}, { text: 'oi', amount: 1, currency: 'divine' }, { text: SALE, amount: -1, currency: 'divine' }, { text: SALE, amount: 1, currency: '../x' }]) same(ipc['purchases:add'](bad), '', 'recusa o que não é compra');
ok(ipc['purchases:patch'](id, { amount: 3.5 }) && ipc['purchases:patch'](id, { one: 1 }), 'corrige');
ok(!ipc['purchases:patch'](id, { amount: 0 }) && !ipc['purchases:patch']('nada', { amount: 1 }), 'correção inválida');
ok(ipc['purchases:remove'](second), 'remove');
ipc = boot();
same(ipc['purchases:list']().map((p) => [p.id, p.amount, p.one, p.text]), [[id, 3.5, 1, SALE]], 'continua depois de reabrir o app');
fs.writeFileSync(path.join(dir, 'purchases.json'), JSON.stringify([{ id: 'x' }, ...ipc['purchases:list']()]));
same(boot()['purchases:list']().length, 1, 'item danificado fica de fora');
fs.rmSync(dir, { recursive: true, force: true });

// ---------- The rate of each purchase ----------
const patched = [];
let tell;
let asks = 0;
bridge.purchases = { list: async () => [], onChanged: (cb) => (tell = cb), patch: async (...a) => (patched.push(a), true), remove: async () => true };
provide(PriceDataService, { currency: (c) => (c === 'nada' ? undefined : { id: c, group: 'Currency', text: c }) });
provide(PriceService, { syncLeague() {}, prepare: async () => null, unitPrice: async () => (asks++, 0.004) });
const { PurchasesService } = await import('../renderer/src/web/purchases/purchases.service.ts');
const service = new PurchasesService();
await new Promise((r) => setImmediate(r));
const list = [{ id: 'a', currency: 'divine', one: null }, { id: 'b', currency: 'exalted', one: null }, { id: 'c', currency: 'nada', one: null }, { id: 'd', currency: 'exalted', one: 0.01 }];
tell(list);
tell(list);
for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
same(patched, [['a', { one: 1 }], ['b', { one: 0.004 }]], 'cotação gravada uma vez; a que já tem fica');
same([asks, service.list().length], [1, 4], 'não pergunta de novo');
done();
