'use strict';
// Items the player marked as bought. Kept here because the item card and the main window do not share storage.
const { app, ipcMain } = require('electron');
const { randomUUID } = require('node:crypto');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { looksLikeItem } = require('../app/item-text.cjs');
const { JsonStore } = require('../host-files/store.cjs');
const overlays = require('../windowing/overlays.cjs');

const MAX_TEXT = 20000;
const CURRENCY = /^[a-z][a-z0-9-]{0,80}$/;

let store = null;
let items = null;

const isPositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

// Saved by an older version or edited by hand: only what is whole comes back.
function whole(p) {
  if (!p || typeof p.id !== 'string' || !isPositive(p.at) || typeof p.text !== 'string' || !isPositive(p.amount) || !CURRENCY.test(p.currency)) return [];
  return [{ id: p.id, at: p.at, text: p.text, amount: p.amount, currency: p.currency, one: isPositive(p.one) ? p.one : null }];
}

function list() {
  if (!items) {
    const saved = store.read();
    items = Array.isArray(saved) ? saved.flatMap(whole) : [];
  }
  return items;
}

// What could not be saved does not show as saved.
function change(next) {
  if (!store.write(next)) return false;
  items = next;
  overlays.send(shared.mainWin, 'purchases:changed', items);
  return true;
}

function add(p) {
  const [item] = whole({ ...p, id: randomUUID(), at: Date.now(), one: null });
  if (!item || item.text.length > MAX_TEXT || !looksLikeItem(item.text)) return '';
  if (!change([item, ...list()])) return '';
  dlog('compra registrada', { total: items.length });
  return item.id;
}

function patch(id, values) {
  const old = list().find((p) => p.id === id);
  if (!old) return false;
  const [next] = whole({ ...old, amount: values?.amount ?? old.amount, one: values?.one ?? old.one });
  return !!next && change(list().map((p) => (p === old ? next : p)));
}

const remove = (id) => change(list().filter((p) => p.id !== id));

function registerPurchasesIpc() {
  store = new JsonStore(app.getPath('userData'), 'purchases', (p) => dlog('compras: problema no arquivo', p));
  ipcMain.handle('purchases:list', () => list());
  ipcMain.handle('purchases:add', (_e, p) => add(p));
  ipcMain.handle('purchases:patch', (_e, id, values) => patch(id, values));
  ipcMain.handle('purchases:remove', (_e, id) => remove(id));
}

module.exports = { registerPurchasesIpc };
