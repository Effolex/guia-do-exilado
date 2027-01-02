'use strict';
// One key press, or one click on the map capsule = one picture of the game, read once: the inventory for the map's count, or the open stash tab for a craft.
// Nothing is sent to the game and the picture is not saved.
const path = require('node:path');
const { ipcMain } = require('electron');
const { Worker } = require('node:worker_threads');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { RENDERER_DIR } = require('../app/constants.cjs');
const { foregroundInfo } = require('../app/win32.cjs');
const { captureGameOnly } = require('../app/game-picture.cjs');
const { readIcons } = require('../rewards-scan/icon-search.cjs');
const craftCost = require('../shortcuts/craft-cost.cjs');
const currencyCount = require('../shortcuts/currency-count.cjs');
const overlays = require('../windowing/overlays.cjs');
const stashWindow = require('../windowing/stash-window.cjs');
const { showMarks, clearMarks, setRemovable } = require('../windowing/scan-marks.cjs');
const { sideBand, ultrawideMode } = require('../windowing/ultrawide.cjs');

const TIMEOUT_MS = 20_000;
// Unpacked from the app archive (package.json asarUnpack) so the worker thread can load it.
const WORKER_FILE = path.join(__dirname, 'scan-worker.cjs').replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
// The count of the map leaves these out, as it does with Ctrl+C.
const NOT_COUNTED = new Set(['lineagesupportgems']);

let busy = false;
let worker = null;
let nextId = 0;
let lastScan = 0;

function stopCurrencyScan() {
  const w = worker;
  worker = null;
  if (w) void w.terminate().catch(() => undefined);
}

async function read(job) {
  const fresh = !worker;
  const icons = fresh ? (await readIcons(RENDERER_DIR)).filter((i) => !NOT_COUNTED.has(i.cat)) : undefined;
  if (fresh) {
    worker = new Worker(WORKER_FILE);
    worker.unref();
  }
  const w = worker;
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    // Only these: removeAllListeners() also takes Node's own, and the next answer never arrives.
    const on = {
      message: (m) => {
        if (m?.id !== id) return;
        if (m.error) fail(new Error(m.error));
        else end(resolve, m.result);
      },
      error: (err) => fail(err),
      exit: (code) => fail(new Error(`worker exit ${code}`)),
    };
    const end = (fn, value) => {
      clearTimeout(timer);
      for (const [name, cb] of Object.entries(on)) w.off(name, cb);
      fn(value);
    };
    const fail = (err) => {
      if (worker === w) stopCurrencyScan();
      end(reject, err);
    };
    const timer = setTimeout(() => fail(new Error('timeout')), TIMEOUT_MS);
    for (const [name, cb] of Object.entries(on)) w.on(name, cb);
    w.postMessage({ ...job, id, icons }, [job.bgra]);
  });
}

async function readScreen(slots) {
  const stash = !!slots;
  const img = await captureGameOnly();
  if (!img) return { ok: false, error: 'capture' };
  // The squares of the last reading were hidden for the picture and are old now.
  clearMarks();
  const { width: w, height: h } = img.getSize();
  // Own copy: Electron's buffers cannot always be moved to another thread.
  const bgra = new Uint8Array(img.toBitmap()).buffer;
  const { missed, found, ...result } = await read({ bgra, w, h, slots, bandX: sideBand(w, h, ultrawideMode(shared.config)) });
  // Counted from the map: each item read gets a mark, and the main window says which can be taken out. id ties both to this reading.
  const id = ++lastScan;
  // The F7 overlay may have been closed during the reading.
  if (!stash || craftCost.takes(true)) showMarks({ id, found, missed, stash }, w, h);
  return result.ok ? { ...result, id } : result;
}

// map: clicked on the map capsule, so it is never for the craft. own: save what is read as the player's own.
async function scanOnce({ map = false, own = false } = {}) {
  if (busy) return dlog('leitura de currency: tecla ignorada', { motivo: 'lendo' });
  if (!foregroundInfo().poeFocused) return dlog('leitura de currency: tecla ignorada', { motivo: 'jogo sem foco' });
  busy = true;
  const t0 = Date.now();
  // Same rule as a copied stack: a craft being recorded in the F7 overlay comes first.
  const craft = !map && craftCost.takes(true);
  let result;
  try {
    result = await readScreen(craft ? stashWindow.stashSlots() : null);
  } catch (err) {
    result = { ok: false, error: 'failed' };
    dlog('leitura de currency: erro', { msg: err.message });
  } finally {
    busy = false;
  }
  dlog('leitura de currency', { onde: craft ? 'baú' : own ? 'inventário (estoque)' : 'inventário', lidas: result.items?.length, duvidas: result.doubts?.length, erro: result.error || '-', ms: Date.now() - t0 });
  // Without the marks of an ordinary tab, it is the special one chosen in the overlay.
  if (craft) return overlays.send(shared.mainWin, 'craft:scan', result.ok && !result.tab ? { ...result, special: shared.config?.stash?.tab || 'currency' } : result);
  // The result shows in the capsule, which is only there in town while the counting is on.
  if (!currencyCount.isOn()) currencyCount.toggle();
  overlays.send(shared.mainWin, 'currency:scan', own ? { ...result, own } : result);
}

function registerCurrencyScanIpc() {
  ipcMain.on('currency:read', (_e, own) => void scanOnce({ map: true, own: own === true }));
  ipcMain.on('currency:removable', (_e, id, items) => setRemovable(id, items));
}

module.exports = { scanOnce, registerCurrencyScanIpc, stopCurrencyScan };
