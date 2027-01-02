'use strict';
// Over the game after a reading of the currency: a pink square around what it could not tell, and a faint line with a small x on what it did.
// Only the x takes the mouse, and not with Ctrl held: Ctrl+click on the rest of the box stores the item as always.
// The screen is not watched to know if the panel closed: they go away by time, with the game out of focus, in the next reading, or one by one when
// the item is clicked or copied.
const { BrowserWindow, screen } = require('electron');
const { foregroundInfo, isKeyDown } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { gameBounds } = require('./game-place.cjs');
const overlays = require('./overlays.cjs');

const SHOW_MS = 20_000;
const HIT_MS = 15;
const VK_LBUTTON = 0x01;
const VK_CTRL = 0x11;
// Inside the line of the box, so two in a row do not cover each other.
const INSET = 1.5;
// The x, in the corner the game leaves free: the quantity is top left and the level bottom right.
const X_RADIUS = 7;
const X_ARM = 2.6;

let win = null;
let marks = [];
let scanId = 0;
// Over the stash, for the craft: they belong to the F7 overlay and go with it.
let onStash = false;
let picture = { w: 1, h: 1 };
let timer = null;
let poll = null;
let onX = false;
let wasDown = false;

const xAt = (m) => ({ x: m.x + m.size - X_RADIUS - 3, y: m.y + X_RADIUS + 3 });

function drawMark(m) {
  const side = m.size - 2 * INSET;
  const at = `x="${m.x + INSET}" y="${m.y + INSET}" width="${side}" height="${side}"`;
  if (!m.read) return `<g id="m${m.id}"><rect ${at} stroke="#000" stroke-opacity=".75" stroke-width="6"/><rect ${at} stroke="#ff4fd8" stroke-width="3"/></g>`;
  const c = xAt(m);
  const arms = `M${c.x - X_ARM} ${c.y - X_ARM}l${2 * X_ARM} ${2 * X_ARM}m0 ${-2 * X_ARM}l${-2 * X_ARM} ${2 * X_ARM}`;
  return `<g id="m${m.id}"><rect ${at} rx="3" stroke="#a8e6c8" stroke-opacity=".5"/><g class="x"><circle cx="${c.x}" cy="${c.y}" r="${X_RADIUS}"/><path d="${arms}"/></g></g>`;
}

const STYLE =
  'html,body{margin:0;height:100%;overflow:hidden;background:transparent}svg{display:block;width:100%;height:100%}' +
  '.x{display:none;cursor:pointer}.on .x{display:inline}.x circle{fill:#14110f;fill-opacity:.85;stroke:#a8e6c8;stroke-opacity:.6}.x path{stroke:#e8dccb;stroke-width:1.5;stroke-linecap:round}.x:hover circle{fill:#7c2a22}';

const marksHtml = (list, w, h) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style></head><body><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none">${list.map(drawMark).join('')}</svg></body></html>`;

const inPage = (code) => win.webContents.executeJavaScript(code).catch(() => undefined);

function clearMarks() {
  clearTimeout(timer);
  clearInterval(poll);
  timer = null;
  poll = null;
  onX = false;
  onStash = false;
  marks = [];
  const w = win;
  win = null;
  if (w && !w.isDestroyed()) w.destroy();
}

const clearStashMarks = () => onStash && clearMarks();

function keepShown() {
  clearTimeout(timer);
  timer = setTimeout(clearMarks, SHOW_MS);
}

// found and missed = { x, y, size } in pixels of the picture, which is the inside of the game's window. found follows the order of the items read.
function showMarks({ id = 0, found = [], missed = [], stash = false }, w, h) {
  clearMarks();
  const list = [...found.map((m, item) => ({ ...m, item, read: true })), ...missed].map((m, i) => ({ ...m, id: i }));
  const bounds = list.length ? gameBounds() : null;
  if (!bounds) return;
  const mine = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  // Again: a new window is cut to the work area, without the taskbar, and the squares would land in the wrong place.
  mine.setBounds(bounds);
  win = mine;
  marks = list;
  scanId = id;
  onStash = stash;
  picture = { w, h };
  mine.setAlwaysOnTop(true, 'screen-saver');
  mine.setIgnoreMouseEvents(true);
  mine.once('ready-to-show', () => {
    if (win !== mine || mine.isDestroyed()) return;
    // The game may have lost focus while the page loaded.
    if (!foregroundInfo().poeFocused) return clearMarks();
    mine.showInactive();
    wasDown = isKeyDown(VK_LBUTTON);
    poll = setInterval(hitTick, HIT_MS);
    keepShown();
  });
  mine.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(marksHtml(list, w, h))).catch((err) => {
    dlog('leitura de currency: destaque não abriu', { msg: err.message });
    if (win === mine) clearMarks();
  });
}

// Which of the items read have something to take out: only those get the x. Answer of the main window to each reading and each x.
function setRemovable(id, items) {
  if (!win || win.isDestroyed() || id !== scanId || !Array.isArray(items)) return;
  for (const m of marks) m.x1 = !!m.read && items.includes(m.item);
  const on = marks.filter((m) => m.x1).map((m) => m.id);
  void inPage(`{const on=${JSON.stringify(on)};document.querySelectorAll('svg>g').forEach((g)=>g.classList.toggle('on',on.includes(Number(g.id.slice(1)))))}`);
}

// The mouse in pixels of the picture.
function pointer() {
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  return { x: ((p.x - b.x) / b.width) * picture.w, y: ((p.y - b.y) / b.height) * picture.h };
}

const boxUnder = (p) => marks.find((m) => p.x >= m.x && p.x < m.x + m.size && p.y >= m.y && p.y < m.y + m.size);

function drop(m) {
  marks = marks.filter((o) => o !== m);
  if (!marks.length) return clearMarks();
  void inPage(`document.getElementById('m${m.id}')?.remove()`);
}

function hitTick() {
  if (!win || win.isDestroyed()) return clearMarks();
  const p = pointer();
  const box = boxUnder(p);
  const c = box?.x1 ? xAt(box) : null;
  const over = !!c && !isKeyDown(VK_CTRL) && Math.hypot(p.x - c.x, p.y - c.y) <= X_RADIUS + 1;
  const down = isKeyDown(VK_LBUTTON);
  const pressed = down && !wasDown;
  wasDown = down;
  if (pressed && box) {
    // On the x the click is the app's; anywhere else in the box the game got it and the item left.
    if (onX && over) {
      overlays.send(shared.mainWin, 'currency:remove', { scan: scanId, item: box.item });
      keepShown();
    }
    return drop(box);
  }
  // A click elsewhere may be on another tab, where the marks would be wrong.
  if (pressed && onStash) return clearMarks();
  // While the button is held the mouse is not given back: the game would get half a click.
  if (over === onX || (onX && down)) return;
  onX = over;
  win.setIgnoreMouseEvents(!over);
}

// The player copied the item under the mouse: what was not read is known now.
function dropMark() {
  if (!win || win.isDestroyed()) return;
  const box = boxUnder(pointer());
  if (box && !box.read) drop(box);
}

module.exports = { showMarks, clearMarks, clearStashMarks, dropMark, setRemovable, hitTick, marksHtml };
