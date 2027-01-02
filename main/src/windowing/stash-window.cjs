'use strict';
// Slot positions come from a fixed table scaled to the game window. No key is sent.
// The mouse is released only over the tab list and the craft panel; a click on the game's rune sub-tabs still goes to the game.
const { BrowserWindow, screen, ipcMain } = require('electron');
const { focusGameWindow, foregroundHandle, foregroundInfo, gameClientRect, isKeyDown, restoreForeground } = require('../app/win32.cjs');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { PRELOAD } = require('../app/constants.cjs');
const { applyZoom } = require('./zoom.cjs');
const { gameBounds } = require('./game-place.cjs');
const { sideBand, ultrawideMode } = require('./ultrawide.cjs');
const overlays = require('./overlays.cjs');
const overlayExclusive = require('./overlay-exclusive.cjs');
const { clearStashMarks } = require('./scan-marks.cjs');
const { dropFocusable } = require('./overlay-show.cjs');

// wanted: a second press during the slow first load cancels it.
// pinned: a craft shown only as its cost; it keeps counting with the stash closed or another overlay open.
const stashState = { pinned: false, wanted: false, visible: false, booting: false, strip: [], follow: [], slots: [], hit: false, mouseDown: false, timer: null };
// Same as the runes panel: the keyboard moves between the panel and the game, and Windows may refuse.
const FOCUS_GRACE_MS = 300;
const FOCUS_CHECKS_MS = [0, 40, 80];
const focusState = { prevFg: null, movedAt: 0 };
const HIT_MS = 15;
// Released a bit before reaching the strip, so the first click is not lost.
const HIT_MARGIN = 8;
const MAX_RECTS = 20;
const MAX_SLOTS = 120;
const TAB_RE = /^[a-z0-9]{1,24}$/;

function createStashWindow() {
  shared.stashWin = new BrowserWindow({
    width: 800,
    height: 600,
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
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  shared.stashWin.setAlwaysOnTop(true, 'screen-saver');
  shared.stashWin.setIgnoreMouseEvents(true);
  shared.stashWin.on('blur', () => dropFocusable(shared.stashWin));
  // Own origin: Chromium zoom is per origin.
  shared.stashWin.loadURL(overlays.overlayUrl('stash-prices', 'stash'));
  shared.stashWin.webContents.on('did-finish-load', () => applyZoom(shared.stashWin));
  shared.stashWin.on('closed', () => {
    shared.stashWin = null;
    stashState.wanted = false;
    stashState.visible = false;
    stopHitTest();
  });
}

// DIP for the window, physical pixels for the slot table.
function stashArea() {
  const px = gameClientRect();
  const dip = px ? gameBounds() : null;
  const mode = ultrawideMode(shared.config);
  if (px && dip) return { bounds: dip, clientW: px.width, clientH: px.height, game: true, bandX: sideBand(px.width, px.height, mode) };
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const clientW = Math.round(d.bounds.width * d.scaleFactor);
  const clientH = Math.round(d.bounds.height * d.scaleFactor);
  return { bounds: d.bounds, clientW, clientH, game: false, bandX: sideBand(clientW, clientH, mode) };
}

async function showStash() {
  if (shared.config?.stash?.enabled === false) return;
  if (!foregroundInfo().poeFocused) return dlog('baú: tecla ignorada', { motivo: 'jogo sem foco' });
  stashState.wanted = true;
  if (stashState.booting) return;
  if (!shared.stashWin || !shared.stashWin.__ready) {
    stashState.booting = true;
    let ok = false;
    try {
      if (!shared.stashWin) createStashWindow();
      ok = await overlays.whenOverlayReady(shared.stashWin, '.sp');
    } finally {
      stashState.booting = false;
    }
    if (!ok || !shared.stashWin) {
      stashState.wanted = false;
      return dlog('baú: janela não abriu', { pronto: ok });
    }
    if (!foregroundInfo().poeFocused) stashState.wanted = false;
    if (!stashState.wanted) return;
  }
  overlayExclusive.closeOthers('stash');
  const area = stashArea();
  shared.stashWin.setBounds(area.bounds);
  overlays.send(shared.stashWin, 'stash:show', { clientW: area.clientW, clientH: area.clientH, game: area.game, bandX: area.bandX });
  shared.stashWin.setIgnoreMouseEvents(true);
  stashState.hit = false;
  stashState.mouseDown = isKeyDown(0x01);
  shared.stashWin.showInactive();
  stashState.visible = true;
  startHitTest();
  dlog('baú: preços mostrados', { aba: shared.config?.stash?.tab || '-', jogo: area.game, h: area.clientH });
}

function hideStash() {
  stashState.wanted = false;
  clearStashMarks();
  if (!stashState.visible) return;
  stashState.visible = false;
  stopHitTest();
  giveBackFocus();
  if (!shared.stashWin || shared.stashWin.isDestroyed()) return;
  shared.stashWin.setIgnoreMouseEvents(true);
  shared.stashWin.hide();
}

function isStashFocused() {
  return !!shared.stashWin && !shared.stashWin.isDestroyed() && shared.stashWin.isFocused();
}

// The player is typing an amount: that is not "away from the game".
const isStashTyping = () => isStashFocused() || Date.now() - focusState.movedAt < FOCUS_GRACE_MS;

// Only when the player clicks an amount field; it goes back to the game when they finish.
async function takeFocus() {
  const win = shared.stashWin;
  if (!win || win.isDestroyed() || !stashState.visible) return false;
  if (win.isFocused()) return true;
  focusState.prevFg = foregroundHandle();
  focusState.movedAt = Date.now();
  win.setFocusable(true);
  for (const ms of [...FOCUS_CHECKS_MS, FOCUS_CHECKS_MS.at(-1)]) {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    if (win.isDestroyed() || !stashState.visible) return false;
    if (win.isFocused()) return true;
    win.focus();
  }
  if (win.isFocused()) return true;
  dlog('baú: campo sem foco', { motivo: 'Windows recusou' });
  dropFocusable(win);
  focusState.prevFg = null;
  focusState.movedAt = Date.now();
  return false;
}

function giveBackFocus() {
  const win = shared.stashWin;
  const had = isStashFocused();
  const back = focusState.prevFg;
  focusState.prevFg = null;
  if (!win || win.isDestroyed()) return;
  if (had) {
    focusState.movedAt = Date.now();
    // Before blur(): it hands focus to whatever window is next, and Windows may then refuse ours.
    if (!(back ? restoreForeground(back) : focusGameWindow())) win.blur();
  }
  dropFocusable(win);
}

function toggleStash() {
  if (stashState.wanted) return hideStash();
  showStash().catch((err) => {
    stashState.wanted = false;
    dlog('baú: erro', { msg: err.message });
  });
}

function isStashOpen() {
  return stashState.visible;
}

function setStashPinned(on) {
  stashState.pinned = !!on;
}

function isStashPinned() {
  return stashState.pinned;
}

function setStashTab(tab) {
  const id = String(tab || '');
  if (!TAB_RE.test(id) || shared.config?.stash?.tab === id) return;
  shared.config.stash = { ...(shared.config.stash || {}), tab: id };
  shared.configStore.write(shared.config);
  overlays.broadcastConfig();
  dlog('baú: aba trocada', { aba: id });
}

function startHitTest() {
  if (stashState.timer) return;
  stashState.timer = setInterval(hitTick, HIT_MS);
}

function stopHitTest() {
  if (stashState.timer) clearInterval(stashState.timer);
  stashState.timer = null;
  stashState.hit = false;
}

// Rectangles are in CSS px: screen position = window corner + rect * zoom.
function insideAny(rects, p, b, z, margin) {
  return rects.find((r) => p.x >= b.x + r.x * z - margin && p.x <= b.x + (r.x + r.w) * z + margin && p.y >= b.y + r.y * z - margin && p.y <= b.y + (r.y + r.h) * z + margin);
}

function hitTick() {
  const win = shared.stashWin;
  if (!win || win.isDestroyed() || !stashState.visible) return stopHitTest();
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const z = win.webContents.getZoomFactor();
  const down = isKeyDown(0x01);
  const pressed = down && !stashState.mouseDown;
  stashState.mouseDown = down;
  if (pressed && !stashState.hit) {
    const btn = insideAny(stashState.follow, p, b, z, 0);
    if (btn) setStashTab(btn.tab);
  }
  const inside = !!insideAny(stashState.strip, p, b, z, HIT_MARGIN);
  // While the button is held the mouse is not taken back (a click that slides off still completes).
  if (!inside && stashState.hit && down) return;
  if (inside !== stashState.hit) {
    stashState.hit = inside;
    win.setIgnoreMouseEvents(!inside);
  }
}

const cleanRects = (list, withTab) =>
  (Array.isArray(list) ? list : [])
    .slice(0, MAX_RECTS)
    .map((r) => ({ x: Number(r?.x) || 0, y: Number(r?.y) || 0, w: Number(r?.w) || 0, h: Number(r?.h) || 0, ...(withTab ? { tab: String(r?.tab || '') } : {}) }))
    .filter((r) => r.w > 0 && r.h > 0 && (!withTab || TAB_RE.test(r.tab)));

// Boxes of the chosen tab, in physical pixels of the game window.
const cleanSlots = (list) =>
  (Array.isArray(list) ? list : [])
    .slice(0, MAX_SLOTS)
    .map((s) => ({ name: String(s?.name || '').slice(0, 80), x: Math.round(Number(s?.x)) || 0, y: Math.round(Number(s?.y)) || 0, size: Math.round(Number(s?.size)) || 0 }))
    .filter((s) => s.name && s.size > 0);

const stashSlots = () => stashState.slots;

function registerStashIpc() {
  ipcMain.on('stash:rects', (_e, rects) => {
    stashState.strip = cleanRects(rects?.strip, false);
    stashState.follow = cleanRects(rects?.follow, true);
    stashState.slots = cleanSlots(rects?.slots);
  });
  ipcMain.handle('stash:focus', () => takeFocus());
  ipcMain.on('stash:blur', () => giveBackFocus());
  ipcMain.on('stash:tab', (_e, tab) => setStashTab(tab));
}

function resizeStashWindow() {
  if (shared.stashWin && !shared.stashWin.isDestroyed()) applyZoom(shared.stashWin);
}

// Counts as open even while the page loads.
overlayExclusive.registerOverlay('stash', { isOpen: () => stashState.wanted || stashState.visible, close: hideStash, isPinned: isStashPinned, isShown: isStashOpen });

Object.assign(exports, { showStash, toggleStash, hideStash, isStashOpen, isStashTyping, setStashPinned, isStashPinned, resizeStashWindow, stashSlots, registerStashIpc });
