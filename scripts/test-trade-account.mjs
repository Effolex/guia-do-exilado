// Usage: npm run test:trade-account
// Account name of the trade login: read from the site's page and saved only when the settings have none.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require.cache[require.resolve('electron')] = { exports: { app: { getPath: () => '.', isPackaged: false }, screen: {}, ipcMain: { on() {}, handle() {} } } };
const sent = [];
const stub = (path, exports) => {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
stub('../main/src/windowing/overlays.cjs', { broadcastConfig: () => sent.push(1) });
stub('../main/src/app/debug-log.cjs', { dlog() {}, logUrl: (u) => u });
const shared = require('../main/src/app/shared.cjs');
const { fillAccount, forgetTry, pickAccount } = require('../main/src/trade/trade-account.cjs');

assert.equal(pickAccount({ links: ['/account/view-profile/Fulano-1234'], texts: [] }), 'Fulano#1234', 'link com traço');
assert.equal(pickAccount({ links: ['https://pathofexile2.com/profile/Jo%C3%A3o%231234'], texts: [] }), 'João#1234', 'link com # e acento');
assert.equal(pickAccount({ links: ['/account/view-profile/fulano-1234'], texts: [' Fulano #1234 '] }), 'Fulano#1234', 'mesmo nome duas vezes');
assert.equal(pickAccount({ links: [], texts: ['Fulano#1234', 'Outro#9999'] }), '', 'dois nomes: nenhum');
assert.equal(pickAccount({ links: ['/profile/%E0%A4%A'], texts: ['Pedido #1234'] }), 'Pedido#1234', 'link quebrado não derruba');
assert.equal(pickAccount({ links: ['/profile/settings'], texts: ['#1234', 'um texto qualquer #1234'] }), '', 'sem nome de conta');
assert.equal(pickAccount(null), '');

let writes = 0;
let reads = 0;
let gate = true;
const read = async () => (reads++, 'Fulano#1234');
shared.configStore = { write: () => writes++ };
shared.trade = { beginAuthCheck: () => gate };
const reset = (accountName) => {
  forgetTry();
  shared.config = { price: { accountName, hideMine: true }, ui: { lang: 'pt' } };
  writes = reads = sent.length = 0;
  gate = true;
};

reset('');
assert.equal(await fillAccount({}, () => true, read), true);
assert.deepEqual([shared.config.price, writes, sent.length], [{ accountName: 'Fulano#1234', hideMine: true }, 1, 1], 'preenche, grava e avisa as janelas');

reset('Meu#1111');
assert.equal(await fillAccount({}, () => true, read), false);
assert.deepEqual([shared.config.price.accountName, reads], ['Meu#1111', 0], 'nome digitado fica, sem abrir a página');

reset('');
const typed = fillAccount({}, () => true, async () => ((shared.config = { price: { accountName: 'Meu#1111' } }), 'Fulano#1234'));
assert.equal(await typed, false);
assert.equal(shared.config.price.accountName, 'Meu#1111', 'nome digitado durante a leitura fica');

reset('');
assert.equal(await fillAccount({}, () => false, read), false, 'saiu da conta durante a leitura');
assert.equal(shared.config.price.accountName, '');

reset('');
gate = false;
await fillAccount({}, () => true, read);
assert.equal(reads, 0, 'site no limite: não abre a página');
gate = true;
await fillAccount({}, () => true, async () => (reads++, ''));
await fillAccount({}, () => true, read);
assert.equal(reads, 1, 'sem nome na página: não insiste em seguida');
forgetTry();
await fillAccount({}, () => true, read);
assert.equal(reads, 2, 'novo login tenta de novo');

reset('');
await Promise.all([fillAccount({}, () => true, read), fillAccount({}, () => true, read)]);
assert.equal(reads, 1, 'duas janelas pedindo juntas: uma leitura');

console.log('Conta do trade: tudo certo.');
