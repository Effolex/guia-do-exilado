'use strict';
// Currency counting for the map: while it is on, each stack the player copies with their own Ctrl+C goes to the main window.
// A craft being recorded in the F7 overlay takes the copy first (craft-cost.cjs), so no stack counts twice.
// The app sends nothing to the game here.
const { ipcMain } = require('electron');
const { isKeyDown } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const overlays = require('../windowing/overlays.cjs');
const craftCost = require('./craft-cost.cjs');
const scanMarks = require('../currency-scan/scan-marks.cjs');

const VK_C = 0x43;
const STACK = /^(?:Stack Size|Tamanho da Pilha):/m;
// Items that do not stack (Cryptic Key, Reliquary Keys, some fragments) come without that line.
const SINGLE = /^(?:Item Class: (?:Stackable Currency|Vault Keys|Map Fragments|Pinnacle Keys)|Classe do Item: (?:Moedas Empilháveis|Chaves do Cofre|Fragmentos de Mapas|Chaves Supremas))\s*$/im;
const UNCUT = /^(?:Item Class: Uncut (?:Skill|Support|Spirit) Gems|Classe do Item: Gemas (?:de Habilidade|de Reforço|de Suporte|Espirituais) Brutas)\s*$/im;

let on = false;
// Text counted with C still down: Windows repeats a held key, and the game copies the same stack again.
let held = null;

const isOn = () => on;

function setOn(value) {
  on = value;
  held = null;
  dlog('contagem de currency', { on });
  // Loaded late: the clipboard watch requires this file.
  require('./clipboard-watch.cjs').startClipboardWatch();
  overlays.send(shared.mainWin, 'currency:mode', on);
}

const toggle = () => setOn(!on);

// Called by the same poll that reads Ctrl.
function watchKey() {
  if (held !== null && !isKeyDown(VK_C)) held = null;
}

// True when the copy was counted: no item window opens for it.
function takeCopy(text) {
  const stack = STACK.test(text) || SINGLE.test(text) || UNCUT.test(text);
  const craft = craftCost.takes(stack);
  if (!craft && !(on && stack)) return false;
  if (held === text) return true;
  held = isKeyDown(VK_C) ? text : null;
  if (stack) scanMarks.dropMark();
  if (craft) craftCost.give(text, stack);
  else overlays.send(shared.mainWin, 'currency:item', text);
  return true;
}

function registerCurrencyIpc() {
  ipcMain.on('currency:ready', () => overlays.send(shared.mainWin, 'currency:mode', on));
  ipcMain.on('currency:start', () => setOn(true));
  ipcMain.on('currency:stop', () => setOn(false));
}

Object.assign(exports, { isOn, toggle, watchKey, takeCopy, registerCurrencyIpc });
