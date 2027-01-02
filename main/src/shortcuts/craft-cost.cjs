'use strict';
// Cost of a craft: with the F7 overlay open, what the player copies with their own Ctrl+C goes to the main window, which keeps the craft.
// The app sends nothing to the game here.
const { ipcMain } = require('electron');
const shared = require('../app/shared.cjs');
const overlays = require('../windowing/overlays.cjs');
const { clearStashMarks } = require('../windowing/scan-marks.cjs');
const stashWindow = require('../windowing/stash-window.cjs');

// Last view the main window published; the overlay page may load after it.
let view = null;

// An item starts or ends a craft; a stack only counts while there is one.
const running = () => view?.phase === 'open' || view?.phase === 'end';

function takes(isStack) {
  if (!view || !stashWindow.isStashOpen()) return false;
  return !isStack || running();
}

const give = (text, isStack) => overlays.send(shared.mainWin, 'craft:item', { text, stack: isStack });

function registerCraftIpc() {
  ipcMain.on('craft:state', (_e, state) => {
    const was = view;
    view = state && typeof state === 'object' ? state : null;
    stashWindow.setStashPinned(!!view?.mini && running());
    // The craft ended, or the player just hid the panel or what is over the stash.
    if (!running() || (view.mini && !was?.mini) || (view.noStash && !was?.noStash)) clearStashMarks();
    overlays.send(shared.stashWin, 'craft:state', view);
  });
  ipcMain.on('craft:ready', () => overlays.send(shared.stashWin, 'craft:state', view));
  ipcMain.on('craft:command', (_e, cmd) => overlays.send(shared.mainWin, 'craft:command', cmd));
}

Object.assign(exports, { takes, give, registerCraftIpc });
