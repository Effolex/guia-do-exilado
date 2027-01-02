'use strict';
// One picture of the game's inside, in physical pixels. Only called from a key press or click of the player.
const { BrowserWindow, desktopCapturer, screen } = require('electron');
const shared = require('./shared.cjs');
const { gameClientRect } = require('./win32.cjs');

// Windows takes a couple of frames to draw the screen again without the overlays.
const HIDE_MS = 80;
// 1/255: cannot be seen in the picture. At 0 Windows lets the mouse through, and a double click on a capsule would reach the game.
const CLEAR = 0.005;

async function captureGame() {
  const px = gameClientRect();
  if (!px) return null;
  const dip = screen.screenToDipRect(null, px);
  const display = screen.getDisplayMatching(dip);
  const sf = display.scaleFactor || 1;
  const size = { width: Math.round(display.bounds.width * sf), height: Math.round(display.bounds.height * sf) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size, fetchWindowIcons: false });
  const src = sources.find((s) => String(s.display_id) === String(display.id)) || (sources.length === 1 ? sources[0] : null);
  if (!src || src.thumbnail.isEmpty()) return null;
  const full = src.thumbnail.getSize();
  const k = full.width / display.bounds.width;
  const x = Math.max(0, Math.round((dip.x - display.bounds.x) * k));
  const y = Math.max(0, Math.round((dip.y - display.bounds.y) * k));
  const rect = { x, y, width: Math.min(full.width - x, Math.round(dip.width * k)), height: Math.min(full.height - y, Math.round(dip.height * k)) };
  if (rect.width < 100 || rect.height < 100) return null;
  return src.thumbnail.crop(rect);
}

// The app's own windows over the game would be in the picture: they turn transparent for a moment.
async function captureGameOnly() {
  const over = BrowserWindow.getAllWindows().filter((w) => w !== shared.mainWin && !w.isDestroyed() && w.isVisible());
  const was = over.map((w) => w.getOpacity());
  try {
    for (const w of over) w.setOpacity(CLEAR);
    if (over.length) await new Promise((r) => setTimeout(r, HIDE_MS));
    return await captureGame();
  } finally {
    over.forEach((w, i) => {
      if (!w.isDestroyed()) w.setOpacity(was[i]);
    });
  }
}

module.exports = { captureGame, captureGameOnly };
