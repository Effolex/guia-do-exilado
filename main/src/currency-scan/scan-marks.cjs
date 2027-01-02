'use strict';
// Squares over the game around what the last reading could not tell. The mouse goes through them.
// The screen is not watched to know if the panel closed: they go away by time, with the game out of focus, in the next reading, or one by one with Ctrl+C.
const { BrowserWindow, screen } = require('electron');
const { foregroundInfo } = require('../app/win32.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { gameBounds } = require('../windowing/game-place.cjs');

const SHOW_MS = 20_000;
// Inside the line of the box, so two in a row do not cover each other.
const INSET = 1.5;

let win = null;
let marks = [];
let picture = { w: 1, h: 1 };
let timer = null;

const square = (m, i) => {
  const side = m.size - 2 * INSET;
  const at = `x="${m.x + INSET}" y="${m.y + INSET}" width="${side}" height="${side}"`;
  return `<g id="m${i}"><rect ${at} stroke="#000" stroke-opacity=".75" stroke-width="6"/><rect ${at} stroke="#ff4fd8" stroke-width="3"/></g>`;
};

const marksHtml = (list, w, h) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}svg{display:block;width:100%;height:100%}</style></head><body><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none">${list.map(square).join('')}</svg></body></html>`;

function clearMarks() {
  clearTimeout(timer);
  timer = null;
  marks = [];
  const w = win;
  win = null;
  if (w && !w.isDestroyed()) w.destroy();
}

// list = { x, y, size } in pixels of the picture, which is the inside of the game's window.
function showMarks(list, w, h) {
  clearMarks();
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
  marks = list.map((m, id) => ({ ...m, id }));
  picture = { w, h };
  mine.setAlwaysOnTop(true, 'screen-saver');
  mine.setIgnoreMouseEvents(true);
  mine.once('ready-to-show', () => {
    if (win !== mine || mine.isDestroyed()) return;
    // The game may have lost focus while the page loaded.
    if (!foregroundInfo().poeFocused) return clearMarks();
    mine.showInactive();
    timer = setTimeout(clearMarks, SHOW_MS);
  });
  mine.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(marksHtml(list, w, h))).catch((err) => {
    dlog('leitura de currency: destaque não abriu', { msg: err.message });
    if (win === mine) clearMarks();
  });
}

// The player copied the item under the mouse: it is known now.
function dropMark() {
  if (!win || win.isDestroyed()) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const x = ((p.x - b.x) / b.width) * picture.w;
  const y = ((p.y - b.y) / b.height) * picture.h;
  const hit = marks.find((m) => x >= m.x && x < m.x + m.size && y >= m.y && y < m.y + m.size);
  if (!hit) return;
  marks = marks.filter((m) => m !== hit);
  if (!marks.length) return clearMarks();
  win.webContents.executeJavaScript(`document.getElementById('m${hit.id}')?.remove()`).catch(() => undefined);
}

module.exports = { showMarks, clearMarks, dropMark, marksHtml };
